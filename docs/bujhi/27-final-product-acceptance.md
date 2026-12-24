# Bujhi final product integration and acceptance  -  23 December 2026

## Acceptance decision

**Final acceptance is NOT MET.** The curated local demonstration works with explicit source corrections, but unseen layout extraction and authenticated persistence remain release blockers. This report distinguishes software correctness, extraction performance and clinical approval. No medical accuracy or production readiness is claimed.

Local preview: http://127.0.0.1:3000/demo/bujhi/qa-preview#report-review . This existing QA route renders native PROHOR components. The authenticated /app/bujhi route remains protected and currently returns auth-unavailable; it has not been demonstrated with an authorized local account. No commit, push, merge, deployment, database migration or clinical-rule activation was performed.

## Implemented behavior

- A shared report-observation projection feeds compact verification and a summary generated from the current checked values and narrative statements. Corrected values replace prior values; report IDs and page IDs scope provenance. Metadata is excluded from findings, duplicate clinical labels are consolidated conservatively, ambiguous repeated-label text corrections are not guessed.
- Readable supported results use consolidated HUMAN source verification. Date, pregnancy record, account-save support and unit availability do not become prerequisites for educational explanation. Genuinely uncertain results remain separate; readable subsets can continue while uncertain rows remain excluded.
- Corrections use inline value/unit controls. Advanced OCR, raw text and optional supported saving controls are collapsed. Source zoom, source highlighting where geometry is available, Return to value, Back and Understand controls remain available.
- Native account fallback uses AccountReportReview instead of rendering legacy MedicalEntry. Existing account saving remains its established supported contract; unsupported results are explained locally without silently expanding persistence.
- Header detection now handles explicit value/reference/unit columns, split headers, section headings and reordered columns. Value-cell provenance distinguishes identical qualitative value/reference strings. Bounded OCR value-cell rereads preserve conflicts instead of inventing decimals. PDF text fallback retains source text and page provenance.
- A zero-checked-result state offers recovery rather than presenting an empty success summary. Bangla-numeral OCR requires individual source checks after a confidence-93 decimal error was observed. The rule follows the extracted evidence, not the user's interface language.

## Inventory, rights and partition integrity

[Combined file inventory](qa/acceptance/combined-inventory.json): **465 files, 382 unique byte hashes**. This includes reference documents and repeated source copies, not that many independent medical reports. Records include collection, path, format, related family and exact-byte duplicates. The supplied Bangladesh packet contains 83 files from 47 base fictional cases; variants stay together. Its repository copy is already represented by duplicate hashes and it is development/regression material, not a fresh holdout.

[Seven online sample inventory](27-online-sample-inventory.tsv) records source, category, layout family, identity risk, usage restrictions, clinical status and implementation use. Labsmart urine and GTT share letterhead but are separate reports. Possible patient identifiers, signatures, QR codes and restricted letterheads were not copied into repository fixtures or sent to an external analysis service. Synthetic equivalents were used. Blank BP/pregnancy templates are not patient findings and printed educational thresholds are not approved pregnancy rules.

The public Flabs Dummy CBC was acquired once from its official source into the central research inventory, with provenance and manually transcribed expected first-page results. The original binary is kept outside the repository because redistribution rights are unconfirmed. Its PDF and raster are the same underlying report and are not independent samples. The exact originally uploaded bitmap is unavailable; byte-identical reproduction remains unverified.

Development: 18 original synthetic file variants, 66 expected slots. Expected strings were recorded before extraction. Initial holdout: three layout families / six files, 14 slots; 12/14 exact values, four/four units and decimals. This was evaluated on an earlier frozen model before source/regression-driven changes and is not final independent performance. Final holdout: three fresh layout families / six files, 16 slots, reserved until the final extraction freeze. All related PDF/image variants remain in the same split. There was no second independent human annotator or clinician; synthetic expected answers are not clinical ground truth. No extractor tuning used final holdout answers. [Freeze and integrity evidence](qa/acceptance/final-integrity.json) confirms all seven raw extraction files remain unchanged since that evaluation. Later review-safety and summary/projection changes are explicitly recorded and are not independently validated by that holdout.

## Measured extraction, before and after

Metrics are strict expected-label/value associations, with literal unit equality and decimal-bearing value equality reported separately. Missing labels and wrong nonempty associations are distinct; an absent extra row does not mean there were no false values. PDF/image variants are correlated. No confidence interval or population accuracy claim is justified by these small synthetic sets.

