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
            "20261211194000_jibonrekha_google_health_heart_rollups", "20261211195000_jibonrekha_google_health_verify_identity"]) {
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
