import { expect, test } from "@playwright/test";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.8.0.2" } });

// Review step + first-hit route compile in dev/CI need headroom;
// assertions themselves are unchanged.
test.describe.configure({ timeout: 120_000 });

test("Auto changes the reply language per typed turn and remains available in settings", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/ask");
  const composer = page.locator("form").filter({ has: page.locator("#barta-question") });
  await page.locator('[data-barta-settings]').click();
  const language = page.getByLabel(/Answer language|উত্তরের ভাষা/);
  await expect(language).toHaveValue("auto");
  await page.keyboard.press("Escape");
  const draft = composer.locator("#barta-question");
  const originalPlaceholder = await draft.getAttribute("placeholder");
  const submit = composer.getByRole("button", { name: /Review before sending to Barta|বার্তায় পাঠানোর আগে দেখুন/ });
  const send = async (text: string) => {
    await draft.fill(text);
    const pending = page.waitForRequest((request) => request.url().endsWith("/api/ai/chat") && request.method() === "POST");
    await submit.click();
    // Review-before-send (Adapt PDF): nothing is sent until the
    // separate Send in the review dialog, which names the recipient.
    const review = page.getByRole("dialog", { name: /Review your message to Barta|বার্তায় পাঠানোর আগে দেখে নিন/ });
    await expect(review).toContainText(text);
    await expect(review).toContainText(/Recipient: Barta|প্রাপক: বার্তা/);
    await review.getByRole("button", { name: /Send to Barta|বার্তায় পাঠান/ }).click();
    return (await pending).postDataJSON();
  };

  expect(await send("tumi kmn aso")).toMatchObject({ language: "bn" });
  // First chat turn also compiles the route in dev; allow for that.
  await expect(page.getByText("জিজ্ঞেস করার জন্য ধন্যবাদ।", { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(await send("What does exclusive breastfeeding mean?")).toMatchObject({ language: "en" });
  await expect(page.getByText("Exclusive breastfeeding means", { exact: false })).toBeVisible();
  await expect(draft).toHaveAttribute("placeholder", originalPlaceholder ?? "");
  await expect(page.getByText("tumi kmn aso", { exact: true })).toBeVisible();
  await expect(language).toHaveValue("auto");

  expect(await send("amar baby kemne manage korbo")).toMatchObject({ language: "bn" });
  await expect(page.getByText("বাচ্চার বয়স কত?", { exact: false })).toBeVisible();
  await page.getByRole("region", { name: "একটি বাক্য বা প্রশ্ন বেছে নিন" })
    .getByRole("button", { name: "শিশুর নিরাপদ ঘুমের জায়গা কীভাবে তৈরি করব?" }).press("Enter");
  // A chip tap sends nothing by itself: it opens the same review dialog.
  const chipReview = page.getByRole("dialog", { name: /Review your message to Barta|বার্তায় পাঠানোর আগে দেখে নিন/ });
  await expect(chipReview).toContainText("শিশুর নিরাপদ ঘুমের জায়গা কীভাবে তৈরি করব?");
  await chipReview.getByRole("button", { name: /Send to Barta|বার্তায় পাঠান/ }).click();
  await expect(page.getByText("চিত করে শক্ত ও সমতল গদিতে", { exact: false }).first()).toBeVisible();
  await expect(draft).toHaveValue("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
