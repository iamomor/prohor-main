import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Prohor Voice end to end. Speech is simulated with a scripted stand-in for the browser's
// SpeechRecognition (interim then final results), so the real parser, planner, handoffs and UI run.
// Not covered here: real microphones, recognition accuracy, TalkBack/VoiceOver, phones.

type Script = { interim?: string[]; final?: string; error?: string; delay?: number };

async function setup(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("voice-test-init")) {
      localStorage.setItem("prohor-access-preferences-v1", JSON.stringify({ language: "en", _schemaVersion: 4 }));
      localStorage.setItem("prohor-voice-settings-v1", JSON.stringify({ speak: false, slow: false, ai: false }));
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
        if (script.final !== undefined || script.interim) w.__voice = { delay: script.delay };
        const step = script.delay ?? 120;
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
  await panel(page).getByRole("textbox").fill(command);
  await panel(page).getByRole("button", { name: /^(Run|Use these words)$/ }).click();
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
  await expect(panel(page).getByText("Hearing (not final)")).toBeVisible();
  await expect(panel(page).getByText("Hey Prohor, open Bar", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/safety$/); // nothing ran from interim text
  await expect(page).toHaveURL(/\/ask$/);
  await expect(panel(page).getByLabel("What I heard (you can edit)")).toHaveValue("Hey Prohor, open Bartha.");
  await expect(panel(page).getByText("Barta is open.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("H1");
});

test("speech: Bangla words and Bangla digits are preserved in the draft preview", async ({ page }) => {
  await page.goto("/");
  await script(page, { final: "বার্তায় লেখো আমার ওজন ৬০ কেজি" });
  await fab(page).click();
  await expect(panel(page).getByLabel("What I heard (you can edit)")).toHaveValue("বার্তায় লেখো আমার ওজন ৬০ কেজি");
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
  await panel(page).getByRole("button", { name: "Run" }).click();
  await expect(panel(page).getByRole("region", { name: "What I'll do" })).toContainText("smaller");
});

test("Stop drops a late result: no navigation happens after Stop", async ({ page }) => {
  await page.goto("/safety");
  await script(page, { interim: ["open"], final: "open barta", delay: 700 });
  await fab(page).click();
  await expect(panel(page).getByText("Hearing (not final)")).toBeVisible();
  await panel(page).getByRole("button", { name: "Use text" }).click();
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

test("a diary draft is refused before sign-in and the words are not kept", async ({ page }) => {
  await page.goto("/");
  await openTyped(page);
  await run(page, "write in my diary I feel low today");
  await expect(panel(page).getByText(/Your diary is private/)).toBeVisible();
  await expect(panel(page).locator("blockquote")).toHaveCount(0);
});

test("unknown words offer a choice with the model off; Escape closes and returns focus", async ({ page }) => {
  const intent: string[] = [];
  page.on("request", (request) => { if (request.url().includes("/api/ai/voice-intent")) intent.push(request.url()); });
  await page.goto("/ask");
  await openTyped(page);
  await run(page, "banana purple");
  await expect(panel(page).getByRole("button", { name: "Barta" })).toBeVisible();
  expect(intent).toEqual([]); // AI help is off unless she turns it on
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(fab(page)).toBeFocused();
});

test("two tabs: starting voice in one tab stops listening in the other", async ({ context }) => {
  const one = await context.newPage();
  const two = await context.newPage();
  for (const page of [one, two]) { await setup(page); await page.goto("/ask"); }
  await script(one, { interim: ["open"], final: "open poth", delay: 1500 });
  await fab(one).click();
  await expect(panel(one).getByText("Hearing (not final)")).toBeVisible();
  await script(two, { error: "no-speech", delay: 50 });
  await fab(two).click();
  await expect(panel(one).getByText("Hearing (not final)")).toHaveCount(0);
  await one.waitForTimeout(3500);
  await expect(one).toHaveURL(/\/ask$/);
});

test("phone: bottom sheet fits 320 px, help works, axe passes in both contrast modes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/poth");
  await openTyped(page);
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
