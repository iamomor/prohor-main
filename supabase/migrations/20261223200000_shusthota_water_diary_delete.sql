begin;
-- Shusthota bug fix: a mistaken water pour must be removable (undo).
-- hydration_entries was created append-only in 20261119184243 with
-- SELECT/INSERT grants and owner read/create policies only, so no delete
-- could ever succeed. Grant DELETE to the authenticated role with an
-- owner-only, mother-only policy that mirrors the existing
-- hydration_entries_owner_read / hydration_entries_owner_create policies.
grant delete on public.hydration_entries to authenticated;
create policy hydration_entries_owner_delete on public.hydration_entries
    for delete to authenticated
    using (
        owner_user_id = (select auth.uid())
        and (select public.mvp_private_is_mother())
    );
comment on table public.hydration_entries is 'Synthetic-only, owner-only hydration self-reports; the owner may delete her own entries.';

-- Same privacy class for the private diary: wellness_diary_entries was
-- created in 20261118020000 with SELECT/INSERT only (owner read/create
-- policies, restated with mvp_private_is_mother() in 20261118050000), so a
-- mother could never delete her own diary entry. Grant DELETE to the
-- authenticated role with an owner-only, mother-only policy mirroring
-- wellness_diary_entries_owner_read / wellness_diary_entries_owner_create.
-- The diary remains owner-only; no sharing scope is added.
grant delete on public.wellness_diary_entries to authenticated;
create policy wellness_diary_entries_owner_delete on public.wellness_diary_entries
    for delete to authenticated
    using (
        owner_user_id = (select auth.uid())
        and (select public.mvp_private_is_mother())
    );
commit;
