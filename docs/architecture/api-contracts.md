# PROHOR — Canonical API contracts (Day 2, Step 14)

Updated 19 November 2026. This is the single integration reference. It distinguishes
actual wire behavior from domain proposals. **Implemented means route/code exists,
not deployed or verified against live Supabase.** Domain-owner sign-offs below are
pending; this document does not invent approvals, clinical validation or delivery.

Read with [data model](data-model.md), [security](security.md), [team review](team-contracts.md),
[Auth](../AUTHENTICATION.md), [current profile](../API_ME.md), and [preferences](../API_PREFERENCES.md).

## Status and ownership

- **Implemented:** real route and behavior in the current tree; infrastructure may still be required.
- **Limited:** working educational prototype or optional service; not clinical validation. Deployment status needs separate evidence for each backend.
- **Mock:** route exists but is an honest unavailable/501 stub. It does not invent success, records or AI answers.
- **Planned:** no route handler; the existing shared domain schemas are an implementation proposal.
- **Needs Review:** a naming, payload, security or cross-team adoption decision is unresolved. Do not build callers assuming approval.

Final task-confirmed owners (historical AGENTS assignments are not rewritten):

| Developer | Responsibility |
| --- | --- |
| Omor | Shared platform, Auth, database/RLS, API coordination, consent and care-request backend |
| Apurbo | Functional regression, synthetic fixtures, documentation and integration support (starter V3) |
| Iftee | Adapt and all accessibility; shared Barta/AI/audio/extraction interface work (starter V3) |
| Ifty | Jibonrekha maternal/baby records and Bujhi review interface |
| Samin | Wellness, directory, Shonket/Bondhon interfaces and provider workflow UI |

## Contract code and import rules

The established schema home is `src/lib/contracts/`. It already centralizes strict
Zod validators; a second `src/lib/validators/` tree would create competing sources
and is deliberately not added. Domain files are preserved.

- `current-api.ts`: the actual /api method/path pairs, source files, owners,
  status, authentication level, current request validators and status-specific response schemas.
- `transport.ts`: runtime v1 envelope/page validators and proposed path/pagination helpers.
- `api.ts`: `CurrentApiOperations` takes precedence over overlapping future proposals.
  `ApiRequest`/`ApiResponse` remain compatibility aliases; types for an absent method
  still do **not** establish route availability.
- Prefer `CurrentApiRequest<K>` / `CurrentApiResponse<K>` for existing callers.
  Use `ProposedApiRequest<K>` / `ProposedApiResponse<K>` only for owner-reviewed future work.
- `health`, `barta`, `bujhi`, `wellness`, `poth`, `shonket`, `bondhon`, `platform`,
  `adapt`, `common` retain the domain schemas. No server client or secret is imported.

```ts
import { starterBartaRequestSchema, type CurrentApiRequest,
  type ProposedApiRequest } from '@/lib/contracts';
const current: CurrentApiRequest<'POST /api/ai/chat'> = { question: 'Synthetic test question' };
starterBartaRequestSchema.parse(current);
// A future language/retention request is a different proposal, not accepted today:
type FutureBarta = ProposedApiRequest<'POST /api/ai/chat'>;
```

## Current canonical /api routes — source verified

`U` below means Auth `getUser()` verified, confirmed non-anonymous identity and own
profile. `P` additionally requires the trusted DB provider role. No client role or
user UUID is authorization. **Headers, query rules and failure variants are part
of the contract, not merely the body type.**

