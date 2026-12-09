// Run: node --test src/features/voice/voice-speak.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { fetchReadBack } = await loadTs(new URL("./voice-speak.ts", import.meta.url));
const fake = (response) => { const calls = []; return { calls, impl: async (url, init) => { calls.push({ url, init }); return response; } }; };

test("asks the audio route for a read-back of at most 300 characters", async () => {
  const f = fake(new Response(new Uint8Array(8), { headers: { "Content-Type": "audio/mpeg" } }));
  const blob = await fetchReadBack("ক".repeat(400), "bn", f.impl);
  assert.ok(blob);
  assert.equal(f.calls[0].url, "/api/ai/barta-audio");
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { text: "ক".repeat(300), language: "bn", readBack: true });
});

test("no audio when signed out, unconfigured, offline, or the answer is not audio", async () => {
  for (const response of [new Response(null, { status: 401 }), new Response(null, { status: 503 }), Response.json({ message: "x" })])
    assert.equal(await fetchReadBack("হ্যাঁ বা না বলুন", "bn", fake(response).impl), null);
  assert.equal(await fetchReadBack("x", "en", async () => { throw new Error("offline"); }), null);
  assert.equal(await fetchReadBack("   ", "en", fake(new Response(new Uint8Array(8))).impl), null);
});

const { speechChunks } = await loadTs(new URL("./voice-speak.ts", import.meta.url));

test("a long answer is read in sentence pieces that each fit one read-back", () => {
  const sentence = "গর্ভাবস্থায় আয়রনসমৃদ্ধ খাবার খাওয়া জরুরি। ";
  const pieces = speechChunks(sentence.repeat(20));
  assert.ok(pieces.length > 1);
  for (const piece of pieces) { assert.ok(piece.length <= 300, String(piece.length)); assert.match(piece, /।$/u, "pieces end at a sentence"); }
  assert.equal(pieces.join(" ").replace(/\s+/gu, " "), sentence.repeat(20).trim().replace(/\s+/gu, " "));
});

test("one very long sentence is split at a space, never mid-word", () => {
  const words = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
  const pieces = speechChunks(words);
  for (const piece of pieces) { assert.ok(piece.length <= 300); assert.doesNotMatch(piece, /^\s|\s$/u); }
  assert.equal(pieces.join(" "), words);
  assert.deepEqual(speechChunks("  "), []);
});

test("the same read-back is fetched once per visit (fixed prompts play at once the second time)", async () => {
  const f = fake(new Response(new Uint8Array(8), { headers: { "Content-Type": "audio/wav" } }));
  const impl = async (url, init) => { await f.impl(url, init); return new Response(new Uint8Array(8), { headers: { "Content-Type": "audio/wav" } }); };
  const a = await fetchReadBack("জি, বলুন।", "bn", impl);
  const b = await fetchReadBack("জি, বলুন।", "bn", impl);
  assert.ok(a && b);
  assert.equal(f.calls.length, 1);
  await fetchReadBack("জি, বলুন।", "en", impl);
  assert.equal(f.calls.length, 2, "another language is another clip");
});

test("a failed read-back is not remembered, so the next try asks again", async () => {
  let calls = 0;
  const impl = async () => { calls += 1; return new Response("{}", { status: 502, headers: { "Content-Type": "application/json" } }); };
  assert.equal(await fetchReadBack("আবার চেষ্টা", "bn", impl), null);
  assert.equal(await fetchReadBack("আবার চেষ্টা", "bn", impl), null);
  assert.equal(calls, 2);
});
