# Bujhi QA evidence — which logs are current

Read this before quoting any Bujhi test count. Logs in this tree are
historical records of local runs; they are kept as-is (not edited, not
deleted), so this README is the map.

## Current evidence: `branch-integration/`

- `unit-current-main.log` — **1,214 tests, 1,214 pass, 0 fail**
- `focused.log` — **151 tests, 151 pass, 0 fail**
- `report-browser.log` — PASS, critical quality 37
- `kit-browser.log` — PASS, 42 kit checks

**Quote 1,214 / 151.** A handover claim of 1,218 / 159 is **not** supported
by any log in this repository; unless newer logs are committed, 1,218/159
must not be quoted to judges, in slides, or in the pitch.

Caveats that stay attached to these numbers:

- These are local runs (paths in `lint.log` show a Windows laptop), not CI
  artifacts, and the log tails carry no commit SHA — they prove a run at
  some commit, not the deployed build. The deployed-build proof is
  `/api/version` + a green CI run on that SHA (see
  `../../DEPLOYMENT_ROLLBACK_RUNBOOK.md`).
- `lint.log` in this folder shows 1 warning (0 errors):
  `react-hooks/exhaustive-deps` in `LookingBack.tsx`. "Lint clean" is not
  an accurate claim; "lint: 0 errors, 1 warning" is.
- `build-generated-types-failure.log` in this same folder is a **failed**
  run kept for the record. It is superseded by `build.log`, but a reader
  who finds it first should land here: it does not describe the current
  build.

## Superseded / historical (do not quote as current)

Every other directory here — `acceptance/`, `accuracy-sprint/`,
`critical-quality/`, `document-correction/`, `explainer/`,
`extraction-repair/`, `final-ux/`, `finishing/`, `kit-foundation/`,
`kit-simple/`, `phase1/`, `phase2-closeout/`, `phase2b/`,
`phase2c-regression/`, `phase2c/`, `refinement/`, `screens/`,
`vercel-ocr-repair/` — records an earlier stage of the work. Some contain
failing logs (e.g. `critical-quality/focused-final.log` ends in an
assertion diff; `critical-quality/unit.log` is a failed command). Those
failures were real at the time and are superseded by `branch-integration/`;
they are retained for audit trail, not as current status.

## Rule going forward

New evidence goes in a new dated folder with the commit SHA in the log or
filename, and this README's "current" pointer moves. Never edit an old log
to make it pass, and never quote a count no committed log supports.
