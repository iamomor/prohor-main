import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Prohor Voice end to end. Speech is simulated with a scripted stand-in for the browser's
// SpeechRecognition (interim then final results), so the real parser, planner, handoffs and UI run.
// Not covered here: real microphones, recognition accuracy, TalkBack/VoiceOver, phones.

/** late: a silent recogniser waits up to 8 s for words the test scripts after it opened (she answers a moment later). */
type Script = { interim?: string[]; final?: string; error?: string; delay?: number; late?: boolean };

async function setup(page: Page) {
  // The server's Whisper is off here: these tests are about turns, not transcription (the Whisper tests turn it on).
  await page.route("**/api/ai/transcribe", (route) => route.request().method() === "GET" ? route.fulfill({ json: { whisper: false, via: null } }) : route.fallback());
  await page.addInitScript(() => {
    sessionStorage.setItem("prohor-voice-mic-consent", "yes"); // she already agreed to the microphone notice
    if (!sessionStorage.getItem("voice-test-init")) {
      localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
      localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: false, aiChosen: true }));
      sessionStorage.setItem("voice-test-init", "1");
    }
    type Rec = { onstart?: () => void; onresult?: (e: unknown) => void; onend?: () => void; onerror?: (e: unknown) => void };
    const w = window as unknown as { __voice?: Script; __voiceStarts?: number; webkitSpeechRecognition?: unknown; SpeechRecognition?: unknown };
    w.__voiceStarts = 0;
    class FakeRecognition {
      lang = ""; interimResults = false; continuous = false; maxAlternatives = 1;
      onstart: Rec["onstart"] | null = null; onresult: Rec["onresult"] | null = null; onend: Rec["onend"] | null = null; onerror: Rec["onerror"] | null = null;
      private timers: number[] = [];
      start() {
        w.__voiceStarts = (w.__voiceStarts ?? 0) + 1;
        const script = w.__voice ?? {};
        // She says it once: a later recogniser (PROHOR listening while it replies) hears silence, as a real mic would.
        if (script.final !== undefined || script.interim) w.__voice = { delay: script.delay, late: script.late };
        const step = script.delay ?? 120;
        if (script.late && script.final === undefined && !script.interim && !script.error) {
          this.timers.push(window.setTimeout(() => this.onstart?.(), 10));
          const opened = Date.now();
          const poll = window.setInterval(() => {
            const said = w.__voice ?? {};
            if (said.final === undefined && Date.now() - opened < 8000) return;
            clearInterval(poll);
            if (said.final !== undefined) { w.__voice = { delay: said.delay, late: true }; this.onresult?.({ results: [Object.assign([{ transcript: said.final }], { isFinal: true })] }); }
            this.timers.push(window.setTimeout(() => this.onend?.(), step));
          }, 50);
          this.timers.push(poll);
          return;
        }
        this.timers.push(window.setTimeout(() => this.onstart?.(), 10));
        if (script.error) { this.timers.push(window.setTimeout(() => this.onerror?.({ error: script.error }), step)); return; }
        (script.interim ?? []).forEach((text, i) => this.timers.push(window.setTimeout(() => this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: false })] }), step * (i + 1))));
        const n = (script.interim ?? []).length + 1;
        if (script.final !== undefined) this.timers.push(window.setTimeout(() => this.onresult?.({ results: [Object.assign([{ transcript: script.final }], { isFinal: true })] }), step * n));
        this.timers.push(window.setTimeout(() => this.onend?.(), step * (n + 1)));
      }
      stop() { /* let the scripted end arrive */ }
      abort() { this.timers.forEach(clearTimeout); }
    }
    w.SpeechRecognition = FakeRecognition;
    w.webkitSpeechRecognition = FakeRecognition;
  });
}
const script = (page: Page, value: Script) => page.evaluate((v) => { (window as unknown as { __voice: Script }).__voice = v; }, value);
const fab = (page: Page) => page.locator(".prohor-voice-fab");
const panel = (page: Page) => page.getByRole("region", { name: "Talk to PROHOR" });
async function openTyped(page: Page) {
  await script(page, { error: "no-speech", delay: 30 });
  await fab(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByText(/Didn't work|Ready/)).toBeVisible();
}
async function run(page: Page, command: string) {
  // The text box shows only when she chooses to type (or speech failed): the panel is the orb first.
  if (!(await panel(page).getByRole("textbox").isVisible())) await panel(page).getByRole("button", { name: "Type instead" }).click();
  await panel(page).getByRole("textbox").fill(command);
  await panel(page).getByRole("button", { name: /^(Send|Use these words)$/ }).click();
}

test.beforeEach(async ({ page }) => { await setup(page); });

test("the circle is a labelled 64 px button on public pages and absent from quick exit; the start link is too", async ({ page }) => {
  await page.goto("/ask");
  await expect(fab(page)).toHaveAccessibleName("Talk to PROHOR");
  const box = await fab(page).boundingBox();
  expect(Math.round(box!.width)).toBe(64);
  await page.goto("/neutral");
  await expect(fab(page)).toHaveCount(0);
  await expect(page.locator(".prohor-voice-skip")).toHaveCount(0);
});

test("speech: interim captions show but never act; the final words are kept exactly and Barta opens", async ({ page }) => {
  await page.goto("/safety");
  await script(page, { interim: ["Hey pro", "Hey Prohor, open Bar"], final: "Hey Prohor, open Bartha.", delay: 400 });
  await fab(page).click();
  await expect(panel(page).getByRole("group", { name: "Hearing (not final)" })).toBeVisible();
  // The caption lives 0.4 s: checked every frame, so the check cannot skip past it.
  await page.waitForFunction(() => [...document.querySelectorAll('[aria-label="Hearing (not final)"]')].some((el) => el.textContent === "Hey Prohor, open Bar"), null, { polling: "raf" });
  await expect(page).toHaveURL(/\/safety$/); // nothing ran from interim text
  await expect(page).toHaveURL(/\/ask$/);
  await expect(panel(page).getByText("Hey Prohor, open Bartha.", { exact: true })).toBeVisible(); // her words, under the orb
  await expect(panel(page).getByText("Barta is open.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("H1");
});

test("speech: Bangla words and Bangla digits are preserved in the draft preview", async ({ page }) => {
  await page.goto("/");
  await script(page, { final: "বার্তায় লেখো আমার ওজন ৬০ কেজি" });
  await fab(page).click();
  await expect(panel(page).getByText("বার্তায় লেখো আমার ওজন ৬০ কেজি", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.locator("#barta-question")).toHaveValue("আমার ওজন ৬০ কেজি");
  await expect(panel(page).locator("blockquote")).toHaveText("আমার ওজন ৬০ কেজি");
});

test("editing what I heard cancels the pending action until it is run again", async ({ page }) => {
  await page.goto("/");
  await openTyped(page);
  await run(page, "bigger text");
  await expect(panel(page).getByRole("region", { name: "What I'll do" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  await panel(page).getByRole("textbox").fill("smaller text");
  await expect(panel(page).getByRole("region", { name: "What I'll do" })).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-text-scale", "large");
  await panel(page).getByRole("button", { name: "Send" }).click();
  await expect(panel(page).getByRole("region", { name: "What I'll do" })).toContainText("smaller");
});

test("Stop drops a late result: no navigation happens after Stop", async ({ page }) => {
  await page.goto("/safety");
  await script(page, { interim: ["open"], final: "open barta", delay: 700 });
  await fab(page).click();
  await expect(panel(page).getByRole("group", { name: "Hearing (not final)" })).toBeVisible();
  await panel(page).getByRole("button", { name: "Type instead" }).click();
  await page.waitForTimeout(2500);
  await expect(page).toHaveURL(/\/safety$/);
  await expect(panel(page).getByRole("textbox")).toBeFocused();
});

test("permission denied explains how to fix it and offers typing, with no retry loop", async ({ page }) => {
  await page.goto("/ask");
  await script(page, { error: "not-allowed" });
  await fab(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Microphone permission is off" })).toHaveCount(1);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as { __voiceStarts: number }).__voiceStarts)).toBe(1);
});

test("call 911 opens Shonket, names 999 and focuses the real Call 999 link without dialling", async ({ page }) => {
  const tel: string[] = [];
  page.on("request", (request) => { if (request.url().startsWith("tel:")) tel.push(request.url()); });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "call 911");
  await expect(page).toHaveURL(/\/safety$/);
  await expect(panel(page).getByText(/emergency number is 999/)).toBeVisible();
  await expect(panel(page).getByRole("link", { name: "Call 999" })).toHaveAttribute("href", "tel:999");
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute("href"))).toBe("tel:999");
  expect(tel).toEqual([]);
});

test("a Barta draft is never sent, and an existing draft is kept unless she chooses Add or Replace", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/ai/chat")) asked.push(request.url()); });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "write I feel tired today on Barta");
  await expect(page.locator("#barta-question")).toHaveValue("I feel tired today"); // empty composer: placed directly
  await expect(panel(page).getByText("Draft ready in Barta. Check it and send it yourself.")).toBeVisible();
  await page.locator("#barta-question").fill("My question:");
  await openTyped(page);
  await run(page, "write I feel tired today on Barta");
  await expect(panel(page).locator("blockquote")).toHaveText("I feel tired today");
  await expect(page.locator("#barta-question")).toHaveValue("My question:");
  await panel(page).getByRole("button", { name: "Add to my draft" }).click();
  await expect(page.locator("#barta-question")).toHaveValue("My question: I feel tired today");
  await openTyped(page);
  await run(page, "write Only this on Barta");
  await panel(page).getByRole("button", { name: "Replace" }).click();
  await expect(page.locator("#barta-question")).toHaveValue("Only this");
  await expect(page).toHaveURL(/\/ask$/); // no words in the URL
  expect(asked).toEqual([]);
});

test("a draft from another page arrives in the composer and the composer is focused", async ({ page }) => {
  await page.goto("/safety");
  await openTyped(page);
  await run(page, "বার্তায় লেখো আমি কেমন আছি");
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.locator("#barta-question")).toHaveValue("আমি কেমন আছি");
  await expect(page.locator("#barta-question")).toBeFocused();
});

// Poth v5 shows a spoken place as a removable filter button and the type in its own select (the chip list is gone).
const removable = (page: Page, name: RegExp) => page.locator("main").getByRole("button", { name });
test("find care in Chattogram becomes a removable Poth filter; need-words become call-ahead questions", async ({ page }) => {
  await page.goto("/");
  await openTyped(page);
  await run(page, "find care in Chattogram");
  await expect(page).toHaveURL(/\/poth$/);
  await expect(removable(page, /Chattogram.*Remove/)).toBeVisible();
  await page.goto("/");
  await openTyped(page);
  await run(page, "find a hospital in Gazipur for delivery at night");
  await expect(page.locator("main").getByLabel("Facility type", { exact: true }).first()).toHaveValue("hospital");
  await expect(removable(page, /Is delivery possible at night\?.*Remove/)).toBeVisible();
  await removable(page, /Gazipur.*Remove/).click();
  await expect(removable(page, /Gazipur.*Remove/)).toHaveCount(0);
});

test("repeat says the last reply again; Repeat more slowly is offered", async ({ page }) => {
  await page.goto("/poth");
  await openTyped(page);
  await run(page, "what can I say");
  await expect(panel(page).getByText("Here is what you can say on this page.")).toBeVisible();
  await run(page, "repeat");
  await expect(panel(page).locator(".prohor-voice-reply")).toHaveText("Here is what you can say on this page.");
  await panel(page).getByRole("button", { name: "Voice settings" }).click(); // the extra buttons live in settings; the panel stays minimal
  await expect(panel(page).getByRole("button", { name: "Repeat more slowly" })).toBeEnabled();
});

test("bigger text shows current and proposed size; Cancel restores; Confirm saves", async ({ page }) => {
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "লেখা বড় করো");
  await expect(panel(page).getByText("Now: Standard → Preview: Large")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  await panel(page).getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-text-scale", "large");
  await run(page, "bigger text");
  await panel(page).getByRole("button", { name: "Confirm" }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}").textScale)).toBe("large");
});

for (const [said, scale] of [["yes please", "large"], ["না থাক", null]] as const) {
  test(`after the normal microphone button, a spoken “${said}” answers PROHOR's question and never goes to Barta`, async ({ page }) => {
    const asked = bartaQuestions(page);
    await page.goto("/safety");
    await script(page, { final: "make the font bigger", late: true });
    await fab(page).click();
    await expect(panel(page).getByText("Now: Standard → Preview: Large")).toBeVisible();
    await script(page, { final: said, delay: 300, late: true });
    await expect(panel(page).getByText("Now: Standard → Preview: Large")).toHaveCount(0, { timeout: 15_000 });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}").textScale ?? null);
    expect(saved === "large" ? "large" : null).toBe(scale);
    expect(asked).toEqual([]);
    await expect(page).toHaveURL(/\/safety$/u);
  });
}

test("a diary draft is refused before sign-in and the words are not kept", async ({ page }) => {
  await page.goto("/");
  await openTyped(page);
  await run(page, "write in my diary I feel low today");
  await expect(panel(page).getByText(/Sign in to open your private diary/)).toBeVisible();
  await expect(panel(page).locator("blockquote")).toHaveCount(0);
});

// PROHOR Voice is her hands, not a second chatbot: words that are not a command go to Barta, which answers or says it cannot.
const bartaQuestions = (page: Page) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/ai/chat") && request.method() === "POST") asked.push(String((request.postDataJSON() as { question?: unknown }).question));
  });
  return asked;
};

