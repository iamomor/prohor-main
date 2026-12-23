-- Bondhon final QA round (2026-12-24). Run by the owner on prahor-mvp.
-- Fixes: multi-role mother locked out of her own request detail/revoke;
-- idempotent replay failing after close/revoke/expiry; stop-sharing leaving
-- consent grants "active" in other sharing lists; audit timeline flooded
-- by read noise pushing real history out of the newest-100 window.
-- No data is deleted. Function signatures and grants are preserved.
begin;

-- 1) Detail read follows ownership/recipient, not the active workspace role.
create or replace function public.mvp_care_get_request(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor(); r prohor_care.support_requests;
begin
  select * into r from prohor_care.support_requests where id=p_id
    and (owner_user_id=actor_id or recipient_user_id=actor_id) for update;
  if not found then raise exception using errcode='P0002',message='Resource unavailable'; end if;
  if r.owner_user_id=actor_id then
    return prohor_care.owner_dto(r);
  end if;
  perform prohor_care.recipient(actor_id);
  if r.workflow='shonket' or not prohor_care.provider_access(r,actor_id)
    then raise exception using errcode='P0002',message='Resource unavailable'; end if;
  insert into prohor_care.audit_events(actor_user_id,owner_user_id,resource_id,action) values(actor_id,r.owner_user_id,r.id,'request.provider_read');
  return prohor_care.provider_dto(r);
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;

-- 2) Events likewise; no events_read audit noise.
create or replace function public.mvp_care_request_events(p_id uuid,p_limit integer default 20,p_after_revision integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor(); r prohor_care.support_requests;
  items jsonb; next_revision integer;
begin
  if p_limit is null or p_limit not between 1 and 50 or p_after_revision is null or p_after_revision<0
    then raise exception using errcode='22023',message='Invalid request'; end if;
  select * into r from prohor_care.support_requests where id=p_id
    and (owner_user_id=actor_id or recipient_user_id=actor_id) for update;
  if not found or not (r.owner_user_id=actor_id or prohor_care.provider_access(r,actor_id))
    then raise exception using errcode='P0002',message='Resource unavailable'; end if;
  select coalesce(jsonb_agg(e.dto order by e.revision),'[]'::jsonb),max(e.revision) into items,next_revision from (
    select ev.request_revision as revision,jsonb_build_object('id',ev.id,'requestId',ev.request_id,'status',ev.status,
      'occurredAt',ev.occurred_at,'requestRevision',ev.request_revision) as dto from prohor_care.request_events ev
    where ev.request_id=p_id and ev.request_revision>p_after_revision order by ev.request_revision limit p_limit) e;
  return jsonb_build_object('items',items,'nextCursor',case when exists(select 1 from prohor_care.request_events
    where request_id=p_id and request_revision>next_revision) then next_revision::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;

-- 3) Detail audit: real history and provider opens each get their own
-- newest-100 window; owner/events read noise is excluded entirely.
create or replace function public.mvp_care_coordination_detail(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor(); r prohor_care.support_requests; dto jsonb; messages jsonb; grants jsonb; audit jsonb;
begin
  dto:=public.mvp_care_get_request(p_id);
  select * into strict r from prohor_care.support_requests where id=p_id for update;
  select coalesce(jsonb_agg(x.dto order by x.sent_at,x.id),'[]'::jsonb) into messages from (
    select * from (
      select m.id,m.sent_at,jsonb_build_object('id',m.id,'sender','provider','message',m.message,'sentAt',m.sent_at,'simulated',true) dto
        from prohor_care.response_messages m where m.request_id=r.id
      union all
      select m.id,m.sent_at,jsonb_build_object('id',m.id,'sender',m.sender_role,'message',m.message,'sentAt',m.sent_at,'simulated',true)
        from prohor_care.follow_up_messages m where m.request_id=r.id
    ) history order by sent_at desc,id desc limit 200) x;
  if actor_id=r.owner_user_id then
    select coalesce(jsonb_agg(prohor_care.consent_dto(g) order by g.id),'[]'::jsonb) into grants
      from prohor_care.consent_grants g join prohor_care.request_grants l on l.grant_id=g.id where l.request_id=r.id;
    select coalesce(jsonb_agg(x.dto order by x.occurred_at desc,x.id),'[]'::jsonb) into audit from (
      select * from (
        select a.id,a.occurred_at,jsonb_build_object('id',a.id,'action',a.action,'actor',case when a.actor_user_id=r.owner_user_id then 'mother' else 'provider' end,
          'occurredAt',a.occurred_at,'policyVersion',a.policy_version) dto
        from prohor_care.audit_events a where a.owner_user_id=actor_id and a.action not in ('request.owner_read','request.events_read','request.provider_read')
          and (a.resource_id=r.id or a.resource_id in (select l.grant_id from prohor_care.request_grants l where l.request_id=r.id))
        order by a.occurred_at desc,a.id limit 100) history
      union all
      select * from (
        select a.id,a.occurred_at,jsonb_build_object('id',a.id,'action',a.action,'actor','provider',
          'occurredAt',a.occurred_at,'policyVersion',a.policy_version) dto
        from prohor_care.audit_events a where a.owner_user_id=actor_id and a.action='request.provider_read' and a.resource_id=r.id
        order by a.occurred_at desc,a.id limit 100) opens
    ) x;
  else grants:='[]'; audit:='[]'; end if;
  return jsonb_build_object('request',dto,'messages',messages,'grants',grants,'audit',audit);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

-- 4) Stop-sharing also revokes the linked consent grants, so no other
-- sharing list keeps presenting them as active.
create or replace function public.mvp_care_revoke_request(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('mother'); r prohor_care.support_requests; p prohor_care.request_permissions;
begin
  select * into r from prohor_care.support_requests where id=p_id and owner_user_id=actor_id for update;
  if not found then raise exception using errcode='P0002',message='Resource unavailable'; end if;
  select * into p from prohor_care.request_permissions where request_id=r.id for update;
  if not found then
    if r.status<>'closed' then
      perform public.mvp_care_close(r.id,r.revision,md5('bondhon.legacy.withdraw' || r.id::text)::uuid);
    end if;
    update prohor_care.consent_grants g set revoked_at=clock_timestamp()
      from prohor_care.request_grants l where l.grant_id=g.id and l.request_id=r.id and g.revoked_at is null;
    return public.mvp_care_coordination_detail(r.id);
  elsif p.revoked_at is null then
    update prohor_care.request_permissions set revoked_at=clock_timestamp(),version=version+1 where request_id=r.id returning * into p;
    update prohor_care.consent_grants g set revoked_at=clock_timestamp()
      from prohor_care.request_grants l where l.grant_id=g.id and l.request_id=r.id and g.revoked_at is null;
  else return public.mvp_care_coordination_detail(r.id); end if;
  insert into prohor_care.audit_events(actor_user_id,owner_user_id,resource_id,action)
    values(actor_id,actor_id,r.id,'request.permission_revoked');
  return public.mvp_care_coordination_detail(r.id);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

-- 5) Consents list excludes grants whose request permission was stopped.
create or replace function public.mvp_care_list_consents()
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); result jsonb;
begin
  if actor_id is null or not public.mvp_private_is_mother() then
    raise exception using errcode='42501',message='Access denied';
  end if;
  select coalesce(jsonb_agg(prohor_care.consent_dto(g) order by g.created_at desc, g.id desc),'[]'::jsonb)
    into result
    from (
      select c.* from prohor_care.consent_grants c
      where c.owner_user_id=actor_id
        and c.revoked_at is null
        and c.starts_at<=clock_timestamp()
        and c.expires_at>clock_timestamp()
        and not exists (select 1 from prohor_care.request_grants l
          join prohor_care.request_permissions p on p.request_id=l.request_id
          where l.grant_id=c.id and p.revoked_at is not null)
      order by c.created_at desc, c.id desc
      limit 100
    ) g;
  return result;
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;
alter function public.mvp_care_list_consents() owner to postgres;
revoke all on function public.mvp_care_list_consents() from public,anon,authenticated,service_role;
grant execute on function public.mvp_care_list_consents() to authenticated;

