begin;

alter table public.health_observations add column bp_pair_id uuid;

create function public.jr_save_pressure_pair(p_data jsonb, p_key uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := (select auth.uid());
    upper_value numeric := (p_data->>'systolic')::numeric;
    lower_value numeric := (p_data->>'diastolic')::numeric;
    upper_id uuid;
    lower_id uuid;
    common jsonb := jsonb_build_object('subject', 'mother', 'parentId', p_data->'pregnancyId',
        'observedAt', p_data->'observedAt', 'unit', 'mm[Hg]', 'sourceNote', null);
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    if not coalesce(upper_value between 20 and 400 and lower_value between 10 and 300 and upper_value > lower_value, false)
        or (p_data->>'observedAt')::timestamptz > now() + interval '5 minutes' then
        raise exception 'invalid pressure pair' using errcode = '22023';
    end if;
    upper_id := public.jr_save('observation', common || jsonb_build_object('kind','systolic_blood_pressure','value',upper_value::text), p_key);
    lower_id := public.jr_save('observation', common || jsonb_build_object('kind','diastolic_blood_pressure','value',lower_value::text),
        md5('jibonrekha-pressure-lower:' || p_key::text)::uuid);
    update public.health_observations set bp_pair_id = p_key
      where owner_user_id = me and id in (upper_id, lower_id) and bp_pair_id is null;
    return upper_id;
end $$;
revoke all on function public.jr_save_pressure_pair(jsonb,uuid) from public, anon;
grant execute on function public.jr_save_pressure_pair(jsonb,uuid) to authenticated;

create function public.jr_keep_pressure_pair() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    paired uuid;
    direction text;
    corrected numeric;
    counterpart numeric;
begin
    if new.subject <> 'mother' then return new; end if;
    select bp_pair_id, kind into paired, direction from public.health_observations
      where id = new.old_observation_id and owner_user_id = new.owner_user_id;
    if paired is null then return new; end if;
    perform pg_advisory_xact_lock(hashtextextended(new.owner_user_id::text || ':pressure:' || paired::text, 0));
    select value::numeric into corrected from public.health_observations
      where id = new.new_observation_id and owner_user_id = new.owner_user_id and kind = direction;
    select h.value::numeric into counterpart from public.health_observations h
      where h.owner_user_id = new.owner_user_id and h.bp_pair_id = paired and h.kind <> direction
        and not exists (select 1 from public.jr_observation_corrections c
            where c.owner_user_id = h.owner_user_id and c.subject = 'mother' and c.old_observation_id = h.id);
    if not coalesce(case when direction = 'systolic_blood_pressure'
        then corrected between 20 and 400 and corrected > counterpart
        else corrected between 10 and 300 and corrected < counterpart end, false) then
        raise exception 'invalid pressure pair' using errcode = '22023';
    end if;
    update public.health_observations set bp_pair_id = paired
      where id = new.new_observation_id and owner_user_id = new.owner_user_id;
    return new;
end $$;
revoke all on function public.jr_keep_pressure_pair() from public, anon, authenticated, service_role;
create trigger keep_pressure_pair before insert on public.jr_observation_corrections
    for each row execute function public.jr_keep_pressure_pair();

create table public.jibonrekha_connected_observations (
    owner_user_id uuid not null references public.profiles(user_id) on delete cascade,
    transport text not null check (transport in ('health_connect', 'bluetooth')),
    kind text not null,
    record_key text not null check (record_key ~ '^[A-Za-z0-9_-]{43}$'),
    local_date date not null,
    observed_at timestamptz not null check (isfinite(observed_at)),
    revision_at timestamptz not null check (isfinite(revision_at)),
    saved_at timestamptz not null default now(),
    writer text,
    detail jsonb not null check (jsonb_typeof(detail) = 'object'),
    primary key (owner_user_id, transport, kind, record_key),
    check (transport = 'health_connect' and kind in ('sleep_session', 'exercise_session', 'blood_pressure')
        and writer is not null and char_length(writer) <= 200
        or transport = 'bluetooth' and kind = 'pulse' and writer is null)
);
create index on public.jibonrekha_connected_observations(owner_user_id, local_date, observed_at);
alter table public.jibonrekha_connected_observations enable row level security;
revoke all on public.jibonrekha_connected_observations from public, anon, authenticated, service_role;
grant select on public.jibonrekha_connected_observations to authenticated;
grant select, insert, delete on public.jibonrekha_connected_observations to service_role;
create policy own_connected_observations on public.jibonrekha_connected_observations for select to authenticated
    using (owner_user_id = (select auth.uid()) and (select public.mvp_private_is_mother()));

create function public.jr_phone_import_observations(p_token text, p_rows jsonb, p_metrics jsonb, p_observations jsonb)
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
    on conflict (owner_user_id, transport, kind, record_key) do update set
        local_date=excluded.local_date, observed_at=excluded.observed_at, revision_at=excluded.revision_at,
        writer=excluded.writer, detail=excluded.detail, saved_at=now()
    where excluded.revision_at > current.revision_at;
    get diagnostics affected = row_count;
    return output || jsonb_build_object('observationsProcessed', affected);
end $$;
revoke all on function public.jr_phone_import_observations(text,jsonb,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.jr_phone_import_observations(text,jsonb,jsonb,jsonb) to service_role;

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
    end if;
end $$;

commit;
