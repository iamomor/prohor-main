# Barta prototype implementation — 18 December 2026

Branch: `feat/barta`. Reference: [`prototypes/barta-redesign-prototype.html`](../../../prototypes/barta-redesign-prototype.html).

The job is to ask a maternal education question, review the answer and its sources, and optionally keep a question for a visit. Public education remains available without sign-in. Personal conversation history remains an explicit, account-bound opt-in.

## Implemented

- Module title and stage summary, underline section navigation, chat and open side rail.
- Three chat zones: control bar, independently scrolling conversation canvas, editable composer.
- Prototype typography, semantic theme tokens, orb, topic chips, message bubbles, privacy text and compact mobile controls.
- Picture board with a sentence preview above category tabs and scrollable picture tiles. Selection, removal, undo, listening and insertion reuse Adapt's AAC logic. The inserted question remains editable and nothing sends automatically.
- Settings disclose history, independent answer/dictation languages, and the actual persisted night mode. Outside click closes settings; Escape returns focus to the settings button.
- Section navigation and picture insertion retain keyboard focus. Language, theme and contrast changes retain the draft.

Component structure: original public header / original authenticated shell → `BartaWorkspace` → persistent section panels + side rail → `BartaChatStarter` → `BartaEducationChat` + shared AAC and dictation controls. Chat requests, safety responses, source retrieval, history permission checks and visit-question storage retain the existing implementation.

Scope correction: the prototype's site navigation is excluded. The shared authenticated navigation, sidebar, mobile navigation and outer app layout are restored exactly to the revision before `d6e12ca`. The original public header is also restored. The Barta content UI remains in place.

## Browser evidence

Screenshots use Morning Mist, Bengali, and night mode off to compare with the supplied reference. They show the production build rather than the prototype's simulated answers.

- [Desktop welcome](welcome-1440.png)
- [Mobile welcome](welcome-390.png)
- [Desktop picture board](pictures-1440.png)
- [Mobile picture board](pictures-390.png)
- [Settings](settings-1440.png)
- [Answer from the existing educational API](answer-1440.png)
- [Authenticated Barta content](signed-in-1440.png)

The reference's black state-testing toolbar is excluded from the application. Its sample pregnancy week and saved questions are replaced by the mother's actual shared stage and saved list, or honest empty states. Existing account, accessibility and global voice access remain available. Other appearance themes continue to use the chosen preferences.

## Verification

### Marked-panel correction

Only the chat composer and right rail were refined after `9101f46`. The composer now matches the reference field/footer dimensions within 1 CSS pixel at 1440px. The guide portal uses the existing single-column layout so its card stays within the 300px rail. Rail typography, dividers, copy and button treatment follow the reference. Pregnancy week appears only when explicitly shared; sample saved questions and week 24 below are synthetic browser fixtures, not default account data.

- [Desktop composer](marked-composer-1440.png) / [mobile composer](marked-composer-390.png)
- [Desktop right rail](marked-rail-1440.png) / [mobile right rail](marked-rail-390.png)

The guide retains a compact, keyboard-accessible transcript disclosure. Its audio button omits the prototype's unverified one-minute duration. Voice help remains available on composer hover/focus and stays visible on touch devices.

Final checks: production build including TypeScript, ESLint, all 22 Barta unit checks, and **63/64 Playwright scenarios** passed. The single failure remains the original public-header 320px/200%-text overflow described below. Neither the test assertion nor the header was changed. Both new marked-panel tests pass, including guide containment, keyboard transcript/help access and pregnancy-week sharing controls.

Before/after browser captures at 1440px and 390px have identical navigation, module-heading and section-tab pixel hashes. Chat-card/header geometry is unchanged. Authenticated browser verification confirms the original desktop sidebar, mobile navigation and editable composer. Shared navigation files have no diff. Code review found no actionable issues. Native assistive technology and physical audio/touch hardware remain untested.

Navigation-restoration result: **61/62 Playwright scenarios passed** against the corrected production build (58.9s). The remaining whole-page reflow assertion detects the unchanged original public `Brand` header extending about 10px beyond a 320px viewport at 200% text. Picture selection, insertion and keyboard-focus assertions in that test pass. The header is deliberately left unchanged to honor the requested navigation/layout restoration; the test is retained without weakening its assertion.

`npm run build` (including TypeScript), `npm run lint`, and `git diff --check` passed for the correction. Browser checks confirmed the original authenticated desktop sidebar and mobile bottom navigation. The shared shell and module stylesheet match the revision before `d6e12ca` byte-for-byte, and correction review found no new issues.

Before the navigation correction, all 62 browser scenarios and all 22 Barta unit tests passed. Barta logic is unchanged by the navigation correction.

Browser run: `PROHOR_TEST_URL=http://127.0.0.1:3001 npx playwright test barta --workers=2 --reporter=line` (set the environment variable using the syntax for your shell).

- Production build, TypeScript and ESLint.
- Barta unit tests and browser regression suite, including source errors, retry, request cancellation, urgent help, citations, dictation lifecycle, AAC insertion, read-aloud opt-in and visit preparation.
- Local API scenarios use distinct synthetic client addresses per file, following the existing final-edition suite, so independent tests do not share the 20-question/minute bucket. Application rate limiting is unchanged; these headers do not override Vercel's real client identity.
- Playwright keyboard paths at 320, 360, 390, 430, 768, 1024 and 1440px.
- Direct reference comparison at 1440px: chat width, height and horizontal position; welcome-heading font size and weight.
- 320px with 200% text: picture selection and insertion remain reachable and return focus to the question.
- All three themes with independent higher contrast; draft retention and reflow.
- Axe on welcome and picture states; additional existing whole-page theme/accessibility regression checks.
- Successful sign-in and `/app/ask` browser verification; authenticated page title measured at the reference's 32px desktop size.
- No runtime page errors in the final public screenshot journey.

## Status and limits

UI and existing chat integration: **working**. Education/source review and browser/device voice support retain the product's existing **limited / prototype** status. No clinical algorithms or provider acknowledgements were added. The safety tests now follow the existing danger-sign registry for explicit Bengali bleeding reports; the registry itself was unchanged.

Not tested: native screen-reader output, physical mobile devices, actual microphone/audio hardware, 400% browser zoom on a physical display, or usability with disabled participants. This is not a WCAG certification or a claim of clinical validation. No deployment was performed.

Review scores (1–5): hierarchy 5; typography 4; responsiveness 4; keyboard task completion 4; error recovery 4; trust/consent 4; source integrity 4; code quality 4. The untested assistive-technology and hardware paths above remain outside these assessments.
