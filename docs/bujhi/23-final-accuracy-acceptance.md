# Final accuracy and completion sprint

Implemented locally on `feature/bujhi-virtual-lab` in `F:/prohor-main`, retaining the earlier work and current UI. This report covers the targeted extraction changes and optional kit image foundation. Clinical rules remain disabled and authenticated record saving retains its existing contract.

## Failure analysis

The starting development score was 120/187 exact primary-PDF rows and 199/350 exact rows across 82 variants. The separate mixed-record PDF is outside those totals. All **151 non-exact expected slots** and three extra outputs are listed in `23-extraction-failure-analysis.tsv`. Current residual failures are listed separately in `23-extraction-remaining-failures.tsv`.

| Family | Starting missing fields | Incorrect numeric / qualitative | Incorrect units / intervals | OCR-associated slots | Extra labels |
| --- | --- | --- | --- | --- | --- |
| CBC | 1 | 3 / 0 | 3 / 0 | 5 | 0 |
| OGTT | 3 | 0 / 0 | 0 / 0 | 3 | 0 |
| Ordinary glucose | 1 | 1 / 0 | 1 / 0 | 2 | 2 |
| Thyroid | 0 | 0 / 0 | 0 / 0 | 0 | 0 |
| Urine routine | 11 | 2 / 0 | 3 / 2 | 14 | 1 |
| Urine culture | 0 | 0 / 0 | 0 / 0 | 0 | 0 |
| Liver | 1 | 3 / 0 | 3 / 0 | 4 | 0 |
| Renal | 1 | 0 / 0 | 0 / 0 | 1 | 0 |
| Early written ultrasound | 27 | 0 / 0 | 0 / 0 | 4 | 0 |
| Anomaly written ultrasound | 34 | 0 / 0 | 0 / 0 | 10 | 0 |
| Growth written ultrasound | 29 | 1 / 0 | 1 / 0 | 8 | 0 |
| Written kit observations | 24 | 0 / 0 | 0 / 0 | 0 | 0 |
| ANC cards | 6 | 0 / 1 | 0 / 0 | 4 | 0 |

Categories overlap. The 114 missing written scan/kit slots were associated with an exclusion of explicitly headed tables from structured parsing. OCR-associated means a failing fixture used image reading, without proving that every mismatch was an optical error. There were zero incorrect page labels among matched fields. Wrong row/column association and duplicate/conflicting-result causation could not be independently established from the remaining mismatches, so those are unresolved attribution categories. Extra labels are counted separately and do not prove that the source lacked the text. Nine incorrect value slots were blank/abstaining outputs and two contained an incorrect nonempty value. This distinction remains visible in the metric artifacts.

## Changes and safeguards

Explicitly headed tables can now contribute source-preserving fields regardless of the prior narrow report-family gate. Written scan findings and measurements retain their original labels and wording. Scan fields use the ultrasound-note category and do not enter numeric laboratory comparisons. Empty heading-only lines no longer become a fabricated blank measurement. Unaligned and multi-line content that cannot be reliably associated remains in raw text. This sprint improved the recurring report-structure exclusion. It did not establish general reconstruction for wrapped labels, merged cells, arbitrary scientific notation, handwriting or noisy photographs.

The existing bilingual educational templates now also cover MCH, MCHC, RDW, creatinine, ALT/SGPT, AST/SGOT, bilirubin and common electrolytes using cited MedlinePlus sources. Unknown tests retain the original result and an explicit unavailable automated-explanation state. The printed qualitative vocabulary includes trace versus nil as different reported expectations. No clinical decision limit is introduced. The existing review, correction invalidation, original source navigation and overall summary are retained. Source definitions and explanation limits remain separate from the patient's source text. [RBC indices](https://medlineplus.gov/lab-tests/red-blood-cell-rbc-indices/) · [Metabolic panel](https://medlineplus.gov/lab-tests/comprehensive-metabolic-panel-cmp/) · [Creatinine](https://medlineplus.gov/lab-tests/creatinine-test/) · [Liver tests](https://medlineplus.gov/lab-tests/liver-function-tests/)

## Development evaluation

