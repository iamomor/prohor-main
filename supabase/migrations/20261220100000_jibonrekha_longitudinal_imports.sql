begin;

alter table public.jibonrekha_google_health_connections add column if not exists history_through date;
alter table public.jibonrekha_google_health_sleep_days add column if not exists distance_ciphertext text, add column if not exists oxygen_ciphertext text;

-- Allow bounded historical phone batches. Existing ownership, leases and idempotency remain in force.

create or replace function public.jr_phone_import(p_token text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid;
    changed integer;
    today date := (now() at time zone 'Asia/Dhaka')::date;
begin
    -- The row lock orders imports, relinking, revocation and deletion.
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
    on conflict(owner_user_id,local_date) do update
        set steps=excluded.steps, origin_package=excluded.origin_package, read_at=excluded.read_at,
            received_at=case when (current.steps,current.origin_package) is distinct from (excluded.steps,excluded.origin_package) then now() else current.received_at end,
            revision=current.revision+case when (current.steps,current.origin_package) is distinct from (excluded.steps,excluded.origin_package) then 1 else 0 end
        where current.read_at < excluded.read_at;
    get diagnostics changed = row_count;
    return jsonb_build_object('status','accepted','processed',changed);
end $$;

create or replace function public.jr_phone_import_metrics(p_token text, p_rows jsonb, p_metrics jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    me uuid;
    steps_result jsonb;
    changed integer;
    today date := (now() at time zone 'Asia/Dhaka')::date;
begin
    -- Reuse token/membership validation and hold the same link lock for both writes.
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
    on conflict (owner_user_id,local_date,metric) do update
        set value=excluded.value, origin_package=excluded.origin_package, measured_at=excluded.measured_at, read_at=excluded.read_at,
            received_at=case when (current.value,current.origin_package,current.measured_at)
                is distinct from (excluded.value,excluded.origin_package,excluded.measured_at) then now() else current.received_at end
        where current.read_at < excluded.read_at;
    get diagnostics changed = row_count;
    return steps_result || jsonb_build_object('metricsProcessed',changed);
end $$;

-- Preserve stored Google values across missing or delayed provider responses.

create or replace function public.jibonrekha_commit_google_health_v2(
    p_owner uuid, p_sync uuid, p_from date, p_through date, p_metrics jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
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
        execute format('insert into public.jibonrekha_google_health_sleep_days(owner_id, local_date, %1$I)
            select $1, row.local_date, row.ciphertext from jsonb_to_recordset($2) as row(local_date date, ciphertext text)
            where row.local_date between $3 and $4 and row.ciphertext is not null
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

commit;
