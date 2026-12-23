import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

// The preview uses synthetic records. The browser runs real OCR. API responses are
// intercepted to exercise retries without creating records in a hosted account.
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ version: 2, language: "en" })));
  const base = process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3000";
  await page.goto(base + "/demo/bujhi/qa-preview");
  await page.locator("a.b-hero").focus();
  await page.keyboard.press("Enter");
  const image = page.getByTestId("bujhi-image-entry");
  await expect(image).toBeVisible();
  await image.locator('input[type="file"]').last().setInputFiles("public/bujhi/synthetic-supported.png");
  await image.getByRole("checkbox").check();
  await image.getByRole("button", { name: "Read my report" }).click();
  const value = page.getByLabel("Hemoglobin value from report", { exact: true });
  await expect(value).toBeVisible({ timeout: 180000 });
  await page.getByRole("button", { name: "Bigger", exact: true }).click();
  await expect(page.getByText("150%", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Smaller", exact: true }).click();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await value.fill("10.8");
  await page.getByLabel("Observation date", { exact: true }).fill("2026-11-16");
  await page.getByRole("button", { name: "Continue to save", exact: true }).click();
  await page.getByLabel(/I checked the value, unit and date/).check();
  const reviews = [], commits = [];
  const reviewId = "a4000000-0000-4000-8000-000000000020";
  await page.route("**/api/reports/reviews", async route => {
    reviews.push(route.request().postDataJSON());
    await route.fulfill({ json: { reviewId } });
  });
  await page.route("**/api/reports/commit", async route => {
    commits.push(route.request().postDataJSON());
    await route.fulfill({ json: commits.length === 1 ? { saved: false } : { saved: true, observationId: "synthetic-observation" } });
  });
  await page.getByRole("button", { name: "Save reviewed hemoglobin" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /save could not be confirmed/i })).toBeVisible();
  await expect(page.getByRole("link", { name: "See it in Jibonrekha" })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry account save" }).click();
  await expect(page.getByRole("link", { name: "See it in Jibonrekha" })).toHaveAttribute("href", "/app/jibonrekha");
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].reviewedValue, "10.8");
  assert.deepEqual(commits, Array(2).fill({ reviewId, fieldId: reviews[0].fieldId, confirmSave: true }));
  assert.equal(Object.hasOwn(reviews[0], "rawText"), false);
  assert.equal(Object.hasOwn(reviews[0], "image"), false);
  const axe = await new AxeBuilder({ page }).include(".bujhi-ui").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  assert.deepEqual(axe.violations.map(issue => issue.id), []);
  console.log("PASS actual OCR, source zoom, manual correction, review/commit payload, failed receipt, identical retry, Jibonrekha link and axe.");
} finally {
  await browser.close();
}
