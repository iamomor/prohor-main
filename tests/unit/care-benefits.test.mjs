import assert from "node:assert/strict";
import test from "node:test";
import { calculateCareBenefits, careAssumptions, parseConsultationCount, parseConsultationFee } from "../../src/lib/membership/care-benefits.ts";
import { commercialTerms, formatBdt } from "../../src/lib/membership/presentation.ts";

test("all four mother plans use the specified per-consultation policy", () => {
  for (const [plan, invite, membership, invitation, payment] of [
    ["mother_free", false, 0, 0, 50_000],
    ["mother_free", true, 0, 2_500, 47_500],
    ["mother_plus", false, 2_500, 0, 47_500],
    ["mother_plus", true, 2_500, 2_500, 45_000],
    ["care_pass", true, 2_500, 2_500, 45_000],
    ["motherhood_pass", true, 2_500, 2_500, 45_000],
  ]) {
    const result = calculateCareBenefits(careAssumptions.fee, 1, plan, invite);
    assert.deepEqual([result.membership, result.invitation, result.payment], [membership, invitation, payment]);
    assert.equal(result.fee, 50_000);
  }
});

test("low-fee, fractional, zero and maximum fees conserve every paisa", () => {
  for (const [fee, expected] of [[0, 0], [1, 1], [2_499, 2_499], [3_000, 3_000], [5_000, 5_000], [10_000_000, 5_000]]) {
    for (const invitation of [false, true]) for (const id of ["mother_free", "mother_plus"]) {
      const result = calculateCareBenefits(fee, 30, id, invitation);
      assert.equal(result.payment + result.savings, fee);
      assert.ok(result.payment >= 0 && result.savings >= 0 && result.savings <= expected);
      if (id === "mother_plus" && invitation) assert.equal(result.savings, expected);
    }
  }
  const low = calculateCareBenefits(3_000, 1, "mother_plus", true);
  assert.equal(low.invitation, 500);
  assert.equal(low.monthly.extraSavings, 500);
});

test("localized input accepts exact decimals and rejects invalid ranges and precision", () => {
  for (const [text, paisa] of [["0", 0], ["100000", 10_000_000], ["৫০০.২৫", 50_025], ["0.01", 1], ["৫.১", 510]]) {
    assert.equal(parseConsultationFee(text), paisa);
  }
  for (const text of ["", "-1", "Infinity", "NaN", "1,000", "100000.01", "1.001", "1e3", "taka"]) {
    assert.equal(parseConsultationFee(text), null);
  }
  for (const text of ["", "-1", "31", "1.5", "NaN"]) assert.equal(parseConsultationCount(text), null);
  assert.equal(parseConsultationCount("০"), 0);
  assert.equal(parseConsultationCount("৩০"), 30);
  for (const fee of [-1, NaN, Infinity, 1.1, 10_000_001]) {
    assert.equal(calculateCareBenefits(fee, 1, "mother_plus", false), null);
  }
  assert.equal(calculateCareBenefits(50_000, 31, "mother_plus", false), null);
  assert.equal(calculateCareBenefits(50_000, 1, "doctor_pro", false), null);
});

test("monthly costs compare like-for-like and retain prepaid precision", () => {
  const zero = calculateCareBenefits(50_000, 0, "mother_plus", true);
  assert.deepEqual(zero.monthly, {
    gross: 0, membership: 0, invitation: 0, savings: 0, consultation: 0, freeConsultation: 0,
    extraSavings: 0, price: 14_900, combined: 14_900, netPrice: 14_900,
  });
  // Cap: one discounted consultation per paid month, invitation once,
  // 50 taka total — extra consultations never multiply the saving.
  const both = calculateCareBenefits(50_000, 2, "mother_plus", true);
  assert.equal(both.monthly.savings, 5_000);
  assert.equal(both.monthly.consultation, 95_000);
  assert.equal(both.monthly.combined, 109_900);
  assert.equal(both.monthly.freeConsultation, 97_500);
  assert.equal(both.monthly.extraSavings, 2_500);
  assert.equal(both.monthly.netPrice, 12_400);
  const many = calculateCareBenefits(50_000, 30, "mother_plus", true);
  assert.equal(many.monthly.savings, 5_000);
  assert.equal(many.monthly.netPrice, 12_400);
  assert.ok(many.monthly.consultation >= 0);
  for (const [id, months, price, display, upfront] of [
    ["care_pass", 6, 79_900, "BDT 133.17", "BDT 799 upfront for 6 months"],
    ["motherhood_pass", 12, 149_900, "BDT 124.92", "BDT 1,499 upfront for 12 months"],
  ]) {
    const result = calculateCareBenefits(50_000, 1, id, true);
    assert.equal(result.months, months);
    assert.equal(result.monthly.price, price);
    assert.equal(result.monthly.combined, 45_000 * months + price);
    assert.equal(result.monthly.netPrice, price - 2_500 * months);
    assert.equal(formatBdt(result.monthly.price / (100 * result.months), "en"), display);
    assert.equal(commercialTerms(result.plan, "en"), upfront);
  }
});
