-- Shonket QA fix (2026-12-24). NOT YET APPLIED: the owner runs this himself
-- on the prahor-mvp project. App code degrades honestly before it runs:
-- legacy lists show the latest 50 with a plain note, the rate-limit check
-- logs and allows the existing flow, and safety-card read-back uses the
-- existing list RPC. Idempotent / additive; no data is deleted except the
-- plan contents of a safety card the mother herself stops sharing.
begin;

-- 1) Callback details on the request itself (until now the wizard could only
-- carry the phone inside the purpose text). Nullable; no backfill invented.
alter table prohor_care.support_requests
  add column if not exists callback_phone text
    check (callback_phone is null or callback_phone ~ '^[+]?[0-9]{6,15}$'),
  add column if not exists callback_preferred_time text
    check (callback_preferred_time is null or char_length(btrim(callback_preferred_time)) between 1 and 80);

-- 2) Provider-queue summary DTO: no message body before explicit open.
-- providerMode comes from the existing provider_mode column (always
-- 'simulated' by check constraint), so demo marking is server truth.
create or replace function prohor_care.shonket_summary_dto(r prohor_care.support_requests)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'id',r.id,'createdAt',r.created_at,'updatedAt',r.updated_at,'revision',r.revision,
    'status',r.status,'message','','method',r.method,'concernTypes',r.concern_types,'onset',r.onset,
    'events','[]'::jsonb,'providerMode',r.provider_mode);
$$;
revoke all on function prohor_care.shonket_summary_dto(prohor_care.support_requests)
  from public,anon,authenticated,service_role;

