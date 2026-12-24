begin;
-- Shusthota bug fix: "Clear answers" must be able to delete today's check-in.
-- wellness_entries was created with SELECT/INSERT only (no DELETE grant or
-- policy), so the API delete could never succeed. Grant DELETE to the
-- authenticated role with an owner-only, mother-only policy that mirrors the
-- existing read/create policies. No other table or module is touched.
grant delete on public.wellness_entries to authenticated;
create policy wellness_entries_owner_delete on public.wellness_entries
    for delete to authenticated
    using (
        owner_user_id = (select auth.uid())
        and (select public.mvp_private_is_mother())
    );
commit;
