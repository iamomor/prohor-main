import { test } from "node:test";
import assert from "node:assert/strict";
import {
    dailyActiveEnergy, dailyExercise, dailyHeartRateVariability, dailyOxygenSaturation, dailyRestingHeartRate, latestHeartRate,
    normalizeExercise, normalizeHrv, normalizeLatestHeart, normalizeResting,
} from "../../src/features/jibonrekha/google-health/metrics.ts";

const date = value => { const [year, month, day] = value.split("-").map(Number); return { year, month, day }; };
const listing = (pages, seen = []) => async url => {
    const target = new URL(url);
    seen.push(target);
    const index = Number(target.searchParams.get("pageToken") ?? 0);
    return Response.json({ dataPoints: pages[index] ?? [], ...(index + 1 < pages.length && { nextPageToken: String(index + 1) }) });
};

test("daily oxygen preserves the documented sleep-average percentage and skips invalid or out-of-range values", async () => {
    const seen = [];
    const point = (day, averagePercentage) => ({ dailyOxygenSaturation: { date: date(day), averagePercentage } });
    const result = await dailyOxygenSaturation("token", "2026-12-04", "2026-12-11", listing([
        [point("2026-12-05", 98.4), point("2026-12-06", 104)],
        [point("2026-12-07", 97.2), point("2026-12-11", 99)],
    ], seen));
    assert.equal(seen[0].pathname, "/v4/users/me/dataTypes/daily-oxygen-saturation/dataPoints");
    assert.deepEqual(result, [{ date: "2026-12-05", percentage: 98.4 }, { date: "2026-12-07", percentage: 97.2 }]);
});

test("resting heart rate: documented filter, int64 string values, corrections replace, malformed and out-of-range dropped", async () => {
    const seen = [];
    const point = (day, bpm) => ({ dailyRestingHeartRate: { date: date(day), beatsPerMinute: bpm } });
    const result = await dailyRestingHeartRate("token", "2026-12-04", "2026-12-11", listing([[
        point("2026-12-05", "71"), point("2026-12-05", "69"), point("2026-12-06", "0"), point("2026-12-07", 70),
        point("2026-12-11", "65"), { dailyRestingHeartRate: { beatsPerMinute: "70" } },
    ]], seen));
    assert.equal(seen[0].pathname, "/v4/users/me/dataTypes/daily-resting-heart-rate/dataPoints");
    assert.equal(seen[0].searchParams.get("filter"), 'daily_resting_heart_rate.date >= "2026-12-04" AND daily_resting_heart_rate.date < "2026-12-11"');
    assert.deepEqual(result, [{ date: "2026-12-05", bpm: 69 }]);
    assert.deepEqual(normalizeResting([], "2026-12-04", "2026-12-11"), [], "no record stays empty, never zero");
});

test("HRV keeps documented millisecond fields only and omits days with no value", async () => {
    const seen = [];
    const result = await dailyHeartRateVariability("token", "2026-12-04", "2026-12-11", listing([[
        { dailyHeartRateVariability: { date: date("2026-12-05"), averageHeartRateVariabilityMilliseconds: 42.37, entropy: 1.2 } },
        { dailyHeartRateVariability: { date: date("2026-12-06"), nonRemHeartRateBeatsPerMinute: "60" } },
        { dailyHeartRateVariability: { date: date("2026-12-07"), deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds: 55 } },
        { dailyHeartRateVariability: { date: date("2026-12-08"), averageHeartRateVariabilityMilliseconds: -3 } },
    ]], seen));
    assert.equal(seen[0].searchParams.get("filter"), 'daily_heart_rate_variability.date >= "2026-12-04" AND daily_heart_rate_variability.date < "2026-12-11"');
    assert.deepEqual(result, [{ date: "2026-12-05", averageMs: 42.4 }, { date: "2026-12-07", deepSleepRmssdMs: 55 }]);
    assert.ok(!JSON.stringify(normalizeHrv(result, "2026-12-04", "2026-12-11")).includes("stress"));
});

test("latest heart rate picks the newest valid sample, uses the local date and ignores future samples", () => {
    const sample = (time, bpm, offset = "21600s") => ({ heartRate: { sampleTime: { physicalTime: time, utcOffset: offset }, beatsPerMinute: bpm } });
    const now = Date.parse("2026-12-10T20:00:00Z");
    const latest = normalizeLatestHeart([
        sample("2026-12-10T19:58:00Z", "88"), sample("2026-12-10T19:59:00Z", "92"),
        sample("2026-12-10T21:00:00Z", "70"), sample("2026-12-10T19:59:30Z", "400"), sample("2026-12-10T19:59:40Z", 80),
    ], now);
    assert.deepEqual(latest, { date: "2026-12-11", bpm: 92, measuredAt: "2026-12-10T19:59:00.000Z" });
    assert.equal(normalizeLatestHeart([], now), null);
});

