-- Bondhon round 2 (2026-12-24). NOT YET APPLIED: run only with the
-- owner's approval. Until then the client fetches every page so her
-- newest request and search still work; completed-task delete answers
-- honestly. Additive/replace only, no data removed except a task the
-- mother herself deletes.
begin;

-- 1) Mother's requests: newest first (was oldest first, burying the
-- request she just sent beyond the first page).
create or replace function public.mvp_care_owner_requests(p_limit integer default 20,p_after_created_at timestamptz default null,p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('mother'); items jsonb; last_row prohor_care.support_requests;
begin
  if p_limit not between 1 and 50 or p_limit is null or (p_after_id is null)<>(p_after_created_at is null) then
    raise exception using errcode='22023',message='Invalid page'; end if;
  select coalesce(jsonb_agg(prohor_care.owner_dto(s::prohor_care.support_requests) order by s.created_at desc,s.id desc),'[]'::jsonb) into items from (
    select r.* from prohor_care.support_requests r where r.owner_user_id=actor_id
      and (p_after_id is null or (r.created_at,r.id)<(p_after_created_at,p_after_id)) order by r.created_at desc,r.id desc limit p_limit) s;
  if jsonb_array_length(items)>0 then select * into last_row from prohor_care.support_requests where id=(items->-1->>'id')::uuid; end if;
  return jsonb_build_object('items',items,'nextCursor',case when exists(select 1 from prohor_care.support_requests r
    where r.owner_user_id=actor_id and (r.created_at,r.id)<(last_row.created_at,last_row.id)) then
    jsonb_build_object('createdAt',last_row.created_at,'id',last_row.id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

-- 2) Provider queue: newest first too (same burial bug for doctors).
create or replace function public.mvp_care_provider_requests(p_limit integer default 20,p_after_created_at timestamptz default null,p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('provider'); r prohor_care.support_requests;
  items jsonb:='[]'::jsonb; last_row prohor_care.support_requests; has_more boolean:=false;
begin
  if p_limit is null or p_limit not between 1 and 50 or (p_after_created_at is null)<>(p_after_id is null)
    or (p_after_created_at is not null and not isfinite(p_after_created_at))
    then raise exception using errcode='22023',message='Invalid request'; end if;
  perform prohor_care.recipient(actor_id);
  for r in select s.* from prohor_care.support_requests s where s.recipient_user_id=actor_id
    and s.workflow<>'shonket' and s.status<>'closed'
    and (p_after_id is null or (s.created_at,s.id)<(p_after_created_at,p_after_id))
    order by s.created_at desc,s.id desc for update of s
  loop
    if prohor_care.provider_access(r,actor_id) then
      if jsonb_array_length(items)=p_limit then has_more:=true; exit; end if;
      insert into prohor_care.audit_events(actor_user_id,owner_user_id,resource_id,action)
        values(actor_id,r.owner_user_id,r.id,'request.provider_read');
      items:=items || jsonb_build_array(prohor_care.provider_summary(r)); last_row:=r;
    end if;
  end loop;
  return jsonb_build_object('items',items,'nextCursor',case when has_more then
    jsonb_build_object('createdAt',last_row.created_at,'id',last_row.id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

-- 3) Mother may delete a completed task for good, like a cancelled one
-- (test/old tasks); active tasks still cannot be deleted.
create or replace function public.prohor_delete_support_task(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); t public.supporter_tasks;
begin
  perform public.prohor_account_access();
  select * into t from public.supporter_tasks where id = p_id and mother_id = actor for update;
  if t.id is null then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
  if t.status not in ('cancelled','completed') then
    raise exception 'Task already %', t.status using errcode = 'PT409'; end if;
  delete from public.supporter_tasks where id = t.id;
  return 'deleted';
end;
$$;

commit;
