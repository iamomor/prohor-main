# Migration verification — Supabase `prahor-mvp` vs repo

Purpose: prove which migrations are actually applied on the hosted project,
instead of assuming repo files = applied schema. **Read-only.** Run the SQL
below yourself in Supabase → project `prahor-mvp` → SQL Editor, and keep a
screenshot/export of the result as judging evidence. Nobody else runs SQL or
migrations on the hosted project.

Repo state this doc was reconciled against: `main` at `60b2084`, **84
migration files** in `supabase/migrations/`, **29 of them dated
2026-12-23/24/25** (24 through 2026-12-24, plus five on 2026-12-25:
`20261225010000_barta_history_delete.sql`,
`20261225030000_remaining_admin_delete_200.sql`,
`20261225040000_jibonrekha_qa_fixes.sql`,
`20261225040000_user_feedback.sql`,
`20261225050000_delete_measurement_rpc_fix.sql`). Recount before quoting
if `main` moves again — see the freeze rule in
`DEPLOYMENT_ROLLBACK_RUNBOOK.md`.

## 1. Paste-ready read-only SQL

Query A — what is applied, newest first:

```sql
select version, name
from supabase_migrations.schema_migrations
order by version desc, name desc;
```

Query B — repo versions missing from the applied list (expect **zero rows**
when everything is applied; any row returned is a migration that exists in
the repo but is NOT recorded as applied):

```sql
with repo(version) as (
  values
    '20261116000000',
    '20261117000000',
    '20261118000000',
    '20261118010000',
    '20261118020000',
    '20261118030000',
    '20261118040000',
    '20261118050000',
    '20261118060000',
    '20261118070000',
    '20261119000000',
    '20261119010000',
    '20261119020000',
    '20261119030000',
    '20261119040000',
    '20261119050000',
    '20261119060000',
    '20261119184243',
    '20261119234616',
    '20261120000000',
    '20261120100000',
    '20261120200000',
    '20261120210000',
    '20261120211000',
    '20261120212000',
    '20261120213000',
    '20261120214000',
    '20261121000000',
    '20261121010000',
    '20261211172145',
    '20261211183350',
    '20261211190000',
    '20261211191000',
    '20261211192000',
    '20261211193000',
    '20261211194000',
    '20261211195000',
    '20261211195242',
    '20261212090000',
    '20261212100000',
    '20261212110000',
    '20261212120000',
    '20261212130000',
    '20261214010000',
    '20261214011000',
    '20261214020000',
    '20261215010000',
    '20261218193000',
    '20261218194000',
    '20261219090000',
    '20261219180000',
    '20261220100000',
    '20261221100000',
    '20261222102640',
    '20261222120000',
    '20261223000000',
    '20261223170000',
    '20261223180000',
    '20261223200000',
    '20261224010000',
    '20261224010000',
    '20261224020000',
    '20261224030000',
    '20261224040000',
    '20261224050000',
    '20261224060000',
    '20261224070000',
    '20261224080000',
    '20261224080000',
    '20261224090000',
    '20261224100000',
    '20261224100000',
    '20261224110000',
    '20261224110000',
    '20261224120000',
    '20261224120000',
    '20261224130000',
    '20261224140000',
    '20261224235900',
    '20261225010000',
    '20261225030000',
    '20261225040000',
    '20261225040000',
    '20261225050000'
)
select r.version as repo_version_not_applied
from repo r
left join supabase_migrations.schema_migrations m
  on m.version = r.version
where m.version is null
order by r.version;
```

Query C — applied versions that are NOT in the repo (expect zero rows; a row
here means history drift — e.g. the archived `001_initial.sql`, see §4):

