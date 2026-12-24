# Final Bujhi refinement and integration acceptance

This is the final refinement record, not a new development phase. Work remains local on `feature/bujhi-virtual-lab` at `af9de5ac939c1a4314360473f65a0c82073739a7`. Earlier uncommitted Phase 0-2, report and kit work remains preserved.

The report workspace now has a summary-led explanation, grouped compact results, source-linked printed-reference differences, contextual bilingual education and optional connected actions. The homepage, pregnancy stages, hero cards, kit, shell, global CSS and design tokens were not changed in this task.

Local preview: http://127.0.0.1:3000/demo/bujhi/qa-preview#report-review

**Authenticated acceptance and production readiness remain blocked.** The local `/app/bujhi` route returns `auth-unavailable`; the native QA route uses the actual account report components but is not evidence of a successful authenticated session. Previously measured unseen-layout extraction weaknesses remain unresolved. No push is recommended on the basis of the curated demonstration alone.

## What changed

- The summary consumes eligible, currently checked observations, never raw OCR. It describes related measurement groups, includes source-linked selected findings and explains which printed references can be compared. Differences use the report's reference only; no risk score, diagnosis or pregnancy interval is supplied.
- Related laboratory and narrative observations are grouped. Complete values and units remain visible in compact rows; meanings, context, original wording, corrections, sources and individual read-aloud are available under one disclosure per row. Unknown terminology retains its source wording and an explicit unavailable explanation.
- Numerical counters no longer dominate the page. Unchecked information and checked results without a reliable comparison are identified separately. A single visible primary explanation heading replaces verification headings in that state. Keyboard focus moves to the visible explanation heading and returns to verification.
- The summary read-aloud action is visible, with voice settings collapsed. It reuses Adapt's existing speech capability and sensitive-content confirmation. Browser voice availability and provider consent behavior remain as implemented in Adapt; no report is automatically spoken or transmitted.
- Added educational coverage for differential counts, RBC Count, RDW-SD, HbA1c, urine properties/chemistry/microscopy, urea/BUN, thyroid hormones, liver chemistry and written pregnancy/scan terminology. Existing reviewed dictionaries and source links are reused. New descriptions are educational content, not clinician-approved patient interpretation. No numerical thresholds were added.
- Unit comparison preserves case-sensitive prefixes. `mg` is not silently equated to `Mg`, and `pg` is not equated to `Pg`. Missing, incompatible, ambiguous or contextual printed references abstain. This intentionally can reduce the number of comparisons without changing extraction output.
- Mobile upload actions stay in page flow rather than covering navigation or wrapping into narrow vertical columns. Photo-adjustment controls remain secondary. English photo tips now display English text; Bangla remains available.
- Repository lint now excludes `tmp/**` and the generated vendored `public/pdf/*.min.mjs` worker, alongside the existing generated OCR exclusions. Application source remains linted. Removed only unused imports from two older Bujhi QA runners; no test assertions were removed.

## Meaningful explanation examples

For the synthetic CBC, the page explains what red cells, white cells and platelets describe together; shows the verified Hemoglobin `12.8 g/dL`, WBC `7400 /cumm` and other reviewed results; and states which printed intervals are usable. The RBC exponent/reference ambiguity and MCH `Pg` versus corrected `pg` remain transparent comparison limitations rather than silently inferred conversions. A normal printed interval is never presented as proof of health.

For written ultrasound and mixed reports, source statements and measurements remain grouped with their wording and page provenance. No scan-image interpretation, growth diagnosis, invented missing date or fetal-health conclusion is generated. Questions address what additional context or follow-up a professional needs.

For unsupported or unreadable content, the original wording is retained where recovered. The low-quality case offers recovery. The implementation does not turn names, empty forms or uncertain OCR fragments into medical findings.

## Educational source grounding

No general research package was reacquired. Existing central research inventory, evidence approval states and clinical registries remain preserved. Specific educational wording was checked against existing source families:

