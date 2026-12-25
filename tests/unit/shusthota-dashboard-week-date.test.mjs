// M28/M29 regressions: Shusthota counts completed pregnancy weeks exactly
// like Jibonrekha, and the dashboard works in Asia/Dhaka calendar dates,
// including the 00:00-05:59 window where the UTC date is still yesterday.
// Synthetic dates only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accountJourney } from "../../src/features/jibonrekha/account-journey.ts";
import {
  dhakaDateOf,
  dhakaTodayMs,
  visitOnOrAfterDhakaToday,
} from "../../src/features/dashboard/dashboard-dates.ts";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("M29: dashboard today is the Asia/Dhaka date across Dhaka midnight", () => {
  // 18:30 UTC on the 24th is already 00:30 on the 25th in Dhaka.
  assert.equal(dhakaDateOf(dhakaTodayMs(Date.parse("2026-12-24T18:30:00Z"))), "2026-12-25");
  for (const instant of [
    "2026-12-25T00:00:00+06:00",
    "2026-12-25T00:30:00+06:00",
    "2026-12-25T05:59:00+06:00",
    "2026-12-25T06:00:00+06:00",
    "2026-12-25T23:59:00+06:00",
  ]) {
    assert.equal(dhakaDateOf(dhakaTodayMs(Date.parse(instant))), "2026-12-25", instant);
  }
  assert.equal(dhakaDateOf(dhakaTodayMs(Date.parse("2026-12-24T23:59:00+06:00"))), "2026-12-24");
  // The value handed to stageOn is that Dhaka date, not the UTC date.
  const earlyDhaka = dhakaTodayMs(Date.parse("2026-12-25T01:00:00+06:00"));
  assert.equal(dhakaDateOf(earlyDhaka), "2026-12-25");
});

test("M29: a visit later today in Dhaka is not dropped before 06:00 Dhaka", () => {
  const today = dhakaTodayMs(Date.parse("2026-12-25T01:00:00+06:00"));
  assert.equal(visitOnOrAfterDhakaToday("2026-12-25T00:30:00+06:00", today), true);
  assert.equal(visitOnOrAfterDhakaToday("2026-12-25T05:00:00+06:00", today), true);
  assert.equal(visitOnOrAfterDhakaToday("2026-12-26T00:30:00+06:00", today), true);
  assert.equal(visitOnOrAfterDhakaToday("2026-12-24T23:30:00+06:00", today), false);
  assert.equal(visitOnOrAfterDhakaToday("not-a-date", today), false);
});

test("M29: dashboard no longer derives a date from a UTC ISO string", () => {
  const dashboard = read("src/features/dashboard/MotherDashboard.tsx");
  assert.doesNotMatch(dashboard, /toISOString\(\)\.slice\(0, 10\)/);
  assert.match(dashboard, /stageOn\(dhakaDateOf\(today\)/);
  assert.match(dashboard, /visitOnOrAfterDhakaToday\(visit\.occurred_at, today\)/);
});

// The exact call Shusthota's useLifeStage makes: LMP only, never an EDD estimate.
const shusthotaWeek = (lmp, today) =>
  accountJourney({ estimated_due_date: null, last_menstrual_period_date: lmp }, today)?.weeks ?? null;
const addDays = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

test("M28: Shusthota week is completed weeks, matching Jibonrekha at boundaries", () => {
  const lmp = "2026-06-15";
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 3)), 0); // 0w3d, not "week 1"
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 13 * 7 + 6)), 13); // 13w6d
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 14 * 7)), 14); // 14w0d
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 27 * 7 + 3)), 27); // 27w3d, not 28
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 27 * 7 + 6)), 27); // 27w6d
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 28 * 7)), 28); // 28w0d
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 42 * 7)), 42); // 42w0d, Jibonrekha's cap
  assert.equal(shusthotaWeek(lmp, addDays(lmp, 42 * 7 + 1)), null);
  assert.equal(shusthotaWeek(lmp, addDays(lmp, -1)), null); // future LMP
});

test("M28: Shusthota reuses Jibonrekha's week count instead of its own ordinal", () => {
  const hook = read("src/features/shusthota/useLifeStage.ts");
  assert.match(hook, /accountJourney\(\{ estimated_due_date: null, last_menstrual_period_date: lmp \}, today\)/);
  assert.doesNotMatch(hook, /604800000\) \+ 1/);
});
