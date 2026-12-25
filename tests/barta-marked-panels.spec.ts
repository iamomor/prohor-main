import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ _schemaVersion: 4, theme: "morning-mist", language: "bn" }));
    localStorage.setItem("prohor-barta-night-v1", "off");
    localStorage.setItem("prohor-context-wallet-v1", JSON.stringify({ lifeStage: "pregnant", pregnancyWeek: 24, enabled: { life_stage: true, pregnancy_week: true } }));
    sessionStorage.setItem("prohor-visit-questions", JSON.stringify(["আমার কতবার চেকআপ দরকার?", "আয়রন ট্যাবলেট কখন খাব?"]));
  });
});

test("marked composer matches prototype dimensions and guide stays inside its rail", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const reference = await context.newPage();
  await reference.setViewportSize({ width: 1440, height: 1000 });
  await reference.goto(pathToFileURL(resolve("prototypes/barta-redesign-prototype.html")).href);
  await reference.evaluate(() => document.fonts.ready);
  await page.goto("/ask");
  await expect(page.locator("[data-barta-settings]")).toHaveAttribute("data-ready", "true");
  await page.evaluate(() => document.fonts.ready);
  for (const [actualSelector, referenceSelector] of [["[class*=wField]", ".comp"], ["[class*=wComposer]", ".dock"]]) {
    const actual = await page.locator(actualSelector).boundingBox();
    const expected = await reference.locator(referenceSelector).boundingBox();
    // The chat is wider than the prototype on purpose: the rail was narrowed.
    expect(actual!.width).toBeGreaterThanOrEqual(expected!.width);
    expect(Math.abs(actual!.height - expected!.height)).toBeLessThan(1);
  }
  const rail = page.locator("aside[class*=rail]");
  const guide = rail.locator("details[class*=guide]").filter({ has: page.locator("[class*=audioFile]") });
  await expect(guide).not.toHaveAttribute("open", "");
  const guideToggle = guide.locator("summary").first();
  await guideToggle.focus();
  await guideToggle.press("Enter");
  await expect(guide).toHaveAttribute("open", "");
  const railBox = await rail.boundingBox();
  const guideBox = await guide.boundingBox();
  expect(guideBox!.width).toBeCloseTo(256, 0);
  expect(guideBox!.x + guideBox!.width).toBeLessThanOrEqual(railBox!.x + railBox!.width);
  // One visible place to change the stage: the header pill on wide screens.
  await expect(page.locator('a[href$="#context-wallet"]:visible').filter({ hasText: /বদলান|শেয়ার/ })).toHaveCount(1);
  const transcript = guide.locator("details summary");
  await transcript.focus();
  await transcript.press("Enter");
  await expect(guide.locator("details")).toHaveAttribute("open", "");
  await page.locator("#barta-question").focus();
  const voiceHelp = page.locator("[class*=wMic] > div > div > button");
  await expect(voiceHelp).toHaveCSS("opacity", "1");
  await voiceHelp.focus();
  await expect(voiceHelp).toBeFocused();
  await reference.close();
});

test("rail never displays an unshared pregnancy week", async ({ page }) => {
  await page.goto("/ask");
  const rail = page.locator("aside[class*=rail]");
  await expect(rail).toContainText("২৪ সপ্তাহ");
  await page.evaluate(() => {
    const wallet = JSON.parse(localStorage.getItem("prohor-context-wallet-v1")!);
    wallet.enabled.pregnancy_week = false;
    localStorage.setItem("prohor-context-wallet-v1", JSON.stringify(wallet));
    window.dispatchEvent(new Event("prohor-context-wallet-change"));
  });
  await expect(rail).not.toContainText("২৪ সপ্তাহ");
  await expect(rail).toContainText("এখন: গর্ভাবস্থা");
});

test("marked Barta tabs connect topics, visit preparation and feature details", async ({ page }) => {
  let requests = 0;
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/api/ai/chat")) requests++;
  });
  await page.goto("/ask");
  await expect(page.locator("[data-barta-settings]")).toHaveAttribute("data-ready", "true");
  await page.locator("#barta-tab-topics").press("Enter");
  const topics = page.locator("#barta-panel-topics");
  await expect(topics.getByRole("heading", { name: "বিষয়সমূহ · ৫৮টি" })).toBeVisible();
  const category = topics.locator("summary").filter({ hasText: "গর্ভকালীন চেকআপ" });
  await category.press("Enter");
  await category.locator("..").getByRole("button").first().press("Enter");
  const input = page.locator("#barta-question");
  // Topic questions send in one tap now; the draft stays empty.
  await expect.poll(() => requests).toBe(1);
  await expect(input).toHaveValue("");
  await page.locator("#barta-tab-visit").click();
  const visit = page.locator("#barta-panel-visit");
  await expect(visit.getByRole("listitem")).toHaveCount(2);
  await expect(visit.getByRole("link")).toHaveAttribute("href", "/poth#poth-visit-questions");
  await page.locator("#barta-tab-how").click();
  const how = page.locator("#barta-panel-how");
  await expect(how.locator("ol > li")).toHaveCount(3);
  await how.locator("summary").first().press("Enter");
  await expect(how.locator("details").first()).toHaveAttribute("open", "");
  await page.locator("#barta-tab-chat").click();
  await expect(input).toHaveValue("");
});

test("the welcome glow respects motion preferences and the quiet break opens its exercises", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/ask");
  const orb = page.locator('[class*="wWelcome"] > [class*="wAva"]');
  await expect(orb).toHaveCSS("animation-iteration-count", "infinite");
  await expect(orb).toHaveCSS("animation-duration", "5s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(orb).toHaveCSS("animation-name", "none");
  await page.getByRole("link", { name: /পাঁচ মিনিট নিজের জন্য/ }).press("Enter");
  await expect(page).toHaveURL(/\/safety\/calm#five-minutes$/, { timeout: 15_000 });
  const exercises = page.locator("#five-minutes");
  await expect(exercises.getByRole("heading", { name: "পাঁচ মিনিট নিজের জন্য" })).toBeVisible();
  await exercises.getByRole("button").first().press("Enter");
  await expect(exercises.getByRole("list")).toBeVisible();
});
