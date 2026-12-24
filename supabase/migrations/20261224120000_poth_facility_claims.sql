-- Poth provider facility claims (Role-8) + access-evidence source-note cleanup.
--
-- WHAT: a signed-in provider (profiles.role = 'provider') can claim a
-- directory facility and propose contact details (phone, optional email,
-- opening hours, accessibility note). A claim starts 'pending'; only a
-- person listed in poth_access_reviewers can approve or reject it, and a
-- reviewer can never review their own claim. Editing an approved claim
-- sends it back to 'pending' so unreviewed details are never published.
-- The provider can withdraw a pending or approved claim at any time.
--
-- PRIVACY SHAPE: there is deliberately NO direct table grant for anon or
-- authenticated. Column privileges cannot vary by row, so a table-level
-- select grant would either hide a provider's own contact fields from
-- themselves or expose every approved claim's contact fields to anyone.
-- Instead, shaped security-definer RPCs return exactly what each caller
-- may see:
--   * poth_my_facility_claims()        -> own claims, full fields
--   * poth_pending_facility_claims()   -> reviewers only, pending queue
--   * poth_approved_facility_claim()   -> anyone, only facility_id + status
-- RLS is still enabled and forced, with owner/reviewer policies as defence
-- in depth if a future change ever adds a grant.
--
-- ALSO: poth_set_access_claim is replaced (same signature) so a withdrawn
-- claim, or an 'unknown' finding, never keeps the reviewer's free-text
-- source note. Verified rules from 20261224070000 are kept: 'unknown'
-- cannot be verified and a verified source note is 10-300 characters.
--
-- Idempotent-ish: safe to re-run. Nothing is dropped; existing access
-- evidence rows are untouched (the new check is NOT VALID, so a legacy
-- withdrawn row that still carries a source note cannot block this file;
-- the RPC clears the note on the next write to that row).

begin;