| Method/path | Status; purpose; owner | Input and authorization | Actual response/status | DB ownership and dependencies |
| --- | --- | --- | --- | --- |
| `GET /api/me` | Implemented; current profile; Omor + Apurbo | U; no body; target-user/role query parameters ignored | 200 v1 `data:{id,displayName,role}`; 401, own-profile 404, unexpected/config/database 500 via v1 error | Own `profiles.user_id=Auth.id`; Auth, provisioning, RLS; no GET initialization |
| `GET /api/preferences` | Implemented; load settings; Omor + Apurbo | U; no body; target-user queries ignored | 200 complete ten-field Adapt v2 `data`, plus `schemaVersion:2,updatedAt,requestId,contractVersion`; missing row -> defaults and null timestamp; 401/403/500 | Own `access_preferences`; Auth/profile, Adapt schema and RLS |
| `PATCH /api/preferences` | Implemented; partial save; Omor + Apurbo | U; exact configured Origin; JSON <=8 KiB; nonempty strict partial `patchAccessPreferencesSchema`; optional `If-Match` from latest GET | 200 complete persisted settings, same envelope and ETag; 400/401/403/409/500 | Own row only; invoker RPC creates missing own row, locks and merges; monotonic version; unspecified values preserved |
| `GET /api/auth/me` | Implemented; Step 11 compatibility; Omor + Apurbo | U; no target-user input | 200 `{profile:{user_id,display_name,role}}`; 401 `{code:'session-required'}`; 503 `{code:'unavailable'}` | Same Auth/profile lookup; preserve existing callers; use `/api/me` for new integrations |
| `GET /api/auth/provider` | Implemented; role gate, not a patient queue; Omor + Samin | P; no target-user input | 200 own legacy profile; 401/403/503 bare-code errors (`session-required/access-denied/unavailable`) | Own profile only; no consent/assignment implementation and no patient records returned |
| `GET /api/barta/history` | Limited; saved Barta turns; Iftee + Omor | U; no body | 200 `{userId,turns,limit:100}` in oldest-first order within the newest 100; 401/503 `{code}` | Owner-scoped `barta_history` read; does not return another account's turns. |
| `DELETE /api/barta/history` | Limited; delete one saved Barta conversation; Iftee + Omor | U; `{conversationId}` (uuid; JSON body and/or `?conversationId=`, must agree) | 200 `{deleted:true,conversationId,count}` (idempotent, count 0 when already gone); 400 `invalid-conversation`; 401 `session-required`; 403 `request-rejected`; 503 `history-delete-not-available` until migration 20261225010000 is applied, else `history-unavailable` | Owner-scoped delete (`user_id` filter + `own_barta_history_delete` RLS policy); never deletes another account's conversation. |
| `GET /api/module-drafts` | Limited; account module preparation; Omor | U; no body | 200 `{userId,drafts:[{module,payload,updated_at}]}`; 401/503 `{code}` | Owner-scoped drafts for Barta, Poth, Shonket and Bujhi. |
| `PUT /api/module-drafts` | Limited; save one account module draft; Omor | U; same-origin JSON <=64 KiB; strict `moduleDraftSchema`; matching `X-Prohor-Account` header | 200 `{saved:true}`; 400/401/403/409/503 `{code}` | Owner-scoped upsert; legacy Poth saves preserve stored checklist values. |
| `GET /api/membership` | Limited; demo membership state; Omor | U; `?audience=mother\|doctor` | 200 `{membership:{planId,entitlement,status,demo,startsAt,expiresAt,expiresInMs,demoHours,canActivate,canDowngrade},account}`; 400/401/403/409/503 `{code}` | Own account only; server resolves the effective demo plan from the role-checked record, browser time cannot grant access. No real payment. |
| `POST /api/membership` | Limited; demo membership activate/downgrade; Omor | U; same-origin JSON <=512 B; strict `{action:"activate",audience,planId,confirmed:true}` or `{action:"downgrade",audience}`; matching `X-Prohor-Account` header | 200 same membership summary as GET; 400/401/403/409/429/503 `{code}` | Own account only; plan audience must match; per-user write rate limit. Demo activation only, no real payment or entitlement purchase. |
| `POST /api/demo/seed` | Limited; explicit synthetic showcase preparation; Omor | U; same-origin POST with explicit `{confirm:true}` after the client's confirmation dialog; server UUID allowlist `PROHOR_DEMO_ACCOUNT_IDS` | 200 `{saved:true,role}`; 400 `{code:"confirmation-required"}` when confirm is missing/not true (nothing seeded); 401/403/409/503 `{code}` | Adds missing own module drafts and preferences. An allowlisted mother also creates message-only sample requests for configured simulated providers; no real-user automatic seed. |
| `GET /api/health` | Mock; unavailable record persistence; Ifty + Omor | Only Auth `getUser()` is currently checked; no filters consumed | 401/503 `{message}`; valid session -> 501 `{message}`; **no 200 record list** | No record query/write; backend, subject filters, mother/owner authorization and migrations pending |
| `GET /api/version` | Implemented; deployment identity probe; Omor | Public; no body, no auth, no query consumed | 200 `{service:"prohor",commit,branch,environment,deploymentUrl}`; `commit` is the full `VERCEL_GIT_COMMIT_SHA` or `"unknown"` off Vercel, `environment` is `production`/`preview`/`development`/`local`/`unknown`, `deploymentUrl` may be `null`; `Cache-Control: no-store` | No DB, no secrets, no user data; exists so the deployed commit can be compared with GitHub `main` (see `docs/DEPLOYMENT_ROLLBACK_RUNBOOK.md`) |
| `GET /api/jibonrekha` | Limited; synthetic account records; Ifty + Omor | Confirmed mother; no body | 200 `{pregnancies,babies,observations,conditions,symptomNotes,visits,corrections}`; 401/403/503 `{message}` | Owner-scoped RLS reads from existing private-record tables and additive Jibonrekha history tables; maximum 50 pregnancies and 100 of each other record type |
| `POST /api/jibonrekha` | Limited; synthetic account saves; Ifty + Omor | Confirmed mother; same-origin JSON <=8 KiB; strict `type` and record body for pregnancy, baby, supported observation, self-noted condition, symptom note, self-recorded visit, or observation correction; UUID `Idempotency-Key` required | 201 `{saved:true,id}` only after atomic RPC commit; 400/401/403/409/503 `{message}` | `jr_save` owns the write transaction, retry key, source and owner checks. Corrections append a new self-reported row and retain the original. Requires `20261119020000_jibonrekha_account_history.sql`; no offline queue. |
| `GET /api/wellness` | Limited; optional synthetic check-in history; Samin + Omor | Approved mother membership (any active workspace role); `?offset=` pages of 100 | 200 `{entries:[{id,occurred_at,created_at,mood,energy,activity_note,rest_note}]}`; maximum 100 newest first; 400/401/403/503 `{message}` | Owner-scoped read; clients page with `?offset=` until a short page. Live migration/RLS verification is recorded in `docs/qa/SHUSTHOTA_BACKEND_VERIFICATION.md`; browser-session HTTP testing remains pending. |
| `POST /api/wellness` | Limited; optional synthetic check-in; Samin + Omor | Approved mother membership; same-origin JSON; camelCase `createWellnessEntryRequestSchema` body; optional UUID `Idempotency-Key` header; `restNote` stored exactly as written; date not future and at most 2 years old | 201 `{saved:true,id}`; 400/401/403/409 (retry-key conflict)/429 (per-user 30/min, Bangla message + `Retry-After`)/503 `{message}` | Server validates and inserts only supported fields. Database enforces synthetic-only data; entries are append-only. |
| `DELETE /api/wellness` | Limited; clear today's check-in answers; Samin + Omor | Confirmed mother; exact same-origin request; no body | 200 `{deleted:true,count}`; 401/403/409/503 `{message}` | Deletes only the signed-in mother's own check-ins from today (Asia/Dhaka). A check-in under an active share returns 409 until sharing is stopped; nothing is deleted on error. |
| `GET /api/diary` | Limited; synthetic owner-only diary history; Samin + Omor | Approved mother membership; `?limit=` 1–100 (default 100) and `?offset=` paging | 200 `{entries:[{id,text,privacy:"owner_only",occurred_at,created_at}],total}`; `total` is the exact count of all her pages; maximum 100 newest first; 400/401/403/503 `{message}` | Owner-scoped read. Diary is absent from Barta and provider projections. |
| `POST /api/diary` | Limited; synthetic owner-only diary entry; Samin + Omor | Approved mother membership; same-origin JSON; camelCase `{text,occurredAt}` stored exactly as written; optional UUID `Idempotency-Key` header; date not future and at most 2 years old | 201 `{saved:true,id}`; 400/401/403/409 (retry-key conflict)/429 (per-user 20/min, Bangla message + `Retry-After`)/503 `{message}` | Diary text is accepted only by this route. Database enforces synthetic-only data; entries are append-only. |
| `DELETE /api/diary` | Limited; delete one own diary page; Samin + Omor | Confirmed mother; exact same-origin request; `?id=<uuid>` query, no body | 200 `{deleted:true,id}`; 400/401/403/404/503 `{message}` | Owner-only RLS delete (`wellness_diary_entries_owner_delete`, migration `20261223200000`); another mother's id deletes nothing and returns 404. Diary stays owner-only, never shared. |
| `GET /api/hydration` | Limited; synthetic hydration history; Apurbo | Confirmed mother; `scope=today` (default) or `scope=history` | 200 `{entries:[{id,amount_ml,occurred_at,created_at}]}`; at most 100 newest; 400/401/403/503 `{message}` | Owner-only RLS; today is bounded to Asia/Dhaka day; history is capped at 100 with no pagination. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `POST /api/hydration` | Limited; synthetic hydration entry; Apurbo | Approved mother membership; same-origin JSON `{amountMl:1..5000,occurredAt,retryKey}`; date not future and at most 2 years old | 201 `{saved:true,id}`; 400/401/403/409/429 (per-user 60/min, Bangla message + `Retry-After`)/503 `{message}` | Server validation, database amount/data-mode constraints, owner-only RLS and retry-key uniqueness. No daily target or medical recommendation. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `DELETE /api/hydration` | Limited; undo one mistaken water entry; Apurbo | Confirmed mother; exact same-origin request; `?id=<uuid>` query, no body | 200 `{deleted:true,id}`; 400/401/403/404/503 `{message}` | Owner-only RLS delete (`hydration_entries_owner_delete`, migration `20261223200000`); another mother's id deletes nothing and returns 404. |
| `DELETE /api/jibonrekha` | Limited; delete one own symptom note; Ifty + Omor | Confirmed mother; exact same-origin request; JSON `{id}` | 200 `{deleted:true}`; 400/401/403/404/503 `{message}` | Owner-only RLS delete (`maternal_symptom_notes_owner_delete`, migration `20261225030000`); another mother's id deletes nothing and returns 404. |
| `DELETE /api/reports/library` | Limited; delete one own saved Bujhi measurement; Ifty + Omor | Confirmed mother; exact same-origin request; JSON `{reviewId,fieldId}` | 200 `{deleted:true}`; 400/401/403/404/503 `{message}` | Atomic owner-only RPC deletes the field decision and its linked health observation together (migration `20261225030000`); non-owner returns 404. |
| `GET /api/wellness-habits` | Limited; synthetic personal habits; Apurbo | Confirmed mother; no body | 200 `{habits:[{id,label,icon,created_at}]}`; at most 100 active habits; 401/403/503 `{message}` | Active list excludes append-only archive events through an invoker-security view; owner-only RLS. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `POST /api/wellness-habits` | Limited; synthetic personal habit; Apurbo | Approved mother membership; same-origin JSON `{label,icon,retryKey}`; at most 50 active habits | 201 `{saved:true,id}` for a new habit, or 200 `{saved:true,id,duplicate:true}` when an active habit with the same normalized label (spacing/case/Bangla-English pair) already exists; 400/401/403/409 (retry conflict or 50-active-habit cap, Bangla message)/429 (per-user 30/min + `Retry-After`)/503 `{message}` | User-defined label and symbol only; owner-only insert/read and synthetic-only mode. Archive is an event; no hard delete. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `GET /api/wellness-habits/:id/events` | Limited; synthetic habit activity; Apurbo | Confirmed mother; UUID habit path | 200 `{entries:[...]}`; at most 100 newest; 401/403/404/503 `{message}` | Checks owner and habit association; append-only events. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `POST /api/wellness-habits/:id/events` | Limited; synthetic habit activity; Apurbo | Approved mother membership; same-origin JSON event type `completed`, `completion_undone` with owned event ID, or `archived`; date not future and at most 2 years old; a retry key that already recorded the event returns it even after archiving | 201 `{saved:true,id}`; 400/401/403/404/409 (retry-key conflict)/429 (per-user 60/min, Bangla message + `Retry-After`)/503 `{message}` | Owner-scoped composite foreign keys, validated references and append-only behavior. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `GET /api/wellness-habit-events` | Limited; synthetic habit history; Apurbo | Confirmed mother; no query or body | 200 `{entries:[{id,habit_id,habit_label,event_type,related_event_id,occurred_at,created_at}]}`; at most 100 newest; 401/403/503 `{message}` | Owner-only bounded projection of events and their user-authored labels. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `GET /api/outdoor-conditions` | Limited; district heat and air quality; Omor | Public; `district` (one of 64 names), no other input | 200 `{district,weather,air}` (either part may be null); 400/503 `{message}` | Server calls Open-Meteo with the district centre only; 30-minute upstream cache. Free tier is non-commercial, CC BY 4.0 attribution shown. No account data is read or stored. |
| `POST /api/ai/shusthota-outdoor` | Public explanation selection; Omor + Samin | Public, same-origin; language, one to four distinct fact IDs and optional `demo: true` | 200 `selected` with reviewed template ID, `highlight` with a demo fact ID, `no_match`, `off` or `unavailable`; 400 `invalid`; 403 `forbidden`; 429 `busy` | Default off. Live explanations require published templates. In the demo, Gemini chooses a sample measurement type and the page renders its fixed definition. District and numeric conditions stay out of the model request. |
| `POST /api/ai/shusthota-education` | Public food, movement and calm topic selection; Omor + Samin | Same-origin; language, a fixed education focus and `purpose` (`finder` for the calm finder, `stage` for the food/movement stage pick) naming the one AI consent that authorises the call; `purpose` is optional only for older clients, which fall back to either consent | 200 `model` with an approved Barta topic ID, `no_match`, `off` or `unavailable`; 400 `invalid`; 403 `forbidden` (including that purpose's consent being off); 429 `busy` | Gemini gets only a focus and eligible public topic titles. The UI renders the existing source and a Barta link. |
| `GET /api/ai/shusthota-consent` | Limited; persisted Shusthota AI consent; Samin + Omor | Approved mother membership; no body | 200 `{enabled:{reflection,finder,outdoor,stage,voice},updatedAt}` (missing row reads as all off); 401/403 `{code:"forbidden"}`; 503 `{code}` | Own row only (`shusthota_ai_consent`, migration `20261224020000`); this is the store the AI routes check server-side before any Gemini call. |
| `PUT /api/ai/shusthota-consent` | Limited; persisted Shusthota AI consent; Samin + Omor | Approved mother membership; strict same-origin JSON `{enabled:{reflection,finder,outdoor,stage,voice},expectedUpdatedAt?}` | 200 `{enabled,updatedAt}`; 400 `{code:"invalid"}`; 401/403 `{code:"forbidden"}`; 409 `{code:"conflict"}` when the row moved since `expectedUpdatedAt`; 429 `{code:"busy"}` + `Retry-After`; 503 `{code}` | Own row only; turning a feature off blocks that AI route server-side even for direct requests. |
| `PATCH /api/ai/shusthota-consent` | Limited; per-feature Shusthota AI consent toggle; Samin + Omor | Approved mother membership; strict same-origin JSON `{feature,enabled,expectedUpdatedAt?}` | 200 `{enabled,updatedAt}`; 400/401/403/409/429/503 as PUT | Updates only that one consent column, so devices toggling different features cannot clobber each other; 409 means re-pull. |
| `GET /api/consents` | Limited; own active consent grants; Omor + Samin | Approved mother membership (any active workspace role); no body/query | 200 v1 envelope with an array (max 100, newest first) of the same grant DTO as `POST /api/consents`; only unrevoked grants inside their start/expiry window; 400/401/403/503 v1 errors | Owner derived from `auth.uid()` in `mvp_care_list_consents` (migration `20261224030000`, not yet applied — until then an honest 503, never a false empty list). |
| `POST /api/ai/shusthota-calm` | Limited reviewed guide selection; Samin + Omor | Public, same-origin; JSON up to 256 bytes with language, one enumerated preference and optional `demo: true` | 200 `model` with a published ID and reason code, `demo` with a synthetic ID and reason code, `no_match`, `off` or `unavailable`; 400 `invalid`; 403 `forbidden`; 429 `busy` | Default off. Gemini receives eligible IDs, category and format tags. The route rechecks published eligibility before returning a match. The demo uses separate fixed synthetic metadata. |
| `POST /api/ai/shusthota-reflection-demo` | Limited synthetic demo; Samin + Omor | Public, same-origin; only an empty JSON object up to 32 bytes | 200 `demo` with one to three distinct compatible fact/template pairs, `off`, or `unavailable`; 400 `invalid`; 403 `forbidden`; 429 `busy` | No-store. Default off. Only a fixed synthetic dataset reaches Gemini. No account lookup, private inference, model-generated prose or action selection. |
| `GET /api/wellness/activity-preferences` | Limited; synthetic self-selected preference history; Apurbo | Confirmed mother; no body | 200 `{entries:[...]}`; at most 100 newest; 401/403/503 `{message}` | Owner-only, append-only snapshots. No ability or disability inference. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `POST /api/wellness/activity-preferences` | Limited; synthetic self-selected preferences; Apurbo | Confirmed mother; same-origin JSON `{preferences,occurredAt,retryKey}` | 201 `{saved:true,id}`; 400/401/403/409/503 `{message}` | Allowlisted optional values and synthetic-only data. This is separate from `activityNote`; no exercise advice. Requires the forward Shusthota P1 migration; deployment is unverified. |
| `POST /api/ai/chat` | Limited educational prototype; Iftee + Omor | Public; strict question/language/retention/optional previousChunkId, or legacy question-only input; JSON <=8 KiB | 200 grounded/abstained/clarification/conversation; 400 invalid or saved mode; 501 unavailable; 503 dependency failure | Bundled project-reference-checked corpus; clinical review pending; no DB or transcript persistence; optional development-only Gemini passage selection |
| `POST /api/ai/barta-audio` | Limited optional speech; Iftee + Omor | Public guide request or exact text/language with signed ticket; JSON <=16,000 bytes | 200 binary WAV/MP3, represented as Uint8Array in the catalog; 400/403/429/502/503 JSON `{message}` | Optional local eSpeak or server-configured Azure; process-local throttle; no transcript persistence |
| `GET /api/ai/transcribe` | Limited; Iftee + Omor | Public; no input | 200 JSON `{whisper, via}`: whether Whisper writes her turns, and through `openai` or `openrouter` (`PROHOR_STT_PROVIDER` order, keys set), so Hey Prohor records turns and names the service in its consent | Never reveals a key |
| `POST /api/ai/transcribe` | Limited optional transcription prototype; Iftee + Omor | Public; nonempty raw audio up to 3,000,000 bytes, represented as Uint8Array in the catalog; Content-Type WAV/x-WAV/OGG/MPEG/MP3/FLAC/AAC; query `lang=en` selects English, `lang=auto` (Barta's Auto speech language) asks for Bangla, English or a mix kept in each word's own script, otherwise Bangla; WAV pieces up to 30 s | 200 JSON `{text, model}` with text up to 2,000 characters (may be empty); 400/413/415/429/502/503 JSON `{code, message}`; 429 includes `Retry-After: 60` | Whisper through OpenAI (`OPENAI_API_KEY`, `PROHOR_WHISPER_MODEL`, default `whisper-1`) and/or OpenRouter (`OPENROUTER_API_KEY`, `PROHOR_OPENROUTER_STT_MODEL`, default `openai/gpt-4o-mini-transcribe`), in the order `PROHOR_STT_PROVIDER` lists (`openai,openrouter`; unset = OpenAI only), then Gemini (`GEMINI_API_KEY`) as the last fallback; each busy or refusing service passes to the next; audio sent to the chosen service(s) after her consent, not stored by PROHOR; process-local throttle of 90 requests/minute; privacy review required before real use |
| `POST /api/ai/voice-intent` | Limited voice decision step; Iftee + Omor | Public, same-origin; JSON `{transcript}`, trimmed and cut to 300 characters; called when the on-device rules do not know the request (health questions included), never from Shusthota diary pages or with diary words | 200/400/429 JSON `{call, source, reason?}` where `call` is one validated action filled only from her own words (any failure answers `clarify`); 403 `{code:"forbidden"}` for another origin; urgent words answer `show_help` before any model call | Urgent and crisis matches never reach a model; otherwise one fixed-choice question to OpenRouter's Decisions API (`OPENROUTER_API_KEY`, `PROHOR_VOICE_MODEL`, default `google/gemini-decision-2`), asked a second time if the first fails or takes over 1.2 s, 4 s limit, kill switch `PROHOR_AI_KILL_VOICE`; the model writes no text; saving or sending still needs her spoken or pressed yes; transcript not stored or logged; privacy review required before real use |
| `POST /api/tts/cartesia` | Limited optional speech; Iftee | JSON `{text, language}` with text up to 2,500 characters and language `en` or `bn` | 200 binary WAV; 400/422/502/503 JSON `{error}` | Requires server Cartesia key and a configured Bangla voice for `bn`; no transcript persistence |
| `POST /api/care-requests` | Limited simulated care backend; Omor + care UI writer | Confirmed mother; reviewed full Bondhon DTO; exact Origin, JSON <=8 KiB, UUID Idempotency-Key | 201 v1 SupportRequest only after persisted simulated queue receipt; 400/401/403/404/409/503 v1 errors | Cookie-bound RPC; hosted migrations applied and targeted Auth/DB/API checks passed; connected UI and shared preview acceptance pending |
| `POST /api/care-requests` (Shonket workflow) | Limited synthetic support request; Samin + Omor | Confirmed Mother; strict `{message,method,concernTypes,onset}`; same-origin JSON <=8 KiB; UUID `Idempotency-Key`; no client owner/recipient | 201 Shonket request only after atomic row, assignment, queue receipt, submitted event and retry receipt commit; infrastructure uncertainty is 503 | Extends existing `support_requests`; a fictional provider is assigned server-side. Request begins `submitted`, then becomes `delivered` only on provider open. Requires `20261120100000_shonket_request_workflow.sql`; deployment not verified. |
| `GET /api/care-records` | Limited owner record picker; Omor + Samin | Confirmed mother; no body or query parameters | 200 v1 available-record array (maximum 100); 400/401/403/404/409/503 v1 errors | Cookie-bound RPC; only owner-selectable synthetic records are returned |
| `GET /api/care-requests` | Limited owner request history; Omor + Samin | Confirmed mother; `limit` 1–50 and optional opaque cursor query | 200 v1 page of owner SupportRequest records; 400/401/403/404/409/503 v1 errors | Cookie-bound RPC; owner-scoped request list with bounded pagination |
| `GET /api/care-requests?workflow=shonket` | Limited Shonket request history; Samin + Omor | Confirmed Mother; `limit` 1–50 | 200 maximum 50 owner-only requests with event-backed status history; 400/401/403/503 | Cookie-bound owner-scoped RPC; no unrelated records projected. Requires the Shonket forward migration; deployment not verified. |
| `GET /api/care-requests/:id/coordination` | Limited Bondhon coordination detail; Omor + Samin | Request participant; UUID path id; no body or query parameters | 200 v1 Bondhon detail containing request, messages, grants and audit; 400/401/403/404/409/503 v1 errors | Cookie-bound RPC; mother/provider projection is restricted by current request authorization |
| `POST /api/care-requests/:id/messages` | Limited Bondhon follow-up; Omor + Samin | Request participant; exact Origin, JSON body `message` 1–2000 plus positive `expectedRevision`, UUID `Idempotency-Key` | 200 v1 updated Bondhon detail; 400/401/403/404/409/503 v1 errors | Cookie-bound RPC; revision and retry key are verified before the follow-up is persisted |
| `POST /api/care-requests/:id/revoke` | Limited Bondhon request revocation; Omor + Samin | Confirmed mother; exact Origin, UUID path id; no body or query parameters | 200 v1 updated Bondhon detail; 400/401/403/404/409/503 v1 errors | Cookie-bound RPC; only the request owner can revoke future coordination access |
| `POST /api/care-requests/:id/shonket-revoke` | Limited Shonket consent withdrawal; Omor + Samin | Confirmed mother; exact Origin, UUID path id; no body or query parameters | 200 v1 Shonket request with `consent.revokedAt`; 400/401/403/404/503 v1 errors | Cookie-bound RPC; only the owner can revoke; provider access stops on the next call |
| `GET /api/shonket/safety-cards` | Limited Shonket supporter safety cards; Samin + Omor | Authenticated mother or supporter; no body | 200 `{cards:[...]}`; 401/403/503 `{code}` | Cookie-bound RPC returns only explicit card shares tied to active emergency-contact connections. |
| `POST /api/shonket/safety-cards` | Limited Shonket safety-card sharing/withdrawal; Samin + Omor | Authenticated mother; same-origin JSON <=4 KiB; strict `{connectionId,plan}` where plan is bounded contact/facility data or null to withdraw | 200 `{saved:true}`; 400/401/403/503 `{code}` | Cookie-bound RPC verifies accepted emergency-contact permission and stores only the user-reviewed plan. |
| `GET /api/jibonrekha/daily` | Limited; manual daily entries and optional phone imports | Confirmed mother; inclusive `from` and `to` ISO dates at most 62 days apart | 200 `{entries, phoneStatus?, phoneSteps?, phoneMetrics?}`; 400/401/403/503 `{code}` | Owner-scoped RLS |
| `PUT /api/jibonrekha/daily` | Limited; save or clear one manual field | Confirmed mother; same-origin JSON up to 512 bytes with `date`, `metric`, nullable `value` and `revision`, and optional `correction` | 200 `{entry}` (null after clearing); 409 `day-closed` or `conflict` with current entry or null; 400/401/403/503 `{code}` | Owner-scoped RPC; Asia/Dhaka day boundary and explicit corrections up to 30 days back |
| `GET /api/jibonrekha/health-history` | Limited; reconciled measurements and sessions | Confirmed mother; inclusive ISO range of 1–366 days and optional pregnancy UUID | 200 `{days, sessions, today, synthetic, unavailable}`; 400/401/403/404/503 `{code}` | Owner-scoped history and explicit source attribution |
| `POST /api/jibonrekha/bluetooth-pulse` | Limited; save a consented pulse | Confirmed mother and same origin; JSON with `consent: true`, `bpm` and `at` | 200 `{saved: true}`; 400/401/403/503 `{code}` | Enabled only in real-data mode and scoped to the owner |
| `DELETE /api/jibonrekha/bluetooth-pulse` | Limited; delete saved direct Bluetooth pulse observations | Confirmed mother and same origin; JSON with `confirm: true` | 200 `{deleted: true}`; 400/401/403/503 `{code}` | Deletes only the owner's Bluetooth pulse observations |
| `GET /api/jibonrekha/phone-sync` | Limited; phone access state | Public configuration flag; only the confirmed mother receives her connection details | 200 `{configured, connection?}` | Response excludes link codes and phone tokens |
| `POST /api/jibonrekha/phone-sync` | Limited; prepare, redeem or revoke a phone link | Same-origin confirmed mother for prepare and revoke; one-time link code for redemption | 201 link code and expiry; 200 linked or revoked; 400/401/403/503 `{code}` | Phone link codes expire after five minutes |
| `PUT /api/jibonrekha/phone-sync` | Limited; import Health Connect records | Linked phone bearer token and bounded batch of steps, metrics and optional observations | 200 accepted status and processed counts; 400/401/403/503 `{code}` | Real and synthetic modes are gated server-side |
| `DELETE /api/jibonrekha/phone-sync` | Limited; stop a phone session | Phone bearer token | 200 `{revoked: true}`; 401/503 `{code}` | Revokes the phone session; existing imports remain |
| `GET /api/google-health/connection` | Limited; connection status | Confirmed mother with verified session; no body | 200 `{configured:false}` or `{configured:true,connection}` (nullable, with `reconnect:true` when required); 401/503 `{code}` | Returns scope and timestamp metadata |
| `POST /api/google-health/connection` | Limited; start OAuth | Confirmed mother with verified session; same-origin JSON up to 512 bytes with `consent:true` and 1–3 categories from `sleep`, `activity`, `measurements` | 200 `{authorize}`; 400/401/403/429/503 `{code}` | Account- and session-bound OAuth attempt expires after 10 minutes, with up to five open attempts |
| `DELETE /api/google-health/connection` | Limited; disconnect | Confirmed mother with verified session; same origin; no body | 200 `{disconnected:true,providerRevoked}` where null means no connection existed; 401/403/503 `{code}` | Clears pending attempts and the connection; reports the provider revocation result separately from local disconnection |
| `GET /api/google-health/callback` | Limited; finish OAuth | Confirmed mother with the initiating session; `state` and provider `code` or `error` in query | 307 empty body with outcome in the Jibonrekha `Location` URL; 503 `{code}` if unconfigured | Verifies the stored attempt, exchanges the code, binds the provider identity and attempts initial sync |
| `GET /api/google-health/scheduler` | Limited; Vercel Cron sync | Bearer `CRON_SECRET`; no body | 200 `{due,attempted,synced,partial,rateLimited,reconnectRequired,failed}`; 403/503 `{code}`, with optional `attempted` on 503 | Shared batch sync with per-connection leases and backoff |
| `POST /api/google-health/scheduler` | Limited; external scheduler sync | Bearer `GOOGLE_HEALTH_SCHEDULER_SECRET`; no body | 200 same counts as GET; 403/503 `{code}`, with optional `attempted` on 503 | Uses the same batch sync as GET |
| `GET /api/google-health/wellbeing` | Limited; read imported wellbeing data | Confirmed mother with verified session; `days=1`, `7` (default) or `30` | 200 `{days,steps,heart,weight,resting,hrv,exercise,energy,latestHeart}`; 400/401/503 `{code}` | Decrypts owner-scoped imports; `latestHeart` can be null |
| `POST /api/google-health/wellbeing` | Limited; manual sync | Confirmed mother with verified session; same origin; no body | 200 `{status}` for synced, partial or authorization required; 409/429 `{status}`; 401/403 `{code}`; 503 `{code}` or `{status}` | Uses the account sync lease and respects provider rate limits |
| `DELETE /api/google-health/wellbeing` | Limited; clear imported wellbeing data | Confirmed mother with verified session; same origin; no body | 200 `{deleted:true}`; 401/403/503 `{code}` | Owner-scoped RPC clears encrypted imports and resets sync state |
| `POST /api/jibonrekha/consent` | Limited; print/share consent record; Apurbo + Omor | Confirmed mother; same-origin JSON <=512 B; strict `{kind,document}` | 200 `{recorded}`; 400/401/403/429/503 `{code}` | Consent event only, no health values; pre-migration no-op success |
| `GET /api/jibonrekha/documents` | Limited; own documents list; Apurbo + Omor | Confirmed mother; no body | 200 `{documents}` (newest first, max 100); 401/403/503 `{message}` or 503 `{code:"not-enabled",message}` | Private `jr-documents` bucket, own folder only |
| `POST /api/jibonrekha/documents` | Limited; document upload; Apurbo + Omor | Confirmed mother; same-origin multipart file (PDF/photo <=10 MB) | 201 `{saved:true,path,name}`; 400/401/403/503 as GET | Own-folder storage RLS; nothing stored elsewhere |
| `DELETE /api/jibonrekha/documents` | Limited; document delete; Apurbo + Omor | Confirmed mother; same-origin JSON strict `{path}` | 200 `{deleted:true}`; 400/401/403/404/503 as GET | Own-folder path only |
| `GET /api/appointments` | Limited; own planned appointments; Apurbo + Omor | Confirmed mother; no body | 200 `{configured:true,appointments}` (soonest first, at most 100, no `owner_user_id`); 401/403 `{message}`; 503 `{code:"not-configured",configured:false,message}` until migration `20261225101043` is applied, else `{message}` | Owner-scoped RLS read of `appointments`; a planned appointment is separate from `jr_visits` (a visit that happened) |
| `POST /api/appointments` | Limited; save one planned appointment; Apurbo + Omor | Confirmed mother; same-origin JSON <=8 KiB; strict `{subject,pregnancyId,babyId,purpose,scheduledAt,placeNote,note,remindAt}` with subject/baby, reminder-at-or-before and anti-typo date refinements | 201 `{configured:true,saved:true,appointment}`; 400/401/403 `{message}` (400 also at the 500-per-account cap); 503 not-configured as GET | Owner-scoped RLS insert with status `planned`; saving a plan is not a booking with any facility |
| `PATCH /api/appointments` | Limited; appointment status change; Apurbo + Omor | Confirmed mother; same-origin JSON <=4 KiB; strict `{id,status}` | 200 `{configured:true,saved:true,appointment}`; 400/401/403/404 `{message}`; 409 `{message}` when the transition is not possible or the row changed concurrently; 503 not-configured as GET | Status only (`planned` -> `done`/`missed`/`cancelled`, or undo to `planned`); rescheduling is cancel + create anew |
| `GET /api/reminders/dispatch` | Limited; appointment reminder dispatch; Apurbo + Omor | Bearer `CRON_SECRET` (Vercel Cron, daily 02:00 UTC); no body | 200 `{configured,due,claimed,notified,released}` counts only (`configured:false` while the appointments migration is pending); 403 `{code:"request-denied"}`; 503 `{code:"unavailable",configured}` | Claims each due reminder atomically before the generic reminder notification; no purpose, place or date leaves in push/SMS |
| `GET /api/support-tasks` | Limited; Bondhon practical help (Omor + Samin) | Confirmed user; no body | 200 `{tasks}`; 401/503 for identity or availability failures; RPC errors use `{code}` | The database applies owner and active supporter permissions and note visibility |
| `POST /api/support-tasks` | Limited; Bondhon practical help (Omor + Samin) | Confirmed user; same-origin JSON up to 2 KiB; `assign` with `connectionId`, `kind`, optional `note` and `noteVisible`; `reassign` with `taskId` and `connectionId`; `acknowledge`, `complete` or `cancel` with `taskId` | 200 `{id,status}` on assignment or `{status}` for other actions; 400/401/403/404/409/503 `{code}` | RPCs enforce per-action permissions and active `care_coordination` scope. Note visibility and reassignment require migration `20261211183350`. |

All current outcomes use `Cache-Control: no-store` (private canonical endpoints use
`private, no-store`). Public Barta does not require a Content-Type header.
Care mutations require JSON, exact configured Origin and bounded bodies; absent
RPCs fail closed with 503. Paid AI/speech services need deployment-level abuse controls before public
use; audio's throttle is process-local. GET-only routes have Next.js automatic HEAD;
unsupported methods receive framework 405. These framework responses are outside
the application JSON schemas. No CORS wildcard/credentialed cross-origin access is added.

### Platform examples and headers

```json
{"data":{"id":"10000000-0000-4000-8000-000000000001","displayName":"Ayesha","role":"mother"},"requestId":"40000000-0000-4000-8000-000000000001","contractVersion":"1"}
```

Preference request: `{"textScale":"large","highContrast":true}`. The response
contains all ten existing keys: `theme,highContrast,textScale,spaciousLayout,
reducedMotion,simplifiedContent,communication,language,textSpacing,readAloud`.
Their values/defaults and the homepage-only font/compact-density boundary are in
[the preferences contract](../API_PREFERENCES.md). No new modes or clinical rights.
GET returns `ETag: "missing"` when no row exists, otherwise the quoted exact
`updatedAt` string. PATCH `If-Match` uses that exact value; no wildcard/weak/multiple
ETags. A stale version gives 409; clients reload/review, not silently retry.
Unconditional partial writes merge under the row lock; same-field updates serialize.

## Naming conflicts and compatibility decisions

### Day 3 integration candidate

`GET /api/preferences` and `PATCH /api/preferences` accept the optional
`X-Prohor-Account` header. A value different from the server-verified caller returns
409 before any preferences read/write. This prevents a stale tab from applying one
account's draft to a newly signed-in account. It grants no authorization and changes
no database schema. New UI callers send it and continue to use exact ETag/If-Match.

`POST /api/ai/chat` now retains Iftee's optional server-side OpenRouter selection
of approved passages. Responses remain source-grounded, bounded and validated;
medical diagnosis and unrestricted generation are not added. Optional generated
audio retains signed tickets, a 4 MB response cap and a process-local throttle.
`POST /api/ai/barta-audio` also supports Fish Speech and bundled clips; a configured
bundled clip that is missing returns 404. Provider availability needs deployment
verification; text remains available.

| Method/path | Status | Inputs | Outcomes and limits |
| --- | --- | --- | --- |
| `POST /api/auth/phone` | Limited; public same-origin | Bangladesh E.164 number for OTP request, or number + 6–8 digit token for verification | 202 means OTP request accepted by Supabase, not delivered; verified response requires a Supabase session. Assisted-worker authorization is not available (501). |
| `GET /api/notifications/preferences` | Limited; mother | None | Reads per-account SMS/push opt-in choices. `providerConfigured` is true only when push/SMS env + dispatch key + storage migration are all present; content-free notifications only. |
| `PUT /api/notifications/preferences` | Limited; mother | `{channel:'sms'|'push',optedIn:boolean}` | Persists the mother's choice; SMS opt-in needs a verified phone, push opt-in a stored subscription (409 otherwise). No delivery claim is made. |
| `GET /api/notifications/status` | Limited; mother | None | Honest push/SMS configuration, device count and masked verified phone. |
| `POST /api/notifications/push/subscribe` | Limited; mother | Push subscription | Stores this device's web-push subscription for the signed-in mother. |
| `DELETE /api/notifications/push/subscribe` | Limited; mother | `{endpoint}` | Removes this device's web-push subscription. |
| `POST /api/notifications/phone/request-otp` | Limited; mother | `{phone}` | Sends a 6-digit SMS code when an SMS provider is configured; rate-limited. |
| `POST /api/notifications/phone/verify-otp` | Limited; mother | `{phone,code}` | Verifies the SMS code and stores the verified phone for notifications. |
| `DELETE /api/notifications/phone` | Limited; mother | None | Removes the verified phone and turns SMS notifications off. |
| `GET /api/doctor-onboarding` | Limited; confirmed-user | None | Own doctor application status; admin flag for the review queue. |
| `POST /api/doctor-onboarding` | Limited; confirmed-user | Application fields | Applies as a doctor; pending until an admin approves. Never grants access by itself. |
| `GET /api/doctor-onboarding/queue` | Limited; admin | None | Doctor applications awaiting review, with submitted credentials. |
| `POST /api/doctor-onboarding/review` | Limited; admin | `{applicationId,decision,reason?}` | Approves (provider role + recipient listing) or rejects with a reason the applicant reads. |
| `POST /api/feedback` | Limited; confirmed-user | `{category:'idea'|'problem'|'other',message<=2000,pagePath,retryKey}` | Sidebar feedback to the admin inbox; each new item is also emailed to the owner via Resend (`FEEDBACK_NOTIFY_EMAIL`, reply-to the sender) after saving — a mail failure never fails the send, and a duplicate retry does not email twice. Identity/role derived server-side from the session; same retryKey returns the first row (200 duplicate) instead of a second copy. 429 at 5/hour or 20/day per account; 503 `migration_pending` until migration `20261225040000_user_feedback.sql` runs. |
| `GET /api/feedback/admin` | Limited; admin | `?status=new|all` | Feedback inbox for registered `prohor_admins` (re-checked in the RPC), newest first, max 50. |
| `POST /api/feedback/admin` | Limited; admin | `{id,status:'read'|'resolved'}` | Marks one feedback item read/resolved; resolved cannot go back to read (409). |
| `GET /api/poth/access-evidence` | Limited; public | 1–20 repeated `facilityId` values | Returns only database-verified claims; absent claims remain `unknown`. Imported directory values are not promoted. |
| `GET /api/poth/access-evidence/review` | Limited; signed-in | None | Returns whether the database lists this account as an authorized Poth reviewer. |
| `POST /api/poth/access-evidence/review` | Limited; reviewer | Facility, allowlisted attribute/value, verification state and source | Database membership is rechecked on every write. Admin-managed membership is required; browser self-assignment is unavailable. |
| `POST /api/reports/reviews` | Limited; mother | Report/pregnancy/field IDs, source hash, raw and corrected values, date, explicit decision | Stores an immutable owner-bound review. This does not save a health observation. |
| `POST /api/reports/commit` | Limited; mother | `{reviewId,fieldId,confirmSave:true}` | Server commits only an owner-verified maternal hemoglobin in `g/dL`; retries return the same observation. Other fields are rejected. |
| `GET /api/poth/facilities` | Limited; public | q <=120, district <=100, limit 1–100 | 200 `{facilities,sourceType:'reviewed-import',bookingAvailable:false}` or 400 `{error}`. The supplied reviewed dataset is empty; no invented entries or booking. |
| `GET /api/poth/address` | Limited; public | lat/lon, optional lang | Reverse-geocoded address for a Bangladesh facility point, rounded before upstream; rate-limited. |
| `GET /api/poth/facility-claim` | Limited; signed-in | None | Own facility claims plus reviewer pending queue when authorized. |
| `POST /api/poth/facility-claim` | Limited; signed-in | Facility id/name and contact details | Saves a pending claim; a reviewer must approve before it counts. |
| `PATCH /api/poth/facility-claim` | Limited; reviewer | Claim id and decision | Reviewer decision on a pending facility claim. |
| `GET /api/poth/nearby` | Limited; public | explicit Bangladesh lat/lon and allowed radius 1–20 km | 200 `{places,truncated,source:'openstreetmap-unverified',cached}` or 400/429/503 `{error}`. Community data is separate from reviewed directory data; provider tags do not verify clinical services or accessibility. No booking. |

These additions require Omor's contract review before promotion to `develop`.
Record/review features remain explicitly synthetic demos. Current health,
care and P0 Shusthota behavior is limited to the registered routes above. New
Shusthota P1 endpoints require the forward migration in this branch; deployment is
not verified. Do not infer production readiness from source or local tests.

No route is renamed, redirected or newly implemented by Step 14.

| Names in discussion | Canonical/current choice | Resolution/status and rationale |
| --- | --- | --- |
| `/api/me` vs `/api/profile` vs `/api/auth/me` | `/api/me` for new callers | Implemented; `/api/profile` absent. Preserve `/api/auth/me` wire shape as compatibility, not an identical response alias. Removal/migration needs coordinated review. |
| `/api/preferences` vs `/api/access-preferences` | GET/PATCH `/api/preferences` | Implemented. `GET /api/access-preferences` and `PUT /api/access-preferences` are old unimplemented proposals; Needs Review, not callable aliases. Do not implement duplicate persistence. |
| `/api/health` vs `/api/health/observations` | Keep `/api/health` | Current GET is Mock; proposed POST and real observation list are Planned/Needs Review. Alternative path absent; changes require Ifty + Omor approval. |
| `/api/ai/chat` vs `/api/ai/education` | Keep `/api/ai/chat` | Current Mock request is question-only. Full education/RAG payload adoption is Needs Review with Iftee + Omor; no alternate route exists. |
| `/api/reports/extract` vs `/api/documents/extract` | Proposed `/api/reports/extract` from Step 7 | Planned naming, Needs Review by Iftee + Ifty + Omor. Neither exists. Document entities do not force a wire-route rename. |
| Provider generic status PATCH vs explicit actions | Proposed acknowledge/respond/close paths below | Planned; generic status mutation is not supported. Actions require actor/revision/evidence checks; Omor + Samin approval pending. |
| `support_requests` SQL vs `/api/care-requests` | Preserve wire name | Table/model proposal does not justify changing a working caller path; backend adoption pending. |

## Responses, errors and validation

The implemented canonical platform envelope is `{data,requestId,contractVersion:'1'}`.
Preferences add `schemaVersion:2,updatedAt`. V1 error:

```json
{"error":{"code":"invalid_request","message":"Invalid request.","fieldErrors":[{"path":"destination.babyId","message":"Choose a valid owned baby record."}]},"requestId":"40000000-0000-4000-8000-000000000001"}
```

`fieldErrors` is optional, with path <=200 and corrective message <=300 characters;
error message <=500. Never echo submitted medical values, SQL/stack traces,
credentials, tokens or OCR contents. Current canonical handlers return safe generic
messages; field-level errors are a supported shape, not a claim every handler
populates them. Legacy identity/stub responses above remain intentionally distinct.
Do not force their callers onto v1 without coordinated adoption.

| HTTP | V1 code | Meaning / present implementation notes |
| --- | --- | --- |
| 400 | `invalid_request` | Invalid/unknown field, malformed body/value/header; legacy stubs use their documented bare shapes |
| 401 | `unauthenticated` | Missing/invalid/expired authentication; reject before private lookup |
| 403 | `forbidden` | Disallowed Origin/operation/role; no RLS bypass |
| 404 | `not_found` | Missing own profile; future inaccessible resource IDs must not reveal another owner's data |
| 409 | `conflict` | Preference ETag conflict; future revision/idempotency conflict |
| 429 | `rate_limited` | Shared shape reserved; app-level enforcement/Retry-After policy needs implementation/review, not claimed working |
| 500 | `unavailable` | `/api/me` and preferences safely mask unexpected/configuration/DB failures |
| 503 | `unavailable` | Proposed dependency failures; current legacy/health routes retain bare 503 shapes |
| 501 | `not_implemented` | Proposed v1 service-unavailable workflow; existing stubs use their explicit `not_connected/not_sent` responses |
| 413 / 415 | `file_too_large` / `unsupported_format` | Planned Bujhi file limits and supported actual bytes |

Only current schemas/statuses in `currentApiContracts` describe real wire behavior.
Zod validation establishes structure, not clinical correctness, ownership, source
approval, consent, delivery or provider credentials.

## Shared security, IDs and future endpoint conventions

- Confirmed session + RLS-preserving public-key SSR client. Never trust ownership,
  roles, clinician confirmation, assignments or consent from submitted claims.
- Maternal private resources are mother-owned; providers get only narrow currently
  assigned/consented projections. Provider role alone is never blanket access.
- IDs are UUIDs; DB snake_case is explicitly projected to camelCase DTOs. Maternal
  `{subject:'mother',pregnancyId:UUID|null}` and baby `{subject:'baby',babyId:UUID}`
  destinations remain distinct, with same-owner relationships checked server-side.
- ISO 8601 timestamps include an offset. Measurements are precise decimal strings
  with explicit supported units and provenance, never generated from gestational age.
- Owner, original source and verification are server controlled. Bujhi raw extraction
  stays unverified until reviewed; no browser payload becomes clinician-confirmed.
- Diary, AI transcripts and raw reports are excluded from v1 sharing. Public
  education/directory/safety reads need no pregnancy profile and get no private context.
- AI secrets stay server-only. Citations must resolve to real approved source/version
  and support the response; schemas cannot prove retrieval or clinical approval.
- Planned lists use `limit` 1–50 (default 20), opaque cursor <=2048 and `{items,nextCursor}`;
  bind cursors to actor/filter and sort by time + UUID. `paginationQuerySchema` and
  `resourceIdParamsSchema` are proposals, not silently enforced by current GETs.
- Planned mutation idempotency uses an `Idempotency-Key` UUID + actor/operation/digest
  with atomic receipts. Receipt/audit tables are not created in this step; no current
  stub claims durable retry semantics. Owner review is required before real writes.
- Intended DB names below are proposed entities from the data model. **Only profiles
  and access_preferences have active table migrations.** Do not query future tables
  or provision clinical/storage resources based on this contract document alone.

## Planned capability responsibility and dependencies

The following domain sections retain existing schemas and detailed target payloads.
All absent handlers are **Planned**; target behavior overlapping a Mock route is
**Needs Review** for coordinated adoption. No domain schema or medical vocabulary
is changed or approved by Step 14. All proposed private failures use the v1 policy
above (400/401/403/404/409/429/500/503; Bujhi additionally 413/415); GET success is
200 unless noted, creates are 201 and extraction queue acceptance is 202.

| Capability / sections below | Responsible developers | Intended DB / ownership | Dependencies and additional security |
| --- | --- | --- | --- |
| Current profile / preferences | Omor + Apurbo | Own profiles/access_preferences only | Implemented above; Auth, RLS, explicit account/local reconciliation |
| Pregnancy/maternal observations/conditions/notes | Ifty + Omor | pregnancy_records, health_observations, maternal_conditions, maternal_symptom_notes; mother-owned | Auth, parent ownership, supported units/provenance and Bujhi review; no provider direct owner DTOs |
| Separate linked baby records | Ifty + Omor | baby_records + baby_observations; same mother owner, nullable pregnancy link | Auth, same-owner composite relationships; a baby ID does not grant maternal history |
| Wellness / private diary | Samin + Omor; P1 Shusthota records in this branch | wellness_entries, wellness_diary_entries, plus P1 tables in the new migration; owner-only | Diary never enters check-in, AI or provider projections; existing supported wellness fields only are shareable via explicit Bondhon consent; P1 migration deployment unverified |
| Barta educational AI | Iftee + Omor | Approved knowledge_sources/chunks; conversations/messages only with opt-in | RAG/source review, abstention, privacy/rate limits, no unvalidated diagnosis/triage |
| Bujhi extraction / review | Iftee + Ifty + Omor | medical_documents, document_extractions, extracted_fields, document_reviews, document_record_links; owner-bound | Private Storage, supported fixture, extraction worker, immutable review and atomic verified commit |
| Facility directory / visit preparation | Samin | facility_directory and sourced per-fact accessibility/contact facts; public published projection; appointments self-owned | Reviewed provenance; no invented facilities/access features/slots or booking confirmation |
| Reviewed safety guidance | Samin + Omor | Approved safety_guidance versions; public | Clinical content review and source references; accessible without AI |
| Care submission / provider queue / updates | Omor + Samin | support_requests, assignments, grant joins, status events; mother owner, assigned provider projection | Auth, provider approval, consent, delivery evidence, atomic revisions/audit; never automatic acknowledgement |
| Consent-controlled sharing | Omor, affected domain owners review | consent_grants + exact resource/field scopes; owner-controlled | Finite expiry/revocation + relationship checks; no diary/chat/raw report wildcards |

## Barta and Shonket public information

Status: POST /api/ai/chat is a limited public educational prototype. Ephemeral requests are supported; saved retention is unavailable and rejected (fixed safety replies may precede that rejection). GET safety guidance remains Planned. Owners: Iftee + Omor for Barta; Samin + Omor for reviewed safety. No clinical approval is implied.

| Method/path | Auth | Input | Proposed result |
| --- | --- | --- | --- |
| `POST /api/ai/chat` | Public ephemeral only; saved mode unavailable | `bartaRequestSchema`: question, language, retention (defaults ephemeral), optional previousChunkId; legacy question-only compatibility | `BartaAnswer`; 200 grounded/abstained/clarification/conversation, 400 invalid/unsupported retention, 501 not connected, 503 dependency failure |
| `GET /api/safety-guidance` | Public | Language `bn/en`, pagination | Page of clinician-reviewed approved `SafetyGuidance`; never generated on demand |

Example proposed question payload (no patient context):

```json
{"question":"গর্ভকালীন পরিচর্যা সম্পর্কে সাধারণ তথ্য জানতে চাই।","language":"bn","retention":{"mode":"ephemeral"}}
```

Grounded answer: `{status:"grounded",answer,citations:[{sourceId,chunkId,sourceVersion,title,publisher,url,locator,reviewedAt}],limitations:[...]}`. Citation array must be nonempty and every citation resolve to retrieved approved content supporting that answer. No example medical answer or fabricated clinical URL is supplied. Structural schema validation cannot establish medical grounding.

Abstention: `{status:"abstained",answer:null,citations:[],reason,message}`; reasons `insufficient_evidence / outside_education_scope / sources_unavailable`. Not connected: `{status:"not_connected",answer:null,message}`. Neither state includes a fabricated answer. Unsafe/out-of-scope questions must not become diagnosis, triage or prescribing. Approved safety/human help is a separate path, available when AI fails.

Saved mode is `{mode:"saved",conversationId:null|UUID,confirmed:true}`. Only authenticated owners may create/append to their conversation. Ephemeral mode creates no message/conversation rows or raw question logs; any external model processing still needs approved server privacy configuration. Retention opt-in is distinct from permission to share with providers; sharing chat contents is unsupported in v1.

## Jibonrekha: separate maternal and baby history

Status: Planned, except GET /api/health is Mock and its future list payload is Needs Review. Owners: Ifty + Omor. Existing measurement vocabularies are structural proposals, not clinical approval.

| Method/path | Input | Proposed result/status |
| --- | --- | --- |
| `GET /api/pregnancies` | Pagination, user session | Page of owned pregnancy records, 200 |
| `POST /api/pregnancies` | `createPregnancyRequestSchema` | Pregnancy record with self-reported provenance, 201 |
| `POST /api/babies` | `createBabyRequestSchema` | Separate baby record; nullable same-owner pregnancy link, 201 |
| `GET /api/health` | Pagination and `subject=mother` plus optional `pregnancyId`, OR `subject=baby` with `babyId` | Page of only that owned subject's observations, 200; default subject mother |
| `POST /api/health` | `createObservationRequestSchema` | Self-reported observation, 201; choose actual maternal/baby table by destination |
| `POST /api/maternal-conditions` | `createMaternalConditionRequestSchema` | Self-reported condition record, 201 |
| `POST /api/symptom-notes` | `createSymptomNoteRequestSchema` | `{id}` of self-reported note, 201 |

All routes in this table require authentication. A pregnancy UUID does not authorize baby access and a baby UUID does not authorize the mother's timeline. Unknown subject/filter combinations fail validation; an inaccessible supplied parent gives 404. Maternal destination is `{subject:"mother",pregnancyId:UUID|null}`; baby is `{subject:"baby",babyId:UUID}`. No request contains an owner, clinician verification or gestational-week measurement generator. Record response includes owner, synthetic data mode, revision, timestamps and provenance; do not return owner DTOs directly to providers.

Unit rules and reserved clinician provenance are in [data-model.md](data-model.md#provenance-and-units). Unsupported kinds are rejected; no automatic range interpretation. Authorized report commit is the sole proposed document-extracted write path.

## Bujhi: upload, extract, review, then commit

Status: Planned; report format, extractor/review integration and naming require owner review. Owners: Iftee + Ifty + Omor.

All steps require owner auth. Only the proposed `prohor-synthetic-lab-v1` PDF template, <=5 MiB, is in scope. Template fixture approval and actual extractor remain pending.

| Method/path | Input contract | Proposed result/status |
| --- | --- | --- |
| `POST /api/reports` | `createDocumentRequestSchema` | `{documentId,uploadPath}`, 201; server-generated private storage path, no public download URL |
| `POST /api/reports/extract` | `startExtractionRequestSchema` with owned document UUID | `{extractionId,status:"queued"}`, 202; only after verified upload bytes exist |
| `GET /api/reports/extractions/:id` | Owned extraction path UUID | `ExtractionResult`, 200; bounded failure codes, no raw engine stack |
| `POST /api/reports/extractions/:id/reviews` | `reviewExtractionRequestSchema` | Immutable review `{reviewId,revision,destination}`, 201 |
| `POST /api/reports/commit` | Current limited synthetic hemoglobin flow uses a previously stored `reviewId`, `fieldId`, and `confirmSave:true` | `{saved:true,observationId}`, 200 for first commit or identical retry. `POST /api/reports/reviews` stores the mother's immutable review separately before commit. |

Uploading bytes uses Supabase authenticated Storage with owner/path policies, not an invented multipart endpoint. Metadata request does not mean upload succeeded. Extraction state is `queued / processing / review_required / failed`; only completed reviewable extraction returns fields. Field output preserves raw label/value/unit, nullable typed measurement, nullable confidence, uncertainty reasons, page/locator, and `verification:"unverified"`. Confidence is an engine signal, never clinical correctness.

Review contains one decision per extracted field: `rejected`, or `accepted/corrected` with explicit supported measurement and observed time. The server enforces complete field coverage, extraction membership, accepted-value equality to parsed output, ownership and revision; the schema alone cannot check database membership. Wrong destination or unsupported unit fails. Store raw output separately from corrections. A mother may reject all fields, which completes review but does not enable save.

Commit accepts **only** review ID, revision and `confirmSave:true`. It reloads the immutable reviewed destination and values, refuses all-rejected/stale/deleted/foreign reviews, then atomically creates observations and record links. It sets `source:"document_extracted", verification:"user_verified"` with document/field/review references; never clinician confirmed. Duplicate commit returns the existing links; no repeated observation. No partial batch save on failure.

## Shusthota and Poth

### Shusthota current API

Status: **Limited**. The current routes above are the wire contract. The backend
deployment and RLS transaction checks are documented in
[`SHUSTHOTA_BACKEND_VERIFICATION.md`](../qa/SHUSTHOTA_BACKEND_VERIFICATION.md);
that document says browser-session HTTP checks were not performed. All stored
Shusthota records are synthetic demo data. Do not enter real maternal or diary data.

Hydration, personal habit/event, and activity-preference routes have source code and a new
forward migration in this branch. The migration has been exercised in an isolated PGlite
test only; live Supabase deployment is unverified. Do not treat those routes as production
ready until the migration is applied and the deployed Mother A/B authorization path is verified.

POST bodies use camelCase; GET rows use snake_case. GET returns at most the 100
newest entries without pagination. Records are append-only and cannot be edited or
deleted. Mood and energy use their supported enums. Energy is not a separate fatigue
measurement; activity uses free-text `activity_note`; rest uses free-text
`rest_note`, not structured activity or sleep tracking. Diary is owner-only and is
not included in AI or provider projections. Wellness entries may be shared only
after the mother selects records/fields and explicitly consents through Bondhon.

`src/lib/contracts/api.ts` retains `ProposedApiOperations` entries for several
overlapping paths, including old Page-based Shusthota shapes. Those entries are not
the current wire contract: `ApiOperations` gives `CurrentApiOperations` precedence
for existing route keys. Use `current-api.ts` for runtime current request/response
schemas. Removing the shadowed proposals requires a separate contract-owner change.

#### Outdoor conditions deployment

- The public endpoint uses a fixed lookup of 64 Bangladesh district centres. Open-Meteo receives the selected centre coordinates and forecast parameters. The Shusthota card stores the selection on the device and omits cookies from the API request.
- Weather is returned in °C, air quality in US AQI, and PM2.5 in µg/m³. The card shows each provider's model time in Bangladesh time, labels estimates at least two hours old and hides the daily maximum after the Bangladesh date changes. If one provider is unavailable, the other can still be shown. If both are unavailable, the API responds with 503 and the card offers a retry.
- The existing free endpoints require server-side HTTPS access to `api.open-meteo.com` and `air-quality-api.open-meteo.com`. They require no API key and are for non-commercial use within the provider's limits. Commercial deployment requires an Open-Meteo commercial subscription and the licensed customer endpoints with a server-side key. The current route uses the free endpoints. See [Open-Meteo terms](https://open-meteo.com/en/terms) and [pricing](https://open-meteo.com/en/pricing).
- Keep the on-card attribution to Open-Meteo and CAMS (Copernicus Atmosphere Monitoring Service), the [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/) link, and the disclosure that displayed values are rounded. See the [Open-Meteo air-quality data terms](https://open-meteo.com/en/docs/air-quality-api).

### Poth proposals

Status: Planned for the proposed paths below; existing `/api/poth/*` routes and
their current schemas remain described in the canonical route catalog above.

| Method/path | Auth/input | Proposed result |
| --- | --- | --- |
| `GET /api/facilities` | Public; `q`, district <=100 chars, pagination | Page of sourced `Facility`; unknown attributes say not verified; `bookingIntegration:"not_integrated"` |
| `POST /api/appointments` | Owner; `saveAppointmentRequestSchema` | `{id,status:"self_recorded"}`, 201; saving a note is not a booking |

Facility source verification is per fact; absence of a facility result/feature is
not evidence a service is unavailable. No invented rows or booking slots. Further
CRUD, reminders and structured activity/rest endpoints are future contracts
requiring a separate adoption PR.

## Consent and Bondhon simulated provider workflow

Status: **Working simulated backend against hosted Supabase; source present in
`develop` at `23206dd`, connected UI/shared preview acceptance pending.** All routes below
call the existing cookie-bound care adapter. Forward migrations through
`20261118070000` are applied to the operator-selected app backend: private records,
care tables/RPCs, account-role approval integration, deferred status evidence and
explicit HTTP conflict errors. The proposal files remain historical candidates.
Read-only inspection on 19 November confirmed eight care-chain migrations,
ten forced-RLS care tables, ten authenticated care RPCs, one active simulated
provider approval, and the subsequent `20261119000000` migration. Targeted prior
verification passed all ten HTTP operations with actual hosted Auth and
database persistence (23 checks), including foreign-owner/pending-provider denial,
retry deduplication and revoke. This is a simulated app queue, not clinician
delivery. Omor owns backend/security; the delegated care UI writer consumes this
contract (Apurbo's Shonket work per the operator's latest instruction). No deployed
application preview or completed connected UI is claimed.

### Teammate integration prerequisites

1. Receive the reviewed merged source SHA, install its locked dependencies, and
   use the same approved development Supabase URL/public key privately supplied by
   Omor. Do not copy his complete environment file or use service-role credentials.
2. Set `NEXT_PUBLIC_SITE_URL` to the exact local app origin (normally
   `http://localhost:3000`) and restart the app after environment changes. Call
   relative `/api/...` paths on that app; sessions are HttpOnly cookies. Another
   developer cannot call Omor's localhost. Do not add wildcard CORS or move tokens
   into localStorage. Hosted migrations are already applied; do not reapply/reset
   the shared database.
3. Use a synthetic mother account for submission and a separately approved
   simulated provider for the queue. One provider is already operator-approved;
   obtain its login access privately from its owner, or have Omor approve the
   teammate's exact provider application. No new provider is required merely to
   consume the API. Use separate browser profiles/private contexts for the two
   roles. A doctor/CHW signup remains pending until trusted approval.
4. As mother, load `/api/care-recipients`; select the returned UUID rather than
   hardcoding an email/UUID. The request transaction creates its assignment to that
   selected approved provider. There is no manual assignment setup or generic
   patient-access endpoint. Provider must use the provider workspace.
5. Start with an explicitly reviewed message and `consentGrantIds:[]`. This shares
   the submitted message only. Record sharing additionally requires real owned
   saved record IDs, finite reviewed grants and matching recipient/purpose.
   The P0 wellness route can provide real synthetic saved record IDs for Bondhon's
   explicit record-selection flow. P1 hydration, habit and activity-preference records
   are not yet in provider projections; their migration deployment remains unverified.
6. Keep one UUID retry key for an identical reviewed submission/action. Retain
   draft/key on network timeout or unknown failure; retry the identical payload to
   reconcile. Changed content requires a new reviewed action/key. Validate v1
   response DTOs, use returned revisions, display simulated delivery honestly and
   handle loading/empty/expired/denied/conflict/unconfirmed states.

The frontend work is recipient/purpose/message review and submit, optional scoped
record grants, mother detail/events/status/close/revoke, and assigned provider
list/detail/acknowledgement. A stored provider response is supported, but the
current detail DTO does not return response message text; do not promise a message
thread. Revocation blocks future provider reads and actions; it cannot erase what
was already viewed. Keep urgent reviewed help accessible independently of this
non-emergency simulated request path. Full connected-UI QA follows integration.

| Method/path | Input/auth | Local result after database setup |
| --- | --- | --- |
| `GET /api/care-recipients` | Confirmed mother; no body/query | 200 v1 array of `{id,displayName,providerMode:"simulated"}` from trusted current provider approvals; empty array means none configured |
| `GET /api/consents` | Owner (approved mother membership); no body/query | Own currently-active grants, newest first, max 100, same v1 envelope/DTO as create; 503 until migration `20261224030000` is applied |
| `POST /api/consents` | Owner; `createConsentGrantRequestSchema` | Created exact record/field grant, 201; reject foreign record, self-grant, unknown fields or unusable recipient |
| `POST /api/consents/:id/revoke` | Owner; UUID, no body | `{id,revokedAt}`, 200; repeat returns original timestamp |
| `POST /api/care-requests` | Owner; `createSupportRequestRequestSchema` | 201 persisted `delivered`/revision 2 only after submitted + delivery events and actual simulated queue receipt in one transaction |
| `GET /api/care-requests/:id` | Owner or active assigned approved provider | Owned DTO or restricted assigned-request projection; provider attached fields require fresh grant checks |
| `GET /api/care-requests/:id/events` | Same request authorization; pagination | Safe event history page; receipt IDs do not authorize access |
| `GET /api/provider/requests` | Active approved provider; pagination | Assigned simulated requests only; no global mother's-record search |
| `GET /api/provider/requests?workflow=shonket` | Confirmed fictional Provider; `limit` 1–50 | Maximum 50 assigned Shonket requests with message, contact method, concern categories, onset and timestamps; no diary, chat or unrelated health data; requires `20261120100000_shonket_request_workflow.sql` (deployment unverified) |
| `POST /api/provider/requests/:id/open` | Assigned approved Provider; UUID path and same-origin empty JSON | 200 safe request projection only after provider-open event is persisted; delivered state is not reported before database confirmation; requires Shonket migration (deployment unverified) |
| `POST /api/provider/requests/:id/acknowledge` | Assigned approved provider; expected revision | 200 updated request only after explicit provider action and valid delivered state |
| `POST /api/provider/requests/:id/respond` | Assigned approved provider; revision + message | 200 atomic response message + event; updated request in `responded` state |
| `POST /api/care-requests/:id/close` | Mother or assigned approved provider; expected revision | 200 updated request; closure does not mean a medical concern is resolved |
| `GET /api/care-requests` | Confirmed mother; pagination | Bondhon: page of her own requests only (`mvp_care_owner_requests`) |
| `GET /api/care-records` | Confirmed mother; no body/query | Bondhon: up to 100 of her own synthetic record field candidates for explicit selection; no diary, AI conversation or raw attachments |
| `GET /api/care-requests/:id/coordination` | Owner or active assigned approved provider | Bondhon: request, message thread, and (owner only) grants and audit; provider gets no grants/audit |
| `POST /api/care-requests/:id/messages` | Owner or assigned provider; `followUpRequestSchema` + retry key | Bondhon: follow-up persists only while the request permission allows replies and is unexpired/unrevoked; stale revision returns 409 |
| `POST /api/care-requests/:id/revoke` | Owner; UUID, no body | Bondhon: revokes the request permission so later provider reads/writes fail; cannot recall content already viewed |
| `POST /api/care-requests/:id/shonket-revoke` | Owner; UUID, no body | Shonket: revokes the 30-day request permission; idempotent; cannot recall content already viewed |

Mother explicitly chooses recipient, message, purpose, exact record fields and finite consent expiry, reviews them, then sends. A grant is one resource with a typed field allowlist. No `all_records`, raw document, diary or AI scope exists in v1. A request can contain zero grant IDs when only its mother-approved message is sent. Grant IDs must belong to that mother and recipient, be active, and have matching purposes; the request grant join enforces integrity. Expired/revoked grants must not be replaced by copied snapshots.

The server creates the assignment only to an active approved simulated provider selected by the mother, records submitted status/event, and verifies queue persistence before the delivered event in the same transaction. Assignment alone is not acknowledgement. Delivered receipt, acknowledgement actor/assignment and response-message existence are validated in a locked transaction; arbitrary PATCH/event insertion is unavailable. Confirmed pre-write validation/authorization rejection may say **Not sent**. Network loss, invalid persistence responses or unknown 5xx mean **Submission unconfirmed**: preserve draft/key and reconcile by identical retry.

All care results use v1 success/error envelopes, `private, no-store` and
`Referrer-Policy: no-referrer`. Errors: 400 invalid input, 401 missing session,
403 role/Origin denial, 404 unavailable or foreign resource, 409 account/revision/
retry conflict, 503 unavailable/unconfirmed. Care POSTs require exact configured
Origin. Creates, acknowledge/respond/close require `Idempotency-Key: <UUID>`;
revoke has no body and retains its first timestamp. `X-Prohor-Account` optionally
detects stale account drafts; it grants no access. IDs are UUIDs. Provider/events
lists accept `limit=1..50` (default 20) and the previous opaque `cursor`; other
care routes reject all query keys, and duplicate keys are rejected. Retry
payloads are compared to immutable original rows; changed target/payload/revision
returns 409. Provider replays recheck current assignment and grants. Closing a
request withdraws message-only access; revoking any attached grant blocks future
provider list/read/actions. The owner can still reconcile the original request.

The old `{message,method}` care form remains a non-sending UI prototype and must
not be connected as the new submission form. Samin adds explicit recipient,
purpose, exact grant review, retained retry key, status and revocation UI after
reviewed backend adoption. See [care handoff](CARE_BACKEND_REVIEW.md) for examples,
SQL dependencies, simulated provider administration and pending acceptance.

`SupportRequest` is the owner/internal model. `ProviderRequestSummary` returns only request ID, timestamps, revision, status, simulated mode, communication method and the explicitly submitted message. `ProviderRequest` adds typed `consentedRecords` containing only exact selected fields; neither includes `ownerUserId` or grant IDs. `sharedRecordProjectionSchema` rejects unknown fields and unsafe provenance payloads. Event history returns `SupportRequestEventSummary`, excluding actor UUIDs and internal receipt/assignment evidence. The server still verifies each returned field against active grants. Sharing only `provenance` returns source/verification/time labels, never raw source notes or file references. No full health objects are embedded by default. See the [authorization algorithm](security.md#consent-and-provider-access-algorithm).


## Proposed request field dictionary

These are schema definitions; care and Shusthota now have local handlers as documented above,
while other private health/report handlers remain proposals. Except fields
explicitly marked optional/defaulted, listed fields are required even when nullable.
Unknown keys are rejected. Open the linked domain source before adopting a proposal.

| Existing validator / source | Exact request fields and validation summary |
| --- | --- |
| `createPregnancyRequestSchema` — [health.ts](../../src/lib/contracts/health.ts) | `estimatedDueDate:date|null`, `lastMenstrualPeriodDate:date|null`, `label:string(1–100)` |
| `createBabyRequestSchema` — health | `pregnancyId:UUID|null`, `label:string(1–100)`, `birthDate:date|null`; same-owner link checked server-side |
| `createObservationRequestSchema` — health | `destination` maternal/baby union, matching `measurement:{kind,value,unit}`, `observedAt:offset timestamp`, `sourceNote:string(1–500)|null`; no owner/provenance/clinician fields accepted |
| `createMaternalConditionRequestSchema` / `createSymptomNoteRequestSchema` — health | Condition: `pregnancyId:UUID|null,label:string(1–300),documentedAt:timestamp,sourceNote:string(1–500)|null`; note: `pregnancyId:UUID|null,note:string(1–2000),occurredAt:timestamp` |
| `createWellnessEntryRequestSchema` — [wellness.ts](../../src/lib/contracts/wellness.ts) | `occurredAt:timestamp`, nullable `mood:comfortable/mixed/difficult/prefer_not_to_say`, nullable `energy:low/medium/high/prefer_not_to_say`, nullable `activityNote/restNote:string(1–1000)`; at least one voluntary field non-null |
| `createDiaryEntryRequestSchema` — wellness | `text:string(1–10000),occurredAt:timestamp`; server `privacy:owner_only`; never a shareable resource |
| Shusthota P1 schemas — [shusthota-p1.ts](../../src/lib/contracts/shusthota-p1.ts) | Hydration: `amountMl:1–5000,occurredAt,retryKey`; habit: `label:1–60,icon,retryKey`; habit events: completed/undo with same-owner completion reference/archive; activity preferences: allowlisted optional values, unique, `none` alone; all P1 saves are synthetic-only and append-only |
| `bartaRequestSchema` — [barta.ts](../../src/lib/contracts/barta.ts) | `question:string(1–1200),language:bn/en`, `retention` defaults to `{mode:ephemeral}`; saved mode requires `conversationId:UUID|null,confirmed:true` |
| `createDocumentRequestSchema` — [bujhi.ts](../../src/lib/contracts/bujhi.ts) | `format:prohor-synthetic-lab-v1`, `contentType:application/pdf`, integer `byteSize:1..5242880`, `syntheticConfirmed:true`; actual uploaded bytes must also be checked |
| `startExtractionRequestSchema` — Bujhi | `documentId:UUID`; owner, actual upload and approved template checks required |
| `reviewExtractionRequestSchema` — Bujhi | Positive `expectedExtractionRevision`, maternal/baby `destination`, 1–100 unique field `decisions`, `reviewedByMother:true`; decisions have `extractedFieldId`, `decision:rejected` or `accepted/corrected` + supported `measurement` + `observedAt` |
| `commitDocumentReviewRequestSchema` — Bujhi | `reviewId:UUID,expectedReviewRevision:positive integer,confirmSave:true`; no second values/destination payload |
| `saveAppointmentRequestSchema` — [poth.ts](../../src/lib/contracts/poth.ts) | `facilityId:UUID|null,facilityLabel:string(1–300),visitDate:date,visitTimeNote:string(1–100)|null,source:self_recorded`; never implies booking |
| `createConsentGrantRequestSchema` — [bondhon.ts](../../src/lib/contracts/bondhon.ts) | `granteeUserId:UUID`, typed `record` + exact field allowlist, `purpose:string(1–300)`, `startsAt/expiresAt:timestamps` with finite ordered expiry, `reviewConfirmed:true`; server rejects self/foreign/inactive grants |
| `createSupportRequestRequestSchema` — Bondhon | `recipientUserId:UUID,message:string(1–1000),method:text/aac/call,purpose:string(1–300),consentGrantIds:unique UUID[](0..20),reviewConfirmed:true` |
| Provider action schemas — Bondhon | Acknowledge/close: `expectedRevision:positive integer`; respond adds `message:string(1–2000)`; current actor, assignment, state and evidence are server-verified |

All future resource paths with `:id` require a UUID; no arbitrary path ID grants
access. Observation `value` is a decimal string (or a note string for note kind),
not a JavaScript number. Supported exact kind/unit/destination unions remain in
`health.ts`; no dictionary is changed or clinically approved in this step.
Knowledge/citation sources and Bujhi raw fields/confidence/uncertainty/locators
remain explicit response schemas. Provider projections and consent share keys
reuse `sharing.ts`; never return full owner records by casting them to a DTO.

## Supporting authentication routes outside /api

These routes are already implemented platform plumbing, not new domain APIs.
Their inputs/response redirects remain as implemented; [Auth details](../AUTHENTICATION.md)
and `src/lib/auth/validation.ts` are authoritative. They require the configured
Origin on POST, use public-key SSR cookies and never accept a provider role.

| Route | Input / actual result | Owner / dependencies |
| --- | --- | --- |
| `POST /auth/sign-up` | Strict `email,password,next?`; signup password 12–128; 200 generic `check-email` or safe `redirectTo`; 400 validation/registration, 403 Origin, 401/503 profile/Auth failure | Omor + Apurbo; Auth + mother provisioning, confirmation, own profile |
| `POST /auth/sign-in` | Strict `email,password,next?`; password 1–128; 200 safe `redirectTo`, generic 400 auth/input, 403 Origin, 401/503 profile/Auth failure | Omor + Apurbo; Auth + profile validation |
| `POST /auth/email-link` | Strict `email,next?`; no implicit account creation; 200 generic `check-email`, 400/403/503 failures | Omor + Apurbo; Auth email delivery/PKCE |
| `POST /auth/sign-out` | Current cookie session; successful Auth termination -> fixed 303 sign-in redirect; 403/503 on failure | Omor; no GET mutation; current-device scope |
| `GET /auth/callback` | PKCE code or supported token-hash type; verifies through Auth before safe role-aware 307 destination; invalid link -> sign-in recovery; bad config -> 503 | Omor; confirmation, SSR cookies, safe path + trusted role |

Auth POST success/error codes are the existing hyphenated `{code}` / `redirectTo`
shapes, not forced onto v1 here. Email <=254; strings are normalized/validated by
the existing Auth schemas; redirect input <=2048 and sanitized again server-side.

## Review gates and unresolved decisions

| Decision | State / responsible reviewers |
| --- | --- |
| Keep current paths/payloads and legacy profile compatibility | Source-verified baseline; no renames/removals performed |
| Barta public language/context integration | Limited — Iftee + Omor; bundled corpus and ephemeral UI integrated. Clinical review, persistent conversation backend and production AI controls remain Needs Review |
| Replace health stub with mother/baby list; add writes and complete CRUD/list coverage | Needs Review — Ifty + Omor; schemas/clinical dictionaries, parent authorization and migrations not approved by this document |
| Report route family, supported fixture and upload/extraction/review engine boundary | Needs Review — Iftee + Ifty + Omor; neither documents/extract nor reports/extract exists |
| Care submission, provider queue/projections/status actions | Needs Review — Omor + Samin; assignment/consent/evidence/audit/idempotency dependencies must exist before success |
| Exact consent scope/purpose/expiry and provider credential approval policy | Needs Review — Omor + affected owners; no diary/AI/raw-report default sharing |
| Retire old access-preferences GET/PUT proposals or legacy auth/me path | Needs Review — Omor + Apurbo; no duplicate endpoints added |
| Expand account schema for homepage-only font/compact density | Needs Review — Apurbo + Omor; existing ten-field schema/local storage preserved |
| Rate limits, Retry-After, receipt retention, pagination cursor signing and real-data retention/deletion | Needs Review — Omor + owners; shapes are not implemented infrastructure |

Approval requires a real reviewer/date/affected version/files and decision in
[team-contracts.md](team-contracts.md). No owner signatures, clinical sources,
provider acknowledgements or source manifests have been invented. Future breaking
changes update schema, document, caller and integration tests together; review a
version change rather than silently changing a working route.

## Verification and adoption

- Contract tests verify strict valid/invalid payloads, metadata/envelope shapes,
  current-vs-proposed separation and filesystem route coverage. Every operation
  in the type map must be present in this document.
- An HTTP check exercises all eight current method/path pairs against the local
  app with Supabase explicitly disabled and validates actual status/response shapes.
  It also checks stub rejection paths and no-store behavior. This does not prove
  successful database/Auth operation or live RLS.
- Existing domain tests cover unit/provenance, mother/baby destinations, raw OCR
  uncertainty/review boundaries, consent allowlists, diary privacy and provider
  transitions. These are structural checks, not clinical or deployment validation.
- Actual Supabase Auth/RLS, private Storage, RAG/extraction, queue delivery, current
  consent/revocation and concurrency need owner-recorded integration evidence.
  None is claimed completed merely because TypeScript compiles or a schema exists.

```powershell
npm.cmd run test:contracts
npm.cmd run test:auth -- --grep 'centralized schemas'
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

See [Step 14 verification](../qa/DAY2_CODE_REVIEW.md#step-14-contract-verification-historical-evidence) for actual PASS/FAIL/NOT RUN
results and the exact changed-file list. No feature route, UI, database table,
production migration or deployed resource is introduced by this contract step.

## 18 November care continuation — hosted backend activated

[care-backend-v1](CARE_BACKEND_REVIEW.md) supplies isolated SQL transactions and
`src/lib/care` adapters using the existing Bondhon validators. Its new
SQL/adapter tests are implementation evidence in disposable PostgreSQL with
injected identity. Ten local HTTP operations now import the adapter and the
current catalog records the deliberate replacement of the 501 care stub. Forward
SQL is now applied and targeted hosted Auth/database/HTTP checks passed. The
connected frontend remains unfinished. The current consent section above
supersedes earlier candidate documents saying the SQL is unapplied. Application
publication, shared preview, complete UI acceptance and a merged handoff SHA
remain pending. No clinical validation or real-provider delivery is claimed.
