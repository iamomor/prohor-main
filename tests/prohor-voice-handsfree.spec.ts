import { expect, test, type Page } from "@playwright/test";

// Hands-free "Hey Prohor" end to end. The browser recogniser is a scripted stand-in that behaves like
// continuous, on-device SpeechRecognition (interim results, speech onset, final on stop), so the real
// wake parser, timers, planner, router, handoffs and Barta composer run. Speech is simulated: this does
// not measure a real microphone, recognition accuracy, latency or false wakes.

type Fake = { say(text: string): void; speech(): void };
async function setup(page: Page, opts: { availability?: string; deny?: boolean; wake?: boolean } = {}) {
  // The server's Whisper is off here: these tests are about turns, not transcription (the Whisper tests turn it on).
  await page.route("**/api/ai/transcribe", (route) => route.request().method() === "GET" ? route.fulfill({ json: { whisper: false, via: null } }) : route.fallback());
  await page.addInitScript((o) => {
    sessionStorage.setItem("prohor-voice-mic-consent", "yes"); // she already agreed to the microphone notice
    if (!sessionStorage.getItem("hf-init")) {
      localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
      localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: false, aiChosen: true, wake: o.wake === true }));
      sessionStorage.setItem("hf-init", "1");
    }
    type Res = { transcript: string; isFinal: boolean };
    const w = window as unknown as Record<string, unknown> & { __recs: FakeRec[]; __active: FakeRec | null };
    w.__recs = []; w.__active = null;
    class FakeRec {
      static available = async () => o.availability ?? "available";
      static install = async () => true;
      lang = ""; continuous = false; interimResults = false; maxAlternatives = 1; processLocally = false;
      onstart: (() => void) | null = null; onend: (() => void) | null = null; onspeechstart: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onresult: ((e: { results: unknown[] }) => void) | null = null;
      results: Res[] = []; ended = false; aborted = false;
      start() {
        w.__recs.push(this); w.__active = this;
        if (o.deny) { setTimeout(() => { this.onerror?.({ error: "not-allowed" }); this.finish(); }, 10); return; }
        setTimeout(() => this.onstart?.(), 5);
      }
      emit() { this.onresult?.({ results: this.results.map((r) => Object.assign([{ transcript: r.transcript }], { isFinal: r.isFinal })) }); }
      /** Replace the interim tail with this text (settled segments stay). */
      say(text: string) { if (this.ended) return; this.results = [...this.results.filter((r) => r.isFinal), { transcript: text, isFinal: false }]; this.emit(); }
      speech() { if (!this.ended) this.onspeechstart?.(); }
      finish() { if (this.ended) return; this.ended = true; if (w.__active === this) w.__active = null; this.onend?.(); }
      stop() { setTimeout(() => { if (this.ended) return; this.results = this.results.map((r) => ({ ...r, isFinal: true })); this.emit(); this.finish(); }, 40); }
      abort() { this.aborted = true; this.ended = true; if (w.__active === this) w.__active = null; }
    }
    w.SpeechRecognition = FakeRec; w.webkitSpeechRecognition = FakeRec;
  }, opts);
}
const active = (page: Page) => page.waitForFunction(() => (window as unknown as { __active: unknown }).__active !== null);
async function speak(page: Page, ...steps: string[]) {
  await active(page);
  for (const text of steps) {
    await page.evaluate((t) => (window as unknown as { __active: Fake }).__active.say(t), text);
    await page.waitForTimeout(150);
  }
}
const recCount = (page: Page) => page.evaluate(() => (window as unknown as { __recs: unknown[] }).__recs.length);
const panel = (page: Page) => page.getByRole("region", { name: "Talk to PROHOR" });
const chip = (page: Page) => page.locator(".prohor-voice-chip");
/** The hands-free state in words: the chip beside the orb, or the panel's state line while it is open. */
const ready = (page: Page) => page.locator(".prohor-voice-chip, .prohor-voice-state").filter({ hasText: "Ready for “Hey Prohor”" });

test("first visit: the orb renders, explains hands-free, and only then starts on-device listening", async ({ page }) => {
  await setup(page);
  await page.goto("/");
  const fab = page.locator(".prohor-voice-fab");
  await expect(fab).toHaveAccessibleName("Talk to PROHOR");
  await expect(fab.locator(".prohor-orb")).toBeVisible();
  expect(await recCount(page)).toBe(0); // no microphone before she chooses
  await page.evaluate(() => { localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: false, aiChosen: true })); });
  await page.reload();
  await fab.click(); // tap-to-talk still works and opens the card
  await page.evaluate(() => (window as unknown as { __active: { finish(): void } }).__active?.finish());
  await panel(page).getByRole("button", { name: "Voice settings" }).click(); // the hands-free offer lives in settings
  const offer = panel(page).getByRole("region", { name: "Hands-free" });
  await expect(offer).toContainText("listens for “Hey Prohor” on this device");
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await offer.getByRole("button", { name: "Enable “Hey Prohor”" }).click();
  await active(page);
  const rec = await page.evaluate(() => { const r = (window as unknown as { __active: { continuous: boolean; processLocally: boolean; lang: string; interimResults: boolean } }).__active; return { c: r.continuous, l: r.processLocally, lang: r.lang, i: r.interimResults }; });
  expect(rec).toEqual({ c: true, l: true, lang: "en-US", i: true });
  await page.keyboard.press("Escape");
  await expect(ready(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(requests.filter((url) => !url.includes("/_next/"))).toEqual([]); // standby sends nothing
});

