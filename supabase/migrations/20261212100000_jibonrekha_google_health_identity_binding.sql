begin;
-- Additive: remember which Google Health user a connection belongs to (keyed hash, never the raw id)
-- so reconnecting with a different Google account cannot mix its data with the previous account's.
alter table public.jibonrekha_google_health_connections add column health_user_hash text;

create function public.jibonrekha_finish_bound_google_health_oauth(
    p_state text, p_owner uuid, p_session uuid, p_ciphertext text, p_scopes text[], p_identity text
) returns boolean language plpgsql security invoker set search_path = '' as $$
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
    -- A different (or unknown, legacy) Google account: drop the previous account's imported days.
    if had_connection and previous_identity is distinct from p_identity then
        delete from public.jibonrekha_google_health_sleep_days where owner_id = p_owner;
    end if;
    update public.jibonrekha_google_health_connections
    set identity_verified_at = now(), health_user_hash = p_identity where owner_id = p_owner;
    return true;
end;
$$;
revoke all on function public.jibonrekha_finish_bound_google_health_oauth(text, uuid, uuid, text, text[], text) from public, anon, authenticated;
grant execute on function public.jibonrekha_finish_bound_google_health_oauth(text, uuid, uuid, text, text[], text) to service_role;
commit;
