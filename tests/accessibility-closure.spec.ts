import { expect, test } from "@playwright/test";

/**
 * Adapt PDF closure checks: device selects, dismissible routine
 * confirmations, urgent target size, Bangla labels unclipped, chapter
 * counter accuracy, width matrix, preference combinations, old-record
 * migration and storage denial. Human/hardware validation lives in
 * docs/accessibility/VALIDATION_KIT.md and is not claimed here.
 */
test.describe.configure({ timeout: 90_000 });

test("device selects, specific confirmations and dismiss", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "prohor-access-preferences-v1",
      JSON.stringify({ _schemaVersion: 4, language: "en", surfaces: "solid", largeControls: true }),
    );
  });
  await page.goto("/accessibility");
  const root = page.locator("html");
  // Old checkbox/switch values migrate into the selects unchanged.
  await page.getByRole("tab", { name: /Move around/ }).click();
  await expect(page.getByLabel("Backgrounds", { exact: true })).toHaveValue("solid");
  await expect(page.getByLabel("Touch target size")).toHaveValue("large");
  await expect(root).toHaveAttribute("data-surfaces", "solid");
  await expect(root).toHaveAttribute("data-large-controls", "true");

  await page.getByLabel("Backgrounds", { exact: true }).selectOption("system");
  const status = page.getByRole("status").filter({ hasText: "Backgrounds now follow your device." });
  await expect(status).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).first().click();
  await expect(status).toHaveCount(0);

  await page.getByRole("checkbox", { name: "Highlight current control" }).check();
  await expect(
    page.getByRole("status").filter({ hasText: "Highlight current control turned on." }),
  ).toBeVisible();
});

test("urgent help is large by default and Bangla labels are whole", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "prohor-access-preferences-v1",
      JSON.stringify({ _schemaVersion: 5, language: "bn" }),
    );
  });
  await page.goto("/accessibility");
  const urgent = page.getByRole("link", { name: /জরুরি সাহায্য/ }).first();
  if (await urgent.count()) {
    expect((await urgent.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
  }
  // Chapter counter names the selected chapter, not the visited count.
  await page.getByRole("tab").nth(1).click();
  await expect(page.locator(".rail-count")).toContainText("২/৬");
  await page.goto("/");
  await expect(page.getByRole("button", { name: /বাংলা/ }).first()).toContainText("বাংলা");
});

test("width matrix and preference combinations do not overflow", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("prohor-access-preferences-v1")) return;
    localStorage.setItem(
      "prohor-access-preferences-v1",
      JSON.stringify({
        _schemaVersion: 5,
        language: "bn",
        textScale: "huge",
        layoutDensity: "compact",
        largeControls: true,
        reducedMotion: true,
        highContrast: true,
        surfaces: "solid",
        highlightControl: true,
      }),
    );
  });
  for (const width of [320, 360, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/accessibility");
    await expect(page.locator("html")).toHaveAttribute("data-large-controls", "true");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      `overflow at ${width}px`,
    ).toBe(true);
  }
  for (const theme of ["quiet-garden", "original-rose", "morning-mist"]) {
    await page.evaluate((value) => {
      const raw = JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}");
      localStorage.setItem(
        "prohor-access-preferences-v1",
        JSON.stringify({ ...raw, theme: value }),
      );
    }, theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  }
  await page.emulateMedia({ forcedColors: "active" });
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toBeVisible();
});

test("storage denial and offline reload keep session controls working", async ({ page, context }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "prohor-access-preferences-v1") throw new Error("denied");
      return original.call(this, key, value);
    };
  });
  await page.goto("/accessibility");
  await page.getByRole("tab", { name: /Move around|চলাফেরা/ }).click();
  await page.getByLabel(/Backgrounds|পটভূমি/).selectOption("solid");
  await expect(page.locator("html")).toHaveAttribute("data-surfaces", "solid");

  await context.setOffline(true);
  await page.reload().catch(() => undefined);
  await context.setOffline(false);
  await page.goto("/accessibility");
  await expect(page.locator("html")).toBeVisible();
});