-- 3) Cursor paging for legacy Shonket rows (was a silent latest-50 cap).
create or replace function public.mvp_shonket_my_requests_page(
  p_limit integer default 50,p_after_created_at timestamptz default null,p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('mother'); items jsonb; last_row prohor_care.support_requests;
begin
  if p_limit is null or p_limit not between 1 and 50
    or (p_after_created_at is null)<>(p_after_id is null)
    or (p_after_created_at is not null and not isfinite(p_after_created_at))
    then raise exception using errcode='22023',message='Invalid page'; end if;
  select coalesce(jsonb_agg(
      prohor_care.shonket_dto(rows.request_row,true)
        || jsonb_build_object('providerMode',rows.provider_mode)
      order by rows.created_at desc,rows.id desc),'[]'::jsonb)
    into items from (
      select s as request_row,s.created_at,s.id,s.provider_mode
      from prohor_care.support_requests s
      where s.owner_user_id=actor_id and s.workflow='shonket'
        and (p_after_id is null or (s.created_at,s.id)<(p_after_created_at,p_after_id))
      order by s.created_at desc,s.id desc limit p_limit
    ) rows;
  if jsonb_array_length(items)>0 then
    select * into last_row from prohor_care.support_requests where id=(items->-1->>'id')::uuid;
  end if;
  return jsonb_build_object('items',items,'nextCursor',case when last_row.id is not null and exists(
      select 1 from prohor_care.support_requests r
      where r.owner_user_id=actor_id and r.workflow='shonket'
        and (r.created_at,r.id)<(last_row.created_at,last_row.id))
    then jsonb_build_object('createdAt',last_row.created_at,'id',last_row.id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

create or replace function public.mvp_shonket_provider_requests_page(
  p_limit integer default 50,p_after_created_at timestamptz default null,p_after_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=prohor_care.actor('provider'); items jsonb; last_row prohor_care.support_requests;
begin
  if p_limit is null or p_limit not between 1 and 50
    or (p_after_created_at is null)<>(p_after_id is null)
    or (p_after_created_at is not null and not isfinite(p_after_created_at))
    then raise exception using errcode='22023',message='Invalid page'; end if;
  perform prohor_care.recipient(actor_id);
  select coalesce(jsonb_agg(prohor_care.shonket_summary_dto(rows.request_row)
      order by rows.created_at,rows.id),'[]'::jsonb)
    into items from (
      select s as request_row,s.created_at,s.id from prohor_care.support_requests s
      where s.recipient_user_id=actor_id and s.workflow='shonket'
        and s.status in ('submitted','delivered','acknowledged')
        and prohor_care.provider_access(s,actor_id)
        and (p_after_id is null or (s.created_at,s.id)>(p_after_created_at,p_after_id))
      order by s.created_at,s.id limit p_limit
    ) rows;
  if jsonb_array_length(items)>0 then
    select * into last_row from prohor_care.support_requests where id=(items->-1->>'id')::uuid;
  end if;
  return jsonb_build_object('items',items,'nextCursor',case when last_row.id is not null and exists(
      select 1 from prohor_care.support_requests r
      where r.recipient_user_id=actor_id and r.workflow='shonket'
        and r.status in ('submitted','delivered','acknowledged')
        and prohor_care.provider_access(r,actor_id)
        and (r.created_at,r.id)>(last_row.created_at,last_row.id))
    then jsonb_build_object('createdAt',last_row.created_at,'id',last_row.id)::text else null end);
exception when others then perform prohor_care.fail(sqlstate); return null;
end; $$;

-- 4) Window rate limits for care writes. Returns false when the window is
-- full; the API maps that to a plain-language 429. One row per allowed call.
create table if not exists prohor_care.rate_limit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null,
  action text not null check (char_length(action) between 1 and 60),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists rate_limit_events_actor_action_time
  on prohor_care.rate_limit_events(actor_user_id,action,created_at desc);
alter table prohor_care.rate_limit_events enable row level security;
revoke all on table prohor_care.rate_limit_events from public,anon,authenticated,service_role;

create or replace function public.mvp_shonket_rate_limit(p_action text)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); allowed integer; recent integer;
begin
  if actor_id is null or p_action is null or char_length(p_action) not between 1 and 60 then
    return false;
  end if;
  allowed := case p_action
    when 'create-request' then 10
    when 'safety-card' then 20
    when 'follow-up' then 30
    when 'respond' then 30
    else 60 end;
  perform pg_advisory_xact_lock(hashtext(actor_id::text||':'||p_action));
  delete from prohor_care.rate_limit_events
    where actor_user_id=actor_id and action=p_action
      and created_at<clock_timestamp()-interval '1 day';
  select count(*) into recent from prohor_care.rate_limit_events
    where actor_user_id=actor_id and action=p_action
      and created_at>clock_timestamp()-interval '1 hour';
  if recent>=allowed then return false; end if;
  insert into prohor_care.rate_limit_events(actor_user_id,action) values(actor_id,p_action);
  return true;
end; $$;

-- 5) Safety-card revoke state: stopping keeps an explicit revoked row (plan
-- contents cleared) instead of deleting, so read-back can distinguish
-- "stopped" from "never shared". List RPC hides revoked cards as before.
-- Self-contained: 20261218194000 (table + action check) was never applied
-- to prahor-mvp, so create/widen idempotently first; no-op where it ran.
alter table public.account_access_events
  drop constraint if exists account_access_events_action_check;
alter table public.account_access_events
  add constraint account_access_events_action_check check (action in (
    'onboard','switch','provider_approved','provider_revoked','supporter_invited','supporter_accepted','supporter_revoked',
    'safety_card_shared','safety_card_withdrawn'
  ));
create table if not exists public.shonket_supporter_safety_cards (
  connection_id uuid primary key references public.supporter_connections(id) on delete cascade,
  plan jsonb not null,
  shared_at timestamptz not null default clock_timestamp()
);
alter table public.shonket_supporter_safety_cards enable row level security;
revoke all on table public.shonket_supporter_safety_cards from public, anon, authenticated, service_role;

alter table public.shonket_supporter_safety_cards
  add column if not exists revoked_at timestamptz,
  add column if not exists updated_at timestamptz not null default clock_timestamp();

create or replace function public.prohor_shonket_safety_cards() returns jsonb
language plpgsql security definer set search_path='' as $$
declare active_role text := public.prohor_account_access()->>'activeRole';
begin
  if active_role not in ('mother','supporter') then
    raise exception using errcode='42501', message='Access denied';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'connectionId',c.id,'motherName',p.display_name,'expiresAt',c.expires_at,'plan',s.plan
    ) order by s.shared_at desc), '[]'::jsonb)
    from public.shonket_supporter_safety_cards s join public.supporter_connections c on c.id=s.connection_id
      join public.profiles p on p.user_id=c.mother_id
    where s.revoked_at is null
      and c.accepted_at is not null and c.revoked_at is null and c.expires_at>clock_timestamp()
      and 'emergency_contact'=any(c.scopes)
      and ((active_role='mother' and c.mother_id=auth.uid()) or (active_role='supporter' and c.supporter_id=auth.uid()))
  );
end;
$$;

