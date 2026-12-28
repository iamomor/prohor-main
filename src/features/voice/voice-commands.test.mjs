// Run: node --test src/features/voice/voice-commands.test.mjs   (Node 22.13+, no dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { parseVoiceCommand: p } = await loadTs(new URL("./voice-commands.ts", import.meta.url));

// The 22 cases shipped with the Upgrade Kit parser, unchanged.
const kitCases = [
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
  ["জরুরি", { type: "urgent" }],
  ["write emergency on barta", { type: "urgent" }],
  ["call 999", { type: "urgent" }],
  ["what is the weather", { type: "unknown", text: "what is the weather" }],
];

// PDF 09 additions and the regressions the master prompt asked for.
const extendedCases = [
  ["please call 911", { type: "urgent" }],
  ["call 112", { type: "urgent" }],
  ["৯৯৯ এ কল করো", { type: "urgent" }],
  ["call ৯১১", { type: "urgent" }],
  ["ambulance!", { type: "urgent" }],
  ["রক্ত যাচ্ছে", { type: "urgent" }],
  ["don't open barta, it's an emergency", { type: "urgent" }],
  ["add my blood pressure 112 by 70", { type: "save_measurement", measurement: { kind: "blood_pressure", values: ["112", "70"], unit: "mm[Hg]" } }],
  ["cancel", { type: "stop" }],
  ["বাতিল", { type: "stop" }],
  ["আবার বলো", { type: "repeat" }],
  ["repeat that.", { type: "repeat" }],
  ["আস্তে বলো", { type: "slower" }],
  ["find care in Chattogram", { type: "search_poth", text: "chattogram" }],
  ["find a hospital near Gazipur", { type: "search_poth", text: "hospital near gazipur" }],
  ["গাজীপুরে হাসপাতাল", { type: "search_poth", text: "গাজীপুরে হাসপাতাল" }],
  ["Hey Prohor. Open Barta.", { type: "open", module: "barta" }],
  ["OPEN BARTA!!!", { type: "open", module: "barta" }],
  ["don't open barta", { type: "unknown", text: "don't open barta" }],
  ["বার্তা খুলো না", { type: "unknown", text: "বার্তা খুলো না" }],
  ['write "open barta" on Barta', { type: "write", text: "open barta", module: "barta" }],
  ["write “আমার মাথা ব্যথা”", { type: "write", text: "আমার মাথা ব্যথা" }],
  ["Prohor, bujhi kholo", { type: "open", module: "bujhi" }],
  ["open my report", { type: "open", module: "bujhi" }],
  ["বার্তায় যাও", { type: "open", module: "barta" }],
  ["family", { type: "open", module: "bondhon" }],
  ["make the text larger", { type: "text_size", delta: 1 }],
  ["smaller text please", { type: "text_size", delta: -1 }],
  ["turn on quiet mode", { type: "quiet_mode", on: true }],
  ["turn off quiet mode", { type: "quiet_mode", on: false }],
  ["   ", { type: "help" }],
  ["আমার রিপোর্টটা একটু বুঝিয়ে বলো তো", { type: "unknown", text: "আমার রিপোর্টটা একটু বুঝিয়ে বলো তো" }],
  ["write in my diary I feel calm today", { type: "write", text: "I feel calm today", module: "shusthota" }],
  ["write I slept badly in my diary", { type: "write", text: "I slept badly", module: "shusthota" }],
  ["ডায়েরিতে লেখো আজ ভালো লাগছে", { type: "write", text: "আজ ভালো লাগছে", module: "shusthota" }],
  ["open my check-in", { type: "open", module: "shusthota" }],
  ["add my blood pressure 120 by 80", { type: "save_measurement", measurement: { kind: "blood_pressure", values: ["120", "80"], unit: "mm[Hg]" } }],
  ["রক্তচাপ ১২০/৮০ যোগ করো", { type: "save_measurement", measurement: { kind: "blood_pressure", values: ["120", "80"], unit: "mm[Hg]" } }],
  ["read my report", { type: "open", module: "bujhi" }],
  ["prepare a message", { type: "open", module: "bondhon" }],
  ["read this", { type: "read_aloud" }],
  ["open path", { type: "open", module: "poth" }],
  ["Hey Prohor open Bartha", { type: "open", module: "barta" }],
  ["find care in Chittagong", { type: "search_poth", text: "chittagong" }],
];

