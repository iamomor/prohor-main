import { expect, test } from "@playwright/test";

test("Bujhi switches stage and opens the report and glossary by keyboard", async ({ page }) => {
  await page.goto("/demo/bujhi/qa-preview");
  const hero = page.locator("a.b-hero");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const stages = page.locator(".bujhi-ui .stage button");
  await stages.first().click();
  await expect(hero).toHaveAttribute("href", "/app/bujhi/kit");
  await stages.nth(1).click();
  await hero.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("bujhi-image-entry")).toBeVisible();
  await expect(page.locator("[data-reference] h1")).toBeFocused();
  await page.goBack();
  await page.locator('a.path[href="#glossary"]').click();
  await page.getByRole("searchbox").fill("BPD");
  await expect(page.locator(".gloss .term")).toHaveCount(1);
  await expect(page.locator(".gloss .ab")).toHaveText("BPD");
});

test("Bujhi uses the reference palette and respects reduced motion", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ version: 2, theme: "morning-mist" })));
  await page.goto("/demo/bujhi/qa-preview");
  const hero = page.locator(".b-hero");
  await expect(hero).toHaveCSS("animation-duration", "0.5s");
  await expect(hero.locator(".go")).toHaveCSS("background-color", "rgb(7, 91, 103)");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(hero).toHaveCSS("animation-name", "none");
});

test("the account kit asks one question at a time and presents the retest calendar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/bujhi/qa-preview?kit=1");
  const answers = [/রেখাযুক্ত স্ট্রিপ/, /তার আগেই পরীক্ষা/, /নির্দেশনার সময়ের মধ্যে/, /না, এগুলোর কোনোটি নেই/];
  for (const [index, answer] of answers.entries()) {
    await expect(page.locator(".account-kit fieldset")).toHaveCount(1);
    await expect(page.locator(".flow-top")).toContainText(`প্রশ্ন ${"১২৩৪"[index]} / ৫`);
    await page.getByRole("radio", { name: answer }).check();
    await page.getByRole("button", { name: "পরের প্রশ্ন" }).click();
  }
  await page.getByRole("radio", { name: /শুধু C রেখা/ }).check();
  await page.getByRole("button", { name: "মানে দেখুন" }).click();
  await expect(page.getByText("মাসিকের নির্ধারিত দিনের আগে পরীক্ষা করেছেন", { exact: false })).toBeVisible();
  const calendar = page.getByRole("button", { name: /যেদিন পরীক্ষা করেছেন/ });
  await calendar.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("grid")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(calendar).toBeFocused();
  await expect(page.getByRole("button", { name: /নিজের নোট রাখি/ })).toHaveCount(0);
});