The scorer uses actual PDF and image bytes with application `importDocument` and `readDocumentPage`. All 83 fixtures processed, including raster PDFs and photographs. It loads answer keys only after predictions. Case IDs and filenames are used by the Node scorer to join predictions to records after extraction. Label matching permits the documented aliases and case/whitespace normalization. Numeric strings, units and intervals are compared separately. Blank expected intervals count as exact when output is also blank.

| Metric | Before | Current |
| --- | --- | --- |
| Primary PDF complete rows | 120/187 (64.2%) | 186/187 (99.5%) |
| All variant complete rows | 199/350 (56.9%) | 270/350 (77.1%) |
| Field identification precision | 212/215 (98.6%) | 283/286 (99.0%) |
| Field identification recall | 212/350 (60.6%) | 283/350 (80.9%) |
| Exact numeric values | 141/161 | 147/161 |
| Exact qualitative values | 27/37 | 29/37 |
| Other literal/compound values | 33/152 | 96/152 |
| Exact unit slots | 201/350 | 272/350 |
| Exact printed interval slots | 210/350 | 281/350 |
| Exact decimal values | 63/66 | 63/66 |
| Correct page attribution | 212/350 | 283/350 |
| Self-consistent provenance among matches | 212/212 | 283/283 |
| Complete expected reports, with no extra fields | 36/82 | 54/82 |
| Missing labels | 138 | 67 |
| Extra labels | 3 | 3 |
| Incorrect nonempty matched values | 2 | 2 |
| Explicit unavailable tokens preserved | 3/3 | 3/3 |

Current category complete rows are CBC 48/53, OGTT 24/27, ordinary glucose 4/6, thyroid 9/9, urine routine 38/52, urine culture 4/4, liver 16/20, renal 15/16, early scans 22/34, anomaly scans 24/42, growth scans 26/40, written kit observations 24/24 and ANC 16/23. Written kit observations are transcribed source text and provide no photographic-classification evidence. The development set was already used during implementation. These scores are not held-out validation. Page attribution measures IDs and page numbers, without certifying bounding-box correctness.

Outputs are `tmp/accuracy-development.json`, `tmp/accuracy-metrics.json`, `tmp/accuracy-failures.log` and `tmp/accuracy-remaining-failures.log`. The 80 residual non-exact slots and three extras remain acceptance limits. Source absence preserved in three unavailable-token cases is a narrow software check, not a full abstention benchmark. Conflicting results and mixed identities still require explicit source and grouping review.

## Separate previously unused evaluation

Six new fictional records and two layouts each were prepared under `tests/fixtures/bujhi/accuracy-evaluation/`. Literal source documents and hand-transcribed expected objects are separate files. Expected results were SHA-256 frozen before evaluation as `1da03573024b888930b8b5ce97da926563553316562acc9488557eeaa9bf59bd`, recorded in `tmp/accuracy-expected-freeze.log`. The expected file was unchanged afterward. Variants of each record stay together. No tuning used these outputs.

All 32 expected variant rows were exact, with 32/32 identified labels, units, printed intervals and page associations. Numeric values were 24/24, qualitative values 4/4 and other literal/compound values 4/4. All 12 variant documents were complete under this expected-slot protocol, with zero extra labels or incorrect asserted values. The six base PDFs contain 16 rows, all exact. There were no unavailable-token examples, so appropriate abstention is unmeasured in this set. Each PDF has one page, limiting the source-attribution result.

The same assistant authored the novel literal reports and the separate transcription. There was no independent human author, blinded adjudicator or clinical review. This satisfies a separately frozen, previously unused engineering check, while independently authored validation remains outstanding. The set uses clear digital tables and lacks OCR, handwriting, multilingual, multi-page, conflicting-patient and missing-data challenges. A perfect score cannot support general report accuracy. No independent clinical-validity claim is made.

## Kit image foundation

`KitImageInput.tsx` adds optional local camera/gallery input at the existing observation step in account and demo questionnaires. It reuses the established upload signature validation, photo inspection and reversible preprocessing. It provides explicit session-only consent, preview, replacement, removal, rotation, edge cropping and original restoration. Consent withdrawal clears the photo. Object URLs are revoked and stale asynchronous results are ignored. Quality feedback remains advisory. Labels use the existing Bangla/English language hook and semantic tokens.

