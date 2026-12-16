# Jibonrekha prototype comparison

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
