## Google Health chart correction · 17 December 2026

The authoritative reference is the user's Downloads v4 HTML. The Google panel now comes first in Health. Sleep and steps use the reference's two metric cards, 320 × 150 SVG, exact bar/marker coordinates, rounded corners, abbreviated weekday labels, today's clay accent, shared period selection, number-table view and four smaller device cards. Manual sleep stays separate. Existing extra measurements, day details, permission changes, disconnect and import deletion remain available. Google permission switches and consent use the installed shadcn/Base UI components, with PROHOR tokens.

Verified on the real signed-in local account: a synthetic note persisted after a full reload; the user completed Google authorization; the first import finished; a subsequent Sync now returned “Sync finished.” Imported activity readings were visible in the chart and table. Only sleep/activity were authorized. Google supplied no sleep records for this period; gaps remain empty and manual sleep is not relabelled as Google data. Heart/weight correctly show no permission.

The dedicated Google Health UI regression compares every SVG bar and missing marker directly against barChart() extracted from the supplied HTML. It passed recorded zero vs missing, separate manual data, today/7/30 days, keyboard chart/table switching, failed-sync recovery, axe and 320/390/768/1440px reflow. Evidence: test-results/jibonrekha-redesign/google-health-*.png (synthetic fixtures). Tracker save/retry and separate manual pulse also passed. TypeScript and full repository ESLint passed after the chart change. Physical devices, screen-reader output and every-state pixel comparison are not certified by these checks.

# Jibonrekha prototype comparison

## Attached v4 reference · 16 December 2026

The account route uses the four v4 destinations and the Write sheet. Health keeps Summary and All records under one destination. Preparation opens the existing hospital plan, bag checklist, visit preparation, passport, and measurement print preview from the overview. Today and Baby shortcuts use the selected account record and preserve the source and subject of entries.

The Edge account fixture passed keyboard entry and dialog focus, draft retention during review and theme changes, a retry after a failed save, separate newborn record destinations, preparation and print navigation, and width checks at 320, 360, 390, 430, 768, 1024, and 1440 px. The tested routes also fit at 320 px with 200% text. Axe passed in the scanned setup, baby, and enlarged-text states. The tracker browser test passed with an intercepted Google Health response. A separate browser check exercised the birth-plan summary, Care Passport print isolation, and measurement-pack preview. All five public demo browser tests passed. TypeScript, ESLint, the three-theme contrast check, and 631 unit tests passed.

| Prototype area | Account implementation and checks |
| --- | --- |
| Setup | Stage selection, date or month entry, optional Google consent, and a final preview. The browser fixture exercises all three stages, returning to the date step, saving pregnancy and baby records, and returning from simulated Google authorization without a duplicate save. |
| Today and Baby Growth | The HTML's procedural 3D artwork runs on Today, in the week explorer, and in setup. The viewer retains keyboard controls, reduced motion, full-screen viewing, and a 2D fallback. The browser fixture checks rotation by comparing the canvas before and after keyboard input, and exercises week selection, the fallback, and preview entry. |
| Health and Write | The existing measurement review and retry, notes, record search, sleep chart and table, and separate newborn record actions use the account paths. Google Health selections and provider results are exercised with intercepted responses. |
| Preparation | Bag entries use the existing on-device storage. The growth page can add a sourced topic to the visit question list, where it can be edited by removing it and entering your own wording. The fixture checks that it appears in the visit preview. Passport, hospital plan, and measurement pack retain their existing controls. |
| Navigation and help | The app shell retains Adapt and communication controls. Jibonrekha opens an urgent-help sheet with dialer links and routes to Shonket's warning signs, help-request form, and first-day information. The test checks the destinations and keyboard focus without calling or sending. |

Local captures are under `test-results/jibonrekha-redesign`. Files beginning with `reference-` show the supplied HTML with its scenario controls hidden. The `signed-in-shell-390.png`, `signed-in-shell-1440.png`, and `setup-3d-320.png` files show the account fixture. The app uses real record values, the selected theme, and a consent form for Google. The prototype uses fixed sample values and simulated authorization. Visit Prep keeps its existing review steps and record selection. The 3D artwork is an educational illustration. Live Google authorization, real account writes, physical phone dialing, and screen-reader testing remain unverified.

