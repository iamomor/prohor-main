import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");

test("note and measurement delete use in-app ConfirmDialog, never window.confirm", () => {
  const bujhi = read("src/features/bujhi/ReportLibraryView.tsx");
  const jibonrekha = read("src/features/jibonrekha/AccountRecords.tsx");
  for (const [name, src] of [["bujhi", bujhi], ["jibonrekha", jibonrekha]]) {
    assert.doesNotMatch(src, /window\.confirm\([^)]*(?:[Dd]elete|মুছে)/, name); // dirty-form discard confirm is unrelated
    assert.match(src, /ConfirmDialog/, name);
    assert.match(src, /pendingDelete|pendingNoteDelete/, name);
  }
  // Delete still calls the same server endpoints, only after confirmation.
  assert.match(bujhi, /method: "DELETE"[\s\S]*\/api\/reports\/library|\/api\/reports\/library[\s\S]*method: "DELETE"/);
  assert.match(jibonrekha, /\/api\/jibonrekha", \{ method: "DELETE"/);
});

test("ConfirmDialog is accessible: AppDialog pattern, cancel first, busy guard", () => {
  const dialog = read("src/components/ui/ConfirmDialog.tsx");
  assert.match(dialog, /AppDialog/);
  assert.match(dialog, /AppButton/);
  assert.match(dialog, /autoFocus[\s\S]*variant="secondary"/);
  assert.match(dialog, /if \(!busy\) onClose\(\)/);
  assert.match(dialog, /aria-describedby/);
  // Escape/backdrop/focus-trap come from AppDialog itself.
  const appDialog = read("src/components/ui/AppDialog.tsx");
  assert.match(appDialog, /onCancel/);
  assert.match(appDialog, /showModal/);
});

test("Bondhon requests stay chronological; dashboard reads requests in one list call", () => {
  const bondhon = read("src/features/bondhon/BondhonHome.tsx");
  assert.match(bondhon, /Strictly chronological, newest first/);
  assert.doesNotMatch(bondhon, /byDate\.filter\(item => !isQa/);
  const dashboard = read("src/features/dashboard/MotherDashboard.tsx");
  assert.match(dashboard, /\/api\/care-requests\?limit=50/);
  assert.doesNotMatch(dashboard, /readRequestIds\(\)\.map/);
  // Loading is visible and honest, never a vanished false-empty section.
  assert.match(dashboard, /Loading your readings and notes/);
});
