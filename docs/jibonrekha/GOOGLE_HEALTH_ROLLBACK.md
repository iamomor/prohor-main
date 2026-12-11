# Google Health migrations: backup and rollback (prahor-mvp)

Target: Supabase project `prahor-mvp`, ref `xwpdchegbizuswhtqtgc`. Before applying, no `google_health` tables or functions existed there.

## Why no data backup is needed
The six migrations `20261211190000` to `20261211195000` only **create** new tables, functions and a trigger, and only change those new objects.
- They contain no `drop`, `truncate`, `delete`, `update` or `alter` on an existing table.
- The only link to existing data is a foreign key to `public.profiles(user_id)` with `on delete cascade`. Deleting a profile removes that user's Google Health rows; profiles themselves are never changed.

Instead of a backup, row counts of existing tables are recorded before and after applying the migrations, to show nothing changed.

## Before applying
1. Disable the integration: `GOOGLE_HEALTH_ENABLED=false` everywhere.
2. Record the row counts of `profiles`, `auth.users` and the Jibonrekha record tables.

## Rollback
Run this in the SQL editor of the same project. It removes only Google Health objects and their imported data. Refresh tokens become unusable after rollback; revoke them in the Google Account if needed.

```sql
begin;
drop function if exists public.jibonrekha_commit_google_health_measurements(uuid, uuid, date, date, jsonb, jsonb, jsonb, jsonb);
drop function if exists public.jibonrekha_finish_verified_google_health_oauth(text, uuid, uuid, text, text[]);
drop function if exists public.jibonrekha_commit_google_health_metrics(uuid, uuid, date, date, jsonb, jsonb, jsonb);
drop function if exists public.jibonrekha_commit_google_health_days(uuid, uuid, date, date, jsonb, jsonb);
drop function if exists public.jibonrekha_delete_google_health_sleep(uuid);
drop function if exists public.jibonrekha_commit_google_health_sleep(uuid, uuid, date, date, jsonb, text);
drop function if exists public.jibonrekha_finish_google_health_oauth(text, uuid, uuid, text, text[]);
drop table if exists public.jibonrekha_google_health_sleep_days;
drop table if exists public.jibonrekha_google_health_oauth_transactions;
drop table if exists public.jibonrekha_google_health_connections; -- also drops its trigger
drop function if exists public.jibonrekha_reset_google_health_sync();
delete from supabase_migrations.schema_migrations where name like '%google_health%';
commit;
```

## Baseline counts before applying (2026-12-11)
users 17 · profiles 17 · pregnancy_records 24 · health_observations 41 · baby_records 10 · maternal_symptom_notes 5 · jr_visits 8 · wellness_diary_entries 12

## Weight migration (20261212090000)
Additive: adds `weight_ciphertext` to the Google Health day table and a new commit function. To undo only this step: drop `jibonrekha_commit_google_health_measurements(...)` and `alter table public.jibonrekha_google_health_sleep_days drop column weight_ciphertext;`, then redeploy code from before the weight import.

## Identity binding migration (20261212100000)
Additive: adds `health_user_hash` to the connection table and the function `jibonrekha_finish_bound_google_health_oauth`. To undo only this step: `drop function public.jibonrekha_finish_bound_google_health_oauth(text, uuid, uuid, text, text[], text); alter table public.jibonrekha_google_health_connections drop column health_user_hash;`, then redeploy code from before the binding.

## More-measurements migration (20261212110000)
Additive: five encrypted columns (`resting_ciphertext`, `hrv_ciphertext`, `exercise_ciphertext`, `energy_ciphertext`, `latest_heart_ciphertext`) and the function `jibonrekha_commit_google_health_v2`. To undo only this step: `drop function public.jibonrekha_commit_google_health_v2(uuid, uuid, date, date, jsonb);` and drop those five columns, then redeploy code from before the v2 commit.

## Daily tracker migration (20261212120000)
Additive: a new owner-only table `jibonrekha_daily_entries` (the mother's own sleep, steps, active minutes and spot pulse) and the function `jibonrekha_save_daily_entry`. It does not touch `health_observations` or any other existing table. To undo, which deletes those manual daily entries: `drop function public.jibonrekha_save_daily_entry(date, text, numeric, integer); drop table public.jibonrekha_daily_entries;`, then redeploy code from before the tracker.

## Sync backoff migration (20261212130000)
Additive: three retry columns and one index on `jibonrekha_google_health_connections`. No measurements are stored there. Code from before this migration does not read the columns, so redeploying that code first is enough. To remove them: `drop index public.jibonrekha_google_health_connections_due_idx; alter table public.jibonrekha_google_health_connections drop column failure_count, drop column retry_not_before, drop column last_failure_reason;`.

## Fastest rollback (no database change)
Set `GOOGLE_HEALTH_ENABLED=false` and redeploy. The Google Health card, the connect link and all Google Health routes switch off (routes answer 503 and the connection check says "not configured"). Imported data stays encrypted and unreadable until the feature is turned back on or deleted. The daily tracker and manual records keep working.
