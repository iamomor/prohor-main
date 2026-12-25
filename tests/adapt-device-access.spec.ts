import { expect, test } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

test.describe.configure({ timeout: 90_000 });

test("system and device settings update the current page and other tabs", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.addInitScript(() => {
    if (!localStorage.getItem("prohor-access-preferences-v1")) {
      localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ _schemaVersion: 4, language: "en", layoutDensity: "compact" }));
    }
  });
  await page.goto("/accessibility");
  const root = page.locator("html");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(root).toHaveAttribute("data-motion", "reduce");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(root).not.toHaveAttribute("data-motion", "reduce");

  const second = await context.newPage();
  await second.goto("/accessibility");
  const move = page.getByRole("tab", { name: /Move around/ });
  await move.focus();
  await page.keyboard.press("Enter");
  const solid = page.getByLabel("Backgrounds", { exact: true });
  await solid.focus();
  await solid.selectOption("solid");
  await expect(second.locator("html")).toHaveAttribute("data-surfaces", "solid");
  await expect(solid).toBeFocused();
  await page.getByRole("checkbox", { name: "Highlight current control" }).check();
  await expect(root).toHaveAttribute("data-highlight-control", "true");
  await page.getByRole("switch", { name: /Larger touch targets/ }).click();
  await expect(root).toHaveAttribute("data-large-controls", "true");
  expect((await move.boundingBox())?.height).toBeGreaterThanOrEqual(56);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.filter(item => item.impact === "critical" || item.impact === "serious").map(item => item.id)).toEqual([]);
  await page.clock.install();
  const duration = page.getByLabel("Routine setting confirmations");
  await duration.selectOption("10");
  const confirmation = page.getByRole("status").filter({ hasText: "Routine messages will hide after 10 seconds." });
  await expect(confirmation).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).last().focus();
  await page.clock.fastForward(11_000);
  await expect(confirmation).toBeVisible();
  await duration.focus();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(10_100);
  await expect(confirmation).toHaveCount(0);
  await page.reload();
  await expect(root).toHaveAttribute("data-surfaces", "solid");
});

test("Barta review can be cancelled without sharing the editable draft", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ _schemaVersion: 4, language: "en", largeControls: true, quietMode: true }));
  });
  let submissions = 0;
  await page.route("**/api/ai/chat", route => {
    submissions++;
    return route.abort();
  });
  await page.goto("/ask");
  const question = page.locator("#barta-question");
  await question.fill("Where can I read about a first visit?");
  const starter = page.getByRole("button").filter({ hasText: /\?/ }).first();
  await starter.click();
  const starterText = await question.inputValue();
  const starterReview = page.getByRole("dialog", { name: /Review your message to Barta|বার্তায় পাঠানোর আগে দেখে নিন/ });
  await expect(starterReview).toContainText(starterText);
  expect(submissions).toBe(0);
  await page.keyboard.press("Escape");
  await expect(question).toHaveValue(starterText);
  await question.fill("Where can I read about a first visit?");
  const prefs = page.locator("[data-pro-access-entry]").first();
  await prefs.focus();
  await page.keyboard.press("Enter");
  const settings = page.getByRole("dialog");
  await settings.getByLabel("Backgrounds", { exact: true }).selectOption("solid");
  await page.keyboard.press("Escape");
  await expect(prefs).toBeFocused();
  await expect(question).toHaveValue("Where can I read about a first visit?");
  await question.press("Enter");
  const review = page.getByRole("dialog", { name: /Review your message to Barta|বার্তায় পাঠানোর আগে দেখে নিন/ });
  await expect(review).toContainText("Where can I read about a first visit?");
  await page.keyboard.press("Escape");
  await expect(question).toBeFocused();
  await expect(question).toHaveValue("Where can I read about a first visit?");
  expect(submissions).toBe(0);
  await question.press("Enter");
  await review.getByRole("button", { name: /Send to Barta|বার্তায় পাঠান/ }).click();
  await expect.poll(() => submissions).toBe(1);
});
