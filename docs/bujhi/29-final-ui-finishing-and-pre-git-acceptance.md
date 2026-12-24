# Final UI finishing and pre-Git acceptance — 24 December 2026

Local workspace: `F:\prohor-main`; branch `feature/bujhi-virtual-lab`; HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`. Earlier Phase 0–2 implementation, research and audit records are preserved. No commit, push, merge, deployment, database change or dependency change was made in this finishing task.

## Three reported defects

| Defect | Result and evidence |
|---|---|
| Back/processing heading collision | Fixed locally in the report workspace. The inherited grid gap was zero. Measured separation changed from 0 to 24 px; genuinely applied extra-large text gives 30 px. Bangla heading uses the existing language-specific leading token. See `qa/finishing/before/processing.png`, `after/processing.png`, `after/processing-large.png`, `targeted.json`. |
| Scattered measurement actions | Aligned shared desktop columns and labeled mobile rows. Primary Check, secondary inline Correct, supporting Source/Exclude. Confirmed rows remove redundant Check. Inline edits cover value, unit, printed reference and optional test name; educational explanation requires no observation date or saving metadata. Uncertain rows remain separate. See `before/rows-preview.png`, `after/rows-preview.png`, `after/understand.png`. |
| Forced/cropped preview | Starts fitted to the whole page; Fit width, original-image zoom percentage, responsive nonwrapping toolbar, long filename, expanded existing dialog, page selection and Escape/focus return are tested. Explicit source selection reveals the correct page and retains accurate available geometry. See `after/expanded-source.png`, `pdf-regression.json`, `targeted.json`. |

A related local progress defect was also fixed: the existing four-column rule was allocating space for three steps. The workspace now uses three columns, with measured localized label containment across all requested widths.

Original file preservation was checked with SHA-256 `a4d58d6c5c4a950c492ca05e87c9d451cd8cf6da550f81a1aa05ce04b0ecc4e5`. Zoom, fit and highlights change the view only. Highlight normalized coordinates remained stable through zoom. Native PDF page wrapping had discarded geometry; the narrowly scoped fix maps already-associated PDF spans through the renderer's affine transform and preserves trustworthy OCR boxes. It does not create field associations or alter extracted medical values. Scanned/ambiguous geometry explicitly falls back to page-only navigation rather than claiming an exact highlight.

Account saving remains restricted to the existing original hemoglobin contract and a currently reviewed hemoglobin label. Renaming an unsupported measurement cannot expand saving; renaming or rejecting hemoglobin cannot save a mislabeled result. Explanation remains independent of that contract.

## Verification

| Gate | Result |
|---|---|
| Full unit suite | 851 passed, 0 failed, 0 skipped (`tmp/finishing-unit-final.log`) |
| Focused report/geometry/save tests | 34 passed (`tmp/finishing-focused-final.log`); separate evidence/geometry suite 4 passed |
| Existing browser regressions | 18 passed, 0 failed, 0 skipped; real OCR, image transforms, manual kit and draft/review navigation |
| Actual document journeys | 10 passed: CBC, urine, OGTT, thyroid, liver/kidney, written ultrasound, antenatal, mixed pages, Bangla, low-quality safe recovery (`journeys.json`) |
| PDF / multi-image browser regressions | 3 passed: native multi-page PDF, scanned PDF actual OCR, two images; page correspondence, available highlight, expanded page navigation, summary and Back |
| Responsive / accessibility matrix | 84 passed: seven widths 360/390/768/1024/1366/1440/1920 × Bangla/English × three themes × regular/enlarged combined Adapt modes (`responsive.json`) |
| Progress-label matrix | 84 passed; measured three-column placement, label containment, no unintended page overflow (`progress-labels.json`) |
| Keyboard and text resizing | Bangla 320, English 768/1440; actual 200% root text in verification and explanation; stronger contrast, focused view, extra-large text and reduced motion passed |
| Targeted screenshot reproduction | Actual browser OCR, inline corrections, confirmed actions, long filename, fit/zoom, expanded Escape/focus, meaningful current-value summary, Back and no unexpected write requests passed |

The responsive matrix verifies actual computed root fonts of 16 and 20 px and the applied contrast/focused/spacious/relaxed/reduced-motion preferences. Scoped axe checks cover verification and explanation at 390 px in both modes, plus the keyboard/200% checks. This is browser automation and semantic accessibility evidence, not physical screen-reader/user acceptance or WCAG certification.

An initial preference run used a generic storage event that Adapt correctly ignored. It is retained as `responsive-initial-ineffective-preferences.json` and is excluded from enlarged-mode acceptance. The corrected run uses a real StorageEvent and asserts actual preferences/font size. Screenshot caret hiding also caused a development hydration artifact; final scripts preserve the caret and retain strict no-write assertions. Failed attempts remain in local logs.

## Accuracy and unresolved limits

Fresh actual OCR/PDF evaluation remains **60/66 exact values, 43/50 literal units, 26/31 exact decimals, 66/66 labels, zero missing observations, six incorrect nonempty associations and zero extra findings**. These match the previous baseline. Per-category/format details are in `development-metrics.json`; extracted predictions are retained separately. The earlier unseen holdout result **10/16** is carried forward, not presented as a fresh holdout evaluation. No holdout answers were used to tune this UI task.

Successful corrected journeys do not convert raw OCR errors into accurate extraction claims. CBC still needs two corrected inputs and one individual check in the ten-case demonstration; urine one correction; Bangla two corrections and two individual checks. Other readable development cases use consolidated verification; low-quality input safely recovers. These curated synthetic cases do not establish general medical accuracy.

Automated interpretation of pregnancy kits and unapproved clinical rules remain inactive. No new clinical thresholds or research acquisition were introduced. Complex tables, ambiguous date columns, unsupported terms and inaccurate OCR remain limitations; advanced reconstruction is deferred. Numerical printed-range comparisons remain educational source comparisons, not diagnosis or clinician confirmation.

## Authentication and release status

Live authenticated acceptance remains blocked by missing authorized local non-production Supabase configuration. Required public configuration names: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Configure an authorized non-production project and synthetic user/session, restart locally, then verify authenticated `/api/me`, authorized review/commit, reload persistence, duplicate prevention and ownership boundaries. No secrets were printed and no security controls were bypassed. The synthetic QA preview is not proof of live authenticated persistence.

Core local processing and the three finishing defects pass the scoped gates above. Clinical approval is absent. Production release and unconditional pre-Git acceptance are **not declared**: live authentication/persistence, extraction generalization and independent clinical/accessibility acceptance remain open. Continue with the local curated demonstration only with explicit uncertainty/correction safeguards. Do not begin new phases or publish without user approval.

## Task files and evidence

Production files changed by this finishing task (earlier dirty files are not attributed here):

- `src/features/bujhi/SourcePreview.tsx`
- `src/features/bujhi/source-preview.module.css` (new)
- `src/features/bujhi/source-preview-layout.ts` (new)
- `src/features/bujhi/ExtractedResultsReview.tsx`
- `src/features/bujhi/extracted-results.module.css`
- `src/features/bujhi/AccountReportReview.tsx`
- `src/features/bujhi/account-save-eligibility.ts` (new)
- `src/features/bujhi/ReportUpload.tsx`
- `src/features/bujhi/report-workspace.module.css`
- `src/features/bujhi/ReportReview.tsx`
- `src/features/bujhi/document-pages.ts` (geometry/provenance only)

Tests: `src/features/bujhi/report-understanding.test.mjs`; `tests/fixtures/bujhi/acceptance/journey.mjs`; new `finishing-targeted.browser.mjs`, `finishing-responsive.browser.mjs`, `finishing-pdf.browser.mjs`, `finishing-progress.browser.mjs` in that acceptance directory. Documentation: this file and `qa/finishing/`. Temporary finishing runners and logs under `tmp/` remain local and should not be staged wholesale.

The homepage, pregnancy-kit module, global styles, tokens, typography definitions, shared AppDialog and unrelated modules were not edited by this task. This does not erase earlier authorized changes already in the working tree. Source hashes and the artifact manifest are stored beside the evidence; cumulative Git status is explicitly separate from the task-only file list.

## Final engineering and preservation gates

- Full lint: exit 0 (`lint-delivery.log`). Final standalone typecheck after restoring Next's local development type imports: exit 0 (`typecheck-delivery.log`). Production webpack build: exit 0, 86 static pages generated (`build.log`).
- Fresh production-only dependency audit: zero vulnerabilities. Full dependency audit: seven moderate development-tool findings, zero high/critical. These are minimatch and six TypeScript ESLint chain entries; advisory IDs GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4. They remain unresolved; no broad dependency upgrade was made in this UI task. Full audit exits 1 as expected for outstanding findings; production-only audit exits 0.
- Cross-module browser check passed actual OCR, keyboard/focus, summary/Back, local visit-question duplicate prevention, Poth copy and an explicitly unsent generic Barta draft. No report data was transmitted and no unexpected write requests occurred.
- Protected homepage/kit screenshots were compared against the previous accepted local captures. Raw differences are retained: homepage 36,571 pixels, kit 25,947. All differences lie in x<750,y>=936 (shared assistive-dock rendering/development badge region); zero differences outside that explicitly excluded region. Main content was visually inspected. This is not a claim of unmasked full-image pixel identity. See `protected-ui.json`, `visual-comparison.json`, and before/after homepage/kit captures.
- Task-scoped Git whitespace check passed. The cumulative workspace contains substantial preserved earlier changes; do not stage all of it. Branch, origin and HEAD remain as recorded above.

Working integrated local demonstration: <http://127.0.0.1:3000/demo/bujhi/qa-preview>. This uses the existing application shell with synthetic QA context, not a bypass of `/app/bujhi` authentication. The authenticated route remains unavailable without authorized configuration.

Artifacts and exact file hashes: `qa/finishing/artifact-manifest.txt` and `qa/finishing/task-files.json`. Representative final visuals: `after/upload.png`, `after/processing-large.png`, `after/rows-preview.png`, `after/expanded-source.png`, `after/understand.png`. The full matrix retains viewport screenshots at the requested widths.
