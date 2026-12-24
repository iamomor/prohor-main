# Phase 2C review integration

Continued locally on `feature/bujhi-virtual-lab`, HEAD `af9de5ac939c1a4314360473f65a0c82073739a7`, origin `https://github.com/iamomor/prohor-main.git`. All earlier tracked/untracked work and research were retained. No dependencies, database schemas, global design or unrelated modules were changed in this phase.

## Review and persistence boundary

`DocumentCapture.tsx` now supplies the combined extracted report to the existing `ReportReview.tsx`; its separate inline field editor was removed. Stable page/field IDs retain independent repeated measurements, original tokens, units, raw page text and page references. The existing editor records correction history, resets confirmation when a value changes and requires field checks. It supports source zoom and a source-page selector; every extracted field has an original-page action. Selection uses stable page IDs rather than display indexes. No exact highlight is claimed. Combined report data is memoized so thumbnail navigation does not discard corrections. Reordering remounts the review; page removal, replacement and adjustment make the document incomplete and remove the stale review.

The shared component's `localOnly` mode blocks both record saving and local draft persistence and does not enter the explanation flow. It states the multi-page save limitation. The existing single-image review/save path keeps its default behavior. The authenticated `/api/reports/commit` contract accepts only review ID, field ID and explicit confirmation; identity, mother role, same-origin and RPC ownership checks remain unchanged. No generic multipage observations are sent through that narrow endpoint. No upload or extraction is automatically saved.

## Source geometry and thumbnails

`source-geometry.ts` retains genuine PDF.js text spans (verbatim text, position, dimensions and source ordering), original PDF dimensions, bottom-left coordinates and document rotation. Conservative baseline proximity groups candidate rows; row/column interpretation remains explicitly uncertain. Missing cells are never filled and no medical field is assigned using guessed table proximity. OCR still uses the existing engine; source highlights are withheld when preprocessing makes mapping unreliable. Page adjustment metadata remains separate. Automatic reliable wrapped-row/column reconstruction and transformed source overlays remain limited.

`PageThumbnail.tsx` renders a 96-pixel canvas preview, releases decoded image resources and ignores late results after unmount. Page-selection buttons include numbering and pressed state; controls retain keyboard alternatives. Original high-resolution page preview uses the existing SourcePreview. Replacement file inputs now fit narrow screens. Repeated additions also check the total original-file budget before import.

## /api/me investigation

Only `.env.example` exists locally. `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_SITE_URL` are absent from the process environment. `publicSupabaseConfig()` returns null, `createServerSupabase()` returns null and `readIdentity(null)` returns unavailable (503 internally). The existing `handleMeGet` maps that unavailable state to HTTP 500. Thus missing local configuration explains the reported behavior; authenticated session or live Supabase connectivity has not been tested. No credentials were printed or fabricated and the endpoint's established contract was not changed.

To enable live synthetic-account testing: create `.env.local` using `.env.example`, supply a development Supabase URL and public publishable key plus localhost site URL, restart Next.js and sign in using an authorized synthetic mother account with the existing approved backend provisioned. Never supply a service-role key to the browser. No database migration is authorized here.

## Files

Modified: `DocumentCapture.tsx`, `ReportReview.tsx`, `document-pages.ts`, and `medical-entry.browser.test.mjs` (image-only assertions scoped to camera/gallery inputs). Added: `PageThumbnail.tsx`, `source-geometry.ts`, `source-geometry.test.mjs`, this record and the final acceptance record. The roadmap receives a continuation note. Synthetic browser scripts and screenshots are retained with the validation artifacts. Phase 2A evidence and source PDFs were not edited. Generated Next environment imports were restored after building. No commit, push or deployment was performed.
