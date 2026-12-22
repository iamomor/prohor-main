# Barta dataset additions

Add entries to `additions.json` without changing application code. Use the existing source and passage fields in `src/features/barta/approved-knowledge.ts`. Keep identifiers stable, use a new source version when the underlying reference changes, and retain the exact text, locator, language, stage, audience, and review provenance. Add variants to `questions`.

Keep proposed passages as `pending`. They are excluded from the exact and semantic indexes. When retiring an entry, use `withdrawn` and verify the missing evidence path. Do not copy chat transcripts, real measurements, or personal data into this file.

Branch CI validates the combined corpus, rebuilds its language indexes in the contract runner, and checks the release fixtures. For a bad snapshot, revert its dataset commit, run the same checks, and release the previous snapshot through the normal merge process.

A source entry identifies a reviewed reference. Finding a publisher URL does not establish that a passage has passed review. Keep discovery candidates in the review workflow until the source and passage are checked.
