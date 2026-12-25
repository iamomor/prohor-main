-- Five motherhood stages, Batch 5 backend (additive, backward-compatible).
--
-- OWNER ACTION: run this whole file once in the Supabase SQL Editor of the
-- "prahor-mvp" project. Nothing here is applied automatically. The deployed
-- code works BEFORE this migration runs: baby creation falls back to the
-- existing jr_save path, the appointments API and the reminder cron answer
-- "not-configured", and no client sends the new careStage values yet.
-- After it runs, jr_record_birth ends the linked pregnancy in the same
-- transaction as the baby insert, appointments can be stored, and the
-- reminder cron can claim due reminders.
--
-- What it does:
--   1. pregnancy_records gains status / outcome / ended_on. Backfill is
--      conservative: only a pregnancy with a linked baby that has a
--      birth_date becomes ended/birth (ended_on = earliest such birth_date).
--      Loss/termination is NEVER inferred from a missing baby.
--   2. New appointments table (planned care, separate from jr_visits which
--      stays "a visit that happened"): owner+mother RLS select/insert/update
--      with column grants, mirroring 20261118020000. service_role gets a
--      claim grant on THIS table only (select + update reminder_sent_at),
--      mirroring the notification tables, so the reminder cron can work.
--   3. careStage whitelist widened in BOTH profile RPCs
--      (prohor_save_role_profile, prohor_update_profile) to also accept
--      'birth_preparation' and 'early_motherhood'. Old values keep working;
--      'postpartum' stays the value jr_record_birth writes.
--   4. jr_record_birth(p_data, p_key): one transaction inserts the baby,
--      ends the linked pregnancy (outcome 'birth'), copies the previous
--      pregnancy values into jr_profile_edits (jr_edit_profile pattern),
--      and moves careStage forward to 'postpartum' only from
--      ''/planning/pregnant/birth_preparation (never overriding
--      prefer_not_to_say, postpartum or early_motherhood). Idempotent via
--      jr_operation_keys, twins-safe (second call on an ended/birth
--      pregnancy proceeds; ended with another outcome is refused PT409).
--
-- Idempotent where safe: re-running does not explode (if-not-exists columns,
-- constraint guards, drop-policy-if-exists, create-or-replace function,
-- careStage patch skips when already widened). The careStage patch refuses
-- (whole file rolls back) if neither known whitelist spelling is found in a
-- live function body, instead of guessing — run the pre-check queries in
-- the owner steps doc first.
--
-- Rollback (only if no appointment/birth data must be kept):
--   drop function public.jr_record_birth(jsonb, uuid);
--   drop table public.appointments;
--   alter table public.pregnancy_records
--     drop constraint pregnancy_records_ended_shape,
--     drop constraint pregnancy_records_outcome_check,
--     drop constraint pregnancy_records_status_check,
--     drop constraint pregnancy_records_ended_on_check,
--     drop column status, drop column outcome, drop column ended_on;
--   (careStage widening is left in place; removing values that rows may
--    already hold would break profile saves.)
begin;

-- 1. Pregnancy outcome columns ------------------------------------------------
alter table public.pregnancy_records
  add column if not exists status text not null default 'ongoing',
  add column if not exists outcome text,
  add column if not exists ended_on date;

do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'pregnancy_records_status_check'
                   and conrelid = 'public.pregnancy_records'::regclass) then
    alter table public.pregnancy_records
      add constraint pregnancy_records_status_check
      check (status in ('ongoing', 'ended'));
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'pregnancy_records_outcome_check'
                   and conrelid = 'public.pregnancy_records'::regclass) then
    alter table public.pregnancy_records
      add constraint pregnancy_records_outcome_check
      check (outcome in ('birth', 'loss', 'termination', 'other', 'unknown'));
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'pregnancy_records_ended_on_check'
                   and conrelid = 'public.pregnancy_records'::regclass) then
    alter table public.pregnancy_records
      add constraint pregnancy_records_ended_on_check
      check (isfinite(ended_on));
  end if;
  if not exists (select 1 from pg_constraint
                 where conname = 'pregnancy_records_ended_shape'
                   and conrelid = 'public.pregnancy_records'::regclass) then
    alter table public.pregnancy_records
      add constraint pregnancy_records_ended_shape check (
        (status = 'ongoing' and outcome is null and ended_on is null)
        or (status = 'ended' and outcome is not null));
  end if;
end $$;

