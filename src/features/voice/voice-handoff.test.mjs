// Run: node --test src/features/voice/voice-handoff.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const h = await loadTs(new URL("./voice-handoff.ts", import.meta.url));

test("a handoff is used once", () => {
  h.setVoiceHandoff({ type: "draft", module: "barta", text: "hi" }, 0);
  assert.deepEqual(h.takeVoiceHandoff("draft", undefined, 10), { type: "draft", module: "barta", text: "hi" });
  assert.equal(h.takeVoiceHandoff("draft", undefined, 20), null);
});

test("a handoff expires after 60 seconds", () => {
  h.setVoiceHandoff({ type: "search_poth", text: "gazipur" }, 0);
  assert.equal(h.takeVoiceHandoff("search_poth", undefined, 60_001), null);
});

test("another module cannot take it", () => {
  h.setVoiceHandoff({ type: "draft", module: "shusthota", text: "private" }, 0);
  assert.equal(h.takeVoiceHandoff("draft", (x) => x.module === "barta", 5), null);
  assert.equal(h.takeVoiceHandoff("search_poth", undefined, 5), null);
  assert.equal(h.takeVoiceHandoff("draft", (x) => x.module === "shusthota", 5).text, "private");
});
