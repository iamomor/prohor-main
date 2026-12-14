# Bondhon prototype alignment — 15 December 2026

The mother’s job is to ask a provider or family helper for support, review exactly what will be shared, and manage existing sharing. This is a private-data journey. The supplied HTML and annotated screenshots are the visual reference.

## Implemented

- Home composer: joined textarea and action bar; three shortcuts; accent-coloured family icon.
- Family shortcut: opens the prototype-shaped dialog, reads actual supporter connections, and submits the selected task, recipient, note and note visibility through the existing task API. Rejected saves preserve the open form and note.
- Request sheet: three-column desktop purpose choices, bordered textarea, one joined Sentences / Symbols / Speak control, compact eight-symbol composition, optional language selector and circular microphone, compact live preview, and left-aligned Continue.
- Radix Tabs supplies keyboard navigation and tab/panel semantics. Uninserted symbols survive changing tabs. Existing speech consent and browser capability handling remain in use.
- Native modal focus handling; speech help stays in the owning modal; nested discard confirmations own their keyboard events.
- Background refresh retains the confirmed sharing display rather than replacing it with the initial loading state.

## Data and capability status

**Working:** the signed-in `/app/bondhon` continues to use `/api/care-requests`, `/api/care-recipients`, `/api/care-records`, `/auth/account`, and `/api/support-tasks`. Provider names, records, sharing status and family connections are not populated from the HTML’s static examples.

**Limited:** speech depends on available browser/device services, with explicit consent for applicable remote processing. Typing remains available. No live microphone or live database write was exercised in this verification.

**Test fixture:** `/bondhon-visual-check` is development-only. Browser checks intercept account/care APIs with labelled synthetic fixtures; the screenshots below are UI evidence, not proof of a live database session.

## Verification

- `npm.cmd run lint`: pass.
- `npm.cmd run typecheck`: pass. Generated test results and separate worktree snapshots are excluded from application type checking.
- `node --test tests/unit/bondhon-view.test.mjs tests/unit/bondhon-journey.test.mjs tests/unit/bondhon-support-tasks.test.mjs`: 34 passed.
- `node scripts/bondhon-prototype-qa.mjs`: pass in headless Chromium.
- Browser coverage: family assignment payload and rejected-save recovery; pending background refresh; symbol insertion and retained composition; optional speech help inside the modal; arrow-key tabs; modal and nested confirmation focus; 320/360/390/430/768/1024/1280/1440px sheet reflow.
- axe WCAG A/AA checks on the open request sheet: zero violations. This automated result is not a conformance claim.
- Manual visual inspection: desktop home, family dialog, symbol tray, speech tray and mobile sheet.
- Not tested: real screen-reader software, physical mobile devices, live audio recognition, every theme/contrast combination, and a signed-in database end-to-end write.

## Screenshots

- [Desktop home](../../test-results/bondhon-prototype/home-desktop.png)
- [Family dialog](../../test-results/bondhon-prototype/family-desktop.png)
- [Symbols](../../test-results/bondhon-prototype/symbols-desktop.png)
- [Speech](../../test-results/bondhon-prototype/speech-desktop.png)
- [Mobile](../../test-results/bondhon-prototype/wizard-mobile.png)

Screenshots and axe details are generated locally under the ignored `test-results/bondhon-prototype/` directory. Run the browser script against a local dev server on port 3040 to regenerate them.
