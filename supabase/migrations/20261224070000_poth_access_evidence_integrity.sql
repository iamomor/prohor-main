-- Poth access-evidence integrity hardening.
--
-- WHY: the verified-access directory query scanned poth_access_evidence with
-- no supporting index; the database allowed "unknown" findings to be published
-- as verified and accepted 3-character sources; claim changes left no audit
-- history; and the public read grant exposed verified_by / verification_source
-- columns to anyone who queried the table directly.
--
-- WHO APPLIES: the Supabase project owner (Omor) with the normal migration
-- flow. This file is NOT applied by the app deploy.
--
-- IF NOT APPLIED: the app code already enforces the same claim rules and no
-- longer selects verified_by/verification_source, so the site keeps working.
-- What stays missing until this runs: the index (verified queries stay slower,
-- still capped in code), database-level rejection of bad claims from other
-- clients, audit history, and column-level privacy for direct table reads.
--
-- Backward compatible: no column is dropped or renamed, the RPC signature is
-- unchanged, and new constraints are NOT VALID so existing rows cannot block
-- the migration (they are still enforced for every new/updated row; validate
-- them later once any legacy rows are cleaned up).

begin;

-- 1. Index for the verified-access directory query
--    (verification_status + value [+ attribute], ordered by facility).
create index if not exists poth_access_evidence_verified_idx
  on public.poth_access_evidence (value, attribute, facility_id)
  where verification_status = 'verified';

-- 2. An "unknown" finding can never be verified (matches the app contract).
alter table public.poth_access_evidence
  add constraint poth_access_evidence_unknown_not_verified
  check (verification_status <> 'verified' or value <> 'unknown')
  not valid;

-- 3. A verified claim needs a real source note, not 3 characters.
alter table public.poth_access_evidence
  add constraint poth_access_evidence_verified_source_length
  check (verification_status <> 'verified'
    or char_length(btrim(verification_source)) >= 10)
  not valid;

-- 4. Column-level privacy: the public may read the claim itself, never who
--    verified it or the reviewer's free-text source note.
revoke select on public.poth_access_evidence from anon, authenticated;
grant select (facility_id, attribute, value, verification_status, verified_on, updated_at)
  on public.poth_access_evidence to anon, authenticated;

-- 5. Audit history for every claim change. No browser grants: administrators
--    read this with a privileged role. The trigger records the actor from
--    auth.uid(); facility existence cannot be checked here because the
--    directory lives in the app (the API route checks it before calling).
create table if not exists public.poth_access_evidence_audit (
  id bigint generated always as identity primary key,
  facility_id text not null,
  attribute text not null,
  old_value text,
  old_status text,
  new_value text not null,
  new_status text not null,
  actor uuid,
  changed_at timestamptz not null default now()
);
alter table public.poth_access_evidence_audit enable row level security;
alter table public.poth_access_evidence_audit force row level security;
revoke all on public.poth_access_evidence_audit from public, anon, authenticated;

create or replace function public.poth_audit_access_claim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.poth_access_evidence_audit
    (facility_id, attribute, old_value, old_status, new_value, new_status, actor)
  values (
    new.facility_id, new.attribute,
    case when tg_op = 'UPDATE' then old.value end,
    case when tg_op = 'UPDATE' then old.verification_status end,
    new.value, new.verification_status, auth.uid()
  );
  return new;
end $$;
revoke all on function public.poth_audit_access_claim() from public, anon, authenticated;

drop trigger if exists poth_access_evidence_audit_trigger on public.poth_access_evidence;
create trigger poth_access_evidence_audit_trigger
  after insert or update on public.poth_access_evidence
  for each row execute function public.poth_audit_access_claim();

-- 6. Same RPC, stricter validation: unknown+verified rejected, source must be
--    10-300 characters for a verified claim. Signature unchanged.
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
  values(p_facility_id,p_attribute,p_value,p_status,nullif(btrim(p_source),''),
    case when p_status='verified' then actor end,
    case when p_status='verified' then (now() at time zone 'Asia/Dhaka')::date end,now())
  on conflict(facility_id,attribute) do update set value=excluded.value,verification_status=excluded.verification_status,
    verification_source=excluded.verification_source,verified_by=excluded.verified_by,verified_on=excluded.verified_on,updated_at=now();
end $$;
revoke all on function public.poth_set_access_claim(text,text,text,text,text) from public,anon;
grant execute on function public.poth_set_access_claim(text,text,text,text,text) to authenticated;

commit;
