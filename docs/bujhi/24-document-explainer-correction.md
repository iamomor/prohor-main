# Document explainer correction — December 23, 2026

Local workspace: `F:/prohor-main`, branch `feature/bujhi-virtual-lab`, HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`. Earlier work remains in the working tree. No commit, push, merge, deployment, database schema change or new dependency. The original `Screenshot 2026-12-23 124009.png` was not found in the supplied attachment directories or Downloads. The user explicitly approved a synthetic equivalent. The browser screenshot is evidence of the failure screen, not the original medical document. Exact original-file reproduction remains unverified.

## Reproduction and root cause

Before changes, `tmp/correction-before.mjs` uploaded a synthetic pregnancy-verification PNG through `/demo/bujhi/legacy` and ran real browser Tesseract OCR. OCR recovered its title, date, verification statement and written recommendation. The UI displayed “No test value we can save was found” and never opened full-document review. Evidence: `qa/document-correction/before/verification-failure.png`, `tmp/correction-before.log`, and synthetic-only `tmp/correction-before-ui.txt`.

The failure was architectural, with a parser coverage limitation:

1. `ImageMedicalEntry.scan` used `!draft.fields.length`, plus an additional hemoglobin check when `onManualFile` was present, to decide whether explanation could proceed. Readable text was treated as failure merely because it was not a saveable measurement.
2. `parseOcrText` retained raw OCR but promoted only supported laboratory/ultrasound observations. Qualitative and written document content was not a first-class review contract.
3. `ReportReview.readyToLearn` required at least one verified measurement. Written-only documents could not proceed even if raw text was available.
4. `AccountReportReview` selected only hemoglobin for its authorized persistence workflow. Other text appeared only in a secondary overview. This persistence boundary incorrectly became an explanation boundary in the upload component.

The tested failure was not caused by preview thumbnails. `ReportUpload` passes the original File, or the explicit non-destructive adjustment, to `recognizeReportImage`. Preview rendering is separate. Tesseract `7.0.0` and PDF.js `5.4.624` are installed. English/Bangla workers and language data are served from same-origin `/ocr`; blocks are explicitly enabled. PDF text uses PDF.js; scanned pages use Tesseract. The legacy and account routes share `ImageMedicalEntry`, but have different existing review/persistence wrappers. The correction reuses one shared textual contract/review/explanation within both wrappers, without creating another route or competing workflow.

## Corrective implementation

`document-understanding.ts` adds an additive document envelope: original title, candidate category, readability, explicit same-line numeric/qualitative/date/written facts, original source lines, missing information and unresolved narrative. Raw text remains unchanged. Unknown terms, free sentences and ambiguous rows remain visible. Known category cues cover pregnancy verification, CBC, urine, glucose/OGTT, thyroid, kidney/liver, ANC/vitals, written ultrasound/findings and unknown documents. These are heuristic document labels, not diagnoses or clinical authenticity checks.

`DocumentTextReview` lets users correct the complete recovered wording and explicitly check it against the source. Editing invalidates the text check. Original OCR remains separately available. `DocumentExplanation` uses that checked copy to provide a bilingual factual overview, individual documented facts, existing educational templates, explicit printed-unit range comparison when justified, unresolved wording and clinician-discussion guidance. It quotes documented impressions/recommendations without creating new treatment advice. No unknown term is silently removed. It does not translate arbitrary clinical source prose into Bangla; the Bangla explanatory framing retains the original wording where a reviewed translation is unavailable.

Single-image uploads with readable text now proceed even with zero supported measurements. Empty/unreadable input gets retake/manual fallback, with no invented summary. Existing field review remains intact. For document-extracted fields a missing observation date blocks saving, not local checking; all persistence validation still runs before save. Full-text review is separate from individual measurement checks: skipping a measurement does not remove its words from the reviewed document; the UI explicitly instructs the user to remove unreliable words from the corrected copy. Text-only explanation does not offer measurement saving.

The account component exposes the same document review/explanation inside its existing report-text disclosure, opening it for documents with no supported Hb field. Existing authenticated Hb review/commit remains unchanged. No new field types enter that persistence contract. PDF/multi-image capture creates the same document envelope and uses the existing shared review and page selector.

Multiple dates in an apparent column header cause conservative abstention from first-number association. The original row and dates stay visible; structured values/ranges are cleared as uncertain rather than falsely paired. Full historical table reconstruction remains unavailable. A blank ANC or ultrasound template is described as a template with missing values, not as evidence of a patient's findings. This implementation explains written ultrasound content; it does not interpret ultrasound pixels or infer fetal health.

The default OCR uses original pixels. Only low-confidence or sparse reads get one bounded grayscale/sparse-segmentation retry. Selection requires higher text confidence and at least as much non-whitespace text; it never ranks by recognized medical fields or saving eligibility. Retry failures preserve the initial read; cancellation still terminates the worker. Both attempt texts are retained in memory and can be inspected in shared review. Changed pixel coordinates are not falsely used as original-image boxes. Region-based OCR was not introduced: it could create false column associations without a validated layout detector. Scanned PDF rendering remains bounded by the existing 1800 px edge.

## Actual OCR measurements

The offline runner loads expected answers only outside production modules. `generate.mjs` freezes ten newly created synthetic fixtures covering the reported form, written-only, unknown, partial, chemistry, urine, non-Hb, ultrasound text, historical columns and blank ANC form. `evaluate.mjs` calls actual `recognizeReportImage` in Chromium with same-origin Tesseract resources, with no mocked OCR. It compares exact label/value strings after case, whitespace and Bangla-digit normalization; units and decimals are scored separately. A missing candidate is distinct from a present candidate with an incorrect value. These counts assess explicit labelled facts, not exhaustive medical comprehension.

| Original-image metric, 10 synthetic fixtures | Before | After |
| --- | --- | --- |
| Exact labelled values | 9/38 (23.68%) | 38/38 (100%) |
| Exact decimal values | 4/8 (50%) | 8/8 (100%) |
| Exact units | 4/9 (44.44%) | 9/9 (100%) |
| Missing labelled candidates | 23 | 0 |
| Incorrect nonempty label/value associations in these keys | 0 | 0 |
| Recovery of five designated formerly unsupported/written cases | 0/5 | 5/5 |

Before, some labels existed but their value was blank; therefore missing count plus incorrect nonempty count does not equal the complement of exact accuracy. After, generic document facts are included alongside structured observations, so the improvement represents preserved explanation content, not an expansion of saveable laboratory measurements.

All three image variants were measured. After: original 38/38 values, 8/8 decimals, 9/9 units; grayscale the same; mild contrast 37/38 values, 7/8 decimals, 7/9 units, one incorrect nonempty association. Before: original/grayscale 9/38 values, 4/8 decimals and 4/9 units; contrast 8/38, 3/8 and 3/9 respectively. This is why contrast is not applied universally. See `tmp/correction-before-accuracy.json` and `tmp/correction-after-accuracy.json`.

Five additional synthetic documents were generated after the core extraction implementation and evaluated separately: pregnancy memo, unrecognised non-colon laboratory labels, mixed memo, empty scan template and Bangla memo. Result: 13/13 labelled facts, 4/4 decimals, 4/4 units, zero missing or incorrect nonempty associations. No thresholds were tuned using these answer values. Subsequent changes added narrative display and tightened range comparison without using holdout values; this is a small local holdout, not independent external validation. Source hashes at creation are in `tests/fixtures/bujhi/document-correction/unseen/source-freeze.json`; results in `tmp/correction-unseen-accuracy.json`.

The previous 83-file corpus was also processed with the existing structured scorer. All 83 opened/processed, including the three-page mixed-record challenge. The scorer's `all` aggregate includes 82 BD-labelled fixtures: 350 expected slots, 283 labels, 272 exact values, 272 exact units, 281 exact intervals, 63/66 decimals, 67 missing, 3 extras, 270 exact rows. All 47 base PDFs: 186/187 exact values/units/intervals/rows, one missing and one extra. These match `tmp/accuracy-development.json` from the prior sprint; no regression is claimed as an improvement. The 67 missing slots on variations remain unresolved structured-extraction limitations. The new lossless textual path does not make those structured slots correct. Results: `tmp/correction-existing83.json`.

## Validation and visual evidence

Final command results are recorded in the completion addendum below. Browser checks exercise the actual existing UI, actual OCR, correction invalidation, original source preservation, unknown-field retention, unsupported saving fallback, digital/scanned PDFs, blank-image fallback and synthetic-only local processing. No real patient image was copied into the repository or transmitted.

Before/after captures: `qa/document-correction/before/` and `after/`. The report UI changes are localized to the existing text-review disclosure and explanation content. Homepage, pregnancy-kit application code, global CSS, tokens, themes and unrelated modules were not modified during this correction. Source image/page navigation remains in the existing review; exact boxes are used only when coordinates refer to the original pixels.

`/app/bujhi` was inspected locally, but an authenticated non-production Supabase session was not available. Its production `AccountReportReview` component was tested via the existing synthetic QA route; the fallback `MedicalEntry` is shared with legacy. This does not constitute authenticated live route/commit validation. No security controls were bypassed. Missing backend configuration does not block local explanation.

## Exact files changed for this correction

Production:

- `src/features/bujhi/document-understanding.ts` — new text envelope/fact extraction, lossless wording and uncertainty.
- `src/features/bujhi/DocumentTextReview.tsx` — existing-style editable full-text check.
- `src/features/bujhi/DocumentExplanation.tsx` — shared bilingual source-grounded explanation.
- `src/features/bujhi/ocr-retry.ts` — bounded local grayscale retry preparation.
- `src/features/bujhi/types.ts` — additive document/attempt contracts.
- `src/features/bujhi/ocr-parser.ts` — attach text envelope/source locations; abstain on unresolved historical columns.
- `src/features/bujhi/ocr-service.ts` — bounded retry, retained attempt text and appropriate geometry.
- `src/features/bujhi/ImageMedicalEntry.tsx` — readability gate replaces saveability/Hb gate; honest unreadable fallback.
- `src/features/bujhi/AccountReportReview.tsx` — integrate full-text correction/explanation in existing disclosure.
- `src/features/bujhi/ReportReview.tsx` — text check permits explanation, separates date/save requirements, retains source/retry text.
- `src/features/bujhi/ReportUnderstanding.tsx` — reuse shared document explanation within existing learn view.
- `src/features/bujhi/ReportOverviewCard.tsx` — optional explicit language for review output.
- `src/features/bujhi/DocumentCapture.tsx` — additive combined document envelope/attempts.

Tests/data/documentation:

- `src/features/bujhi/report-understanding.test.mjs` — six new contract/safety regressions.
- `src/features/bujhi/validation.test.mjs` — update explicit test module loader for the real new dependency; preserve assertions.
- `tests/fixtures/bujhi/document-correction/{generate,evaluate,holdout,journey,pdf-journey,accessibility}.mjs` — synthetic fixtures, answer-key-isolated real OCR scoring and UI checks.
- `tests/fixtures/bujhi/document-correction/cases.json`, `reports/{verification,written,unknown,incomplete,chemistry,urine,no-hb,ultrasound,cbc-history,multi-column,unreadable}.png`, `reports/written-{digital,scanned}.pdf`.
- `tests/fixtures/bujhi/document-correction/unseen/{cases.json,source-freeze.json,reports/{memo,non-colon,mixed-memo,empty-scan,bangla-memo}.png}`.
- This report and `docs/bujhi/qa/document-correction/**` screenshots/metrics.
- Existing medical-entry regression execution refreshes its four synthetic screenshots under `docs/bujhi/qa/phase1/`; earlier documentation and kit work remain preserved.
- Temporary diagnostics, baseline capture utilities and logs: `tmp/correction-*`. They contain synthetic material only and are not production source.

The existing working tree has many prior Phase 0–2/report/kit modifications; `git diff` against HEAD includes those earlier changes and is not a list of changes made in this correction. No package/lockfile dependency changes were needed.

## Limits and delivery scope

This resolves the reproduced synthetic read-but-no-saveable-field failure. It is a local demonstration of extraction, user correction and source-grounded educational explanation. Unknown source prose remains quoted where no reviewed bilingual definition exists. OCR mistakes, missing handwriting, tiny/scanned tables, row/column ambiguity, page rendering limits and hidden source content remain possible. Actual screen readers, native camera devices and live authenticated persistence are not validated here. No universal completeness, diagnostic accuracy, clinical readiness or production release claim is made. Unapproved evidence rules and all automatic kit interpretation remain inactive.

Reference sites supplied by the user were inspected for functional context only: [SlidesPilot report summarizer](https://www.slidespilot.com/features/ai-medical-report-summarizer) and [Symplicured report analysis](https://www.symplicured.com/medical-report-analysis). They were not used as clinical evidence, copied designs or processing services. Matching implementation references: [Tesseract v7 API](https://github.com/naptha/tesseract.js/blob/v7.0.0/docs/api.md), [v7 performance guidance](https://github.com/naptha/tesseract.js/blob/v7.0.0/docs/performance.md), [PDF.js v5.4.624](https://github.com/mozilla/pdf.js/releases/tag/v5.4.624). Existing research inventory/evidence registry and education templates were reused without new acquisition or clinical rule activation.

## Completion addendum

| Gate | Actual result | Evidence |
| --- | --- | --- |
| Full unit suite | **832 passed, 0 failed, 0 skipped** | `tmp/correction-unit-final.log` |
| Focused extraction/explanation, evidence registry and geometry | **32 passed, 0 failed** | `tmp/correction-focused.log` |
| Existing medical-entry and manual-kit browser regressions | **14 passed, 0 failed** | `tmp/correction-regressions.log` |
| New actual-UI OCR | **15 readable cases passed** across the ten correction fixtures and five additional local holdouts; **account component and unreadable fallback passed separately** | `tmp/correction-browser-final.log` records the 15 successful cases followed by a test-selector failure at the account preview; `tmp/correction-final-edge.log` records the two corrected edge checks. Do not describe this as one uninterrupted passing run. |
| Digital/scanned PDF actual UI | **2 journeys passed**, each two pages; source selector and checked full-text explanation | `tmp/correction-pdf-browser.log` |
| Bangla/English accessibility | **3 configurations passed** at 320/390/1440, keyboard input, extra-large text, high contrast, focused view, reduced motion, all three themes, no horizontal overflow and **0 scoped axe violations** | `tmp/correction-accessibility-final.log` |
| Typecheck | **Passed, exit 0**, after restoring build-generated `next-env.d.ts` to the existing development imports | `tmp/correction-types-restored.log` |
| Changed-file lint | **Passed, exit 0** | `tmp/correction-lint-changed.log` |
| Full repository lint, excluding temporary tooling and copied PDF vendor assets | **Passed, 0 errors, 2 existing unused-import warnings** in `tests/fixtures/bujhi/phase2c/phase2c-account-protected.mjs` and `phase2c-failures.mjs` | `tmp/correction-lint-final.log`; command: `eslint . --ignore-pattern 'tmp/**' --ignore-pattern 'public/pdf/**'` |
| Production webpack build | **Passed, 86/86 pages generated** | `tmp/correction-build-final.log` |
| Dependency audit | **Production: 0 findings. Full audit: 7 moderate, 0 high, 0 critical** | `tmp/correction-audit-production.json`, `tmp/correction-audit.json`; no broad dependency upgrade performed |
| Protected UI comparison | **0 differing pixels outside documented existing overlay regions** on homepage and first kit question at 1440 px | `tmp/correction-protected-masked.log`; raw initial comparison logged 25,932 homepage pixels and 36,571 kit pixels around the existing floating Adapt dock and development badge. Exclusions: homepage y≥1626; kit y≥1000 and x&lt;160/y≥936. Raw captures retained; this is not a claim of full-page byte equality. |

The first unit run failed nine tests because its explicit VM loader did not include the newly introduced document module; the actual module was added to the test loader and all existing assertions retained. Initial browser checks exposed test timing/selector issues: input preview was asynchronous, account preview uses a different existing image wrapper, and iterating a shrinking exclusion locator skipped elements. These test harness issues were corrected, and the affected paths were rerun. They are not hidden as product successes. The final unreadable test uses real blank-image OCR and the sparse retry; no artificial result is injected.

Accuracy artifacts are retained next to screenshots as `qa/document-correction/{before-accuracy,after-accuracy,unseen-accuracy,existing83-regression}.json`. These contain synthetic text only. Additional logs remain local under `tmp/`. Existing clinical-evidence and kit recognition gates are unchanged and inactive. The delivery is ready for a **local engineering demonstration**, with the extraction/authentication/assistive-technology limitations above still open. It is not approved for production or clinical use.

Local demonstration: `http://localhost:3000/demo/bujhi/legacy` → Scan Report → choose `tests/fixtures/bujhi/document-correction/reports/verification.png` → consent and read → review complete document text → check it against the source → Explain it. Account-component demonstration: `http://localhost:3000/demo/bujhi/qa-preview#report-review`, with the same synthetic file and review checkbox. All operations stay local; no commit/push/deployment was performed.
