begin;

create table public.jibonrekha_phone_metrics (
    owner_user_id uuid not null references public.profiles(user_id) on delete cascade,
    local_date date not null,
    metric text not null,
    value numeric not null,
    origin_package text check (length(origin_package) between 3 and 200 and origin_package ~ '^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$'),
    measured_at timestamptz,
    read_at timestamptz not null,
    received_at timestamptz not null default now(),
    primary key (owner_user_id, local_date, metric),
    check (case metric
        when 'heart_average' then value between 1 and 300
        when 'resting_heart' then value between 1 and 300
        when 'sleep' then value between 0 and 1440
        when 'oxygen_saturation' then value between 0 and 100
        when 'distance' then value between 0 and 1000000
        when 'exercise' then value between 0 and 1440
        else false end),
    check ((measured_at is not null) = (metric in ('resting_heart', 'oxygen_saturation'))),
    check (measured_at is null or (measured_at <= read_at and (measured_at at time zone 'Asia/Dhaka')::date = local_date))
);
alter table public.jibonrekha_phone_metrics enable row level security;
revoke all on public.jibonrekha_phone_metrics from public, anon, authenticated, service_role;
grant select on public.jibonrekha_phone_metrics to authenticated;
create policy jibonrekha_phone_metrics_owner on public.jibonrekha_phone_metrics for select to authenticated
    using (owner_user_id = (select auth.uid()) and (select public.mvp_private_is_mother()));

create function public.jr_phone_import_metrics(p_token text, p_rows jsonb, p_metrics jsonb) returns jsonb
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
        where local_date is null or local_date not between today - 6 and today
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
    end if;
end $$;

revoke all on function public.jr_phone_import_metrics(text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.jr_phone_import_metrics(text,jsonb,jsonb) to service_role;

create function public.jr_phone_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
    me uuid := (select auth.uid());
    connection jsonb;
begin
    if me is null or not coalesce(public.mvp_private_is_mother(),false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    select jsonb_build_object(
        'state', case when token_hash is null then 'unlinked' when token_expires_at > now() then 'linked' else 'expired' end,
        'pending', coalesce(ticket_expires_at > now(),false))
        into connection from public.jibonrekha_phone_links where owner_user_id=me;
    return coalesce(connection, '{"state":"unlinked","pending":false}'::jsonb) || jsonb_build_object(
        'lastSavedAt', greatest(
            (select max(read_at) from public.jibonrekha_phone_steps where owner_user_id=me),
            (select max(read_at) from public.jibonrekha_phone_metrics where owner_user_id=me)),
        'savedTypes', to_jsonb(array(
            select 'steps' where exists(select from public.jibonrekha_phone_steps where owner_user_id=me)
            union select metric from public.jibonrekha_phone_metrics where owner_user_id=me order by 1)));
end $$;
revoke all on function public.jr_phone_state() from public, anon;
grant execute on function public.jr_phone_state() to authenticated;
commit;
