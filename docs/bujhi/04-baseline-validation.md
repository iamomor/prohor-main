# Bujhi Phase 0 baseline validation

Commit af9de5ac939c1a4314360473f65a0c82073739a7, branch feature/bujhi-virtual-lab. Windows PowerShell, Node v24.22.0, npm 11.19.1. Checks run against temporary exports of the verified clean commit. The working checkout is reserved for the audit documents. Runtime testing uses synthetic fixtures and localhost without production credentials.

## Executed checks

| Check | Result |
| --- | --- |
| Bujhi unit and database integration files | 23 passed, 0 failed, 0 skipped. Includes the isolated PGlite owner-only and idempotent commit test. That test exercises the earlier `bujhi_commit_reviewed_hemoglobin` function and does not cover the currently routed review/commit pair. |
| `npm run check:contrast` | 18 token-pair assertions passed across Quiet Garden, Original Rose and Morning Mist. This is a palette check. |
| Current review and commit SQL, supplemental synthetic probe | 1 passed in PGlite. Applied the current review-gate migration in memory. Confirmed identical review and commit retries, one observation, denied cross-owner and provider actions, immutable review conflict, and refusal to commit a pending decision. This probe did not use the HTTP routes or live Supabase. |

Tests used `git archive HEAD` into temporary directories. An initial `npm ci` was attempted in isolation. The runtime export reused a preexisting dependency tree through a temporary junction. The package version lists in the two lockfiles match for the target's package entries. Neither checkout's dependency specifications or lockfiles were edited.

## Coverage boundaries

- In-memory PGlite is synthetic and ephemeral. The authenticated HTTP-to-Supabase journey still requires dedicated integration coverage. No Supabase stack was initialized or migrated.
- Physical camera, mobile permission panels, device speech/read-aloud, screen-reader output and real assistive-technology/device combinations require manual validation. Automated focused-control and axe evidence cannot cover those behaviors.
- Existing `docs/bujhi/qa/screens` captures are historical reference and implementation images. The legacy comparison script expects a machine-specific prototype HTML file. Current captures belong to this run's temporary `visual-baseline` directory, outside production assets.
- Clinical accuracy, actual diagnostic performance and clinical approval were outside this baseline. Capability classifications describe the software and synthetic evidence only.

## Execution record

- The full `npm run test:unit` retry reported 239 passed and 13 failed. Five MCP subprocess cases timed out and the hanging MCP test process was terminated to let the run finish. Eight files failed dependency resolution during cold setup (`typescript` or `zod`), including Bujhi understanding and validation. The focused Bujhi rerun after dependencies were reachable passed all 23 cases. These full-suite results are environment-contaminated and do not establish 13 application defects.
- Historical visual inspection covered `docs/bujhi/qa/screens/hub-390-implementation.png` and `report-check-1440-implementation.png`. The mobile stage selector has a partially visible third option in that capture. The desktop capture shows the source on the left and editable review on the right, with a floating accessibility strip crossing content. Recheck horizontal affordance and focus obscuration in a current interactive session. Existing tracked kit, upload, review, error, save, explanation and Jibonrekha images are historical references.
- `npm run typecheck` exited 0 after isolating generated dev types and the incomplete dependency install. The repository lint script also exited 0 with only the temporary capture and SQL probe scripts excluded.
- Initial browser and build attempts in the junction-based export hit Windows cross-drive module resolution. Turbopack could not resolve the linked Next package. Webpack returned HTTP 500 for the demo routes and the production build failed to resolve its client entry points. The seven browser checks in that attempt failed before establishing application behavior. A separate build attempt showed connection resets while fetching fonts. The final `npm run build` in the physical dependency copy exited 0. Webpack compiled, TypeScript completed, and Next generated all 86 static pages.
- The physical dependency copy removed the cross-drive blocker. The warm localhost Playwright baseline passed all seven checks on Microsoft Edge, including three Bujhi axe/reflow checks at 320px, stage and glossary navigation by keyboard, reduced motion and theme, the five-question account kit preview with retest calendar focus return, and demo visit questions reaching Poth.
- The existing report UI harness passed against the physical dependency copy with a longer local navigation timeout and external browser requests blocked. It ran real same-origin Tesseract OCR on the synthetic PNG, tested source zoom and correction, verified review/commit request shape and a failed receipt plus identical retry, asserted the Jibonrekha destination and found zero tagged axe violations in the tested state. Review and commit HTTP responses were intercepted. This is browser evidence for the review UI and retry, with real SQL evidence recorded separately above.

## Fresh visual baseline

The synthetic Edge capture set contains 50 PNGs, ten states at each of 360, 390, 768, 1366 and 1440 CSS pixels. Archive: `F:/prohor-bujhi-phase0-visual-baseline-af9de5a.zip`. Individual files are in the temporary physical export under `visual-baseline/`. Capture filenames include width, selected language and state.

Each width includes account-style hub preview, demo kit entry, account-style kit questionnaire and result, demo upload, review, explanation, save confirmation, saved receipt and the local Jibonrekha records screen. The 390 and 768 runs selected Bangla. The 360, 1366 and 1440 runs selected English and toggled the explanation into English where available. Some screens intentionally retain Bangla copy in English mode. Captured states reported zero page-width overflow. The local save reached Jibonrekha demo records in the same browser profile.

The screenshot harness blocked external requests and enabled reduced motion. Font fallbacks and occasional Next.js development indicators are part of these local dev captures. The account-style screens use the repository QA preview. Authenticated library and rendered production account writes remain outside the visual evidence. An earlier storage error interrupted a screenshot attempt. A clean retry completed the affected widths.
