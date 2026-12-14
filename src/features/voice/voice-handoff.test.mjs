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

test("Barta's answer is relayed as Barta's, with its source, then PROHOR asks if she wants more", () => {
  assert.equal(h.bartaRelay("Eat small meals often.", "WHO ANC guideline", "en"),
    "Barta says: Eat small meals often. Source: WHO ANC guideline. Do you want to know anything else?");
  assert.equal(h.bartaRelay("অল্প করে বারবার খান।", "", "bn"), "বার্তা বলেছে: অল্প করে বারবার খান। আর কিছু জানতে চান?");
});

test("the relay drops Barta's on-screen prompt for topic buttons, which are not read out", () => {
  assert.equal(h.bartaRelay("I don't have an answer for this one. Try a few different words, or start with one of these:", "", "en"),
    "Barta says: I don't have an answer for this one. Do you want to know anything else?");
});

test("PROHOR hearing the tail of its own reply is not her answer; her short yes or no is", async () => {
  const { heardItself } = await loadTs(new URL("./voice-handoff.ts", import.meta.url));
  const spoken = "বার্তা বলেছে: আপনার প্রশ্নের কাছাকাছি যাচাই করা তথ্য আছে। আর কিছু জানতে চান?";
  assert.equal(heardItself("কাছাকাছি যা", spoken), true);
  assert.equal(heardItself("আর কিছু জানতে চান", spoken), true);
  assert.equal(heardItself("না", spoken), false);
  assert.equal(heardItself("হ্যাঁ", spoken), false);
  assert.equal(heardItself("আমি কি ডিম খেতে পারি", spoken), false);
});
