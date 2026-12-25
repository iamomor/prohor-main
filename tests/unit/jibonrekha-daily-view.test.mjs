import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDailyView, localDate, parseManualValue, visibleRows } from "../../src/features/jibonrekha/daily-view.ts";

const scope = suffix => `https://www.googleapis.com/auth/googlehealth${suffix}`;
const all = [scope(".sleep.readonly"), scope(".activity_and_fitness.readonly"), scope(".health_metrics_and_measurements.readonly")];
const now = Date.parse("2026-12-11T06:00:00Z");
const base = { date: "2026-12-11", manual: [], weights: [], imported: null, connection: "never", grantedScopes: [], lastSyncAt: null, now };
const row = (rows, key) => rows.find(item => item.key === key);

test("mode A, manual only: every manual field is offered and nothing recorded is not zero", () => {
    const rows = visibleRows(buildDailyView({ ...base, connection: "not-configured" }));
    assert.deepEqual(rows.map(item => item.key), ["sleep", "steps", "active_minutes", "weight", "pulse"]);
    for (const item of rows) assert.deepEqual(item.observations, [], `${item.key} stays empty`);
    assert.ok(rows.every(item => !item.canImport));
});

test("mode B, connected: imported values appear with source, and manual values are never replaced", () => {
    const rows = buildDailyView({ ...base, connection: "connected", grantedScopes: all, lastSyncAt: "2026-12-11T05:00:00Z",
        manual: [{ local_date: "2026-12-11", metric: "steps", value: 4000, revision: 2, updated_at: "2026-12-11T04:00:00Z" }],
        imported: { steps: 5210, sleep: { minutes: 410, start: "2026-12-10T17:00:00Z", end: "2026-12-11T00:30:00Z" }, restingBpm: 72 } });
    assert.deepEqual(row(rows, "steps").observations.map(item => [item.source, item.value]), [["manual", 4000], ["google", 5210]]);
    assert.equal(row(rows, "steps").observations[0].revision, 2);
    assert.deepEqual(row(rows, "sleep").observations, [{ source: "google", value: 410, unit: "min", stale: false, measuredAt: "2026-12-11T00:30:00Z" }]);
    assert.equal(row(rows, "resting_heart").observations[0].value, 72);
});

test("mode C, partial permission: only granted metrics are importable; the rest stay manual", () => {
    const rows = visibleRows(buildDailyView({ ...base, connection: "connected", grantedScopes: [scope(".sleep.readonly")], lastSyncAt: "2026-12-11T05:00:00Z",
        imported: { sleep: { minutes: 380, start: "2026-12-10T18:00:00Z", end: "2026-12-11T00:20:00Z" } } }));
    assert.equal(row(rows, "sleep").canImport, true);
    assert.equal(row(rows, "steps").canImport, false);
    assert.equal(row(rows, "steps").manualMetric, "steps");
    assert.equal(row(rows, "resting_heart"), undefined, "a device-only row without permission or data is hidden");
});

test("fresher phone steps win over older Google, even at zero, with provenance", () => {
    const phone = {
        local_date: base.date, steps: 0, origin_package: "test.fixture",
        read_at: "2026-12-11T05:00:00Z", received_at: "2026-12-11T05:01:00Z",
    };
    const input = {
        ...base, connection: "connected", grantedScopes: all, lastSyncAt: phone.read_at,
        phoneSteps: [phone], imported: { steps: 100, restingBpm: 70 },
        manual: [{ local_date: base.date, metric: "steps", value: 250, revision: 1, updated_at: phone.read_at }],
    };
    const rows = buildDailyView(input);
    // Phone received 05:01, Google last synced 05:00: the fresher phone value is primary.
    assert.deepEqual(row(rows, "steps").observations.map(({ source, value }) => [source, value]), [["manual", 250], ["phone", 0]]);
    const fallback = row(buildDailyView({ ...input, imported: {} }), "steps").observations[1];
    assert.deepEqual([fallback.source, fallback.value, fallback.origin], ["phone", 0, phone.origin_package]);
    assert.deepEqual(row(buildDailyView({ ...input, imported: { steps: 0 } }), "steps").observations.map(({ source, value }) => [source, value]), [["manual", 250], ["phone", 0]]);
    // A Google sync fresher than the phone import wins again.
    assert.deepEqual(row(buildDailyView({ ...input, lastSyncAt: "2026-12-11T05:02:00Z" }), "steps").observations.map(({ source, value }) => [source, value]), [["manual", 250], ["google", 100]]);
    assert.equal(row(rows, "resting_heart").observations[0].value, 70);
    assert.deepEqual(row(buildDailyView({ ...input, phoneSteps: [] }), "steps").observations.map(({ source }) => source), ["manual", "google"]);
});

test("mode D, reconnect required: earlier imports stay visible, marked stale, and manual entry stays available", () => {
    const rows = buildDailyView({ ...base, connection: "reconnect", lastSyncAt: null, imported: { steps: 3000 } });
    assert.deepEqual(row(rows, "steps").observations, [{ source: "google", value: 3000, unit: "steps", stale: true }]);
    assert.equal(row(rows, "steps").canImport, false);
    assert.equal(row(rows, "steps").manualMetric, "steps");
});

