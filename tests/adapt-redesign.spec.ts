import { expect, test } from "@playwright/test";

// Adapt redesign (approved prototype): hero Listen switch, chapters,
// pictogram AAC board, no horizontal overflow at the largest settings.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("prohor-access-preferences-v1")) {
      localStorage.setItem(
        "prohor-access-preferences-v1",
        JSON.stringify({ _schemaVersion: 4, language: "en" }),
      );
    }
  });
});

test("hero switch in the artwork toggles Listen and the sample button", async ({ page }) => {
  await page.goto("/accessibility");
  await expect(page.getByRole("heading", { name: "Make PROHOR yours" })).toBeVisible();
  const heroSwitch = page.locator(".hero-switch");
  await expect(heroSwitch).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".preview .listen")).toBeVisible();
  await heroSwitch.click();
  await expect(heroSwitch).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".preview .listen")).toHaveCount(0);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}"),
  );
  expect(saved.readAloud).toBe(false);
  await heroSwitch.click();
  await expect(page.locator(".preview .listen")).toBeVisible();
});

test("six chapters, pictogram AAC builds a sentence, nothing auto-sends", async ({ page }) => {
  await page.goto("/accessibility");
  await expect(page.getByRole("tab")).toHaveCount(6);
  await page.getByRole("tab", { name: /Listen & talk/ }).click();
  const cells = page.locator(".aac-cell");
  await expect(cells.first()).toBeVisible();
  // Pictograms, not emoji tiles.
  await expect(cells.first().locator("svg")).toBeVisible();
  await page.getByRole("button", { name: "ব্যথা Pain" }).click();
  await page.getByRole("tab", { name: /Body areas|শরীরের অংশ/ }).click();
  await page.getByRole("button", { name: "পেট Abdomen" }).click();
  const sentence = page.locator(".aac-strip textarea");
  await expect(sentence).toHaveValue(/pain in my abdomen/);
  await page.getByRole("button", { name: "Keep for Barta" }).click();
  const draft = await page.evaluate(() => sessionStorage.getItem("prohor-aac-draft-v1"));
  expect(draft).toMatch(/pain in my abdomen/);
  await expect(page).toHaveURL(/\/accessibility/);
});

test("no horizontal overflow at largest settings, desktop and mobile", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "prohor-access-preferences-v1",
      JSON.stringify({
        _schemaVersion: 4,
        language: "bn",
        textScale: "extra-large",
        layoutDensity: "spacious",
        largeControls: true,
      }),
    );
  });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/accessibility");
    await expect(page.locator("h1")).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.locator(".rail [role='tab']").nth(i).click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `chapter ${i + 1} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
