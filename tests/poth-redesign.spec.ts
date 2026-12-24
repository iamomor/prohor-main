import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const place = (id: string, name: string) => ({
  id: "dghs/" + id, name, nameBn: null, kind: "hospital", source: "registry",
  sourceUrl: "https://hrm.dghs.gov.bd/public/facility-registry/facilities/" + id + "/profile",
  reviewedOn: "2026-12-10", division: "Dhaka", district: "Gazipur", area: "Gazipur",
  phone: null, email: null, website: null, hours: null, lat: null, lon: null,
  accessibility: { wheelchair: "unknown", accessibleToilet: "unknown", hearingLoop: "unknown" },
});
const places = Array.from({ length: 7 }, (_, index) => place(String(index + 1), "Synthetic Hospital " + (index + 1)));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("prohor-access-preferences-v1")) {
      localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
    }
  });
  await page.route("**/api/poth/facilities?**", route => {
    const params = new URL(route.request().url()).searchParams;
    const id = params.get("id");
    return id ? route.fulfill({ json: { place: places.find(place => place.id === id) } })
      : route.fulfill({ json: { places, total: places.length, page: 1, pageSize: 20, pages: 1, registryCount: places.length, communityCount: 0, unmappedDistrictCount: 0 } });
  });
  await page.route("**/api/poth/nearby?**", route => route.fulfill({ json: { places: [], truncated: false, source: "openstreetmap-unverified", cached: true, dataMode: "saved-snapshot", retrievedAt: null } }));
  await page.route("**/api/poth/access-evidence?**", route => route.fulfill({ json: { claims: [] } }));
});

test("keyboard search, shortlist, role, preparation, emergency, and reload", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/poth");
  const search = page.getByRole("searchbox", { name: "Search for care" });
  await search.fill("find a hospital in Gazipur");
  await search.press("Enter");
  await expect(page).toHaveURL(/area=Gazipur/);
  await expect(search).toBeFocused();
  await expect(page.locator("#poth-directory-title")).toHaveText("7 places shown");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Synthetic Hospital 1", exact: true }) });
  await card.getByRole("button", { name: "Save place" }).press("Enter");
  await page.getByRole("link", { name: "Choose (1)" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Choose a place" })).toBeFocused();
  const detailTrigger = page.getByRole("button", { name: "Details & preparation" });
  await detailTrigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Synthetic Hospital 1" });
  await expect(dialog.getByRole("heading", { name: "Synthetic Hospital 1" })).toBeFocused();
  await expect(dialog.getByText(/Unknown|জানা নেই/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(detailTrigger).toBeFocused();
  await page.getByRole("button", { name: "Next visit", exact: true }).press("Enter");
  await page.getByRole("link", { name: /Prepare \(/ }).press("Enter");
  await expect(page.locator("#poth-plan-places")).toContainText("Synthetic Hospital 1");
  await page.getByRole("checkbox", { name: "Confirm the service and any referral needed." }).press("Space");
  await page.getByRole("button", { name: "Save in this tab" }).press("Enter");
  const emergency = page.getByRole("button", { name: "Emergency", exact: true });
  await emergency.press("Enter");
  await expect(page.getByRole("link", { name: "Call 999", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(emergency).toBeFocused();
  await page.reload();
  await expect(page.locator("#poth-plan-places")).toContainText("Synthetic Hospital 1");
  await expect(page.getByRole("checkbox", { name: "Confirm the service and any referral needed." })).toBeChecked();
  expect(await page.locator("body").evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test("shortlist limit is visible, malformed saved data recovers, and URL details are shareable", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("malformed-test")) {
      localStorage.setItem("prohor-poth-plan-v1", "{");
      sessionStorage.setItem("malformed-test", "1");
    }
  });
  await page.goto("/poth?place=dghs%2F1");
  await expect(page.getByRole("dialog", { name: "Synthetic Hospital 1" })).toBeVisible();
  await page.keyboard.press("Escape");
  for (let index = 0; index < 7; index++) await page.locator("#poth-facility-cards li").nth(index).getByRole("button", { name: "Save place" }).click();
  await expect(page.getByText("You can save up to 6 places. Remove a place to make room.", { exact: true }).last()).toBeVisible();
  await page.getByRole("link", { name: "Choose (6)" }).click();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Where do you need to go?" })).toBeVisible();
});

test("GPS permission denial leaves directory results and area selection available", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_success, failure) => failure?.({ code: 1, message: "Denied" } as GeolocationPositionError);
  });
  await page.goto("/poth");
  await page.getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByRole("button", { name: "Choose area" })).toBeFocused();
  await expect(page.locator("#poth-directory-title")).toHaveText("7 places shown");
});

test("a live map refresh does not authorize forwarding a different search point", async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = success => success({ coords: { latitude: 23.9, longitude: 90.4 } } as GeolocationPosition);
  });
  const live = page.waitForRequest(request => request.url().includes("/api/poth/nearby?") && new URL(request.url()).searchParams.get("mode") === "live");
  await page.goto("/poth");
  await page.getByRole("button", { name: "Refresh nearby map records" }).click();
  await live;
  const relocated = page.waitForRequest(request => request.url().includes("/api/poth/nearby?") && new URL(request.url()).searchParams.get("lat") === "23.9");
  await page.getByRole("button", { name: "Use my location" }).click();
  expect(new URL((await relocated).url()).searchParams.get("mode")).toBe("snapshot");
  await expect(page).not.toHaveURL(/23\.9/);
});

test("plan Print or PDF downloads a real PDF file", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("prohor-poth-emergency-contact-v1", JSON.stringify({ name: "Synthetic Trusted Contact", phone: "01234567890", address: "" }));
  });
  await page.goto("/poth?tab=plan");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#poth-sos")).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  const print = page.getByRole("button", { name: "Print or PDF" });
  // The button downloads a PDF directly (no print dialog, which hung live).
  // Page content is rendered as an image so Bangla shaping is preserved,
  // so assert the file itself: name, PDF header and non-trivial size.
  // Emergency-contact inclusion still follows the existing opt-in checkbox
  // through the same summary lines the copy action uses.
  const firstDownload = page.waitForEvent("download");
  await print.click();
  const first = await firstDownload;
  expect(first.suggestedFilename()).toBe("poth-visit-plan.pdf");
  const firstPath = await first.path();
  expect(firstPath).toBeTruthy();
  const { readFile } = await import("node:fs/promises");
  const firstBytes = await readFile(firstPath as string);
  expect(firstBytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(firstBytes.length).toBeGreaterThan(1000);
  await expect(page.getByRole("status").filter({ hasText: "PDF downloaded" })).toBeVisible();
  await page.getByRole("checkbox", { name: /Include emergency contact in print and copy/ }).check();
  const secondDownload = page.waitForEvent("download");
  await print.click();
  const second = await secondDownload;
  expect(second.suggestedFilename()).toBe("poth-visit-plan.pdf");
});

test("Poth passes axe on Find and Emergency", async ({ page }) => {
  await page.goto("/poth");
  await expect(page.locator("#poth-directory-title")).toHaveText("7 places shown");
  let scan = await new AxeBuilder({ page }).include("#poth-main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
  await page.getByRole("button", { name: "Emergency", exact: true }).click();
  scan = await new AxeBuilder({ page }).include("dialog[open]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(scan.violations).toEqual([]);
});
