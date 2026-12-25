// Slice C (round-2): smartwatch production gate + demo/synthetic identity.
// Run: node --test src/features/jibonrekha/demo-identity.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { smartwatchEnabledFrom } from "./feature-gates.ts";
import { isDemoBaby, isDemoPregnancy, isDemoSourceNote, withDemoMark } from "./demo-identity.ts";
import { pregnancyLabelOf } from "./care-plan/visit-prep.ts";

test("smartwatch connect is ON by default; only explicit 'false' hides it", () => {
  // Restored 2026-12-26: an unset env var must never make the feature vanish.
  assert.equal(smartwatchEnabledFrom(undefined), true);
  assert.equal(smartwatchEnabledFrom(""), true);
  assert.equal(smartwatchEnabledFrom("true"), true);
  assert.equal(smartwatchEnabledFrom("1"), true);
  assert.equal(smartwatchEnabledFrom("yes"), true);
  assert.equal(smartwatchEnabledFrom("false"), false);
});

test("seeded pregnancies/babies are detected from the markers seeders write", () => {
  // scripts/demo/showcase-fill.sql + shusthota-demo.json labels
  assert.equal(isDemoPregnancy({ label: "Current pregnancy (demo)" }), true);
  assert.equal(isDemoPregnancy({ label: "SHOWCASE V2 shared pregnancy (synthetic)" }), true);
  assert.equal(isDemoPregnancy({ label: "আমার গর্ভকাল", source_note: "Synthetic showcase fixture v2" }), true);
  assert.equal(isDemoBaby({ label: "Baby record (demo)" }), true);
  assert.equal(isDemoBaby({ label: "Newborn showcase (synthetic)" }), true);
  assert.equal(isDemoBaby({ label: "ডেমো: শিশু" }), true);
  assert.equal(isDemoSourceNote("Demo record for testing"), true);
  assert.equal(isDemoSourceNote("Synthetic showcase fixture v2 · week 1"), true);
});

test("real records are not labelled demo", () => {
  assert.equal(isDemoPregnancy({ label: "আমার গর্ভকাল", source_note: null }), false);
  assert.equal(isDemoPregnancy({ label: "Second pregnancy" }), false);
  assert.equal(isDemoBaby({ label: "মুনা" }), false);
  assert.equal(isDemoBaby({ label: "Demola" }), false);
  assert.equal(isDemoSourceNote("Bujhi local OCR; reviewed by mother"), false);
  assert.equal(isDemoSourceNote(null), false);
});

test("withDemoMark marks text-only places once, in the reader's language", () => {
  assert.equal(withDemoMark("Current pregnancy (demo)", true), "Current pregnancy (demo) · নমুনা");
  assert.equal(withDemoMark("Current pregnancy (demo)", false), "Current pregnancy (demo)");
  assert.equal(withDemoMark("আমার গর্ভকাল", true, true), "আমার গর্ভকাল · নমুনা");
  assert.equal(withDemoMark("আমার গর্ভকাল", true, false), "আমার গর্ভকাল");
  assert.equal(withDemoMark("মুনা", false), "মুনা");
});

test("summary/print pregnancy label carries the demo mark", () => {
  const records = { observations: [], pregnancies: [
    { id: "p1", label: "Current pregnancy (demo)" },
    { id: "p2", label: "আমার গর্ভকাল", source_note: null },
  ] };
  assert.equal(pregnancyLabelOf(records, "p1"), "Current pregnancy (demo) · নমুনা");
  assert.equal(pregnancyLabelOf(records, "p2"), "আমার গর্ভকাল");
  assert.equal(pregnancyLabelOf(records, null), null);
});

test("after a recorded birth, a seeded current pregnancy reads as before birth, demo mark kept", async () => {
  const { pregnancyDisplayLabel, pregnancyEndedByBirth } = await import("./demo-identity.ts");
  const pregnancy = { id: "p1", label: "Current pregnancy (demo)", estimated_due_date: "2027-03-21", last_menstrual_period_date: null };
  const babies = [{ pregnancy_id: null, birth_date: "2026-12-14" }];
  assert.equal(pregnancyEndedByBirth(pregnancy, babies, "2026-12-25"), true);
  assert.equal(
    pregnancyDisplayLabel(pregnancy.label, false, { demo: true, ended: true }),
    "Pregnancy before birth (demo)",
  );
  assert.equal(
    pregnancyDisplayLabel(pregnancy.label, true, { demo: true, ended: true }),
    "জন্মের আগের গর্ভকাল (demo) · নমুনা",
  );
  // A new pregnancy begun after that birth is still current.
  const next = { id: "p2", label: "Current pregnancy (demo)", estimated_due_date: "2027-11-01", last_menstrual_period_date: "2027-01-25" };
  assert.equal(pregnancyEndedByBirth(next, babies, "2027-03-01"), false);
  // Her own label wording is never rewritten.
  assert.equal(pregnancyDisplayLabel("আমার গর্ভকাল", true, { demo: false, ended: true }), "আমার গর্ভকাল");
  const records = { observations: [], pregnancies: [pregnancy], babies };
  assert.equal(pregnancyLabelOf(records, "p1"), "জন্মের আগের গর্ভকাল (demo) · নমুনা");
});
