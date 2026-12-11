begin;
alter table public.jibonrekha_google_health_connections
    add column sync_id uuid,
    add column sync_started_at timestamptz;

create function public.jibonrekha_reset_google_health_sync()
returns trigger language plpgsql set search_path = '' as $$
begin
    new.sync_id := null;
    new.sync_started_at := null;
    return new;
end;
$$;
create trigger reset_google_health_sync_on_reconnect
before update of connected_at on public.jibonrekha_google_health_connections
for each row execute function public.jibonrekha_reset_google_health_sync();

create table public.jibonrekha_google_health_sleep_days (
    owner_id uuid not null references public.profiles(user_id) on delete cascade,
    local_date date not null,
    ciphertext text not null,
    imported_at timestamptz not null default now(),
    primary key (owner_id, local_date)
);
alter table public.jibonrekha_google_health_sleep_days enable row level security;
alter table public.jibonrekha_google_health_sleep_days force row level security;
revoke all on public.jibonrekha_google_health_sleep_days from public, anon, authenticated;
grant select, insert, update, delete on public.jibonrekha_google_health_sleep_days to service_role;

create function public.jibonrekha_commit_google_health_sleep(
    p_owner uuid, p_sync uuid, p_from date, p_through date, p_rows jsonb, p_refresh text
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    update public.jibonrekha_google_health_connections
    set sync_id = null, last_sync_at = now(),
        refresh_token_ciphertext = coalesce(p_refresh, refresh_token_ciphertext)
    where owner_id = p_owner and sync_id = p_sync;
    if not found then return false; end if;
    delete from public.jibonrekha_google_health_sleep_days
    where owner_id = p_owner and local_date between p_from and p_through;
    insert into public.jibonrekha_google_health_sleep_days(owner_id, local_date, ciphertext)
    select p_owner, row.local_date, row.ciphertext
    from jsonb_to_recordset(p_rows) as row(local_date date, ciphertext text)
    where row.local_date between p_from and p_through;
    return true;
end;
$$;
revoke all on function public.jibonrekha_commit_google_health_sleep(uuid, uuid, date, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.jibonrekha_commit_google_health_sleep(uuid, uuid, date, date, jsonb, text) to service_role;

create function public.jibonrekha_delete_google_health_sleep(p_owner uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
    update public.jibonrekha_google_health_connections
    set sync_id = null, last_sync_at = null where owner_id = p_owner;
    delete from public.jibonrekha_google_health_sleep_days where owner_id = p_owner;
end;
$$;
revoke all on function public.jibonrekha_delete_google_health_sleep(uuid) from public, anon, authenticated;
grant execute on function public.jibonrekha_delete_google_health_sleep(uuid) to service_role;
commit;
