import { expect, test, type Page } from "@playwright/test";

// Direct send: পাঠান / Send sends the composer text straight to Barta,
// with no review dialog in between.
async function sendDirect(page: Page, input: ReturnType<Page["locator"]>, text: string) {
  await input.fill(text);
  await page.getByRole("button", { name: /Send to Barta|বার্তায় পাঠান/ }).click();
  await expect(page.getByRole("dialog", { name: /Review your message to Barta|বার্তায় পাঠানোর আগে দেখে নিন/ })).toHaveCount(0);
}

// First-hit route compile in dev/CI needs headroom;
// assertions themselves are unchanged.
test.describe.configure({ timeout: 120_000 });

test("regional movement stays urgent and a vaccination follow-up resumes its subject", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator("textarea:visible").first();
  await sendDirect(page, input, "পেটের বাইচ্চাডা আইজ সকাল থাইকা লড়ে না");
  await expect(page.locator("[data-urgent]").last()).toContainText(/অপেক্ষা করবেন না/u, { timeout: 30_000 });
  await page.getByRole("button", { name: /New conversation|নতুন কথা/ }).click();
  await sendDirect(page, input, "নবজাতকের টিকা কবে দেব? টিকার পর জ্বর হলে কী করব?");
  await expect(page.getByText(/টিকার নির্দিষ্ট সময়সূচি/u).first()).toBeVisible();
  await sendDirect(page, input, "কোনোটাই নেই");
  await expect(page.getByText("আগের মূল প্রশ্নে ফিরে এলাম।", { exact: true })).toBeVisible();
  await expect(page.locator("[data-urgent]")).toHaveCount(0);
});

test("a corrected week stays in context when the mother reports regular pain", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator("textarea:visible").first();
  for (const question of ["আসসালামু আলাইকুম, আমার ৩২ সপ্তাহ চলছে", "না, ৩৩ সপ্তাহ", "৮ মিনিট পরপর পেটে টান ধরছে"]) {
    await sendDirect(page, input, question);
    if (question.startsWith("আসসালামু")) await expect(page.getByText(/ওয়ালাইকুম আসসালাম/u).first()).toBeVisible();
    if (question.startsWith("না")) await expect(page.getByText(/ঠিক আছে, আপনার ৩৩ সপ্তাহ/u)).toBeVisible();
  }
  const urgent = page.locator("[data-urgent]").last();
  await expect(urgent).toContainText(/৩৩ সপ্তাহ/u);
  await expect(urgent.locator('a[href="tel:999"]')).toBeVisible();
});

test("a mother can ask about feeding after reporting breast pain and fever", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator("textarea:visible").first();
  await sendDirect(page, input, "আপা, এক স্তন লাল, গরম, ব্যথা, জ্বর ১০১।");
  await expect(page.getByText("আজই চিকিৎসকের", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  await sendDirect(page, input, "দুধ খাওয়াবো নাকি বন্ধ করবো?");
  await expect(page.getByText("আগের স্তনের ব্যথা ও জ্বরের", { exact: false })).toBeVisible();
  await expect(page.locator("[data-barta-sources]")).toHaveCount(0);
});

test("mixed symptoms take priority, follow-up keeps one call action and a new chat resets", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator("textarea:visible").first();
  const urgent = page.locator("[data-urgent]");
  await sendDirect(page, input, "আমার পেট ব্যথা হয়, আমার বাচ্চা লড়ছে না");
  await expect(urgent).toHaveCount(1, { timeout: 30_000 });
  await sendDirect(page, input, "তাহলে কাল পর্যন্ত অপেক্ষা করব?");
  await expect(urgent).toHaveCount(2);
  await expect(urgent.last()).toContainText(/অপেক্ষা করবেন না|Do not wait/i);
  await expect(urgent.locator('a[href="tel:999"]')).toHaveCount(1);
  await page.getByRole("button", { name: /New conversation|নতুন কথা/ }).click();
  await expect(urgent).toHaveCount(0);
  await sendDirect(page, input, "বাচ্চাকে শুধু বুকের দুধ কত মাস খাওয়াব?");
  await expect(page.locator("[data-barta-sources]")).toHaveCount(1);
  await sendDirect(page, input, "তাহলে ছয় মাস পরে কী দেব?");
  await expect(page.locator("[data-barta-sources]")).toHaveCount(2);
  await expect(urgent).toHaveCount(0);
});
