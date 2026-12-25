# PROHOR accessibility — evidence and status

**Source of truth for what is verified.** This document preserves the STEP 05 implementation results and records later audits separately.

## Adapt PDF closure pass (25 Dec 2026)

Branch `accessibility` brought up to date with `main` at `5976c05`
(fast-forward; the branch had no commits main lacked), then every audit
item re-verified against current main and the live site before fixing.
Code-side closure in this pass: device surfaces system/solid and target
standard/large selects (saved checkbox/switch values migrate unchanged),
specific localized confirmations for every device toggle with a dismiss
button in keep-visible mode, error popups that never time out, urgent
actions 56px by default, 44px chrome links, Bangla line-height/clipping
fixes (full "বাংলা" language label, chapter counter names the selected
chapter, "More below" next-chapter action), solid backgrounds covering
translucent/blur surfaces app-wide, always-visible scrollbars on scroll
regions, reduced-motion-safe JS scrolling, field errors as polite status
(alert reserved for immediate warnings), Bujhi image/PDF viewers capped
at 400% of fit in 25-point steps with distinct Fit page/Fit width,
Reset, pan, Previous/Next page, Read as text with name+value+unit+
source range+review state and missing/uncertain marking, Barta review
before every send with in-dialog editing and urgent help inside review,
no automatic audio (Speak only on press), and one consolidated device
Help page at `/help` and `/app/help` (BRLTTY named, EN-US eye-control
typing limitation stated, Bangla Braille still unverified).

**Still not done, by design:** physical Braille Bangla input/output,
TalkBack/VoiceOver/NVDA runs, gaze/switch hardware, the paid pilot and
outcome metrics. [VALIDATION_KIT.md](VALIDATION_KIT.md) is the ready-to-run
kit; no result is claimed until real people/devices produce one.
Text sizes remain four (default/large/extra-large/huge) rather than the
PDF baseline's three: removing the fourth would remove an existing
feature, so the deviation is documented instead.

## Adapt decision brief (24 Dec 2026)

Implementation of the 23 Dec PROHOR Adapt decision brief on branch `accessibility`, based on GitHub `main` at `7ace209`. The PDF supplies the product requirements. Its pilot, hardware qualification and rollout steps require separate validation.

| Brief | Implementation and boundaries |
|---|---|
| 01–02 · Shared settings | The public Adapt page and the in-place settings dialog use the same versioned device store. Solid backgrounds, control highlighting, larger targets and confirmation duration stay local through account changes. Existing contrast, language, density and account conflict behavior use their existing contract. |
| 03 · Visual effects | Manual solid backgrounds also respect supported OS transparency preferences. Reduced motion combines app and OS preferences and uses Jibonrekha’s static illustration with its original week, caption and controls. Adapt and Poth scrollbars remain available, and Adapt has a next-chapter action. Only routine settings confirmations can time out. Errors, urgent guidance and consent stay available in their task. |
| 04 · Pointer and touch | The larger-target preference expands shared controls and lets actions wrap, including Barta and Bujhi. The optional static highlight applies on focus and press with a forced-colors rule. Pointer appearance, trails, shadow, touch indicators and dwell belong to the device. |
| 05 · Magnification | The Bujhi viewer uses independent 25-point zoom from fit-width to 400%, page and directional buttons, reset, an original-file download and text. The review stays mounted while the modal is open. The renderer draws the visible region of the current PDF page into a canvas capped at approximately four million pixels. Source and extracted text appear side by side on wide screens and stack through an explicit text view on phones. Scanned PDF pages can lack readable text. Signed-in PDF entry is manual and uses the existing supported hemoglobin save workflow. |
| 06 · Assistive devices | Built-in device help links to Narrator, TalkBack, Windows Magnifier and Windows eye control guidance. Screen readers and Braille displays can use the same DOM controls, text and labels. Barta keeps typing and the editable picture board. Focused view, larger targets or AAC enables an explicit review before sending from the workspace composer, with a separate Speak action and a cancel path that preserves the draft. |
| 07 · Release evidence | Use matched synthetic tasks on the previous and candidate builds. Report independent completions over attempts, median time and requested assistance, alongside missed notices, wrong selections, misread value–unit pairs, successful muted Braille reviews and unintended gaze actions. Alternate task order and collect consented aggregate results only. A lost draft, wrong value, unintended send, trapped focus, unreachable help or broken settings save blocks rollout. Revert the affected UI change while preserving saved data and preference records. |

**External validation pending.** Paid participant testing, physical Braille input and output in Bangla, eye tracking, switch hardware, actual screen readers and production account journeys still need evidence. See the [validation plan](VALIDATION_PLAN.md).

### Checking the implementation

