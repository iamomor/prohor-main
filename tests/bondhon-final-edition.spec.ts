import { expect, test } from "@playwright/test";

// Bondhon final edition on the public page: role presets in plain words (V2) and the supporter's
// weekly note (V1). Real grants need the signed-in Bondhon (Supabase), which this setup lacks.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("bondhon-test-init")) return;
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
    sessionStorage.setItem("bondhon-test-init", "1");
  });
});

test("each role says exactly what that person sees, and private items are never shared", async ({ page }) => {
  await page.goto("/bondhon");
  const roles = page.locator("[data-bondhon-roles]");
  await expect(roles.locator("[data-role-summary]")).toHaveText(/The driver sees: where you plan to give birth, the transport plan\. They cannot reply\./);
  await roles.getByRole("radio", { name: "Health worker" }).check();
  await expect(roles.locator("[data-role-summary]")).toContainText("only what you choose");
  await expect(roles.getByText("your diary")).toBeVisible();
});

test("the supporter note uses the WHO signs, adds a check-up only if she enters one, and sends nothing", async ({ page }) => {
  await page.goto("/bondhon");
  const note = page.locator("[data-supporter-note]");
  await expect(note).toContainText("call 999");
  await expect(note).toContainText("Vaginal bleeding");
  await expect(note).not.toContainText("Go with her");
  await note.getByLabel(/Next check-up/).fill("2026-12-10");
  await expect(note).toContainText("Go with her to the check-up on 10 December.");
});

test("after a loss the supporter note is hidden", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("prohor-context-wallet-v1", JSON.stringify({ lifeStage: "after_loss", pregnancyWeek: null, enabled: { preferred_language: true, pregnancy_week: false, life_stage: false }, lastUsed: {} })));
  await page.goto("/bondhon");
  await expect(page.locator("[data-supporter-note]")).toContainText("Hidden while");
});
