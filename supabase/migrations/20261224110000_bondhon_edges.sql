-- Bondhon COMPLETE round, piece D: remaining API/SQL edges (2026-12-24).
-- Run only with the owner's approval on prahor-mvp. Additive/replace only;
-- no data is deleted. Until it runs, the API layer already strips the
-- provider-queue message body, aggregates legacy lists, and maps assign
-- conflicts to 409; pagination/phantom-labelling/payload-hash idempotency
-- below take full effect once applied.
-- Rollback: restore mvp_care_provider_requests from 20261224050000,
-- mvp_care_list_consents from 20261224080000, prohor_assign_support_task_v2
-- from 20261224010000; drop prohor_support_tasks_page,
-- mvp_care_list_consents_page, supporter_tasks.client_payload_hash.
begin;

-- 1) Provider queue DTO: list items never carry the message body. Detail
-- (mvp_care_get_request / provider_dto), acknowledge/respond/close keep it.
-- Same body as 20261224050000 except the summary minus 'message'.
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
      items:=items || jsonb_build_array(prohor_care.provider_summary(r) - 'message'); last_row:=r;
    end if;
  end loop;
  return jsonb_build_object('items',items,'nextCursor',case when has_more then
    jsonb_build_object('createdAt',last_row.created_at,'id',last_row.id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

-- 2) Support tasks: cursor page so >500 tasks paginate instead of failing
-- list validation. Same visibility rules and DTO as prohor_support_tasks
-- (20261224010000); the route loops every page and aggregates.
create index if not exists supporter_tasks_mother_page
  on public.supporter_tasks(mother_id, created_at desc, id desc);
create index if not exists supporter_tasks_supporter_page
  on public.supporter_tasks(supporter_id, created_at desc, id desc);

create or replace function public.prohor_support_tasks_page(
  p_limit integer default 200, p_after_created_at timestamptz default null, p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); items jsonb; last_created timestamptz; last_id uuid; has_more boolean;
begin
  perform public.prohor_account_access();
  if p_limit is null or p_limit not between 1 and 200
     or (p_after_created_at is null) <> (p_after_id is null)
     or (p_after_created_at is not null and not isfinite(p_after_created_at)) then
    raise exception 'Invalid page' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(x.dto order by x.created_at desc, x.id desc), '[]'::jsonb),
         (array_agg(x.created_at order by x.created_at desc, x.id desc))[p_limit],
         (array_agg(x.id order by x.created_at desc, x.id desc))[p_limit],
         count(*) > p_limit
    into items, last_created, last_id, has_more
    from (
      select t.created_at, t.id, jsonb_build_object('id', t.id, 'connectionId', t.connection_id, 'kind', t.kind,
          'note', case when t.mother_id = actor or t.note_visible then t.note end, 'noteVisible', t.note_visible,
          'status', t.status, 'createdAt', t.created_at, 'acknowledgedAt', t.acknowledged_at, 'completedAt', t.completed_at,
          'cancelledAt', t.cancelled_at, 'dueAt', t.due_at, 'priority', t.priority, 'archivedAt', t.archived_at,
          'mine', t.mother_id = actor, 'connectionActive', public.prohor_support_connection_active(c)) as dto
        from public.supporter_tasks t join public.supporter_connections c on c.id = t.connection_id
        where ((t.mother_id = actor and exists(select 1 from public.account_role_memberships where user_id = actor and role = 'mother' and status = 'approved'))
           or (t.supporter_id = actor and t.archived_at is null and public.prohor_support_connection_active(c)))
          and (p_after_id is null or (t.created_at, t.id) < (p_after_created_at, p_after_id))
        order by t.created_at desc, t.id desc
        limit p_limit + 1
    ) x;
  if has_more then
    select coalesce(jsonb_agg(elem order by ord), '[]'::jsonb) into items
      from jsonb_array_elements(items) with ordinality as e(elem, ord) where ord <= p_limit;
  end if;
  return jsonb_build_object('items', items, 'nextCursor',
    case when has_more then jsonb_build_object('createdAt', last_created, 'id', last_id) else null end);
end;
$$;

-- 3) Assign idempotency: payload-blind and racy before. The old v2 returned
-- any existing task for the client key regardless of payload, and two
-- concurrent retries could both pass the existence check and collide on the
-- unique index as a raw 23505 (route answered 503). Now: an advisory lock
-- serialises same-key retries, a canonical payload hash is stored and
-- compared (different payload + same key = 40001 conflict), and the unique
-- index remains the backstop.
alter table public.supporter_tasks add column if not exists client_payload_hash text;
create unique index if not exists supporter_tasks_client_key
  on public.supporter_tasks(mother_id, client_key) where client_key is not null;

create or replace function public.prohor_assign_support_task_v2(
  p_connection uuid, p_kind text, p_note text, p_note_visible boolean,
  p_client_key uuid, p_due_at timestamptz, p_priority text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); existing public.supporter_tasks; task_id uuid;
  clean_note text := nullif(btrim(p_note), '');
  payload_hash text := md5(concat_ws('|', p_connection::text, p_kind, coalesce(clean_note, ''),
    coalesce(p_note_visible, true)::text,
    coalesce(floor(extract(epoch from p_due_at) * 1000)::bigint::text, ''),
    coalesce(p_priority, '')));
