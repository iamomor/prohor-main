// Run: node --test src/features/voice/voice-handoff.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const h = await loadTs(new URL("./voice-handoff.ts", import.meta.url));

test("a handoff is used once", () => {
  h.setVoiceHandoff({ type: "draft", module: "barta", text: "hi" }, null, 0);
  assert.deepEqual(h.takeVoiceHandoff("draft", undefined, 10), { type: "draft", module: "barta", text: "hi" });
  assert.equal(h.takeVoiceHandoff("draft", undefined, 20), null);
});

test("a handoff expires after 60 seconds", () => {
  h.setVoiceHandoff({ type: "search_poth", text: "gazipur" }, null, 0);
  assert.equal(h.takeVoiceHandoff("search_poth", undefined, 60_001), null);
});

test("another module cannot take it", () => {
  h.setVoiceHandoff({ type: "draft", module: "shusthota", text: "private" }, null, 0);
  assert.equal(h.takeVoiceHandoff("draft", (x) => x.module === "barta", 5), null);
  assert.equal(h.takeVoiceHandoff("search_poth", undefined, 5), null);
  assert.equal(h.takeVoiceHandoff("draft", (x) => x.module === "shusthota", 5).text, "private");
});

test("navigating somewhere else drops the handoff; the destination keeps it", () => {
  h.setVoiceHandoff({ type: "draft", module: "barta", text: "x" }, "/ask", 0);
  h.clearVoiceHandoffUnlessFor("/ask", 5);
  assert.equal(h.takeVoiceHandoff("draft", undefined, 6).text, "x");
  h.setVoiceHandoff({ type: "draft", module: "barta", text: "y" }, "/ask", 0);
  h.clearVoiceHandoffUnlessFor("/poth", 5);
  assert.equal(h.takeVoiceHandoff("draft", undefined, 6), null);
});

test("peek reads without removing, so a doubled render cannot lose or duplicate the draft", () => {
  h.setVoiceHandoff({ type: "draft", module: "barta", text: "x", mode: "replace" }, null, 0);
  assert.equal(h.peekVoiceHandoff("draft", (d) => d.module === "barta", 5).text, "x");
  assert.equal(h.peekVoiceHandoff("draft", (d) => d.module === "barta", 6).text, "x");
  assert.equal(h.peekVoiceHandoff("draft", (d) => d.module === "shusthota", 6), null);
  assert.equal(h.takeVoiceHandoff("draft", undefined, 7).mode, "replace");
  assert.equal(h.peekVoiceHandoff("draft", undefined, 8), null);
  h.setVoiceHandoff({ type: "search_poth", text: "y" }, null, 0);
  assert.equal(h.peekVoiceHandoff("search_poth", undefined, 60_001), null);
});