test("unclear words go to Barta with the model off; Escape closes and returns focus", async ({ page }) => {
  const intent: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/ai/voice-intent")) intent.push(request.url()); });
  const asked = bartaQuestions(page);
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "banana purple");
  await expect.poll(() => asked).toEqual(["banana purple"]);
  expect(intent).toEqual([]); // AI help is off unless she turns it on
  await fab(page).click();
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(fab(page)).toBeFocused();
});

test("any question, even one PROHOR cannot help with, is carried to Barta; a non-care search never becomes a Poth search", async ({ page }) => {
  const asked = bartaQuestions(page);
  await page.goto("/poth");
  await openTyped(page);
  await run(page, "find a good restaurant in Dhaka");
  await expect(page).toHaveURL(/\/ask$/u);
  await expect.poll(() => asked).toEqual(["find a good restaurant in Dhaka"]);
  await fab(page).click();
  await run(page, "Who won the cricket match yesterday?");
  await expect.poll(() => asked).toEqual(["find a good restaurant in Dhaka", "Who won the cricket match yesterday"]);
});

test("a question asked by voice while Barta is still answering is sent right after, not lost", async ({ page }) => {
  const asked = bartaQuestions(page);
  await page.route("**/api/ai/chat", async (route) => {
    await new Promise((done) => setTimeout(done, 2500));
    await route.fulfill({ json: { status: "conversation", answer: null, citations: [], message: "Synthetic reply." } });
  });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "banana purple");
  await expect.poll(() => asked).toEqual(["banana purple"]);
  await fab(page).click();
  await run(page, "green elephant");
  await expect.poll(() => asked).toEqual(["banana purple", "green elephant"]);
});

