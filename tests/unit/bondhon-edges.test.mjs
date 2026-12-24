import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path, "utf8");
const sql = () => read("supabase/migrations/20261224110000_bondhon_edges.sql");

test("provider queue DTO carries no message body; detail keeps it", () => {
  const contract = read("src/lib/contracts/bondhon.ts");
  // Summary transforms any body an older database sends to "" server-side.
  assert.match(contract, /message: z\.string\(\)\.max\(1000\)\.optional\(\)\.transform\(\(\) => "" as const\)/);
  // Detail schema overrides with the real, required body.
  assert.match(contract, /providerRequestSchema = providerRequestSummarySchema\.extend\(\{[\s\S]*?message: nonEmptyText\(1000\)/);
  // Route deletes the key from the wire payload (Bondhon workflow only).
  const route = read("src/app/api/provider/requests/route.ts");
  assert.match(route, /delete item\.message/);
  assert.match(route, /searchParams\.has\("workflow"\)/);
  // List RPC strips it in SQL; provider_dto (detail) is untouched.
  assert.match(sql(), /provider_summary\(r\) - 'message'/);
  assert.doesNotMatch(sql(), /create or replace function prohor_care\.provider_dto/);
});

test("support tasks paginate past 500 instead of hard-failing", () => {
  const contract = read("src/lib/contracts/support-tasks.ts");
  assert.doesNotMatch(contract, /\.max\(500\)/);
  assert.match(contract, /supportTaskListSchema = z\.array\(supportTaskSchema\)\.max\(10000\)/);
  assert.match(contract, /supportTaskPageSchema/);
  const route = read("src/app/api/support-tasks/route.ts");
  assert.match(route, /prohor_support_tasks_page/);
  assert.match(route, /for \(let page = 0; page < 50; page\+\+\)/);
  assert.match(route, /PGRST202.*page === 0/s); // legacy fallback pre-migration
  assert.match(sql(), /create or replace function public\.prohor_support_tasks_page/);
  assert.match(sql(), /\(t\.created_at, t\.id\) < \(p_after_created_at, p_after_id\)/);
  assert.match(sql(), /limit p_limit \+ 1/);
});

test("consents aggregate every page; no 100 cap truncation", () => {
  const route = read("src/app/api/consents/route.ts");
  assert.doesNotMatch(route, /\.max\(100\)/);
  assert.match(route, /mvp_care_list_consents_page/);
  assert.match(route, /for \(let page = 0; page < 50; page\+\+\)/);
  assert.match(sql(), /create or replace function public\.mvp_care_list_consents_page/);
});

test("assign idempotency compares payload hash and serialises races", () => {
  const migration = sql();
  assert.match(migration, /client_payload_hash/);
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(actor::text \|\| 'support-task\.assign'/);
  assert.match(migration, /existing\.client_payload_hash <> payload_hash/);
  assert.match(migration, /errcode = '40001'/);
  assert.match(migration, /create unique index if not exists supporter_tasks_client_key/);
  // Backfill so pre-migration retry keys compare too.
  assert.match(migration, /update public\.supporter_tasks t\s+set client_payload_hash/);
  // Route maps the conflict to 409, never a silent 503.
  const route = read("src/app/api/support-tasks/route.ts");
  assert.match(route, /error\?\.code === "40001" \|\| error\?\.code === "23505"/);
});

test("standalone consent grants are labelled, closed-request grants excluded", () => {
  const contract = read("src/lib/contracts/bondhon.ts");
  assert.match(contract, /standalone: z\.boolean\(\)\.optional\(\)/);
  assert.match(contract, /requestId: idSchema\.nullable\(\)\.optional\(\)/);
  const migration = sql();
  assert.match(migration, /'standalone', active\.request_id is null/);
  assert.match(migration, /r\.status <> 'closed'/);
  assert.match(migration, /p\.revoked_at is null/);
  // Route defence: non-standalone grant without a request never leaves.
  assert.match(read("src/app/api/consents/route.ts"), /grant\.standalone === false && !grant\.requestId/);
});

test("notification dispatch is wired where events succeed", () => {
  for (const path of [
    "src/app/api/provider/requests/[id]/respond/route.ts",
    "src/app/api/care-requests/[id]/messages/route.ts",
    "src/app/api/provider/requests/[id]/acknowledge/route.ts",
    "src/app/api/care-requests/route.ts",
    "src/app/api/care-requests/[id]/close/route.ts",
    "src/app/api/care-requests/[id]/revoke/route.ts",
    "src/app/api/support-tasks/route.ts",
  ]) assert.match(read(path), /Notification dispatch is wired|notifyTaskCounterpart/, path);
  assert.match(read("src/lib/care/handlers.ts"), /notifyCareCounterpart\(resourceId, actorId/);
  assert.match(read("src/lib/care/handlers.ts"), /notifyUser\(recipient, "bondhon-request"\)/);
});

test("migration is additive and grants only authenticated execute", () => {
  const migration = sql();
  assert.doesNotMatch(migration, /drop table|delete from|truncate/i);
  assert.match(migration, /revoke all on function %s from public, anon, authenticated, service_role/);
  assert.match(migration, /to authenticated;/);
  assert.match(migration, /notify pgrst, 'reload schema'/);
});
