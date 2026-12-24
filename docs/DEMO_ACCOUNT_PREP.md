# Demo account preparation

No passwords in this document, in chat, or in screenshots. Sign in manually
or through the secure credential entry at demo time. Verify every account
below on the **frozen** build (see `DEPLOYMENT_ROLLBACK_RUNBOOK.md` §0–1)
before judging; an account that worked on an older build is not verified.

Roles that exist in code (`src/lib/auth/access.ts`): `mother`, `provider`,
`supporter`, `member`. There is **no admin role and no admin workspace** —
do not promise one. Workspaces: mother `/app`, provider `/provider`,
supporter `/supporter`, member/new accounts `/account`.

## 1. Mother (primary demo)

- [ ] Demo mother account signs in, lands in `/app`, dashboard loads.
- [ ] Her user ID is in Vercel env `PROHOR_DEMO_ACCOUNT_IDS` (names only —
      check presence in Vercel settings; never paste values anywhere).
      This allowlist gates `POST /api/demo/seed` and demo-only behaviour
      (`src/lib/demo-accounts.ts`); without it, seeding is refused.
- [ ] Seed/showcase data present (pregnancy journey, reports) or seeded via
      the in-app confirm flow; synthetic data only, labelled as demo.
- [ ] Bondhon recipient list shows the demo doctor; a TEST request can be
      sent and later closed/revoked (history record remains — expected).

## 2. Doctor / provider

- [ ] Demo doctor account signs in, lands in `/provider`, request queue
      loads. This sign-in is manual — there is no role switcher; sign out
      of mother first (or use a separate browser profile).
- [ ] Doctor is **approved**, not pending: approval is what puts a doctor in
      mothers' Bondhon recipient list. A pending application
      ("Join as a doctor") cannot receive requests — that is correct
      behaviour, not a bug.
- [ ] Round trip rehearsed: mother sends TEST request → doctor acknowledges
      → doctor responds → mother sees reply → mother revokes/closes →
      doctor confirms access closed. (Code paths verified in
      `DOCTOR_SIDE_VERIFICATION.md`; the live round trip still needs this
      manual rehearsal on the frozen build.)

## 3. "Admin" — what actually exists (say exactly this)

There is no admin account/workspace. What exists is an owner-gated
**doctor-onboarding approval queue**:

- `ADMIN_EMAILS` (Vercel env, server-only) marks the owner's email for the
  bootstrap notice only. It grants nothing by itself.
- Real authorization is the `public.prohor_admins` table: queue
  (`GET /api/doctor-onboarding/queue`) and review
  (`POST /api/doctor-onboarding/review`) call RPCs that re-check
  `prohor_admins` in the database; non-admins get 403 from the RPC, and
  self-review is blocked in both the route and the RPC.
- Prep: owner confirms (a) migration `20261224100000_doctor_onboarding.sql`
  applied on `prahor-mvp`, (b) their account row inserted into
  `prohor_admins` (the one insert shown in that migration — owner runs it),
  (c) `ADMIN_EMAILS` set in Vercel to that same real email (not a test/demo
  account), (d) signed in as owner, the queue opens; signed in as mother,
  it does not.
- If the queue answers `admin_not_registered`, step (b) is missing; if
  `migration_pending`, step (a) is missing. Both messages are honest
  diagnostics, not demo failures to hide.

## 4. Unauthorized (negative demo)

- [ ] Signed out: `/app`, `/provider`, `/supporter`, `/account` redirect to
      sign-in; no profile/record data in page or API responses.
- [ ] Signed in as mother: provider/supporter workspaces and the
      doctor-onboarding queue are refused.
- [ ] A second mother's records are never visible to the demo mother.

## 5. Env names to confirm present in Vercel (names only, never values)

`ADMIN_EMAILS`, `PROHOR_DEMO_ACCOUNT_IDS` (and `PROHOR_DEMO_PROVIDER_IDS`
if used), Supabase URL/anon key, plus AI/notification keys for any feature
being claimed live (Barta answers, push/SMS). A feature whose keys are
absent must be presented as not configured, not demoed around. SMS/push in
particular: claim only if a real test message was received on a real phone.
