# Barta dataset additions

Add entries to `additions.json` without changing application code. Use the existing source and passage fields in `src/features/barta/approved-knowledge.ts`. Keep identifiers stable, use a new source version when the underlying reference changes, and retain the exact text, locator, language, stage, audience, and review provenance. Add variants to `questions`.

Keep proposed passages as `pending`. They are excluded from the exact and semantic indexes. When retiring an entry, use `withdrawn` and verify the missing evidence path. Do not copy chat transcripts, real measurements, or personal data into this file.

A push that touches the dataset or retrieval code runs the [Barta retrieval dataset workflow](../../.github/workflows/barta-retrieval.yml). It validates the combined corpus, checks source versions and new approved aliases, runs the Barta contracts, and builds an E5 vector index from the approved question aliases. The benchmark ranks each response language separately and combines dense and existing sparse ranks by reciprocal rank fusion. The snapshot includes source versions, corpus revision, model revision, and file checksums.

CI only publishes `barta-retrieval-snapshot` after the sparse and E5 hybrid Top-1 and Top-5 counts meet the frozen baseline in every test group. The previous successful artifact also sets a floor when it used the same probes. If a push fails, the job stays red and restores the previous successful artifact from the same branch as `barta-retrieval-rollback` when one exists within retention. A rejected candidate never becomes the current artifact. This rollback applies to build artifacts. Restore live data through the normal owner-controlled release process, checking that withdrawn passages stay excluded.

## Benchmark

This engineering set has 73 topic-labelled probes, 116 approved passages and 507 indexed aliases. The probes use the repository's existing evaluation fixtures plus supplemental Bangla, typo and regional examples. The initial dataset has zero normalized exact overlaps with the fixed probes. These labels measure topic retrieval and do not establish clinical accuracy or an independently labelled holdout.

| Ranker | Top-1 | Top-5 | MRR@5 |
| --- | ---: | ---: | ---: |
| Existing TF-IDF | 33/73 | 51/73 | 0.5438 |
| E5 small q8 | 39/73 | 60/73 | 0.6546 |
| E5 small q8 + TF-IDF | 39/73 | 61/73 | 0.6427 |
| Multilingual MiniLM q8 | 29/73 | 47/73 | 0.4822 |
| Multilingual MiniLM q8 + TF-IDF | 33/73 | 55/73 | 0.5797 |

E5 with rank fusion improved Banglish Top-1 from 10/20 to 11/20, while dense E5 alone scored 6/20. The three-example regional slice did not improve.

The table is the Windows x64 benchmark. The pinned q8 model on the GitHub Linux x64 runner produced hybrid Top-1 38/73, Top-5 61/73 and MRR@5 0.6358. One Bangla-script top rank changed. The Linux gate uses that observed platform floor, and subsequent pushes also compare against the last good artifact on the same platform.

To reproduce from the repository root in a POSIX shell:

```sh
npm ci --prefix tools/barta-retrieval
BARTA_RETRIEVAL_INPUT="$PWD/test-results/barta-input.json" npm run test:contracts -- barta-understanding
node tools/barta-retrieval/embeddings.mjs test-results/barta-input.json test-results/barta-candidate e5 minilm
node tools/barta-retrieval/publish.mjs test-results/barta-candidate test-results/barta-published tests/fixtures/barta-eval/retrieval-baseline.json
```

Use a path outside the contract runner's output directory. The model runs locally; the first run downloads the pinned model files.

## Chat shadow mode

Download a passing `barta-retrieval-snapshot` artifact for the same corpus as the running app. Run the worker on the same host as the chat server:

```sh
npm ci --prefix tools/barta-retrieval
node tools/barta-retrieval/shadow-server.mjs /path/to/unpacked-snapshot 3019
```

Set `BARTA_E5_SHADOW_PORT=3019` on the chat server to opt in. Leave it unset to turn shadow off. Restart the worker when switching datasets. A mismatched corpus revision fails closed. The worker binds to loopback and runs the pinned E5 model locally. A deployment needs a host that can run the worker alongside Next.js.

For eligible ephemeral requests, the shadow comparison runs after the response. It reuses the sparse rankings, checks the dense IDs against the live approved language and stage, and emits `barta_shadow_rank` with candidate IDs, elapsed time and top-rank agreement. It does not log text, account identifiers or history. Safety replies, exact matches and routes that bypass semantic retrieval do not enter shadow. The existing retrieval and evidence gate still select all user-facing answers. Worker errors, saturation and timeouts leave the chat response unaffected.

## Coverage review

Set BARTA_REVIEW_QUEUE_FILE to an absolute JSONL path on persistent server storage to retain review gaps. Each request contributes deduplicated category/topic metadata and the corpus revision after its response. Raw questions, account IDs, clinical measurements and conversation history are excluded. Storage errors emit a categorical failure event.

An operator can use the source discovery command to retrieve passages from a direct approved publisher URL for review:

    node tools/barta-retrieval/discover-source.mjs https://www.nhs.uk/vaccinations/vaccination-tips-for-parents/ postnatalVisits /private/pending-source-passages.jsonl

The importer validates every redirect against exact approved publisher hosts, bounds the response size, and stores source text as pending. Review the original location, applicability, translation and reuse basis before adding an entry to additions.json. The clinical reviewer must complete the existing source/passage approval metadata. Discovery never approves or publishes a passage.

A source entry identifies a reviewed reference. Finding a publisher URL does not establish that a passage has passed review. Keep discovery candidates in the review workflow until the source and passage are checked.

## Dataset push pipeline (additive, no-regression)

`node tools/barta-retrieval/dataset-pipeline.mjs [additions.json] [outDir]`
validates schema/version/review provenance, generates candidate safety
prototypes from approved danger question wordings (current prototypes in
`src/features/barta/safety-concepts.mjs` are kept; candidates only add),
builds the approved-alias retrieval manifest with checksum, and
shadow-compares candidate vs current on the unseen-variant safety
holdout (`tests/fixtures/barta-eval/safety-holdout.json`). It promotes
only when candidate recall and escalation are not below current and
false positives are not above current; otherwise it keeps current and
reports why. A dataset push can never make safety worse than the
working layer.

Promotion writes a versioned snapshot
(`safety-prototypes.snapshot.json`: version checksum, metrics, added
prototypes, rollback note) plus `retrieval-manifest.json` to the output
directory. The runtime safety file is never auto-rewritten: adopting a
promoted snapshot is a reviewed commit, and rollback is restoring the
previous snapshot. Pending/withdrawn passages never contribute
prototypes or aliases. Invalid datasets exit non-zero.
