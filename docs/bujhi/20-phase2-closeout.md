# Phase 2 closeout

The closeout uses the current local working tree on `feature/bujhi-virtual-lab` as the visual baseline and retains the earlier implementation and evidence records.

## Dependency security

The installed `cross-spawn@7.0.6` was shared by `eslint@9.39.5`, `shadcn@4.24.1 → execa@9.6.1`, and `shadcn@4.24.1 → @dotenvx/dotenvx@1.75.1 → execa@5.1.1`. The findings apply to Windows Node.js processes that spawn commands through the affected paths. The browser document pipeline uses PDF and OCR workers. The advisories are [CVE-2026-137199](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [CVE-2026-137198](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) and [CVE-2026-137197](https://github.com/advisories/GHSA-w3gc-668g-rf8f). The highest required fixed version among these advisories is 7.1.1.

`npm update cross-spawn --ignore-scripts --no-audit --no-fund` resolved 7.1.2 within the existing parent ranges. A parsed comparison against the pre-closeout lockfile found one changed package record. `package.json` required no edit. Audit logs are in `tmp/closeout-audit.log` and `tmp/closeout-production-audit.log`.

The production audit returned zero findings. The full audit returned seven moderate development findings in the `minimatch` and TypeScript ESLint dependency chain. Neither audit reports `cross-spawn`. The remaining development findings were left outside this targeted dependency change.

## Authenticated persistence

Local `/api/me` reproduced HTTP 500. The checkout has only `.env.example` and the relevant process environment variables are absent. The existing server client returns unavailable without valid Supabase settings, as traced in record 18. To validate against an authorized development project, create `.env.local` and set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_SITE_URL` (the actual localhost origin). Use a provisioned non-production Supabase project with its existing approved schema and an authorized, confirmed synthetic mother account. Set the development Auth Site URL and allow its `/auth/callback` redirect, then restart the local server. Use a second synthetic account for the ownership checks. The application requires a publishable or legacy anon key.

Live `/api/me`, authorized review and commit, reload persistence, duplicate prevention and cross-account boundaries remain blocked pending that setup. Isolated database and contract tests provide separate evidence. The multi-page review remains local under the approved write contract.

## Phase 3 extension points

| File under `src/features/bujhi/` | Contract and extension point |
| --- | --- |
| `document-pages.ts` | Ordered `DocumentPage` records retain original files, stable IDs, original page numbers, rendered previews, fingerprints, rotation/crop settings and extraction status. Extend per-page extraction here. |
| `source-geometry.ts` | PDF text spans retain position, dimensions, text order and page rotation. Candidate rows use baseline proximity and remain uncertain. Extend table reconstruction here. Wrapped labels, merged cells, repeated names, column headers and missing cells need explicit tests. |
| `ocr-service.ts`, `ocr-parser.ts`, `ocr-word-confidence.ts` | Local OCR and existing candidate parser. Preserve decimal strings, units, raw text, confidence and uncertainty. Source highlights require a verified coordinate mapping. |
| `types.ts`, `report-schema.ts`, `report-normalization.ts` | Shared observations and source metadata. Retain `sourcePageId`, original page, reported and corrected values, and review state. |
| `DocumentCapture.tsx`, `ReportReview.tsx`, `SourcePreview.tsx` | Existing page management, shared field correction and source zoom. Extend these components under the UI preservation contract. |
| `evidence-registry.v1.json`, `evidence-registry.ts` | Versioned candidate catalog and selection boundary. Clinical rules remain inactive pending qualified approval. |

Advanced parsing and table reconstruction belong to Phase 3. Its local technical starting point is available once the user approves the closeout. Production readiness requires the outstanding authenticated and clinical gates.

## UI comparison and accessibility

The before and after account-preview captures use the current checkout, the same synthetic profile and matching 390px and 1440px viewports. The 390px homepage was pixel-identical. The other three comparisons differed only in the lower overlay and accessibility controls. The changed-pixel bounds began at y=936 on desktop and y=1016 on the mobile kit. The report card, kit question and options retained their appearance. Application UI files were untouched in this closeout. Captures and comparison evidence live in `docs/bujhi/qa/phase2-closeout/`.

Chromium exercised document import, keyboard page reordering, grouping confirmation, reading and field-to-source navigation with saved Adapt preferences. The cases were Bangla at 320px with Quiet Garden and English at 390px with Morning Mist and 1440px with Original Rose. Each applied focused view, high contrast, increased text and reduced motion. Report UI fit each viewport and targeted axe reported zero violations in all three cases. The native file picker was supplied a synthetic file through Playwright. Physical screen reader and device confirmation remain unverified.

## Validation results

| Check | Outcome |
| --- | --- |
| Full unit suite | 729 passed, 0 failed, 0 skipped. Includes isolated database and contract coverage. |
| Evidence registry and geometry | 4 passed, 0 failed (3 evidence and 1 geometry). |
| Typecheck, application lint, production build | Passed. Lint excluded temporary tooling and vendor PDF assets. Build generated 86 static pages. |
| Existing browser regressions | Initial combined run: 11 passed and 3 failed in the upload harness. The script selected a broad button name on initial page load. A serial rerun using the established entry navigation button and waiting for page load passed all four upload cases. The ten medical-entry cases passed in the initial run. The harness adjustment is in `tmp/closeout-upload.mjs`. |
| Current document flow | Digital PDF to source navigation passed in three Adapt configurations. Scanned PDF completed real OCR after injected worker failure and retry. Corrupt and oversized PDFs were rejected, followed by valid recovery. |
| Visual preservation | 28 PNG captures. Protected content preserved in matched mobile and desktop comparisons, with overlay differences documented above. |

Core document processing and the shared local review are ready for Phase 3 development after approval. Production release remains pending authenticated validation, clinical governance and review of the remaining audit findings. Phase 3 work has not started.
