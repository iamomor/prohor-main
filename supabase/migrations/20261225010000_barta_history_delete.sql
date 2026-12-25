begin;
-- Barta saved-history delete: a mother must be able to delete her own saved
-- conversation. barta_history was created (20261214020000) with SELECT/INSERT
-- only, so DELETE /api/barta/history could never succeed. Grant DELETE to the
-- authenticated role with an owner-only policy that mirrors the existing
-- own_barta_history_read / own_barta_history_insert policies. No other table
-- or module is touched, and anon/public keep no access at all.
-- Idempotent: safe to run again in the SQL Editor.
grant delete on public.barta_history to authenticated;
drop policy if exists own_barta_history_delete on public.barta_history;
create policy own_barta_history_delete on public.barta_history
    for delete to authenticated
    using (user_id = (select auth.uid()));
commit;
