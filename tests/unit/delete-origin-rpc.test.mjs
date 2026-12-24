import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");

test("DELETE routes use sameOriginRequest, never sameOriginPost (POST-only)", () => {
  const validation = read("src/lib/auth/validation.ts");
  assert.match(validation, /sameOriginPost[\s\S]*request\.method === "POST"/);
  for (const path of ["src/app/api/reports/library/route.ts", "src/app/api/jibonrekha/route.ts"]) {
    const src = read(path);
    const del = src.slice(src.indexOf("export async function DELETE"));
    assert.match(del, /sameOriginRequest\(request/, path);
    assert.doesNotMatch(del, /sameOriginPost\(request/, path);
  }
});

test("measurement delete RPC: uuid field id, decision deleted before observation", () => {
  const sql = read("supabase/migrations/20261225050000_delete_measurement_rpc_fix.sql");
  assert.match(sql, /drop function if exists public\.prohor_delete_bujhi_measurement\(uuid, text\)/);
  assert.match(sql, /prohor_delete_bujhi_measurement\(\s*p_review_id uuid, p_field_id uuid/);
  const decision = sql.indexOf("delete from public.bujhi_field_decisions");
  const observation = sql.indexOf("delete from public.health_observations");
  assert.ok(decision > -1 && observation > decision, "FK: decision references observation, delete decision first");
  assert.match(sql, /grant execute on function public\.prohor_delete_bujhi_measurement\(uuid, uuid\) to authenticated/);
});

test("delete APIs surface server error code, no UI change", () => {
  for (const path of ["src/app/api/reports/library/route.ts", "src/app/api/jibonrekha/route.ts"]) {
    const src = read(path);
    const del = src.slice(src.indexOf("export async function DELETE"));
    assert.match(del, /code: result\.error\.code/, path);
    assert.match(del, /console\.error/, path);
  }
  assert.match(read("src/app/api/reports/library/route.ts"), /fieldId: z\.uuid\(\)/);
});
