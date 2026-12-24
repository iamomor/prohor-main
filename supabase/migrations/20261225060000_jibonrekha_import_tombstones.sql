-- Jibonrekha round-2 slice E, migration 2 of 4: imported-data deletion
-- propagation + tombstones (M34).
--
-- Semantics: deleting imported data (Google "delete imports", disconnect,
-- phone revoke-with-delete, or jr_delete_import_range) records a tombstone
-- for the deleted date range, so the next sync/import cannot resurrect it.
-- A fresh consent clears the tombstone: reconnecting Google
-- (jibonrekha_finish_bound_google_health_oauth) or preparing a new phone
-- link (jr_phone_prepare) is the mother asking for imports again. New data
-- after the tombstoned range still syncs normally. Bluetooth pulse has no
-- tombstone: every save is an explicit tap with consent, and its delete
-- already removes all saved pulses.
--
-- Also restores whole-range replacement in the Google commit: when a
-- metric key is present in p_metrics its fetch succeeded (a failed metric
-- is absent, an all-malformed metric throws in sync.ts), so dates missing
-- from the sent rows were deleted/corrected at Google and their stored
-- ciphertext is nulled. 20261220100000 had dropped this, so provider-side
-- deletions never propagated.
--
-- Apply order: after 20261225050000, before 20261225070000/80000. Code is
-- graceful before this runs (tombstone-clear call treats a missing RPC as
-- pre-migration; everything else here is server-side behaviour only).
--
-- Pre-check (read-only):
--   select to_regclass('public.jr_import_tombstones');
-- Verification (after apply; expect the tombstone table, and after a test
-- delete-imports on a synthetic account one google tombstone row):
--   select source, range_from, range_to, reason from public.jr_import_tombstones;
--   select pg_get_functiondef('public.jibonrekha_commit_google_health_v2(uuid,uuid,date,date,jsonb)'::regprocedure)
--     like '%jr_import_tombstoned%';
-- Rollback: re-apply the function bodies from 20261220100000 (commit v2,
-- phone imports), 20261221100000 (observations import, phone revoke),
-- 20261219090000 (phone prepare), 20261212100000 (finish bound) and
-- 20261211192000 (delete google sleep), then drop jr_import_tombstones
-- and the jr_*tombstone*/jr_delete_import_range functions.
begin;

create table if not exists public.jr_import_tombstones (
    owner_user_id uuid not null references public.profiles(user_id) on delete cascade,
    source text not null check (source in ('google', 'phone')),
    range_from date not null,
    range_to date not null,
    reason text not null default 'deleted' check (char_length(reason) between 1 and 60),
    created_at timestamptz not null default clock_timestamp(),
    primary key (owner_user_id, source, range_from, range_to),
    check (range_from <= range_to)
);
alter table public.jr_import_tombstones enable row level security;
alter table public.jr_import_tombstones force row level security;
revoke all on public.jr_import_tombstones from public, anon, authenticated, service_role;
grant select on public.jr_import_tombstones to authenticated;
drop policy if exists jr_import_tombstones_owner_read on public.jr_import_tombstones;
create policy jr_import_tombstones_owner_read on public.jr_import_tombstones
    for select to authenticated
    using (owner_user_id = (select auth.uid())
        and (select public.mvp_private_is_mother()));

create or replace function public.jr_import_tombstoned(p_owner uuid, p_source text, p_date date)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.jr_import_tombstones
        where owner_user_id = p_owner and source = p_source
          and p_date between range_from and range_to);
$$;
revoke all on function public.jr_import_tombstoned(uuid, text, date)
    from public, anon, authenticated, service_role;

create or replace function public.jr_add_import_tombstone(
    p_owner uuid, p_source text, p_from date, p_to date, p_reason text)
returns void language sql security definer set search_path = '' as $$
    insert into public.jr_import_tombstones(owner_user_id, source, range_from, range_to, reason)
    values (p_owner, p_source, p_from, p_to, p_reason)
    on conflict (owner_user_id, source, range_from, range_to) do nothing;
