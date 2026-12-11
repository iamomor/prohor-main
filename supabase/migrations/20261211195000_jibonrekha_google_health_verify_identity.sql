begin;
alter table public.jibonrekha_google_health_connections add column identity_verified_at timestamptz;

create function public.jibonrekha_finish_verified_google_health_oauth(
    p_state text, p_owner uuid, p_session uuid, p_ciphertext text, p_scopes text[]
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
    if not public.jibonrekha_finish_google_health_oauth(p_state, p_owner, p_session, p_ciphertext, p_scopes)
        then return false; end if;
    update public.jibonrekha_google_health_connections
    set identity_verified_at = now() where owner_id = p_owner;
    return true;
end;
$$;
revoke all on function public.jibonrekha_finish_verified_google_health_oauth(text, uuid, uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.jibonrekha_finish_verified_google_health_oauth(text, uuid, uuid, text, text[]) to service_role;
commit;
