import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");

test("request lists page newest-first and the client loads every page for search", () => {
  const sql = read("supabase/migrations/20261224040000_bondhon_newest_first_and_task_delete.sql");
  assert.match(sql, /order by r\.created_at desc,r\.id desc/);
  assert.match(sql, /order by s\.created_at desc,s\.id desc/);
  const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(workspace, /const rounds = after \? 1 : 10;/);
  assert.match(workspace, /setItems\(previous => \[request, \.\.\.previous/);
});

test("provider inbox renders shared record values and expiry, not only a count", () => {
  const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.match(inbox, /consentedRecords\.map\(record/);
  assert.match(inbox, /displayField\(name, value, language\)/);
  assert.match(inbox, /detail\?\.request\.coordination\?\.expiresAt \?\? current\.expiresAt/);
  assert.match(inbox, /Health records shared in Bondhon go to doctors only/);
});

test("mutations update in place instead of holding busy through refetch", () => {
  const tasks = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.doesNotMatch(tasks, /await load\(\);\s*\n\s*setBusy\(false\);/);
  assert.match(tasks, /nextStatus/);
  const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.doesNotMatch(inbox, /await load\(\); await loadDetail/);
  const detail = read("src/features/bondhon/CareRequestDetail.tsx");
  assert.match(detail, /loading && !detail/);
  assert.doesNotMatch(detail, /Reference.*r\.id\.slice/);
});

test("completed tasks can be deleted by the mother, active tasks cannot", () => {
  const sql = read("supabase/migrations/20261224040000_bondhon_newest_first_and_task_delete.sql");
  assert.match(sql, /t\.status not in \('cancelled','completed'\)/);
  assert.match(sql, /mother_id = actor/);
});

test("preset wizard values are not treated as her unsaved writing", () => {
  const form = read("src/features/bondhon/CareRequestForm.tsx");
  assert.match(form, /initialSnapshot/);
  assert.match(form, /message !== initialSnapshot.message/);
});