test("two hands-free turns: open Barta, then dictate আমাকে pregnant into the real composer, then a third command", async ({ page }) => {
  await setup(page, { wake: true });
  const sent: string[] = [];
  page.on("request", (request) => { if (/\/api\/ai\/(chat|voice-intent)|\/api\/barta/u.test(request.url())) sent.push(request.url()); });
  await page.goto("/");
  await expect(ready(page)).toBeVisible();
  const historyStart = await page.evaluate(() => history.length);

  // Turn 1: one breath. Interim words show; nothing runs until speech ends.
  await speak(page, "hey prohor", "hey prohor open", "hey prohor open barta");
  await expect(panel(page).getByRole("group", { name: "What I heard" })).toBeVisible();
  await expect(panel(page).getByRole("group", { name: "What I heard" })).toHaveText("open barta");
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveURL(/\/ask$/, { timeout: 5_000 });
  expect(await page.evaluate(() => history.length)).toBe(historyStart + 1); // exactly one navigation
  await expect(panel(page)).toHaveCount(0, { timeout: 6_000 }); // collapses by itself
  await expect(ready(page)).toBeVisible(); // re-armed with no tap

  // Turn 2: no tap, no typed wake word, no Send, no reset.
  await speak(page, "hey prohor write", "hey prohor write আমাকে", "hey prohor write আমাকে pregnant in Barta");
  await expect(page.locator("#barta-question")).toHaveValue("আমাকে pregnant", { timeout: 6_000 });
  await expect(panel(page).getByText("Draft ready in Barta. Check it and send it yourself.")).toBeVisible();
  await expect(panel(page).locator("blockquote")).toHaveText("আমাকে pregnant");
  await expect(ready(page)).toBeVisible({ timeout: 6_000 });

  // Turn 3: still hands-free.
  await speak(page, "hey prohor open poth");
  await expect(page).toHaveURL(/\/poth$/, { timeout: 5_000 });
  expect(sent).toEqual([]); // nothing was sent anywhere
});

test("wake only: after eight seconds of silence it answers “yes?”, runs nothing, listens once more, then re-arms", async ({ page }) => {
  test.setTimeout(60_000);
  await setup(page, { wake: true });
  await page.goto("/ask");
  await speak(page, "hey prohor");
  await expect(panel(page).getByRole("group", { name: "What I heard" })).toBeVisible();
  await page.waitForTimeout(7_000);
  await expect(panel(page).getByRole("group", { name: "What I heard" })).toBeVisible(); // still waiting inside the window
  await expect(panel(page).getByText(/^Yes\? Tell me what you need/u)).toBeVisible({ timeout: 3_000 });
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.locator("#barta-question")).toHaveValue("");
  await expect(ready(page)).toBeVisible({ timeout: 20_000 }); // the one follow-up window also ends in silence
});

test("wake, a pause, then the command at about 7 seconds keeps the first word", async ({ page }) => {
  test.setTimeout(40_000);
  await setup(page, { wake: true });
  await page.goto("/");
  await speak(page, "hey prohor");
  await page.waitForTimeout(7_000);
  await page.evaluate(() => (window as unknown as { __active: Fake }).__active.speech());
  await speak(page, "hey prohor open", "hey prohor open bondhon");
  await expect(page).toHaveURL(/\/bondhon$/, { timeout: 5_000 });
});

test("Hello Prohor, Bangla, repeated wake and spoken cancel", async ({ page }) => {
  await setup(page, { wake: true });
  await page.goto("/");
  await speak(page, "hello prohor open barta");
  await expect(page).toHaveURL(/\/ask$/, { timeout: 5_000 });
  await expect(ready(page)).toBeVisible({ timeout: 6_000 });
  await speak(page, "হেই প্রহর বার্তা খোলো"); // already on Barta: no second navigation
  await expect(panel(page).getByText("Barta is already open.")).toBeVisible({ timeout: 5_000 });
  await expect(ready(page)).toBeVisible({ timeout: 6_000 });
  const before = await page.evaluate(() => history.length);
  await speak(page, "hey prohor sorry hey prohor open poth");
  await expect(page).toHaveURL(/\/poth$/, { timeout: 5_000 });
  expect(await page.evaluate(() => history.length)).toBe(before + 1);
  await expect(ready(page)).toBeVisible({ timeout: 6_000 });
  await speak(page, "hey prohor cancel");
  await expect(panel(page).getByText("Cancelled. Nothing changed.")).toBeVisible({ timeout: 5_000 });
  await expect(page).toHaveURL(/\/poth$/);
  await expect(ready(page)).toBeVisible({ timeout: 6_000 });
});

