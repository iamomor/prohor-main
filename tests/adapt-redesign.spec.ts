import { expect, test } from "@playwright/test";

// Adapt prototype v3 (phase 2 pixel port): hero picture Listen switch,
// six chapter cards, right-rail live sample + undo, emoji talking board,
// no horizontal overflow at the largest settings.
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

test("hero picture toggles Listen and the sample button", async ({ page }) => {
  await page.goto("/accessibility");
  await expect(page.getByRole("heading", { name: "Make PROHOR yours" })).toBeVisible();
  const heroSwitch = page.locator(".hero-art");
  await expect(heroSwitch).toHaveAttribute("aria-checked", "true");
  await expect(heroSwitch).toContainText("Tap to turn Listen off");
  await expect(page.locator(".preview .listen")).toBeVisible();
  await heroSwitch.click();
  await expect(heroSwitch).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".preview .listen")).toHaveCount(0);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}"),
  );
  expect(saved.readAloud).toBe(false);
  // Right rail offers undo for the change just made.
  await expect(page.getByText("Setting changed")).toBeVisible();
  await page.locator(".rail").getByRole("button", { name: "Undo" }).click();
  await expect(heroSwitch).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".preview .listen")).toBeVisible();
});

test("six chapters, talking board builds a sentence, nothing auto-sends", async ({ page }) => {
  await page.goto("/accessibility");
  await expect(page.getByRole("tab")).toHaveCount(6);
  await page.getByRole("tab", { name: /Listen & talk/ }).click();
  // Board chrome follows the page language; sentence toggle switches tiles only.
  await expect(page.getByRole("heading", { name: "Talking board" })).toBeVisible();
  const cells = page.locator(".aac-cell");
  await expect(cells.first()).toBeVisible();
  await expect(cells.first().locator(".aac-emoji")).toBeVisible();
  await page.getByRole("button", { name: "Pain", exact: true }).click();
  await page.getByRole("tab", { name: /Body areas/ }).click();
  await page.getByRole("button", { name: "Abdomen", exact: true }).click();
  const sentence = page.locator("[data-aac='sentence'] textarea");
  await expect(sentence).not.toHaveValue("");
  await page.getByRole("button", { name: "Keep for Barta" }).click();
  const draft = await page.evaluate(() => sessionStorage.getItem("prohor-aac-draft-v1:guest"));
  expect(draft).toBeTruthy();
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
      await page.getByRole("tab").nth(i).click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `chapter ${i + 1} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test("prototype cards: option ticks, colour swatches, guides, need chips, account", async ({ page }) => {
  await page.goto("/accessibility");
  await page.getByRole("tab", { name: /See & read/ }).click();
  // Checked option cards carry a tick; colour options carry a swatch bar.
  await expect(page.locator("#adapt-panel-1 .opt[data-checked]").first()).toContainText("✓");
  await expect(page.locator("#adapt-panel-1 .sws")).toHaveCount(3);
  const swatch = await page.locator("#adapt-panel-1 .sws").first().boundingBox();
  expect(swatch?.height ?? 0).toBeGreaterThanOrEqual(20);
  expect(swatch?.width ?? 0).toBeGreaterThan(100);
  await page.getByRole("tab", { name: /Move & touch/ }).click();
  await expect(page.getByText("Browser zoom")).toBeVisible();
  await expect(page.getByText(/Works now:/)).toBeVisible();
  await page.getByRole("tab", { name: /My info & card/ }).click();
  const chips = page.locator(".need-chip");
  await expect(chips).toHaveCount(18); // 14 needs + Nothing/pregnant/recently + cannot-hear
  await chips.first().click();
  await expect(page.locator(".need-count")).toContainText("1 chosen");
  await page.getByRole("button", { name: "Make my card" }).click();
  await expect(page.locator(".card-preview")).toBeVisible();
  await page.getByRole("tab", { name: /Account & reset/ }).click();
  await expect(page.locator(".sync-where")).toBeVisible();
  await expect(page.locator(".restore-zone")).toBeVisible();
});

test("chapter cards: selected state, next-step bar, keyboard arrows", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/accessibility");
  await expect(page.locator("#adapt-tab-0")).toHaveAttribute("aria-selected", "true");
  await page.locator("#adapt-panel-0 .next").click();
  await expect(page.locator("#adapt-tab-1")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#adapt-panel-1")).toBeVisible();
  await page.locator("#adapt-tab-1").press("ArrowRight");
  await expect(page.locator("#adapt-tab-2")).toHaveAttribute("aria-selected", "true");
  await page.locator("#adapt-tab-2").press("End");
  await expect(page.locator("#adapt-tab-5")).toHaveAttribute("aria-selected", "true");
  await page.locator("#adapt-tab-5").press("Home");
  await expect(page.locator("#adapt-tab-0")).toHaveAttribute("aria-selected", "true");
  // Live sample + urgent help stay in the right rail.
  await expect(page.locator(".rail .preview")).toContainText("Today’s check-in");
  await expect(page.locator(".rail .help a[href='tel:999']")).toBeVisible();
});

test("hero type matches the prototype scale", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/accessibility");
  const sizes = await page.evaluate(() => {
    const h1 = document.querySelector(".adapt-page .hero h1");
    const lede = document.querySelector(".adapt-page .hero .lede");
    return {
      h1: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0,
      lede: lede ? parseFloat(getComputedStyle(lede).fontSize) : 0,
    };
  });
  expect(sizes.h1).toBe(40);
  expect(sizes.lede).toBe(16);
});
