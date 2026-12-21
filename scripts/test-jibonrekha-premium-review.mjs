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
  await page.route(`**${historyPath}?**`, async request => {
    const url = new URL(request.request().url());
    const inRange = url.searchParams.get("from") <= day && day <= url.searchParams.get("to");
    await request.fulfill({ json: {
      days: inRange ? [
        { metric: "steps", date: day, primary: [{ date: day, metric: "steps", source: "google", value: 0, synthetic: true }], alternatives: [] },
        { metric: "blood_pressure", date: day, primary: [{ date: day, metric: "blood_pressure", source: "manual", value: 112, second: 72, synthetic: true }], alternatives: [] },
      ] : [],
      sessions: [], today: day, unavailable: [], synthetic: true,
    } });
  });
  await page.goto(new URL(route, origin).href, { waitUntil: "commit", timeout: 240000 });
  const history = page.locator("#maternal-health-history");
  await history.locator(".jr-health-detail").waitFor({ timeout: 90000 });
  await page.getByText("EN", { exact: true }).first().click();
  await page.locator("#maternal-health-history[lang=en]").waitFor();

  const highlights = history.locator(".jr-history-snapshot > .jr-history-grid > button");
  assert.equal(await highlights.count(), 2);
  assert.equal(await history.locator(".jr-history-more").evaluate(node => node.open), false);
  await highlights.filter({ hasText: "Steps" }).press("Enter");
  assert.equal(await history.locator(".jr-history-plot .jr-history-bar").count(), 1, "Zero is a recorded value");
  await highlights.filter({ hasText: "Blood pressure" }).press("Enter");
  await history.locator(".jr-history-plot .jr-history-dot-secondary").waitFor({ state: "attached" });
  assert.match(await history.locator(".jr-history-inspect output").innerText(), /112\s*\/\s*72/u);
  assert.match(await history.locator(".jr-history-inspect output").innerText(), /Manual entry/u);

  const calendar = history.locator(".jr-history-calendar");
  await calendar.locator("summary").press("Enter");
  assert.equal(await calendar.evaluate(node => node.open), true);
  await calendar.getByRole("button", { name: "Yesterday" }).press("Enter");
  assert.equal(await calendar.evaluate(node => node.open), false);
  assert.equal(await calendar.locator("summary").evaluate(node => document.activeElement === node), true);
  await history.getByText("There are no measurements for this selection.").waitFor();
  await history.locator(".jr-history-more > summary").press("Enter");
  assert.ok(await history.locator(".jr-history-more button").count() > 10);

  const daily = page.locator(".jr-health-records");
  assert.equal(await daily.locator(".jr-daystrip button").count(), 7);
  await daily.getByText("All daily readings and sources").press("Enter");
  await daily.getByRole("table").waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false);
  const scan = await new AxeBuilder({ page }).include(".jr-health-area").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  assert.deepEqual(scan.violations.map(violation => violation.id), []);
  console.log("Passed: available metrics, zero, paired reading, keyboard calendar, empty range, daily table, mobile reflow and scoped axe.");
} catch (error) {
  console.error(error instanceof Error ? error.message.split("\n")[0] : "Browser verification failed");
  process.exitCode = 1;
} finally {
  await browser.close();
}
