# Bujhi redesign test report

> GitHub checkpoint requested during implementation. The current shell, staged report form and account kit are still under full-screen visual comparison. Pixel differences remain in the saved comparisons. The latest checkpoint passes TypeScript. Browser results below describe completed runs and need another full rerun after the latest staged-form changes.


The comparison uses the supplied HTML prototype with its prototype toolbar hidden and the app in Morning Mist with Bangla selected. Both pages use Edge at the same viewport and browser zoom. The main report card measures 358 × 364.61 CSS pixels at 390px and 776 × 336.38 CSS pixels at 1440px in both pages. Its top edge matches at 390px and differs by 0.19 CSS pixels at 1440px. See the `bujhi-hub-reference-*` and `bujhi-hub-implementation-*` images beside this report. Those measurements cover the hub card only. The shared application header, navigation, floating assistant, and other Bujhi screens have visual differences from the HTML prototype.

## Feature inventory coverage

| Inventory area | Result |
| --- | --- |
| Account entry, stage switch, glossary, report entry, keyboard and 320–1440px hub reflow | Passed in `tests/bujhi-redesign.spec.ts` and local Edge comparison |
| Report photo validation, consent, device OCR, source preview and zoom, value correction, failed save receipt, identical retry and Jibonrekha link | Passed with a synthetic PNG in `scripts/test-bujhi-review-ui.mjs`. The review and commit API replies were intercepted. |
| PDF sample, per-line acceptance and rejection, local record save, Poth visit questions | Passed in Bujhi browser tests and `tests/bujhi-final-edition.spec.ts` |
| Pregnancy kit questions, control-line variants, digital variants, urgent symptoms, uncertain timing, retest window and local demo note | Passed in kit browser tests, redesign test and kit-result unit test |
| Manual entry, speech transcript, speech fallback, ANC fields, ultrasound fields, draft recovery, sample PNG download and OCR | Passed in existing Bujhi browser tests, including a targeted rerun of OCR and upload after test selector fixes |
| Report review database ownership, rejected field blocking and retry consistency | Passed in `tests/database/bujhi-review-commit.test.mjs` before the sandbox changed. A later rerun could not allocate PGlite WebAssembly memory. |

The signed-in test now passed against the configured Supabase service using a newly created synthetic mother account. It performed actual image OCR, review and commit requests and verified one health observation. A second signed-in browser check found the persisted 11.4 g/dL measurement in Jibonrekha history. See signed-in-jibonrekha.png. Two synthetic QA accounts were created across interrupted and completed runs. Database account deletion failed, so both accounts were disabled. Synthetic records remain in the database. No existing account records were changed.

TypeScript, the current OCR UI test with axe, the three redesign tests and the database ownership/retry test passed after the latest shell edits. Screen-reader and real device checks remain open. The local redesign has not been deployed. Full-screen visual parity remains open for the application shell and the report, kit and library screens.

The follow-up passed TypeScript, the three redesign browser tests, and the OCR UI test with axe. Report captures completed at 390px and 1440px through confirmation, save failure, retry, success, and rejection.

Final capture run for this checkpoint recorded 82 full-screen screenshot pairs, including 38 kit pairs. The pixel comparison reported 0 exact matches. It preserves actual app controls, data provenance and navigation, so live data and some account interactions differ from the HTML fixture. The comparison JSON reports all differing pixels. TypeScript and the three redesign browser tests passed after the hub and kit adjustments.
