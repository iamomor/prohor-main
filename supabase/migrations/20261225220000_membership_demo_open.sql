begin;

-- Business-model PDF decision (2026-12-25): the no-charge Try Plus / Doctor
-- Pro demo is open to every role-approved account. Removes the
-- membership_demo_accounts allowlist gate and the once-only rule from
-- 20261225060000_membership_demo.sql. Server enforcement stays: confirmed
-- account, approved mother/doctor role, compatible plan, 24-hour expiry,
-- Return to Free (downgrade), re-demo after expiry while no real billing
-- exists. No payment, no role/consent change, no client premium flag.
-- Safe to run more than once. The allowlist table is intentionally kept.

-- Public API never takes a user id, source, status, price or timestamp.
create or replace function public.prohor_membership(p_audience text, p_operation text default 'read',
  p_plan text default null, p_confirmed boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  observed timestamptz;
  demo_hours constant integer := 24;
  allowed boolean;
  membership public.account_demo_memberships%rowtype;
begin
  if p_audience is null or p_audience not in ('mother', 'doctor')
    or p_operation is null or p_operation not in ('read', 'activate', 'downgrade')
    or (p_operation <> 'activate' and p_plan is not null) then
    raise exception using errcode = '22023', message = 'Invalid membership operation';
  end if;

  if not exists (select 1 from auth.users u where u.id = actor
      and not u.is_anonymous and u.email is not null and u.email_confirmed_at is not null) then
    raise exception using errcode = '42501', message = 'Account required';
  end if;

  if p_operation <> 'read' then
    perform pg_advisory_xact_lock(hashtextextended('prohor-membership:' || actor::text || ':' || p_audience, 0));
  end if;
  observed := clock_timestamp();
  if p_audience = 'mother' then
    perform 1 from public.account_role_memberships m
      where m.user_id = actor and m.role = 'mother' and m.status = 'approved' for share;
  else
    perform 1 from public.account_role_memberships m
      join public.provider_applications a on a.user_id = m.user_id
      join prohor_care.provider_approvals p on p.user_id = m.user_id
      where m.user_id = actor and m.role = 'provider' and m.status = 'approved'
        and a.status = 'approved' and a.mode = 'simulated' and 'doctor' = any(a.kinds)
        and p.mode = 'simulated' and p.revoked_at is null and p.approved_at <= observed
      for share of m, a, p;
  end if;
  if not found then
    raise exception using errcode = '42501', message = 'Incompatible account role';
  end if;

  -- No allowlist (business PDF decision): every role-approved account may
  -- start the no-charge demo. The membership_demo_accounts table is kept
  -- for rollback/history but no longer gates activation.
  allowed := true;
  select * into membership from public.account_demo_memberships
    where user_id = actor and audience = p_audience;

  if p_operation = 'activate' then
    if p_confirmed is distinct from true or p_plan is null or not (
      (p_audience = 'mother' and p_plan in ('mother_plus', 'care_pass', 'motherhood_pass'))
      or (p_audience = 'doctor' and p_plan = 'doctor_pro')) then
      raise exception using errcode = '22023', message = 'Confirm a compatible demo plan';
    end if;
    if membership.id is null then
      insert into public.account_demo_memberships (user_id, audience, plan_id, starts_at, expires_at)
        values (actor, p_audience, p_plan, observed, observed + make_interval(hours => demo_hours))
        returning * into membership;
    elsif membership.status = 'active' and membership.expires_at > observed
        and membership.plan_id = p_plan then
      -- Idempotent re-confirmation of the running demo: no change.
      null;
    else
      -- Expired, ended (Return to Free) or switching preview plan: start a
      -- fresh no-charge demo period. No once-only rule while real billing
      -- does not exist; role and consent are never changed here.
      update public.account_demo_memberships
        set plan_id = p_plan, status = 'active', starts_at = observed,
            expires_at = observed + make_interval(hours => demo_hours),
            updated_at = observed
        where id = membership.id returning * into membership;
    end if;
  elsif p_operation = 'downgrade' and membership.status = 'active' then
    update public.account_demo_memberships set status = 'ended', updated_at = observed
      where id = membership.id returning * into membership;
  end if;

  return jsonb_build_object('allowed', allowed, 'observedAt', observed, 'demoHours', demo_hours,
    'record', case when membership.id is not null then jsonb_build_object(
      'planId', membership.plan_id, 'status', membership.status,
      'startsAt', membership.starts_at, 'expiresAt', membership.expires_at) end);
end;
$$;

revoke all on function public.prohor_membership(text,text,text,boolean) from public, anon, service_role;
grant execute on function public.prohor_membership(text,text,text,boolean) to authenticated;

commit;
