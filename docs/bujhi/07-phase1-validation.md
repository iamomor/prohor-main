# Bujhi Phase 1 validation

## Checkout and scope

Validated locally at `F:\prohor-main`, branch `feature/bujhi-virtual-lab`, HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`, remote `https://github.com/iamomor/prohor-main.git`. The six Phase 0 audit files remain untracked and untouched. No commit, push, deployment, database change, global design change or unrelated module edit was made. A temporary Node 24.13 runtime and Playwright Chromium were used for checks; neither changes `package.json` or the lockfile.

Temporary validation files remain at `tmp/phase1-tools/` (Node executable) and `tmp/phase1-baseline/` (four extracted Phase 0 comparison images). Automatic command review rejected cleanup of those paths, including a single-file removal. They are untracked and unrelated to the application build. Playwright Chromium is in the user test browser cache.

## Executed results

| Check | Phase 1 result | Scope |
| --- | --- | --- |
| Targeted Bujhi unit tests | 22 passed, 0 failed | Review, kit result, understanding and validation files. |
| Isolated database test | 1 passed, 0 failed | Existing PGlite owner-only and retry-safe commit contract. No live database. |
| Upload browser tests | 4 passed, 0 failed | Signature rejection, local preview cleanup, keyboard rotation/crop/reset, quality warning, and cropped OCR source fidelity. Chromium against local app. Axe on selected image: 0 tagged violations. |
| Medical entry browser tests | 10 passed, 0 failed | Manual, voice fallback, actual local Tesseract OCR, correction, synthetic save and retry, source line, Bangla/English copy, reflow and axe. |
| TypeScript | Exit 0 | `tsc --noEmit`. |
| Production build | Exit 0 | Next webpack build; 86 static pages generated. |
| Lint | Exit 0 | Full repository ESLint run. |

Browser fixtures were synthetic and fictional. OCR retained decimal `2,745.39`, `11.2`, and units `mIU/mL`, `g/dL` in the existing synthetic test. The tests used local browser image files. The original remained available in review; transformed OCR locations are intentionally not highlighted on it. The browser test exercised keyboard button activation and capture reflow at 320, 360, 390, 768, 1366 and 1440 CSS pixels, plus 320 with large text, high contrast and reduced motion. Existing medical entry browser checks include reflow at 320, 390 and 1280 pixels. The production build established desktop compilation, not physical-device behavior.

Additional generated fixtures live in `tests/fixtures/bujhi/phase1/`: clean, rotated, low-resolution, blurry, dark, overexposed, low-contrast, partly cropped, Bangla, English and mixed-language PNGs, plus corrupt and unsupported files. Their values and identities are fictional. Oversized input is generated in memory rather than committed. EXIF orientation is still a manual JPEG check.

## Baseline comparison and screenshots

Phase 0 baseline: `F:\prohor-bujhi-phase0-visual-baseline-af9de5a.zip`. Phase 1 PNGs: `docs/bujhi/qa/phase1/`. Captures include hub and kit at 390 Bangla; upload at 320 and 390 Bangla; selected preview at 320, 390 and 1440 Bangla, 360/768/1440 English and 320 with high contrast and large text; quality warning at 390 and 1440; rotation and crop at 390; OCR progress, review and original source at 1440; cropped OCR with original source at 1366; unsupported file at 320. The account-style hub and kit snapshots retain their structure when compared with the Phase 0 images. Font rendering and the local development indicator differ between capture environments. The upload and review layouts retain their existing columns; only controls inside the medical photo step were added. No page-width overflow was observed in the exercised browser checks. These are visual inspection findings, not pixel-diff approval across every theme and width.

## Limits and remaining blockers

- Browser file capture proves the `capture="environment"` entry and gallery fallback are wired; physical rear-camera selection, camera permission denial, and mobile cancellation require testing on Android and iOS devices.
- Actual screen-reader speech and device read-aloud were not tested. Axe checks and keyboard paths cannot establish those behaviors.
- Authenticated HTTP-to-Supabase persistence was not exercised. The existing browser save is local demo evidence, and the PGlite case is an isolated database contract.
- No real patient report was used. Quality heuristics are advisory and can miss glare, cut-off content and blur or flag a readable page. HEIC/HEIF and PDF remain unsupported for this photo path.
- Transformed OCR coordinates cannot be mapped exactly back to the original. The UI withholds those source highlights while keeping the original available for inspection.
- Full unit suite was not rerun. The Phase 0 record remains 239 passed and 13 failed: five MCP timeouts and eight dependency-resolution failures. These are not claimed resolved.

## Device check before release

On an Android and iOS phone, open Medical Report Bujhi, choose **Take a photo**, confirm the rear camera or picker behavior, cancel once, take a synthetic report photo, then replace it from the gallery. Check a low-light sample, rotate, crop, restore, and continue to OCR. Confirm decimals and units against the synthetic page, open the original in review, correct a value, and navigate with keyboard or switch input where available. Repeat in Bangla and English, with large text, high contrast and a screen reader. Use only fictional fixtures.

## Recommended Phase 2

After physical-device and authenticated-save verification, evaluate local multi-page and PDF support as the roadmap defines. Keep report identity, page order, resource limits and reviewed source provenance explicit. Do not start that phase from this validation record.
