import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("private sleep import replaces corrections and rejects stale writes after deletion or disconnect", async () => {
    const db = new PGlite();
    try {
        await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
            create table public.profiles(user_id uuid primary key);
            create table public.manual_fixture(owner_id uuid primary key, note text);`);
        for (const name of ["20261211190000_jibonrekha_google_health_private", "20261211191000_jibonrekha_google_health_oauth_claim",
            "20261211192000_jibonrekha_google_health_sleep_import", "20261211193000_jibonrekha_google_health_step_rollups",
            "20261211194000_jibonrekha_google_health_heart_rollups", "20261211195000_jibonrekha_google_health_verify_identity",
            "20261212090000_jibonrekha_google_health_weight", "20261212100000_jibonrekha_google_health_identity_binding"]) {
            await db.exec(await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), "utf8"));
        }
        const owner = "10000000-0000-4000-8000-000000000001";
        const job = "20000000-0000-4000-8000-000000000001";
        const other = "10000000-0000-4000-8000-000000000002";
        await db.query("insert into profiles values ($1)", [owner]);
        await db.query("insert into profiles values ($1)", [other]);
        await db.query("insert into manual_fixture values ($1, 'manual record')", [owner]);
        await db.query(`insert into jibonrekha_google_health_oauth_transactions(state_hash, owner_id, session_id, verifier_ciphertext, expires_at)
            values ('fresh', $1, $2, 'encrypted-verifier', now() + interval '1 minute'),
            ('expired', $1, $2, 'encrypted-verifier', now() - interval '1 minute')`, [owner, job]);
        await db.exec("set role authenticated");
        await assert.rejects(db.query("select * from jibonrekha_google_health_sleep_days"), error => error.code === "42501");
        await db.exec("set role service_role");
        const claimOAuth = (state = "fresh", user = owner, session = job) =>
            db.query(`update jibonrekha_google_health_oauth_transactions set claimed_at = now()
                where state_hash = $1 and owner_id = $2 and session_id = $3
                and claimed_at is null and expires_at > now() returning state_hash`, [state, user, session]);
        assert.equal((await claimOAuth("fresh", other)).rows.length, 0);
        assert.equal((await claimOAuth("fresh", owner, other)).rows.length, 0);
        assert.equal((await claimOAuth("expired")).rows.length, 0);
        const claims = await Promise.all([claimOAuth(), claimOAuth()]);
        assert.deepEqual(claims.map(result => result.rows.length).sort(), [0, 1]);
        const finish = async () => (await db.query(`select public.jibonrekha_finish_verified_google_health_oauth(
            'fresh', $1, $2, 'encrypted-fixture', array['sleep']) as saved`, [owner, job])).rows[0].saved;
        assert.equal(await finish(), true);
        assert.equal(await finish(), false);
        assert.ok((await db.query("select identity_verified_at from jibonrekha_google_health_connections where owner_id = $1", [owner])).rows[0].identity_verified_at);
        const claim = () => db.query("update jibonrekha_google_health_connections set sync_id = $2 where owner_id = $1", [owner, job]);
        await claim();
        const commit = async ciphertext => (await db.query(`select public.jibonrekha_commit_google_health_sleep(
            $1, $2, '2026-12-04', '2026-12-11', $3::jsonb, null) as saved`,
        [owner, job, JSON.stringify([{ local_date: "2026-12-11", ciphertext }])])).rows[0].saved;
        assert.equal(await commit("one"), true);
        assert.equal(await commit("replay"), false);
        await claim();
        assert.equal(await commit("corrected"), true);
        assert.deepEqual((await db.query("select ciphertext from jibonrekha_google_health_sleep_days")).rows, [{ ciphertext: "corrected" }]);
        await claim();
        const stepsOnly = async () => (await db.query(`select public.jibonrekha_commit_google_health_days(
            $1, $2, '2026-12-04', '2026-12-11', null, $3::jsonb) as saved`,
        [owner, job, JSON.stringify([{ local_date: "2026-12-11", ciphertext: "steps-ciphertext" }])])).rows[0].saved;
        assert.equal(await stepsOnly(), true);
        assert.deepEqual((await db.query("select ciphertext, steps_ciphertext from jibonrekha_google_health_sleep_days")).rows,
            [{ ciphertext: "corrected", steps_ciphertext: "steps-ciphertext" }]);
        await claim();
        const heartOnly = async () => (await db.query(`select public.jibonrekha_commit_google_health_metrics(
            $1, $2, '2026-12-04', '2026-12-11', null, null, $3::jsonb) as saved`,
        [owner, job, JSON.stringify([{ local_date: "2026-12-11", ciphertext: "heart-ciphertext" }])])).rows[0].saved;
        assert.equal(await heartOnly(), true);
        assert.deepEqual((await db.query("select ciphertext, steps_ciphertext, heart_ciphertext from jibonrekha_google_health_sleep_days")).rows,
            [{ ciphertext: "corrected", steps_ciphertext: "steps-ciphertext", heart_ciphertext: "heart-ciphertext" }]);
        await claim();
        const measure = async (heart, weight) => (await db.query(`select public.jibonrekha_commit_google_health_measurements(
            $1, $2, '2026-12-04', '2026-12-11', null, null, $3::jsonb, $4::jsonb) as saved`,
        [owner, job, heart && JSON.stringify(heart), weight && JSON.stringify(weight)])).rows[0].saved;
        assert.equal(await measure(null, [{ local_date: "2026-12-10", ciphertext: "weight-only" }]), true);
        await claim();
        // A later sync whose weight request failed must keep the stored weight-only day.
        assert.equal(await measure([{ local_date: "2026-12-11", ciphertext: "heart-2" }], null), true);
        assert.deepEqual((await db.query("select local_date::text, heart_ciphertext, weight_ciphertext from jibonrekha_google_health_sleep_days order by local_date")).rows, [
            { local_date: "2026-12-10", heart_ciphertext: null, weight_ciphertext: "weight-only" },
            { local_date: "2026-12-11", heart_ciphertext: "heart-2", weight_ciphertext: null },
        ]);
        assert.equal(await measure(null, [{ local_date: "2026-12-10", ciphertext: "replayed" }]), false);
        await claim();
        await db.query("select public.jibonrekha_delete_google_health_sleep($1)", [owner]);
        assert.equal(await commit("late"), false);
        assert.equal(await stepsOnly(), false);
        assert.equal(await heartOnly(), false);
        assert.deepEqual((await db.query("select ciphertext from jibonrekha_google_health_sleep_days")).rows, []);
        await claim();
        await db.query("delete from jibonrekha_google_health_connections where owner_id = $1", [owner]);
        assert.equal(await commit("disconnected"), false);
        await db.exec("reset role");
        assert.equal((await db.query("select note from manual_fixture")).rows[0].note, "manual record");
    } finally {
        await db.close();
    }
});

test("reconnecting with a different Google Health account clears the previous account's imports", async () => {
    const db = new PGlite();
    try {
        await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
            create table public.profiles(user_id uuid primary key);`);
        for (const name of ["20261211190000_jibonrekha_google_health_private", "20261211191000_jibonrekha_google_health_oauth_claim",
            "20261211192000_jibonrekha_google_health_sleep_import", "20261211193000_jibonrekha_google_health_step_rollups",
            "20261211194000_jibonrekha_google_health_heart_rollups", "20261211195000_jibonrekha_google_health_verify_identity",
            "20261212090000_jibonrekha_google_health_weight", "20261212100000_jibonrekha_google_health_identity_binding"]) {
            await db.exec(await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), "utf8"));
        }
        const owner = "10000000-0000-4000-8000-000000000001";
        const session = "20000000-0000-4000-8000-000000000001";
        const accountA = "a".repeat(43);
        const accountB = "b".repeat(43);
        await db.query("insert into profiles values ($1)", [owner]);
        const connect = async (state, identity) => {
            await db.query(`insert into jibonrekha_google_health_oauth_transactions(state_hash, owner_id, session_id, verifier_ciphertext, expires_at, claimed_at)
                values ($1, $2, $3, 'v', now() + interval '1 minute', now())`, [state, owner, session]);
            return (await db.query(`select public.jibonrekha_finish_bound_google_health_oauth($1, $2, $3, 'token', array['s'], $4) as ok`,
                [state, owner, session, identity])).rows[0].ok;
        };
        const importDay = () => db.query(`insert into jibonrekha_google_health_sleep_days(owner_id, local_date, ciphertext)
            values ($1, '2026-12-10', 'x') on conflict do nothing`, [owner]);
        const imported = async () => (await db.query("select count(*)::int as n from jibonrekha_google_health_sleep_days")).rows[0].n;

        assert.equal(await connect("s1", accountA), true);
        await importDay();
        assert.equal(await connect("s2", accountA), true, "same account reconnects");
        assert.equal(await imported(), 1, "same account keeps its imports");
        assert.equal(await connect("s3", accountB), true, "different account connects");
        assert.equal(await imported(), 0, "different account never sees the previous account's data");
        assert.equal((await db.query("select health_user_hash from jibonrekha_google_health_connections")).rows[0].health_user_hash, accountB);
        assert.equal(await connect("s4", "short"), false, "an identity is required");
        const replay = await db.query(`select public.jibonrekha_finish_bound_google_health_oauth('s3', $1, $2, 'token', array['s'], $3) as ok`,
            [owner, session, accountB]);
        assert.equal(replay.rows[0].ok, false, "a used state cannot be replayed");
    } finally {
        await db.close();
    }
});