-- Conservative backfill: linked baby WITH a birth_date only. A linked baby
-- without a birth_date leaves the pregnancy ongoing for the mother to
-- confirm; absence of a baby never implies loss.
update public.pregnancy_records p
set status = 'ended',
    outcome = 'birth',
    ended_on = (select min(b.birth_date) from public.baby_records b
                where b.pregnancy_id = p.id
                  and b.owner_user_id = p.owner_user_id
                  and b.birth_date is not null),
    updated_at = now()
where p.status = 'ongoing'
  and exists (select 1 from public.baby_records b
              where b.pregnancy_id = p.id
                and b.owner_user_id = p.owner_user_id
                and b.birth_date is not null);

-- status/outcome/ended_on are written only by RPCs: no column grant to
-- authenticated (the existing owner-read select grant already covers reads).

-- 2. Appointments --------------------------------------------------------------
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null default auth.uid()
    references public.profiles(user_id) on delete cascade,
  subject text not null check (subject in ('mother', 'baby')),
  pregnancy_id uuid,
  baby_id uuid,
  purpose text not null check (purpose in
    ('anc', 'pnc', 'baby_checkup', 'vaccination', 'lab_recheck',
     'immunization', 'follow_up', 'other')),
  scheduled_at timestamptz not null check (isfinite(scheduled_at)),
  place_note text check (char_length(btrim(place_note)) between 1 and 300),
  note text check (char_length(btrim(note)) between 1 and 2000),
  status text not null default 'planned'
    check (status in ('planned', 'done', 'missed', 'cancelled')),
  remind_at timestamptz check (isfinite(remind_at)),
  reminder_sent_at timestamptz check (isfinite(reminder_sent_at)),
  source text not null default 'self_recorded' check (source = 'self_recorded'),
  data_mode text not null default 'synthetic' check (data_mode = 'synthetic'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_user_id),
  check ((subject = 'mother' and baby_id is null)
      or (subject = 'baby' and pregnancy_id is null and baby_id is not null)),
  check (remind_at is null or remind_at <= scheduled_at),
  foreign key (pregnancy_id, owner_user_id)
    references public.pregnancy_records(id, owner_user_id),
  foreign key (baby_id, owner_user_id)
    references public.baby_records(id, owner_user_id)
);
create index if not exists appointments_owner_sched_idx
  on public.appointments(owner_user_id, scheduled_at);
create index if not exists appointments_reminder_due_idx
  on public.appointments(remind_at)
  where status = 'planned' and reminder_sent_at is null and remind_at is not null;

alter table public.appointments enable row level security;
alter table public.appointments force row level security;
revoke all on public.appointments from public, anon, authenticated, service_role;
grant select on public.appointments to authenticated;
-- Column grants exclude identity, provenance and the reminder claim columns:
-- a mother can plan/edit her own appointments but can never forge a claim.
grant insert (subject, pregnancy_id, baby_id, purpose, scheduled_at,
              place_note, note, status, remind_at)
  on public.appointments to authenticated;
grant update (purpose, scheduled_at, place_note, note, status, remind_at, updated_at)
  on public.appointments to authenticated;
-- Reminder cron (service client) claim grant, this table only. Mirrors the
-- notification tables, NOT jr_visits (which revokes service_role entirely).
grant select, update (reminder_sent_at, updated_at)
  on public.appointments to service_role;

drop policy if exists appointments_owner_read on public.appointments;
create policy appointments_owner_read on public.appointments
  for select to authenticated
  using (owner_user_id = (select auth.uid())
         and (select public.mvp_private_is_mother()));
drop policy if exists appointments_owner_create on public.appointments;
create policy appointments_owner_create on public.appointments
  for insert to authenticated
  with check (owner_user_id = (select auth.uid())
              and (select public.mvp_private_is_mother())
              and status = 'planned'
              and reminder_sent_at is null);
drop policy if exists appointments_owner_update on public.appointments;
create policy appointments_owner_update on public.appointments
  for update to authenticated
  using (owner_user_id = (select auth.uid())
         and (select public.mvp_private_is_mother()))
  with check (owner_user_id = (select auth.uid())
              and (select public.mvp_private_is_mother()));

-- 3. careStage widening in both profile RPCs -----------------------------------
-- In-place patch of the live bodies (house technique from
-- 20261225040000_jibonrekha_qa_fixes.sql) so unrelated live changes survive.
-- The two repo definitions spell the whitelist with different spacing, so
-- both spellings are tried; already-widened bodies are skipped.
do $$
declare
  fn regprocedure;
  def text;
  old_compact constant text := '('''',''planning'',''pregnant'',''postpartum'',''prefer_not_to_say'')';
  new_compact constant text := '('''',''planning'',''pregnant'',''birth_preparation'',''postpartum'',''early_motherhood'',''prefer_not_to_say'')';
  old_spaced constant text := '('''', ''planning'', ''pregnant'', ''postpartum'', ''prefer_not_to_say'')';
  new_spaced constant text := '('''', ''planning'', ''pregnant'', ''birth_preparation'', ''postpartum'', ''early_motherhood'', ''prefer_not_to_say'')';
