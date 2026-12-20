import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { authorizationUrl, createTransaction, decryptToken, encryptToken, exchangeCode, hashState, identityHash, scopes } from "../../src/features/jibonrekha/google-health/oauth.ts";
import { dailyActiveMinutes, dailyDistance, dailyHeartRate, dailySteps, dailyWeight, listGoogleHealthPage, readGoogleHealthIdentity, verifyGoogleHealthIdentity } from "../../src/features/jibonrekha/google-health/provider.ts";
import { sleepDays } from "../../src/features/jibonrekha/google-health/sleep.ts";

const config = {
    clientId: "synthetic-client",
    clientSecret: "synthetic-secret",
    callbackUrl: "https://prohor.example.invalid/api/google-health/callback",
};

test("distance daily rollups normalize documented millimeters to meters and keep explicit zero", async () => {
    const row = (day, millimetersSum) => ({
        civilStartTime: { date: { year: 2026, month: 12, day } }, distance: { millimetersSum },
    });
    const days = await dailyDistance("token", "2026-12-04", "2026-12-11", async (url, options) => {
        assert.match(url, /distance\/dataPoints:dailyRollUp$/u);
        assert.equal(JSON.parse(options.body).windowSizeDays, 1);
        return Response.json({ rollupDataPoints: [row(5, "2345678"), row(6, "0")] });
    });
    assert.deepEqual(days, [{ date: "2026-12-05", meters: 2345.678 }, { date: "2026-12-06", meters: 0 }]);
});

test("Google identity verification distinguishes a linked profile from an unlinked account and invalid token", async () => {
    assert.equal(await verifyGoogleHealthIdentity("synthetic", async (url, options) => {
        assert.equal(url, "https://health.googleapis.com/v4/users/me/identity");
        assert.equal(options.headers.Authorization, "Bearer synthetic");
        assert.equal(options.redirect, "error");
        return Response.json({ name: "users/me/identity", healthUserId: "fixture-id" });
    }), "verified");
    assert.equal(await verifyGoogleHealthIdentity("synthetic", async () => Response.json({ error: {
        status: "FAILED_PRECONDITION",
        details: [{ domain: "health.googleapis.com", reason: "ACCOUNT_NOT_LINKED" }],
    } }, { status: 400 })), "profile-required");
    assert.equal(await verifyGoogleHealthIdentity("synthetic", async () => Response.json({ legacyUserId: "legacy-only" })), "unavailable");
    assert.equal(await verifyGoogleHealthIdentity("synthetic", async () => new Response(null, { status: 401 })), "authorization-required");
});

test("heart rate rollups retain recorded average and range without inventing missing days", async () => {
    const row = (day, heartRate) => ({ civilStartTime: { date: { year: 2026, month: 12, day } }, heartRate });
    const response = async url => {
        assert.match(String(url), /heart-rate\/dataPoints:dailyRollUp$/u);
        return Response.json({ rollupDataPoints: [row(10), row(11, {
            beatsPerMinuteAvg: 74.5, beatsPerMinuteMin: 65, beatsPerMinuteMax: 90,
        })] });
    };
    assert.deepEqual(await dailyHeartRate("synthetic", "2026-12-10", "2026-12-12", response),
        [{ date: "2026-12-11", average: 74.5, min: 65, max: 90 }]);
    await assert.rejects(dailyHeartRate("synthetic", "2026-12-10", "2026-12-12", async () =>
        Response.json({ rollupDataPoints: [row(11, { beatsPerMinuteAvg: 72, beatsPerMinuteMin: 90 })] })),
    /Invalid heart rate rollup range/u);
});

