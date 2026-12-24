# Pregnancy-kit recognition readiness for December 26

Assessment only. The report explainer retains implementation priority. The current Bujhi UI and manual kit experience remain the source of truth. No pregnancy-kit application code changed.

## Evidence reviewed

The supplied package is `docs/bujhi/research/PROHOR_Bujhi_Kit_Research/PROHOR_Bujhi_Kit_Research/`, dated December 23, 2026. All ten files were inspected, including the HTML index, eight disabled models, 89 unique planned scenarios, 24 source entries, four public photo references and four empty intake/review tables. There are zero local result photographs, pack intake records, photographic intake records, blinded reader votes or adjudications. The public photo index provides descriptive links with unresolved device identity and timing. It supplies no measured outcomes.

This assessment reuses the BD Codex written kit observations BD40–45, its empty manufacturer registry, earlier research records 08–22 and existing `kit-result.ts`, `kit-copy.ts`, `KitExperience.tsx`, `kit-result.test.mjs` and `kit-experience.browser.test.mjs`. The generic manual logic has no model, market, REF, lot, IFU revision or elapsed-second parameter. It accepts the user's mark selection, cycle timing, read-window answer and urgent-symptom answer. It provides a general 48–72-hour retest interval for applicable manual outcomes. Manufacturer wording with different timing needs qualified reconciliation before any model-specific presentation. The current behavior was preserved.

The existing pure kit test was executed and passed as one test file, including its internal pick/timing/window and urgent-priority assertions. Existing browser tests were inspected for faint-mark handling, urgent help, invalid/late outcomes, guide, digital selection, back navigation, offline notice and failed local save. Those browser tests were not rerun for this document-only assessment. None validates image interpretation.

## Eight device profiles

| Profile | Verified primary-source information | Remaining evidence |
| --- | --- | --- |
| PN, Prega News card | Manufacturer-hosted multilingual insert is reachable. Its raster instructions could not be independently read through text extraction in this assessment. | Package summaries of drops, C/T markings and timing remain pending direct insert verification. Match legal manufacturer, Bangladesh box/foil, REF, lot and revision. Retail listing supports a procurement lead only. |
| QT, SMC Quick Test | Official SMC product page establishes the brand/product lead. | Exact maker, insert, timing, markings, REF and local regulatory/self-test documentation. |
| GS, Get Sure | Supplied retailer listings identify a product lead. | Manufacturer verification, strip versus midstream identity, actual pack, instructions and registration. |
| AC, ACON cassette | The JMI catalogue page confirms a catalogue listing. | Exact manufacturer/catalogue code, self-test status, insert, timing and geometry. |
| RD, Clearblue US Rapid Detection | Manufacturer leaflet `506010-11`, October 2019, confirms separate control/result windows, plus/minus format and conditional read timing. | Exact imported pack/revision match and Bangladesh-use review. Earlier BD Codex references `506011-10` PLUS packaging, which must remain a separate revision. |
| EH, Easy@Home strip | Official-hosted strip leaflet is reachable. Its text and screenshot content could not be read by the browsing tool here. | Direct verification of the supplied five-minute and marking summaries, factory/pouch code, exact revision and local pack applicability. |
| WI, Clearblue UK Weeks Indicator | Manufacturer `2300436_02` DIGITAL side confirms complete-text result categories, flashing wait state and approximately three-minute completion. | Exact pack match and independent display/negation validation. Display persistence cannot prove elapsed test time. |
| PR, PRIMA Early Detection | Manufacturer page confirms product reference `HGEH88000KIT02E5` and a manual urine self-test description. | Complete IFU, upper reading limit, invalid-state examples and actual market/pack match. |

For all eight profiles, photographic classification and faint-result accuracy are unvalidated, no independently reviewed local evidence exists, and the enabled state remains false. The [device and scenario matrix](22-kit-device-evidence-matrix.tsv) records manufacturer verification, unknowns, hypothetical expectations, photographic evidence, independent review, tests and blockers separately for every profile and scenario.

