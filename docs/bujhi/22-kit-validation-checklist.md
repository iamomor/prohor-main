# Kit validation checklist

This is a proposed acceptance checklist. Unchecked items remain outstanding. The existing manual questionnaire is the P0 baseline. The report explainer remains the delivery priority.

## Assessment completed

- [x] Inspect all ten files in the new kit package and reuse prior source inventories and manual logic.
- [x] Verify eight disabled profiles, 89 scenarios, four public photo references and empty pack/photo/reader/adjudication tables.
- [x] Map every S001–S089 to an existing partial analogue or uniquely identified proposed regression in `22-kit-device-evidence-matrix.tsv`.
- [x] Inspect `kit-result.test.mjs` and `kit-experience.browser.test.mjs`.
- [x] Run the existing pure manual kit test. One test file passed, with no failed or skipped tests.
- [x] Keep result recognition disabled and preserve application files during this assessment.

## P0 manual flow and educational material

- [ ] Rerun the four existing kit browser tests against the latest manual UI using synthetic user observations, including faint marks, urgent help, late/unknown time, missing control, back navigation, offline notice and optional save failure.
- [ ] Verify keyboard-only paths, Bangla/English, all themes, Adapt high contrast, increased text, focused view, reduced motion, 320px reflow and desktop source-free manual flow.
- [ ] Verify that no document or photo is silently classified or persisted and that unsupported-device fallback preserves manual access.
- [ ] Compare screenshots with the current kit before changing application code. Obtain approval for any significant UI change.
- [ ] Match model, market, legal maker, REF, lot, expiry, foil and full IFU revision before presenting model-specific information.
- [ ] Directly read and independently transcribe PN/EH instructions. Resolve PR's missing upper limit and the incomplete QT/GS/AC inserts. Keep `506010-11`, `506011-10` and UK DIGITAL instructions separate.
- [ ] Have two bilingual reviewers verify timing, invalid states, negation and educational copy. Record author, reviewer, exact page, revision, approval scope and recheck date.
- [ ] Reconcile model-specific follow-up wording with the existing generic retest logic through qualified review before any change.
- [ ] Exercise all known-time, unknown-time, expiry and unsupported-profile policy cases from the scenario matrix with explicit inputs. Keep these deterministic checks separate from visual detection.

## P1 capture and identification pilot

- [ ] Obtain approval before editing `KitExperience.tsx`, `kit-copy.ts`, `kit-result.ts` or capture integration. Reuse current controls and preserve manual/safety behavior.
- [ ] Obtain permissions for internal review, training, evaluation and demo separately. Store consent and private originals outside Git/public folders and remove identifiers/GPS.
- [ ] Populate pack and photo intake with physical-test ID, actual model/lot, source group, original/derivative relation, elapsed time evidence, phone, lighting and angle.
- [ ] Test camera/gallery permission refusal, cancellation, replacement, cleanup and local-only processing with synthetic captures before device-photo evaluation.
- [ ] Validate quality assessment and identity assistance separately, including cropped controls, glare, low light, multiple devices, wrong foils and LH products.
- [ ] Preserve unknown identity and unknown time. Record limitations of detecting edits, screenshots and replays rather than promising universal detection.

## P2 independent result validation

- [ ] Assemble actual matched full-view and detail photographs covering every applicable S001–S089 state. Synthetic renderings test software mechanics only.
- [ ] Use two qualified blinded readers with IFU and trustworthy timing evidence. Hide prior labels, filenames, model predictions and other votes.
- [ ] Adjudicate disagreements independently with reasons, retaining unresolved cases and abstentions.
- [ ] Group crops, repeated frames, near duplicates, physical devices, contributors and sessions before any split. Keep public references 14/15 in the same source group.
- [ ] Quarantine the conflicting public source 17 until identity, timing and meaning are independently resolved. Verify exact reuse terms for every photo.
- [ ] Have independent clinical/statistical reviewers specify sample size, acceptance thresholds and false-reassurance stopping criteria before evaluation.
- [ ] Freeze software and thresholds before opening a locked test set with unseen lots/sites/phone families.
- [ ] Report independent-test counts, per-model/state confusion matrices, abstentions, reader agreement, coverage, error among answered cases and confidence intervals. Count invalid/unsupported inputs given definite answers explicitly.
- [ ] Independently validate faint marks, colourless shadows, complete digital negation, partial cross/control errors and difficult imaging conditions. Separate displayed pattern from clinical confirmation.
- [ ] Obtain documented approval and rollback ownership before enabling any profile or making recognition-accuracy claims.

No checklist item authorizes clinical rule activation or pregnancy-kit code changes. The readiness assessment ends with the three requested documents for user review.
