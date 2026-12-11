# Google Health capability and integration review

The Google Health API documents REST v4 at `health.googleapis.com`. PROHOR includes feature-gated sleep, sleep-stage and reconciled daily movement imports covering steps and active minutes. Connected Wellbeing appears in the maternal measurements view under **History** in the signed-in `/app/jibonrekha` page. Live Google authorization and data retrieval have not been verified. Other measurements in the capability table remain candidates.

## Connection configuration for development

### Google Cloud setup

1. Select a Google Cloud development project and enable **Google Health API**. Use a separate project or OAuth client for production.
2. In **Google Auth Platform**, configure **Branding** and **Audience**. For external testing, add the authorized Google account under **Test users**. Use an account that already has a Google Health profile, or sign into the Google Health mobile app with that account and complete profile setup before connecting.
3. In **Data Access**, declare the read-only sleep, activity and measurements scopes listed in the capability table. The app requests only the categories the user selects. The identity endpoint accepts those scopes, so a separate profile scope is unnecessary. Complete any Google verification required before production access.
4. In **Clients**, use a **Web application** OAuth client. Register these exact callback URIs: local `http://localhost:3000/api/google-health/callback`, hosted testing `https://prohor-main.vercel.app/api/google-health/callback`, and production `https://prohor-ma.vercel.app/api/google-health/callback`. Set `NEXT_PUBLIC_SITE_URL` to the matching origin without the callback path. Use that same origin throughout the flow to preserve the PROHOR session cookie.
5. Set the variables below in the target server environment. Apply the migrations only to the authorized environment. Add `20261211195000_jibonrekha_google_health_verify_identity.sql` after the heart-rate migration. Existing connections without an identity verification timestamp require reconnection.
6. Sign in to PROHOR as the test mother. Open **Jibonrekha → History → Measurements → Connected Wellbeing**, select measurement categories and consent. Continue in the system browser. Google returns through `/api/google-health/callback`. PROHOR verifies the Health identity before persisting the connection, then reports the initial sync outcome in Connected Wellbeing.

