// Run: node --test src/features/voice/voice-meaning.test.mjs
// Mothers say things their own way. Each request is understood by meaning, not one fixed phrase;
// the yes/no read-back still guards anything that saves, sends or shares.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";

const { routeSpoken } = await loadTs(new URL("./voice-commands.ts", import.meta.url));
const kind = (said) => { const a = routeSpoken(said, "/app"); return a.type === "open" ? `open:${a.module}` : a.type; };
const all = (expected, phrases) => { for (const said of phrases) assert.equal(kind(said), expected, said); };

test("booking a visit, however she says it", () => all("book_visit", [
  "ডাক্তারের সাথে দেখা করতে চাই", "ডাক্তার দেখাতে চাই", "আমার একটা চেকআপ দরকার", "কাল ডাক্তারের কাছে যেতে চাই", "ডাক্তারের সময় নিয়ে দাও",
  "ডাক্তারের সিরিয়াল দাও", "আগামী মঙ্গলবার ডাক্তারকে দেখাবো", "I want to see a doctor", "book me with the doctor tomorrow",
  "can I meet my doctor next week", "make an appointment", "I need a checkup", "doctor dekhate chai", "appointment nite chai", "doctor er serial lagbe",
]));

test("saving a measurement, however she says it", () => all("save_measurement", [
  "আমার প্রেশার ১২০/৮০", "বিপি ১৩০ আর ৮৫", "রক্তচাপ একশো ত্রিশ বাই নব্বই", "আজকে ওজন ৬২ কেজি", "আমার ওজন বাষট্টি কেজি হয়েছে",
  "হিমোগ্লোবিন ১১.৫ এসেছে", "my blood pressure is 120 over 80", "weight 62 kg today", "hb 11.2", "pressure 120/80 lekho", "bp 120 by 80 save koro",
]));

test("sharing a record with her provider, however she says it", () => all("share_record", [
  "আমার হিমোগ্লোবিন ডাক্তারকে পাঠাও", "ডাক্তারকে আমার রিপোর্ট দেখাও", "আমার রক্তের রিপোর্ট ডাক্তারকে দাও", "ডাক্তার যেন আমার রিপোর্ট দেখতে পারে",
  "share my report with the doctor", "send my hb to doctor", "let my doctor see my results", "doctor ke amar report pathao",
]));

test("stopping sharing, however she says it", () => all("stop_sharing", [
  "ডাক্তার আর যেন আমার তথ্য না দেখে", "শেয়ার বন্ধ করো", "আর শেয়ার করতে চাই না", "stop sharing my report", "আমার তথ্য দেখার অনুমতি তুলে নাও",
  "don't let the doctor see my records anymore", "share bondho koro",
]));

test("asking about a request, however she says it", () => all("request_status", [
  "ডাক্তার কি আমার অনুরোধ দেখেছেন?", "আমার অনুরোধের কী খবর", "ডাক্তার উত্তর দিয়েছে?", "অ্যাপয়েন্টমেন্ট কনফার্ম হয়েছে?", "did the doctor reply",
  "any news on my request", "doctor ki reply dise",
]));

test("finding care, however she says it (a where-question goes to the care directory, not Barta)", () => all("search_poth", [
  "কাছে কোন হাসপাতাল আছে", "গাজীপুরে হাসপাতাল খুঁজে দাও", "আমার কাছাকাছি ক্লিনিক", "where is the nearest hospital", "find a clinic near me",
  "ঢাকায় মাতৃসেবা কেন্দ্র কোথায়", "hospital khujo", "কোথায় ডেলিভারি করাবো",
]));

test("opening a part of PROHOR, however she says it", () => {
  assert.equal(kind("আমার রেকর্ড দেখাও"), "open:jibonrekha");
  assert.equal(kind("show my pregnancy records"), "open:jibonrekha");
  assert.equal(kind("রিপোর্ট আপলোড করতে চাই"), "open:bujhi");
  assert.equal(kind("পরিবারকে যুক্ত করতে চাই"), "open:bondhon");
  assert.equal(kind("বিপদের লক্ষণগুলো দেখাও"), "open:shonket");
  assert.equal(kind("ডায়েরি খোলো"), "open:shusthota");
  assert.equal(kind("I want to write in my diary"), "open:shusthota");
});

test("health questions still go to Barta, not to a command", () => {
  for (const said of ["গর্ভাবস্থায় কি খাওয়া উচিত?", "ডাক্তার দেখাতে কত টাকা লাগে?", "হাসপাতালে কী নিয়ে যেতে হবে?", "প্রেশার কত হলে বিপদ?",
    "what is a normal hemoglobin?", "এই লক্ষণ কি খারাপ?", "how do I share safely?"])
    assert.equal(kind(said), "ask_barta", said);
});

test("the agent decides the module: symptom and decision questions are Barta's, place-seeking is Poth's", () => {
  // Live voice test 2026-12-26: these four landed in the wrong module.
  assert.equal(kind("হাসপাতালে যাবো কিনা বুঝতে পারছি না, বমি হচ্ছে দুইদিন ধরে"), "ask_barta");
  assert.equal(kind("স্বাস্থ্য কেন্দ্র কোথায়"), "search_poth");
  assert.equal(kind("রিপোর্ট বুঝতে চাই"), "open:bujhi");
  assert.equal(kind("পরের চেকআপ কবে"), "request_status");
  // Same classes, other words: a symptom never becomes a place search without a where.
  assert.equal(kind("বমি হচ্ছে হাসপাতালে যাবো"), "unknown"); // unknown -> Barta in the panel, never Poth
  assert.equal(kind("ক্লিনিকে যাবো কিনা"), "ask_barta");
  assert.equal(kind("হাসপাতালে যাওয়া উচিত"), "ask_barta");
  assert.equal(kind("আমার রিপোর্ট বুঝিয়ে দাও"), "open:bujhi");
  assert.equal(kind("আমার চেকআপ কবে"), "request_status");
  assert.equal(kind("কাছের স্বাস্থ্যকেন্দ্র কোথায়"), "search_poth");
  assert.equal(kind("টিকা কবে দিতে হবে"), "ask_barta");
});

test("personal assistant: sidebar names open their page, her day is noted, doctor gets her words", () => {
  // Live screenshot 2026-12-26: "শেয়ার ও সহায়ক পেজে যেতে চাই" became a Barta draft.
  assert.equal(kind("আমি শেয়ার ও সহায়ক পেজে যেতে চাই"), "open:bondhon");
  assert.equal(kind("সংক্ষিপ্ত বিবরণ দেখাও"), "open:home");
  assert.equal(kind("আমার গর্ভাবস্থা দেখাও"), "open:jibonrekha");
  assert.equal(kind("অ্যাক্সেসিবিলিটি খোলো"), "open:adapt");
  assert.equal(kind("সেবা ও সহায়তা খোলো"), "open:shonket");
  assert.equal(kind("আজকে আমি দশ হাজার স্টেপ হেঁটেছি, নোট করে রাখো"), "note_activity");
  assert.equal(kind("আজকে ৫ কিলোমিটার হেঁটেছি"), "note_activity");
  assert.equal(kind("আমার আজকে মন ভালো না, এটা অ্যাড করে রাখো"), "save_mood");
  assert.equal(kind("আমি ডাক্তারের সাথে কথা বলতে চাচ্ছি"), "message_doctor");
  assert.equal(kind("ডাক্তারকে জিজ্ঞেস করতে চাই আজকে আমার বমি হচ্ছে"), "message_doctor");
});
