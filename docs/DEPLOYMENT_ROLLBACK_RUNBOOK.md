# Deployment & rollback runbook (1 page)

Production: Vercel project serving https://prohor-main.vercel.app ·
Database: Supabase project `prahor-mvp` · Repo: `iamomor/prohor-main`.
Owner runs merges, deploys and migrations. This page is the whole procedure;
if a step cannot be done, say so — do not improvise around it.

## 0. Freeze first

Before judging/demoing: stop merging to `main`. Record the frozen commit
(full SHA from GitHub → `main` → latest commit) and the time.
Frozen baseline recorded for this runbook: `main` at `60b2084`
(short SHA; confirm the full SHA on GitHub and via `/api/version` before
quoting it — if `main` has moved, this line is stale and the freeze
restarts). Every claim,
screenshot and test result after that must quote that SHA. If `main` moves,
the freeze restarts and live checks are re-run — a validation of an older
build proves nothing about the new one.

## 1. Verify what is actually deployed

1. Open `https://prohor-main.vercel.app/api/version`.
   Expect `{"service":"prohor","commit":"<full SHA>","branch":"main",
   "environment":"production", ...}`.
2. Compare `commit` character-for-character with the frozen GitHub `main`
   SHA. Equal → production is the frozen build. Not equal → production is
   an older/newer build; do not demo until §2 resolves it.
3. `"commit":"unknown"` means the deployment was not built by Vercel's git
   integration (or the endpoint predates this runbook) — fall back to
   Vercel dashboard → Deployments → production deployment → commit, and
   screenshot it.
4. Note Vercel's free-tier daily deployment limit: if deploys are queued or
   refused, that is the likely cause; wait or promote an existing
   deployment (§2) instead of pushing more commits.

## 2. Rollback / promote (code only)

Vercel keeps every previous deployment; rollback is promoting an older one,
not rebuilding:

1. Vercel dashboard → project → **Deployments**.
2. Find the last known-good **production** deployment (check its commit SHA
   against the freeze record; preview deployments are not production).
3. `…` menu → **Promote to Production** (label may read "Rollback" on the
   current production deployment). Confirm.
4. Re-open `/api/version` and confirm `commit` is now the known-good SHA.
5. Run the smoke checklist (§4). Tell the team which SHA is live and why.

Rolling forward again is the same steps, promoting the newer deployment.
Never force-push `main` to "undo" a release during judging.

## 3. Migrations: order and irreversibility

- Code rollback does **not** undo schema. There are no down-migrations;
  a bad migration's recovery is a forward fix migration or a database
  restore, both owner decisions with a backup first.
- Order of operations for any release: (1) owner runs new migrations on
  `prahor-mvp` in filename order, (2) verify with
  `docs/MIGRATION_VERIFICATION.md`, (3) merge/deploy code, (4) verify
  `/api/version`, (5) smoke checklist. Code that expects a table/RPC that
  is not applied yet fails live even with green CI.
- Because old code may briefly run against new schema during promotion,
  migrations must stay backward-compatible with the previous deployment
  (additive tables/columns/RPCs; no renames/drops in the same release).
- Duplicate migration timestamps exist (six pairs, 84 files total) — see
  `MIGRATION_VERIFICATION.md` §3 before trusting history output.
- Backup/PITR status of `prahor-mvp`: **not verified from this repo** —
  no backup/PITR claim is made here. Owner: check Supabase dashboard →
  `prahor-mvp` → Database → Backups before judging and record the plan,
  last backup time and PITR window here: ____________ (until filled,
  assume no restore point beyond what the dashboard shows).

## 4. Smoke checklist (after every deploy/rollback, ~5 minutes)

- [ ] `/api/version` commit = intended SHA, `environment":"production"`
- [ ] Signed-out `/app` redirects to sign-in, no data shown
- [ ] Mother demo sign-in works; dashboard loads (no stuck skeletons)
- [ ] Bujhi: open reports/library; Jibonrekha: open journey
- [ ] Bondhon: open requests; Shonket: safety card loads; 999 button present
- [ ] Barta: one known dataset question answers with source shown
- [ ] Doctor demo sign-in works; provider workspace/queue loads
- [ ] No console errors on the above; note anything broken with the SHA

Record: date/time (Asia/Dhaka), SHA, who ran it, pass/fail per line.
A failed line is reported as failed — not retried silently until it passes.
