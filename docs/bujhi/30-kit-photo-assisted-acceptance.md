# Pregnancy-kit photo assistance — implementation and acceptance

24 December 2026. Local workspace `F:\prohor-main`; branch `feature/bujhi-virtual-lab`; HEAD remains `af9de5ac939c1a4314360473f65a0c82073739a7`. The latest user prompt authorizes this localized kit workspace change. Homepage, shell, pregnancy stages, report processing, manual rules, global CSS, tokens and unrelated modules are preserved. No commit/push/merge/deploy, dependency installation or database change.

## Implemented experience

Open <http://127.0.0.1:3000/demo/bujhi/qa-preview?kit=1>. This renders the actual account kit component inside the existing synthetic QA shell. The production account route uses the same component but still requires authorized authentication/configuration; the preview is not proof of authenticated persistence.

The first screen offers Take a picture and Choose from gallery, a single session-local consent, and a secondary manual fallback. There is no initial manufacturer list, timer input, framing checklist, processing slider or required questionnaire. A selected image is automatically inspected locally. The next state gives concise quality advice and explicitly says the test result could not be determined because automatic interpretation is disabled. Retake, replace and remove/reset work without a separate explanation action. Quality controls do not manufacture or enhance markings. The original selected File is displayed unaltered, using a revocable session-only blob URL.

The camera uses the browser's permission-controlled video API, captures a local PNG, and stops all tracks on completion, cancellation, component exit or a late permission response. Permission/unavailability errors offer Back and the existing native phone-camera file mechanism; gallery remains available. Physical phone permission dialogs/hardware are not independently validated by desktop Chromium tests.

Manual fallback preserves the existing five questions, answer state, uncertainty, urgent-help priority, retest logic and user-reported outcome. Switching back to photo assistance preserves the photo and manual answers separately. No photograph selects answers. The existing manual questionnaire remains Bangla; new photo assistance is bilingual. Manual result wording is explicitly user-reported, not automatic recognition. No pregnancy status, timeline, record or server save is triggered.

Consent revocation invalidates pending work and clears the photo. Replacement clears stale quality/outcome before decoding; malformed images recover safely. A hydration guard prevents consent from being accepted before handlers are ready. Result focus is moved after DOM commit, avoiding a race with asynchronous image inspection.

## Image assistance and limits

| Capability | Current status |
|---|---|
| JPEG/PNG/WebP validation, byte/dimension limits | Reuses existing upload validation and decoder guards |
| Resolution, exposure, contrast and blur | Existing approximate local pixel checks; software-tested, not photographic sensitivity/specificity |
| Glare / edge clipping | Existing approximate bright/dark and border heuristics; white plastic/dark backgrounds can trigger false warnings |
| Uneven light / shadow | New coarse quadrant-light difference advice, tested with synthetic pixels; not a validated device/mark detector |
| Orientation | Existing orientation-aware image decoding/display; arbitrary rotated-device orientation is not inferred |
| Incomplete framing / obstructed markings | No reliable device-window detector; border advice cannot prove full control/result visibility |
| Multiple devices / unrelated images | No classifier. All images abstain from result interpretation, including a synthetic report deliberately supplied as an unrelated document |
| Result classification / faint recognition | Disabled for every profile. No positive, negative or invalid automatic result is returned |

No quality warning is a device-specific validity judgment. No warning-free image is labelled a valid test. No metadata is used to infer elapsed test time. The original remains available; no automatic crop, rotation guess or contrast alteration is applied to result markings.

## Evidence reused and unresolved gates

Inspected the supplied ten-file research directory, eight model rows, 89 hypothetical scenarios, 24-source index, four public photo references, empty intake/review/adjudication tables, prior readiness report, evidence matrix, validation checklist and existing immutable device registry. No new research collection/download cycle occurred. Public references are not local independently annotated examples: references 14/15 may be related and must remain grouped; 17 retains its conflicting-description quarantine.

