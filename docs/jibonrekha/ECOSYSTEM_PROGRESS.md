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

## Next phases (not started)
1. Visit preparation: extend `AccountVisitPack` with symptoms, a medication confirmation and questions. Add verified Bujhi reports, which needs Bujhi's read contract.
2. Bondhon support tasks. Needs a table (migration) plus server checks; requires authorization for `prahor-mvp`.
3. Adapt guided tasks.