test("a request addressed to a module runs its feature; a question to it is asked of Barta without the routing words", async ({ page }) => {
  const asked = bartaQuestions(page);
  await page.goto("/safety");
  await openTyped(page);
  await run(page, "সুস্থতাকে বলো আমি হাঁটতে পারবো কিনা");
  await expect(page).toHaveURL(/\/ask$/u);
  await expect.poll(() => asked).toEqual(["আমি হাঁটতে পারবো কিনা"]);
  await fab(page).click();
  await run(page, "পথে যাও ঢাকায় হাসপাতাল খোঁজো");
  await expect(page).toHaveURL(/\/poth/u);
});

test("PROHOR hearing the end of its own reply sends nothing to Barta and keeps listening for her", async ({ page }) => {
  const asked = bartaQuestions(page);
  const starts = () => page.evaluate(() => (window as unknown as { __voiceStarts: number }).__voiceStarts);
  await page.goto("/safety");
  await script(page, { final: "What does ANC mean?", late: true });
  await fab(page).click();
  await expect(page).toHaveURL(/\/ask$/u, { timeout: 20_000 });
  await expect.poll(() => asked).toEqual(["What does ANC mean"]);
  // The mic hears PROHOR's reply only once it is being said.
  await expect(panel(page).getByText(/Do you want to know anything else\?/u)).toBeVisible({ timeout: 20_000 });
  await script(page, { final: "know anything else", delay: 400, late: true });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __voice: { final?: string } }).__voice.final), { timeout: 20_000 }).toBeUndefined();
  await expect.poll(starts, { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
  await script(page, { final: "no", delay: 400, late: true });
  await expect(panel(page).getByText("OK.", { exact: true })).toBeVisible({ timeout: 20_000 });
  expect(asked).toEqual(["What does ANC mean"]);
});