- [MedlinePlus CBC](https://medlineplus.gov/lab-tests/complete-blood-count-cbc/) and [differential](https://medlineplus.gov/lab-tests/blood-differential/).
- [MedlinePlus RDW](https://medlineplus.gov/lab-tests/rdw-red-cell-distribution-width/), [HbA1c](https://medlineplus.gov/lab-tests/hemoglobin-a1c-hba1c-test/), [urinalysis](https://medlineplus.gov/ency/article/003579.htm), [BUN](https://medlineplus.gov/lab-tests/bun-blood-urea-nitrogen/) and [liver tests](https://medlineplus.gov/lab-tests/liver-function-tests/).
- [MedlinePlus thyroid function](https://medlineplus.gov/ency/article/003444.htm), [prenatal testing](https://medlineplus.gov/prenataltesting.html), existing Bujhi glossary definitions and existing obstetric guidance.

These links support general education; they do not approve numerical interpretation rules or establish clinical accuracy of OCR. Natural Bangla content still requires qualified clinical/language review before clinical release.

## Cross-module status

| Pathway | Actual status |
| --- | --- |
| Jibonrekha supported reviewed measurements | Existing Hb-only authorized persistence contract preserved; no automatic saving, no new schema or unsupported-field writes. Synthetic database ownership/retry tests pass; live authenticated save, reload and duplicate boundaries remain blocked by local auth configuration. |
| Barta | Actual browser check passed: explicitly chosen supported term opens a generic educational question in an editable, unsent `/ask?q=` draft. No numerical values, source images or identities are put in that URL. The user must send separately in Barta. Personalized report-context transfer is not implemented. |
| Poth visit questions | Actual browser check passed: explicit save uses existing tab-session question storage, repeated save does not duplicate, and Poth displays the questions. The trusted same-origin Poth link opens a new tab with its initial session-storage copy so the active report stays open. The copies do not synchronize afterward. No report is disclosed to a clinician or facility. |
| Poth care directory | Existing public route link retained. Provider booking, delivery and consultation are not claimed. |
| Saved report library/history | Existing authenticated links/contracts preserved; live access remains blocked without authorized non-production auth. |
| Urgent help | Existing safety route and shell help retained; no automatic escalation or fabricated delivery. |
| Adapt | Existing preferences, speech controls and communication entry points reused. Browser semantics/keyboard/axe are tested; physical screen-reader use is not claimed. |

Required local setup remains `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for an authorized non-production project, plus a synthetic signed-in account/session. Restart the local server after configuration. No production credentials are requested and no authorization guard is bypassed. Then verify `/api/me`, reviewed commit, reload persistence, duplicates and ownership with synthetic records.

## Extraction and dataset integrity

The seven frozen extraction implementation files are byte-identical to the final extraction freeze: [integrity record](qa/refinement/extraction-integrity.json). No holdout answer was used to tune this refinement. The new work changes education, review presentation and conservative comparison eligibility, not candidate extraction.

Carry-forward measurements, not newly claimed independent evaluations:

| Set | Exact values | Scope |
| --- | ---: | --- |
| Synthetic development | 60/66 (90.91%) | 18 correlated PDF/image variants; before improvement was 20/66 |
| Final unseen layout holdout | 10/16 (62.5%) | Three fresh families / six variants; acceptance blocker |
| Public Dummy CBC native PDF | 22/22 | One source layout, not population accuracy |
| Raster OCR of that same CBC | 21/22 | Same underlying document, not independent |
| Existing BD regression variants | 277/350 | Development/regression data; 47 base PDFs preserve 186/187 exact rows |

Exact unit, decimal, missing-field, wrong-association and per-format results remain in [the prior consolidated acceptance report](27-final-product-acceptance.md) and its frozen metrics. The new ten browser journeys use actual processing and explicit source corrections; corrected UI outcomes are not counted as automatic extraction successes. No claim of universal or clinical accuracy is made.

## UI preservation and visual evidence

The deployed reference could not be opened through the read-only web tool. The supplied production screenshots and existing native components remain the design authority. No standalone legacy design was copied into `/app/bujhi`.

[Before screenshots](qa/refinement/before/) and [after screenshots](qa/refinement/after/) show the actual local workspace. The initial CBC baseline is the prior delivery's matching synthetic source; the unchanged homepage/kit baseline is the prior protected capture. Raw protected comparisons are preserved. Full-image equality is not claimed: the existing floating Adapt dock and development badge have runtime state/render differences. The kit body and homepage structure were visually inspected, and no protected component or global theme source was modified by this task. Do not present masked overlay differences as full-image equality.

The desktop workspace retains balanced source/results columns. Mobile controls wrap in normal flow; values, terms and source controls remain accessible. Three stages remain Upload / Verify / Understand. Saving and connected actions remain optional after explanation.

## Interaction counts

Four base actions remain file selection, consent, consolidated verification and explanation, excluding entry navigation, the operating-system picker and PDF disclosure. Genuine uncertainty can require extra checks/corrections. The CBC full reviewed subset remains nine minimum actions: four base, two editor opens, two corrected inputs and one individual check. Bangla numeral OCR retains individual checking after a known decimal loss. No safeguard was removed to claim a lower count.

New optional actions do not block understanding. Per-case exact final counts and source corrections are in [journeys](qa/refinement/journeys.json). Inspection-only editor opens in the runner are recorded separately from mandatory customer actions.

## Validation boundaries and remaining limitations

Final delivery results are recorded in the machine-readable validation record and logs below. Initial cold-route timeouts during concurrent build were retained and rerun; they are not silently counted as passes. Accessibility evaluation covers browser semantics, focus, keyboard, theme inheritance, scoped axe and reflow, not physical assistive-device validation or WCAG certification.

Known blockers: unseen qualitative/narrative layouts, decimal and unit OCR errors, complex date-column/table reconstruction, uncertain printed reference associations, absent clinical/language approval and missing authenticated local persistence validation. Physical camera capture, real screen-reader operation, authenticated account acceptance and real patient deployment are not passed. Unapproved clinical rules and automated kit interpretation remain inactive. No print/export action is advertised as implemented.

The local curated demonstration can be reviewed with synthetic sources and explicit corrections. Broad final acceptance, authenticated release acceptance, medical accuracy and production readiness are not established. No commit, push, merge or deployment was performed, and no approval to do so is inferred.

## Final measured validation

| Check | Result |
| --- | --- |
| Full unit suite | 847 passed, zero failed |
| Focused Bujhi suite | 144 passed, zero failed; overlaps full suite |
| Report/upload browser regressions | 14 passed, zero failed |
| Manual kit browser regressions | Four passed, zero failed |
| Actual OCR/PDF document journeys | Ten passed: nine explanations and one safe recovery; explicit corrections documented |
| Themes/responsive | All 15 theme/width combinations passed; 360, 390, 768, 1366, 1440px at 100% browser zoom |
| Accessibility | Keyboard, visible summary focus, Back/state, scoped axe and no horizontal overflow passed; 390/768px combine stronger contrast, enlarged text, focused view and reduced motion |
| 200% text resize | Verification and explanation reflow/scoped axe passed at 768px |
| Read-aloud | Real local browser voice start/stop controls passed, no POST; physical audibility unassessed |
| Typecheck | Passed |
| Full repository lint | Passed after generated-vendor/temporary exclusions and unused-import cleanup |
| Production build | Passed on final rerun |
| Production dependency audit | Zero vulnerabilities |
| Authenticated live saving | BLOCKED; not passed |
| Clinical/production readiness | NOT APPROVED / NOT READY |

The prior full dependency audit reported seven moderate development-chain findings; these are not represented as remediated by a production-only audit. No dependency upgrades were performed. Earlier cold compilation/navigation timeouts are retained in local logs; final report/upload and kit reruns pass.

The matching 1440px CBC full-page capture decreased from 3,766px to 2,888px (23.31% less vertical height), retaining eight corrected/checked results. This is a layout measurement for one synthetic case, not a usability-study outcome or pixel-equality claim. Base interaction count remains four; the corrected full CBC subset remains nine.

[Final machine-readable validation](qa/refinement/delivery-validation.json), [15-case theme matrix](qa/refinement/responsive-accessibility.json), [current full CBC](qa/refinement/after/cbc-understand.png), [current mixed PDF](qa/refinement/after/mixed-understand.png), [200% explanation](qa/refinement/after/en-768-200-percent-understand.png), [Barta draft](qa/refinement/after/barta-draft.png), [Poth questions](qa/refinement/after/poth-questions.png), [logs](qa/refinement/logs/).

Engineering self-review (not independent assessment): hierarchy 4/5, typography 4/5, responsive layout 4/5, accessible task completion 4/5 for tested browser modes, error recovery 4/5, source integrity 4/5. Physical assistive-technology acceptance remains unassessed, and live authenticated/clinical readiness remains blocked.

## Exact refinement implementation/config/test files

- eslint.config.mjs
- src/features/bujhi/AccountReportReview.tsx
- src/features/bujhi/ReportReview.tsx
- src/features/bujhi/ReportUnderstanding.tsx
- src/features/bujhi/ReportUpload.tsx
- src/features/bujhi/report-understanding.ts
- src/features/bujhi/report-understanding.test.mjs
- src/features/bujhi/report-education.ts
- src/features/bujhi/report-story.ts
- src/features/bujhi/report-explanation.module.css
- src/features/bujhi/report-workspace.module.css
- src/features/bujhi/ReportNextActions.tsx
- tests/fixtures/bujhi/acceptance/refinement.browser.mjs
- tests/fixtures/bujhi/phase2c/phase2c-account-protected.mjs
- tests/fixtures/bujhi/phase2c/phase2c-failures.mjs
- tests/fixtures/bujhi/acceptance/refinement-read-aloud.browser.mjs

Documentation/artifacts: this report; qa/refinement/task-files.json contains source hashes, and qa/refinement/artifact-manifest.txt lists every evidence artifact. The cumulative Git diff/status in that directory includes substantial earlier work and is not the task-only change list. Existing acceptance evidence was restored after a single-case runner overwrote its journey array; the provenance note is retained. No source photograph or private patient record was added. Temporary local runners remain outside the intended review/package scope; do not stage the whole working tree or tmp directory.

The task-scoped normal Git whitespace check passed. The cumulative earlier workspace still has two blank-at-EOF notices in medical-entry.browser.test.mjs and ocr-parser.ts; those earlier files were preserved rather than altering the frozen extractor for whitespace. CRLF conversion warnings are repository line-ending notices, not test failures.