Primary sources checked were existing indexed links. The Clearblue US leaflet requires waiting three minutes before a negative or early-testing read and reading within ten minutes. The UK leaflet contains two different product instructions, so use of the DIGITAL side must be explicit. Those manufacturer instructions do not establish Bujhi recognition accuracy. [US Rapid Detection leaflet](https://www.clearblue.com/sites/default/files/wysiwyg/products/leaflets/506010_11%20CB11%20English.pdf) · [UK DIGITAL leaflet](https://uk.clearblue.com/sites/default/files/wysiwyg/products/leaflets/2300436_02%20CB9%20English.pdf)

Brand and catalogue verification is limited to the source's own role. Imported retail availability does not establish the exact IFU. [SMC product page](https://www.smc-bd.org/quick-test) · [JMI catalogue](https://jhrml-bd.com/product/acon-hcg-pregnancy-rapid-test-cassette) · [PRIMA product reference](https://primalabsa.ch/en/home/fertility/early-detection-pregnancy-test/) · [Prega News insert](https://preganews.com/wp-content/uploads/2023/04/PregaNews-Insider-page_Final_All-Language-1.pdf) · [Easy@Home insert](https://premom.com/wp-content/uploads/2024/07/Easy%40Home-Pregnancy-Test-Strips-Instructions.pdf)

## Scenario coverage

All **S001–S089** are mapped to unique proposed test IDs in the TSV. It contains eight device rows and 89 scenario rows. Every supplied scenario remains planned, with original expected handling preserved as a hypothetical target.

| Scenarios | Deterministic test using explicit inputs | Actual photographic gate |
| --- | --- | --- |
| S001–S014 | Existing manual two/one/none/faint/unsure picks provide partial analogues. Proposed model/control gates must preserve unknown states. | C/T identification, faint or colourless marks, background dye and control visibility need model-matched photos. |
| S015–S020 | Explicit control/plus/minus states and a known elapsed-time input can test conditional waiting and abstention. | Missing control, partial cross and visible minus recognition require actual photos. A plus-shaped mark must retain its geometry. |
| S021–S028 | Complete literal display strings, error, blank-after-known-deadline and flashing inputs can test state handling and negation preservation. | Whole-display OCR, cropped negation, display glare and blank/error recognition require matched photographs. |
| S029–S076 | Injected quality/identity/timing/expiry flags can test abstention and fallback. | Detecting glare, blur, crop, orientation, wrong foil, multiple devices or a different test requires images. Universal detection of edits or replay cannot be guaranteed. Unknown time stays unknown even for a clear image. |
| S077–S080 | Known QT/GS/AC/PR IDs can deterministically remain unsupported. Manual fallback must stay reachable. | Recognizing those profiles from pixels requires separate evidence and cannot activate them. |
| S081–S089 | Explicit elapsed seconds and an exact IFU timer-start event can test the proposed outside-window boundaries. Test just before, exactly at and just after each independently verified boundary. | Capture timestamps cannot establish test start. Validate time evidence separately from the photographed result. |

The matrix's deterministic entries describe policy tests with supplied observations. They do not validate the ability to derive those observations from images. The current `explainKit` API cannot implement model-specific timing or full digital-state gates. Those extensions remain proposals until approved. BD40–45 add written context and safety cases but add zero kit photos.

Public sources 14 and 15 share a photographer and may overlap. Keep their derivatives together. Source 16 lacks timing/lot evidence. Source 17 has conflicting filename/description and requires quarantine rather than a negative label. Source licensing is reported as CC BY-SA 4.0 for 14/15, CC BY 2.0 for 16 and a CC BY-SA option for 17 in the supplied index. Exact file terms and attribution require verification before reuse. None is currently matched to an enabled profile. Human interpretation studies and exploratory self-labelled datasets remain separate from independent camera validation.

## Delivery priorities

**P0, December 26.** Preserve and regression-test the existing manual questionnaire, urgent help, back path, retest flow, uncertainty and accessible fallback. Manufacturer-specific educational material can be prepared only for the exact verified model/revision, with bilingual review and clearly stated market. No numeric reading window should be copied between products. Document unknown/unsupported devices and retain manual access. This is the feasible kit readiness scope while the report explainer remains primary.

**P1, evidence-dependent.** After approval, reuse report camera/gallery and quality utilities through localized integration into `KitExperience.tsx`. Evaluate `ReportUpload.tsx` and `image-preprocess.ts` for capture mechanics only. Match packaging and the full device, ask for independent timing evidence and confirm identity with the user. Quality advice and identification assistance require their own labelled examples and abstention tests. Capture functionality alone does not authorize a result classifier.

**P2, independently validated.** Automated result classification, faint recognition and per-device accuracy claims require model-specific timed originals, permissions, qualified independent readers, adjudication, fixed acceptance criteria and a locked evaluation. All eight profiles remain blocked for this scope.

The specific next missing items are a matched PN Bangladesh pack and directly checked insert, a QT manufacturer-approved insert, and actual full/detail photographs with rights and independent labels for any proposed pilot. The remaining profiles need the blockers listed in the matrix. Supplier outreach and new collection were not performed. Application modifications await user approval of this assessment.
