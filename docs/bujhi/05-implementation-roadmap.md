# Bujhi implementation roadmap

Phase 0 is an audit and regression baseline. Start future work only after explicit approval and review of baseline gaps. Keep releases independently reversible and preserve the existing account and demo journeys.

| Phase | Scope | Acceptance and dependencies |
| --- | --- | --- |
| 1. Capture and source fidelity | Harden the existing single-image path, retain source coordinates and quality/failure states, preserve original image and explicit manual alternative. | Existing layout and keyboard regression checks, source/preview coordinate parity, synthetic fixtures, same-origin OCR, no new formats, no schema migration. Mobile camera permission and gallery work on supported devices. |
| 2. Multi-page and PDF | Add local page order, preview, bounded PDF text/render path and manual recovery. | Phase 1 source contract, review PDF dependency and resource budget, malformed documents fail safely, page count/identity conflicts explicit, keyboard order controls. |
| 3. Structured extraction and explanations | Add limited reviewed templates and bilingual terms, field-specific uncertainty, report-date and destination confirmation, reviewed-fact summary. | Phase 2 page contract or single-page compatibility. Fixture-based extraction, preserve raw tokens and units, explicit abstention, clinical and native-language content approval. |
| 4. Kit capture pilot | Add separately gated capture for explicitly supported kit formats and retain manual path. | Approved instructions catalog, labelled image validation, review of urgent and time-window behavior, repeatable quality checks, uncertain images abstain. No photo-based confirmation. |
| 5. Account persistence and history | Extend reviewed measurement allowlist where approved, map to Jibonrekha, add correction history and comparable views. | Separate database approval, local isolated integration test stack, ownership/RLS and idempotency evidence, clinician review where interpretation appears, same-subject and unit/date checks, accessible tabular view. |
| 6. Contextual education and sharing | Offer deliberate Barta education links and narrowly consented Bondhon sharing. | Source-linked responses, minimized data, exact record/recipient consent and revocation, audit, and verified delivery status. |

## Proposed Phase 1 file scope

- Existing `src/features/bujhi/ReportUpload.tsx`, `ImageMedicalEntry.tsx`, `upload-validation.ts`, `ocr-service.ts` and `SourcePreview.tsx`.
- Proposed `src/features/bujhi/capture-contract.ts` and `image-preprocess.ts` for explicit source metadata and local preview transformations.
- Existing `src/features/bujhi/upload.browser.test.mjs` and `validation.test.mjs` for fixture and capture regressions, with synthetic inputs under `tests/fixtures/bujhi/` if needed.

Scope the future diff to these boundaries. Preserve shipped shell, theme, navigation, CSS, kit result logic, account write scope and schema. Any expansion should have its own approval and regression evidence.
