// Bondhon QA fix round: wizard draft shape, sentence shortcuts, opened-count.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const load = async path => import("data:text/javascript," +
  encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), "utf8"))));
const d = await load("../../src/features/bondhon/bondhon-draft.ts");
const v = await load("../../src/features/bondhon/bondhon-view.ts");

const full = {
  version: 1, savedAt: "2026-12-24T00:00:00.000Z", step: 3, purposeKey: "visit",
  purpose: "সাক্ষাতের প্রস্তুতি", ownPurpose: false, message: "আমার প্রশ্ন", recipient: "abc",
  method: "call", hours: 1, allowReplies: true, needs: ["written"],
  selection: { "maternal_observation/x": ["measurement"] }, consult: false,
};

test("a saved draft round-trips every wizard choice", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(d.parseBondhonDraft(full))), full);
});

test("empty or foreign payloads are not drafts; junk is trimmed safely", () => {
  assert.equal(d.parseBondhonDraft(null), null);
  assert.equal(d.parseBondhonDraft({ ...full, version: 2 }), null);
  assert.equal(d.parseBondhonDraft({ ...full, message: "", purpose: "", purposeKey: "", recipient: "", needs: [], selection: {}, step: 0 }), null);
  const junk = d.parseBondhonDraft({ ...full, step: 99, hours: 5, method: "pigeon", message: "x".repeat(5000) });
  assert.equal(junk.step, 3);
  assert.equal(junk.hours, 24);
  assert.equal(junk.method, "text");
  assert.equal(junk.message.length, 1000);
});

test("sentence shortcuts add once, remove cleanly, never silently cut", () => {
  const once = d.addSentence("", "Please explain in plain language.");
  assert.equal(once.text, "Please explain in plain language.");
  const twice = d.addSentence(once.text, "Please explain in plain language.");
  assert.equal(twice.added, false);
  assert.equal(twice.text, once.text);
  const joined = d.addSentence("My words.  ", "Second sentence.");
  assert.equal(joined.text, "My words.\nSecond sentence.");
  assert.equal(d.hasSentence(joined.text, "Second sentence."), true);
  assert.equal(d.removeSentence(joined.text, "Second sentence."), "My words.");
  const tooLong = d.addSentence("x".repeat(990), "y".repeat(50));
  assert.equal(tooLong.tooLong, true);
  assert.equal(tooLong.text.length, 990);
});

test("provider auto-refresh does not inflate the opened count", () => {
  const at = minutes => new Date(Date.parse("2026-12-24T00:00:00Z") + minutes * 60_000).toISOString();
  const audit = [0, 0.5, 1, 1.5, 2, 30, 30.5].map((m, i) => ({
    id: String(i), action: "request.provider_read", actor: "provider", occurredAt: at(m), policyVersion: 1,
  }));
  const opens = v.providerOpens(audit);
  assert.equal(opens.count, 2);
  assert.equal(opens.lastAt, at(30.5));
});
