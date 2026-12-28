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

test("Phase 1 tools: values and words must come from what she said", () => {
  assert.equal(v.validateVoiceToolCall({ name: "save_measurement", args: { kind: "hemoglobin", values: ["12.5"] } }, "hemoglobin eleven point two").name, "clarify");
  assert.equal(v.validateVoiceToolCall({ name: "save_measurement", args: { kind: "hemoglobin", values: ["11.2"] } }, "হিমোগ্লোবিন এগারো দশমিক দুই").name, "save_measurement");
  assert.equal(v.validateVoiceToolCall({ name: "save_measurement", args: { kind: "blood_pressure", values: ["120", "80"] } }, "আমার প্রেশারটা আজ ১২০ আর ৮০").name, "save_measurement");
  assert.equal(v.validateVoiceToolCall({ name: "save_measurement", args: { kind: "blood_pressure", values: ["120"] } }, "প্রেশার ১২০ বাই ৮০").name, "clarify"); // needs both
  assert.equal(v.validateVoiceToolCall({ name: "ask_barta", args: { text: "made up words" } }, "আয়রন কেন দরকার").name, "clarify");
  assert.equal(v.validateVoiceToolCall({ name: "ask_barta", args: { text: "আয়রন কেন দরকার" } }, "আচ্ছা আয়রন কেন দরকার").name, "ask_barta");
  assert.equal(v.validateVoiceToolCall({ name: "book_visit", args: { when: "আগামী মঙ্গলবার" } }, "ডাক্তার দেখাতে চাই আগামী মঙ্গলবার").name, "book_visit");
  assert.equal(v.validateVoiceToolCall({ name: "book_visit", args: { when: "next Friday" } }, "ডাক্তার দেখাতে চাই").name, "clarify");
  for (const name of ["request_status", "stop_sharing"]) assert.equal(v.validateVoiceToolCall({ name, args: {} }, "x").name, name);
  assert.equal(v.validateVoiceToolCall({ name: "share_record", args: { record: "hemoglobin" } }, "x").name, "share_record");
});

test("a valid Phase 1 call becomes the same action the rules would give", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(v.toVoiceAction({ name: "save_measurement", args: { kind: "hemoglobin", values: ["11.2"] } }))),
    { type: "save_measurement", measurement: { kind: "hemoglobin", values: ["11.2"], unit: "g/dL" } });
  assert.deepEqual(v.toVoiceAction({ name: "book_visit", args: {} }), { type: "book_visit", when: null });
  assert.deepEqual(v.toVoiceAction({ name: "ask_barta", args: { text: "আয়রন কেন দরকার" } }), { type: "ask_barta", text: "আয়রন কেন দরকার" });
  assert.equal(v.toVoiceAction({ name: "open_module", args: { module: "poth" } }), null); // existing tools keep their own path
});

// The decision model only names what she wants. Every word and number in the action comes from what she said.
const decided = (choice, said) => JSON.parse(JSON.stringify(v.decisionCall(choice, said)));
test("each decision becomes the matching action, filled from her own words", () => {
  for (const [choice, said, want] of [
    ["ask_barta", "ajke amar onk pete betha hocche", { name: "ask_barta", args: { text: "ajke amar onk pete betha hocche" } }],
    ["mood_difficult", "ajke amar mood valo na", { name: "save_mood", args: { mood: "difficult", text: "ajke amar mood valo na" } }],
    ["log_water", "ajke ami 500ml pani khelam eita amar daily routine e add koro", { name: "log_water", args: { ml: 500 } }],
    ["set_pregnancy", "amar 7 mash cholche eita amar profile e add koro", { name: "set_pregnancy", args: { unit: "month", value: 7 } }],
    ["save_measurement", "প্রেশার ১২০ বাই ৮০", { name: "save_measurement", args: { kind: "blood_pressure", values: ["120", "80"] } }],
    ["read_record", "প্রেসার কত ছিল গতবার", { name: "read_record", args: { kind: "blood_pressure" } }],
    ["book_visit", "সিরিয়াল দিয়ে দাও শুক্রবারে সকালে", { name: "book_visit", args: { when: "শুক্রবারে সকালে" } }],
    ["message_doctor", "ডাক্তারকে বলো আমার ওষুধ শেষ হয়ে গেছে", { name: "message_doctor", args: { text: "আমার ওষুধ শেষ হয়ে গেছে" } }],
    ["message_doctor", "ডাক্তারকে জানাও", { name: "message_doctor", args: {} }],
    ["search_poth", "আল্ট্রা করাবো কই যাবো", { name: "search_poth", args: { text: "আল্ট্রা করাবো কই যাবো" } }],
    ["open_bondhon", "শাশুড়িকে অ্যাপে আনতে চাই", { name: "open_module", args: { module: "bondhon" } }],
    ["sign_in", "ঢুকতে চাই", { name: "sign_in", args: {} }],
  ]) assert.deepEqual(decided(choice, said), JSON.parse(JSON.stringify(want).normalize("NFKC")), said);
});
test("a missing number opens the page to fill in; nothing is invented", () => {
  assert.deepEqual(decided("log_water", "অনেক পানি খেয়েছি"), { name: "open_module", args: { module: "shusthota" } });
  assert.deepEqual(decided("set_pregnancy", "আমি গর্ভবতী"), { name: "open_module", args: { module: "jibonrekha" } });
  assert.deepEqual(decided("save_measurement", "ওজন মাপলাম"), { name: "open_module", args: { module: "jibonrekha" } });
});
test("unclear or unknown decisions ask her", () => {
  for (const choice of ["unclear", "delete_everything", "", undefined]) assert.equal(decided(choice, "ওইটা করো").name, "clarify");
});
test("water and pregnancy numbers she did not say are refused", () => {
  assert.equal(v.validateVoiceToolCall({ name: "log_water", args: { ml: 900 } }, "৫০০ মিলি পানি খেলাম").name, "clarify");
  assert.equal(v.validateVoiceToolCall({ name: "set_pregnancy", args: { unit: "month", value: 8 } }, "আমার সাত মাস চলছে").name, "clarify");
});
test("every decision has a description and becomes a real action or a clear question", () => {
  for (const choice of Object.keys(v.DECISIONS)) if (choice !== "urgent" && choice !== "unclear") assert.notEqual(decided(choice, "আমার প্রেশার ১২০ বাই ৮০").name, "clarify", choice);
});

test("a request not to save is never turned into a save", () => {
  for (const [choice, said] of [["save_measurement", "হিমোগ্লোবিন ১১.২ লিখো না"], ["log_water", "ajke 500 ml pani khelam likho na"], ["log_water", "don't save 500 ml water"], ["set_pregnancy", "আমার সাত মাস চলছে লিখো না"], ["share_record", "ডাক্তারকে রিপোর্ট পাঠিও না"], ["book_visit", "অ্যাপয়েন্টমেন্ট বুক করো না"]])
    assert.equal(v.decisionCall(choice, said).name, "clarify", said);
  assert.equal(v.decisionCall("mood_difficult", "ajke amar mood valo na").name, "save_mood");
});
