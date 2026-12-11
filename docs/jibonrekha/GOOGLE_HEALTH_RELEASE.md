# Google Health + hybrid Jibonrekha: release preparation

Branch `feature/api-integrations` on `iamomor/prohor-main`. Prepared 2026-12-11. `main` was not modified.

## Merge rehearsal (2026-12-11)
| Check | Result |
|---|---|
| `git fetch origin` | `origin/main` = `b6cbe1a`, which is also the branch's merge base. Branch is 0 behind and 11 ahead (10 commits before this document) |
| Merge rehearsal in a temporary worktree (`git merge --no-ff --no-commit` onto `origin/main`) | **0 conflicts**. The merged tree hash equals the branch tree hash (`9ac56fe`), so every test result for the branch applies unchanged. The worktree was then removed; the working tree was untouched |
| Rehearsal against other active remote branches (`git merge-tree`) | `prohor-finalist-build`, `hey-prohor-voice`, `design/poth-preview-ui`: 0 conflicts, **no overlapping files** |
| `git diff --check origin/main...HEAD` | Clean |
| Tracked secrets, `.env*`, keys, build output, temp files | None. `.gitignore` also ignores `client_secret*.json` and `credentials.json` |
| Migration versions | Unique and after every existing migration (`20261211190000` … `20261212130000`) |

The branch also carries 3 earlier commits from before this integration: push notifications worker and Shusthota outdoor conditions (`d4b95f0`, `f9ec31a`, `eba335f`). They are part of any PR from this branch. Reviewers from those areas should look at them separately.

The integration itself changes files only under:
- `src/features/jibonrekha/**`;
- `src/app/api/google-health/**` and `src/app/api/jibonrekha/daily`;
- `src/app/app/jibonrekha/page.tsx`;
- `supabase/migrations/2026121*`;
- `tests/**/{jibonrekha,google-health}-*`;
- `docs/jibonrekha/**`;
- `.env.example`, `.gitignore`, `vercel.json` and `.github/workflows/google-health-sync.yml`.

No authentication, device-state, navigation or global style files changed.

## What each Vercel deployment references
Not verifiable from this machine (no linked Vercel project or CLI). Seen from outside on 2026-12-11:

| | Testing `prohor-main.vercel.app` | Production `prohor-ma.vercel.app` |
|---|---|---|
| Site up | 200 | 200 |
| `/api/google-health/*`, `/api/jibonrekha/daily` | 404, so this branch is **not deployed** | 404, **not deployed** |
| Git repository and branch | Unknown: check Vercel → Project → Settings → Git | Unknown: same |
| Supabase project | Unknown: the address is not in public code. Check the project's `NEXT_PUBLIC_SUPABASE_URL` | Unknown: same |

Environment variables and migrations do **not** transfer between Vercel projects or Supabase projects. Every step below is per deployment.

## Deployment checklist

### Before either deployment
1. **Supabase migration history (needs approval; writes to the shared history table).** The 11 migrations were applied to `prahor-mvp` with the MCP tool, which recorded them under apply-time versions (`20261211110447` … `20261211123220`) instead of the file versions (`20261211190000` … `20261212130000`). Before anyone runs `supabase db push` against `prahor-mvp`, repair the history so the CLI does not try to re-run them:
   `supabase migration repair --status reverted 20261211110447 20261211110456 20261211110553 20261211110605 20261211110645 20261211110653 20261211113247 20261211113701 20261211114822 20261211120642 20261211123220`
   `supabase migration repair --status applied 20261211190000 20261211191000 20261211192000 20261211193000 20261211194000 20261211195000 20261212090000 20261212100000 20261212110000 20261212120000 20261212130000`
