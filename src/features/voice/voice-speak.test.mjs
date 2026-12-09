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
