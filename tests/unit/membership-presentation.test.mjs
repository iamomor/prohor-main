import assert from "node:assert/strict";
import test from "node:test";
import { pricingPlans } from "../../src/lib/membership/catalog.ts";
import { commercialTerms, membershipBenefits } from "../../src/lib/membership/presentation.ts";

test("dashboard terms retain the six catalog prices and commercial periods", () => {
  assert.deepEqual(pricingPlans.map(plan => commercialTerms(plan, "en")), [
    "BDT 0 · Forever", "BDT 149 per month", "BDT 799 upfront for 6 months",
    "BDT 1,499 upfront for 12 months", "BDT 0 · Forever", "BDT 599 per month",
  ]);
  assert.equal(commercialTerms(pricingPlans[3], "bn"), "১২ মাসের জন্য একবারে ১,৪৯৯ টাকা");
});

test("the simulator is available and both administrative templates and Poth Plus need an eligible demo", () => {
  for (const audience of ["mother", "doctor"]) {
    assert.ok(membershipBenefits[audience].some(benefit => benefit.availability === "available"));
    assert.ok(membershipBenefits[audience].some(benefit => benefit.availability === "planned"));
  }
  const all = Object.values(membershipBenefits).flat();
  assert.equal(all.find(benefit => benefit.en.startsWith("Custom visit organizer"))?.availability, "demo");
  assert.equal(all.find(benefit => benefit.en.startsWith("Care Benefits simulator"))?.availability, "available");
  assert.equal(all.find(benefit => benefit.en.startsWith("Reusable administrative templates"))?.availability, "demo");
  for (const feature of ["Funded consultation benefits", "Additional tools for nonclinical administrative work"]) {
    assert.equal(all.find(benefit => benefit.en.startsWith(feature))?.availability, "planned");
  }
});
