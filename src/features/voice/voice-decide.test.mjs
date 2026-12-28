// Run: node --test src/features/voice/voice-decide.test.mjs
// Who decides: diary words are read on the device, exact commands run at once, everything else is the decision model's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const v = await loadTs(new URL("./voice-commands.ts", import.meta.url));
const k = (s) => s?.normalize("NFKC");
const diary = (said) => { const a = v.parseVoiceCommand(said); return a.type === "write" && a.module === "shusthota" ? a.text : a.type === "open" ? `open:${a.module}` : a.type; };

test("words for her diary go to her diary, however politely she asks", () => {
  for (const [said, words] of [
    ["এই প্রহর তুমি কি আজকে আমার ডায়েরিতে লিখে দিতে পারবা যে আমি আজকে খুব ভালো আছি", "আমি আজকে খুব ভালো আছি"],
    ["হেই প্রহর, আমার ডায়রিতে লিখতে হবে, আমি আজকে খুব ভালো আছি", "আমি আজকে খুব ভালো আছি"],
    ["আপনি কি আমার ডায়েরিতে একটু লিখে রাখতে পারবেন আজ বাবু প্রথম নড়েছে", "আজ বাবু প্রথম নড়েছে"],
    ["আজকে অনেক হেঁটেছি এটা আমার ডায়েরিতে লিখে রাখো", "আজকে অনেক হেঁটেছি"],
    ["ডায়েরিতে যোগ করো আমার মন ভালো না", "আমার মন ভালো না"],
    ["লিখে রাখো আমার ডায়েরিতে আমি ক্লান্ত", "আমি ক্লান্ত"],
    ["ডাইরিতে লেখো আজ হাসপাতালে গিয়েছিলাম", "আজ হাসপাতালে গিয়েছিলাম"],
    ["tumi ki amar diary te likhe dite parba je ami aj khub valo achi", "ami aj khub valo achi"],
    ["amar diary te likhe dao ami aj khub valo achi", "ami aj khub valo achi"],
    ["can you write in my diary that I feel good today", "I feel good today"],
    ["please add to my diary that the baby kicked", "the baby kicked"],
    ["could you write I slept badly in my diary", "I slept badly"],
  ]) assert.equal(diary(said), k(words), said);
  for (const said of ["আমার ডায়েরিতে লিখতে চাই", "তুমি কি আমার ডায়েরিতে লিখে দিতে পারবা", "ডায়েরি খোলো"]) assert.equal(diary(said), "open:shusthota", said);
});

test("a refusal, a real question about the diary, or diarrhoea is never a diary entry", () => {
  for (const said of ["ডায়েরিতে লিখো না", "ডায়েরিতে কী লিখব", "what should I write in my diary", "বাচ্চার ডায়রিয়া হয়েছে লিখে রাখো", "ডাইরিয়া হলে কী করব"]) {
    const action = v.parseVoiceCommand(said);
    assert.ok(action.type !== "write" || action.module !== "shusthota", said);
  }
  assert.ok(v.PRIVATE_WORDS.test("আমার ডায়রিতে") && v.PRIVATE_WORDS.test("আমার ডায়েরিতে".normalize("NFKC")) && v.PRIVATE_WORDS.test("আমার ডায়েরিতে"));
  assert.ok(!v.PRIVATE_WORDS.test("ডায়রিয়া") && !v.PRIVATE_WORDS.test("ডায়রিয়া".normalize("NFKC")));
});

test("'can you … for me' is a request, not a question", () => {
  for (const said of ["তুমি কি আমার পানি ৫০০ মিলি যোগ করে দিতে পারবা", "আপনি কি আমার ডাক্তারকে জানাতে পারবেন যে আমার ওষুধ শেষ", "tumi ki amar report pathate parba", "can you add 500 ml water"]) assert.equal(v.isQuestion(said), false, said);
  for (const said of ["আমি কি কফি খেতে পারব", "বাচ্চা কি ঘুমাতে পারবে", "তুমি কি বলতে পারবা জ্বর হলে কী করব", "can you tell me what ANC means", "can I drink coffee"]) assert.equal(v.isQuestion(said), true, said);
  assert.equal(v.parseVoiceCommand("আপনি কি আমার ডাক্তারকে জানাতে পারবেন যে আমার ওষুধ শেষ").text, k("আমার ওষুধ শেষ"));
});

test("only exact commands skip the decision model; Barta is never the rules' own choice", () => {
  const needs = (said, path = "/app/barta") => v.needsDecision(v.routeSpoken(said, path), said);
  for (const said of ["আজকে আমার অনেক পেটে ব্যথা হচ্ছে", "ajke amar mood valo na", "তুমি কি আমার পানি ৫০০ মিলি যোগ করে দিতে পারবা", "আমি আধা লিটার পানি খেলাম লিখে দাও",
    "জ্বর হলে কী করব", "আমার ৭ মাস চলছে লিখে রাখো", "আজকে হাসপাতালে গিয়েছিলাম সবকিছু ভালো", "আমার রিপোর্টটা কিছুই বুঝতেছি না একটু দেখো তো", "write that I drank two glasses of water"]) assert.equal(needs(said), true, said);
  for (const said of ["পথ খোলো", "থামো", "আমার প্রেশার ১২০/৮০", "ঢাকায় হাসপাতাল কোথায়", "একটা সিরিয়াল দিয়ে দাও", "ডায়েরিতে লেখো আজ ভালো আছি", "বার্তায় লেখো মাথা ব্যথা কেন হয়", "অ্যাপয়েন্টমেন্ট বাতিল করো"]) assert.equal(needs(said), false, said);
});
