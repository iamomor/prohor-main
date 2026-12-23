begin;
-- Shusthota bug fixes: "Clear answers" after sharing, and check-in idempotency.
--
-- 1. Clear answers: deleting today's wellness_entries is blocked forever once
--    the check-in has ever been shared, because prohor_care.consent_grants
--    rows (wellness_id is generated from record_id) keep a foreign key to the
--    entry even after the grant is revoked or expires. The prohor_care schema
--    is revoked from authenticated, so the API route cannot remove those rows
--    itself. This owner-scoped SECURITY DEFINER function does it instead:
--    only the confirmed mother who owns today's (Asia/Dhaka) check-ins can
--    clear them, an active share blocks the clear with PT409 (the route maps
--    it to HTTP 409), and only revoked/expired grants (plus the request links
--    and mutation receipts that reference them) are removed before the
--    entries themselves. A grant that has not started yet is not deleted
--    either; it blocks the clear the same way, so she can revoke it first.
-- 2. Idempotency: wellness_entries gains a nullable retry_key, unique per
--    owner when present, so a retried check-in POST (Idempotency-Key header)
--    cannot create a duplicate. Existing rows keep retry_key null.
-- No other table, module, or feature is touched.
-- Rollback: drop function public.shusthota_clear_today_checkins();
--   drop index public.wellness_entries_owner_retry_key_idx;
--   alter table public.wellness_entries drop column retry_key;

alter table public.wellness_entries add column retry_key uuid;
create unique index wellness_entries_owner_retry_key_idx
    on public.wellness_entries(owner_user_id, retry_key)
    where retry_key is not null;
grant insert (retry_key) on public.wellness_entries to authenticated;

create function public.shusthota_clear_today_checkins() returns integer
language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    day_start timestamptz := ((now() at time zone 'Asia/Dhaka')::date)::timestamp
        at time zone 'Asia/Dhaka';
    entry_ids uuid[];
    stale_grant_ids uuid[];
    deleted_count integer;
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;

    -- Lock today's own check-ins first so a concurrent share/clear cannot
    -- change the set halfway through. Aggregates cannot carry FOR UPDATE,
    -- so the locking scan and the id collection are separate statements.
    perform 1 from public.wellness_entries
        where owner_user_id = me
          and occurred_at >= day_start
          and occurred_at < day_start + interval '1 day'
        for update;
    select coalesce(array_agg(id), '{}'::uuid[]) into entry_ids
        from public.wellness_entries
        where owner_user_id = me
          and occurred_at >= day_start
          and occurred_at < day_start + interval '1 day';
    if cardinality(entry_ids) = 0 then
        return 0;
    end if;

    -- Lock every grant that references these check-ins, then decide.
    perform 1 from prohor_care.consent_grants
        where owner_user_id = me and wellness_id = any(entry_ids)
        for update;

    -- An active share (not revoked, already started, not yet expired) blocks
    -- clearing until she stops sharing. PT409 is the distinct blocked signal.
    if exists (
        select 1 from prohor_care.consent_grants
        where owner_user_id = me and wellness_id = any(entry_ids)
          and revoked_at is null and starts_at <= now() and expires_at > now()
    ) then
        raise exception 'check-in is actively shared' using errcode = 'PT409';
    end if;

    -- Only revoked or expired grants may be removed, together with the rows
    -- that reference them (request links and consent mutation receipts).
    select coalesce(array_agg(id), '{}'::uuid[]) into stale_grant_ids
        from prohor_care.consent_grants
        where owner_user_id = me and wellness_id = any(entry_ids)
          and (revoked_at is not null or expires_at <= now());

    -- Anything left referencing the check-ins has not started yet. It is not
    -- deleted silently; block so she can revoke it first, then clear.
    if exists (
        select 1 from prohor_care.consent_grants
        where owner_user_id = me and wellness_id = any(entry_ids)
          and not (id = any(stale_grant_ids))
    ) then
        raise exception 'check-in sharing is scheduled' using errcode = 'PT409';
    end if;

    delete from prohor_care.request_grants
        where owner_user_id = me and grant_id = any(stale_grant_ids);
    delete from prohor_care.mutation_receipts
        where actor_user_id = me and grant_id = any(stale_grant_ids);
    delete from prohor_care.consent_grants
        where owner_user_id = me and id = any(stale_grant_ids);

    delete from public.wellness_entries
        where owner_user_id = me and id = any(entry_ids);
    get diagnostics deleted_count = row_count;
    return deleted_count;
end $$;
alter function public.shusthota_clear_today_checkins() owner to postgres;
revoke all on function public.shusthota_clear_today_checkins() from public, anon;
grant execute on function public.shusthota_clear_today_checkins() to authenticated;

notify pgrst, 'reload schema';
commit;
