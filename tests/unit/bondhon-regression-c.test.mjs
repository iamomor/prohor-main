import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

test("perf: account RPCs parallel, save does not await full reload, notify after response", () => {
  const route = read("src/app/auth/account/route.ts");
  assert.match(route, /Promise\.all\(\[\s*client\.rpc\("prohor_account_access"\)/);
  const ws = read("src/features/auth/AccountWorkspace.tsx");
  assert.doesNotMatch(ws, /else await load\(\)/);
  assert.match(ws, /returned\.success && returned\.data\.userId === account\.userId/);
  const tasks = read("src/app/api/support-tasks/route.ts");
  assert.match(tasks, /after\(\(\) => notifyTaskCounterpart/);
  assert.doesNotMatch(tasks, /await notifyTaskCounterpart/);
});

test("perf: GET dedupe in client, shared by tasks panel, trailing reconcile once", () => {
  const client = read("src/features/bondhon/client.ts");
  assert.match(client, /inFlightGets/);
  assert.match(client, /sharedJsonGet\(path, account\)/);
  const panel = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.match(panel, /sharedJsonGet\("\/auth\/account"\)/);
  assert.match(panel, /sharedJsonGet\("\/api\/support-tasks"\)/);
  assert.match(panel, /loadQueued/);
});

test("drafts: whitespace never persists, sign-out clears Bondhon drafts, stale message cleared on new action", () => {
  const home = read("src/features/bondhon/BondhonHome.tsx");
  assert.match(home, /if \(message\.trim\(\)\) localStorage\.setItem/);
  assert.match(home, /kept\.trim\(\) \? kept : ""/);
  const signOut = read("src/features/auth/SignOutButton.tsx");
  assert.match(signOut, /bondhon-composer:/);
  assert.match(signOut, /bondhon-followup:/);
  const panel = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.match(panel, /setMessage\(null\); setEditing\(null\); resetAskForm/);
  assert.match(panel, /setMessage\(null\); setConfirmDiscard\(false\); setEditing\(task\)/);
});

test("disabled affordance reuses existing opacity rule in detail/family scopes", () => {
  const css = read("src/features/bondhon/bondhon.module.css");
  assert.match(css, /\.detailPane :global\(\.pro-btn:disabled\)/);
  assert.match(css, /\.familySection :global\(\.pro-btn:disabled\) \{ opacity: \.45/);
});

test("stage derived from pregnancy/baby over stale planning; prefer-not-to-say kept", () => {
  const copy = read("src/features/auth/account/account-copy.ts");
  assert.match(copy, /export function effectiveCareStage/);
  assert.match(copy, /if \(facts\.pregnant\) return "pregnant"/);
  assert.match(copy, /prefer_not_to_say.*return profileStage/s);
  const panel = read("src/features/auth/account/ProfilePanel.tsx");
  assert.match(panel, /effectiveCareStage\(d\.careStage/);
  assert.match(panel, /derivedStage \|\| account\.details\.careStage/);
  // one family fetch shared by stage derivation and the family card
  assert.equal(panel.match(/fetch\("\/api\/jibonrekha"/g).length, 1);
});

test("sidebar sign-out reachable: nav scrolls, footer pinned, drawer scrolls", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  // Desktop: whole sidebar fixed height, nav region scrolls, sign-out footer pinned below it.
  assert.match(shell, /h-dvh gap-8 overflow-hidden/);
  assert.match(shell, /flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto/);
  assert.match(shell, /flex-col gap-6 overflow-y-auto/);
});

test("FAB steps aside for modal dialogs and page bottom, calendar portal bound at mount, edit active task present", () => {
  const voice = read("src/features/voice/ProhorVoice.tsx");
  assert.match(voice, /dialog\[open\]\[aria-modal="true"\]/);
  assert.match(voice, /obscured && !open/);
  const panel = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.match(panel, /closest\("dialog"\)/);
  assert.match(panel, /<Calendar mode="single"/);
  assert.match(panel, /\["assigned", "acknowledged"\]\.includes\(task\.status\)/);
  assert.match(panel, /action: "edit", taskId: editing\.id/);
});
