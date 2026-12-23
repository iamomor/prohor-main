import { expect, test } from "@playwright/test";

// Bujhi final edition: questions for my doctor go to the visit list in one tap (V2), on the synthetic demo.
// Bangla OCR (F1) is covered by the parser unit test and a local Tesseract check; real phone cameras are not.

test("after checking a value, the doctor questions save to the visit list and show in Poth", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo/bujhi");
  await page.getByRole("button", { name: "⇧ রিপোর্ট দিন" }).click();
  await page.getByRole("button", { name: /নমুনা PDF বাছুন/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /prohor-synthetic-lab-v1.pdf/ })).toBeVisible();
  await page.getByRole("checkbox", { name: /কাল্পনিক.*নমুনা রিপোর্ট/ }).check();
  await page.getByRole("button", { name: /শুরু করুন$/ }).click();
  await page.locator("article#bujhi-glucose").getByRole("button", { name: "বাদ" }).click();
  await page.locator("article#bujhi-hemoglobin").getByRole("button", { name: "ঠিক আছে" }).click();
  await page.getByLabel("যাচাই করা তারিখ").fill("2026-11-18");
  await page.getByRole("radio", { name: /মা/ }).check();
  await page.getByLabel("কোন গর্ভকাল").selectOption("demo-pregnancy-001");
  await page.getByRole("button", { name: "বুঝতে যান" }).click();
  const save = page.locator("[data-save-visit-questions]").first();
  await save.getByRole("button", { name: "প্রশ্নগুলো ভিজিটের তালিকায় রাখুন" }).click();
  await expect(save.getByText("এই ট্যাবে রাখা হয়েছে।")).toBeVisible();
  const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem("prohor-visit-questions") ?? "[]"));
  expect(stored).toHaveLength(2);
  await save.getByRole("link", { name: "প্রশ্নগুলো দেখুন" }).click();
  await expect(page).toHaveURL(/\/poth#poth-visit-questions$/, { timeout: 30_000 });
  await expect(page.getByText(stored[0], { exact: true })).toBeVisible();
});
