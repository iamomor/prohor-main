begin;
-- Shusthota diary idempotency: a retried diary POST (Idempotency-Key header,
-- handled in src/app/api/diary/route.ts) must not create the same page twice
-- when the first response was lost. Mirrors the wellness_entries retry_key
-- from migration 20261223180000: nullable, unique per owner when present,
-- existing rows keep retry_key null. The diary stays owner-only; this adds
-- no sharing, AI, or provider path.
-- Rollback: drop index public.wellness_diary_entries_owner_retry_key_idx;
--   alter table public.wellness_diary_entries drop column retry_key;

alter table public.wellness_diary_entries add column retry_key uuid;
create unique index wellness_diary_entries_owner_retry_key_idx
    on public.wellness_diary_entries(owner_user_id, retry_key)
    where retry_key is not null;
grant insert (retry_key) on public.wellness_diary_entries to authenticated;

notify pgrst, 'reload schema';
commit;
