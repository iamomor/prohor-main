begin;

-- Operator-managed, empty by default. Only explicitly approved synthetic/demo accounts belong here.
create table public.membership_demo_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.account_demo_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  audience text not null,
  plan_id text not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  activation_source text not null default 'demo' check (activation_source = 'demo'),
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, audience),
  check ((audience = 'mother' and plan_id in ('mother_plus', 'care_pass', 'motherhood_pass'))
    or (audience = 'doctor' and plan_id = 'doctor_pro')),
  check (isfinite(starts_at) and isfinite(expires_at) and expires_at > starts_at)
);

alter table public.membership_demo_accounts enable row level security;
alter table public.account_demo_memberships enable row level security;
revoke all on public.membership_demo_accounts, public.account_demo_memberships
  from public, anon, authenticated, service_role;

-- Public API never takes a user id, source, status, price or timestamp.
create function public.prohor_membership(p_audience text, p_operation text default 'read',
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

  perform 1 from public.membership_demo_accounts d where d.user_id = actor for share;
  allowed := found;
  select * into membership from public.account_demo_memberships
    where user_id = actor and audience = p_audience;

  if p_operation = 'activate' then
    if p_confirmed is distinct from true or p_plan is null or not (
      (p_audience = 'mother' and p_plan in ('mother_plus', 'care_pass', 'motherhood_pass'))
      or (p_audience = 'doctor' and p_plan = 'doctor_pro')) then
      raise exception using errcode = '22023', message = 'Confirm a compatible demo plan';
    end if;
    if not allowed then
      raise exception using errcode = '42501', message = 'Demo enrollment required';
    end if;
    if membership.id is null then
      insert into public.account_demo_memberships (user_id, audience, plan_id, starts_at, expires_at)
        values (actor, p_audience, p_plan, observed, observed + make_interval(hours => demo_hours))
        returning * into membership;
    elsif membership.plan_id <> p_plan or membership.status <> 'active' or membership.expires_at <= observed then
      raise exception using errcode = 'PT409', message = 'Demo already used';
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
