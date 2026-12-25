-- Jibonrekha round-2 slice E, migration 4 of 4: revoke EXECUTE on truly
-- dead Google Health RPCs (minor 34). Functions are kept, only the grant
-- goes, so this is trivially reversible and old migration history and the
-- PGlite database tests (which run as the DB owner, not service_role)
-- are unaffected.
--
-- Evidence of deadness (checked across src/, tests/, scripts/ and every
-- migration body at branch feat/match-jibon-rekha-ui-to @9c695ac):
--   * jibonrekha_commit_google_health_sleep  - no caller anywhere; only
--     tests/database/google-health-import.test.mjs exercises it directly.
--     Superseded by commit v2 (sync.ts calls only v2).
--   * jibonrekha_commit_google_health_days   - called only by the two
--     dead commits below; no src caller.
--   * jibonrekha_commit_google_health_metrics - no caller except the same
--     database test; superseded by commit v2.
--   * jibonrekha_commit_google_health_measurements - no caller except the
--     same database test; superseded by commit v2.
--   * jibonrekha_finish_verified_google_health_oauth - no caller except
--     the same database test; the callback route calls the bound variant.
--
-- Candidates deliberately NOT revoked (in doubt, so kept):
--   * jibonrekha_finish_google_health_oauth - called by the live bound
--     variant (security invoker chain needs service_role EXECUTE).
--   * jr_delete_observation - round-1 RPC awaiting its delete-button UI.
--   * jr_phone_import - live fallback in phone-sync PUT.
--   * jr_phone_mother, jr_keep_pressure_pair,
--     jibonrekha_reset_google_health_sync, mvp_draft_valid_measurement -
--     internal/trigger/check-constraint functions, already ungranted or
--     needed by constraints.
--
-- Apply order: last of the four slice-E migrations. Safe before the new
-- code deploys too, since nothing deployed calls these.
--
-- Pre-check / Verification (read-only; after apply expect no rows):
--   select routine_name, grantee from information_schema.routine_privileges
--    where routine_schema='public' and grantee='service_role'
--      and routine_name in ('jibonrekha_commit_google_health_sleep',
--        'jibonrekha_commit_google_health_days',
--        'jibonrekha_commit_google_health_metrics',
--        'jibonrekha_commit_google_health_measurements',
--        'jibonrekha_finish_verified_google_health_oauth');
-- Rollback: grant execute on each signature below back to service_role.
begin;

-- Guarded so a database where an old migration never ran still applies.
do $$
declare sig text;
begin
    foreach sig in array array[
        'public.jibonrekha_commit_google_health_sleep(uuid, uuid, date, date, jsonb, text)',
        'public.jibonrekha_commit_google_health_days(uuid, uuid, date, date, jsonb, jsonb)',
        'public.jibonrekha_commit_google_health_metrics(uuid, uuid, date, date, jsonb, jsonb, jsonb)',
        'public.jibonrekha_commit_google_health_measurements(uuid, uuid, date, date, jsonb, jsonb, jsonb, jsonb)',
        'public.jibonrekha_finish_verified_google_health_oauth(text, uuid, uuid, text, text[])'
    ] loop
        if to_regprocedure(sig) is not null then
            execute format('revoke all on function %s from public, anon, authenticated, service_role', sig);
        end if;
    end loop;
end;
$$;

commit;
