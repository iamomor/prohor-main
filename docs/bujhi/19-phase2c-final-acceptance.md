# Phase 2C final technical acceptance

## Executed checks

| Check | Result |
| --- | --- |
| Full existing unit suite | 729 passed, 0 failed, 0 skipped; `tmp/phase2c-unit.log` |
| Evidence registry | 3 passed, 0 failed; all candidate rules inactive |
| Source row geometry | 1 passed; decimal strings and missing cells preserved without inferred cells |
| TypeScript | Passed after source-page optional-ID correction |
| Application lint | Passed excluding temporary tooling and vendored PDF worker assets |
| Production webpack build | Passed; 86 static pages generated |
| Chromium combined digital review | Passed extraction, existing field editor correction and field-to-original-page navigation |
| Chromium responsive review | Exercised 320, 360, 390, 768, 1366 and 1440 pixels; replacement-input overflow fixed |
| Targeted axe WCAG tags | Zero violations in exercised document capture/review region |
| Scanned PDF | Real Tesseract OCR retained `11.2` and reached shared review |
| Worker failure/retry | Injected same-origin worker loading failure produced failed page; retry recovered real OCR and review |
| Existing upload/medical browser regression | Initial 14 checks: 12 passed, 2 failed on an obsolete assumption that every file picker accepts only images. Both assertions were scoped to camera/gallery inputs; affected rerun: 2 passed, 0 failed. Includes manual, voice fallback, real single-image OCR and synthetic local save recovery. |
| Invalid inputs | Corrupted and oversized PDF rejection followed by successful valid import passed |
| Protected route captures | Synthetic and account-preview homepage/kit captured at 390 and 1440 pixels |
| Final checks after review memoization, thumbnail decode and cancellation fixes | Production build, typecheck and targeted lint passed; final build log is `tmp/phase2c-final-build.log` |

The first axe attempt used an unsupported implicit browser context; rerun with an explicit context passed. Enabling the existing extended editor changed textarea ordering; selectors were corrected to address the labelled extracted-value control. These harness failures are not counted as product passes. The extra geometry test is separate from the existing 729-test command. No tests were silently skipped in that command.

## Artifacts and limits

Screenshots are under `docs/bujhi/qa/phase2c/`: PDF page management, combined mobile review, six viewport captures, scanned desktop review, failed page, corrupt input, large-text/high-contrast capture, and protected homepage/kit for both synthetic and account-preview routes. Existing regression captures use `docs/bujhi/qa/phase2c-regression/` so Phase 1 evidence remains unchanged. Browser scripts are retained under `tmp/phase2c-*.mjs`. All uploaded fixtures are synthetic. No real patient record was opened or transmitted. PDF and OCR processing continues on this device using same-origin workers. Existing thumbnails, original source files and raw extraction remain ephemeral. Visual inspection against the Phase 1 390px hub shows the same main card/typography/layout, with route/profile-fixture differences; no pixel-identity claim is made.

Automated tests establish the exercised Chromium paths only. Physical camera, screen reader and live authenticated saving remain unverified. Complete Bangla/English, Adapt combination, keyboard-only journey, protected homepage/kit pixel comparison, encrypted/mixed/corrupt PDF and cancellation matrices have not all been rerun in this phase. The earlier synthetic single-image/manual/voice and save contracts are preserved, but full browser regression of all those paths remains outstanding. No claim of complete visual regression or clinical readiness is made.

Production dependency audit: one critical transitive `cross-spawn` finding; no `pdfjs-dist` finding in the collected report. Full audit output is local at `tmp/phase2c-audit.json`. No unrelated dependency upgrade was applied. Missing Supabase configuration blocks live authenticated validation; exact setup steps are in record 18. The current full unit suite passes despite earlier baseline failures.

Network observation: the existing application requests Google Fonts styles/font files from `fonts.googleapis.com` and `fonts.gstatic.com`. A strict no-external-request assertion therefore failed. This is pre-existing presentation traffic; document parsing/OCR uses local workers and no document payload was observed in that traffic. Full offline styling and an exhaustive network audit are not claimed. Global font configuration was preserved as required. Twenty PNGs were captured under `qa/phase2c/`. Reproducible principal synthetic checks are also copied under `tests/fixtures/bujhi/phase2c/`.

## Acceptance

Phase 2A remains preliminary candidate evidence. Phase 2B document processing and Phase 2C shared correction/source integration are implemented with the stated test coverage. Overall Phase 2 technical acceptance remains **PARTIAL** until the outstanding validation matrix, table-structure limitations, dependency finding and authenticated development-environment checks are reviewed. Clinical rules remain inactive. Phase 3 was not started.

Phase 3 requires explicit approval, reviewed clinical governance, established source geometry/table uncertainty tests, complete Phase 2 regression evidence and a validated authorized persistence contract. No clinical interpretation should be activated as part of completing these technical checks.
