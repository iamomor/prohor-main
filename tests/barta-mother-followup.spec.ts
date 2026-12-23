import { expect, test } from "@playwright/test";

test("regional movement stays urgent and a vaccination follow-up resumes its subject", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator("textarea:visible").first();
  const send = page.getByRole("button", { name: /Send to Barta|পাঠান · বার্তাকে/ });
  await input.fill("পেটের বাইচ্চাডা আইজ সকাল থাইকা লড়ে না");
  await send.press("Enter");
  await expect(page.locator("[data-urgent]").last()).toContainText(/অপেক্ষা করবেন না/u);
  await page.getByRole("button", { name: /New conversation|নতুন কথা/ }).click();
  await input.fill("নবজাতকের টিকা কবে দেব? টিকার পর জ্বর হলে কী করব?");
  await send.click();
  await expect(page.getByText(/টিকার নির্দিষ্ট সময়সূচি/u).first()).toBeVisible();
  await input.fill("কোনোটাই নেই");
  await send.click();
  await expect(page.getByText("আগের মূল প্রশ্নে ফিরে এলাম।", { exact: true })).toBeVisible();
  await expect(page.locator("[data-urgent]")).toHaveCount(0);
});

test("a corrected week stays in context when the mother reports regular pain", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator("textarea:visible").first();
  const send = page.getByRole("button", { name: /Send to Barta|পাঠান · বার্তাকে/ });
  for (const question of ["আসসালামু আলাইকুম, আমার ৩২ সপ্তাহ চলছে", "না, ৩৩ সপ্তাহ", "৮ মিনিট পরপর পেটে টান ধরছে"]) {
    await input.fill(question);
    await send.click();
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
  const send = page.getByRole("button", { name: /Send to Barta|পাঠান · বার্তাকে/ });
  await input.fill("আপা, এক স্তন লাল, গরম, ব্যথা, জ্বর ১০১।");
  await send.click();
  await expect(page.getByText("আজই চিকিৎসকের", { exact: false }).first()).toBeVisible();
  await input.fill("দুধ খাওয়াবো নাকি বন্ধ করবো?");
  await send.click();
  await expect(page.getByText("আগের স্তনের ব্যথা ও জ্বরের", { exact: false })).toBeVisible();
  await expect(page.locator("[data-barta-sources]")).toHaveCount(0);
});

test("mixed symptoms take priority, follow-up keeps one call action and a new chat resets", async ({ page }) => {
  await page.goto("/ask");
  const input = page.locator("textarea:visible").first();
  const send = page.getByRole("button", { name: /Send to Barta|পাঠান · বার্তাকে/ });
  const urgent = page.locator("[data-urgent]");
  await input.fill("আমার পেট ব্যথা হয়, আমার বাচ্চা লড়ছে না");
  await send.click();
  await expect(urgent).toHaveCount(1, { timeout: 15000 });
  await input.fill("তাহলে কাল পর্যন্ত অপেক্ষা করব?");
  await send.click();
  await expect(urgent).toHaveCount(2);
  await expect(urgent.last()).toContainText(/অপেক্ষা করবেন না|Do not wait/i);
  await expect(urgent.locator('a[href="tel:999"]')).toHaveCount(1);
  await page.getByRole("button", { name: /New conversation|নতুন কথা/ }).click();
  await expect(urgent).toHaveCount(0);
  await input.fill("বাচ্চাকে শুধু বুকের দুধ কত মাস খাওয়াব?");
  await send.click();
  await expect(page.locator("[data-barta-sources]")).toHaveCount(1);
  await input.fill("তাহলে ছয় মাস পরে কী দেব?");
  await send.click();
  await expect(page.locator("[data-barta-sources]")).toHaveCount(2);
  await expect(urgent).toHaveCount(0);
});
