// Slice E (M30/M31/M34/M36 + key rotation) unit tests.
// Run: node --test src/features/jibonrekha/server-guards.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import {
    checkPhoneRateLimit, checkRateLimit, checkRateLimitFor,
    isMissingRpc, recordConsent, recordConsentFor,
} from "./server-guards.ts";
import { decryptToken, encryptToken, envelopeKeyId } from "./google-health/oauth.ts";

const dbReturning = (result) => ({ rpc: async () => result });
const missing = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };

test("M31: missing RPC means pre-migration and writes proceed", async () => {
    assert.equal(isMissingRpc(missing.error), true);
    assert.equal(isMissingRpc({ code: "42501", message: "denied" }), false);
    assert.equal(await checkRateLimit(dbReturning(missing), "jr-save"), "pre-migration");
    assert.equal(await checkRateLimitFor(dbReturning(missing), "u", "jr-google-sync"), "pre-migration");
    assert.equal(await checkPhoneRateLimit(dbReturning(missing), "h"), "pre-migration");
});

test("M31: limiter outcomes map to allowed / limited / fail-closed error", async () => {
    assert.equal(await checkRateLimit(dbReturning({ data: true, error: null }), "jr-save"), "allowed");
    assert.equal(await checkRateLimit(dbReturning({ data: false, error: null }), "jr-save"), "limited");
    assert.equal(await checkRateLimit(dbReturning({ data: null, error: { code: "XX000" } }), "jr-save"), "error");
    // Unknown phone token: limiter defers to the import RPC's 401.
    assert.equal(await checkPhoneRateLimit(dbReturning({ data: null, error: null }), "h"), "allowed");
    assert.equal(await checkPhoneRateLimit(dbReturning({ data: false, error: null }), "h"), "limited");
});

test("M36: consent recording is graceful pre-migration, error otherwise", async () => {
    assert.equal(await recordConsent(dbReturning(missing), "print", true, {}), "pre-migration");
    assert.equal(await recordConsent(dbReturning({ data: true, error: null }), "print", true, {}), "recorded");
    assert.equal(await recordConsentFor(dbReturning({ data: null, error: { code: "23514" } }),
        "u", "google_health_connect", true, {}), "error");
});

test("key rotation: v2 envelopes carry the key id and decrypt via the ring", () => {
    const oldKey = randomBytes(32), newKey = randomBytes(32);
    const ring = { current: { id: "k2", key: newKey }, previous: [{ id: "k1", key: oldKey }] };
    const sealed = encryptToken("synthetic-token", ring, "owner-one");
    assert.equal(envelopeKeyId(sealed), "k2");
    assert.equal(decryptToken(sealed, ring, "owner-one"), "synthetic-token");
    assert.throws(() => decryptToken(sealed, ring, "owner-two"));
    // A ring without that key id refuses instead of guessing.
    assert.throws(() => decryptToken(sealed,
        { current: { id: "k3", key: randomBytes(32) } }, "owner-one"), /Unknown encryption key id/);
});

test("key rotation: legacy v1 rows decrypt with the previous key after rotation", () => {
    const oldKey = randomBytes(32), newKey = randomBytes(32);
    const legacy = encryptToken("synthetic-token", oldKey, "owner-one");
    assert.equal(envelopeKeyId(legacy), null);
    const ring = { current: { id: "k2", key: newKey }, previous: [{ id: "k1", key: oldKey }] };
    assert.equal(decryptToken(legacy, ring, "owner-one"), "synthetic-token");
    // Bare-key behaviour is unchanged for existing callers.
    assert.equal(decryptToken(legacy, oldKey, "owner-one"), "synthetic-token");
    assert.throws(() => decryptToken(legacy, newKey, "owner-one"));
});

test("migrations: slice-E files exist, are sequential and transactional", () => {
    const files = [
        "20261225050000_jibonrekha_rate_limit_consent.sql",
        "20261225060000_jibonrekha_import_tombstones.sql",
        "20261225070000_jibonrekha_direct_write_lockdown.sql",
        "20261225080000_jibonrekha_dead_rpc_revoke.sql",
    ];
    for (const file of files) {
        const sql = readFileSync(new URL(`../../../supabase/migrations/${file}`, import.meta.url), "utf8");
        assert.match(sql, /\bbegin;/u, file);
        assert.match(sql, /\bcommit;/u, file);
        assert.match(sql, /Verification/u, file);
        assert.doesNotMatch(sql, /wellness_(entries|diary_entries).*revoke|revoke.*wellness/iu, file);
    }
    const lockdown = readFileSync(
        new URL("../../../supabase/migrations/20261225070000_jibonrekha_direct_write_lockdown.sql", import.meta.url), "utf8");
    assert.match(lockdown, /jr_delete_note/u);
    assert.match(lockdown, /revoke insert, update, delete on public\.jibonrekha_daily_entries/u);
});
