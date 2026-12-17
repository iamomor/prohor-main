import { expect, test, type Page } from "@playwright/test";

/*
 * Injected regression for the Barta microphone (not a live-mic check).
 * The stub behaves like Chrome's speech engine: it reports audio start, sends final pieces,
 * and ends by itself after a pause ("no-speech", then "end"). Before the fix that first
 * self-end returned Barta to idle and dropped the rest of the question.
 */
async function stubEngine(page: Page) {
  await page.addInitScript(() => {
    type Handler = ((event?: unknown) => void) | undefined;
    const log = { starts: 0, stops: 0, aborts: 0 };
    Object.defineProperty(window, "dictationLog", { value: log });
    class Engine {
      lang = ""; continuous = false; interimResults = false; processLocally = false;
      onstart: Handler; onaudiostart: Handler; onresult: Handler; onerror: Handler; onend: Handler;
      // Like Chrome, one recognition keeps a growing list of results; a restart begins a new list.
      results: { 0: { transcript: string }; isFinal: boolean }[] = [];
      say(text: string) { this.results.push({ 0: { transcript: text }, isFinal: true }); this.onresult?.({ results: this.results }); }
      start() { log.starts++; Engine.live = this; this.results = []; queueMicrotask(() => { this.onstart?.(); this.onaudiostart?.(); }); }
      stop() { log.stops++; this.say("last word"); this.onend?.(); }
      abort() { log.aborts++; this.onend?.(); }
      static available = async () => "available";
      static live: Engine | null = null;
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Engine });
    Object.defineProperty(window, "speak", {
      value: (text: string) => Engine.live?.say(text),
    });
    // Chrome's own end of speech after a pause: an error "no-speech", then "end".
    Object.defineProperty(window, "pause", { value: () => { Engine.live?.onerror?.({ error: "no-speech" }); Engine.live?.onend?.(); } });
  });
}

const chatPosts = (page: Page) => {
  const sent = { count: 0 };
  page.on("request", (r) => { if (r.url().endsWith("/api/ai/chat") && r.method() === "POST") sent.count++; });
  return sent;
};

test("Barta keeps recording through pauses and adds every word once, only after Stop dictation", async ({ page }) => {
  await stubEngine(page);
  await page.route("**/api/ai/chat", (route) => route.fulfill({ json: { status: "conversation", answer: null, citations: [], message: "Synthetic reply." } }));
  const sent = chatPosts(page);
  await page.goto("/ask");
  await page.locator("[data-barta-settings]").click();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await page.locator("[data-barta-settings]").click();
  const question = page.getByRole("textbox", { name: "Your question" });
  await question.fill("Typed first.");

  await page.getByRole("button", { name: "Speak instead of typing" }).press("Enter");
  const stop = page.getByRole("button", { name: "Stop dictation" });
  await expect(stop).toBeVisible();
  await expect(page.getByText(/Recording 0:\d\d \/ 2:00/)).toBeVisible();
  const ask = page.getByRole("button", { name: "Send to Barta" });
  await expect(ask).toBeDisabled();

  await page.evaluate(() => (window as unknown as { speak: (t: string) => void }).speak("আমি ANC checkup"));
  await page.evaluate(() => (window as unknown as { pause: () => void }).pause());
  // Still recording: the engine restarted quietly, nothing went into the box yet.
  await expect(stop).toBeVisible();
  await expect(question).toHaveValue("Typed first.");
  await expect(page.getByRole("region", { name: "Live transcript" })).toContainText("আমি ANC checkup");
  await page.evaluate(() => (window as unknown as { speak: (t: string) => void }).speak("নিয়ে জানতে চাই"));

  await stop.press("Enter");
  await expect(question).toHaveValue("Typed first. আমি ANC checkup নিয়ে জানতে চাই last word");
  const log = await page.evaluate(() => (window as unknown as { dictationLog: { starts: number; stops: number } }).dictationLog);
  expect(log.starts, "one restart after the pause").toBe(2);
  expect(log.stops).toBe(1);
  expect(sent.count, "recording and stopping never send").toBe(0);

  await expect(ask).toBeEnabled();
  await ask.click();
  await expect.poll(() => sent.count).toBe(1);
});

test("Cancel keeps the typed draft, and the 2-minute cap stops once with the words kept for review", async ({ page }) => {
  await page.clock.install();
  await stubEngine(page);
  const sent = chatPosts(page);
  await page.goto("/ask");
  await page.locator("[data-barta-settings]").click();
  await page.getByLabel(/Answer language|উত্তরের ভাষা/).selectOption("en");
  await page.locator("[data-barta-settings]").click();
  const question = page.getByRole("textbox", { name: "Your question" });
  await question.fill("Keep me.");

  await page.getByRole("button", { name: "Speak instead of typing" }).press("Enter");
  await page.evaluate(() => (window as unknown as { speak: (t: string) => void }).speak("discard this"));
  await page.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(question).toHaveValue("Keep me.");
  await expect(page.getByText("Dictation cancelled. Your earlier text is unchanged.")).toBeVisible();

  await page.getByRole("button", { name: "Speak instead of typing" }).press("Enter");
  await expect(page.getByRole("button", { name: "Stop dictation" })).toBeVisible();
  await page.evaluate(() => (window as unknown as { speak: (t: string) => void }).speak("a long question"));
  await page.clock.runFor(121_000);
  await expect(question).toHaveValue("Keep me. a long question last word");
  await expect(page.getByText(/reached the 2-minute limit/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Speak instead of typing" })).toBeVisible();
  const log = await page.evaluate(() => (window as unknown as { dictationLog: { stops: number } }).dictationLog);
  expect(log.stops, "the cap stops once").toBe(1);
  expect(sent.count).toBe(0);
});
