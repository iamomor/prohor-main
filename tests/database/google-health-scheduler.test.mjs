// Mirrors the scheduler's and sync's SQL against the real migrations (PGlite). Synthetic ids only.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migrations = ["20261211190000_jibonrekha_google_health_private", "20261211191000_jibonrekha_google_health_oauth_claim",
    "20261211192000_jibonrekha_google_health_sleep_import", "20261211193000_jibonrekha_google_health_step_rollups",
    "20261211194000_jibonrekha_google_health_heart_rollups", "20261211195000_jibonrekha_google_health_verify_identity",
    "20261212090000_jibonrekha_google_health_weight", "20261212100000_jibonrekha_google_health_identity_binding",
    "20261212110000_jibonrekha_google_health_more_measurements", "20261212130000_jibonrekha_google_health_sync_backoff"];
const mothers = ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002",
    "10000000-0000-4000-8000-000000000003", "10000000-0000-4000-8000-000000000004"];

async function database() {
    const db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
        create table public.profiles(user_id uuid primary key);`);
    for (const name of migrations) await db.exec(await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), "utf8"));
    for (const id of mothers) await db.query("insert into profiles values ($1)", [id]);
    const scope = "https://www.googleapis.com/auth/googlehealth.sleep.readonly";
    // 1: never synced; 2: synced an hour ago; 3: backing off; 4: reconnect required (token revoked).
    await db.query(`insert into jibonrekha_google_health_connections(owner_id, refresh_token_ciphertext, granted_scopes, identity_verified_at, health_user_hash, last_sync_at, retry_not_before)
        values ($1, 'x', array[$5], now(), repeat('a', 43), null, null),
               ($2, 'x', array[$5], now(), repeat('b', 43), now() - interval '1 hour', null),
               ($3, 'x', array[$5], now(), repeat('c', 43), now() - interval '2 days', now() + interval '30 minutes'),
               ($4, 'x', array[$5], null, repeat('d', 43), now() - interval '3 days', null)`, [...mothers, scope]);
    return db;
}

// Same conditions as /api/google-health/scheduler (due, not leased, not backing off, verified).
const due = db => db.query(`select owner_id from jibonrekha_google_health_connections
    where identity_verified_at is not null
      and (last_sync_at is null or last_sync_at < now() - interval '6 hours')
      and (sync_started_at is null or sync_started_at < now() - interval '30 minutes')
      and (retry_not_before is null or retry_not_before < now())
    order by last_sync_at asc nulls first limit 25`).then(result => result.rows.map(row => row.owner_id));
// Same lease claim as sync.ts.
const claim = (db, owner, job) => db.query(`update jibonrekha_google_health_connections set sync_id = $2, sync_started_at = now()
    where owner_id = $1 and identity_verified_at is not null
      and (sync_started_at is null or sync_started_at < now() - interval '120 seconds') returning owner_id`, [owner, job]);
const job = n => `20000000-0000-4000-8000-00000000000${n}`;

test("the scheduler picks only due, verified connections that are not backing off; recently synced and revoked ones wait", async () => {
    const db = await database();
    try {
        assert.deepEqual(await due(db), [mothers[0]]);
        await db.query("update jibonrekha_google_health_connections set retry_not_before = now() - interval '1 minute' where owner_id = $1", [mothers[2]]);
        assert.deepEqual(await due(db), [mothers[0], mothers[2]], "never-synced first, then the oldest");
    } finally { await db.close(); }
});

test("overlapping or repeated runs: only one lease wins, and a replay right after finds nothing to do", async () => {
    const db = await database();
    try {
        const [first, second] = await Promise.all([claim(db, mothers[0], job(1)), claim(db, mothers[0], job(2))]);
        assert.deepEqual([first.rows.length, second.rows.length].sort(), [0, 1]);
        assert.deepEqual(await due(db), [], "a leased connection is skipped by a concurrent run");
        // The winner commits; a stale writer with the other id cannot.
        const winner = first.rows.length ? job(1) : job(2);
        const loser = first.rows.length ? job(2) : job(1);
        const commit = id => db.query(`select public.jibonrekha_commit_google_health_v2($1, $2, '2026-12-05', '2026-12-11', $3::jsonb) as saved`,
            [mothers[0], id, JSON.stringify({ steps: [{ local_date: "2026-12-11", ciphertext: "s" }] })]).then(result => result.rows[0].saved);
        assert.equal(await commit(loser), false);
        assert.equal(await commit(winner), true);
        assert.equal(await commit(winner), false, "the same job cannot commit twice");
        assert.deepEqual(await due(db), [], "a replayed scheduler call right after finds the connection fresh");
        assert.equal((await db.query("select count(*)::int as n from jibonrekha_google_health_sleep_days where owner_id = $1", [mothers[0]])).rows[0].n, 1, "no duplicate day");
    } finally { await db.close(); }
});

test("disconnect mid-sync stops the import; a failed sync keeps earlier measurements", async () => {
    const db = await database();
    try {
        await claim(db, mothers[0], job(1));
        const commit = (id, metrics) => db.query(`select public.jibonrekha_commit_google_health_v2($1, $2, '2026-12-05', '2026-12-11', $3::jsonb) as saved`,
            [mothers[0], id, JSON.stringify(metrics)]).then(result => result.rows[0].saved);
        assert.equal(await commit(job(1), { steps: [{ local_date: "2026-12-10", ciphertext: "kept" }] }), true);
        // A later sync where steps failed sends no "steps" key: history is kept.
        // Time passes beyond the cooldown.
        await db.query("update jibonrekha_google_health_connections set sync_started_at = now() - interval '1 hour'");
        await claim(db, mothers[0], job(2));
        assert.equal(await commit(job(2), { sleep: [] }), true);
        assert.deepEqual((await db.query("select steps_ciphertext from jibonrekha_google_health_sleep_days")).rows, [{ steps_ciphertext: "kept" }]);
        // Failure bookkeeping (as sync.ts records it) does not touch measurements.
        await db.query(`update jibonrekha_google_health_connections set failure_count = failure_count + 1,
            retry_not_before = now() + interval '15 minutes', last_failure_reason = 'rate_limited' where owner_id = $1`, [mothers[0]]);
        await assert.rejects(db.query("update jibonrekha_google_health_connections set last_failure_reason = 'boom' where owner_id = $1", [mothers[0]]));
        // Disconnect while a sync holds the lease: its commit is refused and nothing is imported.
        // Time passes beyond the cooldown.
        await db.query("update jibonrekha_google_health_connections set sync_started_at = now() - interval '1 hour'");
        await claim(db, mothers[0], job(3));
        await db.query("select public.jibonrekha_delete_google_health_sleep($1)", [mothers[0]]);
        await db.query("delete from jibonrekha_google_health_connections where owner_id = $1", [mothers[0]]);
        assert.equal(await commit(job(3), { steps: [{ local_date: "2026-12-11", ciphertext: "late" }] }), false);
        assert.equal((await db.query("select count(*)::int as n from jibonrekha_google_health_sleep_days where owner_id = $1", [mothers[0]])).rows[0].n, 0);
        // The outcome update after a disconnect matches no row.
        assert.equal((await db.query("update jibonrekha_google_health_connections set failure_count = 0 where owner_id = $1 returning owner_id", [mothers[0]])).rows.length, 0);
    } finally { await db.close(); }
});

test("token revoked (invalid_grant): reconnect required, never picked up or leased", async () => {
    const db = await database();
    try {
        assert.ok(!(await due(db)).includes(mothers[3]));
        assert.equal((await claim(db, mothers[3], job(1))).rows.length, 0);
    } finally { await db.close(); }
});
