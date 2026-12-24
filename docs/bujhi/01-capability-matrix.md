# Bujhi Phase 0 capability matrix

I = implemented in active code, runtime evidence or gaps listed in the baseline. P = partial. L = local-only. M = generic manual local entry without a dedicated typed capability. G = generic explanation or glossary context, not individualized interpretation. D = demo-only. V = verified by targeted synthetic test at the stated layer. — = unsupported in the traced Bujhi route. ? = requires device or environment validation. Local and Jibonrekha display assume user review, valid destination and required data. History means structured comparison across reports.

| Measurement | Recognize | Extract | Display | Explain | Correct | Local save | Account save | Jibonrekha | History | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Blood pressure | P | P | L | G | L | L | — | L | — | OCR pair; legacy structured input, no independent component observations |
| Systolic pressure | P | P | L | G | P | P | — | P | — | Components of a BP pair only |
| Diastolic pressure | P | P | L | G | P | P | — | P | — | Components of a BP pair only |
| Heart rate | P | P | L | G | L | L | — | L | — | Legacy pulse; FHR is a distinct scan code |
| Resting heart rate | — | — | M | G | M | M | — | M | — | No typed Bujhi recognition; generic legacy observation only |
| Oxygen saturation | — | — | M | G | M | M | — | M | — | No typed Bujhi recognition; generic legacy observation only |
| Respiratory rate | — | — | M | G | M | M | — | M | — | No typed Bujhi recognition; generic legacy observation only |
| Temperature | — | — | L | G | L | L | — | L | — | Legacy manual vitals; no dedicated OCR label |
| Weight | — | — | L | G | L | L | — | L | — | Legacy manual vitals; no dedicated OCR label |
| Hemoglobin | I | I | L | I | L | L | I | I | — | OCR aliases, educational topic and account gate at g/dL. Current RPC verified in PGlite. |
| RBC | V | V | L | I | L | L | — | L | — | Synthetic parser fixtures verify supported CBC labels and count-unit patterns. Explanations are bounded. |
| WBC | V | V | L | I | L | L | — | L | — | Synthetic parser fixtures verify supported CBC labels and count-unit patterns. Explanations are bounded. |
| Platelets | V | V | L | I | L | L | — | L | — | Synthetic parser fixtures verify supported CBC labels and count-unit patterns. Explanations are bounded. |
| Hematocrit | V | V | L | I | L | L | — | L | — | Synthetic parser fixtures verify supported CBC labels and count-unit patterns. Explanations are bounded. |
| MCV | V | V | L | I | L | L | — | L | — | Synthetic parser fixtures verify supported CBC labels and count-unit patterns. Explanations are bounded. |
| Fasting blood glucose | P | P | L | G | L | L | — | L | — | Glucose aliases; classification context remains limited |
| Random blood glucose | P | P | L | G | L | L | — | L | — | Glucose aliases; classification context remains limited |
| Post-meal blood glucose | P | P | M | G | M | M | — | M | — | Generic glucose token can match; meal context not a typed OCR guarantee |
| OGTT | — | — | L | G | L | L | — | L | — | Legacy manual/schema support; blood group and Rh share a code |
| Urine protein | — | — | L | G | L | L | — | L | — | Legacy manual/schema support; blood group and Rh share a code |
| Urine glucose | — | — | L | G | L | L | — | L | — | Legacy manual/schema support; blood group and Rh share a code |
| Blood group | — | — | L | G | L | L | — | L | — | Legacy manual/schema support; blood group and Rh share a code |
| Rh factor | — | — | L | G | L | L | — | L | — | Legacy manual/schema support; blood group and Rh share a code |
| MCH | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| MCHC | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| Ferritin | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| HbA1c | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| Urine ketones | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| TSH | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| FT4 | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| Creatinine | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| ALT | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| AST | — | — | M | G | M | M | — | M | — | No dedicated OCR/clinical contract; generic legacy entry only where representable |
| Number of fetuses | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Gestational age | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Examination date | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Estimated delivery date | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Fetal cardiac activity | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Fetal movements | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Placental location | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Placental grading | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Amniotic fluid | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Presentation | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Umbilical cord observations | P | P | L | G | L | L | — | L | — | Ultrasound labelled findings; structured subtype/context is limited |
| Fetal heart rate | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| CRL | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| BPD | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| HC | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| AC | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| FL | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| Estimated fetal weight | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| AFI | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| Deepest vertical pocket | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| Cervical length | P | P | L | G | L | L | — | L | — | Ultrasound numeric patterns, original label/unit retained where available |
| Documented fetal anatomy | P | P | L | G | L | L | — | L | — | Bounded narrative/heading rules; no comprehensive anomaly model |
| Anomaly scan findings | P | P | L | G | L | L | — | L | — | Bounded narrative/heading rules; no comprehensive anomaly model |
| Clinical impression | P | P | L | G | L | L | — | L | — | Bounded narrative/heading rules; no comprehensive anomaly model |
| Examination limitations | P | P | L | G | L | L | — | L | — | Bounded narrative/heading rules; no comprehensive anomaly model |
| Umbilical artery | P | P | L | G | L | L | — | L | — | Vessel text from matching Doppler table rows, no canonical laterality mapping |
| Right uterine artery | P | P | L | G | L | L | — | L | — | Vessel text from matching Doppler table rows, no canonical laterality mapping |
| Left uterine artery | P | P | L | G | L | L | — | L | — | Vessel text from matching Doppler table rows, no canonical laterality mapping |
| Middle cerebral artery | P | P | L | G | L | L | — | L | — | Vessel text from matching Doppler table rows, no canonical laterality mapping |
| PSV | P | P | L | G | L | L | — | L | — | Header-matched Doppler value, optional documented unit and row vessel |
| S/D ratio | P | P | L | G | L | L | — | L | — | Header-matched Doppler value, optional documented unit and row vessel |
| RI | P | P | L | G | L | L | — | L | — | Header-matched Doppler value, optional documented unit and row vessel |
| PI | P | P | L | G | L | L | — | L | — | Header-matched Doppler value, optional documented unit and row vessel |