test("active minutes sum distinct provider activity levels", async () => {
    const light = { activityLevel: "LIGHT", activeMinutesSum: "12" };
    const fetchRollup = levels => async url => {
        assert.match(String(url), /active-minutes\/dataPoints:dailyRollUp$/u);
        return Response.json({ rollupDataPoints: [{ civilStartTime: { date: { year: 2026, month: 12, day: 11 } },
            activeMinutes: { activeMinutesRollupByActivityLevel: levels } }] });
    };
    const args = ["synthetic", "2026-12-11", "2026-12-12"];
    assert.deepEqual(await dailyActiveMinutes(...args, fetchRollup([light, { activityLevel: "MODERATE", activeMinutesSum: "3" }])),
        [{ date: "2026-12-11", minutes: 15 }]);
    await assert.rejects(dailyActiveMinutes(...args, fetchRollup([light, light])), /Duplicate activity level/u);
});

test("sleep uses recorded minutes, attributes to local wake date and ignores duplicate intervals", () => {
    const sleep = { interval: {
        startTime: "2026-12-10T16:00:00Z", endTime: "2026-12-10T23:30:00Z", endUtcOffset: "21600s",
    }, summary: { minutesAsleep: "420" } };
    assert.deepEqual(sleepDays([{ sleep }, { sleep }, { sleep: { interval: sleep.interval } }]), [{
        date: "2026-12-11", start: "2026-12-10T16:00:00.000Z", end: "2026-12-10T23:30:00.000Z", minutes: 420,
    }]);
    assert.deepEqual(sleepDays([{ sleep: { ...sleep, summary: { minutesAsleep: "900" } } }]), []);
});

test("daily step rollups preserve a recorded zero and never double-count a duplicate day", async () => {
    const row = (day, steps) => ({ civilStartTime: { date: { year: 2026, month: 12, day } }, steps });
    const result = await dailySteps("synthetic", "2026-12-10", "2026-12-12", async (url, options) => {
        assert.equal(url, "https://health.googleapis.com/v4/users/me/dataTypes/steps/dataPoints:dailyRollUp");
        assert.equal(JSON.parse(options.body).windowSizeDays, 1);
        return Response.json({ rollupDataPoints: [row(10), row(11, { countSum: "0" })] });
    });
    assert.deepEqual(result, [{ date: "2026-12-11", steps: 0 }]);
    await assert.rejects(dailySteps("synthetic", "2026-12-10", "2026-12-12", async () =>
        Response.json({ rollupDataPoints: [row(11, { countSum: "1" }), row(11, { countSum: "2" })] })), /Invalid step rollup date/u);
});

test("sleep stages preserve the provider's duration and discard overlapping stage data", () => {
    const startTime = "2026-12-10T16:00:00Z";
    const endTime = "2026-12-10T17:00:00Z";
    const sleep = { interval: { startTime, endTime, endUtcOffset: "21600s" }, summary: { minutesAsleep: "30" } };
    const stage = { startTime, endTime, type: "LIGHT" };
    const [valid] = sleepDays([{ sleep: { ...sleep, stages: [stage] } }]);
    assert.equal(valid.minutes, 30);
    assert.deepEqual(valid.stages, { LIGHT: 60 });
    const [overlap] = sleepDays([{ sleep: { ...sleep, stages: [stage, stage] } }]);
    assert.equal(overlap.minutes, 30);
    assert.equal(overlap.stages, undefined);
});

test("authorization uses fresh state, PKCE and explicitly requested read scopes", () => {
    const transaction = createTransaction();
    assert.notEqual(transaction.state, createTransaction().state);
    const url = authorizationUrl(config, transaction, ["sleep"]);
    assert.equal(url.origin, "https://accounts.google.com");
    assert.equal(url.searchParams.get("scope"), scopes.sleep);
    assert.equal(url.searchParams.get("client_id"), config.clientId);
    assert.equal(url.searchParams.get("redirect_uri"), config.callbackUrl);
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("access_type"), "offline");
    assert.equal(url.searchParams.get("state"), transaction.state);
    assert.equal(url.searchParams.get("code_challenge"), hashState(transaction.verifier));
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(url.searchParams.has("client_secret"), false);
});

