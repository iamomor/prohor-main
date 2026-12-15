// Synthetic records only (no real people or health data).
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";

register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
const { babyDay, rowsFor, growthRows, milestoneRows, vaccineRecords, EPI_SCHEDULE, newbornQuestions, newbornQuestionHref } = await import("../../src/features/jibonrekha/newborn.ts");
const { maternalMeasurementSchema, babyMeasurementSchema, newbornKinds } = await import("../../src/lib/contracts/health.ts");
const { educationTopics } = await import("../../src/features/barta/education-topics.ts");

const A1 = "a1", A2 = "a2";
const row = (id, kind, value, unit, at, subject = "baby", baby_id = A1) => ({ id, subject, baby_id: subject === "baby" ? baby_id : undefined, pregnancy_id: subject === "mother" ? "p1" : undefined, kind, value, unit, observed_at: at });
const rows = [
  row("1", "feeding", "15", "min", "2026-12-12T08:00:00+06:00"),
  row("2", "feeding", "60", "mL", "2026-12-12T11:00:00+06:00"),
  row("3", "diaper_wet", "2", "{count}", "2026-12-12T09:00:00+06:00"),
  row("4", "sleep", "120", "min", "2026-12-11T23:30:00+06:00"),                // previous local day
  row("5", "feeding", "30", "min", "2026-12-12T07:00:00+06:00", "baby", A2),   // other child
  row("6", "sleep", "400", "min", "2026-12-12T06:00:00+06:00", "mother"),      // mother (e.g. Google Health): never the baby's
  row("7", "weight", "3.4", "kg", "2026-12-05T10:00:00+06:00"),
  row("8", "weight", "61", "kg", "2026-12-05T10:00:00+06:00", "mother"),
  row("9", "length", "51.5", "cm", "2026-12-05T10:00:00+06:00"),
  row("10", "milestone", "Synthetic: smiled", null, "2026-12-10T10:00:00+06:00"),
  row("11", "milestone", "Synthetic: other child", null, "2026-12-10T10:00:00+06:00", "baby", A2),
];

test("mother-child and child-child isolation: only this baby's rows are read", () => {
  assert.deepEqual(rowsFor(rows, A1).map(r => r.id).sort(), ["1", "10", "2", "3", "4", "7", "9"]);
  assert.deepEqual(growthRows(rows, A1).map(r => r.id).sort(), ["7", "9"]);
  assert.deepEqual(milestoneRows(rows, A1).map(r => r.id), ["10"]);
  assert.deepEqual(milestoneRows(rows, A2).map(r => r.id), ["11"]);
  assert.equal(rowsFor(rows, "unknown").length, 0);
});

test("daily summary: partial logs stay partial; nothing logged is null, never zero; Dhaka day boundary", () => {
  const day = babyDay(rows, A1, "2026-12-12");
  assert.deepEqual(day.feedings, { entries: 2, minutes: 15, mL: 60 });
  assert.equal(day.wet, 2);
  assert.equal(day.dirty, null);
  assert.equal(day.sleepMinutes, null);           // the 23:30 sleep belongs to 11 Dec; the mother's sleep is never counted
  assert.equal(babyDay(rows, A1, "2026-12-11").sleepMinutes, 120);
  assert.deepEqual(babyDay([], A1, "2026-12-12"), { feedings: null, sleepMinutes: null, wet: null, dirty: null });
});