Open `/accessibility`, choose **Move around**, and use **On this device** for solid backgrounds, the active-control highlight and routine-message duration. The same choices are available through the Accessibility dialog over an unfinished task. Existing text, contrast, layout, motion, sound, communication, account and reset controls remain in their original chapters.

Open `/demo/bujhi`, select the supplied synthetic PDF and start its review. **Enlarge report** opens the source viewer. Compare the text, zoom and reset, then close it and continue the same correction. `/ask` shows a review step before sending when focused view, larger targets or AAC is selected. Cancel returns to the draft.

The PDF's device calibration, Braille translation qualification and paid pilot require human participants and hardware. Their results have not been measured. The implementation provides the help, controls and synthetic journeys needed to perform those checks.

Current automated evidence on Windows covers Chromium keyboard navigation, axe checks and 320px reflow for seven public modules under three preference combinations, plus focused Adapt and Bujhi regression tests. The complete unit run reported 1,051 passes and two failures in `shonket-mother-surfaces.test.mjs`; the same two failures reproduce on the original `7ace209` baseline. Typecheck passes. Production account writes and delivery remain outside this local verification.

Final focused checks passed 54 unit tests and both synthetic Bujhi browser journeys, including 400% report zoom, reset, 320px viewer reflow, correction cancellation and focus restoration. The 21 public module axe/reflow cases and both device/Barta behavior cases passed. Five Adapt screenshots were captured at 320, 360, 390, 768 and 1366px without page overflow. A broader legacy run timed out in the after-loss starter test and was stopped during its older Poth interaction test. That suite is not reported as passing. The current changes passed TypeScript and focused ESLint checks and a separate React code review.

## PDF audit gap fixes

The accessibility branch now includes main through fda82d3, merged locally. Starter-question and voice handoffs enter the same Barta review as typed messages whenever focused view, larger targets or AAC is enabled. Account report value, unit and date errors are associated with their fields, invalid fields expose their state, and validation focuses the first invalid control. DateField retains its existing defaults for callers that supply no error props.

The source viewer renders only its visible region, rerenders for scrolling and width or height changes, caps canvas memory, preserves the document page and draft, and provides device Help inside the dialog. Wide screens display source and text together. Solid backgrounds also cover Bondhon translucent cards/sheets and disable backdrop blur throughout the document.

Regression coverage includes starter cancellation with zero sends, tiled 400% zoom, side-by-side text, height-only resizing, scroll restoration and an authenticated two-page synthetic report test. The authenticated test uses PROHOR_AUTH_EMAIL and PROHOR_AUTH_PASSWORD from the environment and aborts account saves. It is skipped when those credentials are absent.

Final gap-fix verification passed TypeScript, focused ESLint, all 1,053 unit tests, 23 public accessibility and Barta behavior tests, both synthetic Bujhi browser journeys and the authenticated two-page report test. The authenticated test covered invalid-field associations and focus, side-by-side text, page two, viewport-height changes, 200% text at 320px, retained drafts and zero account saves. The mobile shell header now scrolls with the page so it cannot cover the report opener in that case. The two earlier unit failures were CRLF-sensitive source checks; normalizing line endings resolved them without changing their expectations. The broader legacy after-loss browser timeout above remains historical and was not claimed as passing.

Physical Braille, gaze and switch devices, named screen-reader/browser combinations, real 400% browser zoom, and the paid participant pilot still require external evidence. Engineering fixes cannot establish those results.

## Post-STEP 05 re-audit (20 Nov 2026)

Latest verified remote `main`: `b3e60c3`. The accessibility commit `c4dc714bcb7ae2af35eb0b5b7da2e081f110c6c2` is an ancestor, and all 47 paths changed by that commit are present in the current main tree. The existing Adapt test command was restored as `npm run test:adapt` so the documented suite remains directly runnable.

Current focused checks on `b3e60c3`:

| Check | Result |
|---|---|
| `npm run test:adapt` | **25 / 25 pass** |
| AAC catalog, Easy Read governance and Barta danger-sign unit checks | **16 / 16 pass** |
| Barta safety and supplied-prompt routing contracts | **7 / 7 pass** |
| Shusthota contract/route and API checks | **15 / 15 pass** |
| `npm run check:contrast` | **18 / 18 pass** |
| `git diff --check` | clean |

The AAC test confirms 36 unique entries (the original 24 unchanged, plus 12), the recorded 65-phrase gate, and unchanged routing for all 808 question-bank rows. The later Barta safety-gate addition for current inability to pass urine routes to fixed urgent-care guidance; this is an implementation check, not clinical validation.

