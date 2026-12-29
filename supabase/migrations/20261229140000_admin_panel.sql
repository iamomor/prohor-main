-- Admin panel data: platform overview counts and the user list.
--
-- Admin is a platform role (public.prohor_admins), separate from the four
-- care roles (mother, doctor, supporter/সহায়ক, community health
-- worker/স্বাস্থ্যকর্মী). These RPCs are the admin panel's only data source
-- and they return account metadata only: names, emails, roles, statuses
-- and counts. They never read health records, diary entries, reports or
-- any other care data — a mother's records stay hers, shared only through
-- Bondhon consent, and being an admin grants no access to them.
--
-- Prerequisites: 20261224100000_doctor_onboarding.sql (prohor_admins,
-- prohor_is_admin), 20261225040000_user_feedback.sql (user_feedback),
-- account foundation (profiles, account_role_memberships,
-- provider_applications). Idempotent: safe to re-run.
begin;

create or replace function public.prohor_admin_overview()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prohor_is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'totalUsers', (select count(*) from public.profiles),
    'mothers', (select count(*) from public.account_role_memberships
      where role = 'mother' and status = 'approved'),
    'doctors', (select count(*) from public.provider_applications
      where status = 'approved' and 'doctor' = any (kinds)),
    'healthWorkers', (select count(*) from public.provider_applications
      where status = 'approved' and 'chw' = any (kinds)),
    'supporters', (select count(*) from public.account_role_memberships
      where role = 'supporter' and status = 'approved'),
    'pendingProviders', (select count(*) from public.provider_applications
      where status = 'pending'),
    'feedbackNew', (select count(*) from public.user_feedback where status = 'new'),
    'feedbackTotal', (select count(*) from public.user_feedback),
    'admins', (select count(*) from public.prohor_admins)
  );
end;
$$;

create or replace function public.prohor_admin_users(p_limit integer default 100)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prohor_is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row order by row->>'createdAt' desc)
    from (
      select jsonb_build_object(
        'userId', p.user_id,
        'displayName', p.display_name,
        'email', u.email,
        'role', p.role,
        'roles', coalesce((
          select jsonb_agg(m.role order by m.role)
          from public.account_role_memberships m
          where m.user_id = p.user_id and m.status = 'approved'
        ), '[]'::jsonb),
        'providerKinds', coalesce((
          select to_jsonb(a.kinds) from public.provider_applications a
          where a.user_id = p.user_id and a.status = 'approved'
        ), '[]'::jsonb),
        'providerStatus', (
          select a.status from public.provider_applications a
          where a.user_id = p.user_id
        ),
        'isAdmin', exists (
          select 1 from public.prohor_admins ad where ad.user_id = p.user_id
        ),
        'createdAt', p.created_at,
        'lastSignInAt', u.last_sign_in_at
      ) as row
      from public.profiles p
      join auth.users u on u.id = p.user_id
      order by p.created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 500)
    ) rows
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.prohor_admin_overview() from public, anon, authenticated, service_role;
revoke all on function public.prohor_admin_users(integer) from public, anon, authenticated, service_role;
grant execute on function public.prohor_admin_overview() to authenticated;
grant execute on function public.prohor_admin_users(integer) to authenticated;

notify pgrst, 'reload schema';
commit;
