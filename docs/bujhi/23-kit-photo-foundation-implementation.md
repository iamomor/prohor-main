# Kit photo foundation — local implementation

Date: December 23, 2026. Target: December 26 engineering demonstration. Workspace: `F:/prohor-main`; branch `feature/bujhi-virtual-lab`; HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`. The IDE's `E:/PROJECTS/prohor-main` directory is not the Git checkout. No commit, push, merge, deployment, database change, dependency installation, or recognition activation was performed.

## Capability and boundaries

The existing manual questionnaire remains authoritative. The optional photo disclosure stays in its existing observation-step position in both account and demo kit flows. Photos do not select answers, determine pregnancy, change urgent-help routing, or enter saved self-reported notes. Existing report explainer code and shared report preprocessing behavior were not modified by this foundation work.

Working engineering capabilities:

- Existing camera file input (`capture=environment`) and gallery input, local consent, signature/type/size validation, preview, replacement, removal, rotation, fixed edge crop and restoration are reused. Native camera availability depends on browser/device; desktop file injection tests the input pipeline, not physical camera hardware.
- The original File and transformed preview are held separately in parent-owned React memory. Going back to earlier questions or returning from the manual result preserves the source. Restart, consent withdrawal and removal clear the held photo state. Unmount releases the parent session; reload starts without a photo. Existing client router caching can temporarily retain React memory when navigating, so removal or consent withdrawal is the explicit immediate-clear action. Object URLs are revoked on preview change/unmount. There is no persistent photo recovery.
- Existing blur, exposure, contrast, resolution and dimension checks are reused unchanged. Additional downsampled pixel heuristics advise about possible glare and clipped edges. Quality is reassessed after rotation/cropping. Explicit whole-device framing confirmation starts unknown and resets after a transformation/replacement.
- Manufacturer/brand and exact candidate model selectors expose eight profiles, with an explicit unknown/unsupported option, instruction revision uncertainty, optional pack comparison and optional elapsed seconds. No universal timing rule or marking pattern is applied. A user-entered number does not establish the actual timer-start event.
- Typed provider input includes local image identity, transformation version, MIME/size, device identity, matched IFU revision, reading context, consent and quality metadata. Responses include provider/model version and abstention reasons. The only shipped provider is frozen `disabled-1.0.0`: it always abstains, reports no model version and has no classification return field. There is no UI, environment variable, network endpoint or ordinary runtime switch that enables it. Replacing code in a future development change still requires review and approval.
- A separate offline, test-only annotation validator checks consent, anonymous IDs, review independence fields, disagreement/adjudication, exact instructions and reading evidence, duplicates and related variants across splits. It contains no real photos, classifier, uploader or fabricated evaluation results.

Limited: glare and edge warnings are generic pixel heuristics. White plastic can resemble glare; a dark background can resemble an edge cut off. They cannot locate a kit, establish visible control windows, detect all incomplete framing, distinguish biological lines, or prove a valid test. User framing confirmation is a declared observation, not independent verification. Crop is the existing reversible 5% edge trim, not an automatic device detector or freeform editor. The original remains recoverable.

## Evidence reuse and Prega News check

Reused the existing eight profiles, 89 planned scenarios, 24 indexed sources, four public image references and empty intake/review tables from `research/PROHOR_Bujhi_Kit_Research/PROHOR_Bujhi_Kit_Research/`. Preserved the previous readiness assessment and evidence/scenario matrix. Public references and leaflet illustrations are not reviewed local result photographs. There are still **zero independently adjudicated local photographic examples**.

Only the specific previously unresolved [Prega News multilingual leaflet](https://preganews.com/wp-content/uploads/2023/04/PregaNews-Insider-page_Final_All-Language-1.pdf) was acquired for targeted verification. Both raster pages were inspected locally; the PDF has no usable text layer. Temporary copy: `tmp/prega-news-leaflet.pdf`. SHA-256: `D88C716FA1A4B2A78BF78010BA105F704EE89415FD50BF3D7BF71519A514F3CF`. The URL's `2023/04` directory is not a manufacturer revision code.

The cover identifies the Rapid Pregnancy Detection Kit and Mankind branding. Its English panel describes a card, dropper, C/T result area and S sample well. It specifies three drops and a five-minute upper read limit. These observations apply to this particular leaflet, not every branded product. No explicit revision, catalogue REF, factory identity or match to an actual Bangladesh pack was established. The registry therefore records verified-reference-only evidence, leaves the manufacturer IFU revision and executable reading window null, and displays no model-specific numerical instructions to users. Independent pack/market/IFU verification and clinician approval remain required.

| Profile | Remaining manufacturer-specific blocker |
| --- | --- |
| PN | Exact market/REF, printed revision, legal manufacturer and independently checked physical pack match. The inspected source alone does not approve an app rule. |
| QT | Exact SMC Quick Test model/REF and matching full manufacturer IFU; brand verification does not establish factory instructions. |
| GS | Manufacturer, exact format/model and complete reliable IFU remain unresolved. |
| AC | Exact ACON catalogue code, legal manufacturer/market and complete matched IFU; retail catalogue alone is insufficient. |
| RD | US blue/white Rapid Detection leaflet is a reference; verify actual market/pack and revision before application. Three-minute negative-read and ten-minute upper-reference metadata do not enable classification. |
| EH | Exact Easy@Home pouch/factory code, full revision and directly verified instructions/local applicability. |
| WI | Match the UK DIGITAL side of the multi-product leaflet to the actual Weeks Indicator pack. Display persistence does not establish elapsed testing time. |
| PR | Match `HGEH88000KIT02E5`, resolve format and obtain complete revisioned IFU including invalid states and upper limit. |

All profiles retain pending photographic validation, pending clinical approval and disabled recognition. Textbook knowledge, catalogue summaries, developmental averages and synthetic scenarios are not substitutes for device-specific evidence.

## Privacy and accessibility

Photo handling uses browser File/Bitmap/Canvas and blob URLs. It does not call OCR, remote recognition, fetch, analytics, persistent storage or photo logging. Existing application/font loading can make unrelated network requests; the local-photo promise is not a claim that the entire application has no network activity. Tests check photo operations for upload requests and local/session storage mutation. This is scoped engineering evidence, not a universal browser telemetry audit. Only deliberately artificial geometric fixtures and existing synthetic regression documents were used.

New controls and feedback are Bangla/English with persistent labels, native selects/file inputs, focusable buttons and status announcements. Existing Adapt/theme/token code is reused unchanged. The pre-existing questionnaire remains Bangla-led even when optional photo controls are English. Native camera permission UX, iOS/Android hardware, assistive-technology user sessions and a full manual screen-reader audit remain untested.

## Files in this foundation change

Earlier report-explainer, Phase 0–2 and capture files already present in the working tree must not be attributed to this change.

| File | Change |
| --- | --- |
| `src/features/bujhi/KitImageInput.tsx` | Local photo controls, device/context selection, quality advice, parent-owned session state. Builds on the earlier capture disclosure. |
| `src/features/bujhi/AccountKit.tsx` | Pass ephemeral photo session and clear it on questionnaire restart. |
| `src/features/bujhi/KitExperience.tsx` | Equivalent session ownership for the demo workflow. |
| `src/features/bujhi/kit-device-registry.ts` | Eight inactive profiles, input/context guards and sole disabled provider. |
| `src/features/bujhi/kit-photo-quality.ts` | Kit-only glare/edge heuristics wrapping the unchanged shared checks. |
| `src/features/bujhi/kit-device-registry.test.mjs` | Registry, provider, timing, quality, annotation and all 89 scenario policy tests. |
| `package.json` | Include the new kit registry suite in `test:unit`; no dependency change. |
| `tests/fixtures/bujhi/kit-annotations.mjs` | Offline annotation/split validator and eligibility summary. |
| `tests/fixtures/bujhi/kit-image-foundation.mjs` | Extend earlier capture browser checks for device context, navigation retention and reset. |
| `tests/fixtures/bujhi/kit-photo-accessibility.mjs` | Bilingual Adapt, keyboard, reflow, scoped axe and local-photo privacy checks. |
| `tests/fixtures/bujhi/generate-kit-photo.mjs` | Reproducible artificial non-clinical image generator. |
| `tests/fixtures/bujhi/kit/synthetic-geometry.png` | Deliberate geometry, labelled no result; no biological sample or patient. |
| This file and the two companion `23-kit-*.md` documents | Implementation, validation protocol and activation checklist. |
| `docs/bujhi/qa/kit-foundation/` | Before/after protected-route captures and new photo/Adapt states. |
| `docs/bujhi/qa/phase1/quality-warning-1440-bn.png`, `ocr-processing-1440-bn.png`, `review-1440-bn.png`, `original-source-1440-bn.png` | The existing medical-entry browser suite refreshed its four standard synthetic regression captures at its existing output location; no report explainer source was changed. |

Temporary logs and inspection/capture utilities remain under `tmp/kit-*`; the leaflet and raster inspections are temporary reference material, not a photographic dataset. No global CSS, tokens, unrelated modules or report explainer source changed for this task.

## Validation record

Runtime: existing portable Node `tmp/phase1-tools/node.exe`; add that directory to PATH for commands below. npm entry point: `node tmp/npm-tools/package/bin/npm-cli.js`. Browser: local Chromium/Playwright against `127.0.0.1:3000`. Read these results together with the limitations above; software test success is not clinical validation.

| Check | Actual result | Local log |
| --- | --- | --- |
| `npm run test:unit` | **826 passed, 0 failed, 0 skipped**; includes 95 kit foundation tests, including one policy test for each of S001–S089. | `tmp/kit-foundation-unit-final.log` |
| `node --test src/features/bujhi/kit-device-registry.test.mjs src/features/bujhi/evidence-registry.test.mjs src/features/bujhi/source-geometry.test.mjs` | **99 passed, 0 failed, 0 skipped**. Overlaps the unit suite; do not add these counts as independent cases. Includes synthetic glare/edge advice, bounded sampling for extreme aspect ratios, context/image validation, reference-window checks and annotation/split rejection. | `tmp/kit-foundation-focused.log` |
| Existing `kit-experience.browser.test.mjs` and `medical-entry.browser.test.mjs` (`PLAYWRIGHT_CHANNEL=chromium`) | **14 passed, 0 failed, 0 skipped**: 4 manual-kit regressions and 10 medical-entry regressions. Existing synthetic OCR, correction/review, consent and persistence paths retained. | `tmp/kit-foundation-regressions.log` |
| `node tests/fixtures/bujhi/kit-image-foundation.mjs` | Passed synthetic capture/gallery pipeline, consent gating, invalid-file feedback without replacing the retained source, preview, rotate/crop/restore, replace/remove, navigation retention, restart clearing, manual-answer independence, 320/390/1440 reflow and scoped axe (0 violations). | `tmp/kit-foundation-image.log` |
| `node tests/fixtures/bujhi/kit-photo-accessibility.mjs` | Three Adapt configurations passed: Bangla/320/Quiet Garden, English/1440/Original Rose and English/390/Morning Mist, each with higher contrast, extra-large text, focused view and reduced motion. Keyboard actions, scoped axe (0 violations), photo-upload request checks and unchanged local/session storage passed. Additional Bangla/320/200% text check: photo controls fit; full-page baseline overflow remains limited as described below. | `tmp/kit-foundation-adapt.log` |
| `node node_modules/typescript/bin/tsc --noEmit` | Passed, exit 0. Build-generated `next-env.d.ts` was restored to its prior development-type imports before final standalone verification. | `tmp/kit-foundation-types-final.log` |
| `node node_modules/eslint/bin/eslint.js . --ignore-pattern 'tmp/**' --ignore-pattern 'public/pdf/**'` | Passed with **0 errors, 2 existing warnings**: unused imports in `tests/fixtures/bujhi/phase2c/phase2c-account-protected.mjs:1` and `phase2c-failures.mjs:1`. Temporary downloaded tooling and copied PDF vendor assets excluded; repository configured ignores also apply. Changed-file lint is clean. | `tmp/kit-foundation-lint-final.log`, `tmp/kit-foundation-last-lint.log` |
| `npm run build` | Passed production webpack build; **86/86 pages** generated. The generated kit chunk was inspected to confirm the final bounded sampler (`resizeWidth` and `resizeHeight`) was included. | `tmp/kit-foundation-build-final.log` |
| Local preview | `/demo/bujhi/kit` returned **HTTP 200**. Dev server remains local on port 3000. | Local request check |

At 200% root text size and a 320 px viewport, the account QA page measures **335 px** wide both with and without the optional photo panel. All new photo-control bounds remain within the viewport. This is an **unresolved full-page accessibility acceptance issue**, not a passing global 200% reflow result. The test reports it as `LIMIT`; it is not hidden by the scoped photo checks. No global/header/manual-layout changes were made to resolve it because the UI preservation contract allows only fixes attributable to this implementation. Physical camera hardware and actual screen-reader evaluation also remain open.

Before/after images are in `qa/kit-foundation/before/` and `after/`, covering the current account-style Bujhi homepage and first kit question at 390 and 1440 px. Both raw PNG pairs and the expanded new photo states are retained. Raw comparisons: homepage/390 and kit/1440 have zero differing pixels; homepage/1440 has 36,571 differing pixels around the pre-existing development badge/its shadow and floating Adapt dock; kit/390 has 25,932 differing pixels around the floating Adapt dock. Visual inspection identified hydration/development-overlay differences, not content/layout changes.

The explicit comparison exclusions were homepage/1440 rectangles `[0,936,160,1025]` and `[0,1626,1440,1706]`, and kit/390 `[0,1016,390,1136]` (x0,y0,x1,y1). Outside these documented overlays, **all four pairs have zero differing pixels**. Logs: `tmp/kit-foundation-visual.log` and `tmp/kit-foundation-protected-diff.log`. No pre-change expanded-photo screenshot was captured; new disclosure contents are intentionally changed functionality and are not claimed pixel-identical. New state captures include `kit-photo-{320,390,1440}.png`, three `*-adapt.png` images and the additional `bn-320-quiet-garden-adapt-200-text.png` image.

The scoped tracked-file whitespace check passed for `package.json`, `AccountKit.tsx` and `KitExperience.tsx`. The whole existing working tree still reports trailing blank lines in four pre-existing report files (`ReportReview.tsx`, `ReportUnderstanding.tsx`, `medical-entry.browser.test.mjs`, `ocr-parser.ts`); these were left unchanged under the report-explainer restriction. Branch and HEAD remained unchanged; there was no commit or deployment.

## December 26 delivery status

Suitable for a local engineering demonstration of consented capture, manual visual reference, non-destructive preparation, uncertainty/fallback and disabled architecture, subject to the final checks below. Automatic result classification, faint-line recognition, device recognition from pixels and device-specific accuracy claims remain unavailable. Real photographic evaluation and recognition activation are blocked pending the companion protocol and checklist. No production or clinical-readiness claim is made.
