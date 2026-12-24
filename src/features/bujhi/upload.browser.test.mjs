import { test } from "node:test";
import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const evidence = join(process.cwd(), "docs", "bujhi", "qa", "phase1");
async function capture(page, name) { await mkdir(evidence, { recursive: true }); await page.screenshot({ path: join(evidence, name + ".png"), fullPage: true }); }

test("Bujhi validates image signatures and revokes local preview URLs on removal", async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" });
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 900 } });
    await context.addInitScript(() => {
      window.revokedUrls = [];
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (url) => { window.revokedUrls.push(url); revoke(url); };
    });
    const page = await context.newPage();
    await page.goto((process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3000") + "/demo/bujhi/legacy", { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.getByRole("button", { name: /Enter Information/ }).click();
    await page.getByRole("button", { name: /Scan Report/ }).click();
    await expect(page.locator("#bujhi-photo-gallery")).toBeAttached();
    await expect(page.getByRole("button", { name: /Choose from gallery|গ্যালারি বা ফাইল/ })).toBeVisible();
    await capture(page, "upload-320-bn");
    const input = page.locator("#bujhi-photo-gallery");
    const run = page.getByRole("button", { name: /Read my report|রিপোর্ট পড়ুন/ });
    await expect(run).toHaveCount(0);
    await input.setInputFiles({ name: "invalid.png", mimeType: "image/png", buffer: Buffer.from("not a PNG") });
    await expect(page.getByRole("region", { name: /Choose a photo|ছবি বাছুন/ }).getByRole("alert")).not.toBeEmpty();
    await capture(page, "unsupported-320-bn");
    await expect(run).toHaveCount(0);

    const contents = await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1]);
    await input.setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: Buffer.from(contents, "base64") });
    const preview = page.getByRole("img", { name: /Preview of the report photo|রিপোর্টের ছবির প্রিভিউ/ });
    await expect(preview).toBeVisible();
    await capture(page, "selected-320-bn");
    const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(accessibility.violations.map(issue => issue.id)).toEqual([]);
    const url = await preview.getAttribute("src");
    // Without consent, a selected photo stays local and does not start OCR.
    await expect(page.getByRole("checkbox", { name: /report reader|রিপোর্ট রিডার/ })).not.toBeChecked();
    const remove = page.getByRole("button", { name: /Remove and choose another photo|ছবিটি সরিয়ে/ });
    await remove.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /Choose from gallery|গ্যালারি বা ফাইল/ })).toBeFocused();
    await expect(preview).toHaveCount(0);
    expect(await page.evaluate(() => window.revokedUrls)).toContain(url);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("prohor-demo")))).toEqual([]);
  } finally {
    await browser.close();
  }
});

test("Bujhi keeps the original while rotating, cropping and restoring a synthetic report", async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto((process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3000") + "/demo/bujhi/legacy", { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.getByRole("button", { name: /Enter Information/ }).click();
    await page.getByRole("button", { name: /Scan Report/ }).click();
    await expect(page.locator("#bujhi-photo-gallery")).toBeAttached();
    const data = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 1200; canvas.height = 1600;
      const context = canvas.getContext("2d"); context.fillStyle = "white"; context.fillRect(0, 0, 1200, 1600);
      context.fillStyle = "black"; context.font = "48px sans-serif"; context.fillText("SYNTHETIC REPORT", 100, 200);
      context.fillText("Hemoglobin 11.2 g/dL", 100, 350);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await page.locator("#bujhi-photo-gallery").setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
    const preview = page.getByRole("img", { name: /Preview of the report photo|রিপোর্টের ছবির প্রিভিউ/ });
    await expect(preview).toBeVisible();
    await page.getByText(/Photo adjustments and quality|ছবি ঠিক করা ও মান যাচাই/).click();
    await expect(page.getByText(/Image ready for review|ছবিটি পর্যালোচনার জন্য প্রস্তুত/)).toBeVisible();
    await capture(page, "selected-390-bn");
    await page.setViewportSize({ width: 1440, height: 900 });
    await capture(page, "selected-1440-bn");
    await page.evaluate(() => { const key = "prohor-access-preferences-v1"; const current = JSON.parse(localStorage.getItem(key) ?? "{}"); localStorage.setItem(key, JSON.stringify({ ...current, language: "en" })); window.dispatchEvent(new Event("storage")); });
    await expect(page.getByRole("button", { name: "Rotate right" })).toBeVisible();
    await capture(page, "selected-1440-en");
    await page.setViewportSize({ width: 390, height: 844 });
    for (const width of [320, 360, 390, 768, 1366, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 360 || width === 768) await capture(page, `selected-${width}-en`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { const key = "prohor-access-preferences-v1"; const current = JSON.parse(localStorage.getItem(key) ?? "{}"); localStorage.setItem(key, JSON.stringify({ ...current, highContrast: true, textScale: "extra-large", reducedMotion: true })); window.dispatchEvent(new Event("storage")); });
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await capture(page, "selected-320-high-contrast-large-text");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => { const key = "prohor-access-preferences-v1"; const current = JSON.parse(localStorage.getItem(key) ?? "{}"); localStorage.setItem(key, JSON.stringify({ ...current, language: "bn", highContrast: false, textScale: "default" })); window.dispatchEvent(new Event("storage")); });
    const originalUrl = await preview.getAttribute("src");
    await page.getByRole("button", { name: /Rotate right|ডানে ঘোরান/ }).click();
    await expect(preview).not.toHaveAttribute("src", originalUrl);
    await capture(page, "rotated-390-bn");
    await page.getByRole("button", { name: /Crop edges|ধার কেটে নিন/ }).click();
    await expect(page.getByRole("button", { name: /Crop edges|ধার কেটে নিন/ })).toBeDisabled();
    await capture(page, "cropped-390-bn");
    const adjustments=page.getByText(/Photo adjustments and quality|ছবি ঠিক করা ও মান যাচাই/);
    if(!await page.getByRole("button", { name: /Restore original|আসল ছবি ফিরিয়ে আনুন/ }).isVisible())await adjustments.click();
    await page.getByRole("button", { name: /Restore original|আসল ছবি ফিরিয়ে আনুন/ }).click();
    await expect(preview).toHaveAttribute("src", originalUrl);
    await expect(page.getByText(/Image may be difficult to read|ছবিটি পড়তে অসুবিধা হতে পারে|Image ready for review|ছবিটি পর্যালোচনার জন্য প্রস্তুত/)).toBeVisible();
  } finally { await browser.close(); }
});

