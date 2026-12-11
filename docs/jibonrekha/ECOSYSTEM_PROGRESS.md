# PROHOR ecosystem upgrade: implementation progress

This document lets another agent resume the work. Branch: `feature/jibonrekha-premium-ui`, based on `feature/api-integrations`. That branch was merged into `main` as PR #6 (`1aba10c`). Last updated 2026-12-11.

## Status matrix (audit of the code as it stands)
| Capability | Owner | Status | What exists | What is left |
|---|---|---|---|---|
| Five Jibonrekha areas, life-stage heroes, baby explorer | Jibonrekha | COMPLETE (prototype) | `studio/*`, `PregnancyHero`, `StageHeroes` | Clinically reviewed weekly content; licensed 3D models |
| Manual and Google Health tracking | Jibonrekha | COMPLETE | `DailyTracker`, `google-health/*` | Live import of real measurements (the test account has none) |
| Birth preparation | Jibonrekha (Care plan) | PARTIAL → **implemented on device** | `care-plan/BirthPlanPanel.tsx`, `birth-plan.ts` | Account storage needs a migration (not authorized) |
| Preferred facility and transport | Shonket / Poth | COMPLETE (on device) | `shonket/first-24h.ts` (`facilityName`, `transport`), set from Poth's birth-ready panel | Account sync |
| Visit preparation and care passport | Jibonrekha | PARTIAL | `AccountVisitPack` (choose records, print/PDF) | Questions, symptoms and medication steps; Bujhi verified-report picker |
| Trusted supporters, scopes, expiry, revocation | Bondhon | COMPLETE (server) | `prohor_invite_supporter`, `prohor_revoke_supporter`, `supporter_connections` (RLS, 20-supporter cap, hashed token) | — |
| Support tasks | Bondhon | **COMPLETE (applied to prahor-mvp 2026-12-11)** | `supporter_tasks` + 3 functions, `/api/support-tasks`, `SupportTasksPanel` in Account → Supporters | Browser test with two signed-in accounts |
| Report verification | Bujhi | COMPLETE | Bujhi review flow | Verified-report references inside visit preparation |
| District heat and air quality | Shusthota | COMPLETE | `shusthota/weather/*` (Open-Meteo) | — |
| Mood and private diary | Shusthota | COMPLETE | Shusthota diary | — |
| Local nutrition, routines | Shusthota | BLOCKED | — | Clinically reviewed content |
| Saved facilities | Poth / Shonket | PARTIAL | Birth facility on device | Alternative facility is a free-text item in the birth plan |
| Contextual Barta entry points | Barta | PARTIAL | Links from the Care plan and the birth plan open `/app/ask` | Prefilled task context (needs Barta owner) |
| Guided tasks, voice navigation | Adapt / voice | PARTIAL | Existing Hey Prohor, read-aloud | Guided presentations for the six tasks |
| Newborn vaccination schedule | Jibonrekha | BLOCKED | — | Verified Bangladesh EPI schedule |
| Postpartum recovery tracking | Jibonrekha | PARTIAL | After-birth hero, WHO postnatal contacts, notes | Structured recovery observations need review |