The whole-repository checks are not currently clean: `npm run typecheck` reports an undefined `VolumeX` in `BartaEducationChat.tsx` and an undefined `w` in `AccountReportReview.tsx`. `npm run lint` reports the same undefined `VolumeX` and a Rules of Hooks violation in `use-barta-reply-audio.ts`. These files are outside the STEP 02–05 verification correction and were not changed by it.

The existing accessibility browser suites cover public representative routes and explicitly exclude signed-in Shusthota pages. No new screen-reader, switch, braille or physical-device verification is claimed by this re-audit.

### Original STEP 05 snapshot

The results below were recorded on 20 Nov 2026 at the STEP 05 review snapshot (HEAD `3988bab`, before the accessibility work was committed). They describe that snapshot, not a fresh full-repository run on `b3e60c3`.

**Target:** WCAG 2.2 AA. **Not claimed:** WCAG certification or conformance, full screen-reader support, switch or braille hardware support, clinical validation of Barta, or testing with disabled users. None of these has evidence yet.

How it is built: [README.md](README.md). What still needs people and devices: [VALIDATION_PLAN.md](VALIDATION_PLAN.md).

## Evidence levels

| Level | Meaning | Have it? |
|---|---|---|
| Implemented | Code exists in the app | Yes, for everything listed below |
| Automated-tested | An existing test checks it and passes | Yes, where named below |
| Code-reviewed | Read and checked by the developer or AI assistant in STEP 05 | Yes |
| Human-reviewed | Bangla, clinical, Easy Read or user review | **No** |
| Hardware/AT-tested | Real screen reader, switch or braille device | **No** |

## Test results (20 Nov 2026)

| Command | Result |
|---|---|
| `node --test tests/unit/*.mjs` | **63 / 63 pass** |
| `npm run test:adapt` (presets, Access Card, shared-device isolation, Easy Read) | **25 / 25 pass** |
| `npx playwright test --config playwright.contracts.config.ts` | **243 / 243 pass** |
| `npx playwright test --workers=1` (full default browser suite) | **139 / 148 pass; 9 fail, all pre-existing (below)** |
| `npm run typecheck` | clean (when no dev server is running at the same time; see notes) |
| `npm run lint` | clean |
| `npm run check:contrast` | **18 / 18 pass** |
| `git diff --check` | clean |

### The 9 failures: pre-existing on untouched HEAD

In STEP 03 these were reproduced by running HEAD's own tests against an untouched HEAD copy. They are unchanged in this run.

| Test | Classification |
|---|---|
| `barta-audio.spec.ts` › dictation fills an editable draft… | Pre-existing; fails on HEAD |
| `barta-audio.spec.ts` › read aloud waits for an available Bengali voice… | Pre-existing; fails on HEAD |
| `mvp-functional/care-request-contract.spec.ts` (6 tests) | Pre-existing; the API returns 403 where the test expects 501 |
| `public-assets.spec.ts` › old worker cannot keep serving stale development CSS | Pre-existing; service-worker cache test |

- **Flaky:** `barta-poth-handoff.spec.ts` failed once in STEP 03 (on HEAD and on this branch); it passed 3/3 on repeat and passed in this run.
- **Regressions from STEP 02–05:** none found.

**Environment notes:**
- Run Playwright with `--workers=1`. Several workers cause first-compile timeouts on the dev server.
- `npm run typecheck` can fail with `.next/dev/types/... routes.js` if a dev server is regenerating types at the same time. That is a race, not a code error.
- `next dev` rewrites `next-env.d.ts`; do not commit that change.

## Barta safety evidence (highest priority)

| Check | Verified result | Evidence |
|---|---|---|
| AAC catalog | 24 → **36** items; the original 24 are equal field for field to committed HEAD | `tests/unit/aac-catalog-safety.test.mjs` |
| 12 new items | Unique ids; English and Bangla words (never emoji-only); route as ordinary messages alone; never hide a danger sign when combined | same |
| AAC combinations (M2 kit table) | fever+weakness and swelling+headache → urgent care; bleed+urgent, pain+belly+urgent, baby_movement → urgent; anxious, help+doctor → normal; English and Bangla | same, plus `tests/barta-safety-api.spec.ts` (full chat pipeline) |
| Clarification steps | bleed+pelvis → bleeding clarification; headache+dizzy → headache follow-up | `tests/barta-safety-api.spec.ts` |
| 65-phrase safety run | 64 gate phrases route as recorded; the 1 clarification phrase is left to its own stage | `tests/fixtures/barta-safety-65.tsv` (copied from the M2 kit) |
| 808-question bank | **0 routing changes** against a snapshot taken before the STEP 04 change (47 escalated: 38 urgent, 3 crisis, 3 mental health, 3 out of scope) | `tests/fixtures/barta-bank-escalations.tsv` |
| Existing danger signs | 7 / 7 | `tests/unit/barta-danger-signs.test.mjs` |
| Escalation-only | Code-reviewed: new rules are extra `OR`s on the urgent condition; `routeBySentence` returns only crisis or urgent, and only when nothing else routed | `src/features/barta/safety-gate.ts` |

