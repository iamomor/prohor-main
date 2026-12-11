import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const mother = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";

async function database() {
    const db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
        create schema auth;
        create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
        create table public.profiles(user_id uuid primary key, role text);
        create function public.mvp_private_is_mother() returns boolean language sql stable as $$
            select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'mother') $$;
        grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
        grant select on public.profiles to authenticated;
        create table public.health_observations(id int primary key, kind text, value text);`);
    await db.exec(await readFile(new URL("../../supabase/migrations/20261212120000_jibonrekha_daily_entries.sql", import.meta.url), "utf8"));
    await db.query("insert into profiles values ($1, 'mother'), ($2, 'mother')", [mother, other]);
    await db.query("insert into health_observations values (1, 'weight', '61')");
    return db;
}
const as = async (db, user) => { await db.exec("reset role"); await db.query("select set_config('test.uid', $1, false)", [user]); await db.exec("set role authenticated"); };
const save = async (db, date, metric, value, revision) =>
    (await db.query("select public.jibonrekha_save_daily_entry($1, $2, $3, $4) as r", [date, metric, value, revision])).rows[0].r;

test("each field saves on its own; a partial day is valid and blank means no row", async () => {
    const db = await database();
    try {
        await as(db, mother);
        const result = await save(db, "2026-12-11", "steps", 4200, null);
        assert.equal(result.status, "saved");
        assert.equal(result.entry.revision, 1);
        const rows = (await db.query("select metric, value::float from jibonrekha_daily_entries")).rows;
        assert.deepEqual(rows, [{ metric: "steps", value: 4200 }], "only the one field exists; the others are not recorded");
        assert.equal((await save(db, "2026-12-11", "steps", 0, 1)).entry.value, 0, "a real zero is stored as zero");
        assert.equal((await save(db, "2026-12-11", "steps", null, 2)).status, "saved");
        assert.equal((await db.query("select count(*)::int as n from jibonrekha_daily_entries")).rows[0].n, 0, "clearing removes the row");
    } finally { await db.close(); }
});

test("a concurrent edit is reported as a conflict instead of being overwritten", async () => {
    const db = await database();
    try {
        await as(db, mother);
        await save(db, "2026-12-11", "sleep_minutes", 420, null);
        assert.equal((await save(db, "2026-12-11", "sleep_minutes", 450, 1)).status, "saved"); // tab A
        const conflict = await save(db, "2026-12-11", "sleep_minutes", 390, 1);             // tab B, stale
        assert.equal(conflict.status, "conflict");
        assert.equal(Number(conflict.entry.value), 450);
        assert.equal((await save(db, "2026-12-11", "sleep_minutes", 390, null)).status, "conflict", "creating over an existing value is a conflict");
        assert.equal((await save(db, "2026-12-11", "sleep_minutes", 390, 2)).status, "saved", "keeping mine with the current revision works");
        assert.equal((await save(db, "2026-12-12", "pulse_bpm", 80, 3)).status, "conflict", "a revision for a value that does not exist is refused");
    } finally { await db.close(); }
});

test("values outside each field's range are rejected, and owners cannot see each other's days", async () => {
    const db = await database();
    try {
        await as(db, mother);
        await assert.rejects(save(db, "2026-12-11", "pulse_bpm", 12, null), error => error.code === "23514");
        await assert.rejects(save(db, "2026-12-11", "steps", 10.5, null), error => error.code === "23514");
        await assert.rejects(save(db, "2026-12-11", "sleep_minutes", 2000, null), error => error.code === "23514");
        await assert.rejects(save(db, "2026-12-11", "blood_pressure", 120, null), error => error.code === "23514");
        await save(db, "2026-12-11", "pulse_bpm", 88, null);
        await as(db, other);
        assert.equal((await db.query("select count(*)::int as n from jibonrekha_daily_entries")).rows[0].n, 0);
        await save(db, "2026-12-11", "pulse_bpm", 70, null);
        await assert.rejects(db.query("insert into jibonrekha_daily_entries(owner_user_id, local_date, metric, value) values ($1, '2026-12-11', 'steps', 1)", [mother]));
        await as(db, "");
        await assert.rejects(save(db, "2026-12-11", "steps", 1, null), error => error.code === "42501");
        await db.exec("reset role");
        assert.deepEqual((await db.query("select owner_user_id::text, value::float from jibonrekha_daily_entries order by owner_user_id")).rows,
            [{ owner_user_id: mother, value: 88 }, { owner_user_id: other, value: 70 }]);
        assert.deepEqual((await db.query("select value from health_observations")).rows, [{ value: "61" }], "existing maternal records untouched");
    } finally { await db.close(); }
});
