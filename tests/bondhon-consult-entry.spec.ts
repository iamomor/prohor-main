import { expect, test } from "@playwright/test";

// Barta -> Bondhon consult entry must really open: question pre-filled,
// doctor pre-selected, 3 steps, consent required. APIs are mocked; the
// visual fixture is development-only. Recipient mock omits
// canReceiveRecords (legacy hosted RPC) to prove the list still loads.
test("consult entry opens inline with her question and a pre-selected doctor", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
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
  await page.goto("/bondhon-visual-check?entry=barta-consult");
  await expect(page.getByRole("heading", { name: /আমার ডাক্তারকে জিজ্ঞেস করুন|Ask my doctor/ })).toBeVisible();
  await expect.poll(async () => page.evaluate(() =>
    [...document.querySelectorAll("textarea")].map((item) => item.value))).toContain("আমার জ্বর হয়েছে, কী করব?");
  await expect(page.getByText(/ধাপ ১ \/ ৩|step 1 of 3/)).toBeVisible();
  // Progress bar matches the 3-step header; home rail cards never float over the form.
  await expect(page.locator("ol[aria-label] li")).toHaveCount(3);
  await expect(page.getByText("এখান থেকে কখনও শেয়ার হয় না")).toHaveCount(0);
  const consult = page.locator("section").filter({ has: page.getByRole("heading", { name: /আমার ডাক্তারকে জিজ্ঞেস করুন|Ask my doctor/ }) });
  await consult.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  await expect(consult.getByRole("radio", { name: /Dr\. Demo/ })).toBeChecked();
  await consult.getByRole("button", { name: /দেখে অনুমতি দিন|Review and approve/ }).click();
  const send = consult.getByRole("button", { name: /অনুমতি দিয়ে পাঠান|Approve and send/ });
  await expect(send).toBeDisabled();
  await consult.getByRole("checkbox").check();
  await expect(send).toBeEnabled();
  expect(errors).toEqual([]);
});

test("consult form is usable on a phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const envelope = (data: unknown) => JSON.stringify({
    data, requestId: "00000000-0000-4000-8000-0000000000aa", contractVersion: "1",
  });
  await page.route("**/api/care-recipients", (route) => route.fulfill({
    contentType: "application/json",
    body: envelope([{ id: "00000000-0000-4000-8000-0000000000d1", displayName: "Dr. Demo (simulated provider)", providerMode: "simulated" }]),
  }));
  await page.route("**/api/care-records", (route) => route.fulfill({ contentType: "application/json", body: envelope([]) }));
  await page.route("**/api/care-requests*", (route) => route.fulfill({
    contentType: "application/json", body: envelope({ items: [], nextCursor: null }),
  }));
  await page.addInitScript(() => {
    sessionStorage.setItem("prohor:barta-doctor-consult-draft",
      JSON.stringify({ question: "আমার জ্বর হয়েছে, কী করব?", at: Date.now() }));
  });
  await page.goto("/bondhon-visual-check?entry=barta-consult");
  await expect(page.locator("ol[aria-label] li")).toHaveCount(3);
  await expect(page.getByText("এখান থেকে কখনও শেয়ার হয় না")).toHaveCount(0);
  const consult = page.locator("section").filter({ has: page.getByRole("heading", { name: /আমার ডাক্তারকে জিজ্ঞেস করুন|Ask my doctor/ }) });
  await consult.getByRole("button", { name: /এগিয়ে যান|Continue/ }).click();
  await expect(consult.getByRole("radio", { name: /Dr\. Demo/ })).toBeChecked();
  await consult.getByRole("button", { name: /দেখে অনুমতি দিন|Review and approve/ }).click();
  await expect(consult.getByRole("button", { name: /অনুমতি দিয়ে পাঠান|Approve and send/ })).toBeDisabled();
});