```sql
with repo(version) as (
  values
    '20261116000000',
    '20261117000000',
    '20261118000000',
    '20261118010000',
    '20261118020000',
    '20261118030000',
    '20261118040000',
    '20261118050000',
    '20261118060000',
    '20261118070000',
    '20261119000000',
    '20261119010000',
    '20261119020000',
    '20261119030000',
    '20261119040000',
    '20261119050000',
    '20261119060000',
    '20261119184243',
    '20261119234616',
    '20261120000000',
    '20261120100000',
    '20261120200000',
    '20261120210000',
    '20261120211000',
    '20261120212000',
    '20261120213000',
    '20261120214000',
    '20261121000000',
    '20261121010000',
    '20261211172145',
    '20261211183350',
    '20261211190000',
    '20261211191000',
    '20261211192000',
    '20261211193000',
    '20261211194000',
    '20261211195000',
    '20261211195242',
    '20261212090000',
    '20261212100000',
    '20261212110000',
    '20261212120000',
    '20261212130000',
    '20261214010000',
    '20261214011000',
    '20261214020000',
    '20261215010000',
    '20261218193000',
    '20261218194000',
    '20261219090000',
    '20261219180000',
    '20261220100000',
    '20261221100000',
    '20261222102640',
    '20261222120000',
    '20261223000000',
    '20261223170000',
    '20261223180000',
    '20261223200000',
    '20261224010000',
    '20261224010000',
    '20261224020000',
    '20261224030000',
    '20261224040000',
    '20261224050000',
    '20261224060000',
    '20261224070000',
    '20261224080000',
    '20261224080000',
    '20261224090000',
    '20261224100000',
    '20261224100000',
    '20261224110000',
    '20261224110000',
    '20261224120000',
    '20261224120000',
    '20261224130000',
    '20261224140000',
    '20261224235900',
    '20261225010000',
    '20261225030000',
    '20261225040000',
    '20261225040000',
    '20261225050000'
)
select m.version, m.name
from supabase_migrations.schema_migrations m
left join repo r on r.version = m.version
where r.version is null
order by m.version;
```

Query D — duplicate-timestamp pairs, applied side (see §3 for why this can
show at most one row per version, and what to check instead):

```sql
select version, count(*) as applied_rows, string_agg(name, ', ' order by name) as names
from supabase_migrations.schema_migrations
where version in ('20261224010000','20261224080000','20261224100000',
                  '20261224110000','20261224120000','20261225040000')
group by version
order by version;
```

How to read the results:

- B and C return zero rows → every repo *version* is recorded as applied
  and nothing unexplained is recorded. Note A will return **at most 78
  rows** for the 84 files, because the six duplicate timestamps (§3) can
  each be recorded only once. Screenshot all four queries.
- B returns rows → those migrations still need to be run by the owner, in
  filename order, before the features depending on them can be claimed live.
  Three whose run-status was already unconfirmed before this doc:
  `20261224080000_shonket_safety_card_fix.sql`,
  `20261224130000_consents_page_reconcile.sql`,
  `20261224140000_shusthota_share_backend.sql` — check these by name first.
- C returns rows → do not "fix" history by hand. Read §4 first.

Note: `schema_migrations.name` may be empty for migrations applied by pasting
SQL manually; match on `version`. For the six duplicate pairs, history alone
can never prove both files ran (§3) — verify each file's schema objects
directly (tables/functions/policies it creates) before claiming it applied.

## 2. The 29 recent migrations (2026-12-23/24/25)

- `20261223000000_barta_showcase_recipient.sql`
- `20261223170000_shusthota_wellness_entry_delete.sql`
- `20261223180000_shusthota_clear_shared_checkin.sql`
- `20261223200000_shusthota_water_diary_delete.sql`
- `20261224010000_bondhon_draft_and_support_task_actions.sql`
- `20261224010000_shusthota_diary_idempotency.sql`
- `20261224020000_shusthota_ai_consent.sql`
- `20261224030000_mother_role_membership.sql`
- `20261224040000_bondhon_newest_first_and_task_delete.sql`
- `20261224050000_bondhon_provider_list_not_an_open.sql`
- `20261224060000_shonket_qa_fix.sql`
- `20261224070000_poth_access_evidence_integrity.sql`
- `20261224080000_bondhon_final_qa.sql`
- `20261224080000_shonket_safety_card_fix.sql`
- `20261224090000_bondhon_push_sms.sql`
- `20261224100000_doctor_onboarding.sql`
- `20261224100000_shusthota_final.sql`
- `20261224110000_bondhon_edges.sql`
- `20261224110000_poth_demo_sample_marker.sql`
- `20261224120000_bondhon_notify_counterpart.sql`
- `20261224120000_poth_facility_claims.sql`
- `20261224130000_consents_page_reconcile.sql`
- `20261224140000_shusthota_share_backend.sql`
- `20261224235900_barta_web_answers.sql`
- `20261225010000_barta_history_delete.sql`
- `20261225030000_remaining_admin_delete_200.sql`
- `20261225040000_jibonrekha_qa_fixes.sql`
- `20261225040000_user_feedback.sql`
- `20261225050000_delete_measurement_rpc_fix.sql`

