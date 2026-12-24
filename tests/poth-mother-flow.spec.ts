import { expect, test } from "@playwright/test";

// Mother's main Poth flow, signed out, with the three Poth APIs mocked the
// same way as tests/poth-redesign.spec.ts. No credentials anywhere: the
// signed-in role navigation is skipped with a reason at the bottom.
// The facilities mock mirrors the server contract (name search, Bangla and
// Latin digits matching each other, access filter); the server-side digit
// and access rules themselves are unit-tested in tests/unit.

const place = (id: string, name: string) => ({
  id: "dghs/" + id, name, nameBn: null, kind: "hospital", source: "registry",
  sourceUrl: "https://hrm.dghs.gov.bd/public/facility-registry/facilities/" + id + "/profile",
  reviewedOn: "2026-12-10", division: "Dhaka", district: "Gazipur", area: "Gazipur",
  phone: null, email: null, website: null, hours: null, lat: null, lon: null,
  accessibility: { wheelchair: "unknown", accessibleToilet: "unknown", hearingLoop: "unknown" },
});
const places = [
  ...Array.from({ length: 6 }, (_, index) => place(String(index + 1), "Synthetic Hospital " + (index + 1))),
  place("7", "Synthetic 250-bed Hospital"),
];
// A nearby community-map place whose OSM tags report wheelchair access.
const nearbyPlace = {
  id: "node/9001", name: "Synthetic Nearby Clinic", nameBn: null, kind: "clinic",
  lat: 23.81, lon: 90.41, distanceKm: 0.4,
  osmUrl: "https://www.openstreetmap.org/node/9001",
  address: "Gazipur", phone: null, website: null, hours: null,
  emergencyTagged: false, locationPrecision: "mapped-point",
  accessibility: { wheelchair: "reported_available", accessibleToilet: "unknown", hearingLoop: "unknown" },
};
const latinDigits = (value: string) =>
  value.replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit))).toLowerCase();

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("prohor-access-preferences-v1")) {
      localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
    }
  });
  await page.route("**/api/poth/facilities?**", route => {
    const params = new URL(route.request().url()).searchParams;
    const id = params.get("id");
    if (id) return route.fulfill({ json: { place: places.find(item => item.id === id) } });
    const tokens = latinDigits(params.get("q") ?? "").split(/\s+/).filter(Boolean);
    const access = (params.get("access") ?? "").split(",").filter(Boolean);
    const matched = places.filter(item =>
      tokens.every(token => latinDigits(item.name).includes(token)) &&
      access.every(key => ["reported_available", "reported_limited"]
        .includes(item.accessibility[key as keyof typeof item.accessibility])));
    return route.fulfill({ json: {
      places: matched, total: matched.length, page: 1, pageSize: 20, pages: 1,
      registryCount: places.length, communityCount: 0, unmappedDistrictCount: 0,
      ...(access.length && matched.length === 0 ? { notice: {
        code: "no-reported-access-data",
        en: "No place matching these filters has reported information for this access need yet.",
        bn: "এই ফিল্টারে মেলা কোনো জায়গার জন্যই এই প্রবেশ-সুবিধার তথ্য এখনো জানা নেই।",
      } } : {}),
    } });
  });
  await page.route("**/api/poth/nearby?**", route => route.fulfill({ json: {
    places: [nearbyPlace], truncated: false, source: "openstreetmap-unverified",
    cached: true, dataMode: "saved-snapshot", retrievedAt: null,
  } }));
  await page.route("**/api/poth/access-evidence?**", route => route.fulfill({ json: { claims: [] } }));
});

