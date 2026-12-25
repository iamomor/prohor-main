// Slice C (round-2): smartwatch production gate + demo/synthetic identity.
// Run: node --test src/features/jibonrekha/demo-identity.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { smartwatchEnabledFrom } from "./feature-gates.ts";
import { isDemoBaby, isDemoPregnancy, isDemoSourceNote, withDemoMark } from "./demo-identity.ts";
import { pregnancyLabelOf } from "./care-plan/visit-prep.ts";

test("smartwatch is OFF unless the env flag is exactly 'true'", () => {
  assert.equal(smartwatchEnabledFrom(undefined), false);
  assert.equal(smartwatchEnabledFrom(""), false);
  assert.equal(smartwatchEnabledFrom("false"), false);
  assert.equal(smartwatchEnabledFrom("1"), false);
  assert.equal(smartwatchEnabledFrom("yes"), false);
  assert.equal(smartwatchEnabledFrom("TRUE"), false);
  assert.equal(smartwatchEnabledFrom("true"), true);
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