test("login words open sign-in, and her own weight is never asked of Barta", async ({ page }) => {
  const asked = bartaQuestions(page);
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "লগইন করো");
  await expect(page).toHaveURL(/\/sign-in$/u);
  await fab(page).click();
  await run(page, "জীবন রেখায় যাও এবং দেখো আমার ওজন কত");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fapp%2Fjibonrekha/u);
  expect(asked).toEqual([]);
});

// Simulated sign-in: the server's replies for a signed-in mother are stubbed (no real account or password is used).
async function asMother(page: Page) {
  await page.route("**/api/me", (route) => route.fulfill({ json: { data: { id: "77777777-7777-4777-8777-777777777777", role: "mother" } } }));
  await page.route("**/api/jibonrekha", (route) => route.fulfill({ json: { pregnancies: [{ id: "11111111-1111-4111-8111-111111111111", label: "Pregnancy" }], observations: [
    { subject: "mother", kind: "weight", value: "61.5", unit: "kg", observed_at: "2026-12-09T04:00:00Z" },
    { subject: "mother", kind: "systolic_blood_pressure", value: "118", unit: "mm[Hg]", observed_at: "2026-12-08T04:00:00Z" },
    { subject: "mother", kind: "diastolic_blood_pressure", value: "76", unit: "mm[Hg]", observed_at: "2026-12-08T04:00:00Z" },
  ] } }));
  for (const url of ["**/api/care-recipients", "**/api/care-records"]) await page.route(url, (route) => route.fulfill({ json: { data: [] } }));
  await page.route("**/api/care-requests?*", (route) => route.fulfill({ json: { data: { items: [] } } }));
}