begin
  foreach fn in array array[
    'public.prohor_save_role_profile(text,text[],text,text,jsonb)'::regprocedure,
    'public.prohor_update_profile(text,jsonb)'::regprocedure]
  loop
    def := pg_get_functiondef(fn);
    if position('birth_preparation' in def) > 0 then
      continue; -- already widened
    elsif position(old_compact in def) > 0 then
      execute replace(def, old_compact, new_compact);
    elsif position(old_spaced in def) > 0 then
      execute replace(def, old_spaced, new_spaced);
    else
      raise exception 'careStage whitelist not found in %; refusing to guess', fn;
    end if;
  end loop;
end $$;

-- 4. jr_record_birth -------------------------------------------------------------
create or replace function public.jr_record_birth(p_data jsonb, p_key uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  parent_id uuid;
  birth_date date;
  result_id uuid;
  fingerprint text;
  old_key public.jr_operation_keys;
  preg public.pregnancy_records;
begin
  if me is null or not public.mvp_private_is_mother() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_key is null or p_data is null or jsonb_typeof(p_data) <> 'object'
     or char_length(btrim(coalesce(p_data->>'label', ''))) not between 1 and 100 then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  parent_id := (p_data->>'pregnancyId')::uuid;
  birth_date := (p_data->>'birthDate')::date;
  if birth_date is not null
     and birth_date > (now() at time zone 'Asia/Dhaka')::date then
    raise exception 'future date' using errcode = '22023';
  end if;

  fingerprint := md5('record_birth:' || p_data::text);
  perform pg_advisory_xact_lock(hashtextextended(me::text || ':' || p_key::text, 0));
  select * into old_key from public.jr_operation_keys
   where owner_user_id = me and key = p_key;
  if found then
    if old_key.action = 'record_birth' and old_key.payload_hash = fingerprint then
      return old_key.result_id;
    end if;
    raise exception 'key reused for different content' using errcode = '40001';
  end if;

  if parent_id is not null then
    select * into preg from public.pregnancy_records
     where id = parent_id and owner_user_id = me for update;
    if not found then
      raise exception 'not owned' using errcode = '42501';
    end if;
    if preg.status = 'ended' and preg.outcome <> 'birth' then
      raise exception 'pregnancy already ended' using errcode = 'PT409';
    end if;
    if preg.status = 'ongoing' then
      -- Audit copy, jr_edit_profile pattern: previous values are kept.
      insert into public.jr_profile_edits(owner_user_id, subject, record_id, previous)
      values (me, 'pregnancy', parent_id, jsonb_build_object(
        'label', preg.label,
        'estimatedDueDate', preg.estimated_due_date,
        'lastMenstrualPeriodDate', preg.last_menstrual_period_date,
        'status', preg.status, 'outcome', preg.outcome, 'endedOn', preg.ended_on));
      update public.pregnancy_records
         set status = 'ended', outcome = 'birth',
             ended_on = birth_date, updated_at = now()
       where id = parent_id and owner_user_id = me;
    elsif preg.ended_on is null and birth_date is not null then
      -- Twins / second baby: fill a missing ended_on, never move it.
      update public.pregnancy_records
         set ended_on = birth_date, updated_at = now()
       where id = parent_id and owner_user_id = me;
    end if;
  end if;

  insert into public.baby_records(owner_user_id, pregnancy_id, label, birth_date)
  values (me, parent_id, btrim(p_data->>'label'), birth_date)
  returning id into result_id;

  -- Forward-only careStage move. 'postpartum' (the long-standing value) is
  -- written, not 'early_motherhood', so every existing screen keeps working.
  -- prefer_not_to_say / postpartum / early_motherhood are never overridden.
  update public.account_onboarding
     set details = jsonb_set(details, '{careStage}', '"postpartum"')
   where user_id = me
     and coalesce(details->>'careStage', '')
         in ('', 'planning', 'pregnant', 'birth_preparation');

  insert into public.jr_operation_keys(owner_user_id, key, action, payload_hash, result_id)
  values (me, p_key, 'record_birth', fingerprint, result_id);
  return result_id;
end $$;
revoke all on function public.jr_record_birth(jsonb, uuid) from public, anon;
grant execute on function public.jr_record_birth(jsonb, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
