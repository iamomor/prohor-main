import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path, "utf8");

test("family ask form is fresh on every open; busy buttons explain themselves", () => {
  const panel = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.match(panel, /function resetAskForm\(\) \{ setKind\(""\); setNote\(""\); setNoteVisible\(false\)/);
  assert.match(panel, /setEditing\(null\); resetAskForm\(\); setAsking\(true\)/);
  assert.match(panel, /closeAsk\(force = false\) \{[\s\S]{0,220}resetAskForm\(\)/);
  assert.match(panel, /Working on it… that task's buttons pause until the server confirms/);
});

test("source label is verification-aware and perspective-correct", () => {
  const view = read("src/features/bondhon/bondhon-view.ts");
  assert.match(view, /verification !== "user_verified"/);
  assert.match(view, /রিপোর্ট থেকে · যাচাই বাকি/);
  assert.match(view, /document_extracted: w\("From a report · you verified", "রিপোর্ট থেকে · আপনি যাচাই করেছেন"\)/);
  assert.match(view, /document_extracted: w\("From a report · mother verified", "রিপোর্ট থেকে · মা যাচাই করেছেন"\)/);
});

test("send reconciles summary clock; loading never reads as empty or zero", () => {
  const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(workspace, /setChecked\(true\); setNow\(Date\.now\(\)\); setSelected\(request\.id\)/);
  assert.match(workspace, /checked \? digits\(queue\.counts\[name\], language\) : "…"/);
  assert.match(workspace, /ready=\{checked\}/);
  assert.match(read("src/features/bondhon/BondhonHome.tsx"), /Checking for replies…/);
});

test("tracker stages carry known times; receipt purpose never blank", () => {
  assert.match(read("src/features/bondhon/BondhonRequestTracker.tsx"), /fallbackTimes/);
  const detail = read("src/features/bondhon/CareRequestDetail.tsx");
  assert.match(detail, /responded: lastReply\.sentAt/);
  assert.match(detail, /auditAt\("request\.closed"\) \? \{ closed: auditAt\("request\.closed"\) \}/); assert.doesNotMatch(detail, /closed: auditAt\("request\.closed"\) \?\? r\.updatedAt/);
  assert.match(detail, /No purpose was written — see your message/);
  // Background refresh must not disable the reply form after acknowledge.
  assert.doesNotMatch(detail, /disabled=\{busy \|\| !!pending \|\| loading\}/);
});

test("saved-modules nav is mother-only; share-again close prompts", () => {
  assert.match(read("src/features/shusthota/demo/RoleDemoData.tsx"), /role === "mother" && <nav aria-label=\{t\(\{ en: "My saved modules"/);
  assert.match(read("src/features/bondhon/CareRequestForm.tsx"), /initial\?\.message\?\.trim\(\) && !resumeDraft/);
});
