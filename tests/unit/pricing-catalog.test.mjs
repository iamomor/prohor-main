import assert from "node:assert/strict";
import test from "node:test";
import { prepaidTerms, pricingPlans } from "../../src/components/marketing/pricing-catalog.ts";

test("pricing has the six approved IDs, prices, and audience sizes", () => {
  assert.deepEqual(pricingPlans.map(({ id, price, audience }) => [id, price, audience]), [
    ["mother_free", 0, "mother"],
    ["mother_plus", 149, "mother"],
    ["care_pass", 799, "mother"],
    ["motherhood_pass", 1499, "mother"],
    ["doctor_free", 0, "doctor"],
    ["doctor_pro", 599, "doctor"],
  ]);
  assert.deepEqual(pricingPlans.filter(plan => plan.featured).map(plan => plan.id), ["mother_plus"]);
  assert.ok(pricingPlans.every(plan => plan.action === (plan.price === 0 ? "registration" : "preview")));
});

test("prepaid passes share Mother Plus benefits and calculate pricing from its monthly rate", () => {
  const [, plus, six, twelve] = pricingPlans;
  assert.equal(six.entitlement, plus.entitlement);
  assert.equal(twelve.entitlement, plus.entitlement);
  assert.deepEqual(prepaidTerms(six), { monthlyEquivalent: 799 / 6, savings: 95 });
  assert.deepEqual(prepaidTerms(twelve), { monthlyEquivalent: 1499 / 12, savings: 289 });
  assert.equal(prepaidTerms(plus), null);
});
