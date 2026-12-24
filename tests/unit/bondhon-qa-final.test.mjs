// Bondhon final live-QA fix round (2026-12-24): regression pins for the
// fault classes, not the screenshots.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("notification truth: one shared source, no hardcoded no-push copy", () => {
  const truth = read("src/features/bondhon/notification-truth.tsx");
  assert.match(truth, /\/api\/notifications\/status/);
  assert.match(truth, /SMS service is not available/);
  for (const file of ["CareRequestForm"]) {
    const source = read(`src/features/bondhon/${file}.tsx`);
    assert.doesNotMatch(source, /no SMS, push or phone call is connected\. Replies/);
    assert.match(source, /NotificationTruth/);
  }
  assert.doesNotMatch(read("src/features/bondhon/CareRequestForm.tsx"), /Text \/ SMS/);
  assert.doesNotMatch(read("src/features/bondhon/SupportTasksPanel.tsx"), /no message was sent/);
});

test("family task assign prepends the confirmed task in place", () => {
  const panel = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.match(panel, /confirmedTasks\.current\.set\(created\.id, created\)/);
  assert.match(panel, /\[created, \.\.\.\(previous \?\? \[\]\)/);
});

test("sharing counts carry units (people vs requests)", () => {
  const sharing = read("src/features/bondhon/SharingNow.tsx");
  assert.match(sharing, /across \$\{count\}/);
  assert.match(sharing, /Stop all sharing \(\$\{count \+ uncheckedItems\.length\}/);
  assert.doesNotMatch(sharing, /sr-only" : styles\.meta/);
});

test("record picker pairs BP and merges exact duplicates", () => {
  const picker = read("src/features/bondhon/RecordPicker.tsx");
  assert.match(picker, /Blood pressure \(upper \+ lower\)/);
  assert.match(picker, /identical copies/);
  assert.match(picker, /matching cards/);
});

test("share again and doctor/CHW labels are truthful", () => {
  const form = read("src/features/bondhon/CareRequestForm.tsx");
  assert.match(form, /shareAgain/);
  assert.match(form, /Community health worker/);
  assert.match(read("src/features/bondhon/CareRequestDetail.tsx"), /shareAgain: true/);
});

test("closed history explains no-delete instead of faking one", () => {
  assert.match(read("src/features/bondhon/CareRequestDetail.tsx"), /cannot be deleted here/);
});

test("account hosts the same notification switches", () => {
  const account = read("src/features/auth/AccountWorkspace.tsx");
  assert.match(account, /NotificationPreferences/);
  assert.match(account, /id="notifications"/);
});