## Earlier repository reference · 15 December 2026

15 December 2026 · Microsoft Edge on Windows · synthetic Jibonrekha account

The reference is `jibonrekha-redesign-prototype.html` with its final v3 overrides. The prototype's scenario toolbar is excluded from the comparison.

| Screen | Observed difference and result |
| --- | --- |
| Shared shell | Matched the sidebar breakpoint at 761 px and the language pill treatment. The top bar and sidebar now scroll with the page so focusing a form field does not pull navigation over the content. Localized navigation, sign-out, the account menu and the global voice launcher are visible in the app. |
| Today | Aligned the week typography and feeling chips. Actual due dates, visit history, tracker values, connection status, and privacy copy affect the layout. |
| My Journey | Aligned the illustration stage, week picker, trimester controls, timeline markers, and memories cards. Source citations, dated milestones, and the viewer fallback can make the live cards taller. |
| Wellbeing | Measurement entry, review, retry and confirmation stay under Wellbeing, with the header, tabs and rail visible. The tracker editor uses an inline control row. The sleep chart uses capped bars and value labels above each bar. Google Health status and data come from the actual connection. |
| History | Today and Journey note actions open the Notes view and focus the inline editor. Draft text carries into the dated form and survives cancelling that form. Empty results and the filter row follow the reference styling, with the app's additional measurement-type filter and provenance. |
| Care Plan | The measurement print panel now shares the other plan tabs' surface and uses a side-by-side preview at desktop width. The prototype has prefilled progress and sample checklist items. Visit preparation and passport states were not exhaustively compared. |
| Baby | Corrected the age ring proportions. Exercised baby selection, sleep, vaccination and visit routing with synthetic data. |
| Setup and access | Exercised month-based dating. Aligned the accessibility drawer's text-size selector and theme swatches. |

Viewport evidence for the five maternal tabs is in `test-results/jibonrekha-parity`, with the reference and implementation captured in separate browser pages. Measurement and note workflow captures at 390 and 1440 px are in the `workflows` subdirectory. The earlier same-theme desktop comparison uses Morning Mist at 1440 × 1000. The desktop content and rail measured 752 px and 290 px in both versions.

TypeScript, lint on the changed files, and 96 Jibonrekha unit tests passed. The account browser test passed with no page errors and no axe findings in the scanned setup, baby, and 200% text states. It exercised keyboard navigation, draft retention, a retry after a failed save, baby record routing, and reflow down to 320 px. A separate browser check passed for the accessibility drawer's keyboard focus return and communication strip toggle.

The development fixture uses the same signed-in layout and account components, with mocked data responses. The deployed sign-in did not reach the records screen. Connected Google Health, physical devices, screen-reader output, and the supporter/provider scenarios were outside the verified visual comparison.

final result: blocked

The five maternal layouts are closer to the reference. Visual differences in the table and the unverified states prevent a pixel-parity sign-off.

Final verification status: chart UI suite PASS; tracker UI suite PASS; typecheck PASS; full ESLint PASS. The broader account suite passed setup/3D, measurement review/retry, all viewports, baby routing, preparation, 200% text, shell navigation and simulated Google return. Its final pre-pregnancy reload was interrupted by the dev server stopping. The server reported insufficient disk space while compacting its generated Turbopack cache. Automatic approval review blocked the cache-deletion command. No cleanup was performed. The task's dev server was stopped to avoid further writes; free space on C: is required before the final complete account-suite run. Do not claim 100% every-state pixel parity or a fully completed regression run from this session.

Follow-up on 17 December: the full account browser suite now passes, including the final pre-pregnancy reload. The standalone tracker suite and the warmed Google Health chart run also pass. The chart check compares bar geometry directly with the supplied HTML. The Today view now puts routine pregnancy details below the main cards, keeps the overdue action near the header, and uses the prototype's mood-card structure and 3D caption overlay. The modified source matches the version tested on G: (ignoring line endings). The saved test note and real Google import were verified in the preceding session. Full screen pixel parity remains unverified. The cache deletion was blocked, so the original cache was left in place and the tests used fresh build files on G:.