2. The seven teammate migrations `20261120210000` … `20261121010000` are still unapplied on `prahor-mvp`. They are not part of this integration; their owners decide.
3. Google Cloud: the Google Health API is enabled. The OAuth client has exactly these redirect URIs (checked earlier by probing Google's authorize endpoint: registered ones were accepted, an unregistered one rejected):
   - `http://localhost:3000/api/google-health/callback`
   - `https://prohor-main.vercel.app/api/google-health/callback`
   - `https://prohor-ma.vercel.app/api/google-health/callback`
4. The OAuth consent screen is in Testing, with test users added; each tester must be listed. Scopes: `googlehealth.sleep.readonly`, `googlehealth.activity_and_fitness.readonly`, `googlehealth.health_metrics_and_measurements.readonly`.

### Testing (`prohor-main.vercel.app`)
1. Confirm in Vercel which repository, branch and Supabase project it uses. Only continue if it is `prahor-mvp` (migrations applied) or another test project where the 11 migrations have been applied with approval.
2. Set these server-only environment variables (names only; never `NEXT_PUBLIC_`):
   - `GOOGLE_HEALTH_ENABLED=true` (testing only);
   - `GOOGLE_HEALTH_CLIENT_ID`, `GOOGLE_HEALTH_CLIENT_SECRET`;
   - `GOOGLE_HEALTH_ENCRYPTION_KEY`: 32 random bytes, base64url, 43 characters. It must be the same value that encrypted existing rows, otherwise stored tokens and imports cannot be read and the mother must reconnect;
   - `GOOGLE_HEALTH_SUPABASE_SERVICE_KEY`: service role or `sb_secret_` key of the **same** Supabase project;
   - `GOOGLE_HEALTH_SCHEDULER_SECRET` (32+ characters);
   - `CRON_SECRET` (32+ characters, different from the others);
   - `NEXT_PUBLIC_SITE_URL=https://prohor-main.vercel.app`.
   - Optional: `GOOGLE_HEALTH_EXTERNAL_SCHEDULER=true` only if the GitHub caller below is set up.
3. Deploy `feature/api-integrations` as a preview, or to the testing project after review.
4. Verify:
   - `/api/google-health/connection` gives 401 when signed out.
   - Connect as a test user, approve consent, and get "connected".
   - Sync now gives "synced".
   - The daily tracker saves today and refuses a closed day.
   - Disconnect, reconnect and delete imports.
5. Cron: in Vercel → Cron Jobs, the job `/api/google-health/scheduler` appears (daily 21:00 UTC). Hobby runs it once a day within the hour. Check the function log next day for the `google-health scheduler` counts line.
6. Optional extra caller: add GitHub repository secrets `GOOGLE_HEALTH_SCHEDULER_URL` and `GOOGLE_HEALTH_SCHEDULER_SECRET`. The workflow runs only from the default branch, so it starts after merge.

### Production (`prohor-ma.vercel.app`): needs explicit authorization
Keep `GOOGLE_HEALTH_ENABLED` unset or `false` until all of the following are done:
1. Production's Supabase project is identified. If it is not `prahor-mvp`, the 11 migrations are applied there, with approval.
2. Production credentials are set (separate encryption key and secrets).
3. The callback URL `https://prohor-ma.vercel.app/api/google-health/callback` is registered.
4. `CRON_SECRET` is set and the cron run is confirmed.
5. Google OAuth app verification is complete. The `googlehealth.*` scopes are **restricted**: verification takes about 6 weeks and needs a yearly CASA security assessment and a published privacy policy. An unverified app is capped at 100 new users over the project's lifetime.

Deploying with the flag off is safe: the original Jibonrekha works and the daily tracker shows no Google controls (verified with a production build).

## Rollback
1. Fastest: set `GOOGLE_HEALTH_ENABLED=false` and redeploy.
2. Code: revert the merge commit.
3. Database: see `GOOGLE_HEALTH_ROLLBACK.md`. Every migration is additive and can be dropped in reverse order. The daily-entries table holds mothers' manual entries, so export them first if they matter.

## Environment variable names
`GOOGLE_HEALTH_ENABLED`, `GOOGLE_HEALTH_CLIENT_ID`, `GOOGLE_HEALTH_CLIENT_SECRET`, `GOOGLE_HEALTH_ENCRYPTION_KEY`, `GOOGLE_HEALTH_SUPABASE_SERVICE_KEY`, `GOOGLE_HEALTH_SCHEDULER_SECRET`, `GOOGLE_HEALTH_EXTERNAL_SCHEDULER`, `CRON_SECRET`, plus the existing `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. GitHub secrets: `GOOGLE_HEALTH_SCHEDULER_URL`, `GOOGLE_HEALTH_SCHEDULER_SECRET`.
