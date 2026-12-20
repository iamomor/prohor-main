begin;

-- Keep linking state separate from the most recent committed change to phone readings.
create or replace function public.jr_phone_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
    me uuid := (select auth.uid());
    connection jsonb;
begin
    if me is null or not coalesce(public.jr_phone_mother(me),false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    select jsonb_build_object(
        'state', case when token_hash is null then 'unlinked' when token_expires_at > now() then 'linked' else 'expired' end,
        'pending', coalesce(ticket_expires_at > now(),false))
        into connection from public.jibonrekha_phone_links where owner_user_id=me;
    return coalesce(connection, '{"state":"unlinked","pending":false}'::jsonb) || jsonb_build_object(
        'lastSavedAt', greatest(
            (select max(received_at) from public.jibonrekha_phone_steps where owner_user_id=me),
            (select max(received_at) from public.jibonrekha_phone_metrics where owner_user_id=me),
            (select max(saved_at) from public.jibonrekha_connected_observations where owner_user_id=me and transport='health_connect')),
        'savedTypes', to_jsonb(array(
            select 'steps' where exists(select from public.jibonrekha_phone_steps where owner_user_id=me)
            union select metric from public.jibonrekha_phone_metrics where owner_user_id=me order by 1)));
end $$;

commit;
