// Offline development scorer. The browser receives fixture bytes and application code only.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import ts from "typescript";

const pack = "tests/fixtures/bujhi/acceptance";
const source = "src/features/bujhi";
const origin = process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3000";
const destination = process.argv[2];
if (!destination) throw new Error("Supply a local output JSON path");
const modules = Object.fromEntries(fs.readdirSync(source).filter(name => name.endsWith(".ts")).map(name => [name.slice(0, -3), ts.transpileModule(fs.readFileSync(path.join(source, name), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText]));
const browser = await chromium.launch();
const context = await browser.newContext();
await context.route(`${origin}/__corpus/*`, async route => {
  const name = new URL(route.request().url()).pathname.split("/").at(-1);
  if (name === "index.html") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Local fixture reader</title>" });
  const local = { "pdf.mjs": "node_modules/pdfjs-dist/build/pdf.mjs", "tesseract.js": "node_modules/tesseract.js/dist/tesseract.min.js" }[name];
  return local ? route.fulfill({ path: local, contentType: "text/javascript" }) : route.abort();
});
await context.route(url => url.origin !== origin && /^https?:$/.test(url.protocol), route => route.abort());
const partition=process.env.ACCEPTANCE_PARTITION??(process.env.ACCEPTANCE_HOLDOUT?"holdout":"reports");const files=fs.readdirSync(`${pack}/${partition}`).filter(file=>/\.(pdf|png)$/.test(file)).sort();
const predictions = [];
try {
  const page = await context.newPage();
  await page.goto(`${origin}/__corpus/index.html`);
  await page.addScriptTag({ url: `${origin}/__corpus/tesseract.js` });
  await page.evaluate(async modules => {
    const pdf = await import("/__corpus/pdf.mjs");
    const loaded = new Map();
    function load(key) {
      if (key === "pdfjs-dist") return pdf;
      if (key === "tesseract.js") return window.Tesseract;
      key = key.replace(/^\.\//, "");
      if (!loaded.has(key)) {
        const exports = {};
        loaded.set(key, exports);
        new Function("exports", "require", modules[key])(exports, load);
      }
      return loaded.get(key);
    }
    const { importDocument, readDocumentPage } = load("document-pages");
    window.readSyntheticDocument = async (encoded, type) => {
      const file = new File([Uint8Array.from(atob(encoded), char => char.charCodeAt(0))], "synthetic", { type });
      const signal = AbortSignal.timeout(90_000);
      const pages = await importDocument([file], signal);
      const results = [];
      for (const item of pages) {
        const page = await readDocumentPage(item, signal);
        results.push({ page: page.originalPage, id: page.id, method: page.method, fields: modules["report-contract"] ? load("report-contract").reportObservations(page.report) : page.report.fields, document:page.report.document,rawText:page.report.rawText,confidence:page.report.ocrConfidence });
      }
      return results;
    };
  }, modules);
  for (const file of files) {
    try {
      const type = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" }[file.split(".").at(-1)];
      const pages = await page.evaluate(({ bytes, type }) => window.readSyntheticDocument(bytes, type), { bytes: fs.readFileSync(`${pack}/${partition}/${file}`).toString("base64"), type });
      predictions.push({ file, pages });
    } catch (error) { predictions.push({ file, error: String(error).split("\n")[0] }); }
  }
} finally { await browser.close(); }


fs.writeFileSync(destination,JSON.stringify({partition,predictions},null,2));console.log("Processed",predictions.length,"files");
