import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { backgroundSyncConfigured, schedulerAuthorized } from "../../src/features/jibonrekha/google-health/scheduler-auth.ts";

const secret = "s".repeat(32);

test("scheduler accepts only the exact bearer secret and denies missing or short secrets", () => {
    assert.equal(schedulerAuthorized(`Bearer ${secret}`, secret), true);
    assert.equal(schedulerAuthorized(`Bearer ${secret}x`, secret), false);
    assert.equal(schedulerAuthorized(secret, secret), false);
    assert.equal(schedulerAuthorized(null, secret), false);
    assert.equal(schedulerAuthorized("Bearer ", undefined), false);
    assert.equal(schedulerAuthorized("Bearer short", "short"), false);
});

test("background sync is reported only when a caller is configured", () => {
    assert.equal(backgroundSyncConfigured({}), false);
    assert.equal(backgroundSyncConfigured({ GOOGLE_HEALTH_SCHEDULER_SECRET: secret }), false);
    assert.equal(backgroundSyncConfigured({ CRON_SECRET: secret }), false);
    assert.equal(backgroundSyncConfigured({ VERCEL: "1", CRON_SECRET: "short" }), false);
    assert.equal(backgroundSyncConfigured({ VERCEL: "1", CRON_SECRET: secret }), true);
    assert.equal(backgroundSyncConfigured({ GOOGLE_HEALTH_EXTERNAL_SCHEDULER: "true", GOOGLE_HEALTH_SCHEDULER_SECRET: secret }), true);
});

test("vercel.json schedules the scheduler route once a day", async () => {
    const config = JSON.parse(await readFile(new URL("../../vercel.json", import.meta.url), "utf8"));
    const cron = config.crons.find(item => item.path === "/api/google-health/scheduler");
    assert.ok(cron);
    // Daily only: Vercel Hobby rejects more frequent schedules.
    assert.match(cron.schedule, /^\d{1,2} \d{1,2} \* \* \*$/u);
});
