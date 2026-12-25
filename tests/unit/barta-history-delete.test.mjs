// Barta saved-history delete (2026-12-25): DELETE /api/barta/history must be
// authenticated, same-origin, owner-scoped, and honest before the migration
// lands. The route imports next/server and the Supabase server client, so
// like the other route contract tests this pins the source contract; the
// live behaviour (own row gone, other account's row untouchable) is proven
// against Supabase after migration 20261225010000 is applied.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const route = read("src/app/api/barta/history/route.ts");
const migration = read("supabase/migrations/20261225010000_barta_history_delete.sql");

test("DELETE is same-origin and authenticated before any row is touched", () => {
  assert.match(route, /export async function DELETE\(request: Request\)/);
  const body = route.slice(route.indexOf("export async function DELETE"));
  assert.match(body, /sameOriginRequest\(request, siteOrigin\(process\.env\.NEXT_PUBLIC_SITE_URL\)\)/);
  assert.match(body, /const identity = await readIdentity\(db\);/);
  assert.match(body, /code: "session-required"/);
  // Auth and origin checks come before the delete statement.
  assert.ok(body.indexOf("sameOriginRequest") < body.indexOf(".delete()"));
  assert.ok(body.indexOf("readIdentity") < body.indexOf(".delete()"));
});

test("delete is scoped to the signed-in account and one conversation", () => {
  assert.match(route, /\.from\("barta_history"\)\.delete\(\)\s*\n?\s*\.eq\("user_id", identity\.profile\.user_id\)\.eq\("conversation_id", conversationId\)/);
  // No service-role bypass anywhere in the route: RLS always applies.
  assert.doesNotMatch(route, /service_role|serviceRole|createService|SUPABASE_SERVICE/);
  // The id is never taken from the client as a user id.
  assert.doesNotMatch(route, /eq\("user_id", (?:body|query|request|parsed)/);
});

test("conversation id is a validated UUID from query and/or JSON body", () => {
  assert.match(route, /searchParams\.getAll\("conversationId"\)/);
  assert.match(route, /z\.strictObject\(\{ conversationId: z\.uuid\(\) \}\)/);
  assert.match(route, /boundedJson\(request, 8192\)/);
  assert.match(route, /bodyId !== queryIds\[0\]/, "query and body must agree");
  assert.match(route, /code: "invalid-conversation"[^}]*\}, 400\)/);
});

test("missing migration is reported honestly, never as success", () => {
  assert.match(route, /result\.error\.code === "42501"/);
  assert.match(route, /code: "history-delete-not-available"[^}]*not deleted[^}]*\}, 503\)/);
  assert.match(route, /code: "history-unavailable"[^}]*not deleted[^}]*\}, 503\)/);
});

test("already-deleted conversation is an idempotent success with count 0", () => {
  assert.match(route, /\{ deleted: true, conversationId, count: result\.data\.length \}, 200/);
  assert.doesNotMatch(route.slice(route.indexOf("export async function DELETE")), /\}, 404\)/);
});

test("migration grants delete to authenticated with an own-row policy only", () => {
  assert.match(migration, /grant delete on public\.barta_history to authenticated;/);
  assert.match(migration, /drop policy if exists own_barta_history_delete on public\.barta_history;/);
  assert.match(migration, /create policy own_barta_history_delete on public\.barta_history\s+for delete to authenticated\s+using \(user_id = \(select auth\.uid\(\)\)\);/);
  assert.doesNotMatch(migration, /grant[^;]*\bto (?:anon|public)\b/);
  assert.doesNotMatch(migration, /using \(true\)/);
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
});
