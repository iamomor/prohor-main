import { expect, test, type Page } from "@playwright/test";

const modules = [
  ["Adapt", "/accessibility"], ["Barta", "/ask"], ["Shonket", "/safety"], ["Jibonrekha", "/app/jibonrekha"],
  ["Bujhi", "/app/bujhi"], ["Shusthota", "/app/shusthota"], ["Poth", "/poth"], ["Bondhon", "/bondhon"],
] as const;

const card = (page: Page, name: string) => page.locator(`[data-module-card="${name.toLowerCase()}"]`);
const openDialog = (page: Page) => page.locator("dialog.module-dialog[open]");

test("each of the eight cards opens its own preview without navigating", async ({ page }) => {
  await page.goto("/", { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator(".upgrade-module-grid .module-card")).toHaveCount(8);
  const historyLength = await page.evaluate(() => history.length);
  for (const [name, href] of modules) {
    await card(page, name).scrollIntoViewIfNeeded();
    // Where the card sits on screen is what the visitor sees; late-loading content above may shift raw scrollY.
    // Wait out the section reveal animation and late layout so the baseline is stable.
    await expect.poll(async () => { const a = await card(page, name).evaluate(element => element.getBoundingClientRect().top); await page.waitForTimeout(400); const b = await card(page, name).evaluate(element => element.getBoundingClientRect().top); return Math.abs(a - b); }, { timeout: 10_000 }).toBeLessThan(0.5);
    const before = await card(page, name).evaluate(element => element.getBoundingClientRect().top);
    await card(page, name).click();
    const dialog = openDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { level: 2 })).toContainText(name);
    await expect(dialog.locator(".module-dialog-cta")).toHaveAttribute("href", href);
    await expect(dialog.locator(".module-dialog-cta")).toHaveText(new RegExp(`Open ${name}`));
    await expect(dialog.locator("details.module-status")).not.toHaveAttribute("open", "");
    await page.keyboard.press("Escape");
    await expect(openDialog(page)).toHaveCount(0);
    await expect(card(page, name)).toBeFocused();
    const after = await card(page, name).evaluate(element => element.getBoundingClientRect().top);
    expect(Math.abs(after - before), `${name}: ${before} -> ${after}`).toBeLessThan(1);
  }
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  await expect(page).toHaveURL(/\/$/);
});

test("keyboard opens a preview, keeps focus inside and Adapt keeps typed text across modes", async ({ page }) => {
  await page.goto("/");
  await card(page, "Adapt").focus();
  await page.keyboard.press("Enter");
  const dialog = openDialog(page);
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  for (let step = 0; step < 40; step++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("dialog[open]")))).toBe(true);
  }
  const question = dialog.locator("#visit-question");
  await question.fill("Synthetic visit question");
  await dialog.locator("input[value=larger]").check();
  await dialog.getByRole("button", { name: "Original Rose" }).click();
  await dialog.locator("input[value=picture]").check();
  await expect(question).toHaveValue("Synthetic visit question");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "quiet-garden");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(card(page, "Adapt")).toBeFocused();
});

test("Barta sources stay usable; Shonket and Bondhon samples cannot call or send", async ({ page }) => {
  await page.goto("/");
  await card(page, "Barta").click();
  const sources = openDialog(page).locator(".care-source");
  await expect(sources).toHaveCount(2);
  for (const source of await sources.all()) expect(await source.evaluate(element => Boolean(element.closest("[inert]")))).toBe(false);
  await page.keyboard.press("Escape");

  await card(page, "Shonket").click();
  await expect(openDialog(page).getByRole("img", { name: /Sample data/ })).toBeVisible();
  expect(await openDialog(page).locator(".care-call").evaluate(element => Boolean(element.closest("[inert]")))).toBe(true);
  await expect(openDialog(page).locator('a[href^="tel:"]')).toHaveCount(0);
  await page.keyboard.press("Escape");

  await card(page, "Bondhon").click();
  expect(await openDialog(page).locator(".care-revoke").evaluate(element => Boolean(element.closest("[inert]")))).toBe(true);
  await expect(openDialog(page).locator(".module-status-count")).toHaveText("7");
});

test("old section links open the matching preview", async ({ page }) => {
  await page.goto("/#module-barta");
  await expect(openDialog(page).getByRole("heading", { level: 2 })).toContainText("Barta");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Explore the care connection" }).click();
  await expect(openDialog(page).getByRole("heading", { level: 2 })).toContainText("Bondhon");
  await page.keyboard.press("Escape");
  await page.locator(".home-desktop-nav a", { hasText: "Your way" }).click();
  await expect(openDialog(page).getByRole("heading", { level: 2 })).toContainText("Adapt");
});

test("dialogs fit 320px without horizontal overflow and keep Close and the CTA reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  for (const [name] of modules) {
    await card(page, name).click();
    const dialog = openDialog(page);
    await expect(dialog.getByRole("button", { name: "Close" })).toBeInViewport();
    await expect(dialog.locator(".module-dialog-cta")).toBeInViewport();
    expect(await dialog.locator(".module-dialog-body").evaluate(body => body.scrollWidth - body.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    await page.keyboard.press("Escape");
  }
});
