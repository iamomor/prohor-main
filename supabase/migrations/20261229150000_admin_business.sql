-- Admin business view: demo membership counts per plan.
-- Counts only, no user rows. Guarded by prohor_is_admin() like the
-- other admin RPCs. Prerequisites: 20261224100000 (prohor_admins,
-- prohor_is_admin), 20261225060000 (account_demo_memberships).
-- Idempotent: safe to re-run.
begin;

create or replace function public.prohor_admin_business()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.prohor_is_admin() then
    raise exception 'Admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'demoByPlan', coalesce((
      select jsonb_object_agg(plan_id, total)
      from (
        select plan_id, count(*) as total
        from public.account_demo_memberships
        group by plan_id
      ) counts
    ), '{}'::jsonb),
    'demoActive', (select count(*) from public.account_demo_memberships
      where status = 'active' and expires_at > now()),
    'demoEnded', (select count(*) from public.account_demo_memberships
      where status = 'ended' or expires_at <= now())
  );
end;
$$;

revoke all on function public.prohor_admin_business() from public, anon, authenticated, service_role;
grant execute on function public.prohor_admin_business() to authenticated;

notify pgrst, 'reload schema';
commit;