for (const [input, expected] of [...kitCases, ...extendedCases]) {
  test(`parse ${JSON.stringify(input)}`, () => assert.deepEqual(p(input), expected));
}

test("Bangla digits stay in Bangla script inside a draft", () => {
  assert.deepEqual(p("বার্তায় লেখো আমার ওজন ৬০ কেজি"), { type: "write", text: "আমার ওজন ৬০ কেজি", module: "barta" });
});

test("dictated words are kept exactly, never rewritten", () => {
  const action = p("write My BP was 120/80, I think. on barta");
  assert.equal(action.type, "write");
  assert.equal(action.text, "My BP was 120/80, I think.");
  assert.equal(action.module, "barta");
});

test("greetings get help; questions are recognised for Barta; the hello wake phrase is stripped", async () => {
  const { isQuestion } = await loadTs(new URL("./voice-commands.ts", import.meta.url));
  assert.deepEqual(p("hello"), { type: "help" });
  assert.deepEqual(p("হ্যালো"), { type: "help" });
  assert.deepEqual(p("Hello Prohor, open Barta"), { type: "open", module: "barta" });
  assert.deepEqual(p("Hey Prohor, write আমাকে pregnant in Barta"), { type: "write", text: "আমাকে pregnant", module: "barta" });
  assert.equal(isQuestion("what foods help with iron"), true);
  assert.equal(isQuestion("আমি কি ডিম খেতে পারি"), true);
  assert.equal(isQuestion("is swelling normal?"), true);
  assert.equal(isQuestion("banana purple"), false);
  assert.equal(isQuestion("open barta"), false);
});

test("command words inside a question or a sentence do not run commands", () => {
  assert.equal(p("what foods help with iron").type, "unknown");
  assert.equal(p("how do I stop vomiting").type, "unknown");
  assert.equal(p("my back hurts").type, "unknown");
  assert.deepEqual(p("go back"), { type: "back" });
  assert.deepEqual(p("back"), { type: "back" });
  assert.deepEqual(p("what can I say"), { type: "help" });
  assert.deepEqual(p("can you stop"), { type: "stop" });
});

test("module voice moments: a low day opens calm help, a family plan opens roles; questions still go to Barta", () => {
  assert.deepEqual(p("আজ মনটা ভালো নেই"), { type: "calm" });
  assert.deepEqual(p("mon kharap"), { type: "calm" });
  assert.deepEqual(p("I feel low"), { type: "calm" });
  assert.equal(p("আমার মন খারাপ কেন হয়?").type, "unknown");
  assert.deepEqual(p("ভাইকে আমার পরিকল্পনা দেখাও"), { type: "family_plan" });
  assert.deepEqual(p("show my husband my plan"), { type: "family_plan" });
  assert.equal(p("আমার জন্ম পরিকল্পনা দেখাও").type, "unknown");
  assert.equal(p("what is a birth plan").type, "unknown");
  assert.deepEqual(p("রক্ত যাচ্ছে, মন খারাপ"), { type: "urgent" });
});

test("a question goes to Barta, but on private pages or about the diary it stays a draft she sends herself", async () => {
  const { questionAction } = await loadTs(new URL("./voice-commands.ts", import.meta.url));
  assert.deepEqual(questionAction("আয়রন কেন দরকার", "/app"), { type: "ask_barta", text: "আয়রন কেন দরকার" });
  assert.deepEqual(questionAction("আজ মন খারাপ কেন", "/app/wellbeing"), { type: "write", text: "আজ মন খারাপ কেন", module: "barta" });
  assert.deepEqual(questionAction("what should I write in my diary", "/app"), { type: "write", text: "what should I write in my diary", module: "barta" });
  assert.deepEqual(questionAction("ডায়েরিতে কী লিখব", "/app/shusthota/diary"), { type: "write", text: "ডায়েরিতে কী লিখব", module: "barta" });
});