test("token encryption uses fresh nonces and binds ciphertext to an owner", () => {
    const key = randomBytes(32);
    const encrypted = encryptToken("synthetic-token", key, "owner-one");
    assert.notEqual(encrypted, encryptToken("synthetic-token", key, "owner-one"));
    assert.equal(decryptToken(encrypted, key, "owner-one"), "synthetic-token");
    assert.throws(() => decryptToken(encrypted, key, "owner-two"));
    assert.throws(() => decryptToken(encrypted, randomBytes(32), "owner-one"));
});

test("exchange rejects malformed tokens and sends credentials only in the HTTPS body", async () => {
    await assert.rejects(exchangeCode(config, "synthetic-code", "synthetic-verifier", async (url, options) => {
        assert.equal(url, "https://oauth2.googleapis.com/token");
        assert.equal(options.redirect, "error");
        assert.equal(options.body.get("code_verifier"), "synthetic-verifier");
        assert.equal(options.body.get("client_secret"), config.clientSecret);
        return Response.json({ access_token: "missing-expiry", token_type: "Bearer" });
    }));
});

test("provider uses a fixed host, rejects redirects and preserves missing observations", async () => {
    const input = { dataType: "sleep", filter: 'sleep.interval.civil_end_time >= "2026-12-01"' };
    const page = await listGoogleHealthPage("synthetic-token", input, async (url, options) => {
        assert.equal(url.href.split("?")[0], "https://health.googleapis.com/v4/users/me/dataTypes/sleep/dataPoints");
        assert.equal(options.headers.Authorization, "Bearer synthetic-token");
        assert.equal(options.redirect, "error");
        return Response.json({});
    });
    assert.deepEqual(page.dataPoints, []);
    await assert.rejects(listGoogleHealthPage("synthetic-token", input,
        async () => new Response(null, { status: 429 })), /429/u);
    await assert.rejects(listGoogleHealthPage("synthetic-token", { ...input, dataType: "../profile" },
        async () => assert.fail("Unexpected outbound request")));
});

test("weight keeps the latest reading of each local day in kilograms and requests a bounded civil range", async () => {
    let requested;
    const point = (time, offset, grams) => ({ weight: { sampleTime: { physicalTime: time, utcOffset: offset }, weightGrams: grams } });
    const result = await dailyWeight("token", "2026-12-04", "2026-12-11", async url => {
        requested = new URL(url);
        return Response.json({ dataPoints: [
            point("2026-12-09T02:00:00Z", "21600s", 61250),
            point("2026-12-09T14:00:00Z", "21600s", 61840),
            point("2026-12-10T19:00:00Z", "21600s", 62000), // 01:00 on 11 Dec in Dhaka: outside the range
            { weight: { weightGrams: "bad" } },
        ] });
    });
    assert.equal(requested.pathname, "/v4/users/me/dataTypes/weight/dataPoints");
    assert.equal(requested.searchParams.get("filter"), 'weight.sample_time.civil_time >= "2026-12-04" AND weight.sample_time.civil_time < "2026-12-11"');
    assert.deepEqual(result, [{ date: "2026-12-09", kilograms: 61.8, measuredAt: "2026-12-09T14:00:00.000Z" }]);
});

test("identity returns the Health user id and is stored only as a keyed hash", async () => {
    const identity = await readGoogleHealthIdentity("synthetic", async () => Response.json({ healthUserId: "1234567890" }));
    assert.deepEqual(identity, { status: "verified", healthUserId: "1234567890" });
    const key = randomBytes(32);
    const hash = identityHash("1234567890", key);
    assert.match(hash, /^[\w-]{43}$/u);
    assert.ok(!hash.includes("1234567890"));
    assert.equal(identityHash("1234567890", key), hash);
    assert.notEqual(identityHash("1234567891", key), hash);
    assert.notEqual(identityHash("1234567890", randomBytes(32)), hash);
});
