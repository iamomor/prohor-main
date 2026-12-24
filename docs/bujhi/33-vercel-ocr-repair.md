# Vercel OCR screenshot and empty-explanation repair

Branch: rework/bujhi-quality-integration. Latest main integrated: 4e48565e0171adc6977636af5243ab148ed0e2d0. Scope: report processing and review only; no global CSS, tokens, homepage, kit logic, database, clinical rules or Vercel configuration changes.

## Diagnosis

The supplied screenshots show the input itself includes a report preview, filename and zoom controls, with portions of the report clipped or very small. OCR recognized viewer fragments, and the review projection previously allowed filename labels into the result list. Individually checking a punctuation fragment could make it eligible for educational explanation. Separately, checking the consolidated checkbox with zero observations enabled an empty explanation.

Public production checks returned HTTP 200 with expected JavaScript/gzip types for the worker, English/Bangla traineddata and SIMD engine. Actual Chromium OCR against https://prohor-main.vercel.app using only synthetic local files reproduced the local production build: eight CBC measurement rows from the original fixture and zero from a small nested-preview equivalent. No POST/PUT/PATCH requests or browser page errors occurred in these two runs. This supports an input/extraction/review defect, rather than a missing-asset deployment error in this tested browser. It does not verify every deployment, browser or account session.

The exact screenshot input file was not available as a local attachment. The screenshot-of-preview class was reproduced with a generated synthetic equivalent. The exact filename/punctuation fragments shown in the user's screenshot are covered by deterministic regression tests; those tests are separate from actual OCR evidence.

## Repair

- Filenames and known viewer controls stay in lossless source text but are excluded from observations and summaries, including stale verified rows.
- Punctuation-only fragments cannot be confirmed or enter summaries. Legitimate qualitative signs, grades, numerical values, dates, Bangla values and unfamiliar clinical labels remain supported.
- The existing review workspace displays recovery guidance when no findings are available.
- Understand report requires at least one usable verified observation. Checking an empty page no longer enables an empty explanation. Existing Back and manual entry paths remain available.

## Evidence and limits

Before/deployed-before JSON and screenshots are under qa/vercel-ocr-repair. The original synthetic CBC produced eight extracted rows and six collectively verified rows before this repair; RBC unit/reference OCR and MCH unit case were flagged for individual review. These are retained limitations, not claims of universal accuracy. The tiny nested image had no usable rows before the change. Final results follow below after production-build validation.

The prior broad synthetic tests missed this nested-viewer input class and empty-result continuation path. Historical test totals remain historical. No real patient documents were used or transmitted. Unapproved interpretation and automatic kit recognition remain disabled. A branch push does not update the production main deployment by itself; use the branch preview or the normal reviewed merge/deployment workflow. No direct main push or deployment is part of this repair.
## Hosting status observed before push

GitHub's Vercel status for the previous branch commit bfaf231 was failure: 'Deployment rate limited — retry in 24 hours.' The latest integrated main 4e48565 had a successful Vercel deployment. The earlier branch failure was a hosting rate limit, not a compile failure; it does not establish that a new attempt will also be limited. The new commit status must be checked separately after push. No billing change or automatic repeated redeploy is performed.

A larger preprocessing-scale experiment did not recover the tiny nested fixture and was reverted. Existing OCR preparation, original bytes and source geometry remain unchanged. Browser validation also caught an existing direct-paragraph hiding selector; the recovery message uses a semantic status wrapper so it remains visible without changing CSS.

## Additional layout check

The pre-existing, inventoried public dummy CBC PDF was rasterized locally and read through the production browser UI. Its provenance restricts binary redistribution, so its source and screenshots remain under ignored tmp paths. This is an existing development sample, not independent holdout evidence. It exposed colon-split timestamps as candidates and an OCR reference bound of 345 where the printed source reads 34.5. Timestamp fragments are now metadata. Mixed decimal/integer reference formatting with a long integer bound is conservatively flagged for explicit source review; no bound is repaired or inferred. Broad but genuine intervals can still be individually checked. The interface explains why a decimal check is needed, and inline correction can use the printed bound before comparison. This is a text-reliability safeguard, not a clinical threshold.

## Final validation

| Check | Result |
| --- | --- |
| Full refreshed-main unit suite | 1,229 passed, 0 failed, 0 skipped |
| Final focused report/review suite after embedded-PDF exemption | 41 passed, 0 failed |
| Production build | Exit 0; all 95 static pages generated |
| Standalone typecheck | Exit 0 |
| Full lint | Exit 0; one existing LookingBack.tsx:333 hook-dependency warning |
| Final changed-file lint | Exit 0; no findings |
| Actual browser regression | 37 checks passed; six language/theme contexts with responsive/Adapt/axe/Back checks, plus safe OCR-worker failure recovery |
| Targeted production-build browser journeys | Original synthetic CBC and nested-preview recovery passed; mobile Bangla/high contrast/increased text and keyboard Back passed |
| Existing public dummy layout | Actual OCR, decimal-reference warning, inline correction, meaningful summary and Back passed; no external writes or page errors |

The six-context regression repeats one synthetic CBC across presentation preferences; it is not 37 independent medical reports. Public dummy results are development evidence, not holdout or clinical validation. Tests use actual browser OCR, except the explicitly induced worker-failure recovery case. No successful OCR output is mocked.

| Observed behavior | Before | After |
| --- | --- | --- |
| Original synthetic CBC | 8 rows, 6 collectively verified | Same 8 rows, same 6 collectively verified; meaningful explanation |
| Tiny nested screenshot | 0 rows; checking the page enabled an empty explanation | 0 rows; visible recovery guidance and explanation remains disabled |
| Screenshot filename/punctuation replay | Could enter observations or be individually verified | Source retained; filenames excluded and unreadable punctuation blocked |
| Public dummy timestamp candidates | 2 timestamp fragments among 26 rows | 0 timestamp fragments among 24 rows |
| Public dummy suspicious MCHC reference | Misread bound eligible for collective review | Decimal warning and individual check required; no guessed repair |

The public dummy raster retained 21/22 exact expected numerical values and 16/20 exact nonempty units before manual correction. The RBC Count value remained unreadable; Absolute Eosinophils and Platelet Count units read /eumm instead of /cumm, and MCH unit case read Pg instead of pg. These stay outside collective verification. Two section headers remain as unreadable pending candidates, never checked findings. The test corrected the reference to the value independently visible in the supplied/local source, then verified that the summary used that correction. Numerical extraction accuracy was not improved by this safety repair, and is not declared universally accurate.

Evidence: qa/vercel-ocr-repair contains before/deployed-before/after results, synthetic screenshots, regression preferences/axe results, focused/full test logs, build/typecheck/lint logs and public-dummy numerical scoring. Licensed public source binaries and their screenshots remain local under ignored tmp. Authenticated account persistence and independent clinical/screen-reader/user acceptance were not re-certified; their previous restrictions remain.

Run locally against a completed production build on port 3001:

    node tests/fixtures/bujhi/acceptance/vercel-ocr-repair.browser.mjs after

The test defaults to that local origin. REPAIR_URL can point to the intended deployment for an explicitly authorized synthetic-only check. Existing extraction/source geometry and all unapproved clinical/kit recognition activation states are preserved. The change uses five runtime components/helpers and two test files; modified-files.txt lists the complete staged change including QA artifacts.