begin
  perform public.prohor_account_access();
  if p_priority is not null and p_priority not in ('normal','urgent') then
    raise exception 'Invalid task' using errcode = '22023'; end if;
  if p_due_at is not null and p_due_at < clock_timestamp() - interval '1 day' then
    raise exception 'Invalid task' using errcode = '22023'; end if;
  if p_client_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(actor::text || 'support-task.assign' || p_client_key::text, 0));
    select * into existing from public.supporter_tasks
      where mother_id = actor and client_key = p_client_key;
    if existing.id is not null then
      if existing.client_payload_hash is not null and existing.client_payload_hash <> payload_hash then
        raise exception 'Retry key reused with a different task' using errcode = '40001'; end if;
      return existing.id;
    end if;
  end if;
  task_id := public.prohor_assign_support_task(p_connection, p_kind, p_note, coalesce(p_note_visible, true));
  update public.supporter_tasks
    set client_key = p_client_key, due_at = p_due_at, priority = p_priority,
        client_payload_hash = case when p_client_key is null then null else payload_hash end
    where id = task_id;
  return task_id;
end;
$$;

-- Backfill hashes for tasks assigned before this migration so their retry
-- keys also compare payloads (canonical form matches the function above).
update public.supporter_tasks t
   set client_payload_hash = md5(concat_ws('|', t.connection_id::text, t.kind, coalesce(t.note, ''),
     coalesce(t.note_visible, true)::text,
     coalesce(floor(extract(epoch from t.due_at) * 1000)::bigint::text, ''),
     coalesce(t.priority, '')))
 where t.client_key is not null and t.client_payload_hash is null;

-- 4) Consent list: no phantom sharing. A grant reaches a provider only via
-- request_grants -> an open request with unrevoked permission
-- (provider_access/provider_dto); a standalone grant (e.g. created from
-- Shusthota sharing) is seen by nobody yet. The list now labels standalone
-- grants (standalone=true, requestId=null) so sharing UI cannot present
-- them as active sharing, names the carrying request otherwise, and
-- excludes grants whose only request is closed or permission-revoked
-- (natural close never revoked the grant, so it lingered as "sharing").
-- Standalone grants stay listed so the mother can still stop them.
create or replace function public.mvp_care_list_consents_page(
  p_limit integer default 200, p_after_created_at timestamptz default null, p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); items jsonb; last_created timestamptz; last_id uuid; has_more boolean;
begin
  if actor_id is null or not public.mvp_private_is_mother() then
    raise exception using errcode='42501',message='Access denied';
  end if;
  if p_limit is null or p_limit not between 1 and 200
     or (p_after_created_at is null) <> (p_after_id is null)
     or (p_after_created_at is not null and not isfinite(p_after_created_at)) then
    raise exception using errcode='22023',message='Invalid page'; end if;
  select coalesce(jsonb_agg(x.dto order by x.created_at desc, x.id desc), '[]'::jsonb),
         (array_agg(x.created_at order by x.created_at desc, x.id desc))[p_limit],
         (array_agg(x.id order by x.created_at desc, x.id desc))[p_limit],
         count(*) > p_limit
    into items, last_created, last_id, has_more
    from (
      select c.created_at, c.id,
        prohor_care.consent_dto(c) || jsonb_build_object(
          'standalone', active.request_id is null and not exists(
            select 1 from prohor_care.request_grants l where l.grant_id = c.id),
          'requestId', active.request_id) as dto
      from prohor_care.consent_grants c
      left join lateral (
        select l.request_id from prohor_care.request_grants l
          join prohor_care.support_requests r on r.id = l.request_id
          left join prohor_care.request_permissions p on p.request_id = r.id
         where l.grant_id = c.id and r.status <> 'closed'
           and (p.request_id is null or p.revoked_at is null)
         order by r.created_at desc limit 1
      ) active on true
      where c.owner_user_id = actor_id
        and c.revoked_at is null
        and c.starts_at <= clock_timestamp()
        and c.expires_at > clock_timestamp()
        -- Exclude grants linked only to closed/revoked requests (phantom);
        -- keep standalone grants (labelled) and actively-carried grants.
        and (active.request_id is not null or not exists(
          select 1 from prohor_care.request_grants l where l.grant_id = c.id))
        and (p_after_id is null or (c.created_at, c.id) < (p_after_created_at, p_after_id))
      order by c.created_at desc, c.id desc
      limit p_limit + 1
    ) x;
  if has_more then
    select coalesce(jsonb_agg(elem order by ord), '[]'::jsonb) into items
      from jsonb_array_elements(items) with ordinality as e(elem, ord) where ord <= p_limit;
  end if;
  return jsonb_build_object('items', items, 'nextCursor',
    case when has_more then jsonb_build_object('createdAt', last_created, 'id', last_id) else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;

-- Legacy single-shot list keeps working with the same phantom rules
-- (first page of 100, labelled); the route aggregates the paged RPC.
create or replace function public.mvp_care_list_consents()
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  return (public.mvp_care_list_consents_page(100, null, null) -> 'items');
exception when others then perform prohor_care.fail(sqlstate); return null;
end;
$$;

do $$ declare fn record; begin
  for fn in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('prohor_support_tasks_page','prohor_assign_support_task_v2',
      'mvp_care_list_consents_page','mvp_care_list_consents','mvp_care_provider_requests') loop
    execute format('alter function %s owner to postgres', fn.signature);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', fn.signature);
  end loop;
end $$;
grant execute on function
  public.prohor_support_tasks_page(integer, timestamptz, uuid),
  public.prohor_assign_support_task_v2(uuid, text, text, boolean, uuid, timestamptz, text),
  public.mvp_care_list_consents_page(integer, timestamptz, uuid),
  public.mvp_care_list_consents(),
  public.mvp_care_provider_requests(integer, timestamptz, uuid)
  to authenticated;

notify pgrst, 'reload schema';
commit;
