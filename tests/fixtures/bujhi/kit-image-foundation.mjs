import { chromium, expect } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 1000 } });
const page = await context.newPage();
const out = "docs/bujhi/qa/kit-foundation";
mkdirSync(out, { recursive: true });
try {
  await page.goto("http://127.0.0.1:3000/demo/bujhi/qa-preview?kit=1", { timeout: 120000 });
  for (let step = 0; step < 4; step++) {
    await page.getByRole("radio").first().check();
    await page.getByRole("button", { name: /পরের প্রশ্ন/ }).click();
  }
  const panel = page.locator("details").filter({ has: page.locator("summary", { hasText: /Optional photo|নিজে মিলিয়ে/ }) }).first();
  await panel.locator("summary").click();
  await expect(panel.locator('input[type="file"]').first()).toBeDisabled();
  await expect(panel.locator('input[type="file"]').first()).toHaveAttribute("capture", "environment");
  const consent = panel.getByRole("checkbox", {name:/I agree|সম্মতি/});
  await consent.focus(); await page.keyboard.press("Space");
  await panel.locator('input[type="file"]').last().setInputFiles("tests/fixtures/bujhi/kit/synthetic-geometry.png");
  await expect(panel.locator("img")).toBeVisible();
  const retainedPreview=await panel.locator("img").getAttribute("src");
  await panel.locator('input[type="file"]').last().setInputFiles({name:"synthetic-invalid.png",mimeType:"image/png",buffer:Buffer.from("deliberately not an image")});
  await expect(panel.getByRole("status").filter({hasText:/not a valid photo|সঠিক ছবি নয়/})).toHaveCount(1);
  await expect(panel.locator("img")).toHaveAttribute("src",retainedPreview);
  await panel.getByLabel(/Exact product|সঠিক মডেল/).selectOption("PN");
  await expect(panel.getByText(/Instruction version|নির্দেশিকার সংস্করণ/)).toContainText(/Unverified|যাচাই হয়নি/);
  await panel.getByLabel(/I compared|মডেল, দেশের/).check();
  await panel.getByLabel(/Seconds since|কত সেকেন্ড/).fill("300");
  await panel.getByLabel(/whole device|পুরো কিট/).selectOption("incomplete");
  await expect(panel.getByText(/There may be glare|আলোর ঝলক/)).toBeVisible();
  const original = await panel.locator("img").getAttribute("src");
  await panel.getByRole("button", { name: /Rotate|ঘোরান/ }).click();
  await expect(panel.locator("img")).not.toHaveAttribute("src", original);
  await panel.getByRole("button", { name: /Crop edges|কিনারা কাটুন/ }).click();
  await expect(panel.getByRole("button", { name: /Crop edges|কিনারা কাটুন/ })).toHaveAttribute("aria-pressed", "true");
  expect(await page.locator('input[name="kit-pick"]:checked').count()).toBe(0);
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({ path: `${out}/kit-photo-${width}.png`, fullPage: true });
  }
  const audit = await new AxeBuilder({ page }).include("details:has(input[type=file])").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(audit.violations.map(item => item.id)).toEqual([]);
  await panel.getByRole("button", { name: /Restore original|মূল ছবি ফেরান/ }).click();
  await panel.getByRole("button", { name: /Remove photo|ছবি সরান/ }).click();
  await expect(panel.locator("img")).toHaveCount(0);
  const small = await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 24; canvas.height = 24;
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await panel.locator('input[type="file"]').last().setInputFiles({name:"synthetic-small.png",mimeType:"image/png",buffer:Buffer.from(small,"base64")});
  await expect(panel.getByRole("status").filter({hasText:/Lighting|আলো, স্পষ্টতা/})).toHaveCount(1);
  await panel.locator('input[type="file"]').last().setInputFiles("tests/fixtures/bujhi/kit/synthetic-geometry.png");
  await expect(panel.locator("img")).toBeVisible();
  // Back/forward navigation must retain the original memory-only source.
  await page.getByRole("button",{name:/আগের প্রশ্ন/}).click();
  await page.getByRole("button",{name:/পরের প্রশ্ন/}).click();
  await panel.locator("summary").click();
  await expect(panel.locator("img")).toBeVisible();
  await consent.uncheck();
  await expect(panel.locator("img")).toHaveCount(0);
  expect(await page.locator('input[name="kit-pick"]:checked').count()).toBe(0);
  await consent.check();
  await panel.locator('input[type="file"]').first().setInputFiles("tests/fixtures/bujhi/kit/synthetic-geometry.png");
  await expect(panel.locator("img")).toBeVisible();
  await page.locator('input[name="kit-pick"]').last().check();
  await page.getByRole("button",{name:/মানে দেখুন/}).click();
  await page.getByRole("button",{name:/আবার শুরু/}).click();
  for(let step=0;step<4;step++) {await page.getByRole("radio").first().check();await page.getByRole("button",{name:/পরের প্রশ্ন/}).click();}
  await panel.locator("summary").click();
  await expect(panel.locator("img")).toHaveCount(0);
  await expect(consent).not.toBeChecked();
  console.log("PASS kit consent, both file inputs, preview, rotation/crop, original reset, removal, step retention, restart cleanup, consent withdrawal, device context, manual fallback, unchanged manual answers and axe");
} finally { await browser.close(); }