-- ---------------------------------------------------------------------------
-- 1. Facility claims table
-- ---------------------------------------------------------------------------
create table if not exists public.poth_facility_claims (
  id uuid primary key default gen_random_uuid(),
  facility_id text not null
    check (facility_id ~ '^(dghs/|(node|way|relation)/)[A-Za-z0-9_-]{1,80}$'),
  provider_user_id uuid not null references public.profiles(user_id) on delete cascade,
  facility_name text not null
    check (char_length(btrim(facility_name)) between 2 and 160),
  contact_phone text not null
    check (char_length(btrim(contact_phone)) between 6 and 32
      and btrim(contact_phone) ~ '^\+?[0-9][0-9 ()-]*$'),
  contact_email text
    check (contact_email is null
      or (char_length(contact_email) <= 254
        and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  opening_hours text
    check (opening_hours is null or char_length(btrim(opening_hours)) between 1 and 120),
  accessibility_note text
    check (accessibility_note is null or char_length(btrim(accessibility_note)) between 1 and 500),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  review_note text
    check (review_note is null or char_length(btrim(review_note)) between 1 and 300),
  reviewed_by uuid references public.profiles(user_id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status not in ('approved', 'rejected')
    or (reviewed_by is not null and reviewed_at is not null)),
  check (reviewed_by is null or reviewed_by <> provider_user_id)
);

-- One live claim per provider per facility, and at most one approved claim
-- per facility overall, so two providers can never both be "the" approved
-- contact for the same place.
create unique index if not exists poth_facility_claims_one_active_per_provider
  on public.poth_facility_claims (facility_id, provider_user_id)
  where status in ('pending', 'approved');
create unique index if not exists poth_facility_claims_one_approved_per_facility
  on public.poth_facility_claims (facility_id)
  where status = 'approved';
create index if not exists poth_facility_claims_provider_idx
  on public.poth_facility_claims (provider_user_id, created_at desc);
create index if not exists poth_facility_claims_pending_idx
  on public.poth_facility_claims (created_at)
  where status = 'pending';

alter table public.poth_facility_claims enable row level security;
alter table public.poth_facility_claims force row level security;
revoke all on public.poth_facility_claims from public, anon, authenticated;

-- Defence-in-depth policies (no grant exists today; the RPCs below are the
-- only path). Note there is intentionally no public/approved policy: the
-- public shape is facility_id + status only, via its RPC.
drop policy if exists poth_facility_claim_owner_read on public.poth_facility_claims;
create policy poth_facility_claim_owner_read on public.poth_facility_claims
  for select to authenticated
  using (provider_user_id = (select auth.uid())
    or exists (select 1 from public.poth_access_reviewers r where r.user_id = (select auth.uid())));
drop policy if exists poth_facility_claim_owner_insert on public.poth_facility_claims;
create policy poth_facility_claim_owner_insert on public.poth_facility_claims
  for insert to authenticated
  with check (provider_user_id = (select auth.uid()) and status = 'pending');
drop policy if exists poth_facility_claim_owner_update on public.poth_facility_claims;
create policy poth_facility_claim_owner_update on public.poth_facility_claims
  for update to authenticated
  using (provider_user_id = (select auth.uid()) and status = 'pending')
  with check (provider_user_id = (select auth.uid()) and status in ('pending', 'withdrawn'));

-- ---------------------------------------------------------------------------
-- 2. Claim / edit (provider only). Creates a pending claim, edits a pending
--    claim in place, or edits an approved claim back to pending for
--    re-review. A rejected/withdrawn history row is left untouched and a
--    fresh pending claim is created.
-- ---------------------------------------------------------------------------
create or replace function public.poth_claim_facility(
  p_facility_id text,
  p_facility_name text,
  p_contact_phone text,
  p_contact_email text,
  p_opening_hours text,
  p_accessibility_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  claim_id uuid;
  clean_name text := btrim(coalesce(p_facility_name, ''));
  clean_phone text := btrim(coalesce(p_contact_phone, ''));
  clean_email text := nullif(btrim(coalesce(p_contact_email, '')), '');
  clean_hours text := nullif(btrim(coalesce(p_opening_hours, '')), '');
  clean_note text := nullif(btrim(coalesce(p_accessibility_note, '')), '');
begin
  if actor is null
     or not exists (select 1 from public.profiles where user_id = actor and role = 'provider') then
    raise exception 'not a provider' using errcode = '42501';
  end if;
  if p_facility_id is null
     or p_facility_id !~ '^(dghs/|(node|way|relation)/)[A-Za-z0-9_-]{1,80}$'
     or char_length(clean_name) not between 2 and 160
     or char_length(clean_phone) not between 6 and 32
     or clean_phone !~ '^\+?[0-9][0-9 ()-]*$'
     or (clean_email is not null and (char_length(clean_email) > 254
          or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'))
     or (clean_hours is not null and char_length(clean_hours) > 120)
     or (clean_note is not null and char_length(clean_note) > 500)
     or clean_name ~ '[\x00-\x1f\x7f]'
     or coalesce(clean_hours, '') ~ '[\x00-\x1f\x7f]' then
    raise exception 'invalid claim' using errcode = '22023';
  end if;

  select id into claim_id
  from public.poth_facility_claims
  where facility_id = p_facility_id
    and provider_user_id = actor
    and status in ('pending', 'approved')
  for update;

  if claim_id is not null then
    update public.poth_facility_claims
    set facility_name = clean_name,
        contact_phone = clean_phone,
        contact_email = clean_email,
        opening_hours = clean_hours,
        accessibility_note = clean_note,
        status = 'pending',
        review_note = null,
        reviewed_by = null,
        reviewed_at = null,
        updated_at = now()
    where id = claim_id;
    return claim_id;
  end if;

  insert into public.poth_facility_claims
    (facility_id, provider_user_id, facility_name, contact_phone,
     contact_email, opening_hours, accessibility_note, status)
  values
    (p_facility_id, actor, clean_name, clean_phone,
     clean_email, clean_hours, clean_note, 'pending')
  returning id into claim_id;
  return claim_id;
end $$;
revoke all on function public.poth_claim_facility(text, text, text, text, text, text) from public, anon;
grant execute on function public.poth_claim_facility(text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Withdraw own claim (pending or approved). Returns false when there is
--    no live claim to withdraw, so a double-tap is not an error.
-- ---------------------------------------------------------------------------
create or replace function public.poth_withdraw_facility_claim(p_facility_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  changed integer;
begin
  if actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_facility_id is null
     or p_facility_id !~ '^(dghs/|(node|way|relation)/)[A-Za-z0-9_-]{1,80}$' then
    raise exception 'invalid claim' using errcode = '22023';
  end if;
  update public.poth_facility_claims
  set status = 'withdrawn', updated_at = now()
  where facility_id = p_facility_id
    and provider_user_id = actor
    and status in ('pending', 'approved');
  get diagnostics changed = row_count;
  return changed > 0;
end $$;
revoke all on function public.poth_withdraw_facility_claim(text) from public, anon;
grant execute on function public.poth_withdraw_facility_claim(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Review (reviewers only, never own claim, pending claims only).
--    Approving while another provider already holds the approved claim for
--    the facility raises 23505 so the API can answer an honest conflict.
-- ---------------------------------------------------------------------------
create or replace function public.poth_review_facility_claim(
  p_claim_id uuid,
  p_decision text,
  p_note text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  target public.poth_facility_claims%rowtype;
  clean_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if actor is null
     or not exists (select 1 from public.poth_access_reviewers where user_id = actor) then
    raise exception 'not a reviewer' using errcode = '42501';
  end if;
  if p_claim_id is null or p_decision not in ('approved', 'rejected')
     or (clean_note is not null and char_length(clean_note) > 300) then
    raise exception 'invalid review' using errcode = '22023';
  end if;

  select * into target
  from public.poth_facility_claims
  where id = p_claim_id
  for update;
  if not found or target.status <> 'pending' then
    raise exception 'claim is not pending' using errcode = '22023';
  end if;
  if target.provider_user_id = actor then
    raise exception 'cannot review own claim' using errcode = '42501';
  end if;
  if p_decision = 'approved' and exists (
    select 1 from public.poth_facility_claims
    where facility_id = target.facility_id and status = 'approved' and id <> target.id
  ) then
    raise exception 'facility already has an approved claim' using errcode = '23505';
  end if;

  update public.poth_facility_claims
  set status = p_decision,
      review_note = clean_note,
      reviewed_by = actor,
      reviewed_at = now(),
      updated_at = now()
  where id = target.id;
  return p_decision;
end $$;
revoke all on function public.poth_review_facility_claim(uuid, text, text) from public, anon;
grant execute on function public.poth_review_facility_claim(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Shaped reads
-- ---------------------------------------------------------------------------
create or replace function public.poth_my_facility_claims()
returns table (
  id uuid, facility_id text, facility_name text, contact_phone text,
  contact_email text, opening_hours text, accessibility_note text,
  status text, review_note text, created_at timestamptz, updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return query
    select c.id, c.facility_id, c.facility_name, c.contact_phone,
           c.contact_email, c.opening_hours, c.accessibility_note,
           c.status, c.review_note, c.created_at, c.updated_at
    from public.poth_facility_claims c
    where c.provider_user_id = actor
    order by c.created_at desc
    limit 100;
end $$;
revoke all on function public.poth_my_facility_claims() from public, anon;
grant execute on function public.poth_my_facility_claims() to authenticated;

create or replace function public.poth_pending_facility_claims()
returns table (
  id uuid, facility_id text, facility_name text, contact_phone text,
  contact_email text, opening_hours text, accessibility_note text,
  status text, review_note text, created_at timestamptz, updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null
     or not exists (select 1 from public.poth_access_reviewers where user_id = actor) then
    raise exception 'not a reviewer' using errcode = '42501';
  end if;
  return query
    select c.id, c.facility_id, c.facility_name, c.contact_phone,
           c.contact_email, c.opening_hours, c.accessibility_note,
           c.status, c.review_note, c.created_at, c.updated_at
    from public.poth_facility_claims c
    where c.status = 'pending'
    order by c.created_at asc
    limit 100;
end $$;
revoke all on function public.poth_pending_facility_claims() from public, anon;
grant execute on function public.poth_pending_facility_claims() to authenticated;

-- Public shape: only that an approved claim exists. Contact fields are
-- never returned here; showing them publicly is a separate product choice.
create or replace function public.poth_approved_facility_claim(p_facility_id text)
returns table (facility_id text, status text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_facility_id is null
     or p_facility_id !~ '^(dghs/|(node|way|relation)/)[A-Za-z0-9_-]{1,80}$' then
    raise exception 'invalid claim' using errcode = '22023';
  end if;
  return query
    select c.facility_id, c.status
    from public.poth_facility_claims c
    where c.facility_id = p_facility_id and c.status = 'approved'
    limit 1;
end $$;
revoke all on function public.poth_approved_facility_claim(text) from public;
grant execute on function public.poth_approved_facility_claim(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Access-evidence source-note cleanup. Same signature and verified rules
--    as 20261224070000; the change is that a withdrawn claim, or an
--    'unknown' finding, stores verification_source = null instead of
--    keeping the reviewer's free-text note.
-- ---------------------------------------------------------------------------
create or replace function public.poth_set_access_claim(p_facility_id text,p_attribute text,p_value text,p_status text,p_source text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
  if actor is null or not exists(select 1 from public.poth_access_reviewers where user_id=actor) then
    raise exception 'not a reviewer' using errcode='42501'; end if;
  if p_facility_id !~ '^(dghs/|(node|way|relation)/)[A-Za-z0-9_-]{1,80}$'
     or p_attribute not in ('wheelchair','accessibleToilet','hearingLoop')
     or p_value not in ('reported_available','reported_limited','reported_unavailable','unknown')
     or p_status not in ('verified','withdrawn')
     or (p_status='verified' and p_value='unknown')
     or (p_status='verified' and (p_source is null or char_length(btrim(p_source)) not between 10 and 300)) then
    raise exception 'invalid claim' using errcode='22023'; end if;
  insert into public.poth_access_evidence(facility_id,attribute,value,verification_status,verification_source,verified_by,verified_on,updated_at)
  values(p_facility_id,p_attribute,p_value,p_status,
    case when p_status='withdrawn' or p_value='unknown' then null
         else nullif(btrim(p_source),'') end,
    case when p_status='verified' then actor end,
    case when p_status='verified' then (now() at time zone 'Asia/Dhaka')::date end,now())
  on conflict(facility_id,attribute) do update set value=excluded.value,verification_status=excluded.verification_status,
    verification_source=excluded.verification_source,verified_by=excluded.verified_by,verified_on=excluded.verified_on,updated_at=now();
end $$;
revoke all on function public.poth_set_access_claim(text,text,text,text,text) from public,anon;
grant execute on function public.poth_set_access_claim(text,text,text,text,text) to authenticated;

-- Database-level backstop for the same rule, NOT VALID so any legacy row
-- cannot block this migration; enforced on every new/updated row.
do $$
begin
  alter table public.poth_access_evidence
    add constraint poth_access_evidence_withdrawn_source_null
    check ((verification_status <> 'withdrawn' and value <> 'unknown')
      or verification_source is null)
    not valid;
exception when duplicate_object then null;
end $$;

commit;
