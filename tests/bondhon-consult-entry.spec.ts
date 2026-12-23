import { expect, test, type Page } from "@playwright/test";

async function mockBondhon(page: Page) {
  const envelope = (data: unknown) => JSON.stringify({
    data, requestId: "00000000-0000-4000-8000-0000000000aa", contractVersion: "1",
  });
  await page.route("**/api/care-recipients?workflow=barta", (route) => route.fulfill({
    contentType: "application/json",
    body: envelope([{ id: "00000000-0000-4000-8000-0000000000d1", displayName: "Dr. Demo (simulated provider)", canReceiveRecords: true, providerMode: "simulated" },
      { id: "00000000-0000-4000-8000-0000000000d2", displayName: "CHW", providerMode: "simulated", canReceiveRecords: false }]),
  }));
  await page.route("**/api/care-records", (route) => route.fulfill({ contentType: "application/json", body: envelope([]) }));
  await page.route("**/api/care-requests*", (route) => route.fulfill({
    contentType: "application/json",
    body: envelope({ items: [], nextCursor: null }),
  }));
  await page.addInitScript(() => {
    sessionStorage.setItem("prohor:barta-doctor-consult-draft",
      JSON.stringify({ account: "00000000-0000-4000-8000-000000000001", question: "আমার জ্বর হয়েছে, কী করব?", at: Date.now() }));
  });
}

test("consult opens with the exact question, doctor-only audience and explicit consent", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await mockBondhon(page);
  await page.goto("/bondhon-visual-check?entry=barta-consult");
  const composer = page.getByRole("region", { name: /আজ কী সাহায্য দরকার|What do you need today/ });
  await expect(composer.getByRole("textbox")).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await composer.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/নতুন অনুরোধ · ধাপ ১ \/ ৫|New request · step 1 of 5/)).toBeVisible();
  await expect(dialog.locator("textarea").first()).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await expect(dialog.locator("ol[aria-label] li")).toHaveCount(5);
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await dialog.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  await expect(dialog.getByRole("radio")).toHaveCount(1);
  await dialog.getByRole("radio", { name: /Dr\. Demo/ }).check();
  for (let step = 0; step < 3; step++) {
    await dialog.getByRole("button", { name: /এগিয়ে যান|Continue|পাঠানোর আগে দেখুন|Review before sending/ }).click();
  }
  const send = dialog.getByRole("button", { name: /অনুমতি দিয়ে পাঠান|Approve and send/ });
  await expect(send).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await expect(send).toBeEnabled();
  const sent = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/api/care-requests"));
  await send.press("Enter");
  expect((await sent).postDataJSON()).toMatchObject({
    message: "আমার জ্বর হয়েছে, কী করব?", reviewConfirmed: true, consentGrantIds: [],
    coordination: { consult: true, allowReplies: true, records: [] },
  });
  expect(errors).toEqual([]);
});

test("consult landing is usable on a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockBondhon(page);
  await page.goto("/bondhon-visual-check?entry=barta-consult");
  const composer = page.getByRole("region", { name: /আজ কী সাহায্য দরকার|What do you need today/ });
  await expect(composer.getByRole("textbox")).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await composer.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("textarea").first()).toHaveValue("আমার জ্বর হয়েছে, কী করব?");
  await expect(dialog.locator("ol[aria-label] li")).toHaveCount(5);
});
