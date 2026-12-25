import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:3105";
const route = origin + "/business-scenario";
const dir = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (dir) await mkdir(dir, { recursive: true });
const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const browser = await chromium.launch();
async function open(language, width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "prohor-language", value: language, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript(language => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language })), language);
  await page.goto(route, { waitUntil: "domcontentloaded", timeout: 180000 });
  return { context, page };
}
async function snap(locator, name) {
  if (!dir) return;
  await locator.page().evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]));
  await locator.screenshot({ path: path.join(dir, `${name}.png`), caret: "initial",
    style: ".auth-header, nextjs-portal, .prohor-voice-fab, .prohor-voice-skip {opacity:0!important}" });
}
async function visible(locator) { await locator.waitFor({ state: "visible" }); }

try {
  const { context, page } = await open("en");
  const forbidden = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.origin === origin && (/^\/api\/(membership|poth|doctor-|care-|consents|reports|jibonrekha|payment)/.test(url.pathname) ||
      (!["GET","HEAD"].includes(request.method()) && !url.pathname.startsWith("/__nextjs")))) forbidden.push(url.pathname);
  });
  const form = page.getByRole("region", { name: "Scenario assumptions" });
  const annual = page.getByRole("table", { name: "Annual summary (BDT)" });
  const projection = page.getByRole("region", { name: "Three-year projection" });
  const preset = page.getByRole("combobox", { name: "Scenario preset" });
  await visible(page.getByRole("heading", { name: "Business scenario simulator" }));
  await snap(page.locator("main > div > header"), "simulator-default");
  for (const [scenario, earned, output] of [
    ["base", "BDT 964,166.32", "Not achieved in 36 months"],
    ["conservative", "BDT 119,302.1", "Not achieved in 36 months"],
    ["optimistic", "BDT 4,211,503", "Month 9"],
  ]) {
    await preset.selectOption(scenario);
    await visible(annual.getByText(earned, { exact: true }));
    await visible(projection.getByText(output, { exact: true }).first());
    await snap(projection, scenario);
  }
  await snap(projection.locator("dl"), "break-even-achieved");
  await preset.selectOption("base");
  await snap(projection.locator("dl"), "break-even-not-achieved");
  await page.getByText("All 36 months", { exact: true }).click();
  const months = page.getByRole("table", { name: "Monthly projection (BDT)" });
  assert.equal(await months.getByRole("row").count(), 37);
  await page.getByText("All 36 months", { exact: true }).click();
  await form.getByText("Edit financial assumptions", { exact: true }).press("Enter");
  const utilization = form.getByRole("textbox", { name: "Care Benefits participation (%)" });
  await visible(utilization);
  await snap(form.locator("details"), "assumptions-and-gift-inputs");
  await utilization.fill("101");
  await form.getByText("Edit financial assumptions", { exact: true }).click();
  const apply = form.getByRole("button", { name: "Apply assumptions" });
  await apply.click();
  await visible(form.getByText(/Check the highlighted assumptions/));
  assert.equal(await utilization.getAttribute("aria-invalid"), "true");
  await page.waitForFunction(() => document.activeElement?.id === "business-subsidyUse");
  await utilization.fill("100");
  await apply.press("Enter");
  await visible(form.getByText("Projection updated."));
  const sensitivity = page.getByRole("table", { name: "Comparison with preset" });
  const subsidy = sensitivity.getByRole("row").filter({ hasText: "Care Benefits expense" });
  await visible(subsidy.getByText("BDT 10,467.69", { exact: true }));
  await snap(sensitivity, "care-benefits-sensitivity");
  await snap(page.getByRole("table", { name: "Revenue and costs" }), "revenue-and-costs");
  await snap(page.getByRole("table", { name: "Unit economics" }), "unit-economics");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download projection CSV" }).click()]);
  const exportText = await readFile(await file.path(), "utf8");
  assert.equal(file.suggestedFilename(), "prohor-base-projection.csv");
  const [header, first, ...rest] = exportText.trimEnd().split("\r\n").map(line => line.split(","));
  assert.equal(rest.length, 35);
  assert.equal(first[header.indexOf("subsidyUse")], "100");
  assert.equal(first[2], "hypothetical");
  assert.ok(Math.abs(Number(rest[34][header.indexOf("subsidy")]) - 10467.688437) < 0.000001);
  if (dir) await writeFile(path.join(dir, file.suggestedFilename()), exportText);
  await snap(form.getByRole("status"), "export-feedback");
  await page.getByRole("button", { name: "Reset to preset" }).click();
  assert.equal(await utilization.inputValue(), "25");
  assert.deepEqual(forbidden, []);
  await context.close();

  const bn = await open("bn", 390);
  await visible(bn.page.getByRole("heading", { name: "ব্যবসায়িক দৃশ্যপটের হিসাব" }));
  for (const width of [320,375,390,768,1024,1280,1440]) {
    await bn.page.setViewportSize({ width, height: 1000 });
    assert.ok(await bn.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `overflow at ${width}px`);
  }
  await bn.page.setViewportSize({ width: 390, height: 1000 });
  await snap(bn.page.getByRole("region", { name: "দৃশ্যপটের অনুমান" }), "bangla-mobile");
  await bn.page.addScriptTag({ path: axePath });
  for (const theme of ["quiet-garden","original-rose","morning-mist"]) {
    for (const contrast of ["standard","more"]) {
      const violations = await bn.page.evaluate(async ([theme, contrast]) => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.contrast = contrast;
        return (await window.axe.run("main", { runOnly: ["wcag2a","wcag2aa","wcag21aa","wcag22aa"] })).violations.map(rule => ({
          id: rule.id, nodes: rule.nodes.map(node => node.target),
        }));
      }, [theme, contrast]);
      assert.deepEqual(violations, [], `${theme}/${contrast}`);
    }
  }
  await snap(bn.page.getByRole("region", { name: "দৃশ্যপটের অনুমান" }), "morning-mist-high-contrast");
  await bn.context.close();

  const extension = await mkdtemp(path.join(tmpdir(), "prohor-business-zoom-"));
  try {
    await writeFile(path.join(extension, "manifest.json"), JSON.stringify({ manifest_version: 3, name: "Simulator zoom check",
      version: "1.0", permissions: ["tabs"], background: { service_worker: "background.js" } }));
    await writeFile(path.join(extension, "background.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const zoomed = await chromium.launchPersistentContext("", {
      channel: "chromium", viewport: null, args: ["--window-size=1280,900", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = zoomed.serviceWorkers()[0] ?? await zoomed.waitForEvent("serviceworker");
      const tab = zoomed.pages()[0];
      await tab.goto(route, { waitUntil: "domcontentloaded" });
      const scale = await tab.evaluate(() => devicePixelRatio);
      const zoom = await worker.evaluate(async url => {
        const [entry] = await chrome.tabs.query({ url });
        await chrome.tabs.setZoom(entry.id, 2);
        return chrome.tabs.getZoom(entry.id);
      }, route);
      assert.equal(zoom, 2);
      await tab.waitForFunction(scale => devicePixelRatio >= scale * 1.9, scale);
      assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    } finally { await zoomed.close(); }
  } finally { await rm(extension, { recursive: true, force: true }); }
  console.log("PASS financial simulator, presets, invalid inputs, sensitivity, CSV, isolation, seven widths, six theme/contrast axe checks and actual 200% zoom");
} finally { await browser.close(); }