$$;
revoke all on function public.jr_add_import_tombstone(uuid, text, date, date, text)
    from public, anon, authenticated, service_role;

-- Fresh-consent clearing, called by the consent-shrink re-sync path.
create or replace function public.jr_clear_import_tombstones(p_owner uuid, p_source text)
returns void language sql security definer set search_path = '' as $$
    delete from public.jr_import_tombstones
     where owner_user_id = p_owner and source = p_source;
$$;
revoke all on function public.jr_clear_import_tombstones(uuid, text)
    from public, anon, authenticated;
grant execute on function public.jr_clear_import_tombstones(uuid, text) to service_role;

-- Whole-range delete for one source, for a future range-delete UI (none is
-- wired yet; that needs its own UI approval). Deletes and tombstones the
-- same range atomically and returns how many rows went.
create or replace function public.jr_delete_import_range(p_source text, p_from date, p_to date)
returns integer language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    removed integer := 0;
    part integer;
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    if p_source not in ('google', 'phone') or p_from is null or p_to is null or p_from > p_to then
        raise exception 'invalid range' using errcode = '22023';
    end if;
    if p_source = 'google' then
        delete from public.jibonrekha_google_health_sleep_days
            where owner_id = me and local_date between p_from and p_to;
        get diagnostics removed = row_count;
    else
        delete from public.jibonrekha_phone_steps
            where owner_user_id = me and local_date between p_from and p_to;
        get diagnostics removed = row_count;
        delete from public.jibonrekha_phone_metrics
            where owner_user_id = me and local_date between p_from and p_to;
        get diagnostics part = row_count; removed := removed + part;
        delete from public.jibonrekha_connected_observations
            where owner_user_id = me and transport = 'health_connect'
              and local_date between p_from and p_to;
        get diagnostics part = row_count; removed := removed + part;
    end if;
    perform public.jr_add_import_tombstone(me, p_source, p_from, p_to, 'range-delete');
    return removed;
end;
$$;
revoke all on function public.jr_delete_import_range(text, date, date) from public, anon;
grant execute on function public.jr_delete_import_range(text, date, date) to authenticated;

