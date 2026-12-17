import { expect, test } from "@playwright/test";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "10.8.0.6" } });

test("Barta saves a cited question for Poth only in the same tab", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/ask");
  await page.locator("[data-barta-settings]").click();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await page.locator("[data-barta-settings]").click();
  const question = "What happens at ANC visits?";
  await page.getByRole("textbox", { name: "Your question" }).fill(question);
  await page.getByRole("button", { name: "Send to Barta" }).press("Enter");
  await expect(page.locator('[data-barta-sources]')).toBeVisible();

  const save = page.getByRole("button", { name: "Save question for my doctor" });
  await save.press("Enter");
  await expect(page.getByText("Question saved in this tab.")).toBeVisible();
  await save.press("Enter");
  const review = page.getByRole("link", { name: "Review saved questions in Poth" });
  await expect(review).toHaveAttribute("href", "/poth#poth-visit-questions");
  await review.press("Enter");
  await expect(page).toHaveURL(/\/poth#poth-visit-questions$/, { timeout: 30_000 });

  const saved = page.getByRole("region", { name: /Saved visit questions/ });
  await expect(saved.getByText(question, { exact: true })).toHaveCount(1);
  expect(await saved.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.reload();
  await expect(saved.getByText(question, { exact: true })).toBeVisible();

  const separateTab = await context.newPage();
  await separateTab.goto("/poth?tab=plan");
  await expect(separateTab.getByText(/No questions saved yet/)).toBeVisible();
  await separateTab.close();

  await saved.getByRole("button", { name: /Remove question 1/ }).press("Enter");
  await expect(saved.getByText(question, { exact: true })).toHaveCount(0);
  await expect(saved.getByRole("heading")).toBeFocused();
});

test("Barta offers care links without chat and in existing urgent replies", async ({ page }) => {
  await page.goto("/ask");
  await expect(page.getByRole('link', { name: 'Help without chat', exact: true })).toHaveAttribute('href', '#barta-help');
  await expect(page.locator('#barta-help a[href="/safety"]')).toBeVisible();
  await page.locator("[data-barta-settings]").click();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await page.locator("[data-barta-settings]").click();
  await page.getByRole("textbox", { name: "Your question" }).fill("My baby hasn't moved today");
  await page.getByRole("button", { name: "Send to Barta" }).press("Enter");
  const chat = page.getByRole("region", { name: "Barta conversation" });
  await expect(chat.getByRole("link", { name: "Call 999 in Bangladesh" })).toHaveAttribute("href", "tel:999");
  await expect(chat.getByRole("button", { name: "Save question for my doctor" })).toHaveCount(0);
  await chat.getByRole("link", { name: "Find care" }).press("Enter");
  await expect(page).toHaveURL(/\/poth$/);
});
