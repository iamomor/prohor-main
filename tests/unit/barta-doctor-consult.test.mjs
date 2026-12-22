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
  const raw = JSON.stringify({ question: "পেট কামড়ায়, কী করব?", at: now - 60_000 });
  assert.equal(parseDoctorConsultDraft(raw, now), "পেট কামড়ায়, কী করব?");
  assert.equal(parseDoctorConsultDraft(raw, now + 31 * 60_000), "");
  assert.equal(parseDoctorConsultDraft("{broken", now), "");
  assert.equal(parseDoctorConsultDraft(null, now), "");
  const workspace = readFileSync("src/features/bondhon/BondhonWorkspace.tsx", "utf8");
  assert.match(workspace, /parseDoctorConsultDraft\(sessionStorage\.getItem\(doctorConsultDraftKey\)/u);
  assert.match(workspace, /function closeDraft\(\) \{[^}]*clearConsultDraft\(\)/u);
  assert.match(workspace, /function created\(request: SupportRequest\) \{[^}]*clearConsultDraft\(\)/u);
});

test("question never travels in a URL; draft is session-only and deleted on read", () => {
  const links = readFileSync("src/features/barta/BartaActionLinks.tsx", "utf8");
  assert.match(links, /sessionStorage\.setItem\(doctorConsultDraftKey/u);
  assert.doesNotMatch(links, /entry=barta-consult&/u);
  const workspace = readFileSync("src/features/bondhon/BondhonWorkspace.tsx", "utf8");
  assert.match(workspace, /sessionStorage\.removeItem\(doctorConsultDraftKey\)/u);
  const page = readFileSync("src/app/app/bondhon/page.tsx", "utf8");
  assert.match(page, /params\.entry === "barta-consult"/u);
});

test("consult lands on the existing Bondhon box, then the normal form", () => {
  const workspace = readFileSync("src/features/bondhon/BondhonWorkspace.tsx", "utf8");
  assert.match(workspace, /setNeedMessage\(question\)/u);
  assert.match(workspace, /<NeedComposer key=\{needMessage\} initialMessage=\{needMessage\}/u);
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
  assert.match(bondhon, /if \(!consultEntry && !question\) return;/u);
  const chat = readFileSync(new URL("../../src/features/barta/BartaEducationChat.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(chat, /পাঁচ মিনিট নিজের জন্য, আর কারো সাথে/u);
  // Decision she is still weighing: no premature consult CTA before symptoms.
  assert.equal(doctorConsultEligible("কালই ডাক্তারের কাছে যাব নাকি বাসায় দেখব?", { status: "clarification" }), false);
  // Comfort question answered with comfort guidance: no over-escalation.
  assert.equal(doctorConsultEligible("আজ রাতে আরামের জন্য কী করতে পারি?", { status: "clarification" }), false);
  assert.equal(doctorConsultEligible("আরাম পাচ্ছি না, জ্বরও আছে", { status: "clarification" }), true);
});
