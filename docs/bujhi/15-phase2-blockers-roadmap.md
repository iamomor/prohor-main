# Phase 2 blockers and completion roadmap

Phase 2C continuation: combined documents now reuse the existing correction/review component with a local-only persistence boundary, source-page navigation, PDF span geometry, uncertain row grouping and page thumbnails. See records 18 and 19 for verified results and remaining acceptance checks. Phase 3 is not started.

Phase 2B continuation: local PDF rendering/text extraction, scanned-page OCR and multiple-image management now have an initial working implementation. See `16-phase2b-document-processing.md` and `17-phase2b-validation.md` for actual checks and remaining acceptance gaps. The earlier list below remains historical context; document processing is no longer wholly unimplemented.

1. Obtain an approved, current Bangladesh DGHS/DGFP antenatal protocol and local clinical review. The supplied DGHS accreditation PDF link was inaccessible and is not a laboratory reference source.
2. Obtain method, specimen and analyzer-specific pregnancy intervals from participating laboratories, including trimester definitions and authorized use. Until then, laboratory interval comparison must abstain.
3. Select and license a fetal growth standard for the target population and measurement technique, with established dating and multiple pregnancy policy. Do not synthesize percentile curves from the four PDF tables.
4. Obtain licensed textbook copies only for educational explanations; none were supplied. Review manufacturer leaflets for each supported test-kit model.
5. Build the remaining Phase 2 document workflow: bounded local PDF text/render and OCR, multiple-image grouping/order, provenance, identity/duplicate checks, accessible page review, synthetic fixtures and visual regression. Review PDF.js license, worker security and bundle cost before product installation.
6. Complete physical Android/iOS camera, actual screen-reader and live authenticated save checks. Resolve or isolate the 13 Phase 0 baseline failures before release claims.

The next implementation milestone is completion of this authorized Phase 2 document workflow and its validation. Phase 3 structured interpretation should wait for explicit approval and clinical governance; all catalog rules remain inactive.
