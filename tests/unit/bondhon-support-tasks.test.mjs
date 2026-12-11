import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { supportTaskActionSchema, supportTaskListSchema } from "../../src/lib/contracts/support-tasks.ts";

const id = "6f1c2a7e-6b1a-4c3e-9a51-1d2b3c4d5e6f";
test("actions accept only known kinds, uuids and short notes", () => {
  assert.equal(supportTaskActionSchema.safeParse({ action: "assign", connectionId: id, kind: "transport", note: "Car on standby" }).success, true);
  assert.equal(supportTaskActionSchema.safeParse({ action: "assign", connectionId: id, kind: "share_records" }).success, false);
  assert.equal(supportTaskActionSchema.safeParse({ action: "assign", connectionId: id, kind: "transport", note: "x".repeat(301) }).success, false);
  assert.equal(supportTaskActionSchema.safeParse({ action: "complete", taskId: "not-a-uuid" }).success, false);
  assert.equal(supportTaskActionSchema.safeParse({ action: "complete", taskId: id, supporterId: id }).success, false, "extra fields refused");
  assert.equal(supportTaskActionSchema.safeParse({ action: "delete", taskId: id }).success, false);
});
test("list rejects unknown statuses and extra fields", () => {
  const row = { id, connectionId: id, kind: "hospital_bag", note: null, status: "assigned", createdAt: "2026-12-11T10:00:00Z", acknowledgedAt: null, completedAt: null, cancelledAt: null, mine: true, connectionActive: true };
  assert.equal(supportTaskListSchema.safeParse([row]).success, true);
  assert.equal(supportTaskListSchema.safeParse([{ ...row, status: "delivered" }]).success, false);
  assert.equal(supportTaskListSchema.safeParse([{ ...row, diary: "x" }]).success, false);
});
test("migration keeps the table closed and re-checks the connection on every call", () => {
  const sql = readFileSync("supabase/migrations/20261211172145_bondhon_support_tasks.sql", "utf8");
  assert.match(sql, /force row level security/);
  assert.match(sql, /revoke all on public\.supporter_tasks from public, anon, authenticated, service_role/);
  assert.equal((sql.match(/prohor_support_connection_active\(c\)/g) ?? []).length >= 3, true);
  assert.doesNotMatch(sql, /grant [^;]*prohor_support_connection_active[^;]*to authenticated/);
  assert.doesNotMatch(sql, /grant (select|insert|update|delete)/i);
});
