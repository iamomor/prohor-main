import test from "node:test";
import assert from "node:assert/strict";
import { googleBackfillWindow, healthRangeDays, pregnancyHealthRange, priorHealthRange, resolveHealthDays, shiftHealthDate, summarizeHealth } from "../../src/features/jibonrekha/health-history.ts";
import { syntheticHealthHistory } from "../../src/features/jibonrekha/health-demo.ts";
import { readMaternalObservations } from "../../src/features/jibonrekha/read-maternal-observations.ts";
import { healthChartPeriods, maternalRecordMetric, rollingHealthRange } from "../../src/features/jibonrekha/health-history.ts";
import { filterHistory } from "../../src/features/jibonrekha/history-source.ts";

test("manual trend keeps incompatible glucose units and same-day readings separate", () => {
    const date = "2026-12-21";
    const metric = maternalRecordMetric("glucose", "mmol/L");
    const otherUnit = maternalRecordMetric("glucose", "mg/dL");
    assert.notEqual(metric, otherUnit);
    assert.equal(maternalRecordMetric("glucose", null), undefined);
    const data = resolveHealthDays([
        { date, metric, source: "manual", value: 4.2, measuredAt: date + "T01:00:00Z" },
        { date, metric, source: "manual", value: 4.8, measuredAt: date + "T02:00:00Z" },
        { date, metric: otherUnit, source: "manual", value: 93 },
    ]);
    const days = filterHistory(data, "manual");
    assert.deepEqual(healthChartPeriods(days, metric, { from: date, to: date }).periods[0].readings.map(row => row.value), [4.8, 4.2]);
    assert.equal(summarizeHealth(days, otherUnit, { from: date, to: date }).count, 1);
});

test("long chart periods sum resolved activity, preserve gaps and keep the latest paired observation", () => {
    const rows = resolveHealthDays([
        { date: "2026-01-31", metric: "steps", source: "google", value: 0 },
        { date: "2026-01-31", metric: "steps", source: "phone", value: 100 },
        { date: "2026-03-01", metric: "steps", source: "phone", value: 25 },
        { date: "2026-03-03", metric: "steps", source: "phone", value: 30 },
        { date: "2026-03-01", metric: "blood_pressure", source: "manual", value: 115, second: 75 },
        { date: "2026-03-03", metric: "blood_pressure", source: "manual", value: 120, second: 80 },
    ]);
    const range = { from: "2026-01-01", to: "2026-05-01" };
    const chart = healthChartPeriods(rows, "steps", range);
    assert.equal(chart.grouping, "month");
    assert.deepEqual(chart.periods.map(period => [period.from, period.recorded, period.readings[0]?.value]), [
        ["2026-01-01", 1, 100], ["2026-02-01", 0, undefined], ["2026-03-01", 2, 55],
        ["2026-04-01", 0, undefined], ["2026-05-01", 0, undefined],
    ]);
    const march = healthChartPeriods(rows, "blood_pressure", range).periods[2];
    assert.deepEqual(march.readings.map(point => [point.date, point.value, point.second]), [["2026-03-03", 120, 80]]);
    assert.equal(healthChartPeriods(rows, "steps", { from: "2026-03-01", to: "2026-04-30" }).grouping, "week");
    assert.equal(healthChartPeriods(rows, "steps", { from: "2026-03-01", to: "2026-03-30" }).grouping, "day");
});

test("maternal reads retry only when the pressure pair column is missing", async () => {
    const older = { data: [{ id: "existing" }], error: null };
    const missing = { data: null, error: { code: "42703", message: "column health_observations.bp_pair_id does not exist" } };
    const fields = [];
    const result = await readMaternalObservations(async projection => {
        fields.push(projection);
        return projection.endsWith(",bp_pair_id") ? missing : older;
    });
    assert.equal(result, older);
    assert.equal(fields.length, 2);
    assert.equal(fields[0], fields[1] + ",bp_pair_id");

    for (const response of [
        { data: [{ id: "paired", bp_pair_id: "pair" }], error: null },
        { data: null, error: { code: "42501", message: "permission denied" } },
        { data: null, error: { code: "42703", message: "column other_field does not exist" } },
    ]) {
        let calls = 0;
        assert.equal(await readMaternalObservations(async () => { calls++; return response; }), response);
        assert.equal(calls, 1);
    }
});