[Google Cloud OAuth setup](https://developers.google.com/health/setup) · [Google Health identity endpoint](https://developers.google.com/health/reference/rest/v4/users/getIdentity) · [Profile linking and troubleshooting](https://developers.google.com/health/troubleshooting)

The connection handlers are off unless `GOOGLE_HEALTH_ENABLED=true` and the configuration below is present. Keep them disabled in production until the end-to-end consent, storage, synchronization and deletion flow is verified and required Google approvals are in place.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical PROHOR origin used to derive the exact `/api/google-health/callback` Google redirect URI. |
| `NEXT_PUBLIC_SUPABASE_URL` | Existing PROHOR Supabase project URL. |
| `GOOGLE_HEALTH_CLIENT_ID`, `GOOGLE_HEALTH_CLIENT_SECRET` | Google Cloud web OAuth credentials for the environment. Keep the secret server-side. |
| `GOOGLE_HEALTH_ENCRYPTION_KEY` | Server-only 32-byte key encoded as unpadded base64url. Use a managed secret and preserve the key while existing ciphertext needs decryption. |
| `GOOGLE_HEALTH_SUPABASE_SERVICE_KEY` | Server-only key for access to the private connection and transaction tables. |

Apply migrations `20261211190000_jibonrekha_google_health_private.sql` and `20261211191000_jibonrekha_google_health_oauth_claim.sql` in order to an authorized development database. The callback claims a matching, unexpired transaction once, then finalizes the connection through a database function that requires the claimed transaction to still exist.

Apply the sleep storage migration and then `20261211193000_jibonrekha_google_health_step_rollups.sql` before enabling the integration. The step migration stores the scopes explicitly selected in each consent transaction and adds encrypted daily step totals alongside encrypted sleep. Google reconciles steps across sources in its daily rollup. Missing days are omitted and a provider-reported zero is retained. If either provider call fails, a successful category can still replace its previous values while the failed category retains its stored values. Sleep-stage durations appear only where the provider supplies valid nonoverlapping intervals.

Apply the migrations in filename order. The callback attempts the initial import before returning. Sync Now uses the same bounded seven-calendar-day rolling refresh. Recorded sleep is assigned to the provider's local wake date. History range selection uses Bangladesh time, and the list provides timestamps in Bangladesh time. Daily aggregates are AES-GCM encrypted with owner- and date-specific associated data. The commit function checks the current job identifier under a database row lock before replacing imported days. Disconnect cancels jobs attached to the connection. Deleting imported sleep cancels the active write and deletes only imported rows. While connected, a later sync can import them again.

For scheduled sync there are two callers. Both call the same endpoint and the same sync pipeline.

- **Vercel Cron (default):**
  - `vercel.json` calls `GET /api/google-health/scheduler` once a day at 21:00 UTC (03:00 Bangladesh time).
  - Vercel Hobby allows only daily jobs and may run them at any point in that hour (±59 min).
  - The hosting plan could not be checked from this repository (it has no linked Vercel project), so nothing more frequent is configured in `vercel.json`.
  - Set `CRON_SECRET` (32+ random characters) in the Vercel project.
- **External caller (optional):**
  - `.github/workflows/google-health-sync.yml` calls `POST` every 3 hours with `Authorization: Bearer <GOOGLE_HEALTH_SCHEDULER_SECRET>`.
  - It needs the repository secrets `GOOGLE_HEALTH_SCHEDULER_URL` and `GOOGLE_HEALTH_SCHEDULER_SECRET`, and `GOOGLE_HEALTH_EXTERNAL_SCHEDULER=true` on the deployment.
  - It skips itself when the secrets are missing, and GitHub runs it only from the default branch.

### How a scheduler run works
- **Time limits:** `maxDuration` is 300 s, the documented maximum on every plan with fluid compute. A run stops starting new syncs after 240 s.
- **Batches:** connections are picked in batches of 25, never-synced and oldest-synced first, so a run cut short continues next time. There is a ceiling of 1,000 per run.
- **Which connections are picked:** only verified connections not synced for 6 hours, not attempted in 30 minutes and not in backoff.
- **Overlapping or repeated runs:** each connection has its own lease, and commits are checked against it. Overlapping, repeated or replayed calls are therefore harmless and create no duplicate days.
- **Logs and responses:** counts only.

### Rate limits and failures
- A failure sets `retry_not_before` with exponential backoff and jitter: 15 min doubling to a 24 h cap.
- 429, 503 and 504 are recorded as `rate_limited`, and a mother's own "Sync now" also waits for those. Google documents no `Retry-After` header.
- `invalid_grant` clears `identity_verified_at`, so the connection shows "reconnect required" and is no longer scheduled.
- A failed metric keeps its earlier stored days.
- Disconnecting deletes the connection, so later commits from an in-flight sync are refused.

### Late data
Each sync re-reads the last 7 local days and replaces them by observation date, so late or corrected Google data lands on its real date.

Connected Wellbeing says background sync is scheduled only when one of these callers is configured. It always shows the last successful sync time, because configuration alone does not prove a run happened.

### Webhooks: not implemented
Google documents them: auto-subscribing HTTPS webhooks with a shared-secret `Authorization` header plus an ECDSA P-256 `GOOGLE-HEALTH-API-SIGNATURE`, and `UPSERT`/`DELETE` events for listed data types. Delivery is best-effort, so scheduled reconciliation stays necessary. They would be an optional addition only after deployed scheduled sync is confirmed working.

### Day boundary and archival
See `src/features/jibonrekha/day-status.ts`.
- A day closes at local midnight in Asia/Dhaka. No per-mother timezone setting exists yet; the code takes an IANA zone so one can be passed in later.
- Closing is derived from the date, so late, missed or repeated runs cannot double-close or skip a day, and no empty record is ever written.
- Statuses are:
  - In progress (today);
  - Saved · closed for the day;
  - Partial · closed for the day;
  - No measurements recorded.
- A closed day refuses ordinary saves on the server (409 `day-closed`). It accepts them only as an explicit correction, up to 30 days back.
- A clinical check-up is never marked complete by any of this.

Disable new connection and sync traffic by clearing `GOOGLE_HEALTH_ENABLED` and stopping the scheduled caller. Before disabling a configured deployment permanently, provide a path for owners to disconnect and request deletion. Restrict Google Cloud callback URLs to the exact deployed origin. Launch requires confirmation of required Google approval, an authorized account, a deployment key-management and retention policy, and actual verification of OAuth, imports and revocation.

| Measurement | Google data type | Documented read operations | Read-only scope suffix | Display and implementation boundary |
| --- | --- | --- | --- | --- |
| Recorded sleep | `sleep` | List, get, reconcile | `sleep.readonly` | Session start and end, recorded duration, and stage intervals when supplied. Group overnight sessions by their local end date and count recorded nights in averages. |
| Steps | `steps` | List, reconcile, rollup, daily rollup | `activity_and_fitness.readonly` | Count steps using reconciled daily values. Preserve provider-reported zero and distinguish an absent day. |
| Active minutes | `active-minutes` | List, reconcile, rollup, daily rollup | `activity_and_fitness.readonly` | Minutes. Keep separate from active zone minutes and elapsed workout duration. |
| Recorded workouts | `exercise` | List | `activity_and_fitness.readonly` | Session duration and timestamps where the provider supplies a record. |
| Heart rate | `heart-rate` | List, reconcile, rollup, daily rollup | `health_metrics_and_measurements.readonly` | BPM. Keep sample values and aggregates distinct. Ask for this scope separately from sleep and activity. |
| Resting heart rate | `daily-resting-heart-rate` | List, reconcile | `health_metrics_and_measurements.readonly` | Provider-reported BPM. Keep separate from the latest sample and daily average. |
| Blood pressure | No production Google Health v4 data type identified in the current catalog or REST data-point schema | — | — | Preserve manual entry. The separately documented Google Fit data type does not establish Google Health v4 support. |
| Direct stress or recovery score | No direct score identified in the published data type catalog | — | — | Keep the existing mood check-in and journal. |
| Active and total energy | `active-energy-burned`, `total-calories` | List, reconcile, rollup, daily rollup | `activity_and_fitness.readonly` | Keep the two kcal totals distinct. Include only after separate opt-in. |

Prefix scope suffixes with `https://www.googleapis.com/auth/googlehealth.`. Compatible sources vary by data type. Device synchronization and provider processing determine freshness. Google's webhook list includes sleep, steps, active minutes, heart rate and resting heart rate. Check the current subscription list for each additional type before selecting webhook delivery. Google publishes one production API rather than a separate sandbox. Use a separate Google Cloud development project and a consented test account for authorized verification.

[REST v4 list endpoint](https://developers.google.com/health/reference/rest/v4/users.dataTypes.dataPoints/list) · [Data types and compatible devices](https://developers.google.com/health/data-types) · [Scopes](https://developers.google.com/health/scopes) · [Webhooks](https://developers.google.com/health/webhooks) · [Sleep](https://developers.google.com/health/data-types/sleep) · [Energy](https://developers.google.com/health/data-types/calories) · [Project setup](https://developers.google.com/health/setup)

## Repository boundaries

- `src/app/app/jibonrekha/page.tsx` mounts the signed-in `AccountRecords` component. Keep the connection and read-only wellbeing view feature-local, with a small mounting change there.
- Add provider-specific OAuth, token storage, and sync code under a dedicated server-side boundary. Reuse Supabase session checks and use separate owner-scoped imported records. Keep pregnancy and manual record writes independent.
- Keep imported measurements out of shared device state, AI retrieval, clinical rules, provider sharing, push notifications, and service-worker caches.
- Publish no connection control until OAuth, disconnect, deletion, and permission handling work together. Google requires in-context affirmative consent, clear data use disclosures, and separate written approval for HIPAA-defined PHI use. Eligibility for an intended rollout requires review of the actual use and deployment context.

[Google Health Developer and User Data Policy](https://developers.google.com/health/policies/health-api-developer-user-data-policy)

## Implementation status (normalization v1, 2026-12-12)

Checked against the Google Health v4 REST/RPC reference and the filters page. All imports are read-only, encrypted per owner and day, written only under the sync lease, and kept separate from manual Jibonrekha records. Each metric fails on its own: a failed metric keeps its stored history and the sync reports `partial`. A missing value is never stored as zero.

| Measurement | Data type · read method | Scope | Stored per day | Notes |
| --- | --- | --- | --- | --- |
| Sleep duration | `sleep` · list, `sleep.interval.civil_end_time` | sleep | minutes asleep, start, end | Assigned to the local wake date. Overlapping sessions: longest wins. |
| Sleep stages | from `sleep.stages[]` | sleep | minutes per stage | Shown only when every stage interval is valid and non-overlapping. |
| Steps | `steps` · dailyRollUp `countSum` | activity | count | A recorded zero is kept; an absent day is omitted. |
| Active minutes | `active-minutes` · dailyRollUp `activeMinutesRollupByActivityLevel` | activity | minutes | Sum of LIGHT/MODERATE/VIGOROUS. `ACTIVITY_LEVEL_UNSPECIFIED` is now tolerated (it previously failed the day). |
| Daily heart rate | `heart-rate` · dailyRollUp avg/min/max | measurements | average and range | Inner field names come from the RPC reference summary. |
| Latest heart rate | `heart-rate` · list samples, 1 h → 6 h → 24 h window | measurements | bpm and measurement time | None within 24 h is shown as missing. Older values are kept with their timestamps. |
| Resting heart rate | `daily-resting-heart-rate` · list, `.date` filter | measurements | bpm | A provider correction for a day replaces the stored value. |
| HRV | `daily-heart-rate-variability` · list, `.date` filter | measurements | average ms, deep-sleep RMSSD ms | Device reading only. No stress score or clinical interpretation. |
| Recorded exercise | `exercise` · list, `exercise.interval.civil_start_time` | activity | sessions (type, active minutes) | Dedup by provider `name`, then by type and interval. Overlapping sessions from two devices counted once. Assigned to the local start date. |
| Active energy | `active-energy-burned` · dailyRollUp `kcalSum` | activity | kcal | Shown as information only. No targets, weight-loss advice or activity pressure. |
| Weight | `weight` · list samples | measurements | latest kg of the day | |

**Not implemented**
- **Total calories** (`total-calories`): the inner field of its rollup value is documented only in summary text, which was not verified verbatim.
- **Blood pressure:** no Google Health v4 data type exists. Manual entry stays the only source.
- **Stress score:** no documented type. Nothing is derived from HRV.
- **Fetal heart rate:** never estimated from maternal wearables.

**Rate limits:** a 429 or 5xx response fails that metric only; the next scheduled or manual sync retries it. Lists that do not finish within the page bound also fail the metric rather than storing a partial result.
