// Serve Bujhi's OCR engine from our own origin so OCR does not depend on a third-party CDN.
// eng.traineddata.gz and ben.traineddata.gz (tessdata 4.0.0_best_int via @tesseract.js-data 1.0.0) are committed (public/ocr); the engine files are copied from node_modules.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const out = new URL("../public/ocr/", import.meta.url);
mkdirSync(out, { recursive: true });
const core = "../node_modules/tesseract.js-core/";
const files = [["../node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  ...["", "simd-", "relaxedsimd-"].map(v => [`${core}tesseract-core-${v}lstm.wasm.js`, `tesseract-core-${v}lstm.wasm.js`])];
for (const [from, to] of files) copyFileSync(new URL(from, import.meta.url), new URL(to, out));

const { version } = createRequire(import.meta.url)("pdfjs-dist/package.json");
copyFileSync(new URL("../node_modules/pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), new URL(`pdf.worker-${version}.mjs`, out));

const pdfOut = new URL("../public/pdf/", import.meta.url);
mkdirSync(pdfOut, { recursive: true });
copyFileSync(new URL("../node_modules/pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), new URL("pdf.worker.min.mjs", pdfOut));
