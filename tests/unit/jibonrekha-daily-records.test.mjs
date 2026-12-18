import assert from "node:assert/strict";
import { test } from "node:test";
import { measureSeries } from "../../src/features/jibonrekha/measure-series.ts";
import { localDateIn } from "../../src/features/jibonrekha/day-status.ts";

// Synthetic values only.
const label = (item) => item.source;
const reading = (kind, value, observed_at) => ({ kind, value, unit: "mm[Hg]", observed_at, source: "self_reported", verification: "unverified", source_note: null });

test("one blood-pressure pair is paired", () => {
  const rows = [reading("systolic_blood_pressure", "118", "2026-12-17T18:00:00+00:00"), reading("diastolic_blood_pressure", "76", "2026-12-17T18:00:00+00:00")];
  assert.deepEqual(measureSeries(rows, "bp", label).map(point => point.values), [[118, 76]]);
});

test("two pairs saved for the same date-only time are not cross-paired", () => {
  const at = "2026-12-17T18:00:00+00:00";
  const rows = [reading("systolic_blood_pressure", "118", at), reading("diastolic_blood_pressure", "76", at), reading("systolic_blood_pressure", "130", at), reading("diastolic_blood_pressure", "84", at)];
  // Before the fix every systolic took the last diastolic (118/84 and 130/84).
  assert.deepEqual(measureSeries(rows, "bp", label), []);
});

test("two pairs with their own entry times on one day both stay correct", () => {
  const rows = [
    reading("systolic_blood_pressure", "118", "2026-12-18T02:10:00.000Z"), reading("diastolic_blood_pressure", "76", "2026-12-18T02:10:00.000Z"),
    reading("systolic_blood_pressure", "130", "2026-12-18T09:40:00.000Z"), reading("diastolic_blood_pressure", "84", "2026-12-18T09:40:00.000Z"),
  ];
  assert.deepEqual(measureSeries(rows, "bp", label).map(point => point.values), [[130, 84], [118, 76]]);
});

test("a reading entered for a Dhaka date belongs to that date, not the UTC date", () => {
  // `${date}T00:00:00+06:00` comes back from the database in UTC on the previous calendar day.
  const stored = new Date("2026-12-18T00:00:00+06:00").toISOString();
  assert.equal(stored.slice(0, 10), "2026-12-17");
  assert.equal(localDateIn(Date.parse(stored)), "2026-12-18");
  // Early morning in Dhaka is still the previous UTC day.
  assert.equal(localDateIn(Date.parse("2026-12-17T20:30:00Z")), "2026-12-18");
  assert.equal(localDateIn(Date.parse("2026-12-18T17:59:59Z")), "2026-12-18");
  assert.equal(localDateIn(Date.parse("2026-12-18T18:00:00Z")), "2026-12-19");
});
