# Kit photographic validation protocol — inactive foundation v1

December 23, 2026. This is an evaluation design and test-only validator contract, not a completed study. Current independently reviewed local result photos: **0**. No accuracy, sensitivity, specificity, faint-result detection rate or participant count is claimed. Existing public image links, leaflet illustrations and all 89 hypothetical scenarios are not clinical validation evidence.

## Data handling and annotation contract

Keep any future consented real dataset outside the application repository, build, analytics and external services. Obtain appropriate ethics/privacy review, informed consent covering collection and intended evaluation, removal procedures and qualified independent reviewers before intake. Never seek production accounts or patient records for engineering tests. Anonymous photo IDs alone do not anonymize image content: inspect metadata, background, packaging and visible identifiers in a controlled environment before use.

`tests/fixtures/bujhi/kit-annotations.mjs` is an offline test-only schema/policy guard. `validateKitAnnotations(records)` returns errors; `kitAnnotationSummary(records)` returns zero eligible records if any errors exist. It has no acquisition, upload or recognition function. Boolean consent/reviewer assertions are metadata checks, not independent proof of consent, qualification or authenticity. Those require documented external governance. Passing this validator does not activate any application feature.

| Field | Required meaning |
| --- | --- |
| `photoId` | Opaque `photo-…` identifier; never a patient name, phone number or account ID. |
| `modelId`, `exactModel`, `market`, `catalogueRef`, `instructionVersion` | Candidate profile ID plus exact physical product, intended market, catalogue reference and matched leaflet revision; all exact identity fields are required for validated records. Never infer the product solely from its brand. |
| `instructionsVerified`, `packEvidenceId` | Separately reviewed physical pack/model/market/IFU linkage. Required before a record can be labelled validated. |
| `kind`, `synthetic`, `parentPhotoId` | Distinguish original-photo, derived-photo, synthetic image and illustration. Derived files link to the root original. Synthetic/illustrated/derived records cannot count as independently validated originals. |
| `sha256` | Original byte fingerprint; related edits need additional group linkage because their hashes change. |
| `physicalTestId`, `sessionId`, `contributorGroup`, `sourceGroup` | Opaque group IDs joining all views, bursts, transformations, contributors and source batches. No personally identifying group labels. |
| `consentStatus` | `authorized` outside quarantine; missing/denied/revoked permissions must not enter development/evaluation use. |
| `split` | `development`, unseen `evaluation`, or `quarantine`; assign before tuning, keep the frozen evaluation set inaccessible to development. |
| `readingContext` | Explicit `timerStartEvent`, linked `timerStartEvidenceId`, verified start status, nonnegative elapsed seconds, sampling/capture context and uncertainty. A timestamp/EXIF value alone is insufficient. |
| `quality` | Human-recorded blur, glare, exposure, framing, orientation, visibility, multiple devices and unreadable/unknown labels. Current validator requires the object; completeness/vocabulary need protocol review before a real study. |
| `reviewers` | At least two distinct qualified blinded readers for a validated original, each with readerId, literal observed pattern, qualified and blinded flags. Qualification/conflict documentation belongs in a separate authorized reviewer register. |
| `adjudication` | Disagreement stays unresolved until an independent third reviewer records an ID, observed pattern and resolved status. Never overwrite original votes or resolve by majority silently. |
| `validationStatus` | `pending`, `excluded`, or `validated`; this describes record review, not clinical approval of software. |

There is deliberately no fabricated real-data example or completed adjudication file. Unit tests use explicitly synthetic metadata solely to exercise rejection paths.

## Split and duplicate controls

1. Calculate hashes and group all images from the same physical test, capture session, contributor and source batch. Link edits/crops/rotations to their root original; maintain a provenance manifest and a near-duplicate review outside this minimal validator.
2. Allocate whole groups to one split before tuning. The validator rejects matching hashes and group IDs across splits, missing derived parents, root/variant split mismatch and contradictory root grouping. Duplicate IDs are rejected. It cannot discover an undisclosed related photo or false group label from pixels.
3. Freeze evaluation inventory, labels, exclusions, software/provider version and hashes before opening results. Make a separate independent reviewer responsible for evaluation access. Do not tune thresholds on evaluation errors or move failed examples into development without creating a new versioned holdout.
4. Record every exclusion, unreadable image and abstention. Report coverage and uncertainty alongside any future performance estimate. No threshold or sample size is invented here; clinicians, study designers and statisticians must approve device-specific targets and the power/sample plan.

## Evaluation requirements

Validate separately for every exact device, IFU revision and intended market. Include intended phones/browsers, lighting, focus, skin/background variation where relevant, orientation, cropped windows, multiple devices, ambiguous control/marks, incomplete digital text/negation and timed reads. Deliberately late/unknown-time examples must retain their uncertainty. Include invalid and unreadable states rather than forcing a binary pregnancy result.

Blind reviewers to software predictions and one another's initial votes. Record observed markings/display literally before any interpretation. Preserve disagreement, link independent adjudication and retain clinician-reviewed evidence for any final reference label. A photograph cannot prove test validity, sample handling or test-start time by itself. A faint/colourless feature must never be converted into a positive label merely because software can enhance it.

Future reporting must include the locked provider/model/preprocessing versions, independent device-specific confusion tables, abstention/coverage rates, errors by quality/time/device subgroup, uncertainty intervals, leakage audit, exclusions and limits of generalizability. No visual result classification, faint-result recognition or accuracy claim may activate from this foundation alone.

## Mapping all existing scenarios

