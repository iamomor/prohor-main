import { expect, test, type Page } from "@playwright/test";

// Barta -> Bondhon: no new UI. She lands on the existing "আজ কী সাহায্য
// দরকার?" box with her exact question already written, presses এগিয়ে যান,
// and the normal 5-step "নতুন অনুরোধ" form follows with the question
// still there, through to consent. APIs are mocked; the visual fixture
// is development-only.
async function mockBondhon(page: Page) {
  const envelope = (data: unknown) => JSON.stringify({
    data, requestId: "00000000-0000-4000-8000-0000000000aa", contractVersion: "1",
  });
  await page.route("**/api/care-recipients", (route) => route.fulfill({
    contentType: "application/json",
    body: envelope([{ id: "00000000-0000-4000-8000-0000000000d1", displayName: "Dr. Demo (simulated provider)", providerMode: "simulated" }]),
  }));
  await page.route("**/api/care-records", (route) => route.fulfill({ contentType: "application/json", body: envelope([]) }));
  await page.route("**/api/care-requests*", (route) => route.fulfill({
    contentType: "application/json",
    body: envelope({ items: [], nextCursor: null }),
  }));
  await page.addInitScript(() => {
    sessionStorage.setItem("prohor:barta-doctor-consult-draft",
      JSON.stringify({ question: "আমার জ্বর হয়েছে, কী করব?", at: Date.now() }));
  });
}

test("consult lands on the existing need box, exact question, normal process to consent", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await mockBondhon(page);
  await page.goto("/bondhon-visual-check?entry=barta-consult");
  // Marked section: "আজ কী সাহায্য দরকার?" with her exact question in the box.
  const need = page.locator("section").filter({ has: page.getByRole("heading", { name: /আজ কী সাহায্য দরকার|What do you need today/ }) });
  await expect(need).toBeVisible();
  await expect(need.locator("textarea")).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await expect(page.getByRole("heading", { name: /আমার ডাক্তারকে জিজ্ঞেস করুন|Ask my doctor/ })).toHaveCount(0);
  await need.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  // Existing 5-step form, question still there.
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/নতুন অনুরোধ · ধাপ ১ \/ ৫|New request · step 1 of 5/)).toBeVisible();
  await expect(dialog.locator("textarea").first()).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await expect(dialog.locator("ol[aria-label] li")).toHaveCount(5);
  await dialog.getByRole("radio", { name: /সাক্ষাতের প্রস্তুতি|Prepare for a visit/ }).check();
  await dialog.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  await dialog.getByRole("radio", { name: /Dr\. Demo/ }).check();
  for (let step = 0; step < 3; step++) {
    await dialog.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  }
  const send = dialog.getByRole("button", { name: /অনুমতি দিয়ে পাঠান|Approve and send/ });
  await expect(send).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await expect(send).toBeEnabled();
  expect(errors).toEqual([]);
});

test("consult landing is usable on a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockBondhon(page);
  await page.goto("/bondhon-visual-check?entry=barta-consult");
  const need = page.locator("section").filter({ has: page.getByRole("heading", { name: /আজ কী সাহায্য দরকার|What do you need today/ }) });
  await expect(need.locator("textarea")).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await need.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("textarea").first()).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await expect(dialog.locator("ol[aria-label] li")).toHaveCount(5);
});
