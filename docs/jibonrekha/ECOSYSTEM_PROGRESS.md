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
| Trusted supporters, scopes, expiry, revocation | Bondhon | COMPLETE (server) | `prohor_invite_supporter`, `prohor_revoke_supporter`, `supporter_connections` (RLS, 20-supporter cap, hashed token) | Support tasks: needs a schema decision |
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

## Next phases (not started)
1. Visit preparation: extend `AccountVisitPack` with symptoms, a medication confirmation and questions. Add verified Bujhi reports, which needs Bujhi's read contract.
2. Bondhon support tasks. Needs a table (migration) plus server checks; requires authorization for `prahor-mvp`.
3. Adapt guided tasks.