const date = "2026-12-20";
const point = (metric, source, value, extra = {}) => ({ date, metric, source, value, ...extra });
test("reconciles each date and metric without counting duplicate imports, and keeps independent entries", () => {
    const phone = point("steps", "phone", 5180, { writer: "com.fitbit.FitbitMobile" });
    const manual = point("steps", "manual", 990);
    const otherDay = point("steps", "phone", 100, { date: "2026-12-19" });
    const sleep = point("sleep", "phone", 420);
    const oxygen = point("oxygen_saturation", "phone", 98);
    const first = resolveHealthDays([phone, sleep, oxygen, otherDay, manual, point("sleep", "google", 415)]);
    assert.equal(first.find(row => row.metric === "steps" && row.date === date).primary[0], phone);
    const corrected = resolveHealthDays([...first.flatMap(row => [...row.primary, ...row.alternatives]), point("steps", "google", 0)]);
    const stepDay = corrected.find(row => row.metric === "steps" && row.date === date);
    // No timestamps on either side: the phone-code path is primary, Google is the alternative.
    assert.equal(stepDay.primary[0], phone);
    assert.deepEqual(stepDay.alternatives.map(row => row.source), ["manual", "google"]);
    assert.equal(corrected.find(row => row.metric === "sleep").primary[0].source, "phone");
    // A fresher Google point wins over an older phone import.
    const fresherGoogle = resolveHealthDays([
        point("steps", "phone", 5180, { updatedAt: date + "T01:00:00Z" }),
        point("steps", "google", 6000, { updatedAt: date + "T02:00:00Z" }),
    ]);
    assert.equal(fresherGoogle[0].primary[0].source, "google");
    assert.equal(corrected.find(row => row.metric === "oxygen_saturation").primary[0], oxygen);
    assert.equal(corrected.find(row => row.date === otherDay.date).primary[0], otherDay);
});

test("counts coverage instead of treating missing dates as zero and keeps paired pressure readings", () => {
    const range = { from: "2026-12-18", to: date };
    const days = resolveHealthDays([
        point("steps", "manual", 100, { date: range.from }), point("steps", "phone", 300),
        point("blood_pressure", "manual", 118, { second: 76, measuredAt: `${date}T16:00:00Z` }),
        point("blood_pressure", "clinical", 110, { second: 70, measuredAt: `${date}T03:00:00Z` }),
        point("blood_pressure", "manual", 115),
        point("heart_average", "google", 72), point("heart_average", "phone", 74, { date: range.from }),
    ]);
    const steps = summarizeHealth(days, "steps", range);
    assert.deepEqual([steps.total, steps.average, steps.recorded, steps.missing], [400, 200, 2, 1]);
    const bp = summarizeHealth(days, "blood_pressure", range);
    assert.deepEqual([bp.count, bp.average, bp.secondAverage, bp.latest.value], [2, 114, 73, 118]);
    assert.equal(summarizeHealth(days, "heart_average", range).average, null);
    assert.equal(summarizeHealth(days, "weight", range).latest, null);
});