test("public /poth opens signed out with Find, Choose and Prepare tabs", async ({ page }) => {
  await page.goto("/poth");
  await expect(page.getByRole("heading", { name: "Where do you need to go?" })).toBeVisible();
  await expect(page.locator("#poth-directory-title")).toHaveText("8 places shown");
  const nav = page.getByRole("navigation", { name: "Poth sections" });
  await expect(nav.getByRole("link", { name: /Find/ })).toHaveAttribute("aria-current", "page");
  // No role note and no login wall for a signed-out mother.
  await expect(page.getByText(/signed in as a supporter|signed in as a doctor/)).toHaveCount(0);

  await nav.getByRole("link", { name: /Choose/ }).click();
  await expect(page).toHaveURL(/tab=choose/);
  await expect(page.getByRole("heading", { name: "Choose a place" })).toBeVisible();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();
  await page.getByRole("link", { name: "Find care" }).click();
  await expect(page.getByRole("heading", { name: "Where do you need to go?" })).toBeVisible();

  await nav.getByRole("link", { name: /Prepare/ }).click();
  await expect(page).toHaveURL(/tab=plan/);
  await expect(page.getByRole("heading", { name: "Prepare your visit" })).toBeVisible();
  await nav.getByRole("link", { name: /Find/ }).click();
  await expect(page.locator("#poth-directory-title")).toHaveText("8 places shown");
});

test("search narrows the list and an empty result recovers", async ({ page }) => {
  await page.goto("/poth");
  const search = page.getByRole("searchbox", { name: "Search for care" });
  await search.fill("Synthetic Hospital 2");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Synthetic Hospital 2", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Synthetic Hospital 3", exact: true })).toHaveCount(0);

  await search.fill("nonsensexyz");
  await search.press("Enter");
  await expect(page.getByText("No places match this search.")).toBeVisible();
  await page.getByRole("button", { name: "Search all areas" }).click();
  await expect(page.locator("#poth-directory-title")).toHaveText("8 places shown");
});

test("Bangla digits search and Bangla counts", async ({ page }) => {
  await page.goto("/poth");
  const search = page.getByRole("searchbox", { name: "Search for care" });
  await search.fill("২৫০");
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: "Synthetic 250-bed Hospital", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "বাংলা", exact: true }).click();
  await expect(page.locator("#poth-directory-title")).toContainText(/[০-৯]/);
  await expect(page.getByRole("navigation", { name: "পথের অংশ" })).toBeVisible();
});

test("sparse access data is explained once, and a reported OSM tag matches the need", async ({ page }) => {
  await page.goto("/poth");
  await expect(page.locator("#poth-directory-title")).toHaveText("8 places shown");
  // One calm list-level note, not a warning on every card.
  await expect(page.getByText(/Verified access information is still limited/)).toHaveCount(1);
  await expect(page.getByText(/phone the place to confirm before you go/)).toBeVisible();

  const stepFree = page.getByRole("checkbox", { name: "Step-free or wheelchair access" });
  await stepFree.click();
  await expect(stepFree).toHaveAttribute("aria-checked", "true");
  const nearby = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Synthetic Nearby Clinic", exact: true }),
  });
  await expect(nearby).toBeVisible();
  await expect(nearby.getByText(/Matches your need · reported, not verified/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Synthetic Hospital 1", exact: true })).toHaveCount(0);
});

test("read aloud without a matching voice offers large text and copy, never a dead button", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await page.addInitScript(() => {
    // A device with no voices at all (common for Bangla): discovery settles
    // empty, and a late voiceschanged must still be able to revive speech.
    const synthesis = {
      getVoices: () => [], speaking: false, paused: false,
      speak: () => {}, cancel: () => {}, pause: () => {}, resume: () => {},
      addEventListener: () => {}, removeEventListener: () => {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: synthesis, configurable: true });
  });
  await page.goto("/poth");
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Synthetic Hospital 1", exact: true }),
  });
  const listen = card.getByRole("button", { name: "Read aloud" });
  await expect(listen).toBeVisible();
  await expect(listen).toBeEnabled();
  await listen.click();
  await expect(card.getByText("Read it in large text")).toBeVisible();
  await expect(card.getByText(/no voice for this language|Voices are still loading/)).toBeVisible();
  const copy = card.getByRole("button", { name: "Copy the text" });
  await expect(copy).toBeVisible();
  await copy.click();
  await expect(card.getByText(/Copied\.|Copy did not work\./)).toBeVisible();
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card.getByText("Read it in large text")).toHaveCount(0);
});

test.skip("signed-in role navigation (mother/supporter/provider)", async () => {
  // Needs a real signed-in session per role; credentials are never put in
  // tests. Cover manually or with a seeded test account in CI secrets:
  // /app/poth (mother), supporter note + /supporter, provider note +
  // /account/poth/review, and that a mother's private plan stays private.
});