| Development measure | Before | Final |
| --- | ---: | ---: |
| Exact values | 20/66 (30.30%) | 60/66 (90.91%) |
| Exact labels | 34/66 | 66/66 |
| Literal units | 6/50 | 43/50 |
| Decimal values | 12/31 | 26/31 |
| Missing labels | 32 | 0 |
| Wrong nonempty associations | 8 | 6 |
| Extra observations | 0 | 0 |

### Final development performance by category and format

| Category / format | Values | Units | Decimals | Missing labels | Wrong values | Extras |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Antenatal / pdf | 3/3 | 3/3 | 2/2 | 0 | 0 | 0 |
| Antenatal / png | 1/3 | 3/3 | 1/2 | 0 | 2 | 0 |
| Bangla laboratory / pdf | 1/2 | 2/2 | 0/1 | 0 | 1 | 0 |
| Bangla laboratory / png | 1/2 | 1/2 | 0/1 | 0 | 1 | 0 |
| CBC / pdf | 8/8 | 8/8 | 6/6 | 0 | 0 | 0 |
| CBC / png | 8/8 | 6/8 | 6/6 | 0 | 0 | 0 |
| Liver / kidney / pdf | 4/4 | 4/4 | 4/4 | 0 | 0 | 0 |
| Liver / kidney / png | 2/4 | 2/4 | 2/4 | 0 | 2 | 0 |
| Recovery / png | 0/0 | 0/0 | 0/0 | 0 | 0 | 0 |
| Mixed multi-page / pdf | 4/4 | 2/2 | 1/1 | 0 | 0 | 0 |
| Glucose / OGTT / pdf | 3/3 | 3/3 | 0/0 | 0 | 0 | 0 |
| Glucose / OGTT / png | 3/3 | 3/3 | 0/0 | 0 | 0 | 0 |
| Thyroid / pdf | 2/2 | 2/2 | 2/2 | 0 | 0 | 0 |
| Thyroid / png | 2/2 | 1/2 | 2/2 | 0 | 0 | 0 |
| Written ultrasound / pdf | 3/3 | 0/0 | 0/0 | 0 | 0 | 0 |
| Written ultrasound / png | 3/3 | 0/0 | 0/0 | 0 | 0 | 0 |
| Urine / pdf | 6/6 | 2/2 | 0/0 | 0 | 0 | 0 |
| Urine / png | 6/6 | 1/2 | 0/0 | 0 | 0 | 0 |

[Full development predictions and failures](qa/acceptance/development-final-metrics.json). Remaining wrong values: antenatal image 112/72?1272 and 11.8?18; Bangla PDF and image 11.6?116; liver/kidney image 24.6?246 and 22.7?227. Unit errors include RBC exponent corruption, Pg versus pg, mIU/L case, /hpf corruption and the Bangla image unit. Source-based user corrections in browser demos are not counted as automatic extraction successes.

### Final unseen layout holdout  -  acceptance blocker

**10/16 exact values (62.5%)**, 11/16 labels, 4/6 literal units, 6/6 decimal values, five missing labels, one present-but-blank qualitative result, zero wrong nonempty values and zero extra rows. [Per-category/format and exact failures](qa/acceptance/final-holdout-metrics.json). The colored urine image missed Protein, Glucose and Appearance; its PDF lost Glucose Negative. A written-note image missed Findings and Comment. The landscape panel image preserved values but read u/L instead of U/L. These failures are retained and not repaired by memorizing held-out answers. Repeated layouts or synthetic-only results cannot establish universal accuracy.

Retrospective review eligibility on the development output: 51 results eligible for consolidated HUMAN source review, zero incorrect eligible values/units under the scoring policy. This is a safety diagnostic after observed errors, not independent validation and not automatic verification. Uncertain excluded values still count as extraction failures. Review eligibility cannot recover missing findings.

### Original public CBC failure

Official underlying PDF: baseline 7/22 exact values, nine labels, 1/20 literal units, 3/8 decimals and one extra row. Final native extraction: 22/22 values and labels, 8/8 decimals, zero extras; 13/20 literal units or 19/20 ignoring whitespace only. Wrapped RBC Million/cumm remains unresolved. Actual browser raster OCR: 21/22 values, 22 labels, 8/8 decimals, 18/20 literal units, zero extras; RBC value/unit unreadable and Pg case remains. This is one public Dummy document, not proof for all CBC reports. Numeric outputs: [native](qa/acceptance/public-cbc-final-metrics.json), [raster OCR](qa/acceptance/public-cbc-raster-metrics.json).

