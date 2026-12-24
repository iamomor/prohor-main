-- Doctor onboarding: real application + owner/admin approval queue.
-- Additive only; nothing is deleted and demo doctors keep working.
--
-- How it fits the existing system:
-- * The application lives in public.provider_applications (kinds contains
--   'doctor'), the same row signup-as-doctor already creates as 'pending'.
-- * Approval flips provider_applications + account_role_memberships to
--   'approved'; the existing sync trigger (20261118050000) then creates the
--   prohor_care.provider_approvals row, so the doctor appears in
--   mvp_care_recipients (a mother's Bondhon recipient list) next to the
--   existing demo doctors. No recipient-list change is needed.
-- * Rejection stores status='revoked' + rejection_reason, because the
--   account contract (prohor_account_access) only knows
--   pending/approved/revoked; the API/UI derive "rejected" from the reason.
-- * Admin follows the poth_access_reviewers pattern: membership in
--   public.prohor_admins, inserted by the database owner, never by the
--   browser. ADMIN_EMAILS (server env) only marks the owner in the API/UI;
--   it cannot authorize a database RPC by itself.
--
-- OWNER SETUP (once, after running this migration):
--   1. Set ADMIN_EMAILS=<your email> in the app environment (Vercel + local).
--   2. Register that same account as admin (replace the email):
--        insert into public.prohor_admins(user_id, note)
--        select id, 'owner' from auth.users
--        where lower(email) = lower('owner@example.com')
--        on conflict (user_id) do nothing;
begin;

-- Credential fields on the existing application row. Defaults keep every
-- existing (demo/signup) row valid without touching it.
alter table public.provider_applications
  add column if not exists full_name text not null default '' check (char_length(full_name) <= 120),
  add column if not exists qualification text not null default '' check (char_length(qualification) <= 160),
  add column if not exists specialty text not null default '' check (char_length(specialty) <= 120),
  add column if not exists license_authority text not null default '' check (char_length(license_authority) <= 120),
  add column if not exists service_area text not null default '' check (char_length(service_area) <= 160),
  add column if not exists phone text not null default '' check (char_length(phone) <= 32),
  add column if not exists statement text not null default '' check (char_length(statement) <= 1000),
  add column if not exists applied_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles(user_id) on delete set null,
  add column if not exists rejection_reason text
    check (rejection_reason is null or char_length(btrim(rejection_reason)) between 1 and 500);

create table if not exists public.prohor_admins (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  added_at timestamptz not null default now(),
  note text not null default '' check (char_length(note) <= 200)
);
alter table public.prohor_admins enable row level security;
alter table public.prohor_admins force row level security;
revoke all on public.prohor_admins from public, anon, authenticated, service_role;
grant select on public.prohor_admins to authenticated;
drop policy if exists prohor_admins_self_read on public.prohor_admins;
create policy prohor_admins_self_read on public.prohor_admins
  for select to authenticated using (user_id = (select auth.uid()));

-- Audit actions for the new flow, keeping every existing action.
do $$
declare constraint_name text;
begin
  select conname into constraint_name from pg_constraint
   where conrelid = 'public.account_access_events'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%provider_approved%';
  if constraint_name is not null then
    execute format('alter table public.account_access_events drop constraint %I', constraint_name);
  end if;
  alter table public.account_access_events add constraint account_access_events_action_check
    check (action in ('onboard','switch','provider_approved','provider_revoked',
      'supporter_invited','supporter_accepted','supporter_revoked',
      'safety_card_shared','safety_card_withdrawn',
      'doctor_applied','doctor_approved','doctor_rejected'));
end $$;

create or replace function public.prohor_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.prohor_admins a join auth.users u on u.id = a.user_id
     where a.user_id = auth.uid() and u.email is not null
       and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false));
$$;

-- Row-level security for direct reads: own row, or a registered admin.
-- Writes still go only through the RPCs below (no insert/update grants).
grant select on public.provider_applications, public.account_role_memberships to authenticated;
drop policy if exists provider_applications_self_or_admin_read on public.provider_applications;
create policy provider_applications_self_or_admin_read on public.provider_applications
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.prohor_is_admin()));
drop policy if exists account_role_memberships_self_or_admin_read on public.account_role_memberships;
create policy account_role_memberships_self_or_admin_read on public.account_role_memberships
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.prohor_is_admin()));