There are still zero independently adjudicated local device photographs and no approved recognition profile. Existing S001–S089 mappings are preserved. Their deterministic disabled-provider tests verify abstention policy, not visual recognition of the scenario.

| Profile | Specific remaining evidence gap |
|---|---|
| PN | Exact Bangladesh pack/legal maker/REF/revision and independently checked insert transcription |
| QT | Matched manufacturer-approved insert, markings and reading window |
| GS | Resolve maker, format, foil/REF and authoritative instructions |
| AC | Exact catalogue/maker, intended self-test use and matched IFU |
| RD | Match US `506010-11` revision to actual pack/market; do not mix with PLUS revisions |
| EH | Directly verified leaflet, pouch/factory/revision and pack match |
| WI | Exact UK DIGITAL-side revision/pack and complete-display/negation validation |
| PR | Full IFU, upper reading limit, invalid-state examples and pack match |

Every profile also needs rights-cleared timed originals, independent qualified annotations/adjudication, predeclared acceptance criteria, grouped development/locked unseen validation, bilingual review, appropriate clinical approval and rollback ownership. No reading window or marking rule was borrowed across devices. Existing verified-reference information is retained in the registry; unverified summaries were not promoted to active rules or UI instructions.

## Interaction counts

The automated real UI path measures three app actions for gallery assistance: consent, gallery button, file selection. Processing and the uncertainty/quality outcome then appear automatically; zero manual questions and zero Explain/Continue actions are required. Camera adds capture, with a separate browser permission decision when requested.

The preserved questionnaire has ten actions (five choices plus five Next/result actions). Entering it from the new screen adds one fallback action: eleven total, measured through an actual user-reported uncertain outcome. The previous initial screen opened directly into that same ten-action questionnaire. These are **different endpoints**: three actions deliver photo-quality advice and honest non-recognition; ten questionnaire actions deliver an explanation of supplied manual observations. This is not an automatic medical-result accuracy improvement or a three-action substitute for confirmed test interpretation.

## Safety and connected modules

Urgent help remains directly reachable. Photo support exposes static Poth and, under additional help, generic Barta and Jibonrekha links without report/kit content in query strings. Adapt remains in the existing shell and preferences do not clear session state. Following a link is explicit; no result/photo is transferred automatically. Jibonrekha and other authenticated destinations retain their authorization requirements. Live authenticated record persistence is not claimed.

## Modified files

Production: `src/features/bujhi/AccountKit.tsx`; new `KitPhotoWorkspace.tsx`, `KitCamera.tsx`, `kit-photo-workspace.module.css`; `kit-photo-quality.ts`.

Tests: `src/features/bujhi/kit-device-registry.test.mjs`; new `tests/fixtures/bujhi/acceptance/kit-simple.browser.mjs` and `kit-simple-keyboard.browser.mjs`.

Documentation: this report and `docs/bujhi/qa/kit-simple/`. Temporary `tmp/kit-simple-*` runners/logs are local working artifacts. Earlier dirty files are not attributed to this change. All 17 source/test hashes from the preceding report-finishing delivery match (`report-file-preservation.json`).

## Validation and acceptance details

- Full unit suite: **852 passed, 0 failed, 0 skipped** (`tmp/kit-simple-unit-all.log`). Focused kit suite: **97 passed**, including eight-profile gates, all 89 deterministic disabled-provider scenario checks and the new uneven-light pixel test. These are software policy tests, not photographic validation.
- Existing browser regressions: **18 passed, 0 failed, 0 skipped** (`tmp/kit-simple-existing-browser.log`), including manual kit safety/uncertainty, actual report OCR, corrections/drafts and original-preserving transformations.
- New integrated kit run: camera/gallery, actual synthetic browser camera capture and track teardown, genuine denied-permission fallback, invalid-file recovery, dark/bright/small image advice, original-byte preservation, consent revocation, replacement/reset and photo/manual state preservation. The full matrix contains 36 presentations: three themes × two languages × three widths (360/768/1440) × regular and combined enlarged/high-contrast/focused/spacious/reduced-motion preferences. Computed 16/20 px text and active preference attributes are asserted. Scoped axe checks cover all 36 presentations.
- Actual manual completion and keyboard gallery interaction are tested, along with safe static module URLs and an unrelated synthetic CBC image that receives no automatic kit result. At 320 px with 200% root text, all kit workspace descendants fit and scoped axe reports no violations.
- **Unresolved shared-shell reflow limitation:** the entire page is wider than 320 px at 200% text because of the pre-existing communication-dock button/orb, outside the kit workspace. Measured kit-page width 367 px; the unchanged homepage also reproduces overflow (359 px). This whole-page gate is not passed. Shared components were preserved as instructed; no global clipping hack hides the issue. See `interaction-and-keyboard.json` and the resize diagnostic logs/screenshots. Keyboard/screen-reader automation is not physical assistive-technology or independent user acceptance.