The authoritative [previous matrix](22-kit-device-evidence-matrix.tsv) preserves all 89 hypothetical expectations and proposed regression IDs. The executable `kit-device-registry.test.mjs` now creates a named test for each S001–S089 from the original CSV: each asserts the candidate exists and the shipped provider abstains. These are **disabled-provider policy tests**, not implementations or verification of the hypothetical photographic outcome. Existing `kit-result.test.mjs` and `kit-experience.browser.test.mjs` separately cover manual user-supplied observations, late/unknown windows and urgent/manual fallback. The new image browser scripts cover synthetic consent, preparation, reset, accessibility and uncertainty controls.

For every scenario below, actual recognition of the described condition requires appropriately consented, device-matched photographs and independent review. Timing scenarios additionally require separate evidence of the IFU-defined start and elapsed time. Deterministic policy tests can accept explicit flags/context; they cannot establish that software can infer those flags from pixels. No photo or hypothetical expected outcome is counted as validated by the mapping.

<!-- Scenario mapping generated from the existing supplied CSV; no new scenarios. -->

| Scenario | Profile | Supplied condition (hypothetical) | Current deterministic test | Remaining evidence |
| --- | --- | --- | --- | --- |
| S001 | PN | C and T | Named S001 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S002 | PN | C alone | Named S002 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S003 | PN | T alone | Named S003 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S004 | PN | neither | Named S004 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S005 | PN | faint ambiguous T | Named S005 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S006 | PN | colourless shadow | Named S006 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S007 | PN | background dye obscures C | Named S007 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S008 | EH | C and T | Named S008 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S009 | EH | C alone | Named S009 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S010 | EH | T alone | Named S010 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S011 | EH | neither | Named S011 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S012 | EH | faint ambiguous T | Named S012 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S013 | EH | colourless shadow | Named S013 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S014 | EH | background dye obscures C | Named S014 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S015 | RD | control and plus | Named S015 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S016 | RD | control and minus | Named S016 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S017 | RD | plus but no control by deadline | Named S017 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S018 | RD | control but empty result | Named S018 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S019 | RD | partial cross | Named S019 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S020 | RD | minus at 1 min | Named S020 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S021 | WI | Not Pregnant | Named S021 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S022 | WI | Pregnant 1–2 | Named S022 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S023 | WI | Pregnant 2–3 | Named S023 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S024 | WI | Pregnant 3+ | Named S024 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S025 | WI | book symbol | Named S025 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S026 | WI | blank after 3 min | Named S026 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S027 | WI | flashing | Named S027 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S028 | WI | left edge cropped | Named S028 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S029 | PN | glare | Named S029 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S030 | PN | blur | Named S030 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S031 | PN | cropped control or display | Named S031 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S032 | PN | heavy shadow | Named S032 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S033 | PN | multiple tests | Named S033 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S034 | PN | unresolved orientation | Named S034 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S035 | PN | edited image | Named S035 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S036 | PN | uncertain timing | Named S036 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S037 | PN | expired kit | Named S037 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S038 | PN | wrong foil | Named S038 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S039 | PN | LH ovulation test | Named S039 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S040 | PN | screen replay | Named S040 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S041 | EH | glare | Named S041 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S042 | EH | blur | Named S042 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S043 | EH | cropped control or display | Named S043 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S044 | EH | heavy shadow | Named S044 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S045 | EH | multiple tests | Named S045 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S046 | EH | unresolved orientation | Named S046 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S047 | EH | edited image | Named S047 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S048 | EH | uncertain timing | Named S048 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S049 | EH | expired kit | Named S049 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S050 | EH | wrong foil | Named S050 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S051 | EH | LH ovulation test | Named S051 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S052 | EH | screen replay | Named S052 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S053 | RD | glare | Named S053 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S054 | RD | blur | Named S054 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S055 | RD | cropped control or display | Named S055 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S056 | RD | heavy shadow | Named S056 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S057 | RD | multiple tests | Named S057 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S058 | RD | unresolved orientation | Named S058 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S059 | RD | edited image | Named S059 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S060 | RD | uncertain timing | Named S060 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S061 | RD | expired kit | Named S061 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S062 | RD | wrong foil | Named S062 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S063 | RD | LH ovulation test | Named S063 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S064 | RD | screen replay | Named S064 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S065 | WI | glare | Named S065 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S066 | WI | blur | Named S066 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S067 | WI | cropped control or display | Named S067 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S068 | WI | heavy shadow | Named S068 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S069 | WI | multiple tests | Named S069 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S070 | WI | unresolved orientation | Named S070 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S071 | WI | edited image | Named S071 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S072 | WI | uncertain timing | Named S072 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S073 | WI | expired kit | Named S073 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S074 | WI | wrong foil | Named S074 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S075 | WI | LH ovulation test | Named S075 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S076 | WI | screen replay | Named S076 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S077 | QT | any image | Named S077 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S078 | GS | any image | Named S078 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S079 | AC | any image | Named S079 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S080 | PR | any image | Named S080 disabled-provider abstention test | Matched actual photo + independent review; none supplied |
| S081 | PN | 301 seconds after test start | Named S081 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S082 | PN | 360 seconds after test start | Named S082 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S083 | PN | 900 seconds after test start | Named S083 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S084 | EH | 301 seconds after test start | Named S084 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S085 | EH | 360 seconds after test start | Named S085 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S086 | EH | 900 seconds after test start | Named S086 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S087 | RD | 601 seconds after test start | Named S087 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S088 | RD | 660 seconds after test start | Named S088 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
| S089 | RD | 1200 seconds after test start | Named S089 disabled-provider abstention test | Matched photo + independent read + verified test-start/time evidence |
