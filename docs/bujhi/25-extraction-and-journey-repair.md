# Bujhi extraction and journey repair

December 23, 2026. Local checkout: `F:/prohor-main`, `feature/bujhi-virtual-lab`, HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`. This corrects the previous completion claim: preserving and displaying OCR text was insufficient. The user's screenshots show placeholders and corrupted words being promoted into repeated explanation cards. This delivery is engineering work for local review, not clinical validation or production approval.

## What failed

The single-image path supplied the original File, or the user's reversible adjustment, to OCR. Its small visual preview was not the OCR input. PDF rasterization remains separately bounded; small text on scanned PDFs can still be limited by that raster resolution. Browser zoom in an attached screenshot cannot establish the uploaded file's actual resolution. The exact user-uploaded original is still unavailable; the previously authorized synthetic equivalent was used. No browser screenshot was misidentified as an original medical report.

The underlying problems were:

1. Tesseract could return high average confidence while merging two columns into one line. A label from one column and a value from another could not be associated safely by a line regex. Dense, small glyphs were not adequately prepared, and OCR selection primarily used confidence/length.
2. The generic document parser treated almost any colon pair as a fact. Empty fields, `FirstName`, example emails and unsupported fragments entered explanation output. Confidence applied to structured measurements was not applied to generic written facts.
3. The first nonempty OCR line became the document title, including isolated fragments. Identity information, metadata, actual results and missing data had no separate presentation roles. Duplicate cards and repeated disclaimers substituted for a useful summary.
4. Users faced multiple upload substeps, hidden source images, an advanced full-text editor as the main verification task, and four progress stages including saving. Back navigation and state retention were incomplete.
5. The account component mixed general document explanation with its much narrower Hb-only persistence form, and explanatory text could occupy a narrow source column while the opposite column was empty.

Baseline evidence includes the supplied real failure screenshots, a real Chromium/Tesseract run on five newly created dense-form/table fixtures, and protected-route captures in `qa/extraction-repair/before/`. No matching pre-change expanded-report screenshot was captured for each new fixture; before OCR metrics are actual saved predictions, not reconstructed output or a restored old UI.

## Source-code corrections

### Local extraction

The original is retained unchanged. A bounded preparation candidate detects dark ink bounds, retains padding, corrects modest detected skew, enlarges small glyphs, and applies mild grayscale contrast adjustment. Analysis is sampled at a bounded size; the prepared image targets a maximum 3000 px edge with bounded pixel allocation, including rotation padding. Uncertain/dark boundaries do not justify inventing a document outline. This is ink-bound analysis, not a validated perspective-correction/document detector.

Dense multi-label layouts can additionally receive two bounded column reads using a detected low-ink gutter. Separate label/value lines are joined only when the immediately lower line is aligned, close enough and not another label. Regions are not assigned medical meanings by their position. Competing columns remain uncertain. Candidate selection considers text confidence, useful words and reduction in merged-label ambiguity, never whether a medical field can be saved. The existing geometry-based explicit-header table parser is reused. Historical date-column reconstruction remains unresolved; those rows are retained without a guessed time association.

Low-confidence, sparse reads can receive a grayscale/sparse-segmentation retry. A very poor short read can try quarter-turn orientations. EXIF orientation and existing manual rotation remain available. All attempts are bounded, local and cancellable; retry failures retain the initial read. No generative reconstruction, remote OCR, paid service or new dependency was introduced. English-only recognition is considered for mostly English dense forms; original mixed English/Bangla recognition is retained for mixed-language input. Alternative engines were not installed without evidence that they would improve this task enough to justify their dependency/performance cost.

Automatic preparation does not establish that an image is clinically valid. Perspective warping, arbitrary handwriting recognition and validated general noise-removal performance are not claimed. Destructive smoothing was not added because small decimal marks can be erased.

Word/line confidence and source geometry now accompany generic document facts. Prepared-image coordinates can be mapped back through the known crop/scale/skew transform; verification offers “Show on source image” where that mapping exists. Coordinates are not fabricated for unsupported transforms or arbitrary PDF source geometry. Original raw text, assembled review text, OCR alternatives and user corrections remain distinct. Numeric strings are not rounded, converted or guessed.

### Understanding and uncertainty

Every generic item has a role: **result, metadata, patient information, template, or uncertain**. Sample names/emails, date placeholders, empty boxes and signatures are excluded from findings. Unsupported labels and low-confidence words are retained as uncertain; unsupported numeric-looking text is not silently promoted into a measurement. Exact duplicate facts are suppressed. A global review checkbox does not remove the confidence/template gates. A user can correct or exclude an individual item; editing invalidates review, and the original OCR remains available.

The summary identifies the document's purpose and meaningful recorded information. A blank pregnancy-verification form is explicitly explained as a form to be completed, with no established pregnancy status. Patient identity and source details stay secondary. Measurements use existing educational definitions and only justified printed-interval comparisons. Written impressions/recommendations are source statements, not app-generated treatment advice. Unfamiliar terminology remains available without a fabricated interpretation. Placeholder and uncertain items are grouped once rather than repeated as generic clinical cards.

The shared text review/explanation is used by single-image, digital/scanned PDF, multi-image and account-component paths. The persistence contract remains unchanged: local explanation does not require Hb or a database connection, and the account's supported save fields were not expanded. No clinical-evidence rule or kit recognition capability was enabled.

### Upload → Verify → Understand

The progress component shows three primary stages. A chosen photo begins processing once its preview and applicable consent are ready. Rotation/cropping, quality details, raw OCR, alternatives and complete-text editing are secondary controls. Quality advice does not claim to prove a valid result. Users can stop, retry, replace a report, return to upload, resume verification and revisit completed stages.

Verification opens the existing source preview, uses the established desktop source/review layout, and presents individual correction controls without requiring users to reconstruct an entire document. Explanation reuses the current typography, colors, tokens and components. Report content width is made consistent; mobile remains a single column. Screenshots are captured at normal browser scale. Explicit Adapt language preferences override browser-locale Auto selection; original medical source wording is not silently machine-translated into invented Bangla prose.

Button and browser Back preserve the selected file, reviewed values, corrections and checks. They do not launch another worker. Report-specific history listeners ignore navigation to unrelated paths. Reload/exit protection covers unsaved edits; normal in-memory state is not persistent photo storage. Account verification keeps its upload component mounted, offers resume verification, and exposes optional supported saving after the explanation. No unrelated application shell, homepage, pregnancy-kit layout, global CSS or token definitions changed.

## Measured extraction results

All fixtures are synthetic and contain no real patient data. The evaluator calls the actual browser OCR service. Answer keys live only in offline fixture/scoring files; no filename, key, expected value or scenario ID is used by production extraction. The five new initial fixtures cover a colored blank pregnancy form, a completed dense form, a skewed chemistry photo, an unfamiliar screenshot with patient placeholders, and a geometry-based table. The engine was developed against these five, so they are development checks, not independent validation.

The table below scores the **generic document envelope that feeds explanation**, not the broader union of structured measurement candidates. This avoids mixing denominator definitions from the earlier scorer.

| Metric, same five files | Before | Final |
| --- | --- | --- |
| Labels recovered | 4/18 | 18/18 |
| Exact candidate values | 2/18 (11.11%) | 17/18 (94.44%) |
| Exact decimal values | 2/10 (20%) | 9/10 (90%) |
| Units, case-sensitive after whitespace normalization | 2/10 (20%) | 8/10 (80%) |
| Units, case/whitespace-normalized diagnostic metric | 2/10 | 9/10 |
| Missing candidate labels | 14 | 0 |
| Findings actually promoted | 5 | 13 |
| Correct promoted findings | 2 | 13 |
| Field precision for promoted findings | 2/5 (40%) | 13/13 (100% observed) |
| Field recall for the 17 expected result statements | 2/17 (11.76%) | 13/17 (76.47%) |
| Spurious promoted items / operational “false findings” | 3 | 0 |
| Promoted findings on the blank template | 1 | 0 |
| Explicitly uncertain items | 0 | 4 |

“False findings” here means an explanation item without a matching expected result label/value/unit, including template/empty entries previously promoted into cards. It does not mean an independently adjudicated diagnostic error. Result recall excludes a method/metadata item, whereas exact candidate-value scoring includes it. Precision is not an accuracy claim beyond these examples. The case-folded unit metric is shown only for continuity/debugging; it must not hide clinically meaningful unit-case differences.

The final mismatch is not hidden: in the skewed chemistry example, ALT was read as `21.6 UL` instead of a separate value and `U/L` unit. That item is uncertain and not promoted. TSH's unit casing also differs, and TSH/Urea plus a table ALT item remain uncertain under the confidence gates. The individual editor was tested with explicit source-based correction of the ALT value/unit, invalidation of the prior check and preservation of original OCR. An earlier intermediate build recovered 18/18 values; the **final 17/18 result** is reported rather than selecting the better intermediate run.

Three additional held-out synthetic documents were created after the core engine changes, with a source hash inventory: a serif-font laboratory table, a written visit record and an unfilled clinic form. No answer-value tuning followed. Held-out results: **7/7 candidate values, 3/3 decimals and case-sensitive units, 6/6 correct promoted result statements, 0 spurious/template findings**. All three were also exercised through the actual UI. This small local holdout is not clinician validation or an independent generalization study. Later changes concerned navigation/UI and source coordinate display, not those answer values.

Artifacts: `qa/extraction-repair/{metrics-before,metrics-after,metrics-holdout,ocr-before,ocr-after,ocr-holdout}.json`. These preserve actual predictions and uncertainties. Do not interpret zero missing labels as complete medical extraction: an uncertain label can exist while its value/unit remains unusable. OCR confidence is an engine flag, not a probability of clinical correctness.

The existing 83-file corpus was reprocessed with the existing structured scorer. All 83 files processed, including the three-page mixed-record challenge. Its aggregate covers 82 BD-labelled files/350 expected slots: 283 labels, 272 exact values, 272 units, 281 printed intervals, 63/66 decimals, 67 missing slots, 3 extras and 270 exact rows. These scores match the prior development run. All 47 base PDFs retained 186/187 exact rows. Existing hard photograph/table variations still have missing structured information. The new document envelope does not turn those missing structured results into correct measurements. Artifact: `qa/extraction-repair/existing83.json`.

## Real browser acceptance

`tests/fixtures/bujhi/repair/journey.mjs` exercises eight newly created documents, including the three held-out files, through actual Upload → Verify → Understand. It checks automatic consented OCR, visible source, blank-form safety, corrections, browser Back, return-to-upload/resume, retained checks and worker-request counts showing no unnecessary re-OCR. It also runs Bangla/320/Quiet Garden, English/390/Morning Mist and English/1440/Original Rose with high contrast, extra-large text, focused view and reduced motion. All tested layouts reflow and scoped axe checks have zero violations. Native screen readers and physical mobile camera hardware remain untested.

`documents.mjs` verifies automatic reading after consent for two-page digital PDF, two-page scanned PDF and two images, source-page switching, explanation and Back. It verifies the account component's blank-form separation and button/browser Back. `recovery.mjs` verifies cancellation retains the photo, explicit retry works, and an unreadable image never receives a fabricated summary. Separate targeted reruns verify prepared-image source highlighting and correction of a decimal/unit while retaining original OCR.

Screenshots of all three stages at 1440 px, mobile/Adapt views, PDF/multi-image verification, account verification and unreadable recovery are in `qa/extraction-repair/after/`. The browser viewport scale check is 1; these are not screenshots at the very small browser zoom shown in the failure report. Initial protected screenshots and final comparison use the same 1440 px viewport. Homepage raw pixel difference: **0**. Kit: **25,947** raw differing pixels confined to the existing floating Adapt dock and development badge; after the explicit exclusions, **0** differing protected-content pixels. Exclusions: kit y≥1000 and kit x&lt;160/y≥936. Raw PNGs and `visual-comparison.json` are retained. No whole-page byte-equality claim is made for that kit pair.

## Validation commands and results

Commands use the existing portable Node directory `tmp/phase1-tools` on PATH and existing npm CLI `tmp/npm-tools/package/bin/npm-cli.js`. No dependency installation or upgrade was required.

| Gate | Result and evidence |
| --- | --- |
| Full existing unit suite | **837 passed, 0 failed, 0 skipped**, using `node --test --test-concurrency=2` with the exact file/glob list from `test:unit`. `tmp/repair-unit-final2.log`. |
| Focused extraction, safety, evidence registry and geometry | **37 passed, 0 failed**. `tmp/repair-focused-final.log`. Includes placeholder/identity exclusion, low-confidence fragments, duplicate suppression, aligned form joins and reversible source coordinates. |
| Existing browser regressions | **18 passed, 0 failed**, file concurrency 1: 10 medical-entry, 4 upload/preprocessing and 4 manual-kit cases. Final layout: `tmp/repair-layout-regression.log`. |
| New UI journeys | Eight document cases and three bilingual/Adapt configurations passed after final layout changes. `tmp/repair-layout-browser-final.log`. Four PDF/image/account paths passed in `tmp/repair-layout-documents.log`. Cancellation/unreadable recovery passed in `tmp/repair-recovery.log`. Source/correction targeted reruns are separately logged. |
| Typecheck | **Passed, exit 0**, after restoring build-generated type imports. `tmp/repair-delivery-types.log`. |
| Lint | **0 errors, 2 existing unused-import warnings** in previous Phase 2C fixture scripts. `tmp/repair-lint-final2.log`. Final changed-file lint also passed, exit 0, no warnings: `tmp/repair-delivery-lint.log`. |
| Production build | **Passed**, compiled successfully and generated **86/86** static pages. `tmp/repair-layout-build.log`. |
| Dependency audit | Production: **0**. Full audit: **7 moderate, 0 high, 0 critical**. `tmp/repair-audit-production.json`, `tmp/repair-audit.json`. Existing dev findings remain; no forced/broad update. |

An initial unrestricted parallel unit run exhausted memory in three database test processes; the complete suite passed when rerun with bounded concurrency. Initial simultaneous browser runs also produced navigation timeouts, and one invalid upload-list markup regression was found and fixed. A test selector needed adjustment when correction controls became secondary. These failed attempts are retained in local logs and are not counted as passes. Existing assertions were preserved or updated for the intentionally changed automatic-reading/expanded-source contract; no OCR output was mocked to satisfy acceptance.

Final visual inspection found that written-document verification still occupied the source column despite passing functional checks. It was moved into the existing right review column, and the empty structured-measurement panel was hidden for written-only documents. Manual antenatal guidance remains available; a regression caught during this adjustment was fixed and the full 18-case browser suite rerun. The recaptured `after/dense-completed-verify.png` was visually inspected: original image on the left, individual verification on the right, no competing interface. The final preview returned HTTP 200, branch and HEAD remained unchanged, and no build-generated `next-env.d.ts` modification remains.

## Exact modified files in this repair

Production files added:

- `src/features/bujhi/ocr-preparation.ts` — bounded preparation, gutter analysis and inverse source mapping.
- `src/features/bujhi/ocr-form-lines.ts` — conservative geometry-based label/value joins.

Production files modified:

- `src/features/bujhi/ocr-service.ts`, `types.ts` — bounded attempts, confidence/geometry, assembled review text and retained originals.
- `src/features/bujhi/document-understanding.ts` — result/metadata/patient/template/uncertain roles, deduplication, title selection and confidence gates.
- `src/features/bujhi/DocumentTextReview.tsx`, `DocumentExplanation.tsx` — focused individual review, secondary complete-text editing, useful summaries and grouped uncertainty.
- `src/features/bujhi/ReportUpload.tsx`, `ImageMedicalEntry.tsx` — automatic consented extraction, secondary adjustments, cancellation/retry and retained source.
- `src/features/bujhi/WorkflowProgress.tsx`, `MedicalEntry.tsx` — three report stages, revisiting upload/review and exit to Bujhi.
- `src/features/bujhi/ReportReview.tsx`, `ReportUnderstanding.tsx`, `SourcePreview.tsx` — source visibility/highlighting, state-preserving history, language preference, optional saving and removal of irrelevant zero-result counters.
- `src/features/bujhi/AccountReportReview.tsx` — reuse shared document review in the existing source/review columns; optional saving after explanation; upload and history retention.
- `src/features/bujhi/DocumentCapture.tsx` — same envelope/evidence for combined pages; automatic reading after page consent; safe cancellation.

Tests and artifacts:

- `src/features/bujhi/report-understanding.test.mjs` — five additional semantic/geometry regressions.
- `src/features/bujhi/medical-entry.browser.test.mjs`, `upload.browser.test.mjs` — adapt existing real-browser assertions to automatic reading, secondary adjustments and the expanded original source; manual-kit tests/source unchanged.
- `tests/fixtures/bujhi/document-correction/evaluate.mjs` — expose actual OCR mode, evidence, attempts and review text in offline diagnostics.
- `tests/fixtures/bujhi/repair/{generate,holdout,metrics,journey,documents,recovery}.mjs`.
- `tests/fixtures/bujhi/repair/cases.json`, `reports/{placeholder-form,dense-completed,chemistry-photo,unknown-screenshot,geometry-table}.png`.
- `tests/fixtures/bujhi/repair/holdout/{cases.json,source-freeze.json,reports/{written-visit,serif-lab,unfilled-clinic}.png}`.
- This report and `docs/bujhi/qa/extraction-repair/**` metrics/predictions/screenshots. Existing browser suites also refresh their standard synthetic outputs under `docs/bujhi/qa/phase1/`.
- Temporary local commands and diagnostics: `tmp/repair-*`.

The working tree also contains earlier Phase 0–2/report/kit work. A diff against HEAD includes those prior changes; it is not the repair-only file list. No global CSS, design tokens, homepage code, pregnancy-kit application code, unrelated module, database contract, package manifest or lockfile was changed for this repair. Build-generated `next-env.d.ts` changes are restored before delivery.

## Remaining limits and local demonstration

The final development set has four uncertain items, one non-exact value and two case-sensitive unit mismatches. They require source-based correction and are not presented as confirmed findings. Historical tables, tiny/blurred photographs, arbitrary perspective, handwriting and all possible form layouts are not reliably reconstructed. Explicitly labelled unfamiliar source information remains available without a specific medical explanation. Whole-document completeness cannot be certified by OCR. Generated text does not authenticate a document or establish pregnancy/fetal status.

Live authenticated `/app/bujhi` saving was not tested because an authorized local non-production Supabase session/configuration was unavailable. The actual account component was tested through the existing synthetic QA route, and local explanation remains available without saving. No authentication/security bypass or expanded persistence contract was introduced. Production release and clinical use remain unapproved. Native assistive-technology and physical-device checks remain open.

Local demonstration: `http://localhost:3000/demo/bujhi/legacy` → Scan Report → choose a synthetic PNG under `tests/fixtures/bujhi/repair/reports/` → consent → automatic reading → check/correct the presented items → Understand. Use `placeholder-form.png` to confirm that blank/sample fields are **not** pregnancy findings; use `dense-completed.png` to verify source-based written information and Back/correction retention. Account component: `http://localhost:3000/demo/bujhi/qa-preview#report-review`.

All clinical rules awaiting approval and all automatic pregnancy-kit recognition remain disabled. Everything is local. No commit, push, merge or deployment. This work is ready for local user review subject to the explicit limitations, not declared universally accurate from test counts.
