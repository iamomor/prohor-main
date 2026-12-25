import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { pricingPlans } from "../../src/lib/membership/catalog.ts";

const read = path => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("six plans keep PDF prices and demo CTAs", () => {
  assert.deepEqual(pricingPlans.map(plan => [plan.id, plan.price]), [
    ["mother_free", 0], ["mother_plus", 149], ["care_pass", 799],
    ["motherhood_pass", 1499], ["doctor_free", 0], ["doctor_pro", 599],
  ]);
  assert.equal(pricingPlans.find(plan => plan.id === "mother_plus").cta.en, "Try Plus demo");
  assert.equal(pricingPlans.find(plan => plan.id === "doctor_pro").cta.en, "Preview Pro");
});

test("public /plans page, homepage strip and nav/footer links exist", async () => {
  const [page, strip, nav, footer, plans] = await Promise.all([
    read("src/app/plans/page.tsx"),
    read("src/components/marketing/Homepage.tsx"),
    read("src/components/marketing/PublicNav.tsx"),
    read("src/components/marketing/HomepageFooter.tsx"),
    read("src/components/marketing/PlansStory.tsx"),
  ]);
  assert.match(page, /PlansPage/);
  assert.match(strip, /from "\.\/PlansStory"/);
  assert.match(plans, /More convenience, same care/);
  assert.match(plans, /BDT 149\/month/);
  assert.match(plans, /pricing-tile/);
  assert.match(plans, /Continue with Free/);
  assert.doesNotMatch(plans, /More report history|Family sharing extras/);
  assert.match(nav, /\["\/plans", copy\("Plans"/);
  assert.match(footer, /href="\/plans"/);
  assert.match(footer, /\/plans#pricing-terms/);
  assert.match(footer, /href="\/help"/);
  for (const text of ["Compare benefits", "Savings preview (simulated)", "Questions about plans", "Pricing terms",
    "no automatic renewal", "never grants doctor approval", "For mothers", "For doctors"]) {
    assert.ok(plans.includes(text), text);
  }
});

test("demo has no allowlist copy and invite helper is generic", async () => {
  const [controls, bondhon, migration] = await Promise.all([
    read("src/features/auth/account/MembershipControls.tsx"),
    read("src/features/bondhon/DoctorInvitations.tsx"),
    read("supabase/migrations/20261225220000_membership_demo_open.sql"),
  ]);
  assert.doesNotMatch(controls, /enrolled accounts|one-demo|only use one demo/);
  assert.match(controls, /Every signed-in account can try the no-charge demo/);
  assert.match(controls, /demo_unavailable/);
  assert.match(bondhon, /Generic doctor onboarding link/);
  assert.match(bondhon, /no health data or personal token/);
  assert.match(bondhon, /Existing personal invitations/);
  assert.match(migration, /allowed := true/);
  assert.doesNotMatch(migration, /Demo enrollment required|Demo already used/);
});