Evidence by area: `ocr-parser.ts` for lab and BP pattern coverage, `ultrasound.ts` for scan groups and Doppler columns, `report-schema.ts`, `AncReportEntry.tsx` and `ManualMedicalEntry.tsx` for legacy entry, `report-understanding.ts` for bounded explanations, `ReportReview.tsx` and `demo-health.ts` for local write and `AccountReportReview.tsx` plus the review-gate migration for account scope. In Jibonrekha, hemoglobin account integration is implemented in source and requires an authenticated runtime check. Unsupported recognition does not rule out OCR producing text. Format eligibility does not establish extraction accuracy.

| Feature | Scope | Evidence or gap |
| --- | --- | --- |
| JPEG, PNG, WebP | I; synthetic PNG browser check in baseline where available | Single image, 10 MiB limit, signature, extension and MIME checks. |
| HEIC; generic PDF | — | Image gate rejects. Fixed synthetic PDF demonstration is D and does not extract arbitrary PDFs. |
| Multiple pages, multiple image bundling | — | Several separate legacy drafts are possible. No page reconstruction or consolidated document review. |
| Camera and gallery | I / ? | File input with device capture hint, separate gallery. Physical-device camera testing pending. Kit image capture is unsupported. |
| Rotation, perspective, crop | — | No dedicated user tools or dependable correction pipeline observed. |
| Low quality | P | OCR confidence, invalid/unreadable treatment and manual path. No calibrated image-quality gate. |
| Bangla numerals and English abbreviations | P | Tesseract eng/ben and limited normalization/aliases. Selected Bangla lab labels and numerals are verified in parser fixtures. Date and label coverage is bounded. |
| Decimal and units | P | Narrow regex and validation, compound BP and scan formats. Keep ambiguous separators and mismatched units for manual review. |
| Source coordinates/confidence | P | OCR line and box metadata in local preview and token-level checks when layout lines are available. Account stores raw tokens and digest, not a retrievable image or bounding boxes. |
| Tables | P | Small Doppler header/row parser and lab line matching. No generalized table reconstruction. |
| Duplicates, partial and conflicting evidence | P | Local warnings and per-field validation, account idempotency on the reviewed field. No full-document duplicate or conflict-resolution service. |
| Printed ranges | P | Reviewed same-unit interval comparison in local explanations where explicitly available. No pregnancy-stage reference engine. |
| Source terminology/read-aloud | P | Source-linked static explanations, glossary and selected speech synthesis. No generalized medical narrative generator or clinical sign-off implied. |
| Manual and voice/transcript | L / ? | Editable local drafts, manual account hemoglobin option. Voice depends on browser speech and permission, with editable transcript alternative. |
| Kit results and retest | I | Questionnaire and retest date calculator where shown. Optional demo-only local self-reported note. Account write, photo recognition and scheduled reminders unsupported. |
| Historical trends, clinician approval and report sharing | — | Jibonrekha observation/history display and Bondhon platform exist. No reviewed report-level comparison or consent-controlled transfer from Bujhi. |
