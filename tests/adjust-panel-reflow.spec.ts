import { expect, test } from "@playwright/test";

// The "Adjust how you use PROHOR" panel must stay inside a phone screen and every control must be reachable.
for (const width of [320, 390]) {
  test(`Adjust panel fits a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/sign-in");
    const details = page.locator("details.auth-access");
    if (!(await details.evaluate(element => (element as HTMLDetailsElement).open))) await details.locator("summary").click();
    const box = await page.locator(".auth-access-panel").boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await page.getByLabel(/Show Listen buttons/).click({ timeout: 5_000 });
  });
}