## 3. Duplicate timestamps — why diffing by timestamp alone lies

Six timestamps are each shared by two different files:

| Timestamp | Files |
|---|---|
| `20261224010000` | `bondhon_draft_and_support_task_actions`, `shusthota_diary_idempotency` |
| `20261224080000` | `bondhon_final_qa`, `shonket_safety_card_fix` |
| `20261224100000` | `doctor_onboarding`, `shusthota_final` |
| `20261224110000` | `bondhon_edges`, `poth_demo_sample_marker` |
| `20261224120000` | `bondhon_notify_counterpart`, `poth_facility_claims` |
| `20261225040000` | `jibonrekha_qa_fixes`, `user_feedback` |

`supabase_migrations.schema_migrations.version` is the primary key, so the
history table can hold **only one row per timestamp** — two files sharing a
timestamp cannot both be recorded, and `supabase db push` treats duplicate
versions as an error. In practice these pairs were applied by pasting SQL in
the dashboard, which records nothing by itself. Consequences:

- Query B can return zero rows while one file of a pair never ran: the
  version looks applied because its twin was recorded (or because a history
  row was inserted manually).
- Query D will show `applied_rows = 1` at best; that proves neither file
  individually.
- The only real proof for these twelve files is checking the schema objects
  each one creates (its tables, functions, policies) exist on `prahor-mvp`,
  plus the live feature working (e.g. doctor-onboarding queue loading proves
  `20261224100000_doctor_onboarding.sql`; Shusthota sharing proves its twin).

Future migrations: unique timestamps (real clock time, not round hours), so
history stays a faithful record.

## 4. README / history-mismatch warning (known, explained)

`supabase/README.md` is a Day-2 document and is stale about the current
schema, but its warning is still the right one: the original
`001_initial.sql` is archived under `supabase/reference/`, outside the
active migrations directory. If `prahor-mvp` was ever bootstrapped with that
file tracked, Supabase may report a **migration history mismatch** (Query C
would show a version like `001`). Per the README: stop, back up, and have
the owner reconcile history after reviewing the actual schema. Never reset
a populated environment, never mark migrations applied without checking the
schema, and never reapply the archived SQL. For judges, the honest line is:
"history includes an archived bootstrap file; applied state was verified by
the queries above," with the screenshots attached.

## 5. Full repo migration list (84 files, filename order)

