# PROHOR V2 judging evidence

Use the [three demo scripts](PROHOR_FINAL_DEMO_SCRIPT.md), [release findings](PROHOR_FINAL_INTEGRATION_REPORT.md) and [acceptance status](PROHOR_FINAL_ACCEPTANCE_MATRIX.md) together. The local evidence folder is `%TEMP%\prohor-task12`. The `offline` subfolder contains selected synthetic screenshots and the current report bundle. Historical captures carry a Task 03–11 label. No recording was produced during this verification.

| Criterion | Demonstration evidence | Limit |
| --- | --- | --- |
| Innovation · 20 | Adapt choices, Bujhi review, Poth reusable layouts, and an explicit authorized handoff | Complete authenticated report-to-doctor browser chain remains open |
| Technical implementation · 20 | Production compilation, isolated database tests for ownership and revision checks, and no-charge membership enforcement | Hosted database, Auth and independent-connection runs remain open |
| Business and global readiness · 20 | Six proposed plans, Care Benefits, template library, and three reproduced financial CSVs. [Model and pricing](BUSINESS_MODEL_V2.md) | Demand, funding, merchant eligibility and margins remain hypotheses |
| Impact and ethics · 20 | Free basic Poth PDF and safety entry, Bangla captures, and exact-scope consent/withdrawal tests | Automated checks do not establish clinical validation or accessibility conformance |
| Scalability and NRB · 10 | Public Gift of Care proposal, modeled fees and acceptance, and the [international roadmap](GIFT_OF_CARE_ROADMAP.md) | Recipient acceptance, funded redemption and operational scale require verification |
| Presentation · 10 | Timed scripts, synthetic screenshots, scoped test outputs and model reconciliation | Label each capture with its actual environment |

## Files to present offline

- `prohor-conservative-default.csv`, `prohor-base-default.csv`, `prohor-optimistic-default.csv` and `finance-reconciliation.json` are current hypothetical model outputs.
- `node-checks-serial.txt` and `module-checks.txt` are current check logs. The acceptance matrix and report explain their scope.
- Historical visuals include the mother/doctor pricing cards, the free Poth PDF, the retained organizer visit, the invitation acceptance screen, the Doctor Pro library, the Gift proposal, and the financial scenarios in Bangla and English.
- The [Bujhi baseline](bujhi/04-baseline-validation.md) contains the synthetic report evidence. The isolated database tests provide separate evidence of a reviewed observation and an exact consent scope. Do not present these as a recording of one hosted end-to-end run.

## Architecture for the presenter

Next App Router is the public and authenticated interface. Supabase Auth and server-side role resolution control workspace access. The V2 Postgres functions enforce demo clock, account scope and relevant provider approvals independently of the UI. Bondhon controls consent. The pricing catalog supplies both the public cards and financial scenario engine. Consultancy estimates, gifting proposals and model outputs use hypothetical inputs and create no payment or entitlement.
