# Report explainer implementation and acceptance

Implemented locally on `feature/bujhi-virtual-lab`, base HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`. Prior research, capture, review and evidence work was preserved.

## Working journey

The existing multi-page `ReportReview` now opens the existing explanation stage after the user checks or excludes each result. Local-only reviews retain guards against record writes and draft persistence. Returning to correction recalculates explanations from the current checked fields. Page replacement or adjustment invalidates extraction and the combined review. Source-page navigation is available from the explanation and returns to the original review/source viewer.

`lab-table.ts` reconstructs conservative rows using genuine PDF/OCR spans and explicit parameter/result/unit/reference headings. It handles the two printed column orders in the supplied corpus. Unknown aligned measurement labels remain review candidates. Ambiguous rows and headers remain in original text instead of acquiring inferred cells. Existing line-based parsing remains the fallback. Added laboratory aliases cover CBC, glucose, thyroid, pressure and core liver/renal measurements. Unambiguous explicitly printed collection dates can populate the observation date. Ambiguous dates remain for user correction.

Raw labels, decimal strings, original units, source text, reference intervals, stable page IDs and user correction history are retained. Optical ambiguity such as `1O.5`, pending or uncollected values and absent numeric units retain uncertainty. The engine does not substitute missing units or repair unreadable values. Region-specific count units remain as printed.

The existing bilingual explanation cards now show explicit comparison states for numeric intervals, simple qualitative expectations, missing references, incompatible/missing units, uncertainty and required context. Numeric intervals require a clearly associated same-unit range. Population-specific or threshold-like reference text abstains. Qualitative matching uses a small explicit vocabulary and does not equate unrelated words. The summary counts checked results, comparisons and unresolved items and lists results differing from the printed reference. It identifies the report category and points back to unstructured or excluded source content. Educational copy uses source-linked deterministic templates. New meanings cover urine, TSH, free T4 and explicit blood pressure alongside the existing CBC/glucose explanations. Other measurements retain a source-preserving educational fallback.

The manual kit questionnaire remains available. Kit photo classification remains unavailable because the new research contains written observations and an empty device registry. All candidate clinical rules remain inactive. Authenticated saving remains blocked by missing local development Supabase settings, as recorded in the Phase 2 closeout. No schema or authorization contract was expanded.

## Measured extraction results

`tests/fixtures/bujhi/score-bd-corpus.mjs` passes actual report file bytes to the application `importDocument` and `readDocumentPage` implementations in Chromium with local PDF.js and Tesseract. It excludes research answers and metadata from inference. The Node scorer loads expected fields only after predictions are collected. Baseline and after outputs are retained at `tmp/bujhi-explainer-baseline.json` and `tmp/bujhi-explainer-after.json`. Those are test artifacts and are not runtime knowledge.

All 83 fixtures processed without reader errors. The mixed-record PDF is a separate three-page challenge and is excluded from extraction totals. The other 82 variants contain 350 expected field slots. The 47 primary PDFs contain 187 expected slots. Variant scores are correlated examples, not independent records. Matching normalizes case, whitespace and Bangla numerals and uses a limited label alias map. Values, units and printed intervals are separately matched. Missing printed intervals count as exact only when both expected and extracted intervals are empty. Exact rows require value, unit, interval and expected page together after label association. This protocol differs from the package's strict ordered-object checker.

| Metric | 47 primary PDFs before | After | 82 variants before | After |
| --- | --- | --- | --- | --- |
| Label matches | 38/187 | 120/187 | 76/350 | 212/350 |
| Value matches | 25/187 | 120/187 | 42/350 | 201/350 |
| Unit matches | 26/187 | 120/187 | 44/350 | 201/350 |
| Printed interval matches | 37/187 | 120/187 | 72/350 | 210/350 |
| Exact complete rows | 25/187 (13.4%) | 120/187 (64.2%) | 42/350 (12.0%) | 199/350 (56.9%) |
| Exact decimal values | 8/40 | 40/40 | 13/66 | 63/66 |
| Missing expected labels | 149 | 67 | 274 | 138 |
| Extra fields | 1 | 1 | 2 | 3 |
| Expected-page matches | 38/187 | 120/187 | 76/350 | 212/350 |

All 212 matched fields in the variant run retained self-consistent source page/ID attribution. The primary gains are on clear digital laboratory tables. Variant exact rows are CBC 48/53, OGTT 24/27, ordinary glucose 4/6, thyroid 9/9, urine routine 38/52, urine culture 4/4, liver 16/20 and renal 15/16. Residual OCR, row ambiguity and unit errors remain. Written early ultrasound is 7/34, anomaly 8/42, growth 10/40 and ANC cards 16/23. Written kit observations are 0/24 in the report parser. These results define a narrow supported demonstration scope and do not establish general report accuracy or clinical validity. The mixed-record challenge is not certified safe for automatic merging and explicit grouping review remains essential.

The supplied corpus was used for development and measured regression. There was no independent held-out evaluation in this implementation. Image variants and alternative layouts share underlying records. Source-page results check page labels and stable IDs rather than exact field bounding boxes. All scored denominators include expected unsupported records and missing cells, with category results provided to expose those differences.

## Validation and visual preservation

- The initial full unit command passed 729 tests. The final full run including the two new regression tests passed **731 tests with zero failures or skips**. A focused run also passed 13 tests including the new reordered-column and qualitative comparison checks plus evidence and geometry.
- The ten existing medical-entry browser tests passed, including real image OCR, manual and speech fallback, synthetic save/retry and persistence after reload.
- The new multi-page browser journey passed manual field correction, date confirmation, checking all results, opening explanation and source navigation. Targeted axe returned zero violations. Reflow was exercised at 320, 360, 390, 768, 1366 and 1440 pixels. A read-aloud control overflow found during validation was fixed locally within the explanation view.
- The completed journey was subsequently exercised in both Bangla and English with zero targeted axe violations. Its reproducible script is `tests/fixtures/bujhi/explainer-journey.mjs`.
- Typecheck, feature lint and production webpack build passed. Build output is at `tmp/explainer-build.log`. The final narrow style adjustment also passed subsequent typecheck and lint, with empty success logs at `tmp/explainer-final-types.log` and `tmp/explainer-final-lint.log`.
- A final production build including the narrow-screen fixes passed with exit 0 and 86 static pages. Its log is `tmp/explainer-build-final.log`. Generated Next environment imports were restored after building. Local preview returned HTTP 200 after validation.
- Before/after captures are under `docs/bujhi/qa/explainer/`. Pregnancy kit captures at 390 and 1440 pixels were pixel-identical. PDF page management was pixel-identical. Homepage differences were bounded to small overlay/accessibility areas. Review-versus-explanation captures show different workflow states and are not pixel-equality evidence. Global CSS, tokens, homepage and kit source were not edited.

No new runtime dependency was added. The existing targeted remediation remains `cross-spawn@7.1.2`. A fresh production dependency audit returned zero findings at `tmp/explainer-audit.log`. The previous full audit retained seven moderate development findings, and a new full-development audit was not run. Physical camera, screen-reader and live authenticated-save verification remain outstanding. Existing font requests can occur externally, while report extraction continues through local workers. No external AI service was added.

## Files and demo readiness

New application file `src/features/bujhi/lab-table.ts`. Extended `ocr-parser.ts`, `ocr-service.ts`, `document-pages.ts`, `DocumentCapture.tsx`, `report-understanding.ts`, `ReportUnderstanding.tsx`, `ReportReview.tsx` and `report-understanding.test.mjs`. Added the offline corpus scorer under `tests/fixtures/bujhi/` and this record. Validation scripts and raw prediction outputs remain local in `tmp/`.

The December 26 demonstration can show supported laboratory PDF/image capture, explicit correction and checking, printed-reference comparisons, source verification and a bilingual explanation/summary through the existing interface. Unknown measurements and unsupported reports require manual review and may lack test-specific educational copy. The 138 missing variant fields, three extra fields and remaining OCR mismatches prevent a broad accuracy or production-readiness claim. Clinical sources, local reference applicability, bilingual copy and any future decision rules still require qualified review. No commit, push or deployment was performed.