test("Bujhi warns about a synthetic unreadable photo without a medical score", async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto((process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3000") + "/demo/bujhi/legacy", { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.getByRole("button", { name: /Enter Information/ }).click();
    await page.getByRole("button", { name: /Scan Report/ }).click();
    await expect(page.locator("#bujhi-photo-gallery")).toBeAttached();
    const data = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 200; return c.toDataURL("image/png").split(",")[1]; });
    await page.locator("#bujhi-photo-gallery").setInputFiles({ name: "synthetic-overexposed.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
    await page.getByText(/Photo adjustments and quality|ছবি ঠিক করা ও মান যাচাই/).click();
    await expect(page.getByText(/Image may be difficult to read|ছবিটি পড়তে অসুবিধা হতে পারে/)).toBeVisible();
    await capture(page, "quality-warning-390-bn");
    expect(await page.getByText(/medical confidence|চিকিৎসা.*শতাংশ/i).count()).toBe(0);
  } finally { await browser.close(); }
});

test("Bujhi OCR of a cropped image keeps the original source without a false highlight", { timeout: 180000 }, async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await page.goto((process.env.PROHOR_TEST_URL ?? "http://127.0.0.1:3000") + "/demo/bujhi/legacy", { waitUntil: "domcontentloaded", timeout: 120000 });
    await page.getByRole("button", { name: /Enter Information/ }).click();
    await page.getByRole("button", { name: /Scan Report/ }).click();
    const data = await page.evaluate(() => {
      const c = document.createElement("canvas"); c.width = 1200; c.height = 500;
      const x = c.getContext("2d"); x.fillStyle = "white"; x.fillRect(0, 0, 1200, 500);
      x.fillStyle = "black"; x.font = "42px Arial"; x.fillText("SYNTHETIC REPORT", 60, 120); x.fillText("Hemoglobin 11.2 g/dL", 60, 260);
      return c.toDataURL("image/png").split(",")[1];
    });
    await page.locator("#bujhi-photo-gallery").setInputFiles({ name: "fictional.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") });
    await page.locator("figure img").waitFor();
    const originalUrl = await page.locator("figure img").getAttribute("src");
    await page.getByText(/Photo adjustments and quality|ছবি ঠিক করা ও মান যাচাই/).click();
    await page.getByRole("button", { name: /Crop edges|ধার কেটে নিন/ }).click();
    await expect(page.locator("figure img")).not.toHaveAttribute("src", originalUrl);
    const acknowledgment = page.getByRole("checkbox", { name: /I checked the photo|ছবিটি দেখে/ });
    if (await acknowledgment.count()) await acknowledgment.check();
    await page.getByRole("checkbox", { name: /report reader|রিপোর্ট রিডার/ }).check();
    await expect(page.getByRole("heading", { name: /Check what was read|যা পড়া হয়েছে/ })).toBeVisible({ timeout: 120000 });
    await expect(page.getByRole("group", { name: "Hemoglobin", exact: true })).toContainText("11.2");
    await expect(page.getByRole("img", { name: /uploaded report photo|আপনার আপলোড করা রিপোর্টের ছবি/ }).first()).toBeVisible();
    expect(await page.getByText(/Line \d+ is highlighted on the photo/).count()).toBe(0);
    await capture(page, "cropped-original-review-1366-bn");
  } finally { await browser.close(); }
});
