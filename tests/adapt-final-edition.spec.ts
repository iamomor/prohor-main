import { expect, test } from "@playwright/test";

// Adapt final edition: set up by talking (rules, preview, apply/cancel) and the Context Wallet.
// Synthetic local data only. Not covered: real screen readers, phones, human review of Bangla copy.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("adapt-test-init")) return;
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
    sessionStorage.setItem("adapt-test-init", "1");
  });
});

const talk = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Set up by talking" });

test("set up by talking previews chosen changes, Cancel restores, Apply saves", async ({ page }) => {
  await page.goto("/accessibility");
  const box = talk(page).getByRole("textbox");
  await box.fill("I can't read small text, and please read aloud");
  await talk(page).getByRole("button", { name: "Suggest changes" }).click();
  const options = talk(page).getByRole("checkbox");
  await expect(options).toHaveCount(2);
  await options.first().check();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  await talk(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-text-scale", "large");
  await expect(talk(page).getByText("Cancelled. Nothing changed.")).toBeVisible();

  await talk(page).getByRole("button", { name: "Suggest changes" }).click();
  await talk(page).getByRole("checkbox").first().check();
  await talk(page).getByRole("button", { name: "Apply chosen changes" }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}"));
  expect(saved.textScale).toBe("large");
  expect(saved.readAloud ?? false).toBe(false);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
});

test("Context Wallet: switches, Clear all with Undo, and life stage survives reload", async ({ page }) => {
  await page.goto("/accessibility#context-wallet");
  const wallet = page.locator("#context-wallet");
  await expect(wallet.getByRole("heading", { name: "My information, in my hands" })).toBeVisible();
  await wallet.getByRole("radio", { name: /After a loss/ }).check();
  await expect(page.locator("html")).toHaveAttribute("data-life-stage", "after_loss");
  await wallet.getByRole("switch", { name: "Language" }).uncheck();
  await wallet.getByRole("button", { name: "Clear all" }).click();
  await expect(wallet.getByRole("radio", { name: "Prefer not to say" })).toBeChecked();
  await wallet.getByRole("button", { name: "Undo" }).click();
  await expect(wallet.getByRole("radio", { name: /After a loss/ })).toBeChecked();
  await expect(wallet.getByRole("switch", { name: "Language" })).not.toBeChecked();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-life-stage", "after_loss");
  const stored = await page.evaluate(() => localStorage.getItem("prohor-context-wallet-v1") ?? "");
  expect(stored).not.toMatch(/diary|chat|message/i);
});

test("after a loss, Barta hides baby starters and Jibonrekha hides the movement choice", async ({ page }) => {
  await page.goto("/ask");
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  const starters = page.getByRole("group", { name: "Ways to start" });
  await expect(starters.getByRole("button", { name: "What does exclusive breastfeeding mean?" })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("prohor-context-wallet-v1", JSON.stringify({ lifeStage: "after_loss", pregnancyWeek: null, enabled: { preferred_language: true, pregnancy_week: false, life_stage: false }, lastUsed: {} })));
  await page.reload();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await expect(starters.getByRole("button", { name: "What is postnatal care?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "What does exclusive breastfeeding mean?" })).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/jibonrekha");
  await expect(page.getByRole("button", { name: "ওজন", exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "শিশুর নড়াচড়া" })).toHaveCount(0);
});
