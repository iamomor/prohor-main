import { expect, test } from "@playwright/test";

// Poth final edition: what we don't know yet (V4), ask before the night comes (V1) with
// "told by phone on" dates, and "where I'll give birth" shared with Shonket's First 24 Hours.
// Directory data is the committed public snapshot; nothing is sent anywhere.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("poth-test-init")) return;
    localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
    sessionStorage.setItem("poth-test-init", "1");
  });
});

test("a card lists what is unknown, keeps her phone notes with a date, and sets her birth place", async ({ page }) => {
  await page.goto("/poth");
  const card = page.locator("#poth-facility-cards article").first();
  const name = (await card.getByRole("heading", { level: 3 }).textContent())!.trim();
  await card.getByText("Details, access & source").click();
  const ready = card.locator("[data-birth-ready]");
  await expect(ready.locator("[data-unknown-count]")).toContainText(/We don't know \d+ things about this place yet|holds every basic fact/);
  const night = ready.getByLabel("Is delivery possible at night?");
  await night.fill("Yes, 24 hours (synthetic note)");
  await night.blur();
  await expect(ready.locator("[data-told-on]")).toContainText(/Told by phone on \d{4}-\d{2}-\d{2}/);
  await ready.getByRole("button", { name: "Where I'll give birth" }).click();
  await expect(ready.getByRole("button", { name: /Where I'll give birth ✓/ })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.locator("#poth-facility-cards article").first().getByText("Details, access & source").click();
  await expect(page.locator("#poth-facility-cards article").first().getByLabel("Is delivery possible at night?")).toHaveValue("Yes, 24 hours (synthetic note)");
  await page.goto("/safety/first-24-hours");
  await expect(page.getByText(name, { exact: true })).toBeVisible();
});
