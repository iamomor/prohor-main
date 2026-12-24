# Bujhi Phase 1 capture implementation

## Implemented flow

The existing Medical Report photo step retains its camera hint (`capture="environment"`) and gallery file picker. Both accept one JPEG, PNG or WebP image under 10 MiB. The signature check remains in place. A successful selection is decoded locally before it is presented. Empty, unsupported, corrupt, undecodable and resource-unsafe files show an accessible error; cancelling a picker leaves the current photo intact. Repeated selection and replacement are supported.

The preview gives an advisory quality state. Dimensions, average lightness, tonal range and a simple edge measure can raise concerns about low resolution, darkness, brightness, low contrast or possible blur. A concern requires the user to acknowledge that they checked the photo before continuing. This is an image readability hint, not a medical accuracy, completeness or authenticity score. Heuristics can miss glare, missing margins and blur and can flag a readable page.

Rotate left, rotate right and a fixed 5% edge crop operate on a temporary decoded bitmap. The crop button is keyboard operable and does not require dragging. The user can restore the original, replace the photo or retake it. Cropping requires the user to check dates, units and notes. No automatic filters or text reconstruction are applied. The original `File` is never overwritten.

## Data flow and source fidelity

`ReportUpload` holds the original file, its object URL, quality state and an optional processed file/object URL in component memory. It passes the original and processed file separately to `ImageMedicalEntry`. The existing Tesseract worker reads the processed file. The OCR fingerprint is computed from the original. The original goes to the existing report review and `SourcePreview`. OCR line positions are omitted when pixels were transformed because exact source mapping is unavailable. The reviewer can still inspect the original and correct extracted values. Object URLs and decoded bitmaps are released on replacement, reset or unmount. No new browser storage, upload endpoint, database table or cloud service is used.

## File scope

- `src/features/bujhi/ReportUpload.tsx`: preview, local quality status, adjustments, replacement and OCR handoff.
- `src/features/bujhi/ImageMedicalEntry.tsx`: separate original and processed arguments; discard cancelled/outdated OCR results.
- `src/features/bujhi/ocr-service.ts`: fingerprint original source and suppress inaccurate transformed coordinate highlights.
- `src/features/bujhi/image-preprocess.ts` (new): bounded bitmap decode, quality heuristics and reversible canvas transformations.
- `src/features/bujhi/upload.browser.test.mjs`: synthetic rotation/crop/reset browser regression.
- `src/features/bujhi/medical-entry.browser.test.mjs`: quality acknowledgement in the existing OCR test and review screenshots.
- `docs/bujhi/qa/phase1/` (new): local synthetic visual regression captures.
- `tests/fixtures/bujhi/generate-phase1.mjs` and `phase1/` (new): fictional image variants and malformed-file fixtures for capture checks.
- `docs/bujhi/06-phase1-capture-implementation.md` and `07-phase1-validation.md` (new): implementation and validation record.

The existing file gate (`upload-validation.ts`), OCR engine and parser, report correction, kit, homepage, manual and voice entry, PDF demonstration, account save boundary, global CSS and design tokens remain unchanged.

## Compatibility, privacy and deferred work

Camera behavior and permission prompts are browser and device controlled. A file picker remains available. `createImageBitmap` and Canvas support are needed for local assessment; unsupported browsers receive a processing error and can use manual entry. EXIF orientation is applied during decode and is not applied twice. There is no persistent source image storage. Quality checks downsample to at most 256 pixels on the longest side; decoded input is capped at 32 million pixels. The existing 10 MiB byte limit remains.

HEIC/HEIF, general PDF parsing, multiple pages, document boundary detection, glare/skew detection, medical interpretation and new persistence are deferred. Physical-device camera, screen-reader output and live authenticated Supabase saving require separate verification.