The image has no connection to `setPick` or result computation. The existing urgent pathway and retest logic remain intact. Every candidate profile remains disabled for automated classification. Unsupported-device wording directs users to their device instructions and manual observations. The existing 89-row scenario mapping in `22-kit-device-evidence-matrix.tsv` remains applicable. Known metadata and explicitly supplied observations can test policy branches. Deriving control, display, faint marks, identity or timing from photos still requires the independent evidence listed there. Neither the new capture test nor synthetic images validate those 89 visual scenarios.

The new browser test verifies consent gating, camera input attributes, gallery preview, replacement, adjustments, removal, a quality warning, consent withdrawal, unchanged manual answers, 320/390/1440px reflow and targeted axe. Desktop file inputs exercise camera wiring, while physical permission and phone-camera behavior remain unverified.

## Validation and UI preservation

Full unit suite passed 731 tests with zero failures/skips. Focused extraction/comparison, registry, geometry and kit logic passed 14 tests. The ten existing medical-entry browser tests passed. The bilingual multi-page explanation journey passed across six widths with zero targeted axe violations. Three of four manual-kit browser checks passed in the initial parallel run. The first navigation check timed out under load and passed its focused rerun. The image-foundation browser check passed, including quality feedback and zero targeted axe violations.

Typecheck, feature lint, production build and production dependency audit were run. The production audit returned zero findings. `cross-spawn` remains at the existing compatible 7.1.2 remediation. Earlier full audit results still contain seven moderate development findings. No runtime dependency was added. Live authenticated saving remains blocked by the absent authorized local Supabase configuration. Existing save contracts, authentication and schema were preserved.

The final production build passed with 86 static pages in `tmp/accuracy-build-final.log`. Final focused tests passed 14/14 in `tmp/accuracy-focused-final.log`. Application-wide lint passed with zero errors and two unused-import warnings in earlier Phase 2C browser fixture scripts, at `tmp/accuracy-lint-final.log`. Typecheck passed at `tmp/accuracy-final-types.log`. Generated Next imports were restored after the build. Local preview returned HTTP 200.

Screenshots are under `docs/bujhi/qa/accuracy-sprint/`, with matched protected screens before/after and new optional image controls inside the manual observation step. The earlier explainer screenshots under `qa/explainer/after/` were also refreshed by the reused journey test, so they are not immutable evidence from the prior sprint. Their original before captures remain present. No homepage, navigation, typography, global CSS or design token source changed. The optional kit section is a localized addition required by this sprint. Physical screen-reader verification and complete phone-camera validation remain open.

Matched comparisons were pixel-identical for the 390px homepage and both kit entry captures. The 1440px homepage differed in the lower overlay/accessibility region, with changed-pixel bounds from (1,936) to (744,1689). The optional photo controls are shown separately at 320, 390 and 1440px. Future explanation-journey captures now default to the new sprint directory so older after captures are preserved.

## Exact implementation files

- Extended `src/features/bujhi/ocr-parser.ts` and `report-understanding.ts` for table eligibility, heading-only rejection, scan comparison guards, trace expectation and source-linked education.
- Added `src/features/bujhi/KitImageInput.tsx` and integrated it in `AccountKit.tsx` and `KitExperience.tsx` at the observation step.
- Extended the test-only scorer `tests/fixtures/bujhi/score-bd-corpus.mjs` with an explicit alternate corpus root.
- Added `analyse-accuracy.mjs`, `accuracy-metrics.mjs`, `kit-image-foundation.mjs` and the frozen synthetic evaluation fixture directory under `tests/fixtures/bujhi/`.
- Updated the existing test-only `explainer-journey.mjs` screenshot destination to avoid overwriting previous captures.
- Added this acceptance report, `23-extraction-failure-analysis.tsv` and `23-extraction-remaining-failures.tsv`. Previous research and acceptance documentation was retained.

December 26 demonstration readiness covers clear laboratory and written-report tables, correction, original-source verification and the existing bilingual summary, plus optional local kit photo viewing with manual answers. Residual OCR, row association, mixed identity, incomplete structures and missing clinical approval preclude general clinical or production readiness. All work remained local without commit, push, merge or deployment.
