import assert from "node:assert/strict";
import test from "node:test";
import { pricingPlans } from "../../src/lib/membership/catalog.ts";
import { giftDisclosure, giftLimits, giftPlans, giftProposal, giftTerms, initialGiftDraft } from "../../src/lib/membership/gift-of-care.ts";

test("gift packages use the original catalog and only allow mother-premium plans", () => {
  assert.deepEqual(giftPlans.map(plan => plan.id), ["mother_plus", "care_pass", "motherhood_pass"]);
  for (const plan of giftPlans) assert.equal(plan, pricingPlans.find(item => item.id === plan.id));
  for (const [id, cost, duration, savings] of [
    ["mother_plus", "BDT 149", "1 month", 0],
    ["care_pass", "BDT 799", "6 months", 95],
    ["motherhood_pass", "BDT 1,499", "12 months", 289],
  ]) {
    const result = giftTerms(id, "en");
    assert.deepEqual([result.price, result.duration, result.savings], [cost, duration, savings]);
  }
  for (const id of ["mother_free", "doctor_free", "doctor_pro", "unknown"]) {
    assert.equal(giftProposal({ ...initialGiftDraft, planId: id }, "en"), null);
  }
});

test("proposal generation supports blank optional fields and every output carries the disclosure", () => {
  const draft = { ...initialGiftDraft };
  const blank = giftProposal(draft, "en");
  assert.match(blank.text, /PROHOR.*Gift of Care/);
  assert.ok(blank.text.includes(giftDisclosure.en));
  assert.match(blank.text, /Proposed membership: Mother Plus/);
  assert.match(blank.text, /Proposed duration: 1 month/);
  assert.match(blank.text, /Illustrative sponsorship cost: BDT 149/);
  assert.doesNotMatch(blank.text, /\n(For|From|Relationship|Personal message)/);
  const edited = giftProposal({ ...draft, planId: "care_pass", recipient: "  Recipient  ", sponsor: " Sponsor ",
    relationship: "family", message: " Wishing you well.\nTake care. " }, "en");
  assert.match(edited.text, /For: Recipient\nFrom: Sponsor\nRelationship: Family member/);
  assert.match(edited.text, /Wishing you well\.\nTake care\./);
  assert.deepEqual(draft, initialGiftDraft);
  assert.ok(giftProposal(draft, "bn").text.includes(giftDisclosure.bn));
  assert.match(giftProposal({ ...draft, planId: "motherhood_pass" }, "bn").text, /১২ মাস.*\n.*১,৪৯৯ টাকা/);
});

test("invalid relationship or oversized personal fields are rejected and text remains literal", () => {
  for (const [key, value] of [
    ["recipient", "x".repeat(giftLimits.name + 1)],
    ["sponsor", "x".repeat(giftLimits.name + 1)],
    ["message", "x".repeat(giftLimits.message + 1)],
    ["relationship", "__proto__"],
  ]) {
    assert.equal(giftProposal({ ...initialGiftDraft, [key]: value }, "en"), null);
  }
  const copy = "<strong>literal text</strong>";
  assert.ok(giftProposal({ ...initialGiftDraft, message: copy }, "en").text.includes(copy));
});
