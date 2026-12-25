# PROHOR V2 deployment gates

## Current target and history

The public [version endpoint](https://prohor-main.vercel.app/api/version) returned production branch `main` at `4a8fd5859a44ac99f0205f4f12e5253e8dc8ae47`, also the observed remote head. This workspace started at `6c6f337e36c3be951773d5f2a5e2182576849d2a` with uncommitted V2 files. The public homepage returned 200, both `/business-scenario` and `/gift-of-care` returned 404, and signed-out `/app/poth` returned 307. These probes establish the public baseline only.

No locally linked Supabase project metadata or verified hosted database session was available. The local dotenv file is not evidence that its project is the deployment's database. Actual ledger entries, remote object drift, owner identities, backups, and partial or missing applications remain **BLOCKED** until a verified preview project and authorized read-only database session are provided.

## Checkpoint A · migration reconciliation

The baseline contains 88 SQL files and six repeated versions. Each pair has distinct effects.

| Version | Suffixes after version | Objects or data to reconcile |
| --- | --- | --- |
| 20261224010000 | `bondhon_draft_and_support_task_actions`, `shusthota_diary_idempotency` | Module drafts and task RPCs versus wellness retry column and uniqueness |
| 20261224080000 | `bondhon_final_qa`, `shonket_safety_card_fix` | Consent visibility, coordination, follow-up and revoke RPCs versus safety card table, policies and access events |
| 20261224100000 | `doctor_onboarding`, `shusthota_final` | Doctor application/admin policies and RPCs versus consent paging and shareable diary scope |
| 20261224110000 | `bondhon_edges`, `poth_demo_sample_marker` | Task list and consent RPCs versus a Poth sample-data annotation |
| 20261224120000 | `bondhon_notify_counterpart`, `poth_facility_claims` | Care/task notification functions versus facility claim table, policies and RPCs |
| 20261225040000 | `jibonrekha_qa_fixes`, `user_feedback` | Observation deletion versus feedback storage, grants and admin workflow |

The observed remote also introduces `20261225060000_jibonrekha_import_tombstones.sql`. Integrating the unchanged V2 membership file creates a seventh duplicate at `20261225060000`. It also brings six other upstream migrations. Treat this as a candidate integration conflict and verify the upstream version against the actual ledger before assigning a forward version to any unapplied V2 SQL.

Compare the **reconciled candidate** with the authorized preview project's ledger and definitions before planning SQL. From an authorized SQL console, inspect only schema metadata and the migration ledger in a read-only transaction:

```sql
begin read only;
select version, name from supabase_migrations.schema_migrations order by version;
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid),
       pg_get_userbyid(p.proowner) as function_owner, p.prosecdef, p.proconfig, p.proacl
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'prohor_care')
  and p.proname in ('prohor_membership','prohor_poth_organizer','prohor_doctor_invitation',
                    'invited_doctor_state','prohor_doctor_templates');
select schemaname, tablename, policyname, roles, cmd from pg_policies
where tablename in ('membership_demo_accounts','account_demo_memberships','poth_organizers','doctor_invitations','doctor_templates');
rollback;
```

Use object definitions, privileges, constraints, and data-only migration checks to classify each duplicate as applied, missing, or drifted. A matching ledger timestamp alone cannot distinguish the two effects. Preserve applied history, review missing effects as uniquely versioned forward migrations, and rehearse the exact ordered SQL on an isolated restore. Resolve each dependency and data statement before permitting a push or history change. Do not execute the unreconciled directory as a pending migration batch.

| V2 migration | Prerequisites and boundary |
| --- | --- |
| `20261225060000_membership_demo.sql` | Auth users, account role membership, doctor application and approvals. Creates enrollment and one demo per user/audience. Advisory lock serializes state transitions. |
| `20261225061000_poth_organizer.sql` | Membership RPC and mother identity. Owner-scoped organizer table, revision checks and shared mother lock serialize writes with downgrade. |
| `20261225062000_doctor_invitations.sql` | Care actor, account roles, doctor onboarding/approval, and eligible mother membership. Invitation digest is unique, claim takes a row lock, and acceptance leaves consent separate. |
| `20261225063000_doctor_templates.sql` | Care provider actor and approved Doctor Pro membership. Owner-scoped store with bounded content, revisions, row locks and the doctor membership lock. |

Review confirmed RLS enabled and direct application-role table privileges revoked on the five tables. RPCs resolve authenticated identity server-side, use qualified objects with an empty search path, and grant execution to authenticated accounts. Invitations and templates set the main RPC owner explicitly to `postgres`. Confirm effective owners of all definer functions, including helpers and creation-role defaults, in the candidate preview catalog. Owner-side data cascades on auth account deletion. An accepting doctor deletion nulls the invitation's acceptor. Verify real independent-connection locking and revocation races separately from disposable PGlite.

Before authorization, require project ref and environment confirmation, exact ledger/object comparison, a preview restoration rehearsal, a known recovery point, and a reviewed command list. After approval, verify `supabase migration list --linked` and `supabase db push --dry-run` against the reconciled candidate and approved preview target. The subsequent apply command and SQL list depend on those findings. Recheck grants, RLS, existing account data and synthetic journeys immediately after application. Keep a forward-fix plan and previous application build available. Avoid reversing schema by dropping user-owned records.

## Checkpoint B · candidate and preview

Propose a named member branch based on the current reviewed remote main, with an explicit V2 allowlist and Task 12 fixes. Compare paths and review upstream overlaps in an isolated worktree. Do not stage the full working tree. Provide the exact staged diff, candidate SHA, preview URL, migration dry-run result and backup readiness before approval.

Minimum preview names are `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Configure auth site and callback allowlists for the verified preview origin, and provision synthetic mothers A/B, approved doctors A/B, and a restricted doctor. Configure existing optional AI, email, and notification integrations only when authorized. Isolate preview data and secrets from production, and keep service-role credentials out of browser configuration.

After approval and candidate review, push the approved branch only, use its Vercel preview, verify `/api/version`, replay the acceptance matrix and retain the prior Vercel deployment for application rollback. Keep schema rollback and application rollback separate. A production promotion needs its own release decision once hosted authorization, consent and reliability gates pass.
