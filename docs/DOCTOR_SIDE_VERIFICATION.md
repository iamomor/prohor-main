# Doctor-side code verification (Bondhon respond / revoke-closure)

Scope: text-only code read of `main` at `26b819a`. No code was run; the
live doctor round trip remains a manual rehearsal
(`DEMO_ACCOUNT_PREP.md` §2). This doc records what the code does, what
tests cover, and the gaps — so the live test knows what to prove.

## Paths verified

Routes are thin wrappers over one handler (`src/lib/care/handlers.ts`,
`handleCare`), which enforces, in order: method, same-origin POST, UUID
resource id, UUID `Idempotency-Key` for retryable writes, confirmed
identity, role gate, `X-Prohor-Account` match, bounded JSON, no stray
query params, then a database RPC, then response-schema validation of the
RPC result before anything is returned as success. Notifications fire only
after the write is confirmed, and a notification failure never fails the
care action.

- **Respond** — `POST /api/provider/requests/:id/respond`
  (`src/app/api/provider/requests/[id]/respond/route.ts` →
  operation `respond`). Provider-role only; body validated by
  `providerRespondRequestSchema` (message + expected revision); RPC
  `mvp_care_respond`; success is only returned if the RPC result parses as
  a provider request with the same id and `status:"responded"`. Stale
  revision / replay mismatch → 409; not the assigned provider → RPC 42501
  → 403 (or `{denied:true}` → 404, reason never revealed).
- **Acknowledge** — same shape, RPC `mvp_care_acknowledge`, result status
  must be `acknowledged`/`responded`. (Follow-up messages from a provider
  additionally require acknowledged/responded state in
  `mvp_care_follow_up`.)
- **Revoke (mother stops sharing)** — `POST /api/care-requests/:id/revoke`
  (operation `revoke-request`, mother-membership only, no body accepted).
  RPC `mvp_care_revoke_request` (latest definition:
  `20261224080000_bondhon_final_qa.sql`): closes the request if not already
  closed, revokes linked consent grants and the request permission, writes
  a `request.permission_revoked` audit row. Response must parse as the
  mother's own detail view.
- **Close (either participant)** — `POST /api/care-requests/:id/close`
  (operation `close`, idempotency-key required). RPC `mvp_care_close`;
  provider-side success requires `status:"closed"` **and**
  `consentedRecords` empty — i.e. closure really drops record access, it
  is not just a label.
- **Doctor-onboarding queue gating** (admin-existing): verified separately;
  see `DEMO_ACCOUNT_PREP.md` §3. `ADMIN_EMAILS` alone grants nothing; RPCs
  re-check `public.prohor_admins`; self-review blocked in route and RPC.
  No bug found; no fix staged.

## Test coverage found

- `tests/database/bondhon-coordination.test.mjs` (32 tests, DB-level):
  pending/revoked providers cannot read/acknowledge/respond/close;
  foreign provider respond succeeds only where assignment allows;
  respond after revoke is rejected; revoke is idempotent and audited;
  Shonket revoke immediately blocks provider list/open/acknowledge/events
  and a later `mvp_care_respond` returns `{denied:true}`; anonymous and
  provider callers cannot revoke. This is strong coverage of the RPC
  layer — the layer that actually authorizes.
- Contract registry (`src/lib/contracts/current-api.ts`) pins request/
  response schemas for respond/revoke/close; the contracts spec fails if a
  route exists without a registry entry.
- `tests/unit/bondhon-doctor-onboarding.test.mjs` covers onboarding
  validation/status/admin-email parsing.

## Gaps / watch items (no clear bug; nothing staged)

1. **No live doctor session has exercised this on the current build.**
   Mother-side send/revoke passed live on 2026-12-24/25; doctor respond
   and doctor-side closure confirmation are still BLOCKED on manual
   doctor sign-in. Code + DB tests are not a substitute.
2. **Provider gate uses active role, mother gate uses membership.**
   `handleCare` requires `role === "provider"` for provider operations,
   while mother operations accept approved mother membership under any
   active role. A multi-role account (mother + approved provider) must be
   in the provider workspace/active role to respond; if the UI ever calls
   respond while active role is mother, it gets an honest 403. Verify in
   the live rehearsal with the actual demo doctor account.
3. **`close` has no handler-level role gate** (neither provider nor mother
   set): any confirmed account may attempt it, and authorization rests
   entirely on `mvp_care_close` participant checks (covered by DB tests:
   non-participants rejected). A supporter/member who somehow passed the
   RPC would then fail the response-schema branch and receive 503 rather
   than a false success — fail-closed, but worth knowing.
4. **Applied-state dependency:** revoke behaviour above is the
   `20261224080000_bondhon_final_qa.sql` definition. If that migration is
   not applied on `prahor-mvp`, live behaviour is the older definition.
   Confirm via `MIGRATION_VERIFICATION.md` (duplicate-timestamp pair —
   history alone cannot prove it; the live revoke-closes-grants behaviour
   in the rehearsal is the proof).
5. **Notifications are best-effort by design** (swallowed errors after a
   confirmed write). Do not claim push/SMS delivery to judges without a
   real received message; the in-app state is the source of truth.
