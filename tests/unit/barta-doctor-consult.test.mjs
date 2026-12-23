import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { doctorConsultEligible, parseDoctorConsultDraft } = await loadTs(new URL("../../src/features/barta/doctor-consult.ts", import.meta.url));
const { bartaActions } = await loadTs(new URL("../../src/features/barta/barta-actions.ts", import.meta.url));

test("middle tier: unanswered safety concern gets the consult CTA", () => {
  assert.equal(doctorConsultEligible("পেট কামড়ায়, কী করুম?", { status: "abstained", reason: "insufficient_evidence" }), true);
  assert.equal(doctorConsultEligible("গা গরম, রুচি নাই", { status: "clarification" }), true);
  assert.equal(doctorConsultEligible("pet betha kore ki korbo", { status: "abstained", reason: "insufficient_evidence" }), true);
  assert.equal(doctorConsultEligible("মন খুব খারাপ লাগছে", { status: "abstained", reason: "mental_health_support" }), true);
  assert.equal(doctorConsultEligible("আমি ডাক্তারকে জিজ্ঞেস করতে চাই", { status: "grounded" }), true);
});

test("true emergency: 999 primary, consult option beside; crisis keeps own path", () => {
  assert.equal(doctorConsultEligible("রক্তপাত হচ্ছে, পেট ব্যথা", { status: "abstained", reason: "urgent_care" }), true);
  assert.equal(doctorConsultEligible("প্রচণ্ড মাথা ব্যথা আর চোখ ঝাপসা", { status: "clarification" }), true);
  assert.equal(doctorConsultEligible("পেট ব্যথা", { status: "abstained", reason: "crisis_support" }), false);
});

test("ordinary answered or out-of-sector questions get no CTA", () => {
  assert.equal(doctorConsultEligible("এই সময়ে কী খাব?", { status: "grounded" }), false);
  assert.equal(doctorConsultEligible("পেট ব্যথা কেন হয়?", { status: "grounded" }), false);
  assert.equal(doctorConsultEligible("Real Madrid ম্যাচ জিতবে?", { status: "conversation" }), false);
  assert.equal(doctorConsultEligible("কালকে বেড়াতে যেতে চাই", { status: "abstained", reason: "insufficient_evidence" }), false);
  assert.equal(doctorConsultEligible("পেট ব্যথা", { status: "not_connected" }), false);
});

test("consult destination is the fixed Bondhon entry, labelled simulated", () => {
  assert.equal(bartaActions.doctorConsult.href, "/app/bondhon?entry=barta-consult");
  assert.match(bartaActions.doctorConsult.label.bn, /সিমুলেটেড/u);
  assert.match(bartaActions.doctorConsult.label.en, /simulated/u);
});

