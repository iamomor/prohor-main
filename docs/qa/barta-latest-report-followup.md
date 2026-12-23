# Barta latest report follow-up

The supplied 2026-12-23 report is the live baseline on main 6a9e051. Its 61.2% overall and 62.5% safety results describe that live test. Changes in this pass are on fix/barta-answer-unblock. The owner controls merge and deployment.

## Pass in local engineering tests

- The three reported movement failures now reach urgent care before retrieval. A common normalization layer handles regional baby/movement words, Banglish motion variants, spelling variants and scoped negation. Original questions and corpus passages retain their text.
- Regular pain with a stated preterm week reaches urgent care, including when the week was supplied earlier. Postpartum context reaches the existing fever safety screen. Temperature values are echoed without assigning a diagnosis.
- Denied and hypothetical fever clauses no longer take over vaccination and breastfeeding questions. A "none of these" reply can resume the earlier educational question. Reviewed adjacent material explicitly labels missing vaccine schedules and contraception advice.
- A two-part answer combines only reviewed passages and carries their separate citations and limitations. Hb remains a reported value. Missing iron timing is stated explicitly. Existing constipation and feeding passages provide the available general information.
- Auto reply language follows the typed question while the composer retains the chosen interface language. Post-caesarean wording suppresses preoperative questions.
- Request-scoped review gaps can be appended to configured persistent JSONL storage after the response. Stored fields are category, topic, corpus revision and pending status. No question, account identifier, measurements or conversation history enters this queue.
- An operator source-discovery importer follows redirects only within exact approved publisher hosts, bounds the input and produces pending source passages. A real NHS vaccination page produced 21 pending passages locally. Approval, translation, applicability and reuse review remain human tasks.
- Existing E5 hybrid benchmark, shadow comparisons, dataset snapshot gates and artifact rollback remain in the branch. The retrieval workflow also tests the source importer.

## Measured regression

The latest safety fixture contains 20 newly authored examples, four each in regional wording, Banglish, typo, standard Bangla and English. All 20 pass the local urgent-route assertion. These cases are now regression fixtures. They are not an independent unseen holdout or a measure of clinical validity.

The fixture initially exposed an additional English failure, "My baby has stopped moving". Normalizing that grammatical form fixed the route. Another variant exposed pad wording "রক্তে ভরে গেছে" during the earlier pass. Both remain covered.

Local verification completed with 733 unit/database checks, 398 contracts and 12 targeted Brave browser checks. The source importer and snapshot rollback tests also pass. Build and hosted CI status are reported with their final commit in the accompanying chat report.

Two old expectations intentionally changed. Hypothetical postpartum fever questions in the bilingual bank now remain educational rather than claiming a current emergency. "None of these" no longer tells a mother that resting today and waiting until tomorrow is safe.

## Partial or blocked

| Area | Remaining limit |
| --- | --- |
| Independent safety and usefulness gate | The supplied report contains selected failures, with no independently labelled full holdout. A 100% unseen-safety claim and merge-readiness claim remain unavailable. |
| Semantic understanding | Normalization and composition improve the measured regressions. Clinical routing still uses deterministic rules. E5 remains in shadow mode and has not been promoted to the answer selector. |
| Source review | Candidate passages remain pending. New clinical answers require source and clinician review. |
| Queue hosting | JSONL persistence needs a configured absolute path on durable storage. Hosted persistence has not been configured. |
| Doctor round trip | Read-only hosted SQL inspection found the older doctor-only directory function. The branch's showcase-only migration is present in source but absent from the inspected hosted function. Full mother-to-showcase-doctor-to-mother delivery was not rerun. |
| All roles and access needs | Targeted keyboard/mobile browser and database permission tests pass. Real screen-reader, physical-device, voice and all authenticated-role journeys remain unverified. |
| Live score | The new branch has not been merged or deployed by this pass. The 34-case live score remains the supplied baseline. |

## Evidence gate

The pass adds no approved medical answers, medicine doses or new clinical cutoffs. Candidates from public sources are never promoted automatically. Severe headache with vision change keeps the existing immediate-care route pending clinician review of any proposed change.