test("latest heart rate widens the window 1h → 6h → 24h and reports none as missing", async () => {
    const filters = [];
    const empty = async url => { filters.push(new URL(url).searchParams.get("filter")); return Response.json({ dataPoints: [] }); };
    assert.equal(await latestHeartRate("token", new Date("2026-12-10T20:00:00Z"), empty), null);
    assert.deepEqual(filters, [
        'heart_rate.sample_time.physical_time >= "2026-12-10T19:00:00.000Z" AND heart_rate.sample_time.physical_time < "2026-12-10T20:00:00.000Z"',
        'heart_rate.sample_time.physical_time >= "2026-12-10T14:00:00.000Z" AND heart_rate.sample_time.physical_time < "2026-12-10T20:00:00.000Z"',
        'heart_rate.sample_time.physical_time >= "2026-12-09T20:00:00.000Z" AND heart_rate.sample_time.physical_time < "2026-12-10T20:00:00.000Z"',
    ]);
});

test("a list that never finishes paging fails the metric instead of returning partial data", async () => {
    const endless = async () => Response.json({ dataPoints: [], nextPageToken: "more" });
    await assert.rejects(dailyRestingHeartRate("token", "2026-12-04", "2026-12-11", endless), /Incomplete/);
    await assert.rejects(dailyExercise("token", "2026-12-04", "2026-12-11", async () => new Response(null, { status: 429 })), /429/);
});

test("exercise: provider id dedup, overlapping devices counted once, active duration preferred, local start date", async () => {
    const seen = [];
    const session = (name, type, start, end, active) => ({ ...(name && { name }), exercise: {
        interval: { startTime: start, startUtcOffset: "21600s", endTime: end }, exerciseType: type, ...(active && { activeDuration: active }) } });
    const result = await dailyExercise("token", "2026-12-04", "2026-12-11", listing([[
        session("users/me/dataTypes/exercise/dataPoints/a", "WALKING", "2026-12-05T01:00:00Z", "2026-12-05T01:40:00Z", "1800s"),
        session("users/me/dataTypes/exercise/dataPoints/a", "WALKING", "2026-12-05T01:00:00Z", "2026-12-05T01:40:00Z", "1800s"),
        session(null, "WALKING", "2026-12-05T01:05:00Z", "2026-12-05T01:30:00Z"), // second device, same walk
        session(null, "YOGA", "2026-12-05T19:00:00Z", "2026-12-05T19:20:00Z"), // 01:00 on 6 Dec in Dhaka
        session(null, "RUNNING", "2026-12-07T01:00:00Z", "2026-12-07T00:00:00Z"), // end before start
        session(null, "RUNNING", "2026-12-07T01:00:00Z", "2026-12-07T01:10:00Z", "9000s"), // active longer than elapsed
    ]], seen));
    assert.equal(seen[0].searchParams.get("filter"), 'exercise.interval.civil_start_time >= "2026-12-04" AND exercise.interval.civil_start_time < "2026-12-11"');
    assert.deepEqual(result, [
        { date: "2026-12-05", minutes: 30, sessions: [{ type: "WALKING", minutes: 30, start: "2026-12-05T01:00:00.000Z", end: "2026-12-05T01:40:00.000Z" }] },
        { date: "2026-12-06", minutes: 20, sessions: [{ type: "YOGA", minutes: 20, start: "2026-12-05T19:00:00.000Z", end: "2026-12-05T19:20:00.000Z" }] },
    ]);
    assert.deepEqual(normalizeExercise([], "2026-12-04", "2026-12-11"), []);
});

test("active energy uses the daily rollup kcalSum, omits days without a value and rejects duplicate days", async () => {
    let body;
    const rollup = rows => async (url, options) => { body = JSON.parse(options.body); return Response.json({ rollupDataPoints: rows }); };
    const day = (value, kcal) => ({ civilStartTime: { date: date(value) }, ...(kcal !== undefined && { activeEnergyBurned: { kcalSum: kcal } }) });
    assert.deepEqual(await dailyActiveEnergy("token", "2026-12-04", "2026-12-11", rollup([day("2026-12-05", 312.6), day("2026-12-06"), day("2026-12-07", 0)])),
        [{ date: "2026-12-05", activeKcal: 313 }, { date: "2026-12-07", activeKcal: 0 }]);
    assert.equal(body.windowSizeDays, 1);
    await assert.rejects(dailyActiveEnergy("token", "2026-12-04", "2026-12-11", rollup([day("2026-12-05", 1), day("2026-12-05", 2)])), /Invalid energy/);
    await assert.rejects(dailyActiveEnergy("token", "2026-11-01", "2026-12-11", rollup([])), /Invalid energy range/);
});