test("signed in as a mother: her weight and blood pressure are read from Jibonrekha; login says she is signed in", async ({ page }) => {
  await asMother(page);
  const asked = bartaQuestions(page);
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "জীবন রেখায় যাও এবং দেখো আমার ওজন কত");
  await expect(panel(page).getByText(/Your latest saved weight is 61\.5 kg, from 9 December 2026\./u)).toBeVisible();
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "what is my blood pressure");
  await expect(panel(page).getByText(/Your latest saved blood pressure is 118 by 76 mmHg/u)).toBeVisible();
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "লগইন করো");
  await expect(panel(page).getByText("You are already signed in.")).toBeVisible();
  expect(asked).toEqual([]);
});

test("with AI help on, the model finding no command means Barta gets her words", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: true })));
  await page.route("**/api/ai/voice-intent", (route) => route.fulfill({ json: { call: { name: "show_help", args: {} }, source: "model" } }));
  const asked = bartaQuestions(page);
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "tell me a joke");
  await expect.poll(() => asked).toEqual(["tell me a joke"]);
});

test("a spoken question: Barta answers, PROHOR listens once more; a follow-up goes to Barta, no ends it", async ({ page }) => {
  const asked = bartaQuestions(page);
  const starts = () => page.evaluate(() => (window as unknown as { __voiceStarts: number }).__voiceStarts);
  await page.goto("/safety");
  await script(page, { final: "What does ANC mean?", late: true });
  await fab(page).click();
  await expect(page).toHaveURL(/\/ask$/u, { timeout: 20_000 });
  await expect.poll(() => asked).toEqual(["What does ANC mean"]);
  // Barta's answer came back: the panel opens the microphone once for "anything else?".
  await script(page, { final: "What happens at ANC visits?", delay: 400, late: true });
  await expect.poll(starts, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => asked, { timeout: 20_000 }).toEqual(["What does ANC mean", "What happens at ANC visits"]);
  await script(page, { final: "no", delay: 400, late: true });
  await expect.poll(starts, { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
  await expect(panel(page).getByText("OK.", { exact: true })).toBeVisible();
  expect(asked).toHaveLength(2); // "no" is not sent to Barta
});

// Whisper on (as with PROHOR_STT_PROVIDER set). The panel records a real WAV clip of a test tone;
// the clip goes to a stubbed transcribe route, so no audio leaves the test.
const whisperOnServer = (page: Page, text: string | null) => {
  const posts: string[] = [];
  void page.route("**/api/ai/transcribe**", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { whisper: true, via: "openrouter" } });
    posts.push(route.request().headers()["content-type"] ?? "");
    return text === null ? route.fulfill({ status: 503, json: { code: "server-busy" } }) : route.fulfill({ json: { text, model: "openai/whisper-large-v3" } });
  });
  return posts;
};

