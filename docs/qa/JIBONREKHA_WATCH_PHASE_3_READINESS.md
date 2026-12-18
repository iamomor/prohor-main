# Jibonrekha wearables: Phase 3 readiness

Starting point for Phase 3 (automatic daily tracking). It records where Phase 2 ended, what must be true before Phase 3 code starts, and where to begin. Phase 2 details and the capability matrix: [JIBONREKHA_WATCH_PHASE_2.md](JIBONREKHA_WATCH_PHASE_2.md).

## State at the end of Phase 2

- Branch `prohor-bluetooth`. Phase 1 was `0961b54`. Phase 2 is `ac1d602` (card and connection flow) and `61f535a` (card on by default in Vercel preview builds).
- **Working, simulated only:** the Connect smartwatch card and panel, Bluetooth guidance, broad native chooser, connection state machine, live pulse and battery, disconnect, reconnect and cleanup. Unit, browser, build, lint, typecheck and contrast checks pass with a Web Bluetooth test double.
- **Not verified:** any physical watch. All hardware rows in the matrix are U, D or N.
- **Not built:** saving a pulse reading, Google Health distance, background ingestion and a native bridge.
- **Flag:** `NEXT_PUBLIC_JIBONREKHA_WATCH_TEST`. `"true"` turns the card on. Unset turns it on in Vercel preview builds only. `"false"` turns it off everywhere. Production is off unless it is set to `"true"`.
- **Preview:** `https://prohor-main-git-prohor-bluetooth-mdomors-projects.vercel.app/app/jibonrekha?area=wellbeing`. Sign-in there depends on the Supabase redirect allow-list and Vercel deployment protection, neither checked from the dev session.

## Gates before Phase 3 code

Each gate needs evidence recorded in the Phase 2 matrix: outcome categories only, with no readings, full device names or account data.

| # | Gate | Who | Status |
| --- | --- | --- | --- |
| G1 | HONOR Band 7-119 hardware run (Phase 2 "Manual hardware acceptance" steps 1–5) on Android Chrome and Windows Chrome or Edge. Record firmware, HONOR Health version, OS and browser. | Owner | Pending |
| G2 | Positive control: Pixel Watch 2 or later with Connected Fitness → Connect. Proves the live-pulse path end to end. | Owner, if a device is available | Pending |
| G3 | Haylou: exact model and its documented companion app and sharing mode. | Owner | Pending |
| G4 | History route trace for one completed walk and one night: watch → HONOR Health → Health Connect (does the Bangladesh app version offer write access?) → Google Health / Fitbit → PROHOR import. Name the first missing hop and the record origin at each hop. | Owner and dev | Pending |
| G5 | Google Health distance: a documented data type, a captured response shape (synthetic fixture, no real values), and confirmation that the current grant covers it without re-consent for other metrics. | Dev | Pending |
| G6 | Product decision: is a native Android read-only Health Connect bridge in scope? A web page cannot read the phone's health store. | Owner | Open |

## Phase 3 scope, once the gates pass

Choose only what the gates prove.

1. **Reviewed spot pulse save (if G1 or G2 shows live pulse).** Typed contract, server-side validation and auth, owner-only RLS, additive migration, idempotency key (same key and payload returns the same record; same key with a different payload is a conflict). Mother-only destination: never fetal, baby, resting-HR or provider daily fields. Review step with expiry, provenance "consumer watch, browser receipt time", and no sharing or export by default.
2. **Google Health distance (if G5).** Metres as the canonical unit, total vs walking kept separate, missing ≠ zero, stale ≠ current, per-source precedence (never sum phone and watch totals), Asia/Dhaka local days, corrected and deleted days.
3. **Automatic daily tracking.** Extend the existing scheduler (`/api/google-health/scheduler`, `sync.ts`, `sync-policy.ts`) rather than adding a new ingestion path. Allow-listed metric × source.
4. **Native bridge (only if G6 says yes).** A separate, reviewed plan, not inside the web app.

Out of scope still: proprietary watch protocols, background web Bluetooth, BP from a watch, clinical scoring, alerts, SOS and mood inference, and data flowing to other modules.

## Known issues to resolve first

- `AccountRecords.tsx` passes `google={[]}` to `SleepWeek`, so imported Google sleep is not shown in that week view. Confirm whether this is intended before extending sleep or daily data.
- `RecentMeasures.tsx`: Phase 1 noted possible same-day blood-pressure grouping collisions and a date-only timestamp in `AccountRecords.tsx`. Not yet reproduced. Add a narrow regression test before any new reader writes measurements.
- The Jibonrekha UI on this branch matches `main` (last Jibonrekha change 15 Dec). Newer Jibonrekha UI exists on unmerged branches (`feat/match-jibon-rekha-ui-to`, `feat/jibonrekha-v4-exact-prototype`). Decide the base before Phase 3 so the smartwatch card is not built twice. The card itself is self-contained (`SmartwatchCard.tsx` plus one line in `AccountRecords.tsx`).

## Where to start in code

- Connection: `src/lib/bluetooth/watch-connection.ts`, `src/lib/bluetooth/watch-decoders.ts`
- UI: `src/features/jibonrekha/SmartwatchCard.tsx`, mounted in `src/features/jibonrekha/AccountRecords.tsx`
- Google Health: `src/features/jibonrekha/google-health/{provider,metrics,sync,sync-policy,oauth,server}.ts`
- Tests: `tests/unit/jibonrekha-watch.test.mjs`, `tests/auth/watch.spec.ts` (`playwright.watch.config.ts`), plus the Google Health unit tests listed in the Phase 1 doc

## Phase 3 hand-off checklist

- [ ] G1–G6 results recorded in the Phase 2 matrix
- [ ] Base branch decision (see the known issues above)
- [ ] Owner picks which Phase 3 items to build
- [ ] Phase 3 handoff document written against this file
