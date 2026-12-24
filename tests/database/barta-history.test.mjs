import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

test("four identities can append/reload only their own history and retry keys cannot duplicate a turn", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon nologin; create role authenticated nologin;
      create schema auth; grant usage on schema public,auth to authenticated,anon;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    await db.exec(await readFile(new URL("../../supabase/migrations/20261214020000_barta_history.sql", import.meta.url), "utf8"));
    const users = Array.from({length:4}, () => randomUUID());
    const keys = users.map(() => randomUUID());
    for (const user of users) await db.query("insert into auth.users values($1)", [user]);
    const asUser = (user, action) => db.transaction(async tx => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
      return action(tx);
    });
    for (let i=0; i<users.length; i++) {
      await asUser(users[i], tx => tx.query("insert into public.barta_history(id,conversation_id,question,language,result) values($1,$2,'Synthetic hello','en',$3)",
        [keys[i], randomUUID(), {status:"conversation", answer:null, citations:[], message:"Hello"}]));
    }
    for (let i=0; i<users.length; i++) {
      const rows = await asUser(users[i], tx => tx.query("select user_id,id from public.barta_history"));
      assert.equal(rows.rows.length, 1);
      assert.equal(rows.rows[0].user_id, users[i]);
      await assert.rejects(asUser(users[i], tx => tx.query("insert into public.barta_history(id,conversation_id,question,language,result) values($1,$2,'Retry','en','{}')", [keys[i],randomUUID()])), /duplicate key/);
      await assert.rejects(asUser(users[i], tx => tx.query("insert into public.barta_history(user_id,id,conversation_id,question,language,result) values($1,$2,$3,'Foreign','en','{}')", [users[(i+1)%4],randomUUID(),randomUUID()])), /row-level security/);
    }
    await assert.rejects(db.transaction(async tx => { await tx.exec("set local role anon"); return tx.query("select * from public.barta_history"); }), /permission denied/);
  } finally { await db.close(); }
});

test("history delete migration lets an owner delete only their own conversation", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon nologin; create role authenticated nologin;
      create schema auth; grant usage on schema public,auth to authenticated,anon;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    await db.exec(await readFile(new URL("../../supabase/migrations/20261214020000_barta_history.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../../supabase/migrations/20261225010000_barta_history_delete.sql", import.meta.url), "utf8"));
    const [owner, other] = [randomUUID(), randomUUID()];
    const conversation = randomUUID();
    for (const user of [owner, other]) await db.query("insert into auth.users values($1)", [user]);
    const asUser = (user, action) => db.transaction(async tx => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [user]);
      return action(tx);
    });
    for (let i = 0; i < 2; i++) {
      await asUser(owner, tx => tx.query(
        "insert into public.barta_history(id,conversation_id,question,language,result) values($1,$2,'Synthetic hello','en',$3)",
        [randomUUID(), conversation, { status: "conversation", answer: null, citations: [], message: "Hello" }]));
    }
    // Another account deleting the same conversation id removes nothing.
    const foreign = await asUser(other, tx => tx.query(
      "delete from public.barta_history where conversation_id=$1 returning id", [conversation]));
    assert.equal(foreign.rows.length, 0);
    // The owner deletes the whole conversation; a repeat is a no-op.
    const own = await asUser(owner, tx => tx.query(
      "delete from public.barta_history where user_id=$1 and conversation_id=$2 returning id", [owner, conversation]));
    assert.equal(own.rows.length, 2);
    const again = await asUser(owner, tx => tx.query(
      "delete from public.barta_history where user_id=$1 and conversation_id=$2 returning id", [owner, conversation]));
    assert.equal(again.rows.length, 0);
    await assert.rejects(db.transaction(async tx => {
      await tx.exec("set local role anon");
      return tx.query("delete from public.barta_history returning id");
    }), /permission denied/);
  } finally { await db.close(); }
});
