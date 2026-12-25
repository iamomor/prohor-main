-- Jibonrekha round-2 slice E, migration 3 of 4: direct PostgREST write
-- lockdown (M30).
--
-- What is revoked, and why it is safe (every write path in src/ checked):
--   * Column INSERT on pregnancy_records, baby_records, maternal_conditions,
--     health_observations, baby_observations, maternal_symptom_notes
--     (20261118020000). All app writes go through security-definer RPCs
--     (jr_save, jr_edit_profile, jr_save_pressure_pair, Bujhi commit/delete
--     RPCs). The one direct insert, Bujhi's create-pregnancy server action,
--     now calls jr_save. SELECT grants/policies are untouched.
--   * DELETE on maternal_symptom_notes (20261225030000, note delete).
--     Replaced by jr_delete_note below; the API route falls back to the
--     direct delete only while this migration is unapplied.
--   * INSERT/UPDATE/DELETE on jibonrekha_daily_entries (20261212120000).
--     jibonrekha_save_daily_entry was security INVOKER and relied on these
--     grants, so it is re-created security DEFINER (with the mother check
--     the RLS policy used to provide) in the same transaction, before the
--     revoke. SELECT stays for the daily/health-history reads.
-- Deliberately NOT touched:
--   * wellness_entries / wellness_diary_entries and other Shusthota tables:
--     Shusthota's API writes them directly as authenticated; revoking
--     would break Shusthota. Their lockdown is Shusthota's own change.
--   * service_role grants (Google sync, bluetooth, phone import RPCs) and
--     tables that already have no authenticated write grant (jr_*,
--     google/phone/connected tables).
--
-- Apply order: after 20261225050000/60000, before 20261225080000. The code
-- that stops using direct writes must be deployed BEFORE or WITH this
-- migration; applying it against older deployed code breaks Bujhi
-- create-pregnancy and note delete (daily save keeps working because the
-- RPC change is in this same transaction).
--
-- Pre-check (read-only; lists the direct write grants this removes):
--   select table_name, grantee, privilege_type
--     from information_schema.role_table_grants
--    where table_schema='public' and grantee in ('authenticated','anon')
--      and privilege_type in ('INSERT','UPDATE','DELETE')
--      and table_name in ('pregnancy_records','baby_records','maternal_conditions',
--        'health_observations','baby_observations','maternal_symptom_notes',
--        'jibonrekha_daily_entries')
--    order by 1,2,3;
--   select table_name, column_name, grantee, privilege_type
--     from information_schema.column_privileges
--    where table_schema='public' and grantee in ('authenticated','anon')
--      and privilege_type in ('INSERT','UPDATE')
--      and table_name in ('pregnancy_records','baby_records','maternal_conditions',
--        'health_observations','baby_observations','maternal_symptom_notes')
--    order by 1,2;
-- Verification (after apply; both queries above must return no rows, and):
--   select has_table_privilege('authenticated','public.pregnancy_records','select'),
--          has_table_privilege('authenticated','public.jibonrekha_daily_entries','select');
--   -- expect t, t (reads unchanged)
-- Rollback: re-grant the column INSERTs from 20261118020000 lines 178-183,
-- grant delete on maternal_symptom_notes + its 20261225030000 policy, and
-- grant insert,update,delete on jibonrekha_daily_entries; the RPC changes
-- are backward-compatible and need no rollback.
begin;

