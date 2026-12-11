# Google Health in Jibonrekha: continuation checklist

Baseline taken 2026-12-11 on `feature/api-integrations`. The work is local and uncommitted.

## Verified locally
- [x] `tsc --noEmit` passes.
- [x] `tests/unit/jibonrekha-google-health.test.mjs` passes: 10 tests covering OAuth URL/PKCE, token exchange, encryption, identity, sleep, steps, active minutes and heart rollups.
- [x] `tests/database/google-health-import.test.mjs` passes on PGlite: all six migrations apply, stale writes are rejected after deletion or disconnect, and manual rows are preserved.
- [x] ESLint is clean on the Google Health routes, the feature folder and the Jibonrekha page.
- [x] The feature is gated. Without `GOOGLE_HEALTH_ENABLED=true` and the full configuration, the routes return 503 and the panel is not mounted.

## Not verified (prototype status)
- [ ] Live Google OAuth consent, token exchange, identity check and revocation against a real test account.
- [ ] Live data import. Request and response shapes come from the docs and were tested only with mocked fetch.
- [ ] Migrations applied to any real Supabase project. Do not apply them to production.
- [ ] Browser check of the Connected Wellbeing panel: keyboard path, 320px reflow, Bangla labels, every result state.

## Gaps and risks
1. ~~No scheduler caller.~~ Stage 1 done: `vercel.json` runs a daily Vercel Cron `GET` (authorised by `CRON_SECRET`); `POST` with the scheduler secret still works for an external caller. Each run handles up to 25 due connections within a two-minute budget. **Still to do:** set `CRON_SECRET` in Vercel and confirm a real run in the Vercel cron logs.
2. ~~The panel claims automatic sync.~~ It now says background sync is scheduled only when a caller is configured (on Vercel with `CRON_SECRET`, or `GOOGLE_HEALTH_EXTERNAL_SCHEDULER=true`), and otherwise says records update only through Sync now. Optional later: record scheduler runs so the UI can show the last run, not just configuration.
3. **30-day history is sparse at first.** Each sync imports only the last 7 days, so the 30-day view fills in over time. Either backfill on connect (with paging limits) or label it in the UI.
4. **Fixed timezone.** Day boundaries use a fixed UTC+6 (Bangladesh) offset. Document this or make it configurable.
5. **Scheduler query.** It chains two `.or()` filters. Check that PostgREST ANDs them as intended.
6. ~~Doc ordering.~~ Fixed: the setup doc now says to apply migrations in filename order.
7. **Function name.** `syncGoogleHealthSleep` now syncs sleep, steps and heart rate. Renaming it is optional.

## Environment variable names (values never printed)
`GOOGLE_HEALTH_ENABLED`, `GOOGLE_HEALTH_CLIENT_ID`, `GOOGLE_HEALTH_CLIENT_SECRET`, `GOOGLE_HEALTH_ENCRYPTION_KEY` (43-character base64url, 32 bytes), `GOOGLE_HEALTH_SUPABASE_SERVICE_KEY`, `GOOGLE_HEALTH_SCHEDULER_SECRET`, `GOOGLE_HEALTH_EXTERNAL_SCHEDULER`, `CRON_SECRET` (Vercel only, not needed locally), plus the existing `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_SUPABASE_URL`. All except the two new scheduler variables are present in `.env.local`. The enabled flag is currently off.

## Suggested next stages
1. ~~Scheduler caller and honest "automatic" label.~~ Done locally; deploy check pending.
2. Apply migrations to a dev Supabase project and run a live OAuth round trip with a test account on localhost.
3. Browser QA of the panel (keyboard, reflow, every state).
4. Optional 30-day backfill.
5. Commit to `feature/api-integrations` and open a PR into `develop`.

## Database target (checked 2026-12-11)
- `.env.local` points at Supabase project `prahor-mvp` (`xwpd…`). It is the only project on the account and has no branches. It holds 17 existing user profiles and no Google Health tables.
- Nothing shows a separate test database. Treat this project as shared with production until someone confirms otherwise.
- The Google Health migrations have **not** been applied there. Seven earlier local migrations (`20261120210000` to `20261121010000`) are also missing from that project.
- The privileged key is a legacy `service_role` JWT for the same project. A `sb_secret_` key also works: the client is created server-side only and the key format is not checked. No code change is needed.