test("uses inclusive calendar days and handles leap dates and ordinal pregnancy week 41", () => {
    for (const count of [1, 3, 7, 30]) {
        const range = { from: shiftHealthDate("2028-03-01", 1 - count), to: "2028-03-01" };
        assert.equal(healthRangeDays(range), count);
        assert.equal(healthRangeDays(priorHealthRange(range)), count);
        assert.equal(priorHealthRange(range).to, shiftHealthDate(range.from, -1));
    }
    const start = "2028-02-28";
    const record = { last_menstrual_period_date: start, estimated_due_date: shiftHealthDate(start, 280) };
    for (const week of Array.from({ length: 41 }, (_, index) => index + 1)) {
        const range = pregnancyHealthRange(record, { week }, "2028-12-10");
        assert.equal(range.from, shiftHealthDate(start, (week - 1) * 7));
        assert.equal(healthRangeDays(range), 7);
    }
    assert.equal(pregnancyHealthRange(record, { trimester: 2 }, date).from, shiftHealthDate(start, 98));
    assert.equal(pregnancyHealthRange(record, { trimester: 3 }, date).from, shiftHealthDate(start, 196));
    assert.deepEqual(pregnancyHealthRange(record, "all", "2028-12-10", "2028-12-02"), { from: start, to: "2028-12-02" });
});

test("every overlapping metric selects per date and retains the independent spot observations", () => {
    for (const metric of ["steps", "distance", "exercise", "active_minutes", "energy", "sleep", "oxygen_saturation",
        "heart_average", "heart_latest", "heart_min", "heart_max", "resting_heart", "hrv", "hrv_deep"]) {
        const earlier = "2026-12-19";
        const days = resolveHealthDays([point(metric, "phone", 100), point(metric, "google", 1), point(metric, "phone", 50, { date: earlier })]);
        assert.deepEqual(days.map(day => [day.date, day.primary[0].source, day.primary[0].value]), [[earlier, "phone", 50], [date, "phone", 100]]);
    }
    const sameMoment = { measuredAt: `${date}T08:00:00Z` };
    assert.equal(resolveHealthDays([point("pulse", "manual", 75, sameMoment), point("pulse", "bluetooth", 75, sameMoment)])[0].primary.length, 2);
    assert.equal(resolveHealthDays([point("blood_pressure", "manual", 120, { second: 75 }), point("blood_pressure", "phone", 112, { second: 71 })])[0].primary.length, 2);
});

test("Google historical chunks resume from the same window and reach the final permitted date", () => {
    const first = googleBackfillWindow(date, null);
    assert.deepEqual(first, { from: "2026-12-07", to: "2026-12-13", nextThrough: "2026-12-06" });
    assert.deepEqual(googleBackfillWindow(date, null), first);
    const days = [];
    let next = first;
    while (next) {
        for (let value = next.from; value <= next.to; value = shiftHealthDate(value, 1)) days.push(value);
        next = googleBackfillWindow(date, next.nextThrough);
    }
    assert.equal(new Set(days).size, 359);
    assert.equal(days.sort()[0], shiftHealthDate(date, -365));
});

test("synthetic history includes all weeks in the test fixture and no future days for the active mother", () => {
    const from = "2026-01-01";
    const last = shiftHealthDate(from, 286);
    const current = shiftHealthDate(from, 175);
    const active = syntheticHealthHistory(from, current, { from, to: last });
    assert.ok(active.every(point => point.synthetic && point.date <= current));
    const full = syntheticHealthHistory(from, last, { from, to: last });
    assert.ok(full.some(point => point.date >= shiftHealthDate(from, 280)));
    assert.ok(full.some(point => point.metric === "steps" && point.value === 0));
    assert.ok(full.some(point => point.metric === "sleep" && point.start && point.start.slice(0, 10) < point.date));
    assert.deepEqual(full, syntheticHealthHistory(from, last, { from, to: last }));
});

test("rolling health periods always end today so a fresh phone sync shows", () => {
    const saved = { from: "2026-12-19", to: "2026-12-25" };
    assert.deepEqual(rollingHealthRange("7", "2026-12-26", saved), { from: "2026-12-20", to: "2026-12-26" });
    assert.deepEqual(rollingHealthRange("today", "2026-12-26", saved), { from: "2026-12-26", to: "2026-12-26" });
    assert.deepEqual(rollingHealthRange("30", "2026-12-26", saved), { from: "2026-11-27", to: "2026-12-26" });
    assert.deepEqual(rollingHealthRange("custom", "2026-12-26", saved), saved);
    assert.deepEqual(rollingHealthRange("pregnancy", "2026-12-26", saved), saved);
});