Existing 83-file regression: 82 BD-labelled files / 350 expected slots yielded 288 labels, 277 exact values, 277 units, 286 intervals, 64/66 decimals, 62 missing and three extra observations; 275 exact rows. The 47 base PDFs preserve 186/187 exact rows. Prior delivery was 272/350 values and 270 exact rows. The three-page mixed file also processed. These are development regression results, not a new holdout or clinical validation.

## Browser journey evidence

The ten-case runner uses actual browser OCR or PDF extraction with original synthetic files, not mocked OCR successes. It visits the existing native QA route, selects the source, consents to local processing, verifies current fields, applies explicit source corrections where needed, checks the consolidated verification, explains, asserts each expected reviewed value in the explanation, uses browser Back and checks original-source visibility/state. No POST/PUT/PATCH requests occurred. Missing saving metadata was not supplied. Low-quality input requires recovery instead of false findings.

[Machine-readable journeys](qa/acceptance/journeys.json) and [screenshots](qa/acceptance/after/) contain the exact final counts. Four base actions mean file selection, local processing consent, consolidated verification and explanation; entry navigation, operating-system file-picker interaction and PDF-section disclosure are excluded. Opening every editor in the runner is an inspection assertion, not mandatory customer interaction. The full reviewed subset needs additional source corrections and individual checks when uncertainty is genuine; this is not a claim that every source completes in four actions.

Screenshot comparisons: [CBC before verification](qa/acceptance/before/cbc-verify.png), [before explanation](qa/acceptance/before/cbc-understand.png), [after verification](qa/acceptance/after/cbc-verify.png), [after explanation](qa/acceptance/after/cbc-understand.png), [source correspondence](qa/acceptance/after/cbc-source-correspondence.png). The CBC test confirms source highlight, zoom and focus return to the correct row.

## UI and accessibility acceptance scope

The existing deployed appearance supplied by the user guided native shell integration. No global CSS, tokens, Bujhi homepage components, pregnancy-stage selections, kit questionnaire or unrelated modules were changed in this task. Protected native QA screenshots: [comparison](qa/acceptance/visual-comparison.json), [raw comparison](qa/acceptance/protected-ui.json). Kit has zero changed pixels. Homepage raw difference is 10,332 pixels entirely inside the existing development badge rectangle; product pixels outside that explicit rectangle are unchanged. These are local before/after checks, not pixel equality with a deployed screenshot captured at 33% browser zoom.

Targeted browser checks passed for Bangla at 320px Quiet Garden, English at 768px Morning Mist and 1440px Original Rose, stronger contrast, extra-large text, focused view, reduced motion, keyboard consent/verification/Explain/Back and horizontal reflow. A separate 200% root-text resize check passed. Scoped axe checks reported zero WCAG A/AA violations in tested report explanations. This does not establish full-application WCAG certification, native assistive-technology testing, operated 400% browser zoom or physical camera compatibility.

## Technical validation and readiness

- Full unit suite: 843 passed, zero failed, skipped or cancelled. Evidence registry, geometry, extraction, correction and summary tests are included.
- Existing relevant browser regressions: 18 passed (manual kit, medical entry and upload).
- Ten real-processing customer journeys and targeted accessibility results are recorded below from final logs; extraction failures remain counted separately.
- Production webpack build passed. Final typecheck/lint and dependency audit results are appended from delivery logs.
- Production dependency audit: zero vulnerabilities. No dependency/package upgrades were made for this task; earlier workspace dependency modifications are preserved.

Authenticated persistence is BLOCKED: /app/bujhi returns auth-unavailable without authorized local configuration/session. Required public environment names discovered in src/lib/supabase/config.ts are NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Configure an authorized non-production project, its public publishable/anon key and a synthetic signed-in account; restart the local server. Do not place privileged credentials in browser variables or send production credentials in chat. Then verify /api/me, supported review/commit, reload persistence, duplicates and ownership boundaries. No schemas or security controls were changed and none of these live gates are marked passed.

Clinical approval remains absent. Existing source registry and approval states are preserved; unapproved clinical rules and automated kit interpretation remain inactive. Printed ranges are source comparisons only, not diagnosis. Textbooks/templates/online samples do not authorize numerical pregnancy thresholds. No medication or fetal-health conclusion was added.