Before/after evidence: [previous entry](qa/kit-simple/before/entry.png), [new Bangla entry](qa/kit-simple/after/entry-bn.png), [English photo assistance](qa/kit-simple/after/photo-en.png), [camera](qa/kit-simple/after/camera.png), [camera denial](qa/kit-simple/after/camera-denied.png), [manual outcome](qa/kit-simple/after/manual-result.png). Matrix screenshots and source/test preservation hashes are retained in `qa/kit-simple/`.

Failed attempts remain in local logs. They include an initial wrong test preference key, camera-test configuration without the browser's synthetic camera UI flag, a consent hydration/early-click issue fixed in the component, a result-focus scheduling race fixed after rendering, a mismatched manual radio locator, an axe fixture context setup error, and preview navigation timeouts while the development server stalled/restarted. None is counted as a passing acceptance run.

**Demonstration scope:** local photo capture/gallery and advisory image-quality assistance with honest uncertainty and preserved manual fallback. **Not operational:** automatic device identification, control/result recognition, faint recognition or positive/negative/invalid classification. **Clinical production readiness:** blocked by absent device/photo validation and approval, unresolved shared-shell extreme text reflow, untested physical phone/assistive-technology use, and unavailable authenticated-environment acceptance. The legacy manual flow remains Bangla. No clinical accuracy claim or unconditional production/Git readiness is made.

## Final gate results

Final-source integrated run: **42 passed** (`browser-stable.log`; repeated in `browser-delivered.log`). Final manual/keyboard/live-Adapt run passed (`keyboard-adapt.log`): the original photo URL survives switching language, theme, contrast, text scale, focused view and spacing preferences, then returning to the previous settings. Full lint exited 0; final task-scoped lint exited 0. Final production build exited 0 with 86 static pages generated (`build-verified.log`). Final standalone typecheck exited 0 after restoring the normal development type imports (`typecheck-final.log`).

One build attempt failed with missing `.next/dev/types/*` while the development server was restarting and regenerating those files. It was rerun after generation stabilized; no typecheck bypass or tsconfig relaxation was used. Development startup reported a slow filesystem and some navigation attempts timed out or encountered the restart; the final preview and final browser checks passed against the restarted server. These failed attempts remain in local logs.

Homepage screenshots were visually inspected in matching Bangla/default-theme captures. Layout, typography, illustrations, stage selections, navigation and report entry content remain unchanged. Raw comparison is not pixel-identical (30,657 differing pixels, with floating/development controls and capture-timing differences retained in `visual-comparison.json` and `homepage-diff-bounds.json`); no zero-difference claim is made. Report-finishing source/test preservation is 17/17 unchanged hashes. No dependency files, global styles, design tokens, report source or unrelated module files were edited by this task.

**Final status:** photo-quality assistance and preserved manual fallback are ready for the scoped local synthetic demonstration. Automatic recognition and clinical production release remain blocked. The shared-shell 200%/320 px reflow issue, Bangla-only legacy manual flow, physical device/assistive-technology acceptance and authenticated environment limitations remain explicitly open. No commit, push, merge or deployment was performed. Stop here for user review.
