# PROHOR V2 final integration

## Release decision

**Hold production release.** The local V2 workspace compiled and the disposable database and financial checks passed. An isolated synthetic judging demo can use the verified slices and historical browser evidence in the [demo scripts](PROHOR_FINAL_DEMO_SCRIPT.md). The live site currently serves a different revision and lacks the V2 simulator and Gift routes. Release requires a reconciled candidate, a confirmed migration ledger, repeated production-browser runs, and hosted Auth and authorization proof.

## Candidate and actual changes

Windows, Node 24.17.0, Next.js 16.4.6, React 19.3.1, PGlite 0.5.16. The working tree began on local `main` at `6c6f337e36c3be951773d5f2a5e2182576849d2a` with 66 status entries and an empty staging area. The live Vercel production version and observed remote main at inspection were both `4a8fd5859a44ac99f0205f4f12e5253e8dc8ae47`. The workspace commit is its ancestor. The remote has no observed `develop` head, so branch and PR target must be confirmed for the release candidate.

The candidate includes the Task 01–11 work in the existing dirty tree, including the single pricing section, membership, organizer, invitations, consultation simulation, templates, gifting planner and financial simulation. The baseline file list is in `candidate-files.txt` in the local evidence folder. Untracked SQL, routes, features, and test files are essential to the candidate review. The upstream changes overlap `src/components/marketing/Homepage.tsx`, `src/components/marketing/HomepageUpgrade.tsx`, and `src/features/auth/EmailSignIn.tsx`. Reconcile the homepage and auth changes explicitly on the approved candidate. There is also a new upstream migration collision described below.

Task 12 documentation additions are `docs/PROHOR_FINAL_INTEGRATION_REPORT.md`, `docs/PROHOR_FINAL_ACCEPTANCE_MATRIX.md`, `docs/PROHOR_DEPLOYMENT_RUNBOOK.md`, `docs/PROHOR_JUDGING_EVIDENCE.md`, and `docs/PROHOR_FINAL_DEMO_SCRIPT.md`. The current rollout target and environment variable names are documented in the [deployment runbook](PROHOR_DEPLOYMENT_RUNBOOK.md).

## Verification by environment

| Environment | Result |
| --- | --- |
| Candidate build | **PASS** · `npm.cmd run build` and `npm.cmd run typecheck`, then `git diff --check` and lockfile-installed dependency spot check. Next generated 102 static pages in this build, and listed the V2 routes. Build ID `iea98yr4x2L1Codwfs8M-`. Test env pointed at loopback fixture values. |
| Targeted lint | **PASS** · ESLint on modified application TypeScript and untracked V2 source/tests. |
| Disposable SQL and selected unit tests | **PASS** · 133 checks in a serial rerun, including membership, organizer, invitation and template migrations, reviewed report commit, Bondhon coordination and consent, and projection calculations. The first parallel attempt failed with six Node worker out-of-memory errors while the build ran. |
| Module and privacy tests | **PASS** · 382 checks in a separate serial invocation for Adapt, Barta, Shusthota, Shonket, Poth and privacy guard tests. The two runs overlap on Shonket emergency cases. |
| Production browser | **BLOCKED** · Windows execution policy rejected both invocations of the repository's `npm start` script before process creation, with `CreateProcess … rejected: blocked by policy`. The requested origin was `127.0.0.1:3105` and the same loopback environment specified for build. No production browser run could start. |
| Hosted public probes | **PASS** for the baseline probes only. Homepage 200, V2 simulator and Gift of Care 404, signed-out Poth 307. See the live [version endpoint](https://prohor-main.vercel.app/api/version). |
| Hosted Auth, authorization and independent PostgreSQL connections | **BLOCKED** · No verified linked target, ledger access or authorized synthetic sessions. The test environment uses an isolated PGlite process and an HTTP Auth fixture. No successful real sign-in, refresh, switch, restricted provider replay, or independent Postgres race is claimed. |
| Manual screen reader | **NOT RUN** · No active test screen reader was available. Existing axe evidence is scoped; manual reading, keyboard sequence and recovery should be checked on the frozen candidate. |

## Reliability and security

**Poth asset stall.** Re-read the earlier browser trace. The Poth document and organizer list initially returned 200, and both organizer POSTs returned 200. After reload the document returned 200 and `main-app.js` ended in the trace without a completed HTTP response. No organizer GET followed. The worker code excludes `/_next/` assets and private routes from its cache interception. The trace does not establish why the client asset stalled or rule out other caches or application/runtime effects. The earlier successful development run remains evidence of conditional acceptance. Three consecutive production-browser passes are outstanding.

**Sign-in redirect.** The earlier prepaid-account attempt redirected to `/sign-in?next=%2Fapp%2Faccount&status=session-required`. That return path matches the proxy's failed session gate. The mother workspace layout uses a different return path. Verify the actual cookie lifecycle, Claims/Auth response and redirect headers on recurrence using a synthetic fixture and redacted logs. The stored evidence does not show which session condition failed.

**Authorization and clinical safety.** Disposable checks ran under per-user application roles. They cover owner reads and writes, other-account denials, selected record provenance, request-only permissions, direct table access, revocation, expiry, and unapproved provider boundaries. Reviewed Bujhi hemoglobin can enter a scoped handoff in SQL when explicitly selected. The complete browser sequence through the account timeline, doctor receipt and withdrawal remains unverified. Shonket tests include access to 999 without waiting for network or sign-in, and no unverified delivery acknowledgement. These results support application behavior only. See the [acceptance matrix](PROHOR_FINAL_ACCEPTANCE_MATRIX.md) for module limits.

**Secret handling.** A path-only scan of changed and untracked source, test and SQL files returned no matches for common literal credential patterns, raw-token console logging or unsafe HTML insertion. This was a scoped scan. Local environment values were excluded from evidence and logs. Raw browser traces are withheld from the offline package because they may contain synthetic credentials or private fields.

## Migration and hosted checkpoints

The [deployment runbook](PROHOR_DEPLOYMENT_RUNBOOK.md) records all six local duplicate version groups and the extra collision introduced by the observed remote changes. It includes dependency order, privilege review, planned ledger/object checks, backup and rollout gates. The relevant chain passed in disposable PGlite. Actual migration application, drift, ledger classification, exact forward SQL, and backup readiness are **BLOCKED** until the target can be independently verified. The workspace, remote refs and hosted database were left unmodified by release operations.

## Business and evidence

Each default CSV has 36 rows and matches the Task 11 file byte for byte. Independently aggregating CSV rows reproduced years 1–3 and the ending cash figures below, with channel revenue reconciliation across all 36 months. Optimistic operating and cash break-even are months 9 and 13. The two other presets stay below break-even through month 36.

| Scenario | Yr 1 BDT | Yr 2 BDT | Yr 3 BDT | Ending cash BDT |
| --- | ---: | ---: | ---: | ---: |
| Conservative | 90,131 | 113,443 | 119,302 | −3,352,649 |
| Base | 462,072 | 816,261 | 964,166 | −2,257,288 |
| Optimistic | 1,597,878 | 3,288,731 | 4,211,503 | 2,385,188 |

Figures are illustrative. See the [financial model](BUSINESS_FINANCIAL_MODEL.md), [market and demand plan](BUSINESS_MARKET_VALIDATION.md), and [future funding prerequisites](GIFT_OF_CARE_ROADMAP.md). The [judging evidence index](PROHOR_JUDGING_EVIDENCE.md) links the local test outputs, CSVs and fallback material.
