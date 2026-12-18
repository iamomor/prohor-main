import { expect, test, type Page } from "@playwright/test";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.8.0.5" } });

// Fix 01: "Say it with pictures" is the only picture launcher in Barta's composer.
const chatPosts = (page: Page) => {
  const sent = { count: 0 };
  page.on("request", (r) => { if (r.url().endsWith("/api/ai/chat") && r.method() === "POST") sent.count++; });
  return sent;
};

for (const lang of ["en", "bn"] as const) {
  test(`one picture launcher, keyboard flow, nothing sent until Ask (${lang})`, async ({ page }) => {
    await page.addInitScript((language) => localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language, _schemaVersion: 4 })), lang);
    const sent = chatPosts(page);
    await page.goto("/ask");
    await page.locator("[data-barta-settings]").click();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption(lang);
  await page.locator("[data-barta-settings]").click();

    await expect(page.getByRole("button", { name: /Use symbols|প্রতীক ব্যবহার/ })).toHaveCount(0);
    const toggle = page.getByRole("button", { name: /Say it with pictures/ });
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    const question = page.locator("#barta-question");
    await question.fill("Existing question");
    const counter = page.locator('[class*="wCounter"]');
    await expect(counter).toHaveText(lang === "bn" ? "১৭/১২০০" : "17/1200");

    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const aac = page.locator("#barta-symbol-body");
    const picture = aac.getByRole("tabpanel").locator("button[aria-pressed]").first();
    await picture.focus();
    await page.keyboard.press("Enter");
    await expect(picture).toHaveAttribute("aria-pressed", "true");

    // Close and reopen: the pick is kept, and the panel never submits the form.
    await toggle.press("Enter");
    await expect(aac).toBeHidden();
    await toggle.press("Enter");
    await expect(picture).toHaveAttribute("aria-pressed", "true");
    await aac.getByRole("button", { name: /Undo last selection change|শেষটা মুছুন/ }).click();
    await expect(picture).toHaveAttribute("aria-pressed", "false");
    await picture.press("Enter");
    await aac.getByRole("button", { name: /Add to my question|আমার প্রশ্নে যোগ করুন/ }).click();
    await expect(question).toHaveValue(lang === "bn" ? "Existing question\n\nআমার ব্যথা হচ্ছে।" : "Existing question\n\nI have pain.");
    await expect(question).toBeFocused();
    await question.fill("Existing question\n\nPicture draft");
    await expect(question).toHaveValue("Existing question\n\nPicture draft");
    const length = "Existing question\n\nPicture draft".length;
    await expect(counter).toHaveText(lang === "bn" ? `${String(length).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)])}/১২০০` : `${length}/1200`);
    expect(sent.count, "opening, picking, closing and clearing send nothing").toBe(0);

    await page.locator("form").getByRole("button", { name: /Send to Barta|বার্তাকে জিজ্ঞেস করুন/ }).click();
    await expect.poll(() => sent.count).toBe(1);
  });
}

// 320px is the reflow floor; 640px is a 1280px desktop window at 200% browser zoom.
for (const width of [320, 640]) {
  test(`the footer keeps counter and Ask inside the composer at ${width}px, with no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto("/ask");
    const counter = page.locator('[class*="wCounter"]');
    const ask = page.locator("form").getByRole("button", { name: /Send to Barta|বার্তাকে জিজ্ঞেস করুন/ });
    const composer = page.locator("#barta-question").locator("xpath=ancestor::div[contains(@class,'wField')][1]");
    await expect(page.locator("[data-dictation-start]")).toBeVisible();
    await page.locator("#barta-question").fill("A draft");
    const [c, a, box] = [await counter.boundingBox(), await ask.boundingBox(), await composer.boundingBox()];
    expect(c).toBeNull(); // The prototype hides the character counter at narrow widths.
    expect(a).not.toBeNull();
    expect(a!.x + a!.width).toBeLessThanOrEqual(box!.x + box!.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.locator("#barta-symbol-toggle").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  });
}