test.describe("Whisper writes every spoken turn, without a question", () => {
  // Tone bursts stand in for her voice, so the panel records a real WAV clip without a microphone.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const context = new AudioContext();
        const tone = context.createOscillator();
        const level = context.createGain(); // bursts of sound and silence, like words: the recorder's speech check needs both
        for (let at = 0; at < 30; at += 0.6) { level.gain.setValueAtTime(0, context.currentTime + at); level.gain.setValueAtTime(0.5, context.currentTime + at + 0.3); }
        const out = context.createMediaStreamDestination();
        tone.connect(level).connect(out); tone.start();
        await context.resume();
        return out.stream;
      };
    });
  });

  test("Whisper's words replace the browser's; nothing asks about sending words online", async ({ page }) => {
    const posts = whisperOnServer(page, "open Bujhi");
    await page.goto("/ask");
    await script(page, { final: "open bush", delay: 1500 }); // she talks for a moment, so audio is recorded
    await fab(page).click();
    await expect.poll(() => posts.length, { timeout: 20_000 }).toBe(1);
    expect(posts[0]).toBe("audio/wav");
    await expect(page).toHaveURL(/bujhi/u);
    await expect(panel(page).getByText(/Send your spoken words online/u)).toHaveCount(0);
  });

  test("when Whisper fails, the browser's own words are used", async ({ page }) => {
    const posts = whisperOnServer(page, null);
    await page.goto("/ask");
    await script(page, { final: "find a hospital in Sylhet", delay: 1500 }); // not an instant command: Whisper is asked
    await fab(page).click();
    await expect.poll(() => posts.length, { timeout: 20_000 }).toBe(1);
    await expect(page).toHaveURL(/poth/u);
  });

  test("a command PROHOR already understood runs at once: Whisper is not asked", async ({ page }) => {
    const posts = whisperOnServer(page, "বার তা খুলে দাও");
    await page.goto("/safety");
    await script(page, { final: "বার্তা খুলে দাও", delay: 1500 });
    await fab(page).click();
    await expect(page).toHaveURL(/\/ask$/u, { timeout: 20_000 });
    expect(posts).toEqual([]);
  });

  test("the Voice settings switch turns Whisper off on this device: nothing is sent", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("prohor-voice-whisper-off", "1"));
    const posts = whisperOnServer(page, "open Bujhi");
    await page.goto("/ask");
    await script(page, { final: "open Poth" });
    await fab(page).click();
    await expect(page).toHaveURL(/poth/u);
    expect(posts).toEqual([]);
  });
});

test("two tabs: starting voice in one tab stops listening in the other", async ({ context }) => {
  const one = await context.newPage();
  const two = await context.newPage();
  for (const page of [one, two]) { await setup(page); await page.goto("/ask"); }
  await script(one, { interim: ["open"], final: "open poth", delay: 1500 });
  await fab(one).click();
  await expect(panel(one).getByRole("group", { name: "Hearing (not final)" })).toBeVisible();
  await script(two, { error: "no-speech", delay: 50 });
  await fab(two).click();
  await expect(panel(one).getByRole("group", { name: "Hearing (not final)" })).toHaveCount(0);
  await one.waitForTimeout(3500);
  await expect(one).toHaveURL(/\/ask$/);
});

test("phone: bottom sheet fits 320 px, help works, axe passes in both contrast modes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/poth");
  await openTyped(page);
  await panel(page).getByRole("button", { name: "Voice settings" }).click();
  await panel(page).getByRole("button", { name: "What can I say here?" }).click();
  await expect(panel(page).getByText(/Find care in Gazipur/)).toBeVisible();
  const box = await panel(page).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  for (const contrast of ["standard", "more"]) {
    await page.evaluate((value) => { document.documentElement.dataset.contrast = value; }, contrast);
    const results = await new AxeBuilder({ page }).include(".prohor-voice").analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  }
});

test("the voice-intent route refuses cross-site calls and never sends urgent words to a model", async ({ request }) => {
  const cross = await request.post("/api/ai/voice-intent", { headers: { Origin: "https://evil.example" }, data: { transcript: "open barta" } });
  expect(cross.status()).toBe(403);
  const urgent = await request.post("/api/ai/voice-intent", { data: { transcript: "রক্ত যাচ্ছে অনেক" } });
  const body = await urgent.json();
  expect(body.call.name).toBe("show_help");
  expect(body.source).toBe("safety");
});

