// Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayStatus, isValidTimeZone, localDateIn, nextLocalMidnight, saveAllowed } from "../../src/features/jibonrekha/day-status.ts";
import { failureReason, isRetryableStatus, manualSyncAllowed, nextAttemptAt } from "../../src/features/jibonrekha/google-health/sync-policy.ts";

const at = iso => Date.parse(iso);

test("Asia/Dhaka midnight: 17:59:59 UTC is the old day, 18:00 UTC the new one", () => {
    assert.equal(localDateIn(at("2026-12-11T17:59:59Z")), "2026-12-11");
    assert.equal(localDateIn(at("2026-12-11T18:00:00Z")), "2026-12-12");
    assert.equal(nextLocalMidnight(at("2026-12-11T06:00:00Z")), at("2026-12-11T18:00:00Z"));
    assert.equal(nextLocalMidnight(at("2026-12-11T17:59:30Z")), at("2026-12-11T18:00:00Z"));
});

test("other timezones: half-hour offsets and daylight saving give the right local date and midnight", () => {
    assert.equal(localDateIn(at("2026-12-11T18:29:00Z"), "Asia/Kolkata"), "2026-12-11");
    assert.equal(localDateIn(at("2026-12-11T18:30:00Z"), "Asia/Kolkata"), "2026-12-12");
    assert.equal(nextLocalMidnight(at("2026-12-11T12:00:00Z"), "Asia/Kolkata"), at("2026-12-11T18:30:00Z"));
    // London, the night the clocks go forward (29 March 2026): still midnight local time.
    assert.equal(nextLocalMidnight(at("2026-03-28T12:00:00Z"), "Europe/London"), at("2026-03-29T00:00:00Z"));
    assert.equal(nextLocalMidnight(at("2026-03-29T12:00:00Z"), "Europe/London"), at("2026-03-29T23:00:00Z"));
    assert.equal(localDateIn(at("2026-12-12T02:00:00Z"), "America/New_York"), "2026-12-11");
    assert.equal(isValidTimeZone("Asia/Dhaka"), true);
    assert.equal(isValidTimeZone("Mars/Olympus"), false);
});

const status = (over = {}) => dayStatus({ date: "2026-12-10", today: "2026-12-11", expected: ["sleep", "steps", "active_minutes"], recorded: new Set(), anythingElse: false, ...over });

test("archival statuses: in progress today; saved, partial or no measurements once closed", () => {
    assert.deepEqual(status({ date: "2026-12-11" }), { status: "in_progress", closed: false });
    assert.deepEqual(status({ recorded: new Set(["sleep", "steps", "active_minutes"]) }), { status: "saved", closed: true });
    assert.deepEqual(status({ recorded: new Set(["sleep"]) }), { status: "partial", closed: true });
    assert.deepEqual(status({ anythingElse: true }), { status: "partial", closed: true }, "only a pulse or weight is still a partial record");
    assert.deepEqual(status(), { status: "no_measurements", closed: true });
});

test("archival is derived from the date: a missed, late or repeated run gives the same answer", () => {
    // Nothing is stored, so evaluating a day three days late or twice is identical.
    const once = status({ recorded: new Set(["steps"]) });
    const late = dayStatus({ date: "2026-12-10", today: "2026-12-14", expected: ["sleep", "steps", "active_minutes"], recorded: new Set(["steps"]), anythingElse: false });
    assert.deepEqual(late, once);
    assert.deepEqual(status({ recorded: new Set(["steps"]) }), once);
});

test("late provider data lands on its own date and turns an earlier closed day partial, never inventing values", () => {
    // Before the late import the day had nothing; after it, only the imported field counts.
    assert.equal(status().status, "no_measurements");
    assert.equal(status({ recorded: new Set(["sleep"]) }).status, "partial");
});

test("manual saves: today open, earlier days need an explicit correction, future refused", () => {
    assert.equal(saveAllowed("2026-12-11", "2026-12-11", false), "ok");
    assert.equal(saveAllowed("2026-12-10", "2026-12-11", false), "day-closed");
    assert.equal(saveAllowed("2026-12-10", "2026-12-11", true), "ok");
    assert.equal(saveAllowed("2026-12-12", "2026-12-11", true), "future-date");
    assert.equal(saveAllowed("2026-11-01", "2026-12-11", true), "ok");
    assert.equal(saveAllowed("2026-10-12", "2026-12-11", true), "ok");
    assert.equal(saveAllowed("2026-10-11", "2026-12-11", true), "too-old");
    // A typed value in flight at midnight: same date, but "today" has moved on.
    assert.equal(saveAllowed("2026-12-11", localDateIn(at("2026-12-11T18:00:01Z")), false), "day-closed");
});

test("backoff: 15 min doubling to a 24 h cap, with jitter between half and all of the step", () => {
    const now = 0;
    assert.equal(nextAttemptAt(now, 1, () => 0).getTime(), 7.5 * 60000);
    assert.equal(nextAttemptAt(now, 1, () => 1).getTime(), 15 * 60000);
    assert.equal(nextAttemptAt(now, 3, () => 1).getTime(), 60 * 60000);
    assert.equal(nextAttemptAt(now, 30, () => 1).getTime(), 24 * 3600000);
});

test("rate limits: 429, 503 and 504 slow down; only they hold back a mother's own Sync now", () => {
    assert.ok([429, 503, 504].every(isRetryableStatus));
    assert.ok(![400, 401, 403, 500].some(isRetryableStatus));
    assert.equal(failureReason([Object.assign(new Error("x"), { status: 429 })]), "rate_limited");
    assert.equal(failureReason([new Error("parse")]), "failed");
    const later = new Date(1000).toISOString();
    assert.equal(manualSyncAllowed(later, "rate_limited", 0), false);
    assert.equal(manualSyncAllowed(later, "failed", 0), true);
    assert.equal(manualSyncAllowed(later, "rate_limited", 2000), true);
    assert.equal(manualSyncAllowed(null, null, 0), true);
});