-- One DTO shape for status/queue/review. Not executable by the browser:
-- only the definer RPCs below call it, after their own authorization.
create or replace function public.prohor_doctor_dto(a public.provider_applications)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'userId', a.user_id,
    'displayName', (select display_name from public.profiles where user_id = a.user_id),
    'email', (select email from auth.users where id = a.user_id),
    'fullName', a.full_name, 'qualification', a.qualification, 'specialty', a.specialty,
    'organization', a.organization, 'licenseAuthority', a.license_authority,
    'registrationNumber', a.registration_number, 'serviceArea', a.service_area,
    'phone', a.phone, 'statement', a.statement, 'kinds', a.kinds,
    'status', a.status, 'rejectionReason', a.rejection_reason,
    'appliedAt', a.applied_at, 'reviewedAt', a.reviewed_at);
$$;

create or replace function public.prohor_doctor_application_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); app public.provider_applications;
begin
  perform public.prohor_account_access();
  select * into app from public.provider_applications where user_id = actor;
  return jsonb_build_object(
    'application', case when app.user_id is null then null else public.prohor_doctor_dto(app) end,
    'isAdmin', public.prohor_is_admin());
end;
$$;

create or replace function public.prohor_doctor_apply(
  p_full_name text, p_qualification text, p_specialty text, p_organization text,
  p_license_authority text, p_registration_number text, p_service_area text,
  p_phone text, p_statement text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); app public.provider_applications; member_status text;
begin
  perform public.prohor_account_access();
  if char_length(btrim(coalesce(p_full_name, ''))) not between 2 and 120
     or char_length(btrim(coalesce(p_qualification, ''))) not between 2 and 160
     or char_length(btrim(coalesce(p_specialty, ''))) > 120
     or char_length(btrim(coalesce(p_organization, ''))) not between 2 and 160
     or char_length(btrim(coalesce(p_license_authority, ''))) not between 2 and 120
     or btrim(coalesce(p_registration_number, '')) !~ '^[A-Za-z0-9][A-Za-z0-9/-]{2,99}$'
     or char_length(btrim(coalesce(p_service_area, ''))) > 160
     or btrim(coalesce(p_phone, '')) !~ '^[0-9+() -]{0,32}$'
     or char_length(btrim(coalesce(p_statement, ''))) > 1000 then
    raise exception 'Invalid doctor application' using errcode = '22023';
  end if;
  perform 1 from public.profiles where user_id = actor for update;
  select * into app from public.provider_applications where user_id = actor for update;
  select status into member_status from public.account_role_memberships
   where user_id = actor and role = 'provider';
  if app.status = 'approved' or member_status = 'approved' then
    -- Already an approved provider (doctor, or CHW whose row cannot carry an
    -- unreviewed doctor kind). Adding a kind is an admin decision, not a form.
    raise exception 'Already an approved provider' using errcode = 'PT409';
  end if;
  insert into public.provider_applications as existing (
      user_id, kinds, organization, registration_number, status, mode,
      full_name, qualification, specialty, license_authority, service_area,
      phone, statement, applied_at, reviewed_at, reviewed_by, rejection_reason)
    values (actor, array['doctor'], btrim(p_organization), btrim(p_registration_number),
      'pending', 'simulated', btrim(p_full_name), btrim(p_qualification),
      btrim(coalesce(p_specialty, '')), btrim(p_license_authority),
      btrim(coalesce(p_service_area, '')), btrim(coalesce(p_phone, '')),
      btrim(coalesce(p_statement, '')), clock_timestamp(), null, null, null)
    on conflict (user_id) do update set
      kinds = (select array_agg(distinct k) from unnest(existing.kinds || 'doctor') k),
      organization = excluded.organization,
      registration_number = excluded.registration_number,
      status = 'pending', full_name = excluded.full_name,
      qualification = excluded.qualification, specialty = excluded.specialty,
      license_authority = excluded.license_authority,
      service_area = excluded.service_area, phone = excluded.phone,
      statement = excluded.statement, applied_at = excluded.applied_at,
      reviewed_at = null, reviewed_by = null, rejection_reason = null
    returning * into app;
  insert into public.account_role_memberships (user_id, role, status, requested_at, reviewed_at, reviewed_by)
    values (actor, 'provider', 'pending', clock_timestamp(), null, null)
    on conflict (user_id, role) do update set status = 'pending',
      requested_at = clock_timestamp(), reviewed_at = null, reviewed_by = null;
  -- A recipient list entry needs a name; never overwrite a chosen one.
  update public.profiles set display_name = btrim(p_full_name)
   where user_id = actor and btrim(display_name) = '';
  insert into public.account_access_events (actor_id, subject_id, action)
    values (actor, actor, 'doctor_applied');
  return public.prohor_doctor_dto(app);