-- Google: delete-imports/disconnect now tombstones everything up to today
-- (Dhaka), so a still-connected account's next sync cannot resurrect it.
create or replace function public.jibonrekha_delete_google_health_sleep(p_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
    update public.jibonrekha_google_health_connections
    set sync_id = null, last_sync_at = null where owner_id = p_owner;
    delete from public.jibonrekha_google_health_sleep_days where owner_id = p_owner;
    perform public.jr_add_import_tombstone(p_owner, 'google', date '2000-01-01',
        (now() at time zone 'Asia/Dhaka')::date, 'delete-imports');
end;
$$;
revoke all on function public.jibonrekha_delete_google_health_sleep(uuid)
    from public, anon, authenticated;
grant execute on function public.jibonrekha_delete_google_health_sleep(uuid) to service_role;

-- Google commit: whole-range replacement per present metric + tombstone
-- dates are never re-inserted. Body otherwise matches 20261220100000,
-- including distance/oxygen as non-whole-range columns.
create or replace function public.jibonrekha_commit_google_health_v2(
    p_owner uuid, p_sync uuid, p_from date, p_through date, p_metrics jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
    metric record;
    rows jsonb;
begin
    if p_metrics is null or jsonb_typeof(p_metrics) <> 'object' then return false; end if;
    perform 1 from public.jibonrekha_google_health_connections
    where owner_id = p_owner and sync_id = p_sync for update;
    if not found then return false; end if;
    for metric in select * from (values
        ('sleep', 'ciphertext', true), ('steps', 'steps_ciphertext', true), ('heart', 'heart_ciphertext', true),
        ('weight', 'weight_ciphertext', true), ('resting', 'resting_ciphertext', true), ('hrv', 'hrv_ciphertext', true),
        ('exercise', 'exercise_ciphertext', true), ('energy', 'energy_ciphertext', true),
        ('latest_heart', 'latest_heart_ciphertext', false), ('distance', 'distance_ciphertext', false),
        ('oxygen', 'oxygen_ciphertext', false)
    ) as allowlist(key, col, whole_range) loop
        rows := p_metrics -> metric.key;
        if rows is null or jsonb_typeof(rows) <> 'array' then continue; end if;
        if metric.whole_range then
            execute format('update public.jibonrekha_google_health_sleep_days set %I = null
                where owner_id = $1 and local_date between $2 and $3', metric.col)
                using p_owner, p_from, p_through;
        end if;
        execute format('insert into public.jibonrekha_google_health_sleep_days(owner_id, local_date, %1$I)
            select $1, row.local_date, row.ciphertext from jsonb_to_recordset($2) as row(local_date date, ciphertext text)
            where row.local_date between $3 and $4 and row.ciphertext is not null
              and not public.jr_import_tombstoned($1, ''google'', row.local_date)
            on conflict (owner_id, local_date) do update set %1$I = excluded.%1$I, imported_at = now()', metric.col)
            using p_owner, rows, p_from, p_through;
    end loop;
    update public.jibonrekha_google_health_connections set sync_id = null, last_sync_at = now()
    where owner_id = p_owner and sync_id = p_sync;
    delete from public.jibonrekha_google_health_sleep_days
    where owner_id = p_owner and local_date between p_from and p_through
      and ciphertext is null and steps_ciphertext is null and heart_ciphertext is null and weight_ciphertext is null
      and resting_ciphertext is null and hrv_ciphertext is null and exercise_ciphertext is null
      and energy_ciphertext is null and latest_heart_ciphertext is null and distance_ciphertext is null and oxygen_ciphertext is null;
    return true;
end;
$$;
revoke all on function public.jibonrekha_commit_google_health_v2(uuid, uuid, date, date, jsonb)
    from public, anon, authenticated;
grant execute on function public.jibonrekha_commit_google_health_v2(uuid, uuid, date, date, jsonb)
    to service_role;

-- Reconnecting is fresh consent: clear google tombstones. Body otherwise
-- matches 20261212100000.
create or replace function public.jibonrekha_finish_bound_google_health_oauth(
    p_state text, p_owner uuid, p_session uuid, p_ciphertext text, p_scopes text[], p_identity text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
    previous_identity text;
    had_connection boolean;
begin
    if p_identity is null or length(p_identity) < 32 then return false; end if;
    select health_user_hash into previous_identity
    from public.jibonrekha_google_health_connections where owner_id = p_owner for update;
    had_connection := found;
    if not public.jibonrekha_finish_google_health_oauth(p_state, p_owner, p_session, p_ciphertext, p_scopes)
        then return false; end if;
    if had_connection and previous_identity is distinct from p_identity then
        delete from public.jibonrekha_google_health_sleep_days where owner_id = p_owner;
    end if;
    delete from public.jr_import_tombstones where owner_user_id = p_owner and source = 'google';
    update public.jibonrekha_google_health_connections
    set identity_verified_at = now(), health_user_hash = p_identity where owner_id = p_owner;
    return true;
end;
$$;
revoke all on function public.jibonrekha_finish_bound_google_health_oauth(text, uuid, uuid, text, text[], text)
    from public, anon, authenticated;
grant execute on function public.jibonrekha_finish_bound_google_health_oauth(text, uuid, uuid, text, text[], text)
    to service_role;

-- Phone: preparing a new link is fresh consent and clears phone
-- tombstones; revoke-with-delete tombstones; imports skip tombstoned
-- dates. Bodies otherwise match 20261219090000 / 20261220100000 /
-- 20261221100000 (the latest version of each).
create or replace function public.jr_phone_prepare(p_ticket text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    delete from public.jr_import_tombstones where owner_user_id = me and source = 'phone';
    insert into public.jibonrekha_phone_links(owner_user_id,ticket_hash,ticket_expires_at)
        values (me,p_ticket,now() + interval '5 minutes')
    on conflict (owner_user_id) do update set ticket_hash = excluded.ticket_hash, ticket_expires_at = excluded.ticket_expires_at;
end $$;
revoke all on function public.jr_phone_prepare(text) from public, anon;
grant execute on function public.jr_phone_prepare(text) to authenticated;

create or replace function public.jr_phone_revoke(p_delete boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    delete from public.jibonrekha_phone_links where owner_user_id = me;
    if p_delete then
        delete from public.jibonrekha_phone_steps where owner_user_id = me;
        delete from public.jibonrekha_phone_metrics where owner_user_id = me;
        delete from public.jibonrekha_connected_observations where owner_user_id = me and transport = 'health_connect';
        perform public.jr_add_import_tombstone(me, 'phone', date '2000-01-01',
            (now() at time zone 'Asia/Dhaka')::date, 'revoke-delete');
    end if;
end $$;
revoke all on function public.jr_phone_revoke(boolean) from public, anon;
grant execute on function public.jr_phone_revoke(boolean) to authenticated;

create or replace function public.jr_phone_import(p_token text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid;
    changed integer;
    today date := (now() at time zone 'Asia/Dhaka')::date;
begin
    select owner_user_id into me from public.jibonrekha_phone_links
        where token_hash = p_token and token_expires_at > now() for update;
    if me is null or not public.jr_phone_mother(me) then
        return null;
    end if;
    if jsonb_typeof(p_rows) is distinct from 'array' then
        raise exception 'invalid phone sample batch' using errcode = '22023';
    end if;
    if jsonb_array_length(p_rows) > 7 then
        raise exception 'invalid phone sample batch' using errcode = '22023';
    end if;
    if exists(select from jsonb_to_recordset(p_rows) as x(local_date date, steps integer, origin_package text, read_at timestamptz)
            where local_date is null or local_date not between today - 365 and today or steps is null
               or read_at is null or read_at > now() + interval '5 minutes'
               or (read_at at time zone 'Asia/Dhaka')::date < local_date) then
        raise exception 'invalid phone sample date' using errcode = '22023';
    end if;
    insert into public.jibonrekha_phone_steps as current(owner_user_id,local_date,steps,origin_package,read_at)
    select me,local_date,steps,origin_package,read_at
        from jsonb_to_recordset(p_rows) as x(local_date date, steps integer, origin_package text, read_at timestamptz)
        where not public.jr_import_tombstoned(me, 'phone', local_date)
    on conflict(owner_user_id,local_date) do update
        set steps=excluded.steps, origin_package=excluded.origin_package, read_at=excluded.read_at,
            received_at=case when (current.steps,current.origin_package) is distinct from (excluded.steps,excluded.origin_package) then now() else current.received_at end,
            revision=current.revision+case when (current.steps,current.origin_package) is distinct from (excluded.steps,excluded.origin_package) then 1 else 0 end
        where current.read_at < excluded.read_at;
    get diagnostics changed = row_count;
    return jsonb_build_object('status','accepted','processed',changed);
end $$;
revoke all on function public.jr_phone_import(text, jsonb) from public, anon, authenticated;
grant execute on function public.jr_phone_import(text, jsonb) to service_role;

create or replace function public.jr_phone_import_metrics(p_token text, p_rows jsonb, p_metrics jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid;
    steps_result jsonb;
    changed integer;
    today date := (now() at time zone 'Asia/Dhaka')::date;
begin
    steps_result := public.jr_phone_import(p_token, p_rows);
    if steps_result is null then return null; end if;
    select owner_user_id into strict me from public.jibonrekha_phone_links where token_hash = p_token;
    if jsonb_typeof(p_metrics) is distinct from 'array' then
        raise exception 'invalid phone metric batch' using errcode = '22023';
    end if;
    if jsonb_array_length(p_metrics) > 42 or exists (
        select from jsonb_to_recordset(p_metrics) as x(local_date date, metric text, read_at timestamptz)
        where local_date is null or local_date not between today - 365 and today
            or metric is null or read_at is null or read_at > now() + interval '5 minutes'
            or (read_at at time zone 'Asia/Dhaka')::date < local_date
    ) then
        raise exception 'invalid phone metric batch' using errcode = '22023';
    end if;
    insert into public.jibonrekha_phone_metrics as current(owner_user_id,local_date,metric,value,origin_package,measured_at,read_at)
    select me,local_date,metric,value,origin_package,measured_at,read_at
    from jsonb_to_recordset(p_metrics) as x(local_date date,metric text,value numeric,origin_package text,measured_at timestamptz,read_at timestamptz)
    where not public.jr_import_tombstoned(me, 'phone', local_date)
    on conflict (owner_user_id,local_date,metric) do update
        set value=excluded.value, origin_package=excluded.origin_package, measured_at=excluded.measured_at, read_at=excluded.read_at,
            received_at=case when (current.value,current.origin_package,current.measured_at)
                is distinct from (excluded.value,excluded.origin_package,excluded.measured_at) then now() else current.received_at end
        where current.read_at < excluded.read_at;
    get diagnostics changed = row_count;
    return steps_result || jsonb_build_object('metricsProcessed',changed);
end $$;
revoke all on function public.jr_phone_import_metrics(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.jr_phone_import_metrics(text, jsonb, jsonb) to service_role;

create or replace function public.jr_phone_import_observations(p_token text, p_rows jsonb, p_metrics jsonb, p_observations jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid;
    output jsonb;
    affected integer;
    today date := (now() at time zone 'Asia/Dhaka')::date;
begin
    output := public.jr_phone_import_metrics(p_token, p_rows, p_metrics);
    if output is null then return null; end if;
    select owner_user_id into strict me from public.jibonrekha_phone_links where token_hash = p_token;
    if jsonb_typeof(p_observations) is distinct from 'array' or jsonb_array_length(p_observations) > 12 then
        raise exception 'invalid observations' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(p_observations) r
        where (r->>'observed_at')::timestamptz > now() + interval '5 minutes'
           or (r->>'source_revision')::timestamptz > now() + interval '5 minutes'
           or (r->>'local_date')::date not between today - 365 and today
           or (r->>'local_date')::date <> ((r->>'observed_at')::timestamptz at time zone 'Asia/Dhaka')::date
           or r->>'kind' = 'blood_pressure' and not coalesce(
                (r->>'value')::numeric between 20 and 400 and (r->>'secondary')::numeric between 10 and 300
                and (r->>'value')::numeric > (r->>'secondary')::numeric, false))
    then raise exception 'invalid observation values or dates' using errcode = '22023'; end if;
    insert into public.jibonrekha_connected_observations as current
        (owner_user_id, transport, kind, record_key, local_date, observed_at, revision_at, writer, detail)
    select me, 'health_connect', r->>'kind', r->>'record_key', (r->>'local_date')::date, (r->>'observed_at')::timestamptz,
        (r->>'source_revision')::timestamptz, r->>'origin_package',
        r - array['kind','record_key','local_date','observed_at','source_revision','origin_package']
    from jsonb_array_elements(p_observations) r
    where not public.jr_import_tombstoned(me, 'phone', (r->>'local_date')::date)
    on conflict (owner_user_id, transport, kind, record_key) do update set
        local_date=excluded.local_date, observed_at=excluded.observed_at, revision_at=excluded.revision_at,
        writer=excluded.writer, detail=excluded.detail, saved_at=now()
    where excluded.revision_at > current.revision_at;
    get diagnostics affected = row_count;
    return output || jsonb_build_object('observationsProcessed', affected);
end $$;
revoke all on function public.jr_phone_import_observations(text, jsonb, jsonb, jsonb)
    from public, anon, authenticated;
grant execute on function public.jr_phone_import_observations(text, jsonb, jsonb, jsonb) to service_role;

commit;
