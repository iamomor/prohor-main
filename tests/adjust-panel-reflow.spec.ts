import { expect, test } from "@playwright/test";

// The unified "সহজে ব্যবহার / Accessibility" panel must stay inside a phone
// screen and every control must be reachable, even at the largest text size.
for (const width of [320, 390]) {
  test(`Accessibility panel fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/sign-in");
    await page.getByRole("button", { name: /সহজে ব্যবহার/ }).first().click();
    const sheet = page.locator("dialog.pro-access-sheet");
    await expect(sheet).toBeVisible();
    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    // Largest text must not clip the panel.
    await page.getByText("আরো বড়", { exact: true }).click();
    const bigBox = await sheet.boundingBox();
    expect(bigBox!.x).toBeGreaterThanOrEqual(0);
    expect(bigBox!.x + bigBox!.width).toBeLessThanOrEqual(width);
    await page
      .getByRole("switch", { name: /শুনুন বোতাম দেখান/ })
      .click({ timeout: 5_000 });
    await page.getByRole("button", { name: "বন্ধ করুন" }).click();
    await expect(sheet).toBeHidden();
  });
}
