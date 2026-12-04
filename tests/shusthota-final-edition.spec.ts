import { expect, test } from "@playwright/test";

// Shusthota final edition, on the public calm page (the signed-in Shusthota page needs Supabase,
// which this test setup does not have): Five minutes for me (V1) and Someone to talk to (F1),
// plus Barta's hand-off from a worried question (V4). No AI anywhere on this path.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("calm-test-init")) return;
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
    sessionStorage.setItem("calm-test-init", "1");
  });
});

test("a quiet moment: she picks one, reads it, closes it; help and 999 sit beside it", async ({ page }) => {
  await page.goto("/safety/calm");
  const five = page.locator("[data-five-minutes]");
  await five.getByRole("button", { name: "Slow breathing" }).click();
  await expect(five.getByRole("heading", { name: "Slow breathing" })).toBeFocused();
  await expect(five).toContainText("These five minutes are only yours.");
  await five.getByRole("button", { name: "Close" }).click();
  await expect(five.getByRole("button", { name: "Quiet reflection (faith-friendly)" })).toBeVisible();
  const sessions = await page.evaluate(() => JSON.parse(localStorage.getItem("prohor-calm-sessions-v1") ?? "[]"));
  expect(sessions).toHaveLength(1);
  const talk = page.locator("[data-talk-to-someone]");
  await expect(talk.getByRole("link", { name: "Emergency 999" })).toHaveAttribute("href", "tel:999");
  await expect(talk.getByRole("link", { name: "Read what can help now" })).toHaveAttribute("href", "/safety/information/perinatal-mental-health");
});

test("Barta's warm opener offers the calm page", async ({ page }) => {
  await page.goto("/ask");
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.4.0.1" });
  await page.getByRole("textbox", { name: "Your question" }).fill("I'm worried, which foods have iron?");
  await page.getByRole("button", { name: "Ask Barta" }).click();
  await page.getByRole("link", { name: "Five minutes for you, and someone to talk to" }).last().click();
  await expect(page).toHaveURL(/\/safety\/calm$/);
});
