import { expect, test } from "@playwright/test";

// Shonket final edition: the First 24 Hours watch (V1), blood donor circle (V3) on urgent cards,
// and the voice emergency phrase. Synthetic names and numbers only. Not covered: a second phone,
// push reminders (none exist), real audio, clinician review of the wording.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("shonket-test-init")) return;
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
    sessionStorage.setItem("shonket-test-init", "1");
  });
});

test("Baby is here starts a 24-hour watch with reviewed signs, a plan and Call 999, all on this phone", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 4, 9, 0));
  await page.goto("/safety");
  await page.getByRole("tab", { name: /What would help/ }).click();
  await page.getByRole("link", { name: "Open the first 24 hours" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The first 24 hours" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Call 999" }).first()).toHaveAttribute("href", "tel:999");
  await expect(page.locator("li:visible").filter({ hasText: "Heavy vaginal bleeding" })).toBeVisible();
  await expect(page.locator("[data-watch-state]")).toHaveAttribute("data-watch-state", "not_started");

  await page.getByRole("button", { name: "Baby is here" }).click();
  await expect(page.locator("[data-watch-state]")).toHaveAttribute("data-watch-state", "first_day");
  await expect(page.getByText("First day: about 24 hours left.")).toBeVisible();
  await page.getByRole("switch", { name: /Remind us to look at the signs/ }).check();
  await expect(page.getByText(/Next look at the signs: 1:00/)).toBeVisible();

  await page.getByLabel("Chosen facility").fill("Synthetic Mother Clinic");
  const drives = page.getByRole("group", { name: "Who drives" });
  await drives.getByLabel("Name").fill("Rahim (synthetic)");
  await drives.getByLabel("Phone (optional)").fill("01700-000000");
  const donor = page.getByRole("group", { name: "Blood donor 1" });
  await donor.getByLabel("Name").fill("Karim (synthetic)");
  await donor.getByLabel("Phone (optional)").fill("not a phone");
  await expect(donor.getByText(/digits only/)).toBeVisible();
  await donor.getByLabel("Phone (optional)").fill("+8801800000000");
  await donor.getByLabel(/Blood group/).selectOption("O+");
  await page.getByRole("button", { name: "Save the plan" }).click();
  await expect(page.getByText("Saved on this phone.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Call Rahim (synthetic)" })).toHaveAttribute("href", "tel:01700000000");
  await expect(page.getByRole("link", { name: "Call Karim (synthetic)" })).toHaveAttribute("href", "tel:+8801800000000");

  await page.clock.setFixedTime(new Date(2026, 11, 5, 15, 0));
  await page.reload();
  await expect(page.locator("[data-watch-state]")).toHaveAttribute("data-watch-state", "second_day");
});

test("saved donors appear on Barta's urgent card as Call links she taps herself", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("prohor-first-24h-v1", JSON.stringify({ birthAt: null, donors: [{ name: "Karim (synthetic)", phone: "+8801800000000", group: "O+" }], checkins: false })));
  await page.goto("/ask");
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "10.5.0.1" });
  await page.getByRole("textbox", { name: "Your question" }).fill("There is heavy bleeding after delivery");
  await page.getByRole("button", { name: "Ask Barta" }).click();
  const urgent = page.locator("[data-urgent]").last();
  await expect(urgent.locator("[data-urgent-helpers]")).toContainText("O+");
  await expect(urgent.getByRole("link", { name: "Call Karim (synthetic)" })).toHaveAttribute("href", "tel:+8801800000000");
});
