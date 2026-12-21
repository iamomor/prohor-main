import assert from "node:assert/strict";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:3186");
assert.equal(origin.hostname, "127.0.0.1", "Use a local synthetic review");
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dhaka" }).format(new Date());
const route = "/app/jibonrekha?area=wellbeing";
const historyPath = "/api/jibonrekha/health-history";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "Asia/Dhaka" });
  assert.equal((await context.request.get(new URL("/review-sign-in", origin).href, { maxRedirects: 0 })).status(), 303);
  const result = await context.request.get(new URL(`${historyPath}?from=${day}&to=${day}`, origin).href, { timeout: 120000 });
  assert.equal((await result.json()).synthetic, true, "The authenticated account must be synthetic");

  const page = await context.newPage();
  let phoneState = { state: "linked", lastSavedAt: null };
  await page.route("**/api/jibonrekha/phone-sync", request =>
    request.fulfill({ json: { configured: true, connection: phoneState } }));
  const yesterday = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
  let historyFailure = false;
  let sourceUnavailable = false;
  await page.route(`**${historyPath}?**`, async request => {
    const url = new URL(request.request().url());
    const includes = date => url.searchParams.get("from") <= date && date <= url.searchParams.get("to");
    if (historyFailure) return request.fulfill({ status: 503, json: { code: "unavailable" } });
    await request.fulfill({ json: {
      days: includes(day) ? [
        { metric: "steps", date: day, primary: [{ date: day, metric: "steps", source: "google", value: 0, synthetic: true }], alternatives: [] },
        { metric: "blood_pressure", date: day, primary: [{ date: day, metric: "blood_pressure", source: "manual", value: 112, second: 72, synthetic: true }], alternatives: [] },
        ...(includes(yesterday) ? [{ metric: "steps", date: yesterday,
          primary: [{ date: yesterday, metric: "steps", source: "phone", value: 125, synthetic: true }], alternatives: [] }] : []),
      ] : [],
      sessions: [], today: day, unavailable: sourceUnavailable ? ["google"] : [], synthetic: true,
    } });
  });
  await page.goto(new URL(route, origin).href, { waitUntil: "commit", timeout: 240000 });
  const history = page.locator("#maternal-health-history");
  await history.locator(".jr-health-detail").waitFor({ timeout: 90000 });
  await page.getByText("EN", { exact: true }).first().click();
  await page.locator("#maternal-health-history[lang=en]").waitFor();

  const chart = history.locator(".jr-health-detail");
  await chart.getByRole("heading", { name: "Steps", exact: true }).waitFor();
  await history.getByText("Awaiting first sync").waitFor();
  const period = history.locator(".jr-period-picker select");
  await period.selectOption("today");
  await history.locator(".jr-history-plot .jr-history-bar").waitFor();
  assert.equal(await history.locator(".jr-history-plot .jr-history-bar").count(), 1, "Zero is a recorded value");
  await period.selectOption("7");
  await history.locator(".jr-history-plot .jr-history-bar").nth(1).waitFor();
  assert.equal(await history.locator(".jr-history-plot .jr-history-bar").count(), 2, "Only two recorded days are plotted");
  await history.getByRole("button", { name: /Blood pressure/ }).press("Enter");
  await history.locator(".jr-history-plot .jr-history-dot-secondary").waitFor({ state: "attached" });
  assert.match(await history.locator(".jr-history-inspect output").innerText(), /112\s*\/\s*72/u);
  assert.match(await history.locator(".jr-history-inspect output").innerText(), /Manual entry/u);
  assert.equal(await history.locator(".jr-history-days button").count(), 7);

  for (const value of ["today", "3", "7", "30", "all", "pregnancy"]) {
    await period.selectOption(value);
    await history.locator(".jr-health-detail").waitFor();
  }
  const pregnancy = history.locator("select").filter({ has: page.locator('option[value="pregnancyWeek-41"]') });
  assert.equal(await pregnancy.locator('option[value^="pregnancyWeek-"]').count(), 41);
  assert.equal(await pregnancy.locator('option[value^="pregnancyTrimester-"]').count(), 3);
  await period.selectOption("7");

  const calendar = history.locator(".jr-history-calendar");
  await calendar.locator("summary").press("Enter");
  assert.equal(await calendar.evaluate(node => node.open), true);
  await calendar.getByRole("button", { name: "Yesterday" }).press("Enter");
  assert.equal(await calendar.evaluate(node => node.open), false);
  assert.equal(await calendar.locator("summary").evaluate(node => document.activeElement === node), true);
  await history.getByText(/No saved reading for this date range/).waitFor();
  const chooser = chart.getByRole("button", { name: "All measurements" });
  await chooser.press("Enter");
  const measurements = page.getByRole("dialog", { name: "Choose a measurement" });
  await measurements.waitFor();
  const options = measurements.locator("li button");
  assert.equal(await options.count(), 22);
  assert.equal(await measurements.getByRole("button", { name: "Blood pressure" }).getAttribute("aria-pressed"), "true");
  await measurements.getByRole("navigation").getByRole("button", { name: "Body and pregnancy" }).press("Enter");
  assert.equal(await measurements.getByRole("heading", { name: "Body and pregnancy" }).evaluate(node => node === document.activeElement), true);
  const search = measurements.getByRole("searchbox");
  await search.fill("খুঁজে পাওয়া যাবে না");
  await measurements.getByRole("status").waitFor();
  await search.fill("গ্লুকোজ");
  assert.equal(await options.count(), 2);
  await measurements.getByRole("button", { name: "Glucose (mg/dL)", exact: true }).press("Enter");
  await measurements.waitFor({ state: "hidden" });
  await chart.getByRole("heading", { name: "Glucose (mg/dL)", exact: true }).waitFor();
  assert.equal(await chooser.evaluate(node => node === document.activeElement), true);
  await chooser.press("Enter");
  await measurements.waitFor();
  assert.equal(await options.count(), 22);
  await page.keyboard.press("Escape");
  await measurements.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "Add reading", exact: true }).press("Enter");
  await page.getByRole("dialog").getByRole("button", { name: /Hemoglobin/ }).press("Enter");
  await page.getByRole("dialog").locator('select').filter({ has: page.locator('option[value="hemoglobin"]') }).waitFor();
  await page.keyboard.press("Escape");
  const views = page.getByRole("navigation", { name: "Health views" });
  await views.getByRole("link", { name: "Connections" }).press("Enter");
  await page.locator("#phone-sync").waitFor();
  assert.equal(await history.count(), 0);
  phoneState = { state: "expired", lastSavedAt: null };
  await views.getByRole("link", { name: "Overview" }).press("Enter");
  await history.getByText(/Link expired/).waitFor();
  historyFailure = true;
  await history.getByRole("button", { name: "Refresh history" }).click();
  await history.getByText("History is unavailable.").waitFor();
  historyFailure = false;
  sourceUnavailable = true;
  await history.getByRole("button", { name: "Try again" }).click();
  await history.getByText(/Some sources could not be loaded/).waitFor();
  await views.getByRole("link", { name: "History" }).press("Enter");
  const daily = page.locator(".jr-health-records");
  assert.equal(await daily.locator(".jr-daystrip button").count(), 7);
  await daily.getByText("All daily readings and sources").press("Enter");
  await daily.getByRole("table").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false);
  const scan = await new AxeBuilder({ page }).include(".jr-health-area").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepEqual(scan.violations.map(violation => violation.id), []);
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 780 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await views.getByRole("link", { name: "Overview" }).press("Enter");
  await history.locator(".jr-health-detail").waitFor();
  const reflow = await page.evaluate(() => ({
    viewport: innerWidth,
    width: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll("body *")].filter(
      element => element.clientWidth > 0 && element.getBoundingClientRect().left + element.scrollWidth > innerWidth + 2 && !element.closest(".sr-only"),
    ).map(element => [element.tagName, String(element.className), element.scrollWidth, element.clientWidth, Math.round(element.getBoundingClientRect().left)]).slice(0, 25),
  }));
  assert.ok(reflow.width <= reflow.viewport + 2, `320px with enlarged text: ${JSON.stringify(reflow)}`);
  console.log("Passed: available metrics, zero, paired reading, period controls, empty range, keyboard add and navigation, daily table, mobile reflow and scoped axe.");
} catch (error) {
  console.error(error instanceof Error ? error.message.split("\n")[0] : "Browser verification failed");
  process.exitCode = 1;
} finally {
  await browser.close();
}
