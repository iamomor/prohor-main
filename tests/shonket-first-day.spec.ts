import { expect, test } from "@playwright/test";

test("first-day plan rejects invalid contacts and saves the corrected number", async ({ page }) => {
  await page.goto("/safety/first-24-hours");
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const driver = page.getByRole("group", { name: /Who drives|কে গাড়ি নিয়ে যাবেন/i });
  await driver.getByRole("textbox", { name: /^(Name|নাম)$/i }).fill("Synthetic driver");
  const phone = driver.getByRole("textbox", { name: /Phone|ফোন/i });
  await phone.fill("01ab");
  const save = page.getByRole("button", { name: /Save the plan|পরিকল্পনা রাখুন/i });
  await save.press("Enter");
  await expect(phone).toBeFocused();
  await expect(phone).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/Correct the highlighted fields|চিহ্নিত ঘরগুলো ঠিক করুন/i)).toBeVisible();
  await expect(page.getByText(/Saved on this phone|এই ফোনে রাখা হয়েছে/i)).toHaveCount(0);
  await expect(phone).toHaveValue("01ab");

  await phone.fill("01000000001");
  await phone.press("Enter");
  await expect(page.getByText(/Saved on this phone|এই ফোনে রাখা হয়েছে/i)).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-saved-helpers] a[href="tel:01000000001"]')).toBeVisible();
});

test("a first public safety visit enables offline emergency information", async ({ page, context }) => {
  await page.goto("/safety");
  await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith("/sw.js"), null, { timeout: 20_000 });
  await page.reload();
  await context.setOffline(true);
  const response = await page.reload();
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(page.locator("body")).toContainText(/Emergency help in Bangladesh|Call 999|৯৯৯/);
});
