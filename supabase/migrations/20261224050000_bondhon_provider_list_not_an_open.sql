-- Bondhon round 3 (2026-12-24). Run only with the owner's approval.
-- A provider LIST fetch is not an opening: the queue RPC used to write
-- request.provider_read for every listed request on every refresh, so a
-- mother was told "a provider account opened this" (with a fresh time)
-- when nobody had opened it. Opening the request detail
-- (mvp_care_get_request, recipient-only) still writes provider_read.
-- No data is deleted or changed; only future audit rows differ.
begin;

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
      items:=items || jsonb_build_array(prohor_care.provider_summary(r)); last_row:=r;
    end if;
  end loop;
  return jsonb_build_object('items',items,'nextCursor',case when has_more then
    jsonb_build_object('createdAt',last_row.created_at,'id',last_row.id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

commit;
