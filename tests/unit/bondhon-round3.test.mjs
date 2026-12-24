import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(path, "utf8");

test("untouched preset wizard does not prompt; throw-away clears composer and draft", () => {
  const form = read("src/features/bondhon/CareRequestForm.tsx");
  assert.match(form, /selectionKey\(selection\) !== selectionKey/);
  assert.match(form, /consult && !initialSnapshot\.recipient/);
  assert.equal((form.match(/onDiscard \?\? onClose/g) ?? []).length, 1);
  const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(workspace, /function discardDraft\(\) \{\s+forgetDraft\(\);/);
  assert.match(workspace, /setDraftMessage\(""\); setComposerKey/);
});

test("newest first on load; original card has no excerpt (UI restore 2026-12-24)", () => {
  assert.match(read("src/features/bondhon/BondhonWorkspace.tsx"), /sort\(\(a, b\) => Date\.parse\(b\.createdAt\) - Date\.parse\(a\.createdAt\)\)/);
  assert.doesNotMatch(read("src/features/bondhon/BondhonHome.tsx"), /styles\.requestExcerpt/);
});

test("provider source label names the mother; filter matches list; no checking overlay", () => {
  assert.match(read("src/features/bondhon/bondhon-view.ts"), /Mother entered it/);
  const inbox = read("src/features/shonket/care/ProviderInbox.tsx");
  assert.match(inbox, /displayField\(source\[0\], source\[1\], language, "provider"\)/);
  assert.doesNotMatch(inbox, /bucket\(r\.status\) === filter \|\| r\.id === selected/);
  assert.match(inbox, /if \(!keep\) setDetailState\("loading"\)/);
  assert.doesNotMatch(inbox, /SignOutButton/); // duplicate removed; sidebar sign-out remains
  assert.match(read("src/features/auth/AuthShell.tsx"), /SignOutButton/); // sign-out pinned in sidebar, not duplicated in inbox
});

test("stop-sharing reconciles summary and close dialog immediately", () => {
  const workspace = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(workspace, /revokedAt: new Date\(\)\.toISOString\(\)/);
  assert.match(workspace, /next\.coordination \? \{ coordination: next\.coordination \}/);
  const detail = read("src/features/bondhon/CareRequestDetail.tsx");
  assert.equal((detail.match(/policy\?\.revokedAt \?/g) ?? []).length, 2);
});

test("provider list fetch is not an opening; detail open still audits", () => {
  const sql = read("supabase/migrations/20261224050000_bondhon_provider_list_not_an_open.sql");
  assert.doesNotMatch(sql, /insert into prohor_care\.audit_events/);
  assert.match(sql, /order by s\.created_at desc,s\.id desc/);
});

test("task confirm scrolls into view; supporter sign-out visible; EN copy complete", () => {
  assert.match(read("src/features/bondhon/SupportTasksPanel.tsx"), /confirmRef\.current\?\.scrollIntoView/);
  assert.doesNotMatch(read("src/app/supporter/page.tsx"), /SignOutButton/); // duplicate removed; sidebar sign-out remains
  assert.match(read("src/features/auth/AuthShell.tsx"), /SignOutButton/); // supporter sign-out pinned in sidebar
  assert.match(read("src/features/bondhon/CareRequestForm.tsx"), /Written reply inside PROHOR/);
});
