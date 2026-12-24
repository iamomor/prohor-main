# Synthetic Bujhi Phase 1 fixtures

All images are generated with fictional labels and values by `../generate-phase1.mjs`. They are for technical capture and OCR checks only. The set includes clean English, Bangla, mixed language, decimal values and units, rotation, low resolution, blur, darkness, overexposure, low contrast and a partly cut-off page. `corrupted.png` and `unsupported.txt` exercise failure paths.

The oversized-input case is generated in memory by tests to avoid storing a 10 MiB file. EXIF orientation metadata is not included because this generator produces PNGs; physical JPEG orientation remains a device-validation item.
