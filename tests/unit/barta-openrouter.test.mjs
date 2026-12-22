import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { getBartaOpenRouterSelector } = await loadTs(
  new URL("../../src/features/barta/openrouter-intent.ts", import.meta.url),
  { 'import "server-only";': "" },
);

test("selector retries a busy model, keeps private words local and rejects generated prose", async t => {
  process.env.OPENROUTER_API_KEY = "synthetic";
  process.env.BARTA_OPENROUTER_MODEL = "demo/first:free";
  process.env.BARTA_OPENROUTER_FALLBACK_MODEL = "openrouter/free";
  const requests = [];
  let content = "0";
  t.mock.method(globalThis, "fetch", async (_, init) => {
    requests.push(JSON.parse(init.body));
    if (requests.length === 1) return new Response(null, { status: 429 });
    return Response.json({ choices: [{ message: { content } }] });
  });
  const select = getBartaOpenRouterSelector();
  const ask = () => select("privateMarker birth plan", [{ id: "birthPlan", example: "Visit", evidence: "Birth plan" }]);
  assert.equal(await ask(), "birthPlan");
  assert.equal(requests.length, 2);
  assert.equal(requests[1].reasoning.enabled, false);
  assert.doesNotMatch(JSON.stringify(requests), /privateMarker/i);
  content = "0 with advice";
  assert.equal(await ask(), null);
});
