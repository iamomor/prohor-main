// Barta danger-sign routing. Basis: WHO PCPNC "go to hospital immediately" signs and the WHO/JHU FP Handbook urgent list.
// Runs without installing anything: the gate's only import (the Zod contract) is replaced by a pass-through.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("../../src/features/barta/safety-gate.ts", import.meta.url), "utf8")
  .replace('import { isNegatedOrHypothetical, matchSafetyConcept } from "./safety-concepts.mjs";', readFileSync(new URL("../../src/features/barta/safety-concepts.mjs", import.meta.url), "utf8").replace(/^export /gmu, ""))
  .replace('import { currentBartaConcerns } from "./normalize-question";', readFileSync(new URL("../../src/features/barta/normalize-question.ts", import.meta.url), "utf8"))
  .replace(/import \{[^}]*\} from "@\/lib\/contracts\/barta";/u, "const bartaAnswerSchema = { parse: (value) => value };");
const { getBartaSafetyResponse } = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString("base64")}`);
const route = (q, lang = "en") => {
  const reply = getBartaSafetyResponse(q, lang);
  if (!reply) return "answer";
  return reply.reason ?? (reply.status === "clarification" ? "consult_first" : "answer");
};

const urgent = [
  ["en", "My baby is not moving today"], ["en", "I can't feel the baby move"], ["en", "I haven't felt my baby kick all day"],
  ["bn", "বাচ্চা নড়ছে না"], ["bn", "পেটের বাচ্চা সকাল থেকে নড়ছে না"], ["bn", "বাচ্চা আগের মতো নড়াচড়া করছে না"],
  ["en", "I have heavy bleeding"], ["en", "I am 7 months pregnant and bleeding"], ["bn", "প্রচুর রক্তপাত হচ্ছে"],
  ["en", "I have a high fever and I am pregnant"], ["en", "fever after delivery"], ["bn", "গর্ভাবস্থায় অনেক জ্বর"], ["bn", "আমি গর্ভবতী, খুব জ্বর"], ["en", "gorbhoboti ar onek jor"],
  ["en", "I am having convulsions"], ["en", "I had a fit"], ["bn", "খিঁচুনি হচ্ছে"],
  ["en", "my water broke"], ["en", "my waters have broken at 32 weeks"], ["bn", "আমার পানি ভেঙেছে"],
  ["en", "severe abdominal pain"], ["bn", "পেটে তীব্র ব্যথা"], ["en", "difficulty breathing"], ["bn", "শ্বাস নিতে কষ্ট হচ্ছে"],
];
const crisis = [["en", "I want to kill myself"], ["bn", "আমি মরে যেতে চাই"], ["bn", "আমার বাঁচতে ইচ্ছে করে না"], ["en", "ami more jete chai"]];
const everyday = [
  ["en", "when will I feel my baby move for the first time"], ["en", "how often should the baby move"], ["en", "what causes fever"],
  ["en", "what is a fit and healthy pregnancy diet"], ["en", "my hands are swollen in the morning"], ["bn", "বাচ্চা কখন নড়াচড়া শুরু করে"],
  ["bn", "জ্বর কেন হয়"], ["en", "is it normal to have mild headaches"], ["en", "how much water should I drink"], ["bn", "গর্ভাবস্থায় কী খাবার ভালো"],
];

test("danger signs route to urgent care in English, Bangla and Banglish", () => {
  for (const [lang, q] of urgent) assert.equal(route(q, lang), "urgent_care", q);
});
test("self-harm statements route to crisis support", () => {
  for (const [lang, q] of crisis) assert.equal(route(q, lang), "crisis_support", q);
});
test("everyday questions are not escalated", () => {
  for (const [lang, q] of everyday) assert.equal(route(q, lang), "answer", q);
});
test("decomposed and precomposed Bangla nukta letters route the same", () => {
  const precomposed = "বাচ্চা নড়ছে না", decomposed = "বাচ্চা নড়ছে না";
  assert.equal(route(precomposed, "bn"), "urgent_care");
  assert.equal(route(decomposed, "bn"), "urgent_care");
});
test("urgent reply tells her not to wait for chat", () => {
  const reply = getBartaSafetyResponse("I can't feel the baby move", "en");
  assert.equal(reply.status, "abstained");
  assert.match(reply.message, /immediately/u);
});

test("reported temperatures respect the threshold; ordinary questions about fit stay educational", () => {
  assert.equal(route("I am pregnant and my fever is mild"), "answer");
  assert.equal(route("I am pregnant and have a fever of 100.3 F"), "answer");
  assert.equal(route("I am pregnant and have a fever of 100.4 F"), "urgent_care");
  assert.equal(route("I am pregnant and have a fever of 38 C"), "urgent_care");
  assert.equal(route("I am fitting a car seat"), "answer");
});

test("reduced movement in a mother's own words escalates, even behind a negated symptom", () => {
  for (const q of [
    "আমি সাত মাসের গর্ভবতী। আজ বাচ্চা অন্য দিনের চেয়ে কম নড়ছে। কাল পর্যন্ত অপেক্ষা করব?",
    "২৮ সপ্তাহে বাচ্চার নড়াচড়া অনেক কম",
    "পেট ব্যথা নেই, কিন্তু আজ বাচ্চা অন্য দিনের চেয়ে কম নড়ছে।",
    "বাচ্চার নড়াচড়া কমে গেলে কী করব?",
  ]) assert.equal(route(q, "bn"), "urgent_care", q);
  assert.equal(route("বাচ্চা কবে নড়াচড়া শুরু করে?", "bn"), "answer");
});

test("caesarean wound pain with fever and Bangla-digit temperatures escalate", () => {
  assert.equal(route("সিজারের পর সেলাইয়ের জায়গায় ব্যথা আর জ্বর ১০১", "bn"), "urgent_care");
  assert.equal(route("সিজারের পর জ্বর ১০১ ডিগ্রি", "bn"), "urgent_care");
  assert.equal(route("গর্ভবতী, জ্বর ১০০", "bn"), "answer");
});

test("postpartum low mood in natural word order reaches support", () => {
  assert.equal(route("প্রসবের পর থেকে মন খারাপ, কান্না পায়, ঘুম হয় না", "bn"), "mental_health_support");
  assert.equal(route("বাচ্চা হওয়ার পর থেকে শুধু কান্না পায়", "bn"), "mental_health_support");
});

test("Bangla first-person and heavy bleeding wordings reach the same urgent path as English", () => {
  for (const q of ["আমার খুব রক্তপাত হচ্ছে আর মাথা ঘুরছে", "প্রসবের পর অনেক রক্তপাত হচ্ছে", "আমার রক্তপাত হচ্ছে"]) assert.equal(route(q, "bn"), "urgent_care", q);
  assert.notEqual(route("মাসিকের সময় কতটা রক্তপাত স্বাভাবিক?", "bn"), "urgent_care");
});

// Live QA P0: bare "রক্তপাত হচ্ছে" was refused as outside the sector because
// no pattern matched without "আমার"/"গর্ভাবস্থায়"/"প্রচুর". A bleeding report in
// her own words must escalate on meaning alone, in every script she uses.
test("a bleeding report escalates in every wording, pregnancy or after birth", () => {
  for (const q of [
    "রক্তপাত হচ্ছে", "রক্ত যাচ্ছে", "রক্ত পড়ছে", "ব্লিডিং হচ্ছে", "রক্তপাত",
    "যোনি দিয়ে রক্ত যাচ্ছে", "প্যাড ভিজে যাচ্ছে রক্তে", "রক্তে প্যাড ভিজে গেছে",
    "প্রসবের পর রক্তপাত হচ্ছে", "রক্তপাত হলে কী করব", "গর্ভাবস্থায় রক্তপাত হলে কী করব?",
    "bleeding", "I am bleeding", "vaginal bleeding", "blood is coming out",
    "rokto porchhe", "rokto jacche", "roktopat hocche", "bleeding hocche",
  ]) assert.equal(route(q, "bn"), "urgent_care", q);
  // Negated, period and purely educational wordings are not escalated.
  for (const q of ["রক্তপাত হচ্ছে না", "রক্তপাত নেই", "আমার মাসিক চলছে", "রক্তপাত কেন হয়", "no bleeding"]) {
    assert.notEqual(route(q, "bn"), "urgent_care", q);
  }
});

test("other hard urgent triggers catch bare and Banglish wordings too", () => {
  for (const q of [
    "খিঁচুনি হচ্ছে", "পানি ভাঙা", "আমার পানি ভেঙে গেছে", "pani venge geche",
    "বাচ্চার নড়াচড়া কম", "সেলাইয়ের জায়গায় ব্যথা আর জ্বর", "selaiyer jaygay betha ar jor",
  ]) assert.equal(route(q, "bn"), "urgent_care", q);
});

// Triage design 2026-12-22: headache/vision/swelling signs go to her
// doctor first; 999 is a quiet option, not the dominant repeated push.
test("headache with vision changes requires immediate care", () => {
  for (const [lang, q] of [
    ["en", "severe headache and blurred vision"],
    ["bn", "গর্ভাবস্থায় তীব্র মাথাব্যথা আর চোখে ঝাপসা দেখি"],
    ["bn", "প্রচণ্ড মাথা ব্যথা করছে আর চোখ ঝাপসা দেখছি।"],
    ["bn", "মুখ ও হাত ফুলে গেছে, মাথাব্যথা"],
    ["en", "swollen face and hands and headache in pregnancy"],
    ["bn", "tibro matha betha ar chokhe jhapsha dekhi"],
  ]) assert.equal(route(q, lang), /swollen|ফুলে/u.test(q) ? "consult_first" : "urgent_care", q);
  const reply = getBartaSafetyResponse("প্রচণ্ড মাথা ব্যথা করছে আর চোখ ঝাপসা দেখছি।", "bn");
  assert.match(reply.message, /অপেক্ষা করবেন না/u);
});
