// Run: node voice-commands.test.mjs   (Node 22+, no dependencies)
import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";

const js = stripTypeScriptTypes(readFileSync(new URL("./voice-commands.ts", import.meta.url), "utf8"));
writeFileSync(new URL("./.voice-commands.mjs", import.meta.url), js);
const { parseVoiceCommand: p } = await import("./.voice-commands.mjs");

const cases = [
  ["Hey Prohor, open Barta", { type: "open", module: "barta" }],
  ["Hey Prohor, open Sanket", { type: "open", module: "shonket" }],
  ["হেই প্রহর, সংকেত খোলো", { type: "open", module: "shonket" }],
  ["প্রহর বার্তা খুলুন", { type: "open", module: "barta" }],
  ["open jibon rekha", { type: "open", module: "jibonrekha" }],
  ["poth", { type: "open", module: "poth" }],
  ["Hey Prohor, write আমি কেমন আছি on Barta", { type: "write", text: "আমি কেমন আছি", module: "barta" }],
  ["বার্তায় লেখো আমি কেমন আছি", { type: "write", text: "আমি কেমন আছি", module: "barta" }],
  ["আমি কেমন আছি বার্তায় লিখে দাও", { type: "write", text: "আমি কেমন আছি", module: "barta" }],
  ["write I feel tired", { type: "write", text: "I feel tired" }],
  ["write meet me in the garden", { type: "write", text: "meet me in the garden" }],
  ["Hey Prohor, read aloud", { type: "read_aloud" }],
  ["পড়ে শোনাও", { type: "read_aloud" }],
  ["থামো", { type: "stop" }],
  ["go back", { type: "back" }],
  ["লেখা বড় করো", { type: "text_size", delta: 1 }],
  ["what can I say", { type: "help" }],
  ["Hey Prohor", { type: "help" }],
  // Urgent beats dictation and navigation.
  ["জরুরি", { type: "urgent" }],
  ["write emergency on barta", { type: "urgent" }],
  ["call 999", { type: "urgent" }],
  ["what is the weather", { type: "unknown", text: "what is the weather" }],
];

let failed = 0;
for (const [input, expected] of cases) {
  try { assert.deepEqual(p(input), expected); }
  catch { failed++; console.log("FAIL", JSON.stringify(input), "->", JSON.stringify(p(input))); }
}
console.log(`${cases.length - failed}/${cases.length} pass`);
process.exit(failed ? 1 : 0);