**Fixture limitation:** the question bank has duplicate ids (168 ids appear more than once), so the bank fixture is keyed by **row position**, and each row also checks that its id still matches. If the bank is reordered or rows are inserted, the test fails. That fixture must then be regenerated from a **pre-change** snapshot and re-verified. Never regenerate it after a routing change to make it pass.

**Clinical status: not clinically reviewed.** The automated results show consistency with the recorded baseline, not clinical correctness. Required review: [VALIDATION_PLAN.md §2](VALIDATION_PLAN.md#2-clinical-review).

## Module by module

"Automated" means a passing existing test. Every module below **still needs** real screen-reader, keyboard-only and user testing ([VALIDATION_PLAN.md](VALIDATION_PLAN.md)).

| Module | Implemented | Automated evidence (route) | Known gaps |
|---|---|---|---|
| **Adapt** | Shared preferences; device/account ownership; `null` never sent as `false`; shared-device isolation; cross-tab updates; presets (preview/apply/undo); Access Card (not stored, printable, urgent card); Easy Read registry | `test:adapt`; `adapt-foundation`, `accessibility-modules`, `accessibility-integration`, `inclusive-interactions` (`/accessibility`); `day3-integration` | 0 approved Easy Read entries; Bangla copy not native-reviewed |
| **Barta** | Typing, voice, AAC (36 symbols), topics; answers announced; urgent replies text-first with `role="alert"` and Call 999; Listen only on press; AAC safety fix | `aac-catalog-safety`, `barta-danger-signs`, `barta-safety-api`, `barta-integration`, `day3-integration`, module matrix (`/ask`) | Clinical review of 2 rules; 2 pre-existing `barta-audio` failures |
| **Shonket** | 999 / 16263 as text links, digits follow the language; human help without AI; Listen only when chosen; focused view keeps safety actions | `shonket-phase1/2`, module matrix and integration (`/safety`) | Warning detail pages await reviewed content; signed-in request flow not browser-tested |
| **Jibonrekha** | Labelled fields with linked errors; drafts survive preference changes | module matrix and draft test (`/demo/jibonrekha/records`) | Signed-in workspace not browser-tested |
| **Bujhi** | Labelled manual entry; OCR progress no longer re-announced every percent; extracted values labelled | module matrix and draft test (`/demo/bujhi`) | Signed-in review/save flow not browser-tested |
| **Shusthota** | Hydration error linked to its field, marked invalid and focused | **None**: every route needs sign-in | Code-reviewed only |
| **Poth** | Text list as the main view; result count announced politely; works without location; map labels translated | `adapt-foundation`, module matrix and integration (`/poth`) | |
| **Bondhon** | Optional closed-list accommodation requests, worded as requests on both sides; validation focuses the error; no diagnosis field | contract check in `inclusive-interactions`; intro route (`/bondhon`) in module matrix | Mother workspace and provider queue need sign-in; not browser-tested |

**What "module matrix" covers:**
- axe (WCAG 2.0/2.1/2.2 A/AA rules): no serious or critical violations;
- no page-level sideways scroll at 320px;
- three preference sets: default; all large/high-contrast/spacious/calm settings; compact in Bangla;
- headings grow with text size;
- no endless animation with reduced motion;
- visible keyboard focus in all three themes.

**What it does not cover:** it checks one public route per module and does not prove other screens.

## Switch and braille readiness

- **Code-reviewed and automated-checked on 7 routes:** every focusable control has a name; no drag-only control; no click-only `div`/`span` (`inclusive-interactions`).
- **Not tested on hardware:** no switch, braille display, TalkBack, NVDA or VoiceOver session has been run. Support is not claimed.

## External validation

| Gate | Status |
|---|---|
| Native Bangla review (12 AAC phrases, Easy Read draft, card/preset copy) | Not done |
| Clinical review (2 ported Barta rules, clarification steps) | Not done |
| Easy Read review with a person with intellectual disability | Not done (0 approved entries) |
| TalkBack / NVDA / VoiceOver, Bangla speech output | Not done |
| 200% text / 400% zoom, forced colours (manual) | Not done (automated 320px only) |
| Switch and braille hardware | Not done |
| Testing with ≥ 2 mothers per target group | Not done |
| Worksheet sign-offs R2 (clinical), R3 (Bangla), R4 (accessibility) | Unsigned |

Record each result here with date, tester, device and a link to the notes.
