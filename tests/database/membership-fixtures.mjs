import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { establishFixtureRole } from "./care-fixtures.mjs";

const directory = new URL("../../supabase/migrations/", import.meta.url);

export async function createMembershipDatabase(fixtures, lastMigration = "20261225060000_membership_demo.sql") {
  const db = new PGlite();
  const ids = Object.fromEntries(Object.keys(fixtures).map(name => [name, randomUUID()]));
  try {
    await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth; grant usage on schema public,auth to anon,authenticated,service_role;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean not null default false,raw_user_meta_data jsonb not null default '{}');
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;`);
    const files = (await readdir(directory)).filter(name => name.endsWith(".sql") && name <= lastMigration).sort();
    for (const file of files.filter(name => name < "20261119060000")) await db.exec(await readFile(new URL(file, directory), "utf8"));
    for (const [name, { role = "mother", approved = true }] of Object.entries(fixtures)) {
      const id = ids[name];
      await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())", [id, `${name}@example.invalid`]);
      await establishFixtureRole(db, id, role, approved);
      if (role === "provider") await db.query("update public.provider_applications set kinds=array['doctor'],registration_number='SYNTHETIC' where user_id=$1", [id]);
    }
    for (const file of files.filter(name => name >= "20261119060000")) await db.exec(await readFile(new URL(file, directory), "utf8"));
    for (const [name, { enrolled }] of Object.entries(fixtures)) {
      if (enrolled) await db.query("insert into public.membership_demo_accounts values ($1)", [ids[name]]);
    }
    // Open-demo decision: no allowlist / once-only gate (2026-12-25).
    if (lastMigration >= "20261225060000_membership_demo.sql") {
      await db.exec(await readFile(new URL("20261225220000_membership_demo_open.sql", directory), "utf8"));
    }
    return { db, ids };
  } catch (error) {
    await db.close();
    throw error;
  }
}

export function asMembershipUser(db, id, operation, role = "authenticated") {
  return db.transaction(async tx => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [id ?? ""]);
    return operation(tx);
  });
}
