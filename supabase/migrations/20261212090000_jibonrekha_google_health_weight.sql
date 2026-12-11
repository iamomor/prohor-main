begin;
-- Additive: one encrypted weight reading (the day's latest) per imported day.
alter table public.jibonrekha_google_health_sleep_days add column weight_ciphertext text;

create function public.jibonrekha_commit_google_health_measurements(
    p_owner uuid, p_sync uuid, p_from date, p_through date,
    p_sleep jsonb, p_steps jsonb, p_heart jsonb, p_weight jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    if p_sleep is null and p_steps is null and p_heart is null and p_weight is null then return false; end if;
    perform 1 from public.jibonrekha_google_health_connections
    where owner_id = p_owner and sync_id = p_sync for update;
    if not found then return false; end if;
    -- Inlined rather than calling the heart-rate commit, whose cleanup ignores weight-only rows.
    if p_sleep is not null or p_steps is not null then
        if not public.jibonrekha_commit_google_health_days(p_owner, p_sync, p_from, p_through, p_sleep, p_steps)
            then return false; end if;
    else
        update public.jibonrekha_google_health_connections set sync_id = null, last_sync_at = now()
        where owner_id = p_owner and sync_id = p_sync;
    end if;
    if p_heart is not null then
        update public.jibonrekha_google_health_sleep_days set heart_ciphertext = null
        where owner_id = p_owner and local_date between p_from and p_through;
        insert into public.jibonrekha_google_health_sleep_days(owner_id, local_date, heart_ciphertext)
        select p_owner, row.local_date, row.ciphertext
        from jsonb_to_recordset(p_heart) as row(local_date date, ciphertext text)
        where row.local_date between p_from and p_through
        on conflict (owner_id, local_date) do update set heart_ciphertext = excluded.heart_ciphertext;
    end if;
    if p_weight is not null then
        update public.jibonrekha_google_health_sleep_days set weight_ciphertext = null
        where owner_id = p_owner and local_date between p_from and p_through;
        insert into public.jibonrekha_google_health_sleep_days(owner_id, local_date, weight_ciphertext)
        select p_owner, row.local_date, row.ciphertext
        from jsonb_to_recordset(p_weight) as row(local_date date, ciphertext text)
        where row.local_date between p_from and p_through
        on conflict (owner_id, local_date) do update set weight_ciphertext = excluded.weight_ciphertext;
    end if;
    delete from public.jibonrekha_google_health_sleep_days
    where owner_id = p_owner and local_date between p_from and p_through
      and ciphertext is null and steps_ciphertext is null and heart_ciphertext is null and weight_ciphertext is null;
    return true;
end;
$$;
revoke all on function public.jibonrekha_commit_google_health_measurements(uuid, uuid, date, date, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.jibonrekha_commit_google_health_measurements(uuid, uuid, date, date, jsonb, jsonb, jsonb, jsonb) to service_role;
commit;