test("vaccines: recorded only from her entries; missed and unknown kept distinct; never auto-administered", () => {
  const v = [
    row("v1", "vaccine_dose", "BCG", null, "2026-12-03T10:00:00+06:00"),
    row("v2", "vaccine_missed", "Synthetic-X", null, "2026-12-04T10:00:00+06:00"),
    row("v3", "vaccine_missed", "Synthetic-Y", null, "2026-12-04T10:00:00+06:00"),
    row("v4", "vaccine_dose", "synthetic-y", null, "2026-12-08T10:00:00+06:00"),
    row("v5", "vaccine_dose", "Other child dose", null, "2026-12-03T10:00:00+06:00", "baby", A2),
    row("v6", "vaccine_unknown", "BCG", null, "2026-12-09T10:00:00+06:00"),
  ];
  const view = vaccineRecords(v, A1);
  const by = Object.fromEntries(view.map(item => [item.name.toLowerCase(), item]));
  assert.equal(by.bcg.state, "unknown");
  assert.equal(by.bcg.doses.length, 1);
  assert.equal(by.bcg.latestOn, "2026-12-09T10:00:00+06:00");
  assert.equal(by["synthetic-x"].state, "missed");
  assert.equal(by["synthetic-y"].state, "recorded");   // a later recorded dose supersedes the missed note
  assert.equal(by["other child dose"], undefined);
  assert.deepEqual(vaccineRecords([], A1), []);       // nothing recorded is not "given" and not "missed"
  assert.equal(EPI_SCHEDULE.status, "pending_verification");
  assert.equal(EPI_SCHEDULE.source, null);
  const src = readFileSync("src/features/jibonrekha/newborn.ts", "utf8") + readFileSync("src/features/jibonrekha/BabyPanel.tsx", "utf8");
  assert.ok(!/\b(6|10|14)\s*weeks?\b|Pentavalent|PCV|fIPV|\bMR\b/i.test(src), "no hardcoded schedule");
});

test("contract: newborn kinds only for a baby; positive values; diaper counts whole", () => {
  for (const kind of newbornKinds) {
    const text = kind.startsWith("vaccine_") || kind === "milestone";
    const unit = text ? null : kind === "feeding" || kind === "sleep" ? "min" : kind.startsWith("diaper") ? "{count}" : "cm";
    const m = { kind, value: text ? "Synthetic" : "3", unit };
    assert.equal(babyMeasurementSchema.safeParse(m).success, true, kind);
    assert.equal(maternalMeasurementSchema.safeParse(m).success, false, `mother ${kind}`);
  }
  assert.equal(babyMeasurementSchema.safeParse({ kind: "diaper_wet", value: "0", unit: "{count}" }).success, false);
  assert.equal(babyMeasurementSchema.safeParse({ kind: "diaper_wet", value: "1.5", unit: "{count}" }).success, false);
  assert.equal(babyMeasurementSchema.safeParse({ kind: "feeding", value: "-5", unit: "min" }).success, false);
  assert.equal(babyMeasurementSchema.safeParse({ kind: "length", value: "50", unit: "kg" }).success, false);
  assert.equal(babyMeasurementSchema.safeParse({ kind: "hemoglobin", value: "11", unit: "g/dL" }).success, false);
  assert.equal(maternalMeasurementSchema.safeParse({ kind: "weight", value: "60", unit: "kg" }).success, true);
});

test("migration guard: additive validator; new kinds baby-only; no schedule; rollback written", () => {
  const sql = readFileSync("supabase/migrations/20261215010000_jibonrekha_vaccine_unknown.sql", "utf8");
  for (const kind of newbornKinds) assert.match(sql, new RegExp(`'${kind}'[^\\n]*subject = 'baby'`), kind);
  for (const old of ["'weight'", "'temperature'", "'hemoglobin'", "'glucose'", "'fetal_heart_rate'", "'systolic_blood_pressure'"]) assert.ok(sql.includes(old), old);
  assert.match(sql, /Rollback:/);
  assert.doesNotMatch(sql, /drop table|alter table|::numeric/i);
});

test("route: durable baby history fetched; unmigrated newborn save is 'not switched on', not her error", () => {
  const route = readFileSync("src/app/api/jibonrekha/route.ts", "utf8");
  assert.match(route, /durableBabyKinds = \["weight", "length", "head_circumference", "vaccine_dose", "vaccine_missed", "vaccine_unknown", "milestone"\]/);
  assert.match(route, /newborn && result\.error\.code === "22023"\) return jsonNoStore\(\{ code: "not-enabled"/);
  assert.match(route, /newborn && Date\.parse\(record\.observedAt\) > Date\.now\(\)/);
});

test("reviewed newborn education links point at existing Barta questions only", () => {
  for (const key of newbornQuestions) assert.ok(educationTopics[key], key);
  assert.equal(newbornQuestionHref("newborn", false).href, `/app/ask?q=${encodeURIComponent(educationTopics.newborn.en)}`);
});
