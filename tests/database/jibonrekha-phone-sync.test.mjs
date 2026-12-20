import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("phone consent, provenance, retry, change, expiry and deletion are owner-scoped", async () => {
    const db = new PGlite();
    try {
        await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
            create schema auth;
            create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, is_anonymous boolean);
            create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
            create table public.profiles(user_id uuid primary key, role text);
            create table public.account_role_memberships(user_id uuid, role text, status text);
            create function public.mvp_private_is_mother() returns boolean language sql stable as $$
                select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'mother') $$;
            grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
            grant select on public.profiles to authenticated;`);
        await db.exec(await readFile(new URL("../../supabase/migrations/20261219090000_jibonrekha_phone_steps.sql", import.meta.url), "utf8"));
        await db.exec(await readFile(new URL("../../supabase/migrations/20261219180000_jibonrekha_phone_metrics.sql", import.meta.url), "utf8"));
        const mother = "10000000-0000-4000-8000-000000000001";
        const other = "10000000-0000-4000-8000-000000000002";
        const helper = "10000000-0000-4000-8000-000000000003";
        const ticket = "1".repeat(64);
        const phone = "2".repeat(64);
        const expired = "3".repeat(64);
        await db.query("insert into profiles values ($1, 'mother'), ($2, 'mother'), ($3, 'supporter')", [mother, other, helper]);
        await db.exec("insert into auth.users select user_id, 'fixture@example.test', now(), false from profiles; insert into account_role_memberships select user_id, role, 'approved' from profiles");
        const scalar = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.value;
        const as = async (role, user = "") => {
            await db.exec("reset role");
            await db.query("select set_config('test.uid', $1, false)", [user]);
            await db.exec("set role " + role);
        };
        const prepare = code => scalar("select jr_phone_prepare($1) as value", [code]);
        const redeem = (code, token) => scalar("select jr_phone_redeem($1,$2) as value", [code, token]);
        const save = rows => scalar("select jr_phone_import($1,$2::jsonb) as value", [phone, JSON.stringify(rows)]);
        const view = async () => (await db.query("select steps,origin_package,revision from jibonrekha_phone_steps")).rows;
        const saveMetrics = (steps, metrics) => scalar("select jr_phone_import_metrics($1,$2::jsonb,$3::jsonb) as value",
            [phone, JSON.stringify(steps), JSON.stringify(metrics)]);
        const readMetrics = async () => (await db.query("select metric,value::float,origin_package,measured_at from jibonrekha_phone_metrics order by metric")).rows;
        const phoneState = () => scalar("select jr_phone_state() as value");

        await as("authenticated", helper);
        await assert.rejects(prepare(ticket), { code: "42501" });
        await as("authenticated", mother);
        await prepare(expired);
        await db.exec("reset role; update jibonrekha_phone_links set ticket_expires_at = now() - interval '1 second'");
        await as("service_role");
        assert.equal(await redeem(expired, phone), false);
        await as("authenticated", mother);
        await prepare(ticket);
        assert.deepEqual(await phoneState(), { state: "unlinked", pending: true, lastSavedAt: null, savedTypes: [] });
        await assert.rejects(redeem(ticket, phone), { code: "42501" });
        await assert.rejects(db.query("select * from jibonrekha_phone_links"), { code: "42501" });
        await db.exec("reset role");
        const date = await scalar("select ((now() at time zone 'Asia/Dhaka')::date - 1)::text as value");
        const stamp = Date.now();
        const row = { local_date: date, steps: 345, origin_package: "test.fixture", read_at: new Date(stamp).toISOString() };
        await as("service_role");
        assert.equal(await redeem(ticket, phone), true);
        assert.equal(await redeem(ticket, "4".repeat(64)), false);
        await assert.rejects(save(null), { code: "22023" });
        await assert.rejects(save([{ ...row, local_date: "2099-12-01" }]), { code: "22023" });
        assert.equal((await save([row])).processed, 1);
        assert.equal((await save([row])).processed, 0);
        assert.equal((await save([{ ...row, read_at: new Date(stamp + 1000).toISOString() }])).processed, 1);
        const measuredAt = date + "T12:00:00+06:00";
        const metrics = [["heart_average", 72], ["resting_heart", 64], ["sleep", 410],
            ["oxygen_saturation", 98], ["distance", 1234], ["exercise", 24]].map(([metric,value]) => ({
            local_date: date, metric, value, origin_package: "test.fixture", read_at: row.read_at,
            measured_at: ["resting_heart", "oxygen_saturation"].includes(metric) ? measuredAt : null,
        }));
        assert.equal((await saveMetrics([], metrics)).metricsProcessed, 6);
        assert.equal((await saveMetrics([], metrics)).metricsProcessed, 0);
        await assert.rejects(saveMetrics([{ ...row, steps: 42, read_at: new Date(stamp + 1500).toISOString() }],
            [{ ...metrics[0], value: 900 }]), { code: "23514" });
        await assert.rejects(saveMetrics([], [{ ...metrics[1], measured_at: row.read_at }]), { code: "23514" });
        await as("authenticated", mother);
        assert.deepEqual(await view(), [{ steps: 345, origin_package: "test.fixture", revision: 1 }]);
        const state = await phoneState();
        assert.equal(state.state, "linked");
        assert.equal(state.pending, false);
        assert.equal(Date.parse(state.lastSavedAt), stamp + 1000);
        assert.deepEqual(state.savedTypes, ["distance", "exercise", "heart_average", "oxygen_saturation", "resting_heart", "sleep", "steps"]);
        assert.equal((await readMetrics()).length, 6);
        assert.ok((await readMetrics()).every(item => item.origin_package === "test.fixture"));
        await assert.rejects(saveMetrics([], metrics), { code: "42501" });
        await as("service_role");
        assert.equal((await save([{ ...row, steps: 9 }])).processed, 0);
        assert.equal((await save([{ ...row, steps: 0, origin_package: null, read_at: new Date(stamp + 2000).toISOString() }])).processed, 1);
        assert.equal((await save([])).processed, 0);
        await db.exec("reset role; update account_role_memberships set status='revoked' where user_id in (select owner_user_id from jibonrekha_phone_links)");
        await as("service_role");
        assert.equal(await save([row]), null);
        await db.exec("reset role; update account_role_memberships set status='approved'");
        await as("authenticated", other);
        assert.deepEqual(await view(), []);
        assert.deepEqual(await readMetrics(), []);
        await db.exec("select jr_phone_revoke(true)");
        await as("authenticated", mother);
        assert.deepEqual(await view(), [{ steps: 0, origin_package: null, revision: 2 }]);
        await db.exec("select jr_phone_revoke(false)");
        assert.equal((await view()).length, 1);
        assert.equal((await readMetrics()).length, 6);
        await as("service_role");
        assert.equal(await save([row]), null);
        await as("authenticated", mother);
        await db.exec("select jr_phone_revoke(true)");
        assert.deepEqual(await view(), []);
        assert.deepEqual(await readMetrics(), []);
        await as("service_role");
        assert.equal(await save([row]), null);
        await as("anon");
        await assert.rejects(view(), { code: "42501" });
        await assert.rejects(readMetrics(), { code: "42501" });

        await db.exec("reset role; create table public.jibonrekha_google_health_connections (owner_id uuid, sync_id uuid, last_sync_at timestamptz);");
        await db.exec("create table public.jibonrekha_google_health_sleep_days (owner_id uuid, local_date date, ciphertext text, steps_ciphertext text, heart_ciphertext text, weight_ciphertext text, resting_ciphertext text, hrv_ciphertext text, exercise_ciphertext text, energy_ciphertext text, latest_heart_ciphertext text, imported_at timestamptz, primary key(owner_id, local_date));");
        await db.exec(await readFile(new URL("../../supabase/migrations/20261220100000_jibonrekha_longitudinal_imports.sql", import.meta.url), "utf8"));
        await as("authenticated", mother);
        await prepare(ticket);
        await as("service_role");
        assert.equal(await redeem(ticket, phone), true);
        const monthAgo = new Date(Date.parse(date) - 29 * 86400000).toISOString().slice(0, 10);
        const history = { ...row, local_date: monthAgo, steps: 743 };
        assert.equal((await save([history])).processed, 1);
        assert.equal((await save([history])).processed, 0);
        assert.equal((await saveMetrics([], [{ ...metrics[0], local_date: monthAgo }])).metricsProcessed, 1);
        await assert.rejects(save([{ ...row, local_date: new Date(Date.parse(date) - 370 * 86400000).toISOString().slice(0, 10) }]), { code: "22023" });
        await as("authenticated", other);
        assert.deepEqual(await view(), []);
        assert.deepEqual(await readMetrics(), []);

        await db.exec("reset role");
        await db.query("insert into jibonrekha_google_health_connections values ($1,$2,null)", [mother, other]);
        await db.query("insert into jibonrekha_google_health_sleep_days(owner_id,local_date,steps_ciphertext) values ($1,$2,'saved')", [mother, date]);
        assert.equal(await scalar("select jibonrekha_commit_google_health_v2($1,$2,$3,$3,$4::jsonb) as value", [mother, other, date, JSON.stringify({ steps: [] })]), true);
        assert.equal(await scalar("select steps_ciphertext as value from jibonrekha_google_health_sleep_days where owner_id=$1 and local_date=$2", [mother, date]), "saved");

        await db.exec(`create table public.health_observations(id uuid primary key, owner_user_id uuid not null);
            create table public.jr_observation_corrections(subject text, owner_user_id uuid, old_observation_id uuid, new_observation_id uuid);
            create function public.jr_save(p_action text,p_data jsonb,p_key uuid) returns uuid language plpgsql as $$
            begin insert into public.health_observations values(p_key,auth.uid()) on conflict do nothing; return p_key; end $$;`);
        await db.exec(await readFile(new URL("../../supabase/migrations/20261221100000_jibonrekha_connected_observations.sql", import.meta.url), "utf8"));
        await db.exec(await readFile(new URL("../../supabase/migrations/20261222120000_jibonrekha_phone_saved_status.sql", import.meta.url), "utf8"));
        const observation = { record_key: "z".repeat(43), kind: "blood_pressure", local_date: date,
            observed_at: measuredAt, source_revision: new Date(stamp).toISOString(), origin_package: "test.fixture",
            value: 116, secondary: 75 };
        const upload = (item, token = phone) => scalar("select jr_phone_import_observations($1,'[]','[]',$2::jsonb) as value", [token, JSON.stringify([item])]);
        await as("service_role");
        assert.equal(await upload(observation, "8".repeat(64)), null);
        assert.equal((await upload(observation)).observationsProcessed, 1);
        assert.equal((await upload(observation)).observationsProcessed, 0);
        await assert.rejects(upload({ ...observation, secondary: 120 }), { code: "22023" });
        await as("authenticated", other);
        assert.equal(await scalar("select count(*)::int as value from public.jibonrekha_connected_observations"), 0);
        assert.equal((await phoneState()).lastSavedAt, null);
        await as("authenticated", mother);
        assert.equal(await scalar("select count(*)::int as value from public.jibonrekha_connected_observations"), 1);
        assert.equal(Date.parse((await phoneState()).lastSavedAt), Date.parse(await scalar(
            "select saved_at::text as value from public.jibonrekha_connected_observations"
        )));
        const pair = { systolic: 119, diastolic: 76, observedAt: measuredAt, pregnancyId: null };
        assert.equal(await scalar("select jr_save_pressure_pair($1::jsonb,$2::uuid) as value", [JSON.stringify(pair), mother]), mother);
        await assert.rejects(scalar("select jr_save_pressure_pair($1::jsonb,$2::uuid) as value", [JSON.stringify({ ...pair, diastolic: 130 }), other]), { code: "22023" });
        await db.exec("select jr_phone_revoke(false)");
        assert.equal(await scalar("select count(*)::int as value from public.jibonrekha_connected_observations"), 1);
        assert.ok((await phoneState()).lastSavedAt);
        await db.exec("select jr_phone_revoke(true)");
        assert.equal(await scalar("select count(*)::int as value from public.jibonrekha_connected_observations"), 0);
        assert.equal((await phoneState()).lastSavedAt, null);
        await prepare(ticket);
        await as("service_role");
        assert.equal(await redeem(ticket, phone), true);
        const common = { local_date: date, observed_at: measuredAt, source_revision: new Date(stamp).toISOString(), origin_package: "test.fixture" };
        const morning = { ...common, kind: "sleep_session", record_key: "a".repeat(43), started_at: new Date(Date.parse(measuredAt) - 7 * 3600000).toISOString(),
            ended_at: measuredAt, stages: [] };
        const run = { ...common, kind: "exercise_session", record_key: "b".repeat(43), started_at: measuredAt,
            ended_at: new Date(Date.parse(measuredAt) + 30 * 60000).toISOString(), exercise_type: 56 };
        assert.equal((await upload(morning)).observationsProcessed, 1);
        assert.equal((await upload(run)).observationsProcessed, 1);
        assert.equal((await upload(run)).observationsProcessed, 0);
        assert.equal((await upload({ ...run, source_revision: new Date(stamp + 1000).toISOString(), exercise_type: 57 })).observationsProcessed, 1);
        await as("authenticated", mother);
        assert.deepEqual((await db.query("select kind,detail->>'exercise_type' as activity from public.jibonrekha_connected_observations order by kind")).rows,
            [{ kind: "exercise_session", activity: "57" }, { kind: "sleep_session", activity: null }]);
    } finally {
        await db.close();
    }
});
