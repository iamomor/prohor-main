import assert from "node:assert/strict";
import test from "node:test";
import { phoneImportRejection } from "../../src/features/jibonrekha/phone-import-mode.ts";

const today = "2026-12-20";
const review = { syntheticReview: true, realEnabled: false };
const production = { syntheticReview: false, realEnabled: true };
const disabled = { syntheticReview: false, realEnabled: false };
const synthetic = {
    entries: [{ local_date: today, steps: 1400, origin_package: "test.prohor_sync" }],
    metrics: [{ local_date: today, metric: "sleep", value: 425, origin_package: "test.prohor_sync" }],
};
const real = { entries: [{ local_date: today, steps: 500, origin_package: null }] };

test("synthetic review accepts only the current approved fixture", () => {
    assert.equal(phoneImportRejection(synthetic, null, today, review), null);
    assert.equal(phoneImportRejection(synthetic, null, "2026-12-21", review), "synthetic-review-only");
    assert.equal(phoneImportRejection(real, null, today, review), "synthetic-review-only");
    assert.equal(phoneImportRejection(real, "health-connect", today, { ...review, realEnabled: true }), "real-sync-disabled");
});

test("production requires explicit real-data mode and rejects synthetic origins in every record type", () => {
    assert.equal(phoneImportRejection(real, "health-connect", today, production), null);
    assert.equal(phoneImportRejection(real, null, today, production), "synthetic-review-only");
    assert.equal(phoneImportRejection(synthetic, null, today, production), "synthetic-review-only");
    for (const payload of [
        { entries: synthetic.entries },
        { ...real, metrics: synthetic.metrics },
        { ...real, observations: [{ origin_package: "test.wifi_acceptance" }] },
    ]) {
        assert.equal(phoneImportRejection(payload, "health-connect", today, production), "synthetic-review-only");
    }
});

test("a deployment with neither mode explicitly enabled accepts no uploads", () => {
    assert.equal(phoneImportRejection(synthetic, null, today, disabled), "synthetic-review-only");
    assert.equal(phoneImportRejection(real, "health-connect", today, disabled), "real-sync-disabled");
});
