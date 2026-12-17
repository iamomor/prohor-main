import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 850 } });
  const page = await context.newPage();
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
  const entries = [];
  let failed = true;
  await page.route("**/api/jibonrekha", route => route.fulfill({ json: {
    pregnancies: [{ id: "p", label: "Synthetic pregnancy", estimated_due_date: new Date(Date.now() + 97 * 86400000).toISOString().slice(0, 10), last_menstrual_period_date: null }],
    babies: [], observations: [], conditions: [], symptomNotes: [], corrections: [], visits: [],
  } }));
  await page.route("**/api/jibonrekha/daily?*", route => route.fulfill({ json: { entries } }));
  await page.route("**/api/jibonrekha/daily", route => {
    const value = route.request().postDataJSON();
    assert.equal(value.metric, "pulse_bpm");
    assert.equal(value.value, 76);
    if (failed) return route.fulfill({ status: 503, json: { error: "Synthetic failed save" } });
    const entry = { local_date: value.date, metric: value.metric, value: value.value, revision: 1, updated_at: new Date().toISOString() };
    entries.splice(0, entries.length, entry);
    return route.fulfill({ json: { entry } });
  });
  await page.route("**/api/google-health/connection", route => route.fulfill({ json: { connection: {
    granted_scopes: ["test.sleep.readonly", "test.activity_and_fitness.readonly", "test.health_metrics_and_measurements.readonly"], last_sync_at: new Date().toISOString(),
  } } }));
  await page.route("**/api/google-health/wellbeing?*", route => route.fulfill({ json: {
    days: [], steps: [{ date, steps: 1234 }], heart: [{ date, average: 90 }], resting: [{ date, bpm: 65 }], weight: [],
  } }));
  await page.goto(`${process.env.PROHOR_TEST_URL ?? "http://localhost:3000"}/qa-jibonrekha-local?mode=connected&area=wellbeing`, { waitUntil: "domcontentloaded", timeout: 180000 });
  const tracker = page.locator("#jr-daily-tracker");
  await expect(page.locator("#google-health + .jr-health-manual").locator("#jr-daily-tracker")).toBeVisible();
  await expect(page.getByRole("region", { name: /ঘুম \(ঘণ্টা\).*শেষ ৭ দিন/ })).toBeVisible();
  const tiles = tracker.locator(".jr-track-grid");
  await expect(tiles.getByRole("button")).toHaveCount(5);
  await expect(tiles.getByRole("button", { name: /^হাঁটা/ })).toContainText("১,২৩৪");
  await page.locator("#google-health").getByText("ডিভাইসের আরও মাপ", { exact: true }).click();
  await expect(page.locator("#google-health").getByText("৯০ BPM", { exact: true })).toBeVisible();
  const pulse = tiles.getByRole("button", { name: /^নাড়ি/ });
  await expect(pulse).not.toContainText("৯০");
  await pulse.focus();
  await page.keyboard.press("Enter");
  const editor = tracker.getByRole("group", { name: "নাড়ি লিখুন", exact: true });
  const input = editor.getByRole("textbox");
  await expect(input).toBeFocused();
  await input.fill("76");
  await editor.getByRole("button", { name: "রাখুন", exact: true }).click();
  await expect(editor.getByRole("status")).toContainText("সংরক্ষণ হয়নি");
  await expect(input).toHaveValue("76");
  await editor.getByRole("button", { name: "বন্ধ করুন", exact: true }).click();
  await expect(pulse).toBeFocused();
  await expect(pulse).toContainText("সংরক্ষণ হয়নি");
  await pulse.click();
  await expect(input).toHaveValue("76");
  failed = false;
  await editor.getByRole("button", { name: "আবার চেষ্টা করুন", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("সংরক্ষিত");
  await expect(pulse).toContainText("৭৬");
  assert((await editor.boundingBox()).y >= (await tiles.boundingBox()).y + (await tiles.boundingBox()).height);
  const result = await new AxeBuilder({ page }).include("#jr-daily-tracker").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  assert.deepEqual(result.violations, []);
  await page.route("**/api/google-health/connection", route => route.fulfill({ json: { connection: null } }));
  await page.goto(`${process.env.PROHOR_TEST_URL ?? "http://localhost:3000"}/qa-jibonrekha-local?mode=connected&area=today`, { waitUntil: "domcontentloaded", timeout: 180000 });
  const compact = page.locator('.jr-tracker-compact');
  await expect(compact.locator('.jr-connect-callout')).toBeVisible({ timeout: 30000 });
  assert.equal(await compact.evaluate(node => Boolean(node.querySelector('.jr-connect-callout').compareDocumentPosition(node.querySelector('header')) & Node.DOCUMENT_POSITION_FOLLOWING)), true, 'Google connection precedes manual tracking in DOM and visual order');
  await compact.getByRole('button', { name: 'Google Health যুক্ত করুন', exact: true }).press('Enter');
  await expect(page.getByText('প্রহর কোন তথ্য পড়বে?', { exact: true })).toBeVisible();
  console.log("Five prototype tiles, separate manual pulse, keyboard entry, retained failure/retry, editor order, Google-first compact order and axe passed.");
} finally {
  await browser.close();
}
