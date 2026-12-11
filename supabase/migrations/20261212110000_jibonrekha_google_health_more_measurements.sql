begin;
-- Additive: encrypted columns for the measurements added in metrics.ts (normalization v1).
alter table public.jibonrekha_google_health_sleep_days
    add column resting_ciphertext text,
    add column hrv_ciphertext text,
    add column exercise_ciphertext text,
    add column energy_ciphertext text,
    add column latest_heart_ciphertext text;

-- One commit for every metric. p_metrics maps an allowlisted key to an array of
-- {local_date, ciphertext}; a missing or null key means "this metric failed or was not
-- permitted" and leaves its stored history untouched. Range metrics replace the whole
-- window (so a provider correction or deletion is reflected); "latest" replaces only the
-- days it sends. The sync lease check keeps stale writes out after disconnect or deletion.
create function public.jibonrekha_commit_google_health_v2(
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
        ('latest_heart', 'latest_heart_ciphertext', false)
    ) as allowlist(key, col, whole_range) loop
        rows := p_metrics -> metric.key;
        if rows is null or jsonb_typeof(rows) <> 'array' then continue; end if;
        if metric.whole_range then
            execute format('update public.jibonrekha_google_health_sleep_days set %I = null
                where owner_id = $1 and local_date between $2 and $3', metric.col) using p_owner, p_from, p_through;
        end if;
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
      and energy_ciphertext is null and latest_heart_ciphertext is null;
    return true;
end;
$$;
revoke all on function public.jibonrekha_commit_google_health_v2(uuid, uuid, date, date, jsonb) from public, anon, authenticated;
grant execute on function public.jibonrekha_commit_google_health_v2(uuid, uuid, date, date, jsonb) to service_role;
commit;
