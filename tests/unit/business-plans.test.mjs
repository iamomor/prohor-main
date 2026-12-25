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

test("generic doctor invite link is a working onboarding entry, token flow preserved", async () => {
  const landing = await read("src/features/bondhon/DoctorInvitationLanding.tsx");
  // No-token (generic link) state must not be a dead end.
  assert.doesNotMatch(landing, /Open the full invitation link you received to continue\."/);
  for (const text of [
    "generic link herself",
    "carries no health data and shares no records",
    "while it is pending you cannot see any mother",
    "Team approval is not by itself proof of clinical credentials",
    "paying never grants approval, priority or ranking",
    "mother must separately choose you and consent",
    "Requests and responses are never guaranteed",
    "Apply as a doctor",
    "Sign in to apply",
    "/account?doctorInvite=1",
  ]) assert.ok(landing.includes(text), text);
  // Personal token invitations keep working exactly as before.
  assert.match(landing, /Accept invitation/);
  assert.match(landing, /invitationToken\.safeParse/);
  assert.match(landing, /action: "accept", token: submitted/);
});

test("no paid priority, ranking or referral selling copy in business surfaces", async () => {
  const [catalog, presentation, plans, templates] = await Promise.all([
    read("src/lib/membership/catalog.ts"),
    read("src/lib/membership/presentation.ts"),
    read("src/components/marketing/PlansStory.tsx"),
    read("src/features/provider/TemplateLibrary.tsx"),
  ]);
  for (const surface of [catalog, presentation]) {
    assert.doesNotMatch(surface, /priority|ranking|referral commission|privileged/i);
  }
  for (const surface of [plans, templates]) {
    assert.doesNotMatch(surface, /priority listing|earnings reporting|funded launch/i);
    assert.match(surface, /never sells privileged access, queue priority, ranking or referrals/);
  }
  const doctorPro = pricingPlans.find(plan => plan.id === "doctor_pro");
  assert.ok(doctorPro.features.some(feature => /templates/.test(feature.en)));
  assert.ok(doctorPro.features.some(feature => /planned, later/.test(feature.en)));
});