Rejected as duplicates:
- a second facility store (Shonket's watch already holds it);
- a second mood store (Shusthota holds it);
- a second supporter system (Bondhon holds it).

## Birth preparation (done this phase)
- **Where:** Care plan section, shown during pregnancy only.
- **Items:** alternative facility, backup transport, birth companion, people to call, money, documents, questions, notes. Each has its own status:
  - not prepared;
  - planned;
  - done;
  - needs review;
  - not for me.
- **Bag:** a 9-item bag checklist.
- **Shared data:** preferred facility and transport come from the shared Shonket record; the plan links to Poth and Shonket to set them.
- **Links:** Bondhon, Bujhi, Barta and Shonket.
- **Progress:** counts only "done" and "not for me" items. The page says it is practical preparation, not a safety measure.
- **Summary:** a preview with a print button. The summary says "my own notes, not a medical document".
- **Storage:** `localStorage` key `prohor-birth-plan-v1`. The stored data is sanitized when read. Tests: `tests/unit/jibonrekha-birth-plan.test.mjs`.
- **Limitation:** printing prints the whole page, not only the summary.

## Visit preparation (done 2026-12-11)
- **Where:** Care plan, `care-plan/VisitPrepPanel.tsx`; logic in `care-plan/visit-prep.ts`. No new API, table or upload path.
- **Data:** it reads the owner-scoped records the page already loads (`/api/care-records`, session- and RLS-protected). Bujhi report values are the observations Bujhi already committed (`document_extracted`).
- **Four steps, one open at a time:**
  1. Visit date, with her recorded visits listed and her pregnancy stage optional.
  2. Her measurements and report values, each with a tick box.
  3. Symptoms and medicines. Medicines are included only after she ticks "I checked this list"; editing the list clears the tick.
  4. Questions, added with Enter or the Add button and removable. A link opens Barta; no records are passed to it.
- **Provenance:** kept separate as self-reported, from report not yet checked (highlighted), from report checked by her, clinician confirmed, and clinician entered.
- **Summary:** values, units and dates are copied verbatim, never recalculated. Google Health and other device rows are never listed or printed, and baby rows are left out.
- **Print:** prints only the summary (`print-only.ts` with `care-plan-print.css`). The birth plan print now uses the same helper.
- **Tests:** `tests/unit/jibonrekha-visit-prep.test.mjs` has 5 tests covering provenance mapping, empty and partial choices, deselection, a missing id, device and baby exclusion, verbatim values, the medicines confirmation gate and blank questions. All Jibonrekha unit tests: 64 pass, 0 fail.
- **Browser (isolated harness, synthetic records, 390 px Bangla):**
  - Four records were listed with the correct source labels and the Google steps row was absent.
  - Ticking all and then unticking one left that one out of the summary.
  - The unverified glucose value was labelled as not checked.
  - Medicines were hidden until confirmed.
  - A question typed and added with Enter appeared in the summary.
  - No horizontal overflow.
  - A defect was fixed: step counts showed Latin digits in Bangla.
- **Not verified:**
  - The print dialog output.
  - The panel inside the signed-in page.
  - Owner isolation in a live session. It relies on the existing `/api/care-records` checks; `npm run test:rls:guards` passed 5/0 earlier today.
  - There is no medication record in the schema, so medicines are her own confirmed text.
  - There is no report-document list API, so reports appear as their committed values, not as whole documents.

## Bondhon support tasks (done 2026-12-11, authorized by the user)
- **Migration:** `supabase/migrations/20261211172145_bondhon_support_tasks.sql`. It is additive and creates:
  - table `supporter_tasks`, with forced RLS and closed to every client role;
  - `prohor_assign_support_task`, `prohor_support_tasks`, `prohor_update_support_task` (security definer, executable by `authenticated` only);
  - an internal helper, `prohor_support_connection_active`, that no client can call.
- **Recorded version:** Supabase recorded it as `20261211172145`, and the file was renamed to match.
- **Rollback:** `drop function public.prohor_update_support_task(uuid,text), public.prohor_support_tasks(), public.prohor_assign_support_task(uuid,text,text), public.prohor_support_connection_active(public.supporter_connections); drop table public.supporter_tasks;`
- **Rules, checked on every call in the database:**
  - Only the mother assigns or cancels.
  - Only the connected supporter acknowledges or completes.
  - The connection must be accepted, unrevoked and unexpired, have the `care_coordination` scope, and both roles must be approved.
  - Revocation or expiry hides tasks from the supporter immediately; the mother still sees her history.
  - At most 30 open tasks per connection. Notes are 300 characters or fewer and are trimmed.
  - Kinds: transport, hospital bag, visit logistics, daily help, review a birth-plan item.
  - No health data is joined in and no notification is sent. The UI says "no message was sent".
- **Dry run before applying:** 18 behaviour checks ran inside a transaction forced to roll back on prahor-mvp, using synthetic users. All behaved as intended, and nothing was left afterwards (0 users, no table). The checks covered:
  - assigning;
  - visit-only scope rejected, unknown kind rejected, over-long note rejected;
  - a supporter sees the task and cannot assign;
  - acknowledge and complete, with a second complete returning 409;
  - a supporter cannot cancel;
  - a different user sees 0 tasks and cannot update;
  - after revocation the supporter sees 0 and cannot act, while the mother still sees 2 and cannot assign;
  - the mother can cancel;
  - an expired connection is rejected;
  - the note is trimmed;
  - a direct table read is refused (42501) and the helper cannot be called.
- **After applying:** RLS is forced. `authenticated` and `anon` have no table privileges, `anon` cannot call the functions, and the helper is not executable.
- **API:** `/api/support-tasks`. Unauthenticated GET returns 401 and a cross-origin POST returns 403 (checked live on localhost). The route is registered in `current-api.ts` and `docs/architecture/api-contracts.md`.
- **Tests:** `tests/unit/bondhon-support-tasks.test.mjs` (3) covers the contract and the migration guard. Full unit sweep: 562 pass, 0 fail. `eslint .` exits 0.
- **UI:** `SupportTasksPanel` sits in Account → Supporters, below the existing supporter controls. The mother can ask for help and cancel; the supporter can mark a task seen or done. The birth plan's companion item links there.
- **Not verified:** the two-account browser flow, because the pane has no session.

## Maternal Care Passport (done 2026-12-11)
- **Files:** `care-plan/passport.ts` (read model) and `care-plan/CarePassportPanel.tsx` (Care plan, below visit preparation).
- **Storage:** none. No route, no URL and no database table. The document is assembled in the browser at review time from data the page already holds:
  - the records from `/api/care-records` (owner-only, returns 401 when signed out, checked live);
  - the birth plan and the Shonket/Poth facility and transport, both on this device.
- **Sections:** nine, all opt-in, chosen in two places. A section must be switched on, and rows inside it (measurements, report values, visits) must also be ticked one by one. The sections are:
  - name, typed by her;
  - pregnancy stage and dates;
  - measurements;
  - report values, with verified and unverified labels;
  - visits (date and place only; visit notes are never copied);
  - medicines and allergies, her own text, included only after she confirms it;
  - birth preparation;
  - people to call;
  - questions.
- **Exclusions:** Google Health and device rows and baby rows are never offered or printed.
- **Review step:** shows exactly what will print, with the generation time, each observation's date, units and source label, and the statement that it is "not an official, government-issued or clinician-certified document". Print is disabled while the passport is empty, and printing prints only the passport.
- **Sharing hook:** `passportShareDraft()` returns `{kind:"care-passport", version:1, document, requiresConsent:true}`. It is not wired to any sender; future Bondhon sharing must go through consent with a named recipient and an expiry.
- **Tests:** `tests/unit/jibonrekha-passport.test.mjs` has 5 tests covering:
  - an empty passport;
  - section-off cases that exclude ticked rows;
  - verbatim values;
  - device and baby rows excluded;
  - visit notes never copied;
  - the medicines confirmation;
  - the share draft requiring consent;
  - a missing pregnancy.
- **Browser checks (isolated harness, synthetic data):**
  - Bangla at 390 px: the empty review shows a message and Print is disabled. With selections, the passport showed BP (you entered), glucose ("not yet checked"), the visit with its place, and the stage, due date and last period. The unticked haemoglobin, the Google steps and the private visit note were all absent. No overflow.
  - Print isolation: exactly one target is marked and cleaned up after printing.
  - Empty records in English at 1440 px: shows "No pregnancy dates recorded", "Nothing recorded yet" and "No visits recorded". No overflow.
- **Not verified:** the real print dialog output, and the panel inside the signed-in page.

## Package 2: Bondhon trusted care circle (2026-12-12)
- **Where things live:**
  - The mother's workflow is in Bondhon (`/app/bondhon#practical-help`).
  - The supporter's workflow is in Account → Supporters.
  - The mother's Account tab links to Bondhon, and Bondhon links back to Account for inviting, reviewing and revoking supporters (the existing revoke).
  - Jibonrekha shows only a compact line in the birth plan ("N not yet seen · N seen · N marked done", counts only, no task text) with a link to Bondhon.
- **New in this package:**
  - **Note visibility:** when "Show my note to the supporter" is unticked, the database never returns the note to the supporter.
  - **Reassign:** moves an open task to another of her active care-coordination supporters. The task starts again as "asked, not yet seen" and the previous supporter loses it.
  - **Status labels:** status labels report only what the database records: asked, seen, marked done by the supporter, cancelled by you. Saving says "no message was sent", and when a supporter's access has ended the task shows "supporter no longer has access".
- **Migration:** `supabase/migrations/20261211183350_bondhon_support_task_visibility.sql`. It is additive: a `note_visible` column with default true, a 4-argument `prohor_assign_support_task` overload (the 3-argument version still works), the list function replaced with the same signature, and a new `prohor_reassign_support_task`.
  - **Applied to prahor-mvp on 2026-12-12** with the user's approval, recorded as version `20261211183350` (file renamed to match). Checked after applying: the column exists; `authenticated` can call reassign and both assign versions; `anon` cannot; the table stays closed to clients.
- **Dry run on prahor-mvp (rolled back, synthetic users, nothing left; checked afterwards: 0 users, no column, no function):** 18 checks. They covered:
  - invitations: assigning before acceptance is refused (42501), a wrong person cannot accept (P0002), the right person can;
  - assigning: the 3-argument version still works, and a null visibility is refused (22023);
  - the hidden note: the mother sees it, the supporter does not, and a shown note is visible;
  - reassigning: a supporter cannot reassign (P0002), the same supporter is refused (22023), a valid reassign resets the task to asked, clears "seen" and moves it to the new supporter (confirmed in a separate run), the old supporter loses the task and cannot complete it (P0002), and a revoked supporter is refused (42501);
  - concurrent changes: reassigning or cancelling after the supporter completed returns 409 (PT409);
  - revocation: a revoked supporter sees 0;
  - anonymous callers are refused (42501).
- **Tests:** `tests/unit/bondhon-support-tasks.test.mjs` now has 5 tests, covering the reassign and visibility shapes and the migration guards.
- **Browser (isolated harness, stubbed API, Bangla, 390 px):**
  - Saving sent `noteVisible:false` and the success message said no message was sent.
  - Reassigning sent the right IDs and the message explained the "not yet seen" reset.
  - A 409 showed "already changed, list refreshed" and a 503 showed "not switched on yet".
  - A hidden note was marked "only you see this note", a revoked supporter's task was marked "no longer has access", and a completed task showed its time.
  - No overflow.
- **Passport and visit summary:** neither is shared through Bondhon. `passportShareDraft()` is the integration point, and sharing must use the existing care-request consent with a named recipient and an expiry. Nothing is disclosed automatically.
- **Not verified:** the two-account live flow, because the pane has no session.

## Package 3: Google Health and unified tracking audit (2026-12-12)
The integration was already built. This package audited it against the brief, closed one honest-labelling gap and verified it live where possible.

**Audit results:**

| Area | Status | Evidence |
|---|---|---|
| OAuth with PKCE, state, single-use transaction, session binding | COMPLETE | `jibonrekha-google-health.test.mjs` 12/0. Live: a forged callback (`code=x&state=y`) redirects to `?googleHealth=session-expired` and never succeeds. |
| Encrypted token storage, refresh, rotation | COMPLETE | Unit tests. Live database: the refresh token is stored as ciphertext only. |
| Granular permissions (sleep / activity / measurements) | COMPLETE | The live connection holds 2 of the 3 permission groups (the partly-authorized case). `daily-view` mode C test. |
| Initial import, Sync now, scheduled sync, backoff, lease | COMPLETE | Live connection: identity verified, last successful sync 2026-12-11 13:51 UTC, 0 failures. A live scheduler run (`POST` with the server secret) answered `due:0`, which is correct because the last sync was 5 h earlier, under the 6 h threshold. Database tests `google-health-scheduler` 4/0 and `google-health-import` 3/0. |
| Scheduler query (open risk #5: chained `.or()`) | **RESOLVED** | Live PostgREST check: two contradictory `.or()` filters return 0 of 1 rows, so they are ANDed as intended. |
| Reconnect, disconnect, imported-data deletion | COMPLETE | Unit and database tests (stale writes refused after delete or disconnect; manual rows kept). Not exercised live, to avoid deleting the real connection. |
| Measurements | COMPLETE | Sleep (with stages), steps, active minutes, heart rate daily average and range, resting heart rate, latest heart rate, HRV, exercise duration, active energy and weight. Blood pressure stays manual only, because Google Health v4 has no data type for it. There is no stress score and no fetal heart rate. |
| Manual and imported coexisting; missing is never zero | COMPLETE | `daily-view` tests 9/0 (modes A–D, stale import, a pulse never merged with wearable heart rate, manual and Google weights coexisting). A code search found no missing-to-zero fallbacks. Manual entries live in `jibonrekha_daily_entries` and are never overwritten by imports. |
| Daily archival, Asia/Dhaka, late data, catch-up | COMPLETE | `day-boundary` tests 8/0. A clinical check-up is never marked complete. |
| Signed-out access | COMPLETE | Live: connection and wellbeing return 401; scheduler `GET` and `POST` without the secret return 403. |
| 30-day history | **FIXED (label)** | Each sync imports 7 days, so the 30-day view fills in over time. The view now says so in English and Bangla. A backfill was not built: it would loosen the 7-day limit in six provider readers and could not be checked against live data. |

**Live provider status:**
- OAuth consent, the token exchange and identity verification have worked for one real account (connected and verified).
- That account returned **no measurements** from Google, so 0 imported days are stored. A live import of real values is therefore **not yet proven**: it needs a Google account whose devices have recorded data, plus Sync now while signed in.
- `CRON_SECRET` is not in `.env.local`. It is needed only on Vercel for the daily cron; the external scheduler secret is present.

**Not verified:**
- The Wellbeing area in a signed-in browser session (the pane is signed out).
- Disconnect and deletion run live.

## Next phases (not started)
1. Visit preparation: extend `AccountVisitPack` with symptoms, a medication confirmation and questions. Add verified Bujhi reports, which needs Bujhi's read contract.
3. Adapt guided tasks.