test("v2 commit: failed metrics keep history, latest-only rows upsert, corrections replace and stale writes are refused", async () => {
    const db = new PGlite();
    try {
        await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
            create table public.profiles(user_id uuid primary key);
            create table public.health_observations(id int primary key, kind text, value text);`);
        for (const name of ["20261211190000_jibonrekha_google_health_private", "20261211191000_jibonrekha_google_health_oauth_claim",
            "20261211192000_jibonrekha_google_health_sleep_import", "20261211193000_jibonrekha_google_health_step_rollups",
            "20261211194000_jibonrekha_google_health_heart_rollups", "20261211195000_jibonrekha_google_health_verify_identity",
            "20261212090000_jibonrekha_google_health_weight", "20261212100000_jibonrekha_google_health_identity_binding",
            "20261212110000_jibonrekha_google_health_more_measurements"]) {
            await db.exec(await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), "utf8"));
        }
        const owner = "10000000-0000-4000-8000-000000000001";
        const job = "20000000-0000-4000-8000-000000000001";
        await db.query("insert into profiles values ($1)", [owner]);
        await db.query("insert into health_observations values (1, 'weight', '61 kg (manual)')");
        await db.query(`insert into jibonrekha_google_health_connections(owner_id, refresh_token_ciphertext, granted_scopes, identity_verified_at)
            values ($1, 't', array['s'], now())`, [owner]);
        const claim = () => db.query("update jibonrekha_google_health_connections set sync_id = $2 where owner_id = $1", [owner, job]);
        const commit = async metrics => (await db.query(`select public.jibonrekha_commit_google_health_v2($1, $2, '2026-12-04', '2026-12-11', $3::jsonb) as ok`,
            [owner, job, JSON.stringify(metrics)])).rows[0].ok;
        const row = d => ({ local_date: d, ciphertext: `c-${d}` });
        const table = async () => (await db.query(`select local_date::text as d, resting_ciphertext as r, hrv_ciphertext as h, exercise_ciphertext as e,
            energy_ciphertext as k, latest_heart_ciphertext as l from jibonrekha_google_health_sleep_days order by local_date`)).rows;

        await claim();
        assert.equal(await commit({ resting: [row("2026-12-05"), row("2026-12-06")], hrv: [row("2026-12-05")], exercise: [row("2026-12-06")],
            energy: [row("2026-12-06")], latest_heart: [row("2026-12-10")] }), true);
        assert.equal(await commit({ resting: [row("2026-12-07")] }), false, "the lease is single-use");

        await claim();
        // HRV and exercise failed (absent), resting corrected (6 Dec removed by provider), a newer latest sample on another day.
        assert.equal(await commit({ resting: [{ local_date: "2026-12-05", ciphertext: "corrected" }], energy: [], latest_heart: [row("2026-12-11")] }), true);
        assert.deepEqual(await table(), [
            { d: "2026-12-05", r: "corrected", h: "c-2026-12-05", e: null, k: null, l: null },
            { d: "2026-12-06", r: null, h: null, e: "c-2026-12-06", k: null, l: null },
            { d: "2026-12-10", r: null, h: null, e: null, k: null, l: "c-2026-12-10" },
            { d: "2026-12-11", r: null, h: null, e: null, k: null, l: "c-2026-12-11" },
        ]);

        await claim();
        assert.equal(await commit({ unknown_metric: [row("2026-12-05")], hrv: [{ local_date: "2026-11-01", ciphertext: "out-of-range" }] }), true);
        assert.equal((await db.query("select count(*)::int as n from jibonrekha_google_health_sleep_days where hrv_ciphertext is not null")).rows[0].n, 0,
            "out-of-range rows are not stored and an empty successful result clears the window");

        await claim();
        await db.query("select public.jibonrekha_delete_google_health_sleep($1)", [owner]);
        assert.equal(await commit({ resting: [row("2026-12-05")] }), false, "no write after deleting imported data");
        await claim();
        await db.query("delete from jibonrekha_google_health_connections where owner_id = $1", [owner]);
        assert.equal(await commit({ resting: [row("2026-12-05")] }), false, "no write after disconnect");
        assert.deepEqual((await db.query("select value from health_observations")).rows, [{ value: "61 kg (manual)" }], "manual records untouched");

        await db.exec("set role authenticated");
        await assert.rejects(db.query("select public.jibonrekha_commit_google_health_v2(null, null, null, null, null)"), error => error.code === "42501");
    } finally {
        await db.close();
    }
});
