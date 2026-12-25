import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

// Batch 5 backend: pregnancy status/outcome/ended_on + conservative backfill,
// appointments RLS/grants, careStage widening in both profile RPCs, and the
// jr_record_birth transaction. Applies every migration up to and including
// the Batch 5 file, then re-runs that file to prove it is idempotent.
const BATCH5 = "20261225101043_five_motherhood_stages.sql";

test("five motherhood stages backend: backfill, appointments RLS, careStage, jr_record_birth", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create schema auth;
      grant usage on schema public, auth to anon, authenticated, service_role;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz,
        is_anonymous boolean not null default false, raw_user_meta_data jsonb not null default '{}');
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
    `);
    const migrations = new URL("../../supabase/migrations/", import.meta.url);
    const files = (await readdir(migrations))
      .filter(name => name.endsWith(".sql") && name <= BATCH5).sort();
    // Everything except Batch 5 first, so pre-migration data can be seeded.
    for (const file of files.filter(name => name !== BATCH5)) {
      await db.exec(await readFile(new URL(file, migrations), "utf8"));
    }

    const mother = "a6000000-0000-4000-8000-000000000011";
    const other = "a6000000-0000-4000-8000-000000000012";
    for (const id of [mother, other]) {
      await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())",
        [id, `mother-${id}@example.invalid`]);
      await db.query("update public.profiles set display_name='Synthetic account',role='mother' where user_id=$1", [id]);
      await db.query(`insert into public.account_role_memberships(user_id,role,status)
        values ($1,'mother','approved') on conflict (user_id,role) do update set status='approved'`, [id]);
      await db.query(`insert into public.account_onboarding(user_id,details)
        values ($1,'{"careStage":"pregnant"}'::jsonb)
        on conflict (user_id) do update set details='{"careStage":"pregnant"}'::jsonb`, [id]);
    }
    const asUser = (id, operation) => db.transaction(async tx => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
      return operation(tx);
    });
    const save = (tx, action, data, key = randomUUID()) =>
      tx.query("select public.jr_save($1,$2,$3) as id", [action, JSON.stringify(data), key]);

    // Pre-migration seed: pregnancy with a dated baby (backfill target),
    // pregnancy with an undated baby (must stay ongoing), bare pregnancy.
    const dated = (await asUser(mother, tx => save(tx, "pregnancy",
      { label: "Dated", due: "2026-12-01", period: null }))).rows[0].id;
    await asUser(mother, tx => save(tx, "baby",
      { label: "Born", pregnancyId: dated, birthDate: "2026-11-20" }));
    const undated = (await asUser(mother, tx => save(tx, "pregnancy",
      { label: "Undated", due: null, period: null }))).rows[0].id;
    await asUser(mother, tx => save(tx, "baby",
      { label: "No date", pregnancyId: undated, birthDate: null }));
    const bare = (await asUser(mother, tx => save(tx, "pregnancy",
      { label: "Bare", due: "2027-06-01", period: null }))).rows[0].id;

    // Apply Batch 5, then apply it again: re-run must not explode.
    const batch5Sql = await readFile(new URL(BATCH5, migrations), "utf8");
    await db.exec(batch5Sql);
    await db.exec(batch5Sql);

    const pregnancies = (await db.query(
      "select id,status,outcome,ended_on::text as ended_on from public.pregnancy_records order by label")).rows;
    const byId = Object.fromEntries(pregnancies.map(row => [row.id, row]));
    assert.deepEqual(
      { status: byId[dated].status, outcome: byId[dated].outcome, ended_on: byId[dated].ended_on },
      { status: "ended", outcome: "birth", ended_on: "2026-11-20" });
    assert.equal(byId[undated].status, "ongoing", "undated baby must not end the pregnancy");
    assert.equal(byId[bare].status, "ongoing", "no baby must never infer an outcome");
    assert.equal(byId[bare].outcome, null);

    // careStage widening reached BOTH profile RPC bodies.
    const defs = (await db.query(`
      select pg_get_functiondef('public.prohor_save_role_profile(text,text[],text,text,jsonb)'::regprocedure) as save_def,
             pg_get_functiondef('public.prohor_update_profile(text,jsonb)'::regprocedure) as update_def`)).rows[0];
    for (const def of [defs.save_def, defs.update_def]) {
      assert.match(def, /birth_preparation/);
      assert.match(def, /early_motherhood/);
      assert.match(def, /postpartum/, "legacy value stays accepted");
    }
    // And the update RPC actually accepts a new value end to end.
    await asUser(mother, tx => tx.query(
      "select public.prohor_update_profile($1,$2)", ["Synthetic account", JSON.stringify({ careStage: "birth_preparation" })]));
    assert.equal((await db.query(
      "select details->>'careStage' as stage from public.account_onboarding where user_id=$1", [mother])).rows[0].stage,
      "birth_preparation");

    // Appointments: mother creates/reads/updates her own; other mother sees
    // nothing; claim columns are not hers to write; service_role can claim.
    const appt = (await asUser(mother, tx => tx.query(`
      insert into public.appointments(subject,pregnancy_id,purpose,scheduled_at,place_note,remind_at)
      values ('mother',$1,'anc',now()+interval '7 days','Clinic',now()+interval '6 days')
      returning id`, [bare]))).rows[0].id;
    assert.equal((await asUser(mother, tx => tx.query(
      "select count(*)::int as n from public.appointments"))).rows[0].n, 1);
    assert.equal((await asUser(other, tx => tx.query(
      "select count(*)::int as n from public.appointments"))).rows[0].n, 0);
    await asUser(mother, tx => tx.query(
      "update public.appointments set status='done' where id=$1", [appt]));
    await assert.rejects(asUser(mother, tx => tx.query(
      "update public.appointments set reminder_sent_at=now() where id=$1", [appt])),
      "mother must not forge a reminder claim");
    await assert.rejects(asUser(other, tx => tx.query(`
      insert into public.appointments(subject,pregnancy_id,purpose,scheduled_at)
      values ('mother',$1,'anc',now()+interval '1 day')`, [bare])),
      "composite FK must refuse another mother's pregnancy");
    const claimed = await db.transaction(async tx => {
      await tx.exec("set local role service_role");
      return tx.query(`update public.appointments set reminder_sent_at=now()
        where id=$1 and reminder_sent_at is null returning id`, [appt]);
    });
    assert.equal(claimed.rows.length, 1, "service_role claim grant works");

    // jr_record_birth: ends the pregnancy, audits, moves careStage forward,
    // is idempotent per key, and is twins-safe.
    const birthKey = randomUUID();
    const recordBirth = (tx, data, key) =>
      tx.query("select public.jr_record_birth($1,$2) as id", [JSON.stringify(data), key]);
    const baby1 = (await asUser(mother, tx => recordBirth(tx,
      { label: "Twin A", pregnancyId: bare, birthDate: "2026-12-20" }, birthKey))).rows[0].id;
    const afterBirth = (await db.query(
      "select status,outcome,ended_on::text as ended_on from public.pregnancy_records where id=$1", [bare])).rows[0];
    assert.deepEqual(afterBirth, { status: "ended", outcome: "birth", ended_on: "2026-12-20" });
    assert.equal((await db.query(
      "select details->>'careStage' as stage from public.account_onboarding where user_id=$1", [mother])).rows[0].stage,
      "postpartum", "birth_preparation moves forward to postpartum");
    const audit = (await db.query(
      "select previous from public.jr_profile_edits where record_id=$1", [bare])).rows;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].previous.status, "ongoing");

    const replay = (await asUser(mother, tx => recordBirth(tx,
      { label: "Twin A", pregnancyId: bare, birthDate: "2026-12-20" }, birthKey))).rows[0].id;
    assert.equal(replay, baby1, "same key + same content returns the same baby");
    const baby2 = (await asUser(mother, tx => recordBirth(tx,
      { label: "Twin B", pregnancyId: bare, birthDate: "2026-12-20" }, randomUUID()))).rows[0].id;
    assert.notEqual(baby2, baby1, "twins: second call creates the second baby");
    assert.equal((await db.query(
      "select ended_on::text as ended_on from public.pregnancy_records where id=$1", [bare])).rows[0].ended_on,
      "2026-12-20", "ended_on never moves");

    // prefer_not_to_say is never overridden; another mother's pregnancy and
    // an ended-with-other-outcome pregnancy are refused.
    await db.query(`update public.account_onboarding
      set details='{"careStage":"prefer_not_to_say"}'::jsonb where user_id=$1`, [other]);
    const otherPregnancy = (await asUser(other, tx => save(tx, "pregnancy",
      { label: "Other", due: null, period: null }))).rows[0].id;
    await asUser(other, tx => recordBirth(tx,
      { label: "Other baby", pregnancyId: otherPregnancy, birthDate: "2026-12-21" }, randomUUID()));
    assert.equal((await db.query(
      "select details->>'careStage' as stage from public.account_onboarding where user_id=$1", [other])).rows[0].stage,
      "prefer_not_to_say");
    await assert.rejects(asUser(mother, tx => recordBirth(tx,
      { label: "Hijack", pregnancyId: otherPregnancy, birthDate: "2026-12-21" }, randomUUID())),
      { code: "42501" });
    await db.query(`update public.pregnancy_records
      set status='ended', outcome='loss', ended_on='2026-12-01' where id=$1`, [undated]);
    await assert.rejects(asUser(mother, tx => recordBirth(tx,
      { label: "Nope", pregnancyId: undated, birthDate: "2026-12-21" }, randomUUID())),
      { code: "PT409" });
    await assert.rejects(asUser(mother, tx => recordBirth(tx,
      { label: "Future", pregnancyId: null, birthDate: "2999-01-01" }, randomUUID())),
      { code: "22023" });
  } finally { await db.close(); }
});
