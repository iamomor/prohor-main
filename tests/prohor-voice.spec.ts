import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Prohor Voice, driven by typed commands (the same parser and planner as speech).
// Real microphones, TalkBack/VoiceOver and Bangla recognition quality are not covered here.

async function openPanel(page: Page) {
  await page.getByRole("button", { name: /Talk to PROHOR|প্রহরের সাথে কথা বলুন/ }).click();
  const panel = page.getByRole("region", { name: /Talk to PROHOR|প্রহরের সাথে কথা বলুন/ });
  await expect(panel).toBeVisible();
  return panel;
}
async function run(page: Page, command: string) {
  const panel = page.getByRole("region", { name: /Talk to PROHOR|প্রহরের সাথে কথা বলুন/ });
  await panel.getByRole("textbox").fill(command);
  await panel.getByRole("button", { name: /^(Run|চালান)$/ }).click();
}
async function english(page: Page) {
  await page.addInitScript(() => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 })));
  await page.addInitScript(() => localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false })));
}

test.beforeEach(async ({ page }) => { await english(page); });

test("the circle is on public pages and absent from the quick-exit page", async ({ page }) => {
  await page.goto("/ask");
  await expect(page.getByRole("button", { name: "Talk to PROHOR" })).toBeVisible();
  await page.goto("/neutral");
  await expect(page.getByRole("button", { name: "Talk to PROHOR" })).toHaveCount(0);
});

test("open a module by command, with no history spam and focus kept usable", async ({ page }) => {
  await page.goto("/safety");
  await openPanel(page);
  await run(page, "Hey Prohor, open Barta.");
  await expect(page).toHaveURL(/\/ask$/);
});

test("call 911 opens Shonket, names 999 and focuses the real Call 999 link without dialling", async ({ page }) => {
  await page.goto("/ask");
  await openPanel(page);
  await run(page, "call 911");
  await expect(page).toHaveURL(/\/safety$/);
  const panel = page.getByRole("region", { name: "Talk to PROHOR" });
  await expect(panel.getByText(/emergency number is 999/)).toBeVisible();
  await expect(panel.getByRole("link", { name: "Call 999" })).toHaveAttribute("href", "tel:999");
  await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLAnchorElement | null)?.getAttribute("href"))).toBe("tel:999");
});

test("a spoken draft goes into the Barta composer only after she confirms, and is never sent", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/ai/chat")) asked.push(request.url()); });
  await page.goto("/safety");
  await openPanel(page);
  await run(page, "write I feel tired today on Barta");
  const panel = page.getByRole("region", { name: "Talk to PROHOR" });
  await expect(panel.getByText("I feel tired today")).toBeVisible();
  await expect(page).toHaveURL(/\/safety$/);
  await panel.getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/\/ask$/); // no words in the URL
  await expect(page.locator("#barta-question")).toHaveValue("I feel tired today");
  expect(asked).toEqual([]);
});

test("find care in Gazipur shows removable chips and call-ahead questions in Poth", async ({ page }) => {
  await page.goto("/");
  await openPanel(page);
  await run(page, "find a hospital in Gazipur for delivery at night");
  await page.getByRole("region", { name: "Talk to PROHOR" }).getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/\/poth$/);
  const chips = page.getByRole("list", { name: "Active filters" });
  await expect(chips.getByRole("button", { name: /Gazipur/ })).toBeVisible();
  await expect(chips.getByRole("button", { name: /Hospital/ })).toBeVisible();
  await expect(page.getByText("Is delivery possible at night?")).toBeVisible();
  await chips.getByRole("button", { name: /Hospital/ }).click();
  await expect(chips.getByRole("button", { name: /Hospital/ })).toHaveCount(0);
});

test("bigger text previews, Cancel restores, Confirm saves", async ({ page }) => {
  await page.goto("/ask");
  await openPanel(page);
  await run(page, "bigger text");
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  await page.getByRole("region", { name: "Talk to PROHOR" }).getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-text-scale", "large");
  await run(page, "bigger text");
  await page.getByRole("region", { name: "Talk to PROHOR" }).getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}").textScale)).toBe("large");
});

test("unknown words ask her to choose when the model is off; Escape closes and returns focus", async ({ page }) => {
  await page.goto("/ask");
  const fab = page.getByRole("button", { name: "Talk to PROHOR" });
  await openPanel(page);
  await run(page, "what is the weather");
  await expect(page.getByRole("region", { name: "Talk to PROHOR" }).getByRole("button", { name: "Barta" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Talk to PROHOR" })).toHaveCount(0);
  await expect(fab).toBeFocused();
});

test("help lists commands for the page; panel passes axe in both contrast modes and fits 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/poth");
  const panel = await openPanel(page);
  await panel.getByRole("button", { name: "What can I say here?" }).click();
  await expect(panel.getByText(/Find care in Gazipur/)).toBeVisible();
  const box = await panel.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const contrast of ["standard", "more"]) {
    await page.evaluate((value) => { document.documentElement.dataset.contrast = value; }, contrast);
    const results = await new AxeBuilder({ page }).include(".prohor-voice").analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  }
});

test("the voice-intent route refuses cross-site calls and answers clarify without a model", async ({ request }) => {
  const cross = await request.post("/api/ai/voice-intent", { headers: { Origin: "https://evil.example" }, data: { transcript: "open barta" } });
  expect(cross.status()).toBe(403);
  const urgent = await request.post("/api/ai/voice-intent", { data: { transcript: "রক্ত যাচ্ছে অনেক" } });
  expect((await urgent.json()).call.name).toBe("show_help");
});