1. `20261116000000_day2_database_foundation.sql`
2. `20261117000000_adapt_atomic_preferences.sql`
3. `20261118000000_account_roles.sql`
4. `20261118010000_role_profile_details.sql`
5. `20261118020000_private_records.sql`
6. `20261118030000_care_backend.sql`
7. `20261118040000_care_operations.sql`
8. `20261118050000_care_account_roles.sql`
9. `20261118060000_care_deferred_evidence.sql`
10. `20261118070000_care_conflict_http_status.sql`
11. `20261119000000_single_signup_role.sql`
12. `20261119010000_bujhi_reviewed_reports.sql`
13. `20261119020000_jibonrekha_account_history.sql`
14. `20261119030000_lock_rls_auto_enable.sql`
15. `20261119040000_private_gate_membership.sql`
16. `20261119050000_bondhon_coordination.sql`
17. `20261119060000_require_request_permission.sql`
18. `20261119184243_shusthota_p1_wellness_records.sql`
19. `20261119234616_bujhi_manual_entry_provenance.sql`
20. `20261120000000_conflicts_without_serialization_retry.sql`
21. `20261120100000_shonket_request_workflow.sql`
22. `20261120200000_shonket_consent_enforcement.sql`
23. `20261120210000_bujhi_server_review_gate.sql`
24. `20261120211000_poth_access_evidence.sql`
25. `20261120212000_supporter_activity.sql`
26. `20261120213000_notification_opt_in.sql`
27. `20261120214000_poth_access_reviewers.sql`
28. `20261121000000_jibonrekha_profile_edits.sql`
29. `20261121010000_account_profile_editing.sql`
30. `20261211172145_bondhon_support_tasks.sql`
31. `20261211183350_bondhon_support_task_visibility.sql`
32. `20261211190000_jibonrekha_google_health_private.sql`
33. `20261211191000_jibonrekha_google_health_oauth_claim.sql`
34. `20261211192000_jibonrekha_google_health_sleep_import.sql`
35. `20261211193000_jibonrekha_google_health_step_rollups.sql`
36. `20261211194000_jibonrekha_google_health_heart_rollups.sql`
37. `20261211195000_jibonrekha_google_health_verify_identity.sql`
38. `20261211195242_jibonrekha_newborn_kinds.sql`
39. `20261212090000_jibonrekha_google_health_weight.sql`
40. `20261212100000_jibonrekha_google_health_identity_binding.sql`
41. `20261212110000_jibonrekha_google_health_more_measurements.sql`
42. `20261212120000_jibonrekha_daily_entries.sql`
43. `20261212130000_jibonrekha_google_health_sync_backoff.sql`
44. `20261214010000_account_module_drafts.sql`
45. `20261214011000_module_draft_seed_timestamp.sql`
46. `20261214020000_barta_history.sql`
47. `20261215010000_jibonrekha_vaccine_unknown.sql`
48. `20261218193000_shonket_chw_record_access.sql`
49. `20261218194000_shonket_supporter_safety_cards.sql`
50. `20261219090000_jibonrekha_phone_steps.sql`
51. `20261219180000_jibonrekha_phone_metrics.sql`
52. `20261220100000_jibonrekha_longitudinal_imports.sql`
53. `20261221100000_jibonrekha_connected_observations.sql`
54. `20261222102640_barta_doctor_consult.sql`
55. `20261222120000_jibonrekha_phone_saved_status.sql`
56. `20261223000000_barta_showcase_recipient.sql`
57. `20261223170000_shusthota_wellness_entry_delete.sql`
58. `20261223180000_shusthota_clear_shared_checkin.sql`
59. `20261223200000_shusthota_water_diary_delete.sql`
60. `20261224010000_bondhon_draft_and_support_task_actions.sql`
61. `20261224010000_shusthota_diary_idempotency.sql`
62. `20261224020000_shusthota_ai_consent.sql`
63. `20261224030000_mother_role_membership.sql`
64. `20261224040000_bondhon_newest_first_and_task_delete.sql`
65. `20261224050000_bondhon_provider_list_not_an_open.sql`
66. `20261224060000_shonket_qa_fix.sql`
67. `20261224070000_poth_access_evidence_integrity.sql`
68. `20261224080000_bondhon_final_qa.sql`
69. `20261224080000_shonket_safety_card_fix.sql`
70. `20261224090000_bondhon_push_sms.sql`
71. `20261224100000_doctor_onboarding.sql`
72. `20261224100000_shusthota_final.sql`
73. `20261224110000_bondhon_edges.sql`
74. `20261224110000_poth_demo_sample_marker.sql`
75. `20261224120000_bondhon_notify_counterpart.sql`
76. `20261224120000_poth_facility_claims.sql`
77. `20261224130000_consents_page_reconcile.sql`
78. `20261224140000_shusthota_share_backend.sql`
79. `20261224235900_barta_web_answers.sql`
80. `20261225010000_barta_history_delete.sql`
81. `20261225030000_remaining_admin_delete_200.sql`
82. `20261225040000_jibonrekha_qa_fixes.sql`
83. `20261225040000_user_feedback.sql`
84. `20261225050000_delete_measurement_rpc_fix.sql`
