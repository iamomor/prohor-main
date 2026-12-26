// Overview redesign from the user-supplied prototype
// (PROHOR_home__redesigned_-_Main.html): exact tokens, no preview tabs,
// real-data wiring for mother / doctor-CHW / supporter landings.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const css = read("src/features/dashboard/overview-prototype.module.css");
const shared = read("src/features/dashboard/OverviewPrototype.tsx");
const mother = read("src/features/dashboard/MotherDashboard.tsx");
const provider = read("src/features/shonket/care/ProviderInbox.tsx");
const supporter = read("src/features/bondhon/SupportTasksPanel.tsx");

test("prototype tokens are exact (hero, ring, cards, pills)", () => {
  assert.match(css, /linear-gradient\(120deg, #063f49, #0b6b73 60%, #b9735a\)/);
  assert.match(css, /border-radius: 2rem/); // hero 32px
  assert.match(css, /border-radius: 1\.5rem/); // card 24px
  assert.match(css, /--ov-teal: #065a66/);
  assert.match(css, /--ov-border: #dde8e8/);
  assert.match(css, /--ov-muted: #5b7478/);
  assert.match(css, /background: #084c56/); // ring centre
  assert.match(shared, /conic-gradient\(#ffd9a8/);
  assert.match(css, /flex: 1 1 10\.625rem/); // stat 170px basis
  assert.match(css, /flex: 1 1 20rem/); // mood/questions 320px basis
  assert.match(css, /flex: 1 1 15rem/); // module card 240px basis
});

test("preview tabs are not implemented; state comes from real records", () => {
  for (const file of [shared, mother, provider, supporter])
    assert.doesNotMatch(file, /প্রিভিউ:/);
  assert.match(mother, /deriveStageOn/);
  assert.match(mother, /postpartum_recovery/);
  assert.match(mother, /প্রহরে স্বাগতম/);
  assert.match(mother, /আপনার গর্ভাবস্থা, সপ্তাহ/);
  assert.match(mother, /বাচ্চার বয়স/);
});

test("mood and water persist through the existing Shusthota APIs", () => {
  assert.match(mother, /saveWellnessEntry\(\{ mood: value \}\)/);
  assert.match(mother, /addHydration\(GLASS_ML\)/);
  assert.match(mother, /getHydration\("today"\)/);
  assert.match(mother, /আজ কেমন আছেন\?/);
});

test("questions carry into Barta; footer keeps warning signs + 999", () => {
  assert.match(shared, /\/app\/ask\?q=/);
  assert.match(shared, /tel:999/);
  assert.match(shared, /বিপদচিহ্ন দেখুন/);
  assert.match(mother, /safetyHref="\/app\/safety"/);
  assert.match(provider, /safetyHref="\/account\/safety"/);
  assert.match(supporter, /safetyHref="\/account\/safety"/);
});

test("doctor/CHW and supporter landings use the same design with real counts", () => {
  assert.match(provider, /OverviewHero/);
  assert.match(provider, /count\("new"\)/);
  assert.match(supporter, /OverviewHero/);
  assert.match(supporter, /আপনার দায়িত্বের কাজ/);
  // Existing work surfaces stay: queue chips/detail and task lanes.
  assert.match(provider, /className="chips"/);
  assert.match(supporter, /supporterStatusWords/);
  // Hero carries the title; the old section heading stays only for screen
  // readers / anchors, never as a visible duplicate.
  assert.match(provider, /<h2 className="sr-only" id="h1"/);
  assert.match(supporter, /role === "supporter" && tasks !== null \? "sr-only"/);
});

test("hero title stays white against the shell heading rule", () => {
  // .app-module h1[class] in app-module.css sets color: var(--pro-text);
  // the hero title rule needs higher specificity + explicit light colour,
  // or it renders dark-on-teal in the real shell (live defect 2026-12-26).
  assert.match(css, /\.root \.hero \.heroText h1 \{[^}]*color: #fff/);
});

test("no sample prototype values are hardcoded", () => {
  for (const file of [mother, provider, supporter]) {
    assert.doesNotMatch(file, /নীলা/);
    assert.doesNotMatch(file, /১১২\/৭১/);
  }
});
