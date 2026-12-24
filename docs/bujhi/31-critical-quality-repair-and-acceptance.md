# Critical quality repair and final acceptance

24 December 2026. Workspace `F:\prohor-main`, branch `feature/bujhi-virtual-lab`, HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`. The IDE's E: folder was not a Git checkout; all work continued in the verified F: repository. Previous uncommitted implementation and research were preserved. No commit, push, merge, deployment, database schema change, dependency installation or global token/CSS change.

## Exact findings and repairs

### Processing screenshot

The pale-green text was reproduced with native browser text selection. Its colors match the existing global `::selection` rule. Computed styles on the actual heading and every ancestor showed opacity `1`, filter `none`, backdrop-filter `none`, transparent heading background, and normal theme text. The original ordinary state and the explicitly selected state are separately captured in `qa/critical-quality/before/`. There was no inherited disabled fieldset or whole-screen blur to remove. Text selection and legitimate Adapt preferences remain available; explicit user selection can still highlight text.

The actual processing defects were excessive separation/padding, muted supporting copy, a sticky/blurred navigation treatment inherited by the cancellation row, and a percentage representing an individual Tesseract pass rather than the entire multi-pass process. The new local processing component uses one existing-style heading, one sentence, the same report/scan illustration, compact alignment, ordinary theme text, a clearly labelled cancellation button, and an **indeterminate** progress indicator. It reports genuine loading/reading/organizing/checking stages without an invented overall percentage. No opacity/filter override disables accessibility.

The single-image reader now has a three-minute watchdog, safe error/retry/replace actions, cancellation cleanup and protection against late results from superseded reads. The elapsed limit is an application recovery bound, not a clinical timing rule. A readiness guard prevents photo/consent actions before React handlers are ready. The original image is not altered by these UI changes.

### OCR/source-review screenshot

The supplied raw-text state was reproduced by expanding Advanced controls. In the current baseline, raw text was already collapsed for a successful structured CBC; the problem was not that every normal CBC automatically opened a raw dump. However, the advanced area duplicated the full parsed review and its checkbox, fallback recovery could expose raw overview text outside diagnostics, and low-confidence contact labels could enter the uncertain-candidate path. These were real defects.

The repair separates administrative content before observation projection and, for table rows, before medical-field construction. Emails, URL/contact rows and identifiers remain in original source text but do not become measurements or summary facts. Patient identity and template classifications remain distinct. Unknown labelled medical observations are retained as uncertain observations for explicit checking, rather than dropped because a test name is unsupported. Narrative recommendations with links are preserved: URL protocol colons no longer falsely trigger the multiple-label-column guard.

Raw OCR and full source editing remain under optional advanced/source review. Duplicate parsed cards and the second confirmation checkbox were removed from that area. Unreliable fallback OCR is collapsed rather than presented as a normal explanation. Uncertain source candidates are distinct from written findings. Readable measurement rows no longer repeat individual Check buttons; the consolidated source confirmation handles them. Uncertain rows keep individual correction/check/exclusion. The single primary stage action is Understand report. Saving dates, record targets and other account metadata are still unnecessary for educational explanation.

The existing summary engine consumes reviewed structured observations, including corrected values, units, references and written findings. It does not summarize contact details or a raw OCR dump as medical facts. Printed comparisons retain unit/context safeguards and are not diagnoses. Source geometry, original navigation, correction history and the existing narrower saving contract remain intact.

## Pipeline trace

| Layer | Observation / change |
|---|---|
| Original and image preparation | Preserved; no enhancement or reconstruction of missing medical markings |
| OCR worker | Actual browser Tesseract and self-hosted language/assets reused; only the explicit checking-stage notification was added |
| Layout reconstruction | Existing header/row geometry retained; no template-specific answer lookup |
| Field extraction | Administrative table rows excluded; source text retained; medical decimal/unit strings are unchanged |
| Text classification | Administrative identifiers are classified before low-confidence uncertain candidates; unknown medical labels remain uncertain; linked recommendations are no longer skipped |
| Verification | One consolidated confirmation, focused uncertain checking, simple inline correction, one optional advanced source-review area |
| Explanation | Existing reviewed-result story and printed-reference safeguards reused; raw administrative text remains outside the normal summary |

## Numeric extraction and safety

Fresh evaluation processed the existing 18 development image/PDF variants using actual OCR or native PDF extraction. Before → after: **60/66 → 60/66 exact values; 43/50 → 43/50 literal units; 26/31 → 26/31 exact decimals; 66/66 labels; zero missing observations; six incorrect nonempty associations; zero extras.** Per-category/per-format scores and every discrepancy are in `metrics.json`; raw predictions are retained separately. No numeric accuracy improvement is claimed from UI cleanup. Previously reported unseen holdout results are carried forward, not presented as newly evaluated or used for tuning.

Remaining errors include OCR decimal loss in some antenatal/liver images, a Bangla numerical discrepancy, and corrupted count/unit glyphs or unit case. These require explicit source-based correction and cannot be repaired by inventing values or copying conventional laboratory units. Curated successful journeys with corrections are separate from raw extraction accuracy. Synthetic fixtures do not establish universal medical accuracy.

No new diagnostic thresholds, medical interpretation rules, automatic pregnancy status updates or kit result classification were enabled. Existing evidence approval restrictions and manufacturer profile gates remain inactive. Kit camera/gallery assistance and manual fallback source files were preserved.

## Validation evidence

Before/after images cover ordinary/selected processing, default verification, optional raw diagnostics, compact reviewed rows and summary screens. Actual OCR was used for positive journeys; failure/timeout tests deliberately block worker assets and advance the application clock, and are not counted as successful OCR. The application-shell QA preview uses the same account report/kit components rather than the legacy demo appearance.

The complete ten-case journey run passed CBC, urine, OGTT, thyroid, liver/kidney, written ultrasound, antenatal, Bangla, mixed pages and low-quality safe recovery. CBC required two source-based input corrections and one individual check; urine one correction; Bangla two corrections and two checks. The other readable cases used consolidated review. Multi-page native PDF, scanned PDF actual OCR and multi-image source-page/highlight/explanation/Back regressions passed separately.

Existing browser regressions passed 18/18, including real OCR, manual entry, draft recovery, source-preserving image transforms and manual kit safety. The photo-assisted kit run passed 42 checks (including 36 theme/language/layout presentations); no recognition was activated. The connected-module browser check passed local visit-question duplicate prevention, explicit Poth review, an unsent generic Barta draft, keyboard navigation and Back, without unexpected writes. Live authenticated Jibonrekha/account saving remains unverified, not bypassed.

The critical repair matrix exercises three themes × Bangla/English × 360/768/1366 widths × regular/combined enlarged, high-contrast, focused, spacious and reduced-motion preferences at a 100% browser context. It asserts actual computed 16/20 px text, no unintended page overflow in those presentations, no visible raw `<pre>` by default, one confirmation checkbox, a summary containing the verified WBC value, and state-preserving Back. Scoped axe covers explanation at 360 px in both modes. Processing ancestor opacity/filter/backdrop and focus are inspected in the browser.

Physical screen-reader, phone-camera hardware and independent disabled-user acceptance are not claimed. The previously documented shared-shell 200%/320 px communication-dock overflow remains outside this localized repair. The existing legacy manual kit questionnaire remains Bangla; new photo assistance is bilingual.

## Environment, failures and provenance

The authenticated `/app/bujhi` acceptance gate remains blocked by unavailable authorized local Supabase configuration; `/api/me` is not marked passed. The synthetic QA route is a local UI validation context, not authenticated-persistence proof. No production credentials were requested or printed. The deployed reference URL could not be retrieved through the available web tool; local source/UI preservation was checked against the current working tree and supplied screenshots, not falsely claimed as a successful authenticated deployed inspection.

Failed intermediate attempts are preserved in local logs. They include the old VM test loader missing the new metadata dependency (fixed without weakening assertions), template/patient grouping compatibility corrections, a hidden-text assertion that incorrectly counted collapsed source content as visible (changed to visible text), an early hydration interaction race, a missing readiness declaration in an intermediate edit, and the recovery test exposing an absent Retry control. The recommendation-link test also exposed the URL-colon parsing bug, which was fixed. Unfinished duplicate runs were interrupted when their replacements were ready; none is counted as passing.

The first kit regression invocation refreshed generated after-captures/results in the previous `qa/kit-simple` evidence directory. Its baseline captures, application code, research and acceptance document were not replaced; the current run is also copied into this repair's evidence directory. Raw diagnostics are kept for synthetic data only. No real patient record or source photograph was added.

## Exact task files

Production files:

- `src/features/bujhi/ImageMedicalEntry.tsx`
- `src/features/bujhi/report-processing.module.css` (new)
- `src/features/bujhi/document-content.ts` (new)
- `src/features/bujhi/document-understanding.ts`
- `src/features/bujhi/explanation-review.ts`
- `src/features/bujhi/report-contract.ts`
- `src/features/bujhi/ocr-parser.ts`
- `src/features/bujhi/ocr-service.ts`
- `src/features/bujhi/DocumentTextReview.tsx`
- `src/features/bujhi/AccountReportReview.tsx`
- `src/features/bujhi/ReportReview.tsx`
- `src/features/bujhi/ExtractedResultsReview.tsx`
- `src/features/bujhi/ReportUpload.tsx`

Tests: `src/features/bujhi/report-understanding.test.mjs`, `src/features/bujhi/validation.test.mjs`, and new `tests/fixtures/bujhi/acceptance/critical-quality.browser.mjs`, `critical-processing.browser.mjs`, and `critical-timeout.browser.mjs` in that acceptance directory. Documentation: this report and `qa/critical-quality/`. Local `tmp/critical-quality-*` runners/logs are generated working artifacts, not a request to stage the whole dirty workspace.

The Bujhi homepage, sidebar/header/navigation, illustrations, theme/token definitions, global typography/CSS, pregnancy-stage selections, kit application source, database contracts and unrelated modules were not edited by this repair. No older UI was restored.

## Local inspection

<http://127.0.0.1:3000/demo/bujhi/qa-preview#report-review> — integrated report workspace.

<http://127.0.0.1:3000/demo/bujhi/qa-preview?kit=1> — preserved kit photo assistance.

Clinical production readiness remains blocked by evidence/approval, extraction generalization, physical assistive-technology acceptance and authenticated persistence gates. Local demonstration readiness is scoped to the tested fixtures, explicit correction/uncertainty safeguards and the final engineering results recorded below. No unconditional production/Git readiness or universal accuracy is declared.


## Final engineering gates

| Gate | Final result |
|---|---|
| Full unit suite | 855 passed, 0 failed, 0 skipped |
| Focused report/parser contract checks | 50 passed |
| Evidence registry and source geometry | 4 passed |
| Existing browser regressions, final rerun | 18 passed, 0 failed, 0 skipped |
| Actual document journeys | 10 passed with the explicit corrections reported above |
| Native/scanned PDF and multi-image provenance | 3 passed |
| Critical repair browser matrix and worker failure | 37 passed (36 presentations plus failure recovery) |
| Mobile processing and reduced decorative motion | 6 passed; the scan pseudo-element is static under reduced motion |
| Exact watchdog and real retry | Passed: held worker assets, advanced 180 seconds, observed timeout, released assets, completed genuine OCR retry |
| Preserved kit photo workflow | 42 checks passed; all 8 source/test file hashes unchanged |
| Connected Poth/Barta workflow | Passed, no unexpected writes; authenticated Jibonrekha remains blocked |
| Typecheck | Exit 0 after restoring normal development type imports |
| Full lint / added browser-test lint | Exit 0 / exit 0 |
| Production build | Exit 0, 86 static pages generated |
| Task-scoped whitespace check | Exit 0 |
| Integrated preview | HTTP 200; left running locally |

The decorative scan animation needed one additional localized accessibility fix: the existing global wildcard animation rule did not cover its `::after` pseudo-element. The processing stylesheet now stops that decorative animation for both OS and Adapt reduced motion. No global accessibility preference was turned off. The new watchdog covers the single-image flow; the multi-page reader retains its existing page cancellation/failure behavior rather than a new global timeout.

Reproduction used the existing authorized synthetic CBC counterpart and the actual local application components. This verifies the reported UI state and code paths; it is not a new extraction-accuracy evaluation of the exact original Flabs screenshot bytes. Before/after captures and computed-style evidence remain available for review.

Representative images: [original ordinary processing](qa/critical-quality/before/processing.png), [reproduced selected-text state](qa/critical-quality/before/processing-selected.png), [new mobile Bangla processing](qa/critical-quality/after/quiet-garden-bn-mobile-processing.png), [previous raw advanced state](qa/critical-quality/before/advanced-raw.png), [compact verification](qa/critical-quality/after/quiet-garden-en-1366-regular-verify.png), [summary](qa/critical-quality/after/quiet-garden-en-1366-regular-summary.png), [timeout recovery](qa/critical-quality/after/timeout-recovery.png).

Exact source/test hashes: `qa/critical-quality/task-files.json`. Evidence index: `qa/critical-quality/artifact-manifest.txt`. Cumulative Git status includes substantial preserved earlier work and must not be mistaken for the task-only file list. Final results supersede failed/interrupted attempts but do not erase them.

The two reported UI states are repaired for the tested integrated flows: ordinary processing is readable and truthful, and raw diagnostics/administrative text are not the default patient-facing explanation. Numerical OCR limitations remain explicit. Stop here for local review; no clinical production approval or authenticated-persistence pass is asserted.