test("an existing Barta draft is kept; a spoken answer chooses Replace without a tap", async ({ page }) => {
  await setup(page, { wake: true });
  await page.goto("/ask");
  await page.locator("#barta-question").fill("My own words");
  await speak(page, "hey prohor write I feel tired in Barta");
  await expect(panel(page).getByRole("button", { name: "Add to my draft" })).toBeVisible({ timeout: 5_000 });
  await expect(page.locator("#barta-question")).toHaveValue("My own words");
  await expect(panel(page).getByText("You can also answer out loud.")).toBeVisible();
  await speak(page, "replace"); // follow-up window: no wake phrase needed
  await expect(page.locator("#barta-question")).toHaveValue("I feel tired", { timeout: 5_000 });
});

test("Escape and the Cancel button cancel the turn; a late result after cancel does nothing", async ({ page }) => {
  await setup(page, { wake: true });
  await page.goto("/");
  await expect(ready(page)).toBeVisible({ timeout: 6_000 }); // a real microphone never hears words before it has started
  await speak(page, "hey prohor open bar");
  await panel(page).getByRole("button", { name: "Cancel" }).click();
  await page.evaluate(() => { const r = (window as unknown as { __recs: Array<{ say(t: string): void }> }).__recs; r.at(-2)?.say("hey prohor open barta"); });
  await page.waitForTimeout(2_000);
  await expect(page).toHaveURL(/\/$/);
  await expect(ready(page)).toBeVisible({ timeout: 6_000 });
  await speak(page, "hey prohor open poth");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2_000);
  await expect(page).toHaveURL(/\/$/);
});

test("Pause releases the microphone and stops re-arming until Resume", async ({ page }) => {
  await setup(page, { wake: true });
  await page.goto("/");
  await active(page);
  await page.locator(".prohor-voice-fab").click(); // tap-to-talk takes the microphone from standby
  await page.evaluate(() => (window as unknown as { __active: { finish(): void } }).__active?.finish());
  await panel(page).getByRole("button", { name: "Voice settings" }).click();
  await panel(page).getByRole("button", { name: "Pause and turn off microphone" }).click();
  await page.waitForTimeout(1_000);
  expect(await page.evaluate(() => (window as unknown as { __active: unknown }).__active)).toBeNull();
  const count = await recCount(page);
  await page.keyboard.press("Escape");
  await expect(chip(page)).toHaveText("Tap to resume “Hey Prohor”");
  await page.waitForTimeout(1_500);
  expect(await recCount(page)).toBe(count); // no automatic restart
  await chip(page).click();
  await expect(ready(page)).toBeVisible();
});

test("a hidden tab stops listening and the visible tab re-arms", async ({ page }) => {
  await setup(page, { wake: true });
  await page.goto("/");
  await active(page);
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
  expect(await page.evaluate(() => (window as unknown as { __active: unknown }).__active)).toBeNull();
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
  await expect(ready(page)).toBeVisible();
});

test("microphone refused: an honest state, typing still works", async ({ page }) => {
  await setup(page, { wake: true, deny: true });
  await page.goto("/");
  await expect(chip(page)).toContainText(/Tap to resume|Microphone blocked/);
  await page.locator(".prohor-voice-fab").click();
  await page.evaluate(() => (window as unknown as { __active: { finish(): void } }).__active?.finish());
  await panel(page).getByRole("textbox").fill("open poth");
  await panel(page).getByRole("button", { name: /^(Send|Use these words)$/ }).click();
  await expect(page).toHaveURL(/\/poth$/);
});

test("a browser that recognises speech only on its servers offers online hands-free only with her explicit agreement", async ({ page }) => {
  await setup(page, { availability: "unavailable" });
  await page.goto("/");
  await page.locator(".prohor-voice-fab").click();
  await panel(page).getByRole("button", { name: "Voice settings" }).click();
  const card = panel(page).getByRole("region", { name: "Hands-free" });
  await expect(card).toContainText("sound of the room is sent online");
  await expect(panel(page).getByRole("button", { name: "Enable “Hey Prohor”" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: /I agree/u })).toBeVisible();
  await expect(ready(page)).toHaveCount(0); // nothing listens until she agrees
});

test("a spoken question becomes a Barta draft she sends herself", async ({ page }) => {
  await setup(page, { wake: true });
  await page.goto("/");
  await speak(page, "hey prohor what foods help with iron");
  await expect(page).toHaveURL(/\/ask$/, { timeout: 6_000 });
  await expect(page.locator("#barta-question")).toHaveValue("what foods help with iron");
});
