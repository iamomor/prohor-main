-- Bondhon notification counterpart lookup (service-role only).
-- Push/SMS dispatch must notify the OTHER party without exposing owner or
-- recipient ids in any client DTO. These definer functions answer only
-- "who is the other party" for a verified actor, and only service_role
-- (the dispatch key) may execute them. No message/health data is returned.
begin;
create or replace function public.prohor_notify_care_counterpart(p_request uuid, p_actor uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select case when r.owner_user_id = p_actor then r.recipient_user_id
              when r.recipient_user_id = p_actor then r.owner_user_id end
  from prohor_care.support_requests r where r.id = p_request
$$;
create or replace function public.prohor_notify_task_counterpart(p_task uuid, p_actor uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select case when t.mother_id = p_actor then t.supporter_id
              when t.supporter_id = p_actor then t.mother_id end
  from public.supporter_tasks t where t.id = p_task
$$;
do $$ declare fn record; begin
  for fn in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in ('prohor_notify_care_counterpart','prohor_notify_task_counterpart') loop
    execute format('alter function %s owner to postgres', fn.signature);
    execute format('revoke all on function %s from public, anon, authenticated', fn.signature);
  end loop;
end $$;
grant execute on function public.prohor_notify_care_counterpart(uuid, uuid),
  public.prohor_notify_task_counterpart(uuid, uuid) to service_role;
notify pgrst, 'reload schema';
commit;
