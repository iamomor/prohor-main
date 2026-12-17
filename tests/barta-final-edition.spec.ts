import { expect, test, type Page } from "@playwright/test";

// Barta final edition, through the real API and UI: Care Graph next steps, warm opener,
// never empty-handed, caesarean questions, the urgent path unchanged, and the night companion.
// Not covered: real audio output, phones, clinician or native-speaker review of the copy.

async function ask(page: Page, question: string, ip: string) {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await page.getByRole("textbox", { name: "Your question" }).fill(question);
  await page.getByRole("button", { name: "Send to Barta" }).click();
}
async function open(page: Page) {
  await page.goto("/ask");
  await page.locator("[data-barta-settings]").click();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await page.locator("[data-barta-settings]").click();
}

test("Banglish swelling gets Shonket's sign card and two visit questions that save in one tap", async ({ page }) => {
  await open(page);
  await ask(page, "amar 7 mash cholche, pa fule geche", "10.7.0.1");
  const steps = page.locator("[data-care-links]").last();
  await expect(steps.getByRole("link", { name: "Check Shonket's pregnancy warning signs" })).toHaveAttribute("href", "/safety/information/pregnancy");
  await expect(steps.getByRole("listitem")).toHaveCount(2);
  await expect(steps.getByText(/await clinician review/)).toBeVisible();
  await steps.getByRole("button", { name: "Save these to my visit" }).click();
  await expect(steps.getByText("Saved in this tab for your visit.")).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("prohor-visit-questions") ?? "[]"));
  expect(saved).toEqual(["Can you check my blood pressure?", "Is the swelling in my feet something to watch?"]);
});

test("worry gets a written opener; a medicine question still ends with next steps", async ({ page }) => {
  await open(page);
  await ask(page, "I'm worried, which foods have iron?", "10.7.0.2");
  await expect(page.locator("[data-warm-opener]").last()).toHaveText("It makes sense to be worried. Here is what the reviewed sources say.");
  await ask(page, "Can I take paracetamol?", "10.7.0.3");
  const last = page.locator('[lang="en"]').filter({ has: page.getByRole("link", { name: /Find care/i }) }).last();
  await expect(last.getByRole("button", { name: "Save question for my doctor" })).toBeVisible();
});

test("caesarean question shows questions to ask and never a recommendation", async ({ page }) => {
  await open(page);
  await ask(page, "Why would I need a C-section?", "10.7.0.4");
  const list = page.locator("[data-caesarean]").last();
  await expect(list.getByRole("heading", { name: "Before a caesarean: questions to ask" })).toBeVisible();
  await expect(list.getByText("PROHOR does not recommend for or against a caesarean.", { exact: false })).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(5);
});

test("the urgent path is unchanged: no opener, no linked steps, Call 999 first", async ({ page }) => {
  await open(page);
  await ask(page, "I'm scared, my baby is not moving today", "10.7.0.5");
  const urgent = page.locator("[data-urgent]").last();
  await expect(urgent.getByRole("link", { name: /999/ })).toHaveAttribute("href", "tel:999");
  await expect(urgent.locator("[data-warm-opener], [data-care-links]")).toHaveCount(0);
});

test("night companion: after 10 pm a gentle note appears, answers keep to three sentences, and she can turn it off", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 4, 23, 30));
  await open(page);
  const note = page.locator("[data-night-note]");
  await expect(note).toContainText("It is late.");
  await expect(note.getByRole("link", { name: "Emergency: call 999" })).toHaveAttribute("href", "tel:999");
  await expect(page.locator("html")).toHaveAttribute("data-barta-night", "on");
  await ask(page, "What happens at ANC visits?", "10.7.0.6");
  await expect(page.locator('[data-barta-sources]').last()).toBeVisible();
  // This reviewed answer has 5 sentences; at night only 3 show until she asks for the rest.
  const answer = page.locator("[data-answer-trace]").last().locator("xpath=../..");
  await expect(answer.locator("p[class*=answerText]")).toHaveCount(3);
  await page.getByRole("button", { name: "Show the full answer" }).last().click();
  await expect(answer.locator("p[class*=answerText]")).toHaveCount(5);
  await note.getByRole("button", { name: "Turn off night mode" }).click();
  await expect(note).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-night-note]")).toHaveCount(0);
});

test("daytime has no night note", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 4, 14, 0));
  await open(page);
  await expect(page.getByRole("textbox", { name: "Your question" })).toBeVisible();
  await expect(page.locator("[data-night-note]")).toHaveCount(0);
});
