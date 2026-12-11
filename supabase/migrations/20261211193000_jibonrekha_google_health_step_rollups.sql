begin;
alter table public.jibonrekha_google_health_oauth_transactions
    add column requested_scopes text[] not null default '{}';
alter table public.jibonrekha_google_health_sleep_days
    alter column ciphertext drop not null,
    add column steps_ciphertext text;

create function public.jibonrekha_commit_google_health_days(
    p_owner uuid, p_sync uuid, p_from date, p_through date, p_sleep jsonb, p_steps jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    if p_sleep is null and p_steps is null then return false; end if;
    update public.jibonrekha_google_health_connections
    set sync_id = null, last_sync_at = now()
    where owner_id = p_owner and sync_id = p_sync;
    if not found then return false; end if;
    if p_sleep is not null then
        update public.jibonrekha_google_health_sleep_days set ciphertext = null
        where owner_id = p_owner and local_date between p_from and p_through;
        insert into public.jibonrekha_google_health_sleep_days(owner_id, local_date, ciphertext)
        select p_owner, row.local_date, row.ciphertext
        from jsonb_to_recordset(p_sleep) as row(local_date date, ciphertext text)
        where row.local_date between p_from and p_through
        on conflict (owner_id, local_date) do update set ciphertext = excluded.ciphertext, imported_at = now();
    end if;
    if p_steps is not null then
        update public.jibonrekha_google_health_sleep_days set steps_ciphertext = null
        where owner_id = p_owner and local_date between p_from and p_through;
        insert into public.jibonrekha_google_health_sleep_days(owner_id, local_date, steps_ciphertext)
        select p_owner, row.local_date, row.ciphertext
        from jsonb_to_recordset(p_steps) as row(local_date date, ciphertext text)
        where row.local_date between p_from and p_through
        on conflict (owner_id, local_date) do update set steps_ciphertext = excluded.steps_ciphertext, imported_at = now();
    end if;
    return true;
end;
$$;
revoke all on function public.jibonrekha_commit_google_health_days(uuid, uuid, date, date, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.jibonrekha_commit_google_health_days(uuid, uuid, date, date, jsonb, jsonb) to service_role;
commit;
