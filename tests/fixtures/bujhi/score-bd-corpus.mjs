// Offline development scorer. The browser receives fixture bytes and application code only.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import ts from "typescript";

const pack = process.env.BUJHI_CORPUS_ROOT ?? "docs/bujhi/research/PROHOR_Bujhi_BD_Codex";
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
const files = fs.readdirSync(`${pack}/reports`).sort();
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
        results.push({ page: page.originalPage, id: page.id, method: page.method, fields: page.report.fields });
      }
      return results;
    };
  }, modules);
  for (const file of files) {
    try {
      const type = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" }[file.split(".").at(-1)];
      const pages = await page.evaluate(({ bytes, type }) => window.readSyntheticDocument(bytes, type), { bytes: fs.readFileSync(`${pack}/reports/${file}`).toString("base64"), type });
      predictions.push({ file, pages });
    } catch (error) { predictions.push({ file, error: String(error).split("\n")[0] }); }
  }
} finally { await browser.close(); }

const records = new Map(JSON.parse(fs.readFileSync(`${pack}/cases.json`, "utf8")).map(record => [record.id, record]));
const normalized = value => String(value ?? "").normalize("NFKC").trim().replace(/[০-৯]/gu, char => String(char.charCodeAt(0) - 0x09e6)).toLowerCase().replace(/\s+/gu, " ");
const labels = value => {
  const label = normalized(value).replace(/[\s.:]/g, "");
  const aliases = { haemoglobin: "hb", hemoglobin: "hb", hgb: "hb", "hb%": "hb", hematocrit: "pcv", haematocrit: "pcv", hct: "pcv", platelets: "plt", platelet: "plt", plateletcount: "plt", tlc: "wbc", bloodpressure: "bp" };
  return aliases[label] ?? label;
};
function score(items) {
  const totals = { fixtures: items.length, errors: 0, expected: 0, labels: 0, values: 0, units: 0, intervals: 0, decimals: 0, exactDecimals: 0, missing: 0, extra: 0, page: 0, provenance: 0, exactRows: 0 };
  for (const item of items) {
    const id = item.file.match(/^BD\d\d/)?.[0];
    const record = records.get(id);
    if (!record) continue; // Mixed-record negative challenge is reported separately.
    const fields = (item.pages ?? []).flatMap(page => page.fields.map(field => ({ ...field, actualPage: page.page, actualId: page.id })));
    const used = new Set();
    if (item.error) totals.errors++;
    for (const [i, expected] of record.fields.entries()) {
      totals.expected++;
      const decimal = /^[-+]?\d+\.\d+$/.test(normalized(expected.value));
      if (decimal) totals.decimals++;
      const index = fields.findIndex((field, j) => !used.has(j) && labels(field.label) === labels(expected.label));
      if (index < 0) { totals.missing++; continue; }
      used.add(index);
      const field = fields[index];
      totals.labels++;
      const value = normalized(field.value) === normalized(expected.value);
      const unit = normalized(field.unit) === normalized(expected.unit);
      const interval = normalized(field.referenceRange) === normalized(expected.printed_interval);
      const expectedPage = item.file === "BD17_two_pages.pdf" && i >= 3 ? 2 : 1;
      if (value) totals.values++;
      if (unit) totals.units++;
      if (interval) totals.intervals++;
      if (decimal && value) totals.exactDecimals++;
      if (field.sourceLocation?.page === expectedPage) totals.page++;
      if (field.sourceLocation?.page === field.actualPage && field.sourcePageId === field.actualId) totals.provenance++;
      if (value && unit && interval && field.sourceLocation?.page === expectedPage) totals.exactRows++;
    }
    totals.extra += fields.length - used.size;
  }
  return totals;
}
const summary = { all: score(predictions.filter(item => /^BD/.test(item.file))), base: score(predictions.filter(item => /^BD\d\d\.pdf$/.test(item.file))), byFamily: Object.fromEntries([...new Set([...records.values()].map(record => record.family))].map(family => [family, score(predictions.filter(item => records.get(item.file.match(/^BD\d\d/)?.[0])?.family === family))])), mixed: predictions.find(item => item.file === "different_records.pdf")?.pages?.length };
fs.writeFileSync(destination, JSON.stringify({ summary, predictions }, null, 2));
console.log(JSON.stringify(summary));

