# Final Bujhi UX, accessibility and explanation repair

Local engineering validation, December 23, 2026. Repository `F:/prohor-main`, branch `feature/bujhi-virtual-lab`, HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`. Previous Phase 0–2 and report/kit work is preserved. No commit, push, merge or deployment.

## Cause and correction

The explanation had two parallel inputs: generic text facts and structured measurements. Checking the complete text enabled explanation but did **not** verify the structured measurements. The explanation then filtered out every pending structured measurement. Its generic summary called a document a blank/sample form whenever it had placeholder facts and no accepted generic results, without considering the structured CBC rows. Sample patient fields could therefore suppress a real laboratory document. This was a handoff/classification-precedence defect, not evidence that the uploaded image was a thumbnail.

Individual review also reused persistence validation. The document path already removed observation-date errors, but still required saving-related units and the general path required every remaining field to be checked or rejected. These constraints were inappropriate for educational explanation of a verified subset. Saving validation is now unchanged and separate from educational review: a readable value can be checked without an observation date, destination, category, or a fabricated missing unit. Missing or incompatible reference units still block comparisons.

Real browser tests exposed two further causes of unnecessary uncertainty. Source snippets had geometry-derived column spacing, while `valueTokenConfidence` compared exact whitespace; valid source matches were lost. Written findings contain phrases, while the matcher only accepted one word. Matching now normalizes whitespace, requires a unique source line and unique contiguous value phrase, and uses the lowest confidence among the phrase's words. The threshold remains 85. The explicit printed `/mm3` unit is now recognized. Missing/ambiguous matches remain uncertain.

The current source does not establish that stale state caused the supplied screenshot. A two-draft real-OCR test verifies independent state; history listeners now respond to their own report and ignore another active report's navigation. The original uploaded CBC is unavailable, so exact original-file reproduction is unverified. Before screenshots and measurements use a new synthetic CBC containing placeholder identity fields and genuine measurements, not a reconstructed original or real patient record.

## Working customer journey

The three existing stages remain Upload, Verify, Understand. File selection and informed local-reading consent trigger extraction automatically. Verification shows the original beside compact results on desktop; mobile uses a reflowing layout with persistent labels. Each result includes test, value, unit, printed interval and review status. Readable results are grouped for consolidated review; uncertain/conflicting results are separated and require an individual check if the user wants them included. They never block explanation of the checked subset.

One consolidated checkbox confirms eligible readable results and reviewed narrative text. It does not confirm low-confidence, ambiguous, conflicting or unreadable structured values. Inline correction exposes value and unit; corrections invalidate confirmation and retain source wording and history. Personal details, website text, template placeholders and duplicate exact rows in the same page/date/specimen context do not become findings. Distinct source contexts and conflicting results remain reviewable.

The opening explanation summarizes actual checked structured values. Individual results show the existing educational meaning, printed interval and justified comparison state. Missing printed-reference unit/context means no comparison, not a claim of normality. Source details, questions and read-aloud controls remain available through secondary disclosures. Raw OCR, alternatives, full-text editing, report settings and the expanded field editor are under Advanced controls. Source zoom, inline correction, Back and the primary explanation action remain accessible. The account component reuses the same result review and understanding components; its Hb-only save contract remains unchanged.

## Interaction measurements

Counts below exclude entering Bujhi/choosing Scan Report and operating the native file picker. Selecting a file counts as one action; consent, confirmation and explanation each count once.

| Same new CBC image | Before repair | After repair |
| --- | --- | --- |
| Minimal text-review path | Upload + consent + text checkbox + Explain: **4 actions** | Upload + consent + consolidated checkbox + Explain: **4 actions** |
| Structured results verified by that action sequence | **0/4**; only two generic text facts reached explanation | **3/4** structured results: WBC 6200 /mm3, MCV 88.4 fL, MCH 29.6 pg |
| Remaining value | The measurement cards remained pending | Hemoglobin 15.2 g/dL has value-token confidence **79** and stays uncertain |
| Include that genuinely uncertain value | Individual confirmation, plus any legacy blocking corrections | One source check, then Explain again; no date or save metadata |
| Per-result confirmations required for the three readable results | Separate structured confirmations in the legacy path | **0**; covered by one consolidated check |

The minimal path already had four clicks but produced the wrong result; claiming a reduced total from that path would be misleading. The improvement is useful structured explanation with the same four actions and no mandatory per-measurement confirmations. Reports with genuine uncertainty appropriately need additional inspection. The browser test also corrects a value inline, checks invalidation, and verifies that the original remains available.

## Extraction measurements

The existing five development fixtures were rerun using actual browser Tesseract. Their generic-envelope scores remain **17/18 exact values, 9/10 decimals, 8/10 case-sensitive units (9/10 case-folded), 13/13 correct promoted findings, 0 spurious promoted findings and 4 uncertain items**. No threshold was relaxed to improve recall. See `qa/final-ux/extraction-regression.json` and the prior report's denominator definitions.

Five new synthetic documents cover a CBC without a date and with placeholder identity, qualitative urine results, written ultrasound findings, pregnancy verification, and an unreadable laboratory value. The retained text/structured union contains **13/13 expected exact values, 4/4 decimals and 5/5 units**, with zero missing expected labels or incorrect value associations in that small corpus. This scores retained extraction, not automatic acceptance: Hb's 79-confidence value and the unreadable RBC fragment are excluded from consolidated review. It is not clinical validation or a general accuracy claim. Fixtures and answer keys are offline test inputs; production processing does not read them.

## Validation evidence

Logs are local `tmp/final-ux-*`; screenshots and regression JSON are under `docs/bujhi/qa/final-ux/`.

- Full suite: **840 passed, 0 failed, 0 skipped**, bounded concurrency 2 (`tmp/final-ux-unit-final.log`). Separate evidence-registry and source-geometry checks: **4 passed** (`tmp/final-ux-evidence-geometry.log`).
- Existing browser regressions: **18 passed, 0 failed**, including four manual-kit cases, local save/reload, ANC, source navigation and image adjustment (`tmp/final-ux-browser-delivery.log`). The explicit new Advanced disclosure is exercised before the existing advanced-save assertions; those assertions were retained. The initial default Edge run was blocked by a missing Edge installation; the successful run used the installed Chromium channel.
- Five new real-OCR document journeys: **5 passed**, with final screenshot recapture (`tmp/final-ux-journey-final.log`). Checks include the verified subset, explicit individual review of Hb without a date, inline correction invalidation, retained originals and browser Back. Development attempts caught an invalid test assumption about filling an unchanged value and the axe requirement for an explicit browser context; corrected runners were rerun, not counted as product passes.
- Two independent OCR drafts: passed (`tmp/final-ux-drafts-final.log`).
- Two-page digital PDF, scanned PDF, multiple images and account template review: four passed (`tmp/final-ux-documents-final.log`). An earlier run encountered a hidden-panel timing failure during development and was rerun after explicitly waiting for the upload panel.
- Bangla/320/Quiet Garden, English/768/Morning Mist and English/1440/Original Rose: **3 passed** for keyboard confirmation, explanation and Back; high contrast, extra-large text, focused view and reduced motion; no horizontal overflow and zero scoped axe violations (`tmp/final-ux-access-final.log`). Final screenshots are captured.
- Typecheck: **passed, exit 0** (`tmp/final-ux-types-delivery.log`). Changed feature and new-fixture lint: **passed, exit 0, no warnings** (`tmp/final-ux-lint-delivery.log`). After the final build, development type imports were restored and standalone typecheck and final changed-file lint passed again (`tmp/final-ux-types-restored.log`, `tmp/final-ux-last-lint.log`). No `next-env.d.ts` diff remains.
- Production build: **passed, exit 0**, compiled successfully and generated **86/86** static pages (`tmp/final-ux-build-final.log`). Fresh production dependency audit: **0 vulnerabilities**, with no dependency change (`qa/final-ux/production-audit.json`). This audit excludes development dependencies; no new full-audit clearance is claimed.
- A final history check found and fixed the retained-draft sequence Upload → resume draft → Understand → browser Back to Upload. The targeted real-OCR regression passed after the one-condition fix, including resuming the retained explanation and its checked values (`tmp/final-ux-history-final.log`). The final build includes that fix. Reopening a retained draft preserves its existing stage, which the test now checks explicitly.
- Additional **200% root text resize** at 768 px passed reflow and scoped axe checks (`tmp/final-ux-resize.log`, `after/en-768-200-percent-text.png`). The 320 px checks exercise narrow reflow; actual browser 400% zoom and native assistive technology were not operated.

Matching protected-route comparisons have **zero raw differing pixels** for both the Bujhi homepage and pregnancy kit. The comparison script retains its prior overlay exclusions, but this pair also matches without exclusions. The protected baseline was copied from the latest previous local delivery captures; no older design was restored. See `qa/final-ux/{protected-raw,visual-comparison}.json`.

At delivery the preview returned **HTTP 200**, the branch/HEAD remained unchanged and the existing dev server was left running. Global CSS and token files have no modifications. This is a completed local engineering repair with the limitations below, not clinical approval or production acceptance.

At the same 1440 px width and normal scale, the complete CBC verification screenshot decreases from **3088 px to 1665 px** tall. The explanation changes from 2103 px to 2384 px because it now includes three checked structured measurements instead of two text-only facts; no same-content height reduction is claimed for that page. `screenshot-dimensions.json` retains the dimensions. Final desktop verification and explanation screenshots were visually inspected, in addition to automated checks.

Before captures: `before/cbc-verify.png`, `before/cbc-understand.png`. After captures include all three stages for each new document, individually checked CBC, mobile/tablet/desktop Adapt states, PDF/image/account review and separate drafts. Screenshots use normal browser scale. Native screen readers and physical camera/mobile hardware were not tested; semantic/automated checks do not establish universal conformance.

## Exact files changed in this repair

New production files:

- `src/features/bujhi/explanation-review.ts`
- `src/features/bujhi/ExtractedResultsReview.tsx`
- `src/features/bujhi/extracted-results.module.css` (component-scoped layout only)

Modified production files:

- `src/features/bujhi/ReportReview.tsx`
- `src/features/bujhi/ReportUnderstanding.tsx`
- `src/features/bujhi/DocumentExplanation.tsx`
- `src/features/bujhi/DocumentTextReview.tsx`
- `src/features/bujhi/AccountReportReview.tsx`
- `src/features/bujhi/MedicalEntry.tsx`
- `src/features/bujhi/ocr-parser.ts`
- `src/features/bujhi/ocr-service.ts`
- `src/features/bujhi/ocr-word-confidence.ts`

Tests and evidence:

- `src/features/bujhi/report-understanding.test.mjs`
- `src/features/bujhi/medical-entry.browser.test.mjs`
- `tests/fixtures/bujhi/final-ux/{generate,baseline,journey,accessibility,documents,drafts}.mjs`
- `tests/fixtures/bujhi/final-ux/cases.json`
- `tests/fixtures/bujhi/final-ux/reports/{cbc-no-date,urine-qualitative,written-ultrasound,verification,unclear-lab}.png`
- This report and `docs/bujhi/qa/final-ux/**`; standard existing browser screenshots also refresh under `docs/bujhi/qa/phase1/`.
- Temporary local runners/logs: `tmp/final-ux-*`.

The broader working tree contains earlier changes. A diff against HEAD is not this repair-only inventory. Global CSS, design tokens, homepage and kit application code, dependencies, database schema and unrelated modules were not modified for this repair.

## Limits and local review

The app still requires source review. Tiny text, handwriting, perspective distortion, arbitrary layouts, and historical multi-date tables can remain incomplete. OCR confidence is evidence about text recognition, never clinical correctness. Dates, missing units and clinical conclusions are not invented. Unsupported source wording remains accessible without a fabricated explanation. Automatic translation of arbitrary source prose is not claimed; interface copy and existing educational definitions support Bangla and English.

Live authenticated persistence remains unverified without an authorized non-production Supabase environment/session. Account component review is tested locally; server persistence/security contracts are not expanded or bypassed. Unapproved clinical rules and automatic pregnancy-kit recognition remain inactive. No paid service or new external document transmission was added. No clinical or production-release approval is claimed.

Preview: `http://localhost:3000/demo/bujhi/legacy`. Choose Scan Report and use a synthetic image under `tests/fixtures/bujhi/final-ux/reports/`. Consent, inspect, confirm the readable subset and Explain. Account component: `http://localhost:3000/demo/bujhi/qa-preview#report-review`.