-- 6) Follow-up: replay lookup before access check, ownership-based roles.
create or replace function public.mvp_care_follow_up(p_id uuid,p_expected_revision integer,p_message text,p_idempotency_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor(); sender_kind text; r prohor_care.support_requests;
  p prohor_care.request_permissions; prior prohor_care.follow_up_messages;
begin
  if p_message is null or char_length(btrim(p_message)) not between 1 and 2000 or p_expected_revision is null or p_expected_revision<1 then
    raise exception using errcode='22023',message='Invalid message'; end if;
  perform prohor_care.lock_retry(actor_id,'request.follow_up',p_idempotency_key);
  select * into r from prohor_care.support_requests where id=p_id
    and (owner_user_id=actor_id or recipient_user_id=actor_id) for update;
  if not found then raise exception using errcode='P0002',message='Resource unavailable'; end if;
  sender_kind:=case when r.owner_user_id=actor_id then 'mother' else 'provider' end;
  select * into prior from prohor_care.follow_up_messages where sender_user_id=actor_id and retry_key=p_idempotency_key;
  if found then
    if prior.request_id<>r.id or prior.message<>btrim(p_message) or prior.input_revision<>p_expected_revision then raise exception using errcode='40001',message='Retry conflict'; end if;
    if sender_kind='mother' then return public.mvp_care_coordination_detail(r.id); end if;
    return jsonb_build_object('request',prohor_care.provider_summary(r) || jsonb_build_object('consentedRecords','[]'::jsonb),
      'messages','[]'::jsonb,'grants','[]'::jsonb,'audit','[]'::jsonb);
  end if;
  perform prohor_care.recipient(r.recipient_user_id);
  if not prohor_care.provider_access(r,r.recipient_user_id) then raise exception using errcode='P0002',message='Resource unavailable'; end if;
  select * into p from prohor_care.request_permissions where request_id=r.id for share;
  if not found or not p.allow_replies then raise exception using errcode='42501',message='Access denied'; end if;
  if r.revision<>p_expected_revision then raise exception using errcode='40001',message='Revision conflict'; end if;
  if sender_kind='provider' and r.status not in ('acknowledged','responded') then raise exception using errcode='42501',message='Acknowledge first'; end if;
  if (select count(*) from prohor_care.follow_up_messages where request_id=r.id)>=199 then raise exception using errcode='22023',message='Thread full'; end if;
  insert into prohor_care.follow_up_messages(request_id,sender_user_id,sender_role,message,retry_key,policy_version,input_revision)
    values(r.id,actor_id,sender_kind,btrim(p_message),p_idempotency_key,p.version,p_expected_revision);
  insert into prohor_care.audit_events(actor_user_id,owner_user_id,resource_id,action) values(actor_id,r.owner_user_id,r.id,'request.follow_up');
  return public.mvp_care_coordination_detail(r.id);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

notify pgrst,'reload schema';
commit;
