# Two-to-three-minute PROHOR judging demo

1. Open the existing landing page's Plans section. Show the six proposed prices, Free access principles, and terms for the two prepaid passes.
2. Open local `/business-scenario`. Select each preset and show annual earned revenue and cash separately. Show base-case losses and the optimistic break-even months. Describe assumptions and limit claims to the model.
3. In the month 36 breakdown, show Doctor Pro earned revenue, Gift of Care funding receipts versus recognized gift revenue, and fixed, free-user and other variable costs. Increase subsidy participation and apply. Read the variation in costs, operating result and cash, then download the 36-month CSV.
4. Open the [market methodology](BUSINESS_MARKET_VALIDATION.md). Explain the distinction between births, reachable service users and validated demand. Close on what the Bangladesh pilot and NRB interviews would test.

| Criterion | Evidence to show | Limitation |
| --- | --- | --- |
| Innovation, 20 | Poth Plus organizer, Care Benefits modeling and accessible workflows | Subsidies remain proposed |
| Technical implementation, 20 | Reconciliation tests, deterministic engine, localized simulator and CSV | Hosted verification remains open |
| Business and global readiness, 20 | Six unchanged proposed plans, three scenarios, earned revenue versus cash, as well as market and payment plans | Commercial premises remain unvalidated |
| Impact and ethics, 20 | Free critical functions, patient consent, owner isolation and synthetic demonstrations | Local tests do not certify accessibility or clinical outcomes |
| Scalability and NRB, 10 | Cost sensitivity and public Gift of Care preview | International merchant eligibility and partner capacity remain pending |
| Presentation, 10 | Saved simulator screens, screenshots and matching CSV | Evidence is local working-tree output, not a frozen deployment |

## Task 11 file inventory

Created [projection.ts](../src/lib/business/projection.ts), [BusinessSimulator.tsx](../src/features/business/BusinessSimulator.tsx), [business-scenario/page.tsx](../src/app/business-scenario/page.tsx), [business-projection.test.mjs](../tests/unit/business-projection.test.mjs), and [business-simulator.browser.mjs](../tests/business-simulator.browser.mjs). The other new documents are [BUSINESS_MODEL_V2.md](BUSINESS_MODEL_V2.md), [BUSINESS_FINANCIAL_MODEL.md](BUSINESS_FINANCIAL_MODEL.md) and [BUSINESS_MARKET_VALIDATION.md](BUSINESS_MARKET_VALIDATION.md).

Updated [membership-dashboard.browser.mjs](../tests/membership-dashboard.browser.mjs), including failure tracing and stronger visit ownership and persistence assertions, plus [POTH_V2_RUNBOOK.md](POTH_V2_RUNBOOK.md) and [HACKATHON_EVIDENCE_CHECKLIST.md](HACKATHON_EVIDENCE_CHECKLIST.md).

## Verification record

Local working tree on `main` at `6c6f337e36c3be951773d5f2a5e2182576849d2a`, Windows, Node 24.17.0. The production webpack build, standalone typecheck, targeted ESLint and `git diff --check` passed. The selected Node suite passed 100 checks, including nine financial model tests and three Poth organizer database tests. An initial build conflicted with generated development type files. Running the production build after stopping the development server resolved it.

The simulator browser suite passed on local webpack development with Chromium, seven viewport widths, actual 200% zoom, CSV download, English and Bangla, and scoped axe across three themes and two contrast settings. Dashboard verification used synthetic accounts and disposable PGlite. The checkpoint run passed, and the final rerun stopped at the separate prepaid-account sign-in redirect documented in the runbook. Production-server browsing, hosted auth and database behavior, and manual screen-reader testing remain unverified.

## Final integration checklist for Task 12

- [ ] Verify the Poth Plus saved visit journey on a production build in repeated cold and warm sessions. Check `main-app.js` and other chunks, client initialization, organizer network requests, repeated reload, reopening, post-downgrade persistence and cross-account isolation. Reconcile browser and server traces if asset loading stalls. Verify real hosted Auth and database behavior only after authorized environment access. The webpack development suite passed after a failed run, and the exact stall cause is unconfirmed. The local production-server launch was blocked. See the [Poth checkpoint](POTH_V2_RUNBOOK.md#task-11-browser-checkpoint).
- [ ] Investigate the final development rerun's prepaid-account sign-in redirect if it recurs. That run stopped before the Poth assertions.
- [ ] Reconcile the hosted migration ledger and duplicate prefixes before any separately authorized rollout. Task 11 needs no migration.
- [ ] Run manual screen-reader and real-device checks and capture evidence on the eventual frozen SHA.
- [ ] Validate demand, payment and subsidy assumptions before making commercial claims. Keep research separate from synthetic evidence.
