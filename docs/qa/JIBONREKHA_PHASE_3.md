# Jibonrekha: Phase 3 daily records

Phase 3 makes the existing daily maternal record dependable rather than adding a new ingestion system. It builds on [Phase 3 readiness](JIBONREKHA_WATCH_PHASE_3_READINESS.md) and the [Phase 2 capability matrix](JIBONREKHA_WATCH_PHASE_2.md#capability-matrix).

Status: **implemented and tested locally with synthetic data. No physical watch and no live Google Health account were used.** Hardware gates G1–G4 and G6 are still open; G5 (distance) is blocked on missing documentation, see below.

## Integration

- `origin/main` (`ac1a2cc`) merged into `prohor-bluetooth` (`726e210`) with `--no-ff --no-commit`. Main had 13 Barta-only commits; the feature branch had nothing main lacked. No conflicts (37 files). Resolved merge tree: `eda5e7f`.

## What already existed (verified, not rebuilt)

- **Automatic daily sync.** Vercel cron `0 21 * * *` (03:00 Asia/Dhaka) calls `/api/google-health/scheduler`. Per-connection lease (no overlap), 6 h minimum interval, exponential backoff with jitter on 429/503/504, 240 s budget, oldest-first so an interrupted run resumes. "Sync now" stays available (manual runs wait only for a provider rate limit).
- **Window and late changes.** Each run re-reads the last 7 Dhaka days. The commit RPC clears and rewrites only the metrics that succeeded inside that window, so late edits and provider deletions within a week are picked up and a failed metric keeps its stored history (partial-failure isolation). Revoked access (`invalid_grant`) marks the connection for reconnect and stops imports.
- **Duplicates.** Steps, active minutes, heart rate and energy use Google's documented `dailyRollUp`, which reconciles overlapping devices and excludes off-wrist periods. PROHOR never adds phone and watch totals. Manual and Google values are shown side by side with their source, never summed. Overlapping workouts keep the longest session.
- **Missing vs zero.** A day with no provider value is left out; a reported 0 stays 0. The UI shows "Not recorded / লেখা নেই" for gaps.
- **Source and freshness.** Each daily value says "You entered" or "From Google Health"; Google values older than 36 h say "May be out of date". The Google card shows the last successful sync time. Today's open day shows "In progress / চলছে".

## Fixed in Phase 3

| Issue | Effect | Fix | Test |
| --- | --- | --- | --- |
| Today rail compared `observed_at.slice(0, 10)` with the Dhaka date | A reading entered "today" (stored as `…T00:00+06:00`, returned in UTC as the previous day) or any reading before 06:00 Dhaka did not count as today | Compare `localDateIn(...)` (Asia/Dhaka) for blood pressure and symptom notes | `tests/unit/jibonrekha-daily-records.test.mjs` |
| `TodayCare` letters used the UTC date | Wrong day between 00:00 and 06:00 Dhaka | `localDateIn(now)` | same |
| `SleepWeek` received `google={[]}` | Imported Google sleep never appeared in the unified 7-day sleep view | `DailyTracker` passes the sleep days it already loads to `SleepWeek` when Google grants sleep access. The mother's entry wins on the same date, gaps stay empty, and each value shows its source. | `scripts/test-jibonrekha-tracker-ui.mjs` |
| Blood-pressure pairing keyed only on time + provenance, and every manual entry was saved at `date T00:00+06:00` | Two readings on one day were cross-paired (every systolic took the last diastolic) | New entries for today keep their real entry time; older dates stay date-only. Pairing now accepts only one systolic + one diastolic per key; ambiguous legacy pairs are not shown as a pair (each value is still listed in History). No migration, no data rewritten | `tests/unit/jibonrekha-daily-records.test.mjs` |

Code: `src/features/jibonrekha/{AccountRecords.tsx,DailyTracker.tsx,TodayCare.tsx,RecentMeasures.tsx,measure-series.ts}`.

## Home glimpse

The Jibonrekha side rail now has one compact **Smartwatch / স্মার্টওয়াচ** row under the Google Health block (same row style as "Connected in PROHOR"). It opens Health and scrolls to the Connect smartwatch card. It never shows a connection state, because a watch link exists only while the Health page is open; its hint says "Live pulse while open · nothing saved". It is hidden on Health (the card is already there) and absent when `NEXT_PUBLIC_JIBONREKHA_WATCH_TEST` turns the card off. Browser test: "the side rail shows a smartwatch entry only with the flag…" in `tests/auth/watch.spec.ts`.

## Not done, and why

- **Distance (G5).** Google documents a `distance` data type under the same `activity_and_fitness.readonly` scope with `dailyRollUp` support, but the `DistanceRollupValue` field names are not published in the reference pages read on 2026-12-18. Summing raw `distance` points would double count phone and watch, and there is no walking-only distance type. Distance stays unavailable rather than guessed. Next step: capture one real rollup response shape (synthetic account), then add a reader like `dailyRollup("steps")` with metres as the canonical unit.
- **Catch-up beyond 7 days.** A connection that fails for more than a week loses the older days. Rollup readers are limited to 7-day spans; a chunked catch-up is a Phase 4 item.
- **Watch pulse save, background BLE, HONOR history.** Still gated on G1–G4/G6. The smartwatch card stays a foreground, user-started session; nothing from it is saved.
- **Timezone setting.** Asia/Dhaka is fixed (`DEFAULT_TIME_ZONE`).

## Verification (Windows 11, local, 2026-12-18)

| Check | Result |
| --- | --- |
| `tsc --noEmit` | Passed |
| `eslint` (Jibonrekha, Bluetooth, changed tests) | Passed |
| `npm run test:unit` | 659 passed, 6 failed: the MCP server tests time out at 15 s on this machine. They fail the same way on an unmodified `main` checkout; the server answers `initialize` when run directly. Not caused by this change. |
| Jibonrekha unit tests (`tests/unit/jibonrekha-*.test.mjs`) | 119 passed |
| `npm run build` (webpack) | Passed |
| Watch browser suite, flag on, Google Health configured | 12 passed (after the fix below; includes the home glimpse test) |
| Watch browser suite, flag off | 3 passed, 9 flag-only skipped |
| Today / Health / History in the running app with synthetic fixture data | Dates, Google sleep week (gap and source per day), blood-pressure pairs and History dates correct; no overflow at 320 px |

Test fix: `tests/auth/watch.spec.ts` "unsupported browser" assumed the browser has no Web Bluetooth. Chromium on Windows and macOS has it, so the test now removes `navigator.bluetooth` explicitly. The app code is unchanged.

Not tested: a physical HONOR Band 7-119, Pixel Watch or Haylou; a live Google Health account; Android Chrome.

## Flags and rollback

No new flag. `NEXT_PUBLIC_JIBONREKHA_WATCH_TEST` still controls the smartwatch card; Google Health stays behind `GOOGLE_HEALTH_ENABLED`. The Phase 3 changes are display and entry-time fixes with no schema change, so rollback is reverting the Phase 3 commit on `prohor-bluetooth`.