end;
$$;

create or replace function public.prohor_doctor_application_queue(
  p_status text default 'pending', p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform public.prohor_account_access();
  if not public.prohor_is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if coalesce(p_status, 'pending') not in ('pending', 'approved', 'rejected', 'all') then
    raise exception 'Invalid queue filter' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(public.prohor_doctor_dto(app)
           order by app.applied_at asc nulls first, app.user_id), '[]'::jsonb)
    into result
    from (select * from public.provider_applications
           where 'doctor' = any (kinds)
             and (coalesce(p_status, 'pending') = 'all'
               or (p_status = 'pending' and status = 'pending')
               or (p_status = 'approved' and status = 'approved')
               or (p_status = 'rejected' and status = 'revoked' and rejection_reason is not null))
           order by applied_at asc nulls first, user_id
           limit least(greatest(coalesce(p_limit, 50), 1), 100)) app;
  return result;
end;
$$;

create or replace function public.prohor_doctor_review(
  p_user uuid, p_approve boolean, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); app public.provider_applications;
begin
  perform public.prohor_account_access();
  if not public.prohor_is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  if p_user is null or p_approve is null or p_user = actor then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  if not p_approve and char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Rejection reason required' using errcode = '22023';
  end if;
  perform 1 from public.profiles where user_id = p_user for update;
  if not found then raise exception 'Application not found' using errcode = 'P0002'; end if;
  select * into app from public.provider_applications where user_id = p_user for update;
  if app.user_id is null or not ('doctor' = any (app.kinds)) then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if app.status <> 'pending' then
    raise exception 'Application already decided' using errcode = 'PT409';
  end if;
  if p_approve then
    update public.provider_applications set status = 'approved',
      reviewed_at = clock_timestamp(), reviewed_by = actor, rejection_reason = null
     where user_id = p_user returning * into app;
    insert into public.account_role_memberships (user_id, role, status, reviewed_at, reviewed_by)
      values (p_user, 'provider', 'approved', clock_timestamp(), actor::text)
      on conflict (user_id, role) do update set status = 'approved',
        reviewed_at = clock_timestamp(), reviewed_by = actor::text;
    -- The two updates above fire the existing sync trigger, which creates
    -- prohor_care.provider_approvals: the doctor is now a Bondhon recipient.
    update public.profiles set
      role = case when role = 'member' then 'provider' else role end,
      display_name = case when btrim(display_name) = '' and btrim(app.full_name) <> ''
                          then app.full_name else display_name end
     where user_id = p_user;
    insert into public.account_access_events (actor_id, subject_id, action, reviewer)
      values (actor, p_user, 'doctor_approved', actor::text);
  else
    update public.provider_applications set status = 'revoked',
      reviewed_at = clock_timestamp(), reviewed_by = actor,
      rejection_reason = btrim(p_reason)
     where user_id = p_user returning * into app;
    insert into public.account_role_memberships (user_id, role, status, reviewed_at, reviewed_by)
      values (p_user, 'provider', 'revoked', clock_timestamp(), actor::text)
      on conflict (user_id, role) do update set status = 'revoked',
        reviewed_at = clock_timestamp(), reviewed_by = actor::text;
    update public.profiles set role = case when role = 'provider' then coalesce(
        (select role from public.account_role_memberships
          where user_id = p_user and role <> 'provider' and status = 'approved'
          order by role limit 1), 'member') else role end
     where user_id = p_user;
    insert into public.account_access_events (actor_id, subject_id, action, reviewer)
      values (actor, p_user, 'doctor_rejected', actor::text);
  end if;
  return public.prohor_doctor_dto(app);
end;
$$;

do $$
declare fn record;
begin
  for fn in select p.oid::regprocedure signature from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('prohor_is_admin', 'prohor_doctor_dto',
     'prohor_doctor_application_status', 'prohor_doctor_apply',
     'prohor_doctor_application_queue', 'prohor_doctor_review') loop
    execute format('alter function %s owner to postgres', fn.signature);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end $$;
grant execute on function public.prohor_is_admin(),
  public.prohor_doctor_application_status(),
  public.prohor_doctor_apply(text, text, text, text, text, text, text, text, text),
  public.prohor_doctor_application_queue(text, integer),
  public.prohor_doctor_review(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
commit;
