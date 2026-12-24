-- Bondhon real notifications (2026-12-24). Run by the owner on prahor-mvp.
-- Additive only; no data is deleted. Self-contained and safe to re-run:
-- every object is created only when missing and policies are replaced with
-- identical owner-only definitions.
--
-- Tables:
--   notification_opt_ins            (already existed; guarded re-create)
--   notification_push_subscriptions Web Push endpoints + keys, per user/device
--   notification_phones             one OTP-verified phone per user
--   notification_otp_challenges     hashed SMS codes, expiry + attempt cap
-- The server dispatch path (notifyUser) reads recipients' rows with the
-- service-role key (NOTIFICATIONS_SUPABASE_SERVICE_KEY) and prunes dead
-- subscriptions; browsers can only ever touch their own rows via RLS.
begin;

-- 0) Opt-ins (guarded: created by 20261120213000; kept here so this file
--    also works on a database that missed that migration).
create table if not exists public.notification_opt_ins (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  channel text not null check (channel in ('sms','push')),
  opted_in boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, channel)
);
alter table public.notification_opt_ins enable row level security;
alter table public.notification_opt_ins force row level security;
revoke all on public.notification_opt_ins from public, anon, authenticated;
grant select, insert, update on public.notification_opt_ins to authenticated;
grant select on public.notification_opt_ins to service_role;
drop policy if exists notification_opt_in_owner_read on public.notification_opt_ins;
drop policy if exists notification_opt_in_owner_insert on public.notification_opt_ins;
drop policy if exists notification_opt_in_owner_update on public.notification_opt_ins;
create policy notification_opt_in_owner_read on public.notification_opt_ins
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_opt_in_owner_insert on public.notification_opt_ins
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_opt_in_owner_update on public.notification_opt_ins
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 1) Web Push subscriptions. Endpoint is the push-service capability URL;
--    p256dh/auth are the subscription keys. Owner-only via RLS.
create table if not exists public.notification_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  endpoint text not null unique
    check (char_length(endpoint) between 20 and 2048 and endpoint like 'https://%'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}={0,2}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{20,30}={0,2}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notification_push_subscriptions_user_idx
  on public.notification_push_subscriptions (user_id);
alter table public.notification_push_subscriptions enable row level security;
alter table public.notification_push_subscriptions force row level security;
revoke all on public.notification_push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.notification_push_subscriptions to authenticated;
grant select, delete on public.notification_push_subscriptions to service_role;
drop policy if exists notification_push_owner_read on public.notification_push_subscriptions;
drop policy if exists notification_push_owner_insert on public.notification_push_subscriptions;
drop policy if exists notification_push_owner_update on public.notification_push_subscriptions;
drop policy if exists notification_push_owner_delete on public.notification_push_subscriptions;
create policy notification_push_owner_read on public.notification_push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_push_owner_insert on public.notification_push_subscriptions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_push_owner_update on public.notification_push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notification_push_owner_delete on public.notification_push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- 2) Verified phone per user. The same family phone may verify on more than
--    one account, so phone_e164 is deliberately NOT unique.
create table if not exists public.notification_phones (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  verified_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.notification_phones enable row level security;
alter table public.notification_phones force row level security;
revoke all on public.notification_phones from public, anon, authenticated;
grant select, insert, update, delete on public.notification_phones to authenticated;
grant select on public.notification_phones to service_role;
drop policy if exists notification_phone_owner_read on public.notification_phones;
drop policy if exists notification_phone_owner_insert on public.notification_phones;
drop policy if exists notification_phone_owner_update on public.notification_phones;
drop policy if exists notification_phone_owner_delete on public.notification_phones;
create policy notification_phone_owner_read on public.notification_phones
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_phone_owner_insert on public.notification_phones
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_phone_owner_update on public.notification_phones
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notification_phone_owner_delete on public.notification_phones
  for delete to authenticated using (user_id = (select auth.uid()));

-- 3) OTP challenges. Only the SHA-256 hash of the code is stored. Expiry,
--    attempt cap and request rate limits are enforced in the API routes;
--    the checks below are the database backstop.
create table if not exists public.notification_otp_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  attempts integer not null default 0 check (attempts between 0 and 10),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at),
  check (consumed_at is null or consumed_at >= created_at)
);
create index if not exists notification_otp_challenges_user_created_idx
  on public.notification_otp_challenges (user_id, created_at desc);
alter table public.notification_otp_challenges enable row level security;
alter table public.notification_otp_challenges force row level security;
revoke all on public.notification_otp_challenges from public, anon, authenticated;
grant select, insert, update, delete on public.notification_otp_challenges to authenticated;
drop policy if exists notification_otp_owner_read on public.notification_otp_challenges;
drop policy if exists notification_otp_owner_insert on public.notification_otp_challenges;
drop policy if exists notification_otp_owner_update on public.notification_otp_challenges;
drop policy if exists notification_otp_owner_delete on public.notification_otp_challenges;
create policy notification_otp_owner_read on public.notification_otp_challenges
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_otp_owner_insert on public.notification_otp_challenges
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_otp_owner_update on public.notification_otp_challenges
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notification_otp_owner_delete on public.notification_otp_challenges
  for delete to authenticated using (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
commit;