-- Note delete as an RPC (owner + mother, same rule as the policy it
-- replaces). Returns false for a note that is not hers / does not exist.
create or replace function public.jr_delete_note(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    removed integer;
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    if p_id is null then
        raise exception 'invalid request' using errcode = '22023';
    end if;
    delete from public.maternal_symptom_notes where id = p_id and owner_user_id = me;
    get diagnostics removed = row_count;
    return removed > 0;
end;
$$;
revoke all on function public.jr_delete_note(uuid) from public, anon;
grant execute on function public.jr_delete_note(uuid) to authenticated;

-- Daily save as security definer so direct table writes can go. Body is
-- 20261212120000's, plus the mother check its RLS policy enforced.
create or replace function public.jibonrekha_save_daily_entry(
    p_date date, p_metric text, p_value numeric, p_revision integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := (select auth.uid());
    current_row public.jibonrekha_daily_entries;
begin
    if me is null or not coalesce(public.mvp_private_is_mother(), false) then
        raise exception 'mother session required' using errcode = '42501';
    end if;
    select * into current_row from public.jibonrekha_daily_entries
    where owner_user_id = me and local_date = p_date and metric = p_metric for update;
    if (found and current_row.revision is distinct from p_revision) or (not found and p_revision is not null) then
        return jsonb_build_object('status', 'conflict', 'entry', case when found then to_jsonb(current_row) end);
    end if;
    if p_value is null then
        delete from public.jibonrekha_daily_entries where owner_user_id = me and local_date = p_date and metric = p_metric;
        return jsonb_build_object('status', 'saved', 'entry', null);
    end if;
    if found then
        update public.jibonrekha_daily_entries set value = p_value, revision = revision + 1, updated_at = now()
        where owner_user_id = me and local_date = p_date and metric = p_metric returning * into current_row;
    else
        insert into public.jibonrekha_daily_entries(owner_user_id, local_date, metric, value)
        values (me, p_date, p_metric, p_value) returning * into current_row;
    end if;
    return jsonb_build_object('status', 'saved', 'entry', to_jsonb(current_row));
end;
$$;
revoke all on function public.jibonrekha_save_daily_entry(date, text, numeric, integer) from public, anon;
grant execute on function public.jibonrekha_save_daily_entry(date, text, numeric, integer) to authenticated;

-- The revokes. Column-level INSERT grants need column-level revokes;
-- table-level revoke covers any table grant a later migration may have
-- added. Policies for the removed writes are dropped so the intent is
-- unambiguous; owner-read policies stay.
revoke insert (label, estimated_due_date, last_menstrual_period_date)
    on public.pregnancy_records from authenticated;
revoke insert (pregnancy_id, label, birth_date)
    on public.baby_records from authenticated;
revoke insert (pregnancy_id, label, documented_at, source_note)
    on public.maternal_conditions from authenticated;
revoke insert (pregnancy_id, kind, value, unit, observed_at, source_note)
    on public.health_observations from authenticated;
revoke insert (baby_id, kind, value, unit, observed_at, source_note)
    on public.baby_observations from authenticated;
revoke insert (pregnancy_id, note, occurred_at)
    on public.maternal_symptom_notes from authenticated;

revoke insert, update, delete on public.pregnancy_records from public, anon, authenticated;
revoke insert, update, delete on public.baby_records from public, anon, authenticated;
revoke insert, update, delete on public.maternal_conditions from public, anon, authenticated;
revoke insert, update, delete on public.health_observations from public, anon, authenticated;
revoke insert, update, delete on public.baby_observations from public, anon, authenticated;
revoke insert, update, delete on public.maternal_symptom_notes from public, anon, authenticated;
revoke insert, update, delete on public.jibonrekha_daily_entries from public, anon, authenticated;

drop policy if exists pregnancy_records_owner_create on public.pregnancy_records;
drop policy if exists baby_records_owner_create on public.baby_records;
drop policy if exists maternal_conditions_owner_create on public.maternal_conditions;
drop policy if exists health_observations_owner_create on public.health_observations;
drop policy if exists baby_observations_owner_create on public.baby_observations;
drop policy if exists maternal_symptom_notes_owner_create on public.maternal_symptom_notes;
drop policy if exists maternal_symptom_notes_owner_delete on public.maternal_symptom_notes;

-- Daily entries: for-all policy becomes read-only, mirroring the grants.
drop policy if exists jibonrekha_daily_entries_owner on public.jibonrekha_daily_entries;
drop policy if exists jibonrekha_daily_entries_owner_read on public.jibonrekha_daily_entries;
create policy jibonrekha_daily_entries_owner_read on public.jibonrekha_daily_entries
    for select to authenticated
    using (owner_user_id = (select auth.uid())
        and (select public.mvp_private_is_mother()));

commit;
