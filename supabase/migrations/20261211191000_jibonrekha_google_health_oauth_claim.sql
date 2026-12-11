begin;
alter table public.jibonrekha_google_health_oauth_transactions add column claimed_at timestamptz;
grant update (claimed_at) on public.jibonrekha_google_health_oauth_transactions to service_role;

create function public.jibonrekha_finish_google_health_oauth(
    p_state text, p_owner uuid, p_session uuid, p_ciphertext text, p_scopes text[]
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    delete from public.jibonrekha_google_health_oauth_transactions
    where state_hash = p_state and owner_id = p_owner and session_id = p_session
        and claimed_at is not null and expires_at > now();
    if not found then return false; end if;
    insert into public.jibonrekha_google_health_connections(owner_id, refresh_token_ciphertext, granted_scopes)
        values (p_owner, p_ciphertext, p_scopes)
        on conflict (owner_id) do update set
            refresh_token_ciphertext = excluded.refresh_token_ciphertext,
            granted_scopes = excluded.granted_scopes,
            connected_at = now(),
            last_sync_at = null;
    return true;
end;
$$;
revoke all on function public.jibonrekha_finish_google_health_oauth(text, uuid, uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.jibonrekha_finish_google_health_oauth(text, uuid, uuid, text, text[]) to service_role;
commit;
