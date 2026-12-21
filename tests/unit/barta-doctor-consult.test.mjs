import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { doctorConsultEligible } = await loadTs(new URL("../../src/features/barta/doctor-consult.ts", import.meta.url));
const { bartaActions } = await loadTs(new URL("../../src/features/barta/barta-actions.ts", import.meta.url));

test("middle tier: unanswered safety concern gets the consult CTA", () => {
  assert.equal(doctorConsultEligible("পেট কামড়ায়, কী করুম?", { status: "abstained", reason: "insufficient_evidence" }), true);
  assert.equal(doctorConsultEligible("গা গরম, রুচি নাই", { status: "clarification" }), true);
  assert.equal(doctorConsultEligible("pet betha kore ki korbo", { status: "abstained", reason: "insufficient_evidence" }), true);
  assert.equal(doctorConsultEligible("মন খুব খারাপ লাগছে", { status: "abstained", reason: "mental_health_support" }), true);
  assert.equal(doctorConsultEligible("আমি ডাক্তারকে জিজ্ঞেস করতে চাই", { status: "grounded" }), true);
});

test("urgent and crisis never get the consult CTA", () => {
  assert.equal(doctorConsultEligible("রক্তপাত হচ্ছে, পেট ব্যথা", { status: "abstained", reason: "urgent_care" }), false);
  assert.equal(doctorConsultEligible("ডাক্তারকে জিজ্ঞেস করব, রক্তপাত হচ্ছে", { status: "abstained", reason: "urgent_care" }), false);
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

test("question never travels in a URL; draft is session-only and deleted on read", () => {
  const links = readFileSync("src/features/barta/BartaActionLinks.tsx", "utf8");
  assert.match(links, /sessionStorage\.setItem\(doctorConsultDraftKey/u);
  assert.doesNotMatch(links, /entry=barta-consult&/u);
  const workspace = readFileSync("src/features/bondhon/BondhonWorkspace.tsx", "utf8");
  assert.match(workspace, /sessionStorage\.removeItem\(doctorConsultDraftKey\)/u);
  const page = readFileSync("src/app/app/bondhon/page.tsx", "utf8");
  assert.match(page, /params\.entry === "barta-consult"/u);
});

test("consult form: doctor-only, pre-selected, consent still required", () => {
  const form = readFileSync("src/features/bondhon/CareRequestForm.tsx", "utf8");
  assert.match(form, /canReceiveRecords === true/u);
  assert.match(form, /disabled=\{!confirmed/u);
  assert.match(form, /step < \(consult \? 1 : 3\)/u);
});