test("asking for an account starts voice sign-up, in Bangla spellings and English", () => {
  for (const said of ["আমার একটা একাউন্ট করো", "অ্যাকাউন্ট খোলো", "একাউন্ট খুলতে চাই", "আমার জন্য অ্যাকাউন্ট বানাও", "রেজিস্টার করো",
    "create account", "create an account for me", "I want to sign up", "make me an account", "can I open an account?"])
    assert.deepEqual(p(said), { type: "create_account" }, said);
  for (const said of ["আমার অ্যাকাউন্টে কী আছে", "delete my account", "sign in", "account settings"])
    assert.notDeepEqual(p(said), { type: "create_account" }, said);
});

test("a call by name before a command is not part of the command", () => {
  assert.deepEqual(p("প্রহর শোনো, অ্যাকাউন্ট খোলো"), { type: "create_account" });
  assert.deepEqual(p("প্রহর কথা বলো"), { type: "help" });
});

test("asking to keep listening for Hey Prohor is its own request (she still says yes before it starts)", () => {
  for (const said of ["হেই প্রহর চালু করো", "হ্যান্ডস ফ্রি চালু করো", "সবসময় শুনে থাকো", "turn on hey prohor", "enable hands-free", "always listen for me"])
    assert.deepEqual(p(said), { type: "hands_free" }, said);
  assert.notDeepEqual(p("হেই প্রহর, বার্তা খোলো"), { type: "hands_free" });
});

test("account requests are understood however she says them (any verb ending, order, Banglish, or 'I have no account')", () => {
  for (const said of ["আমার একটি অ্যাকাউন্ট কর", "একাউন্ট বানাও", "আমার একাউন্ট নেই, তাই নতুন একাউন্ট করো", "আমার একাউন্ট নেই",
    "নতুন একাউন্ট চাই", "একটা একাউন্ট খুলে দিবা?", "আমি রেজিস্ট্রেশন করতে চাই", "একাউন্ট কিভাবে খুলবো", "অ্যাকাউন্ট করে দিন",
    "একাউন্ট লাগবে", "আমাকে একটা প্রোফাইল বানিয়ে দাও", "account banao", "amar account nai", "account khulte chai",
    "I don't have an account", "I need an account", "how do I register", "new account please", "make a profile for me"])
    assert.deepEqual(p(said), { type: "create_account" }, said);
  for (const said of ["আমার অ্যাকাউন্টে লগইন কর", "অ্যাকাউন্ট ডিলিট করো", "আমার অ্যাকাউন্টে কী আছে", "account settings", "sign in to my account", "অ্যাকাউন্ট থেকে বের করো"])
    assert.notDeepEqual(p(said), { type: "create_account" }, said);
});

test("just the account word (no verb) starts sign-up; her own account, its settings or a question do not", () => {
  for (const said of ["একাউন্ট", "account please", "একাউন্ট প্লিজ", "নতুন অ্যাকাউন্ট"])
    assert.deepEqual(p(said), { type: "create_account" }, said);
  for (const said of ["আমার একাউন্ট", "my account", "account password", "অ্যাকাউন্টের তথ্য", "অ্যাকাউন্ট কী?"])
    assert.notDeepEqual(p(said), { type: "create_account" }, said);
});

test("stage-neutral journey and baby-record phrases open Jibonrekha, like my pregnancy always did", () => {
  for (const said of ["open my journey", "my journey", "আমার যাত্রা খোলো", "আমার যাত্রা",
    "open baby records", "my baby records", "শিশুর রেকর্ড খোলো", "বাচ্চার রেকর্ড দেখাও",
    "open my pregnancy"])
    assert.deepEqual(p(said), { type: "open", module: "jibonrekha" }, said);
});

test("\"add my 7 months to my profile\" is about her pregnancy, never a new account", () => {
  for (const said of ["amar 7 mash cholche eita amar profile e add koro", "আমার সাত মাস চলছে প্রোফাইলে যোগ করো"]) assert.notEqual(p(said).type, "create_account", said);
  assert.equal(p("নতুন প্রোফাইল খুলতে চাই").type, "create_account");
});
