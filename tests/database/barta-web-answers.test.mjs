import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("only the server can read or add saved internet answers", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; grant usage on schema public to anon,authenticated,service_role;");
    await db.exec(await readFile(new URL("../../supabase/migrations/20261223200000_barta_web_answers.sql", import.meta.url), "utf8"));
    const as = (role, sql) => db.transaction(async tx => { await tx.exec(`set local role ${role}`); return tx.query(sql); });
    const insert = `insert into public.barta_web_answers(language,question,question_keys,claims) values('bn','q',array[repeat('a',64)],'[{"text":"x"}]')`;
    await as("service_role", insert);
    const { rows } = await as("service_role", "select expires_at > now() + interval '89 days' as fresh, withdrawn_at from public.barta_web_answers where question_keys @> array[repeat('a',64)]");
    assert.deepEqual(rows, [{ fresh: true, withdrawn_at: null }]);
    for (const role of ["anon", "authenticated"]) {
      await assert.rejects(as(role, "select * from public.barta_web_answers"), /permission denied/);
      await assert.rejects(as(role, insert), /permission denied/);
    }
  } finally { await db.close(); }
});
