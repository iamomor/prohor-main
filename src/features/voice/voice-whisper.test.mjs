// Run: node --test src/features/voice/voice-whisper.test.mjs
// Whisper writes her finished turn; the browser still listens live. Fetch is injected, so no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { whisperOn, transcribeTurn, turnText } = await loadTs(new URL("./voice-whisper.ts", import.meta.url));

test("asks the server once which service writes her words (OpenAI or OpenRouter); any failure means off", async () => {
  let calls = 0;
  const on = async () => { calls += 1; return Response.json({ whisper: true, via: "openrouter" }); };
  assert.equal(await whisperOn(on), "openrouter");
  assert.equal(await whisperOn(on), "openrouter");
  assert.equal(calls, 1, "asked once per page");
  assert.equal(await whisperOn(async () => Response.json({ whisper: true, via: "openai" }), true), "openai");
  assert.equal(await whisperOn(async () => Response.json({ whisper: false, via: null }), true), null);
  assert.equal(await whisperOn(async () => Response.json({ whisper: true, via: "elsewhere" }), true), null, "an unknown service is never named in consent");
  assert.equal(await whisperOn(async () => new Response("x", { status: 500 }), true), null);
  assert.equal(await whisperOn(async () => { throw new Error("offline"); }, true), null);
});

test("sends the clip as WAV in her language and returns the trimmed text", async () => {
  let seen;
  const fetchImpl = async (url, init) => { seen = { url, type: init.headers["Content-Type"], body: init.body }; return Response.json({ text: "  আমি নতুন একাউন্ট খুলব \n" }); };
  const clip = new Blob([new Uint8Array(64)], { type: "audio/wav" });
  assert.equal(await transcribeTurn(clip, "bn", fetchImpl), "আমি নতুন একাউন্ট খুলব");
  assert.equal(seen.url, "/api/ai/transcribe?lang=bn"); assert.equal(seen.type, "audio/wav"); assert.equal(seen.body, clip);
  assert.equal(await transcribeTurn(clip, "en", async () => Response.json({ text: "" })), null, "nothing written is null");
  assert.equal(await transcribeTurn(clip, "en", async () => new Response("{}", { status: 503 })), null);
  assert.equal(await transcribeTurn(clip, "en", async () => { throw new Error("offline"); }), null);
});

test("the turn's text: Whisper's words, after any words she said while interrupting; the browser's if Whisper had none", () => {
  assert.equal(turnText({ whisper: "আমি নতুন একাউন্ট খুলব", browser: "আমি নতুন একাউন্ট খুলবো", carry: "" }), "আমি নতুন একাউন্ট খুলব");
  assert.equal(turnText({ whisper: "একাউন্ট খুলব", browser: "আমি নতুন একাউন্ট খুলব", carry: "আমি নতুন" }), "আমি নতুন একাউন্ট খুলব");
  assert.equal(turnText({ whisper: null, browser: "আমি নতুন একাউন্ট খুলবো", carry: "" }), "আমি নতুন একাউন্ট খুলবো");
  assert.equal(turnText({ whisper: "Thank you for watching.", browser: "", carry: "" }), "", "the browser heard nothing: no turn, whatever Whisper invents from silence");
});

test("Whisper never replaces words PROHOR understood with words it does not", () => {
  const understood = (text) => text === "open barta";
  assert.equal(turnText({ whisper: "Open BARDA", browser: "open barta", carry: "" }, understood), "open barta");
  assert.equal(turnText({ whisper: "open barta", browser: "open barter", carry: "" }, understood), "open barta");
  assert.equal(turnText({ whisper: "clearer words", browser: "unclear", carry: "" }, understood), "clearer words");
});