17 December screenshot corrections: restored sticky module navigation at 64px below the shell header and corrected its containing wrapper. The desktop baby stage now uses the prototype's 140px sticky offset. Weekly read-aloud action is a separate right-hand column. Compact read-aloud controls keep inactive unavailable-voice status in the accessible status text, retain visible failures and expose voice/rate options in a disclosure. The Today tracker uses bounded typography and intrinsic tile heights. Extra rail summaries are available under “নথির আরও তথ্য”. Oversized standalone charts are capped at 240px. The full account browser test now includes assertions for sticky tabs and the right-hand audio placement and passed. Chart and tracker tests passed. Typecheck and changed-component lint passed. The new scroll capture is test-results/jibonrekha-redesign/today-sticky-1440.png. Full-site pixel identity has not been established.


## Current continuation · 17 December 2026

This section supersedes earlier interrupted-run notes above. The active checkout is C:/Users/omorf/.codex/worktrees/9c91/prohor-main and the OAuth-compatible local application runs on port 3000. No generated-cache deletion was performed after the automatic approval rejection.

The supplied Downloads v4 HTML is the visual reference. The comparison gallery contains 45 pairs: 15 screens/states at identical 390 × 1000, 1440 × 1000 and 1920 × 1000 browser viewports, captured as full pages. States: Today, Growth, Health, Preparation, setup stage choice, all records, Write dialog, setup date/month, optional Google connection, setup baby preview, hospital preparation, bag, visit preparation, health passport and measurement print selection. Reference is left; application is right. Screenshots use synthetic records and intercepted API responses, a fixed client date and reduced motion. Evidence: test-results/jibonrekha-parity-current/comparison.html. These captures are a review aid, not a numeric pixel-equality assertion.

Corrections include the shared type scale and grids; sticky tabs and baby view; the weekly right-hand Listen action; compact trackers; the four-column Write dialog and supplied SVG artwork; setup divider, progress, choices, month grid, working Write entry and 3D preview; Google overview spacing; hospital summary grouping; vertical passport checklist; single-page visit questions and records; and preserved additional tools in disclosures. The visible preparation heading now receives keyboard focus without a duplicate hidden heading. Opening the notes section from its section link opens the disclosure and focuses the editable field.

Working checks on the current code:
- Full account browser regression PASS: setup, reviewed saves, retained drafts, retry idempotency, 3D keyboard rotation and 2D fallback, week picker, newborn separation, all five maternal areas at 320/360/390/430/768/1024/1440 px, sticky tabs, right-hand Listen, four-column Write, bag persistence, visit notes included in the preview, simulated Google return without duplicate pregnancy creation, and pre-pregnancy reload. Scanned setup/Write, baby and 200% text states had no axe findings.
- Google Health browser regression PASS: SVG rectangle geometry directly compared with the supplied HTML; zero versus missing values; separate manual entries; 1/7/30-day periods; keyboard table; failed sync then retry; responsive charts; axe; partial connection on Today and Preparation; unavailable connection state; and sidebar Connect opening the permission form. The Connect handoff uses an explicit React request instead of clicking an element before it mounts.
- Tracker browser regression PASS: five primary tiles, separate manual pulse, keyboard editing, retained failure/retry, editor order and axe.
- Twenty relevant Google Health, account-journey and visit-preparation unit tests PASS. TypeScript and lint on changed source/test files PASS.

The earlier real-account check remains valid evidence for a persisted synthetic note, completed user Google authorization, imported activity and a successful subsequent sync. The current regression uses fixtures; it does not represent another real Google authorization. Live names, dates, measurements, source labels, permissions, extra existing record tools and unavailable browser speech voices differ from the HTML's fixed demonstration values. Physical devices and a human screen-reader session were not tested. A 100% all-state pixel-equality sign-off has not been established.
