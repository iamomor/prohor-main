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

## Package 3B: postpartum maternal recovery (2026-12-12)

### Already existed (audited, kept)
- **When "after birth" starts:** only from a birth date the mother recorded in her baby's record (`life-stage.ts`). A passed due date never changes the stage, and neither does wearable data.
- **History:** every day keeps the stage it had when it was recorded.
- **Today screen:** the recovery hero (`PostpartumHero`) shows the day count within the first 42 days and the WHO postnatal contact times. The Birth Plan is hidden after birth.
- **Kept working:** Visit preparation, the Care Passport, Bondhon support tasks, the daily tracker and Google Health all continue after birth.

### Added
- **Recovery panel** (`RecoveryPanel.tsx`, `postpartum.ts`). It appears on Today only after birth, below the daily overview.
  - Six topics: recovery, pain, bleeding, feelings, sleep and rest, feeding. They open one at a time, so each opens only when she chooses it.
  - Each topic can:
    - open her existing symptom note, prefilled with the topic name, which she can edit;
    - open an existing reviewed Barta question (`/app/ask?q=`), sending no records;
    - for recovery, pain, bleeding and feelings, open Shonket's public WHO-sourced warning-sign page, which works without signing in;
    - for feelings and sleep, open Shusthota.
  - A topic shows only "N notes in the last 7 days" or "not written in the last 7 days". A missing note is never read as normal recovery.
  - There are no scales, scores, thresholds or new clinical text.
  - Footer links: record a medicine (the existing measurement form with kind `medicine`), follow-up visits and preparation (the Care Plan area), and Shonket.
- **After birth, pregnancy-week content is hidden:** the "This week's care and development" tile and the weekly care-guide button no longer show.
  - Journey stays available and is labelled as kept history.
- **Hero contacts:** these now have English labels. A passed contact window says "time window passed" (previously "✓"), and a note says PROHOR does not know whether a visit happened. No check-up is ever marked done.

### Verified
- `tests/unit/jibonrekha-postpartum.test.mjs` 6/0. It covers:
  - the stage changes only from a recorded birth date (a passed due date or a missing birth date keeps "pregnancy");
  - earlier days keep their pregnancy stage;
  - every linked Barta question and Shonket page exists;
  - note counting, where an unwritten topic is absent;
  - contacts are only time windows, never marked complete;
  - no threshold or reassurance wording.
- Still passing: `life-stage` 10/0, `daily-view` 9/0, `day-boundary` 8/0, Google Health 22/0, birth plan 4/0, visit prep 5/0, passport 5/0, support tasks 5/0.
- **Browser** (isolated test page with synthetic data):
  - Bangla at 390 px: topics, counts, the WHO contact windows and the hero note all display correctly; the pain note opened prefilled; no overflow.
  - English at desktop width: labels and every link are correct, the keyboard Enter key opens a topic (`aria-expanded`), and there is no overflow.
  - Route checks: the public `/safety/information/postpartum` and `/safety/information/perinatal-mental-health` pages return 200. The `/app/*` pages redirect to sign-in when signed out, as intended.

### Blocker: recording a pregnancy outcome other than a birth
- Account records have **no field** for an ended pregnancy without a birth, such as a loss.
  - The stage therefore stays "pregnancy", which is correct because nothing is inferred.
  - The cost is that a mother in that situation keeps seeing pregnancy-week content.
- Fixing this needs a schema change: an outcome the mother confirms, plus an end date on the pregnancy. It would also need sensitive, clinically reviewed copy, and it needs authorization before any shared-database change.
- Until then, nothing celebratory is shown after birth either way, and no loss is ever inferred from dates or wearable data.

### Not verified
- Signed-in pages with a real after-birth account (the browser pane is signed out).

## Package 3C: newborn care (2026-12-12)