| Gate | Status |
| --- | --- |
| Core local document processing | Implemented, limited by documented extraction errors |
| Curated corrected demonstration | Working locally; not broad acceptance |
| UI preservation | Targeted protected local comparisons passed |
| Unseen layout generalization | FAILED acceptance threshold; 10/16 values |
| Authenticated saving/ownership/reload | BLOCKED, configuration unavailable |
| Clinical approval | NOT APPROVED |
| Local further development | Available; no Phase 3 work started |
| Production release | NOT READY |

Remaining blockers include unseen qualitative/narrative image recovery, decimal loss, unit exponents/case, table multi-column/date associations, ambiguous repeated labels, unavailable exact original bitmap, absent independent human annotation/clinical review, unverified authenticated persistence and broader assistive-technology/device testing. Print/export is not offered by this implementation. All processing demonstrations remain local and synthetic except the explicitly documented public Dummy source inspection.

## Exact task implementation files

Earlier Phase 0 - 2/report/kit work already made the working tree dirty. The following list identifies this task's implementation/test edits rather than attributing all existing changes to this sprint:

- src/app/app/bujhi/page.tsx
- src/features/bujhi/AccountReportReview.tsx
- src/features/bujhi/DocumentCapture.tsx
- src/features/bujhi/ExtractedResultsReview.tsx
- src/features/bujhi/ReportReview.tsx
- src/features/bujhi/ReportUnderstanding.tsx
- src/features/bujhi/SourcePreview.tsx
- src/features/bujhi/document-pages.ts
- src/features/bujhi/explanation-review.ts
- src/features/bujhi/extracted-results.module.css
- src/features/bujhi/lab-table.ts
- src/features/bujhi/ocr-parser.ts
- src/features/bujhi/ocr-service.ts
- src/features/bujhi/ocr-word-confidence.ts
- src/features/bujhi/types.ts
- src/features/bujhi/report-contract.ts
- src/features/bujhi/report-workspace.module.css
- src/features/bujhi/report-understanding.test.mjs

New acceptance test files, fixtures and keys: tests/fixtures/bujhi/acceptance/{generate,evaluate,score,eligibility,journey,accessibility,final-holdout}.mjs; cases.json; holdout-key.json; final-holdout-key.json; split.json; reports/ (18 files), holdout/ (six), final-holdout/ (six). Documentation: this report; 27-online-sample-inventory.tsv; qa/acceptance inventories, frozen predictions/metrics, integrity records and before/after screenshots. [Exact recursive artifact manifest](qa/acceptance/artifact-manifest.txt) lists every acceptance artifact. Local tmp/acceptance-* runners/logs are validation support, not application dependencies. next-env.d.ts generated production imports were restored to the existing development imports after build.

## Final delivery checks and exact interaction counts

All ten actual-processing browser cases passed: nine explanations and one low-quality recovery. Source corrections are explicit human edits and are not extraction successes.

| Case | Format | Corrected inputs | Individual checks | Minimum actions for tested full subset |
| --- | --- | ---: | ---: | ---: |
| cbc | png | 2 | 1 | 9 |
| urine | png | 1 | 0 | 6 |
| ogtt | pdf | 0 | 0 | 4 |
| thyroid | pdf | 0 | 0 | 4 |
| liver-kidney | pdf | 0 | 0 | 4 |
| ultrasound | png | 0 | 0 | 4 |
| antenatal | pdf | 0 | 0 | 4 |
| bangla | png | 2 | 2 | 9 |
| mixed | pdf | 0 | 0 | 4 |
| low-quality | png | recovery | - | - |

Final typecheck passed. Production build passed. Full unit suite: 843/843 passed. Relevant existing browser suite: 18/18 passed. The final unrestricted npm run lint FAILED with 704 errors and 2,187 warnings, including generated/temporary validation trees. This gate is not marked passed. Scoped application and acceptance-test lint is recorded separately in the delivery validation record. No broad cleanup of earlier work or generated trees was performed.

Fresh production-only audit: zero vulnerabilities. Fresh full dependency audit: seven moderate findings, zero high or critical; see full-audit.json for exact dependency chains and advisories. These development dependency findings remain unresolved; no broad dependency upgrade was attempted.

Scoped lint of src/app/app/bujhi/page.tsx, src/features/bujhi and tests/fixtures/bujhi/acceptance passed with zero reported errors/warnings. The unrestricted repository lint failure remains a separate failed gate.
