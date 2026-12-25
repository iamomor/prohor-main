-- Jibonrekha round-2 slice E, migration 1 of 4: durable rate limiting (M31)
-- and consent records (M36).
--
-- Apply order: after 20261225040000_jibonrekha_qa_fixes.sql, before
-- 20261225060000 (tombstones), 20261225070000 (direct-write lockdown) and
-- 20261225080000 (dead RPC revoke). Code is graceful before this runs:
-- a missing RPC (PGRST202) means "not applied yet" and writes proceed.
-- After it runs, a rate-limit refusal is 429 and any other limiter error
-- fails closed (503) in the API routes; consent recording fails closed
-- only for connect/save actions, never for disconnect/delete/print.
--
-- Pre-check (read-only, expect no rows before first apply):
--   select to_regclass('public.jr_rate_limit_events'),
--          to_regclass('public.jr_consent_events');
-- Verification (after apply):
--   select proname from pg_proc where proname like 'jr\_rate\_limit%'
--      or proname like 'jr\_record\_consent%' order by 1;
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_name in ('jr_rate_limit_events','jr_consent_events')
--    order by 1,2;  -- expect only authenticated SELECT on jr_consent_events
-- Rollback: drop the four jr_rate_limit*/jr_record_consent* functions and
-- both tables; routes then treat the RPCs as pre-migration again.
begin;

-- One row per allowed call, pruned to a day inside the limiter, mirroring
-- prohor_care.rate_limit_events (20261224060000). No health data here.
create table if not exists public.jr_rate_limit_events (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null references public.profiles(user_id) on delete cascade,
    action text not null check (char_length(action) between 1 and 60),
    created_at timestamptz not null default clock_timestamp()
);
create index if not exists jr_rate_limit_events_owner_action_time
    on public.jr_rate_limit_events(owner_user_id, action, created_at desc);
alter table public.jr_rate_limit_events enable row level security;
alter table public.jr_rate_limit_events force row level security;
revoke all on public.jr_rate_limit_events from public, anon, authenticated, service_role;

-- Consent events: when, what kind, granted or withdrawn, and a small
-- scope object (categories/document kind only; routes never send health
-- values, and the RPC caps the scope size). Owner may read her own rows;
-- nobody writes directly, only through the definer RPCs below.
create table if not exists public.jr_consent_events (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null references public.profiles(user_id) on delete cascade,
    kind text not null check (kind in (
        'google_health_connect', 'google_health_connected',
        'google_health_disconnect', 'google_health_delete_imports',
        'bluetooth_pulse_save', 'bluetooth_pulse_delete',
        'phone_link_prepare', 'phone_revoke', 'print', 'share')),
    granted boolean not null,
    scope jsonb not null default '{}'::jsonb
        check (jsonb_typeof(scope) = 'object' and pg_column_size(scope) <= 2048),
    created_at timestamptz not null default clock_timestamp()
);
create index if not exists jr_consent_events_owner_time
    on public.jr_consent_events(owner_user_id, created_at desc);
alter table public.jr_consent_events enable row level security;
alter table public.jr_consent_events force row level security;
revoke all on public.jr_consent_events from public, anon, authenticated, service_role;
grant select on public.jr_consent_events to authenticated;
drop policy if exists jr_consent_events_owner_read on public.jr_consent_events;
create policy jr_consent_events_owner_read on public.jr_consent_events
    for select to authenticated
    using (owner_user_id = (select auth.uid())
        and (select public.mvp_private_is_mother()));

-- Internal limiter. Limits are per owner+action per rolling hour and are
-- deliberately generous for a mother (autosave, retries, several devices);
-- they exist to stop a runaway or stolen-token client minting unbounded
-- rows, not to ration normal use. Unknown actions get the default cap.
create or replace function public.jr_rate_limit_check(p_owner uuid, p_action text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
    allowed integer;
    recent integer;
begin
    if p_owner is null or p_action is null or char_length(p_action) not between 1 and 60 then
        return false;
    end if;
    allowed := case p_action
        when 'jr-save' then 300
        when 'jr-daily-save' then 600
        when 'jr-note-delete' then 120
        when 'jr-bluetooth-save' then 600
        when 'jr-phone-import' then 120
        when 'jr-google-connect' then 20
        when 'jr-google-sync' then 60
        when 'jr-consent' then 120
        else 120 end;
    perform pg_advisory_xact_lock(hashtextextended(p_owner::text || ':' || p_action, 0));
    delete from public.jr_rate_limit_events
        where owner_user_id = p_owner and action = p_action
          and created_at < clock_timestamp() - interval '1 day';
    select count(*) into recent from public.jr_rate_limit_events
        where owner_user_id = p_owner and action = p_action
          and created_at > clock_timestamp() - interval '1 hour';
    if recent >= allowed then return false; end if;
    insert into public.jr_rate_limit_events(owner_user_id, action) values (p_owner, p_action);
    return true;
end;
$$;
revoke all on function public.jr_rate_limit_check(uuid, text)
    from public, anon, authenticated, service_role;

create or replace function public.jr_rate_limit(p_action text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    return public.jr_rate_limit_check(me, p_action);
end;
$$;
revoke all on function public.jr_rate_limit(text) from public, anon;
grant execute on function public.jr_rate_limit(text) to authenticated;

-- Service-role variant for flows that resolved the owner server-side
-- (bluetooth pulse, Google connect/sync). Never grant to authenticated:
-- it would let a mother spend another account's budget.
create or replace function public.jr_rate_limit_for(p_owner uuid, p_action text)
returns boolean language sql security definer set search_path = '' as $$
    select public.jr_rate_limit_check(p_owner, p_action);
$$;
revoke all on function public.jr_rate_limit_for(uuid, text) from public, anon, authenticated;
grant execute on function public.jr_rate_limit_for(uuid, text) to service_role;

-- Phone-token variant: resolves the owner from the link. Returns null for
-- an unknown/expired token so the import RPC stays the one to answer 401.
create or replace function public.jr_rate_limit_phone(p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid;
begin
    select owner_user_id into me from public.jibonrekha_phone_links
        where token_hash = p_token and token_expires_at > now();
    if me is null then return null; end if;
    return public.jr_rate_limit_check(me, 'jr-phone-import');
end;
$$;
revoke all on function public.jr_rate_limit_phone(text) from public, anon, authenticated;
grant execute on function public.jr_rate_limit_phone(text) to service_role;

create or replace function public.jr_record_consent(p_kind text, p_granted boolean, p_scope jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    insert into public.jr_consent_events(owner_user_id, kind, granted, scope)
    values (me, p_kind, coalesce(p_granted, false), coalesce(p_scope, '{}'::jsonb));
    return true;
end;
$$;
revoke all on function public.jr_record_consent(text, boolean, jsonb) from public, anon;
grant execute on function public.jr_record_consent(text, boolean, jsonb) to authenticated;

create or replace function public.jr_record_consent_for(
    p_owner uuid, p_kind text, p_granted boolean, p_scope jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
    if p_owner is null then return false; end if;
    insert into public.jr_consent_events(owner_user_id, kind, granted, scope)
    values (p_owner, p_kind, coalesce(p_granted, false), coalesce(p_scope, '{}'::jsonb));
    return true;
end;
$$;
revoke all on function public.jr_record_consent_for(uuid, text, boolean, jsonb)
    from public, anon, authenticated;
grant execute on function public.jr_record_consent_for(uuid, text, boolean, jsonb) to service_role;

commit;