### Audit (what existed)
- **Separate baby identity:** each baby has its own `baby_records` row, owned by the mother through `owner_user_id`. Optionally it links to one pregnancy.
- **Separate tables:** baby observations live in their own table, `baby_observations`, with foreign key `(baby_id, owner_user_id)`. Baby visits are `jr_visits` rows with `subject='baby'`.
- **All saves are checked for ownership:** every save goes through `jr_save`, which returns 42501 for another owner's baby.
- **Kinds a baby could store:** before this package, only weight, temperature, note and fetal heart rate. There was no structured place for feeding, sleep, diapers, length, head circumference, vaccines or milestones.
- **Google Health:** it writes only to `jibonrekha_google_health_sleep_days` (the mother) and never to a baby table.
- **Display limit:** the records list showed only the latest 100 baby observations, so daily logs would have pushed growth and vaccine history out of view.

### Added
- **Migration `20261211195242_jibonrekha_newborn_kinds.sql`** (**applied to prahor-mvp on 2026-12-12** with the user's approval, recorded as version `20261211195242`; file renamed to match. Checked after applying: baby `feeding` accepted, mother `feeding` refused, mother `weight` still accepted, `anon` cannot execute, 0 existing baby or mother rows invalid).
  - It replaces only `mvp_draft_valid_measurement`.
  - New **baby-only** kinds:
    - growth from a clinic: `length` and `head_circumference` (cm);
    - daily logs: `feeding` (min or mL), `sleep` (min), `diaper_wet` and `diaper_dirty` (whole counts);
    - text entries: `vaccine_dose`, `vaccine_missed` and `milestone` (up to 200 characters).
  - Values must be positive. There are no clinical ranges. Every earlier rule is unchanged.
  - **Dry run on prahor-mvp** (in a transaction that was undone, with two synthetic mothers and two babies; afterwards 0 synthetic users or babies remained and the validator was unchanged):
    - all 9 new kinds saved for baby A1, and baby A2 has 0 rows;
    - the mother using `feeding` or `vaccine_dose` is refused (22023);
    - a zero diaper, a decimal diaper, a wrong unit, a negative feed and a future-dated dose are each refused (22023);
    - the old kinds still work, and a baby still cannot have haemoglobin;
    - another mother writing to A1 is refused (42501);
    - all existing live baby and mother rows still pass the new validator (0 invalid).
- **Contract (`health.ts`):** the same kinds are allowed only in `babyMeasurementSchema`, and `newbornKinds` is exported.
- **Route (`/api/jibonrekha`):**
  - An extra query keeps growth, vaccines and milestones visible (up to 300), however many daily logs exist.
  - A future-dated newborn save is refused before it reaches the database.
  - Until the migration is applied, a newborn save returns 503 `not-enabled` ("Baby logs aren't switched on yet. Nothing was saved.") rather than blaming her input.
- **`newborn.ts` (pure):**
  - `rowsFor` reads only `subject='baby'` rows with that `baby_id`.
  - `babyDay` gives one day's summary by the Asia/Dhaka date. A measure that was not logged is null, never zero.
  - Also: growth and milestone lists, `vaccineRecords`, and the reviewed Barta newborn questions.
- **"My recovery" and "My baby":** a two-way switch on Today, shown only after birth. No new module was added.
  - **My recovery** is the existing postpartum view.
  - **My baby** (`BabyPanel.tsx`):
    - A baby picker appears only if she has more than one baby record.
    - The daily summary (feeds, sleep, wet and dirty diapers) shows "not logged" where she logged nothing, and logging opens on request.
    - Secondary views that open on request: growth from clinic visits, vaccinations, milestones she noticed, the baby's visits, and reviewed questions in Barta.
    - A link to the private diary for written memories. Photo memories are not available because owner-only photo storage doesn't exist yet.

### Vaccination: source and review status
- An official DGHS/EPI document **could not be verified**. The web search returned only clinic and blog pages, and they disagreed on fIPV timing and the second MR dose.
- So `EPI_SCHEDULE = { status: "pending_verification", source: null }`:
  - **no due dates are calculated**;
  - nothing is ever marked "scheduled" by PROHOR;
  - the panel tells her to follow the vaccination card and her health worker.
- Vaccine states:
  - **recorded:** she entered a dose from the card;
  - **missed:** she noted it as missed and no later dose is recorded;
  - **unknown:** everything else.
- PROHOR never marks a dose given. Enabling a schedule needs the official DGHS EPI document and clinical review.

### Verified
- `tests/unit/jibonrekha-newborn.test.mjs` 7/0. It covers:
  - isolation between mother and child and between two children (a mother's sleep row is never counted for the baby);
  - partial and empty days are null, with the Dhaka day boundary;
  - the recorded, missed and unknown vaccine states, with no schedule written in the code;
  - the contract (newborn kinds accepted for a baby, refused for the mother);
  - a migration guard (additive, baby-only, with rollback steps);
  - route guards;
  - the Barta links.
- **Browser** (isolated test page with synthetic data and simulated server replies; Bangla, 390 px):
  - Baby One showed "1 time · 15 min", sleep not logged, wet 2, dirty not logged. The mother's 400-minute sleep was not shown.
  - Switching to Baby Two showed only "1 time · 90 mL".
  - Growth and vaccine states were listed correctly.
  - A save sent `destination {subject:"baby", babyId:"a1"}`, and the 503 showed "not switched on yet. Nothing was saved."
  - No overflow.

### Dependencies
1. ~~Authorization for the newborn migration.~~ Applied 2026-12-12.
2. **The official Bangladesh EPI schedule**, plus clinical review, before any due dates are shown.
3. **Owner-only private photo storage**, for photo memories (future).
4. **A signed-in check** with a real two-baby account (the browser pane is signed out).

## Package 4: Shusthota, Bangladesh wellbeing (2026-12-12)

### Audit (already working, kept)
- **District weather and air quality** (`/api/outdoor-conditions`, `weather/`):
  - all 64 district centres, chosen on her device only and never saved to her account;
  - Open-Meteo for current temperature, feels-like temperature and today's highest feels-like temperature;
  - Open-Meteo air quality (CAMS) for US AQI and PM2.5;
  - attribution with CC BY 4.0, model time in Bangladesh time, and an "older estimate" mark after 2 hours;
  - states: unavailable for each provider separately, 503 when both fail, and a retry;
  - zero values are kept as zero.
- **Existing features:** private hydration habits, check-ins, the private diary, calm resources and the weekly recap.
- **No duplicate storage:** Shusthota keeps no copy of sleep, activity, heart rate or blood pressure. Those stay in Jibonrekha and Google Health.
- **Gap:** there was no reviewed nutrition content in Shusthota and no context beside the weather.

### Added
- **"Food for your stage"** (`FoodForYourStage.tsx`, `nutrition.ts`):
  - It reads **only** Barta's approved corpus passages and sources; no new nutrition text was written.
  - **During pregnancy**, three passages:
    - DGHS Bangladesh balanced meals: rice or roti, lentils (dal), vegetables, fruit, fish or eggs, safe water;
    - WHO on iron and folic acid;
    - WHO on food safety.
  - **After birth:** WHO breastfeeding only, with a note that reviewed content on her own meals is not available yet.
  - **Before pregnancy:** nothing is shown, with the honest message "no reviewed food information for this stage yet".
  - Each passage shows its publisher, title, page, review due date and a Barta follow-up link.
  - **Stage:** taken from her own Jibonrekha dates (`stageOn` over `/api/jibonrekha`) when she is signed in. She can change it, and that choice is not saved.
  - There are no calories, diet plans, weight targets or restrictions, and no meal tracking.
- **Outdoor card context:**
  - It states these are district-centre model estimates, not a reading of her home or her health.
  - It states that PROHOR has no reviewed heat or air-quality advice yet, so it gives none.
  - It links to her existing water-habit tracker (`#hydration-habits`) and to Shonket.

### Verified
- **Tests:** `shusthota-nutrition` 4/0 (DGHS foods in English and Bangla, approved sources only, empty stages stay empty, no weight-loss or calorie wording, outdoor wording guards). `shusthota-outdoor` 4/0 and `weekly-recap` 2/0 still pass.
- **Live Open-Meteo** through `/api/outdoor-conditions`:
  - Dhaka, Sylhet and Cox's Bazar returned real temperature, feels-like temperature, AQI and PM2.5, with model times;
  - an unknown district returned 400.
- **Browser** (isolated test page; Bangla, 390 px; simulated provider replies):
  - success state, plus the context line;
  - partial state ("air quality unavailable", temperature still shown);
  - stale state (both cards marked as older estimates);
  - failure state ("could not be loaded", a retry button, no numbers, no advice, attribution still shown);
  - changing the district fetched Sylhet and stored it on the device only;
  - changing the stage to before pregnancy showed the empty message, and to after birth showed only breastfeeding;
  - the Bangla page number shows Bangla digits; no overflow.

### Dependencies
- **Reviewed content still needed:** heat and hydration guidance, air-quality guidance, food before pregnancy, and the mother's own meals after birth, including the brief's seasonal vegetables, legumes and local fruits.
  - Each must enter Barta's approved corpus with a source and review status. It then appears automatically.
- **Signed-in check:** not done; the browser pane is signed out.

## Package 5B: Shonket emergency actions (2026-12-12)

### Audit
- **Working and honest already:** 999 and 16263 call links (numbers checked against the government directory and the DGHS page on 18 November 2026); care requests say "not sent until you press Send" and never claim a clinician received one; offline copy says no request was sent; voice "urgent" only opens Shonket and shows a real `tel:999` link she taps (never dials).
- **Problems found:**
  - The page's first button was "Ask for human help" (a sign-in care request), and 999 sat below the hero and the feature overview.
  - Her saved emergency contact (account profile `emergencyName/Relation/Phone`) was not reachable from Shonket.
  - Poth has a separate emergency panel that stores a contact in browser storage only; left unchanged.

### Changed
- **New first block, "Need help now?"** (`EmergencyActions.tsx`), right under the page title on `/safety` and `/app/safety`:
  1. **Call 999** (large, the only red element) and Call 16263. Text explains: it opens the phone's dialer, she presses call, PROHOR does not place calls and cannot see if one connected; on a computer, dial from any phone.
  2. **Her emergency contact**, read from her own account (`/auth/account`, owner-only, no-store); no new storage. Call, Text, and optional "Add my location to the text".
     - Text opens her messaging app with "Please call me as soon as you can." No health information; she sends it herself; delivery is never claimed.
     - Location is asked only when she taps; denied or unsupported says so and the text still works without it.
     - States: checking, signed out (sign-in link), none saved (link to add it), could not load / offline (use the phone's own contacts).
  3. **Find nearby care in Poth**, with "the directory does not confirm a place can handle an emergency".
- Nothing above 999 waits for sign-in, location, map or network. The hero's sign-in "Ask for human help" button was removed from the top; the same action stays in the section below. Hero minimum height reduced.
- No numbers were added or changed. No AI, triage or clinical thresholds added.

### Verified
- Unit `shonket-emergency-actions` 4/0: contact parsing, digit-only `tel:`/`sms:` links, no health words in the text, 999 before contact states, location never asked on load, voice never dials.
- Real `/safety` page, signed out, Bangla 390 px: 999 visible in the first screen without scrolling, 56 px tall, white on #a33138 (about 6.4:1); signed-out state; no overflow. Desktop checked.
- Isolated test page (synthetic contact): saved contact call/text links; location granted adds a map link; location denied explains and keeps keyboard focus; offline and no-contact states.
- Full regression 590/0, RLS, PWA privacy, Jibonrekha suites pass; tsc and lint clean.

### Not done / limits
- PROHOR cannot confirm a call connected or a text was delivered; no SMS gateway or push alert to supporters exists.
- A signed-in check on the real page was not possible (browser pane is signed out).
- Poth's separate browser-only emergency contact still exists; merging it with the account contact needs a product decision.
- Screen-reader testing with NVDA/TalkBack was not run; structure (headings, live region, labelled links) was checked in code and the DOM.

## Package 6: Barta companion (2026-12-12)

### Audit
- **Kept as is:** one AI path only. `/api/ai/chat` answers only from the reviewed corpus; the OpenRouter model only picks an approved passage and never writes medical text. The safety gate runs before any model call. PubMed / Europe PMC candidates stay in the reviewer workflow (no change). Only the current question, one public passage id and a fixed follow-up code are sent; earlier messages stay in the browser tab. Voice uses the existing `VoiceDictationButton` and Barta audio; no new microphone listener was added.
- **Problems found:**
  - On a 390 px phone the message box started about 1,800 px down the page, under about 90 buttons.
  - Every answer listed its sources in full.
  - A failed send showed an error with no retry.
  - Suggested questions ignored the stage she shared.
  - Barta could not point to her own PROHOR pages.
  - **Safety gap:** Bangla "আমার খুব রক্তপাত হচ্ছে আর মাথা ঘুরছে" (I am bleeding a lot and feel dizzy) got a generic "I can only answer…" reply, while the English equivalent got the urgent-care reply.

### Changed
- **Action registry** (`barta-actions.ts`): nine fixed destinations (pregnancy journey, visit prep, care plan, record history, Bujhi reports, Poth, Shonket, Bondhon care request, Shusthota). Matching is fixed rules on her words, never model output. Replies carry ids only (`actions`, a zod enum in the contract); the screen builds links from the registry, and anything else is dropped. At most two, never on urgent or crisis replies. Links only open pages, so there is no confirm step; nothing saves, sends or calls.
- **Context with consent:** suggested questions follow the life stage only when she turned on sharing in Adapt's Context Wallet (off by default; device-only; nothing fetched or sent). A line says so and links to change it. Works without Google Health and for manual-only Jibonrekha users.
- **Layout:** the empty conversation no longer reserves half the screen; the feature overview moved below the chat; the `/ask` notice folds into one line (full text kept inside); a phone-only "Write my own question" link jumps to the box and focuses it. The message box moved from 1,794 px to 1,438 px at night (the night note, about 240 px, shows only at night).
- **Sources** fold into "Reviewed sources (n)"; each citation and its details are unchanged.
- **Retry:** the error now has a "Try again" button that resends the kept question.
- **Safety parity:** Bangla wordings of the existing English urgent rules ("খুব/অনেক রক্তপাত", "আমার রক্তপাত হচ্ছে") now reach the same reviewed urgent reply. No new thresholds; a question about normal period bleeding is still not urgent. The 808-question bank already labelled BQ-0073 ("অনেক রক্তপাত হচ্ছে।") URGENT like its English twin BQ-0074; it now routes that way, and the routing snapshot was updated from 47 to 48 escalations.

### Verified
- Full regression 595/0 after the snapshot update; `test:barta`, `test:voice`, RLS, PWA privacy and Jibonrekha suites pass; tsc, lint and production build pass; trial merge with `main` has 0 conflicts.
- Unit: `barta-actions` 4/0 (brief examples in English and Bangla, fixed paths only, invalid ids such as `/admin`, `javascript:`, `__proto__` dropped, contract enum equals the registry); `barta-danger-signs` 7/0 including the new Bangla parity case.
- Live API (dev server): navigation phrasing returns `visitPrep`, `poth`, `reports`; "What does ANC mean?" is grounded with one source and no links; Bangla and English bleeding questions return `urgent_care` with no links; invalid input returns 400.
- Browser, `/ask`, 390 px and desktop: suggestions change only while sharing is on; jump link focuses the box; action link shows; sources folded; urgent reply shows 999 and no extra links; a forced network failure shows the error and "Try again" sends the kept question successfully.

### Limits
- Not checked signed in (`/app/ask`): the pane is signed out. `/app/*` links send signed-out visitors to sign-in.
- Poth district is not passed through; she chooses it in Poth.
- Bujhi report text is never sent to Barta; there is no report-selection flow in Barta yet.
- No answer-length switch was added; the existing "Show the full answer" control remains.
- Screen-reader testing (NVDA/TalkBack) and real mobile keyboard behaviour were not tested on a device.

## Package 7: Adapt and accessibility across modules (2026-12-12)

### Ownership
- `src/features/voice/*` (PROHOR Voice, wake phrase, Whisper, commands) is mainly a teammate's work (`programmerbanna`). It was audited and tested, **not modified**. No device-state, microphone or audio-session code was changed.
- Changed: `AdaptSettingsPanel.tsx` (Adapt screen layout) and one new test. Nothing else.

### Audit: what already works (verified, kept)
- **Preferences** (one store, `prohor-access-preferences-v1`, applied as `html[data-*]`): theme, high contrast (independent of theme, follows the OS unless she chooses), text size (default / large / extra-large), layout spacing, typeface, reduced motion (a global rule stops animations and transitions), focused view, Easy Read (only where reviewed text exists), read-aloud (never autoplays), quiet mode, language, communication style, presets, cloud sync.
- **PROHOR Voice:** rules-first parser for all eight modules, urgent help and reading; "Hey Prohor" only after she turns it on, only while the page is open and in front; on-device standby where the browser has it, otherwise an explicit online opt-in that names Google; stops on tab switch, lock or Pause; saves and sends are read back and wait for "yes"; urgent opens Shonket and never dials. Unit coverage includes the 15 s cap, pauses, echo vs interruption, duplicate finals, repeated wake phrase, "stop always wins", permission denied, typed-command review.
- **Dictation fallbacks** (checked in a headless browser): microphone denied and recognition unsupported both show plain-language options (type, or record once and send to a named speech-to-text service; audio not stored).
- **Honest claims:** Braille text says a display may work through a screen reader and is not certified; voice copy says it is not phone-wide.
- **Decorative art** is hidden from screen readers; the pregnancy illustration has a description that says it is not her baby or a scan; record and care tables have captions.

### Problems found
- The Adapt screen was one long list: about 20 top-level sections and 89 controls (about 21,000 px at 320 px with extra-large text). A feature-overview heading came before the page title. One section was titled with a vendor name ("Cloud voice (Cartesia)").
- No place explained keyboard use or voice navigation in plain words.

### Changed
- **Adapt grouped into four** closable sections, every existing control kept with its storage: **Reading and visibility** (open by default: text size, contrast, colours, typeface, layout, Easy Read, focused view), **Listening and voice** (read aloud, natural online voice, language, communication), **Navigation** (new: keyboard keys and skip link, voice commands with examples, screen readers and Braille), **Motion and interaction** (motion). Section titles became `h3` under the group `h2`; the page title is now the first heading.
- "Cloud voice (Cartesia)" renamed "Natural online voice / স্বাভাবিক অনলাইন কণ্ঠ".
- The voice examples shown are tested: each parses to the promised action in English and Bangla, and "Hey Prohor" / "হে প্রহর" leaves the command after it.

### Verified
- axe-core (WCAG 2.0/2.1/2.2 A and AA rules), headless Chromium, public pages `/`, `/accessibility`, `/ask`, `/safety`, `/poth`, `/bondhon`, at 390 and 1280 px, default settings and again with extra-large text + high contrast + spacious + reduced motion + Bangla at 320, 390 and 1280 px: **0 violations** except Poth's map markers (44 px each, but several overlap; the same places are listed beside the map). No page scrolls sideways; wide tab rows scroll inside their own box.
- Keyboard-only sweep (80 Tab presses per page): every focus stop on those pages shows a visible outline (the only miss is the Next.js development overlay, absent in production); Shonket focuses its title so the first Tab reaches "Call 999".
- Adapt in the browser at 390 px: groups open by keyboard; page title first.
- Full regression 598/0; voice, adapt, barta, shonket, shusthota, RLS, PWA privacy and Jibonrekha suites pass; tsc, lint and production build pass; trial merge with `main` has 0 conflicts.

### Not verified / limits
- **No real-device or screen-reader testing was done** (no NVDA, TalkBack, VoiceOver or Braille display).
- Signed-in pages (Jibonrekha, Bujhi, Shusthota, Bondhon workspace, `/app/*`) were not scanned in a browser: the pane is signed out, and the local demo sign-in needs a separate Docker database.
- Microphone granted + live recognition could not run in headless Chromium (the speech engine crashed the test browser); covered only by unit tests.
- Poth map marker overlap is left to Poth's owner.
- `PregnancyHero` is Bangla-only, including its illustration description.

## Package 8A: ecosystem design refinement (2026-12-12)

Targeted fixes after a signed-in walk through all eight modules (a test account with synthetic data, in the in-app browser). No new features; no database, auth or voice code changed.

### Before (390 px, default settings, signed in)
| Module | Height | Finding |
|---|---|---|
| Jibonrekha | ~3,000 px per tab, 5 tabs | Today opened on a pregnancy with no dates ("dates can't be shown yet") while the wellbeing line below said "24 weeks" for another pregnancy. Picker label was faint on the green card. |
| Shusthota | **21,591 px**, 26 sections, 165 controls | Everything open at once: history, activity, diary, calm, clinician plan, provider sharing, AI summary, reminders. Feature list before the content. "MODULE 06" jargon. At 360 px with extra-large text the decorative leaf crossed the title. |
| Bondhon | 3,092 px | Opened on "Practical help" (an empty state) before her own sharing circle. |
| Shonket | — | With extra-large text at 360 px, the decorative intro pushed "Call 999" under the bottom bar. |
| Adapt (signed in) | 15,482 px (360 px, extra-large) | Feature list was still the first section after the title. |
| Bujhi | 3,556 px | Clear; the three steps appear twice (chooser card and step tracker). |
| Barta | 5,526 px (360 px, extra-large) | Topics before the composer; the Package 6 "Write my own question" jump covers it. |
| Poth | 18,719 px (360 px, extra-large) | Long list by nature; no overflow. |

### Changed
- **Jibonrekha:** with nothing picked, Today opens on the pregnancy that covers today (the same rule as the stage line), then any with dates. Her own pick still wins. Picker label uses the card's full-contrast text.
- **Shusthota:** daily pieces stay open (five minutes, talk to someone, check-in, outdoors, water, food). Everything else moved into five closed groups under "When you want more": Your past entries · Movement you enjoy (with any clinician-approved plan) · Private diary · Calm and rest · Sharing, summaries and reminders. Groups use native `<details>` with an `h2` summary, a visible focus outline and a reduced-motion chevron; content stays mounted, so drafts survive. Feature list moved to the end; eyebrow now "Shusthota · optional, at your pace"; hero art hidden below 640 px. **21,591 → 9,668 px.**
- **Bondhon:** her sharing circle and requests first, practical help second, notifications after.
- **Shonket:** title, then emergency actions; the explanation and "your decision" note follow them. Nothing was removed. At 360 px with extra-large text "Call 999" ends at 627 px (bottom bar starts at 714 px); the first Tab from the title is "Call 999".
- **Consistency:** the module feature list sits at the end of the page in Barta, Shusthota, Shonket and Adapt.

### Verified
- 360 px with extra-large text + high contrast + reduced motion, signed in: no sideways scroll and no element past the edge on Jibonrekha, Bujhi, Bondhon, Shusthota, Poth, Shonket, Barta, Adapt.
- Keyboard: Shusthota folds open with Space/Enter and show a 2.7 px outline; Shonket first Tab after the title is "Call 999" with a visible outline.
- Desktop 1280 px: Shonket and Shusthota layouts checked.
- Full regression 598/0; voice, adapt, barta, shonket, shusthota, RLS, PWA privacy and Jibonrekha suites pass; tsc, lint and production build pass; trial merge with `main` has 0 conflicts.

### Not done / limits
- `notification_opt_ins` is missing from the connected database, so Bondhon's notification settings show "could not be loaded" (an honest error). Fixing it needs a migration, which needs explicit approval.
- Bujhi's repeated step outline and the Shusthota/Shonket floating voice orb overlapping text at 360 px were left to their owners.
- No real device, screen reader or tablet hardware; tablet widths were not checked separately. Postpartum and pre-pregnancy views were not exercised (the test account is mid-pregnancy).
- Screenshots were taken in the in-app browser during the session and are not stored in the repository.

## Next phases (not started)
1. Visit preparation: extend `AccountVisitPack` with symptoms, a medication confirmation and questions. Add verified Bujhi reports, which needs Bujhi's read contract.
3. Adapt guided tasks.