test("one sentence proposes two settings; Confirm applies both and Poth search text survives", async ({ page }) => {
  await page.goto("/poth");
  const search = page.locator('input[type="search"]').first();
  await search.fill("মিরপুর");
  await openTyped(page);
  await run(page, "লেখা বড় করো আর নড়াচড়া কমাও");
  const changes = panel(page).locator(".prohor-voice-changes input[type=checkbox]");
  await expect(changes).toHaveCount(2);
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  await panel(page).getByRole("button", { name: "Confirm" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-scale", "large");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("prohor-access-preferences-v1") ?? "{}"));
  expect(saved.textScale).toBe("large");
  expect(saved.reducedMotion).toBe(true);
  await expect(search).toHaveValue("মিরপুর");
});

test("an emergency phrase opens the urgent card in one step with 999 and her saved donors; nothing dials", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("prohor-first-24h-v1", JSON.stringify({ birthAt: null, donors: [{ name: "Karim (synthetic)", phone: "+8801800000000", group: "O+" }], checkins: false })));
  await page.goto("/");
  await openTyped(page);
  await run(page, "রক্ত যাচ্ছে");
  await expect(panel(page).getByRole("link", { name: /Call 999/ })).toHaveAttribute("href", "tel:999");
  await expect(panel(page).getByRole("link", { name: "Call Karim (synthetic)" })).toHaveAttribute("href", "tel:+8801800000000");
});

test("module voice moments: a low day opens calm help, a place becomes Poth filters, a family plan opens roles", async ({ page }) => {
  await page.goto("/");
  await openTyped(page);
  await run(page, "আজ মনটা ভালো নেই");
  await expect(page).toHaveURL(/\/safety\/calm$/);
  await expect(page.locator("[data-talk-to-someone]")).toBeVisible();
  await openTyped(page);
  await run(page, "গাজীপুরে মাতৃ সেবা কেন্দ্র");
  await expect(page).toHaveURL(/\/poth/);
  await expect(page.locator("main").getByRole("button", { name: /(?:Gazipur|গাজীপুর).*(?:Remove|সরান)/ })).toBeVisible();
  await openTyped(page);
  await run(page, "show my husband my plan");
  await expect(page).toHaveURL(/\/bondhon#bondhon-roles$/);
});

// The decision step on (as by default), its answer stubbed: the real panel, read-back, save request and navigation run.
async function deciding(page: Page, call: { name: string; args: object }) {
  const asked: string[] = [], saved: { url: string; body: unknown }[] = [];
  await page.addInitScript(() => localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: true })));
  await page.route("**/api/ai/voice-intent", (route) => { asked.push(route.request().postDataJSON().transcript); return route.fulfill({ json: { call, source: "model" } }); });
  await page.route("**/api/me", (route) => route.fulfill({ json: { data: { id: "11111111-1111-4111-8111-111111111111", role: "mother" } } }));
  for (const url of ["**/api/care-recipients", "**/api/care-records", "**/api/care-requests**"]) await page.route(url, (route) => route.fulfill({ json: { data: [] } }));
  await page.route("**/api/jibonrekha", (route) => route.request().method() === "GET" ? route.fulfill({ json: { pregnancies: [], observations: [] } })
    : (saved.push({ url: "jibonrekha", body: route.request().postDataJSON() }), route.fulfill({ status: 201, json: { saved: true } })));
  await page.route("**/api/hydration", (route) => { saved.push({ url: "hydration", body: route.request().postDataJSON() }); return route.fulfill({ status: 201, json: { saved: true } }); });
  return { asked, saved };
}

test("500 ml of water: decided, read back, saved only after her yes, then Shusthota opens", async ({ page }) => {
  const { asked, saved } = await deciding(page, { name: "log_water", args: { ml: 500 } });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "ajke ami 500ml pani khelam eita amar daily routine e add koro");
  await expect(panel(page).getByText(/Add 500 ml of water/u).first()).toBeVisible();
  expect(saved).toEqual([]);
  await run(page, "yes");
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ url: "hydration", body: { amountMl: 500 } });
  expect(asked).toHaveLength(1); // "yes" is not sent to the decision step
  await expect(page).toHaveURL(/shusthota|sign-in/u, { timeout: 20_000 }); // the page itself asks a signed-out test browser to sign in
});

test("a question about her own request is placed by the decision step, not taken for a health question", async ({ page }) => {
  const { asked } = await deciding(page, { name: "request_status", args: {} });
  const barta = bartaQuestions(page);
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "ডাক্তার কি আমার অনুরোধ দেখেছে");
  await expect(panel(page).getByText(/You have no requests yet/u).first()).toBeVisible();
  expect(asked).toHaveLength(1); expect(barta).toEqual([]);
});

