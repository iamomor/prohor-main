// Regression tests for the 2026-12-25 Jibonrekha QA fixes.
// Run: node --test src/features/jibonrekha/qa-fixes.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSummary, emptyChoice, selectable } from "./care-plan/visit-prep.ts";
import { cleanAmount, planKey } from "./care-plan/birth-plan.ts";
import { parseManualValue } from "./daily-view.ts";
import { accountJourney } from "./account-journey.ts";

const obs = (id, value) => ({ id, subject: "mother", kind: "systolic_blood_pressure", value, unit: "mm[Hg]", observed_at: "2026-12-20T00:00:00+06:00", source: "self_reported", verification: "self_reported", pregnancy_id: "p1" });

test("C3: corrected-away values are neither selectable nor printable", () => {
  const records = { observations: [obs("old", "180"), obs("new", "120")], corrections: [{ old_observation_id: "old" }], pregnancies: [{ id: "p1", label: "Current" }] };
  assert.deepEqual(selectable(records).map((row) => row.id), ["new"]);
  const summary = buildSummary(records, { ...emptyChoice(), observations: ["old", "new"] }, { visitDate: null, stage: null });
  assert.deepEqual(summary.measurements.map((line) => line.id), ["new"]);
  assert.equal(summary.measurements[0].pregnancyLabel, "Current");
});

test("C2/M27: birth plan is account-scoped and Bangla-digit amounts parse", () => {
  assert.equal(planKey("acct-1"), "prohor-birth-plan-v1:acct-1");
  assert.equal(cleanAmount("৫০০০"), 5000);
  assert.equal(cleanAmount("5000.50"), null);
  assert.equal(cleanAmount(-5), null);
});

test("M4: sleep 7:99 and 0 are rejected, Bangla digits accepted", () => {
  assert.equal(parseManualValue("sleep_minutes", "7:99").ok, false);
  assert.equal(parseManualValue("sleep_minutes", "0").ok, false);
  assert.deepEqual(parseManualValue("sleep_minutes", "৭:৩০"), { ok: true, value: 450 });
});

test("M28: overdue mother keeps her week until 42 weeks, then journey ends", () => {
  const pregnancy = { estimated_due_date: "2026-11-19", last_menstrual_period_date: null };
  assert.deepEqual(accountJourney(pregnancy, "2026-11-26")?.weeks, 41);
  assert.equal(accountJourney(pregnancy, "2026-12-10"), null);
});

// --- Round 2 slice A: glucose context, observation delete copy ---
import { glucoseContextLabel, glucoseContextNote, glucoseContextOf, glucoseContextSuffix } from "./glucose-context.ts";
import { observationDeleteError } from "./observation-delete.ts";

test("glucose context round-trips through the source_note marker", () => {
  assert.equal(glucoseContextNote("fasting"), "glucose-context:fasting");
  assert.equal(glucoseContextNote(""), null);
  assert.equal(glucoseContextNote("bogus"), null);
  assert.equal(glucoseContextOf({ kind: "glucose", source_note: "glucose-context:after_meal" }), "after_meal");
  assert.equal(glucoseContextOf({ kind: "glucose", source_note: "Corrected by record owner" }), null);
  assert.equal(glucoseContextOf({ kind: "weight", source_note: "glucose-context:fasting" }), null);
  assert.equal(glucoseContextLabel("fasting", true), "খালি পেটে");
  assert.equal(glucoseContextSuffix({ kind: "glucose", source_note: "glucose-context:random" }, true), " · যেকোনো সময়");
  assert.equal(glucoseContextSuffix({ kind: "glucose", source_note: null }, true), "");
});

test("glucose context reaches the printable visit-prep summary", () => {
  const records = {
    observations: [{ id: "g1", subject: "mother", kind: "glucose", value: "5.4", unit: "mmol/L", observed_at: "2026-12-20T00:00:00+06:00", source: "self_reported", verification: "self_reported", pregnancy_id: "p1", source_note: "glucose-context:fasting" }],
    corrections: [], pregnancies: [{ id: "p1", label: "Current" }],
  };
  const summary = buildSummary(records, { ...emptyChoice(), observations: ["g1"] }, { visitDate: null, stage: null });
  assert.equal(summary.measurements[0].glucoseContext, "fasting");
});

test("delete failure copy is honest and never claims success", () => {
  for (const reason of ["not-enabled", "linked", "not-found", "failed"]) {
    const bn = observationDeleteError(reason, true);
    assert.match(bn, /মোছা হয়নি|সরানো হয়নি|কিছু মোছা হয়নি/);
  }
  assert.match(observationDeleteError("not-enabled", true), /চালু হয়নি/);
});
