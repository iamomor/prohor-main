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
  assert.equal(supportTaskActionSchema.safeParse({ action: "delete", taskId: id }).success, true, "cancelled tasks can be deleted (QA fix round)");
  assert.equal(supportTaskActionSchema.safeParse({ action: "restore", taskId: id }).success, true);
  assert.equal(supportTaskActionSchema.safeParse({ action: "assign", connectionId: id, kind: "transport", clientKey: id, priority: "urgent" }).success, true);
  assert.equal(supportTaskActionSchema.safeParse({ action: "assign", connectionId: id, kind: "transport", priority: "whenever" }).success, false);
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

test("reassign and note visibility shapes", () => {
  assert.equal(supportTaskActionSchema.safeParse({ action: "reassign", taskId: id, connectionId: id }).success, true);
  assert.equal(supportTaskActionSchema.safeParse({ action: "reassign", taskId: id }).success, false);
  assert.equal(supportTaskActionSchema.safeParse({ action: "assign", connectionId: id, kind: "daily_help", noteVisible: false }).success, true);
  assert.equal(supportTaskActionSchema.safeParse({ action: "assign", connectionId: id, kind: "daily_help", noteVisible: "no" }).success, false);
});
test("visibility migration hides the note from supporters and keeps the table closed", () => {
  const sql = readFileSync("supabase/migrations/20261211183350_bondhon_support_task_visibility.sql", "utf8");
  assert.match(sql, /case when t\.mother_id = actor or t\.note_visible then t\.note end/);
  assert.match(sql, /where id = p_id and mother_id = actor for update/, "only the mother can reassign");
  assert.match(sql, /prohor_support_connection_active\(c\)/);
  assert.doesNotMatch(sql, /grant (select|insert|update|delete)/i);
});
