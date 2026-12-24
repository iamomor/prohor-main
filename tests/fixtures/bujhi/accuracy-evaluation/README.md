# Previously unused synthetic evaluation

Six fictional records with two layouts each were created for this sprint. Expected results were separately transcribed into `cases.json` and hash-frozen before the first evaluation. Expected SHA-256 is `1da03573024b888930b8b5ce97da926563553316562acc9488557eeaa9bf59bd`.

The same assistant prepared the literal document descriptions and the expected transcription. No independent human reader or external clinical reviewer verified them. This is a previously unused engineering check with explicit column headings. It is not independently authored clinical validation. Both variants of each record belong to the same evaluation group. None of these documents was used to tune extraction after evaluation.

The sixteen field slots cover CBC, thyroid, urine qualitative findings, an explicitly printed pressure and pulse, liver and renal tables. Printed intervals are fictional layout fixtures. They have no clinical approval or use beyond testing printed associations. The set lacks scanned, handwritten, multilingual, multi-page, missing-value and mixed-identity challenges. Those require separate evaluation and are not covered by a perfect score here.

Generate with `node tests/fixtures/bujhi/accuracy-evaluation/generate.mjs`. Set `BUJHI_CORPUS_ROOT=tests/fixtures/bujhi/accuracy-evaluation` before running the existing `score-bd-corpus.mjs` scorer with a local output path. Keep this folder outside production imports and public assets.
