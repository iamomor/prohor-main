import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { getBartaGlobalSelector } = await loadTs(
  new URL("../../src/features/barta/global-selector.ts", import.meta.url),
  { 'import "server-only";': "" },
);

test("dataset-selection AI needs the same explicit consent as web answers", async (t) => {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  process.env.GEMINI_API_KEY = "synthetic-key";
  delete process.env.PROHOR_BARTA_GLOBAL_AI;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "NONE" }] } }] });
  });

  // Consent absent or off: no selector at all, so no question text can
  // reach Gemini/OpenRouter; deterministic dataset matching is the fallback.
  assert.equal(getBartaGlobalSelector(), undefined);
  assert.equal(getBartaGlobalSelector(false), undefined);
  assert.equal(calls, 0);

  const select = getBartaGlobalSelector(true);
  assert.equal(typeof select, "function");
  assert.equal(await select("গর্ভাবস্থায় চুলে রং করা যাবে?", [{ id: "hair", example: "Hair dye" }]), null);
  assert.equal(calls, 1);

  // The kill switch still wins over consent.
  process.env.PROHOR_BARTA_GLOBAL_AI = "off";
  assert.equal(getBartaGlobalSelector(true), undefined);
});

test("chat route only enables the selector with server-checked consent", () => {
  const route = readFileSync(new URL("../../src/app/api/ai/chat/route.ts", import.meta.url), "utf8");
  assert.match(route, /select: webConsent === true \? getBartaGlobalSelector\(true\) : undefined/);
  assert.match(route, /consent: webConsent === true/);
});

test("chip sends cannot use stale web consent, and history delete uses the agreed contract", () => {
  const starter = readFileSync(new URL("../../src/features/barta/BartaChatStarter.tsx", import.meta.url), "utf8");
  // sendQuestion must re-create when the toggle changes. Extra deps after
  // webConsent (siteLanguage, for the history-saved notice) are fine; what
  // matters is webConsent itself is captured fresh, never stale.
  assert.match(starter, /\}, \[onTopicPicked, turns, question, busy, previousChunkId, answerLanguage, saveHistory, account, prefs, webConsent(?:, [^\]]+)?\]\);/);
  // DELETE /api/barta/history with a JSON { conversationId } body.
  assert.match(starter, /fetch\("\/api\/barta\/history", \{\s+method: "DELETE",/);
  assert.match(starter, /body: JSON\.stringify\(\{ conversationId: id \}\)/);
  // A failed delete keeps the row and says so; success is never faked.
  // The server's own error message is surfaced, the previous list is
  // restored, and the notice says the conversation is still saved.
  assert.match(starter, /if \(!response\.ok\) throw new Error\(readErrorMessage\(body\)\)/);
  assert.match(starter, /setSavedTurns\(previous\);/);
  assert.match(starter, /Could not delete\. The conversation is still saved\./);
});