test("her closing pause is used: her words are placed before the turn ends, once, and nothing runs early", async ({ page }) => {
  const { asked, saved } = await deciding(page, { name: "log_water", args: { ml: 500 } });
  await page.goto("/ask");
  // Her words arrive at once; the turn ends 2.4 s later.
  await page.evaluate(() => {
    const w = window as unknown as { SpeechRecognition: { prototype: { start(): void } } };
    w.SpeechRecognition.prototype.start = function (this: { onstart?: () => void; onresult?: (e: unknown) => void; onend?: () => void }) {
      setTimeout(() => this.onstart?.(), 10);
      setTimeout(() => this.onresult?.({ results: [Object.assign([{ transcript: "ajke ami 500ml pani khelam" }], { isFinal: true })] }), 50);
      setTimeout(() => this.onend?.(), 2_450);
    };
  });
  await fab(page).click();
  await expect.poll(() => asked.length, { timeout: 2_300, intervals: [50] }).toBe(1); // during the pause
  await expect(panel(page).getByText(/Add 500 ml of water/u)).toHaveCount(0);
  await expect(panel(page).getByText(/Add 500 ml of water/u).first()).toBeVisible({ timeout: 10_000 });
  expect(asked).toEqual(["ajke ami 500ml pani khelam"]); expect(saved).toEqual([]);
});

test("words for her diary: read back, saved to her diary after her yes, never sent to the decision step or to Barta", async ({ page }) => {
  const { asked } = await deciding(page, { name: "ask_barta", args: { text: "wrong" } });
  const barta = bartaQuestions(page);
  const entries: { text?: string }[] = [];
  await page.route("**/api/diary", (route) => { if (route.request().method() === "POST") entries.push(route.request().postDataJSON()); return route.fulfill({ status: 201, json: { saved: true } }); });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "এই প্রহর তুমি কি আজকে আমার ডায়েরিতে লিখে দিতে পারবা যে আমি আজকে খুব ভালো আছি");
  await expect(panel(page).getByText(/Save this in your private diary/u).first()).toBeVisible();
  expect(entries).toEqual([]);
  await run(page, "হ্যাঁ");
  await expect.poll(() => entries.length).toBe(1);
  expect(entries[0].text).toBe("আমি আজকে খুব ভালো আছি".normalize("NFKC"));
  expect(asked).toEqual([]); expect(barta).toEqual([]);
});

test("a request asked politely is decided, not dropped into Barta; the rules' guess is only the fallback", async ({ page }) => {
  const { asked } = await deciding(page, { name: "log_water", args: { ml: 500 } });
  const barta = bartaQuestions(page);
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "আমি ৫০০ মিলি পানি খেলাম লিখে দাও");
  await expect(panel(page).getByText(/Add 500 ml of water/u).first()).toBeVisible();
  expect(asked).toHaveLength(1); expect(barta).toEqual([]);
});

test("a browser that saved the old default (decision step off) uses the decision step; her own switch-off is kept", async ({ page }) => {
  const { asked } = await deciding(page, { name: "log_water", args: { ml: 500 } });
  await page.addInitScript(() => { if (!sessionStorage.getItem("old")) { sessionStorage.setItem("old", "1"); localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: false, wakeOffer: false })); } else if (sessionStorage.getItem("old") === "2") localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: false, aiChosen: true })); });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "ajke ami 500ml pani khelam");
  await expect(panel(page).getByText(/Add 500 ml of water/u).first()).toBeVisible();
  expect(asked).toHaveLength(1);
  await page.evaluate(() => sessionStorage.setItem("old", "2"));
  await page.reload();
  await openTyped(page);
  await run(page, "ajke ami 500ml pani khelam");
  await page.waitForTimeout(1_500);
  expect(asked).toHaveLength(1);
});

test("her diary words are shown to check, but never sent to the online voice", async ({ page }) => {
  await deciding(page, { name: "clarify", args: {} });
  // No voice on the device, as for Bangla on most laptops: the reply is made online.
  await page.addInitScript(() => { localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: true, slow: false, ai: true })); speechSynthesis.getVoices = () => []; });
  const spoken: string[] = [];
  await page.route("**/api/ai/barta-audio", (route) => { spoken.push(route.request().postData() ?? ""); return route.fulfill({ status: 503, json: {} }); });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "write in my diary that I feel wonderful today");
  await expect(panel(page).getByText(/private diary: "I feel wonderful today"/u).first()).toBeVisible();
  await expect.poll(() => spoken.some((body) => /private diary/u.test(body))).toBe(true);
  expect(spoken.join(" ")).not.toContain("wonderful");
});