test("phone measurements keep device rows, source, units and observation time separate", () => {
    const stored = { local_date: base.date, origin_package: "test.fixture", read_at: "2026-12-11T05:00:00Z",
        received_at: "2026-12-11T05:01:00Z", measured_at: null };
    const rows = buildDailyView({ ...base, phoneMetrics: [
        { ...stored, metric: "distance", value: 1200 },
        { ...stored, metric: "exercise", value: 28, origin_package: null },
        { ...stored, metric: "heart_average", value: 76 },
        { ...stored, metric: "oxygen_saturation", value: 98, measured_at: "2026-12-11T04:30:00Z" },
        { ...stored, metric: "sleep", value: 400, local_date: "2026-12-10" },
    ], imported: { heartAverage: { average: 73 } } });
    assert.equal(row(rows, "distance").observations[0].unit, "m");
    assert.equal(row(rows, "exercise").observations[0].origin, null);
    assert.equal(row(rows, "oxygen_saturation").observations[0].measuredAt, "2026-12-11T04:30:00Z");
    assert.deepEqual(row(rows, "heart_average").observations.map(({ source, value }) => [source, value]), [["phone", 76]]);
    assert.deepEqual(row(rows, "sleep").observations, []);
    assert.deepEqual(row(rows, "pulse").observations, []);
});

test("an import older than 36 hours is stale; a fresh one is not", () => {
    const at = lastSyncAt => row(buildDailyView({ ...base, connection: "connected", grantedScopes: all, lastSyncAt, imported: { steps: 1 } }), "steps").observations[0].stale;
    assert.equal(at("2026-12-11T00:00:00Z"), false);
    assert.equal(at("2026-12-09T17:00:00Z"), true);
});

test("a spot pulse and wearable heart rates are never combined", () => {
    const rows = buildDailyView({ ...base, connection: "connected", grantedScopes: all, lastSyncAt: "2026-12-11T05:00:00Z",
        manual: [{ local_date: "2026-12-11", metric: "pulse_bpm", value: 96, revision: 1, updated_at: "2026-12-11T03:00:00Z" }],
        imported: { restingBpm: 70, heartAverage: { average: 82, min: 61, max: 120 } } });
    assert.deepEqual(row(rows, "pulse").observations.map(item => item.value), [96]);
    assert.deepEqual(row(rows, "resting_heart").observations.map(item => item.value), [70]);
    assert.deepEqual(row(rows, "heart_average").observations.map(item => [item.value, item.label]), [[82, "61–120"]]);
    assert.equal(row(rows, "pulse").canImport, false);
});

test("manual and Google weights coexist, grouped by Bangladesh local date", () => {
    const rows = buildDailyView({ ...base, connection: "connected", grantedScopes: all, lastSyncAt: "2026-12-11T05:00:00Z",
        weights: [
            { value: "61.2", unit: "kg", observed_at: "2026-12-10T19:30:00Z" }, // 01:30 on 11 Dec in Dhaka
            { value: "60.9", unit: "kg", observed_at: "2026-12-10T17:30:00Z" }, // 23:30 on 10 Dec in Dhaka
        ],
        imported: { weightKg: { kilograms: 61.5, measuredAt: "2026-12-11T02:00:00Z" } } });
    assert.deepEqual(row(rows, "weight").observations.map(item => [item.source, item.value]), [["manual", 61.2], ["google", 61.5]]);
    assert.equal(localDate("2026-12-10T18:00:00Z"), "2026-12-11");
    assert.equal(localDate("2026-12-10T17:59:59Z"), "2026-12-10");
});

test("manual entries for other days and history are left out of the selected day", () => {
    const manual = [
        { local_date: "2026-12-10", metric: "sleep_minutes", value: 420, revision: 1, updated_at: "x" },
        { local_date: "2026-12-11", metric: "sleep_minutes", value: 360, revision: 1, updated_at: "y" },
    ];
    assert.deepEqual(row(buildDailyView({ ...base, manual }), "sleep").observations.map(item => item.value), [360]);
    assert.deepEqual(row(buildDailyView({ ...base, manual, date: "2026-12-10" }), "sleep").observations.map(item => item.value), [420]);
});

test("typed values: hours and h:mm for sleep, Bangla digits, blank clears, out-of-range rejected", () => {
    assert.deepEqual(parseManualValue("sleep_minutes", "7.5"), { ok: true, value: 450 });
    assert.deepEqual(parseManualValue("sleep_minutes", "৭:৩০"), { ok: true, value: 450 });
    assert.deepEqual(parseManualValue("steps", "  "), { ok: true, value: null });
    assert.deepEqual(parseManualValue("steps", "0"), { ok: true, value: 0 }, "a real zero is kept");
    assert.deepEqual(parseManualValue("pulse_bpm", "12"), { ok: false });
    assert.deepEqual(parseManualValue("sleep_minutes", "25"), { ok: false });
    assert.deepEqual(parseManualValue("steps", "-5"), { ok: false });
    assert.deepEqual(parseManualValue("active_minutes", "abc"), { ok: false });
});