// Live QA: the consult page failed to load and a reload lost her question
// into the generic 5-step form, because the draft was deleted on first read.
// The draft now survives a reload and is cleared only on send/close.
test("consult draft survives a reload; stale or malformed drafts are ignored", () => {
  const now = 1_700_000_000_000;
  const raw = JSON.stringify({ account: "mother", question: "পেট কামড়ায়, কী করব?", at: now - 60_000 });
  assert.equal(parseDoctorConsultDraft(raw, now, "mother"), "পেট কামড়ায়, কী করব?");
  assert.equal(parseDoctorConsultDraft(raw, now + 31 * 60_000, "mother"), "");
  assert.equal(parseDoctorConsultDraft("{broken", now, "mother"), "");
  assert.equal(parseDoctorConsultDraft(raw, now, "other"), "");
  assert.equal(parseDoctorConsultDraft(null, now, "mother"), "");
  const workspace = readFileSync("src/features/bondhon/BondhonWorkspace.tsx", "utf8");
  assert.match(workspace, /parseDoctorConsultDraft\(sessionStorage\.getItem\(doctorConsultDraftKey\)/u);
  assert.match(workspace, /function closeDraft\(\) \{[^}]*clearConsultDraft\(\)/u);
  assert.match(workspace, /function created\(request: SupportRequest\) \{[^}]*clearConsultDraft\(\)/u);
});

test("question never travels in a URL; draft is session-only and cleared on close", () => {
  const links = readFileSync("src/features/barta/BartaActionLinks.tsx", "utf8");
  assert.match(links, /sessionStorage\.setItem\(doctorConsultDraftKey/u);
  assert.doesNotMatch(links, /entry=barta-consult&/u);
  const workspace = readFileSync("src/features/bondhon/BondhonWorkspace.tsx", "utf8");
  assert.match(workspace, /sessionStorage\.removeItem\(doctorConsultDraftKey\)/u);
  const page = readFileSync("src/app/app/bondhon/page.tsx", "utf8");
  assert.match(page, /params\.entry === "barta-consult"/u);
});

test("consult opens the existing form directly in doctor mode", () => {
  const workspace = readFileSync("src/features/bondhon/BondhonWorkspace.tsx", "utf8");
  assert.match(workspace, /setDraftMessage\(question\)/u);
  assert.match(workspace, /<CareRequestForm consult=\{consultFlow\}/u);
  assert.doesNotMatch(workspace, /consultPane|mode="doctor-consult"/u);
  const form = readFileSync("src/features/bondhon/CareRequestForm.tsx", "utf8");
  assert.doesNotMatch(form, /mode\?: "doctor-consult"/u);
  assert.match(form, /disabled=\{!confirmed/u);
  assert.match(form, /step < 3/u);
});

// Live QA 2026-12-22: consult tap crashed on client navigation and the
// composer opened pre-filled with a seeded question.
test("consult opens by full navigation; composer starts empty; draft reopens consult", () => {
  const links = readFileSync(new URL("../../src/features/barta/BartaActionLinks.tsx", import.meta.url), "utf8");
  assert.match(links, /<a href=\{bartaActions\.doctorConsult\.href\}/u);
  const ask = readFileSync(new URL("../../src/app/app/ask/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(ask, /loadModuleDraft/u);
  const bondhon = readFileSync(new URL("../../src/features/bondhon/BondhonWorkspace.tsx", import.meta.url), "utf8");
  assert.match(bondhon, /if \(!consultEntry\) \{[^}]*removeItem\(doctorConsultDraftKey\)/u);
  const chat = readFileSync(new URL("../../src/features/barta/BartaEducationChat.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(chat, /পাঁচ মিনিট নিজের জন্য, আর কারো সাথে/u);
  // Decision she is still weighing: no premature consult CTA before symptoms.
  assert.equal(doctorConsultEligible("কালই ডাক্তারের কাছে যাব নাকি বাসায় দেখব?", { status: "clarification" }), false);
  // Comfort question answered with comfort guidance: no over-escalation.
  assert.equal(doctorConsultEligible("আজ রাতে আরামের জন্য কী করতে পারি?", { status: "clarification" }), false);
  assert.equal(doctorConsultEligible("আরাম পাচ্ছি না, জ্বরও আছে", { status: "clarification" }), true);
});

// Safety claim check 2026-12-22: "do not wait" replies must not present
// the consult button as the main path. Crisis/safeguarding: no button.
// Urgent: 999/find-care renders before the consult card, secondary
// wording says telling the doctor is alongside, never waiting for a reply.
test("crisis and safeguarding never get the consult button", () => {
  assert.equal(doctorConsultEligible("আমি মরে যেতে চাই, ডাক্তারকে জিজ্ঞেস করতে চাই", { status: "abstained", reason: "crisis_support" }), false);
  assert.equal(doctorConsultEligible("আমার স্বামী আমাকে মারধর করে, ডাক্তারকে জিজ্ঞেস করতে চাই", { status: "abstained", reason: "outside_education_scope" }), false);
  // Middle-tier wording the pipeline itself promises a Bondhon path for.
  assert.equal(doctorConsultEligible("মাথা ঘুরছে", { status: "clarification" }), true);
  assert.equal(doctorConsultEligible("১০০-১০১", { status: "clarification" }), true);
});

test("urgent reply: 999 before consult, consult wording forbids waiting", () => {
  const chat = readFileSync(new URL("../../src/features/barta/BartaEducationChat.tsx", import.meta.url), "utf8");
  const urgentBlock = chat.indexOf("{urgent && careHandoff && showOptions && (");
  const consultBlock = chat.indexOf("<BartaActionLinks");
  assert.ok(urgentBlock > -1 && consultBlock > urgentBlock, "999/find-care must render before the consult card on urgent replies");
  const links = readFileSync(new URL("../../src/features/barta/BartaActionLinks.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(links, /৯৯৯|999/u);
  assert.match(links, /উত্তরের অপেক্ষা করে বাসায় থাকবেন না/u);
  assert.match(links, /secondary \? "pro-btn" : "pro-btn pro-btn-primary"/u);
});

// Comprehensive pass 2026-12-22: chips before consult box, quiet 999 on
// consult-first, voice panel only on a press that starts on its button,
// consult eligibility for typo/Banglish symptom variants.
test("answer chips render before the consult box; consult-first keeps a quiet 999", () => {
  const chat = readFileSync(new URL("../../src/features/barta/BartaEducationChat.tsx", import.meta.url), "utf8");
  const chips = chat.indexOf("{options.length > 0 && (");
  const consult = chat.indexOf("<BartaActionLinks");
  assert.ok(chips > -1 && consult > chips, "symptom answer chips must render before the consult box");
  assert.match(chat, /consultFirst && \(/u);
  assert.match(chat, /খুব খারাপ লাগলে ৯৯৯-এ কল করুন/u);
  assert.match(chat, /result\.reason !== "crisis_support"/u);
});

test("voice help panel opens only on a press starting on its button", () => {
  const voice = readFileSync(new URL("../../src/features/adapt/components/VoiceDictationButton.tsx", import.meta.url), "utf8");
  assert.match(voice, /pressedHere/u);
  assert.match(voice, /onPointerDown=\{\(\) => \{ pressedHere\.current = true; \}\}/u);
  assert.match(voice, /if \(event\.detail > 0 && !fromPressHere\) return;/u);
  const chat = readFileSync(new URL("../../src/features/barta/BartaEducationChat.tsx", import.meta.url), "utf8");
  assert.match(chat, /helpOnHover=\{false\}/u);
});

test("consult eligibility covers typo and Banglish symptom variants", () => {
  for (const q of ["মাথা গুরছে", "মাথা ঘুরতেছে", "apa amar pa fule geche", "সেলাইয়ের জায়গায় বসতে অস্বস্তি", "matha gurche"]) {
    assert.equal(doctorConsultEligible(q, { status: "clarification" }), true, q);
  }
  // Crisis third-person framing: no consult, no save path.
  assert.equal(doctorConsultEligible("একজন মা বললেন তিনি আর বাঁচতে চান না", { status: "abstained", reason: "crisis_support" }), false);
});
