// Run: node --test src/features/voice/voice-intent.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { loadTs } from "./load-ts.mjs";

const require = createRequire(import.meta.url);
const zodUrl = new URL(`file://${require.resolve("zod")}`).href;
// voice-intent imports the parser's module list; load it first into the same temporary folder.
await loadTs(new URL("./voice-commands.ts", import.meta.url));
const v = await loadTs(new URL("./voice-intent.ts", import.meta.url), {
  'from "zod"': `from "${zodUrl}"`,
  'from "./voice-commands"': 'from "./voice-commands.mjs"',
});
const t = "আমার রিপোর্টটা একটু বুঝিয়ে বলো তো";

test("a valid open_module call passes", () => {
  assert.deepEqual(v.validateVoiceToolCall({ name: "open_module", args: { module: "bujhi" } }, t), { name: "open_module", args: { module: "bujhi" } });
});
test("an unknown tool becomes clarify", () => {
  assert.equal(v.validateVoiceToolCall({ name: "dial", args: { number: "999" } }, t).name, "clarify");
  assert.equal(v.validateVoiceToolCall({ name: "send_message", args: {} }, t).name, "clarify");
});
test("extra or invented arguments become clarify", () => {
  assert.equal(v.validateVoiceToolCall({ name: "open_module", args: { module: "bujhi", url: "https://x" } }, t).name, "clarify");
  assert.equal(v.validateVoiceToolCall({ name: "open_module", args: { module: "pharmacy" } }, t).name, "clarify");
});
test("draft text must be her own words", () => {
  assert.equal(v.validateVoiceToolCall({ name: "start_draft", args: { module: "barta", text: "রিপোর্টটা একটু বুঝিয়ে" } }, t).name, "start_draft");
  assert.equal(v.validateVoiceToolCall({ name: "start_draft", args: { module: "barta", text: "Your hemoglobin is low" } }, t).name, "clarify");
});
test("a phone number or link the mother did not say becomes clarify", () => {
  assert.equal(v.validateVoiceToolCall({ name: "search_poth", args: { text: "call 01711000000" } }, "find care call 01711000000 please").name, "search_poth");
  assert.equal(v.validateVoiceToolCall({ name: "search_poth", args: { text: "www.clinic.com" } }, "find a clinic").name, "clarify");
});
test("null and garbage become clarify", () => {
  for (const raw of [null, undefined, "open", 42, { args: {} }]) assert.equal(v.validateVoiceToolCall(raw, t).name, "clarify");
});
