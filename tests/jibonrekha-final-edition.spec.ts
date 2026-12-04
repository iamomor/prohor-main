import { expect, test, type Page } from "@playwright/test";
import { initialLifeline, LIFELINE_KEY } from "../src/features/jibonrekha/lifeline-demo";

// Jibonrekha final edition on the synthetic demo: Weekly letter (V1), Letters to my baby (V2),
// the 40-day programme after "Baby is here" (V3) and the visit-ready check (V5).
// Not covered: real audio voices, phones, clinician review of sizes and wording.

const today = (page: Page) => page.goto("/demo/jibonrekha");

test("Today shows Apa's weekly letter for the demo week, with a Listen button, written by rules", async ({ page }) => {
  await today(page);
  const letter = page.locator("[data-weekly-letter]");
  await expect(letter.getByRole("heading", { name: "আপার চিঠি" })).toBeVisible();
  await expect(letter).toContainText("আপা লিখছি।");
  await expect(letter).toContainText("নিয়মে লেখা, এআই নয়।");
  await expect(letter.getByRole("button", { name: /চিঠিটি শুনুন/ })).toBeVisible();
});

test("letters to my baby stay sealed until she opens them, and survive a reload", async ({ page }) => {
  await today(page);
  const letters = page.locator("[data-baby-letters]");
  await letters.getByRole("textbox", { name: "চিঠি" }).fill("আজ রান্না করার সময় তুমি প্রথম লাথি দিলে।");
  await letters.getByLabel(/কবে খুলবেন/).fill("2030-01-01");
  await letters.getByRole("button", { name: "খামে রাখুন" }).click();
  await expect(letters.getByText("চিঠিটি বন্ধ খামে রাখা হলো।", { exact: false })).toBeVisible();
  await expect(letters.getByText("আজ রান্না করার সময়")).toHaveCount(0);
  await page.reload();
  await letters.getByRole("button", { name: "দিন আসার আগেই খুলুন" }).click();
  await expect(letters.getByText("আজ রান্না করার সময় তুমি প্রথম লাথি দিলে।")).toBeVisible();
});

test("Baby is here turns Today into the 40-day programme, shared with Shonket, and can be undone", async ({ page }) => {
  await today(page);
  await page.getByRole("button", { name: /শিশু জন্মেছে/ }).click();
  const forty = page.locator("[data-forty-days]");
  await expect(forty.getByRole("heading", { name: /চল্লিশ দিনের যত্ন · দিন ১/ })).toBeVisible();
  await expect(forty.locator('[data-contact-state="now"]')).toContainText("প্রথম ২৪ ঘণ্টা");
  await expect(page.locator("[data-weekly-letter]")).toHaveCount(0);
  await page.goto("/safety/first-24-hours");
  await expect(page.locator("[data-watch-state]")).toHaveAttribute("data-watch-state", "first_day");
  await today(page);
  await expect(page.locator("[data-forty-days]")).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("prohor-first-24h-v1"));
  await today(page);
  await page.getByRole("button", { name: /শিশু জন্মেছে/ }).click();
  await page.getByRole("button", { name: "ভুল করে চাপলে ফিরিয়ে নিন" }).click();
  await expect(page.locator("[data-weekly-letter]")).toBeVisible();
});

test("after a loss no letter, no baby letters and no Baby is here button appear", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("prohor-context-wallet-v1", JSON.stringify({ lifeStage: "after_loss", pregnancyWeek: null, enabled: { preferred_language: true, pregnancy_week: false, life_stage: false }, lastUsed: {} })));
  await today(page);
  await expect(page.getByRole("heading", { name: "পরবর্তী ভিজিট" }).first()).toBeVisible();
  await expect(page.locator("[data-weekly-letter], [data-baby-letters], [data-forty-days]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /শিশু জন্মেছে/ })).toHaveCount(0);
});

test("the day before a check-up, a score-free ready check appears and remembers her ticks", async ({ page }) => {
  await today(page);
  await expect(page.locator("[data-visit-ready]")).toHaveCount(0);
  await page.evaluate(([key, state]) => localStorage.setItem(key, JSON.stringify(state)), [LIFELINE_KEY, { ...initialLifeline, nextVisit: { ...initialLifeline.nextVisit!, date: "2026-11-20" } }] as const);
  await page.reload();
  const ready = page.locator("[data-visit-ready]");
  await ready.getByRole("checkbox", { name: "মায়ের কার্ড" }).check();
  await page.reload();
  await expect(ready.getByRole("checkbox", { name: "মায়ের কার্ড" })).toBeChecked();
  await expect(ready).not.toContainText(/%|score|স্কোর/);
});