create or replace function public.prohor_shonket_share_safety_card(p_connection uuid, p_plan jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare supporter uuid;
begin
  if public.prohor_account_access()->>'activeRole' is distinct from 'mother' then
    raise exception using errcode='42501', message='Access denied';
  end if;
  select supporter_id into supporter from public.supporter_connections
    where id=p_connection and mother_id=auth.uid() and 'emergency_contact'=any(scopes)
      and accepted_at is not null and (p_plan is null or (revoked_at is null and expires_at>clock_timestamp()))
    for share;
  if not found then raise exception using errcode='42501', message='Access denied'; end if;
  if p_plan is null then
    update public.shonket_supporter_safety_cards
      set revoked_at=clock_timestamp(), updated_at=clock_timestamp(),
          plan='{"facility":"","contacts":[]}'::jsonb
      where connection_id=p_connection and revoked_at is null;
    if found then
      insert into public.account_access_events(actor_id,subject_id,action,resource_id)
        values(auth.uid(),supporter,'safety_card_withdrawn',p_connection);
    end if;
    return;
  end if;
  if jsonb_typeof(p_plan) is distinct from 'object' or exists (
    select 1 from jsonb_object_keys(p_plan) k where k not in ('facility','contacts')
  ) or jsonb_typeof(p_plan->'facility') is distinct from 'string'
    or char_length(p_plan->>'facility')>120
    or jsonb_typeof(p_plan->'contacts') is distinct from 'array'
  then raise exception using errcode='22023', message='Invalid card'; end if;
  if jsonb_array_length(p_plan->'contacts')>4
    or (btrim(p_plan->>'facility')='' and jsonb_array_length(p_plan->'contacts')=0)
    or exists (select 1 from jsonb_array_elements(p_plan->'contacts') x where jsonb_typeof(x) is distinct from 'object')
  then raise exception using errcode='22023', message='Invalid contacts'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_plan->'contacts') x
    where exists (select 1 from jsonb_object_keys(x) k where k not in ('name','phone','kind'))
      or jsonb_typeof(x->'name') is distinct from 'string' or char_length(btrim(x->>'name')) not between 1 and 60
      or jsonb_typeof(x->'phone') is distinct from 'string' or x->>'phone' !~ '^[+]?[0-9]{6,15}$'
      or jsonb_typeof(x->'kind') is distinct from 'string' or x->>'kind' not in ('driver','donor')
  ) then raise exception using errcode='22023', message='Invalid contacts'; end if;

  insert into public.shonket_supporter_safety_cards(connection_id,plan) values(p_connection,p_plan)
  on conflict(connection_id) do update
    set plan=excluded.plan, shared_at=clock_timestamp(),
        revoked_at=null, updated_at=clock_timestamp()
    where public.shonket_supporter_safety_cards.plan is distinct from excluded.plan
       or public.shonket_supporter_safety_cards.revoked_at is not null;
  if found then
    insert into public.account_access_events(actor_id,subject_id,action,resource_id)
      values(auth.uid(),supporter,'safety_card_shared',p_connection);
  end if;
end;
$$;

-- Read-back state for one connection: shared / stopped / never shared.
create or replace function public.prohor_shonket_safety_card_state(p_connection uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare card public.shonket_supporter_safety_cards;
begin
  if public.prohor_account_access()->>'activeRole' is distinct from 'mother' then
    raise exception using errcode='42501', message='Access denied';
  end if;
  if not exists (select 1 from public.supporter_connections
      where id=p_connection and mother_id=auth.uid()) then
    raise exception using errcode='42501', message='Access denied';
  end if;
  select * into card from public.shonket_supporter_safety_cards where connection_id=p_connection;
  if not found then return jsonb_build_object('state','never_shared'); end if;
  if card.revoked_at is not null then
    return jsonb_build_object('state','stopped','revokedAt',card.revoked_at);
  end if;
  return jsonb_build_object('state','shared','plan',card.plan,'sharedAt',card.shared_at);
end;
$$;

do $$ declare signature regprocedure; begin
  foreach signature in array array[
    'public.mvp_shonket_my_requests_page(integer,timestamptz,uuid)'::regprocedure,
    'public.mvp_shonket_provider_requests_page(integer,timestamptz,uuid)'::regprocedure,
    'public.mvp_shonket_rate_limit(text)'::regprocedure,
    'public.prohor_shonket_safety_cards()'::regprocedure,
    'public.prohor_shonket_share_safety_card(uuid,jsonb)'::regprocedure,
    'public.prohor_shonket_safety_card_state(uuid)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);
    execute format('grant execute on function %s to authenticated',signature);
  end loop;
end; $$;
notify pgrst,'reload schema';
commit;
