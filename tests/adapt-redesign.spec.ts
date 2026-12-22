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

test("marked fixes: choice buttons, need chips, guidance visuals, account summary", async ({ page }) => {
  await page.goto("/accessibility");
  await expect(page.locator(".adapt-page")).not.toContainText("Adapt ·");
  await page.getByRole("tab", { name: /See & read/ }).click();
  // Choice-button system: every option group has preview + tick, seg has sliding thumb.
  await expect(page.locator("#adapt-panel-1 .opt .tick").first()).toBeVisible();
  await expect(page.locator("#adapt-panel-1 .theme-preview")).toHaveCount(3);
  await expect(page.locator("#adapt-panel-1 .contrast-sample")).toHaveCount(3);
  await expect(page.locator("#adapt-panel-1 .seg-thumb").first()).toBeVisible();
  await page.getByRole("tab", { name: /Move around/ }).click();
  await expect(page.locator(".guide-art")).toHaveCount(4);
  await expect(page.locator(".status-dot")).toHaveCount(5);
  await page.getByRole("tab", { name: /My info & card/ }).click();
  const chips = page.locator(".need-chip");
  await expect(chips).toHaveCount(18); // 14 needs + 3 urgent stage + cannot-hear
  await chips.first().click();
  await expect(page.locator(".need-count")).toContainText("1 chosen");
  await page.getByRole("button", { name: "Make my card" }).click();
  await expect(page.locator(".card-preview")).toBeVisible();
  await page.getByRole("tab", { name: /Account & reset/ }).click();
  await expect(page.locator(".sync-where")).toBeVisible();
  await expect(page.locator(".restore-zone")).toBeVisible();
});

test("last marked round: full-width wrap, animated rail with icons and progress", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/accessibility");
  await expect(page.locator(".rail-icon svg")).toHaveCount(6);
  await expect(page.locator(".rail-indicator")).toBeVisible();
  await expect(page.locator(".rail-progress span")).toBeVisible();
  // Wrap left edge aligns with the page nav links (no centred dead gutter).
  const nav = await page.locator("nav[aria-label='Settings navigation']").boundingBox();
  const wrap = await page.locator(".adapt-page .wrap").boundingBox();
  expect(Math.abs((wrap?.x ?? 0) - (nav?.x ?? 0))).toBeLessThanOrEqual(2);
  // Indicator glides to the newly selected chapter and progress fills.
  const before = await page.locator(".rail-indicator").evaluate((el) => getComputedStyle(el).transform);
  await page.getByRole("tab", { name: /Move around/ }).click();
  await page.waitForTimeout(500);
  const after = await page.locator(".rail-indicator").evaluate((el) => getComputedStyle(el).transform);
  expect(after).not.toBe(before);
  await expect(page.locator(".rail-seen")).toHaveCount(1);
  // Keyboard: arrow moves selection.
  await page.locator("#adapt-tab-3").press("ArrowDown");
  await expect(page.locator("#adapt-tab-4")).toHaveAttribute("aria-selected", "true");
});

test("hero heading and lede are big editorial type", async ({ page }) => {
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
  expect(sizes.h1).toBeGreaterThanOrEqual(56);
  expect(sizes.lede).toBeGreaterThanOrEqual(19);
});
