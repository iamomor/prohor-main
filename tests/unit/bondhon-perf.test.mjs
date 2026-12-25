import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

test("no 1-second whole-page clock re-render; poll is 60s with unchanged guard", () => {
  const ws = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.doesNotMatch(ws, /setInterval\(\(\) => setNow\(Date\.now\(\)\), 1000\)/);
  assert.match(ws, /setInterval\(\(\) => setNow\(Date\.now\(\)\), 60_000\)/);
  assert.match(ws, /return same \? previous : fresh/);
  assert.match(ws, /if \(!checkedRef\.current\) setBusy\(true\)/);
  const detail = read("src/features/bondhon/CareRequestDetail.tsx");
  assert.doesNotMatch(detail, /setInterval\(\(\) => setNow\(Date\.now\(\)\), 1000\)/);
  const tasks = read("src/features/bondhon/SupportTasksPanel.tsx");
  assert.doesNotMatch(tasks, /void load\(\); \}, 30_000\)/);
});

test("heavy panels lazy-load; stop-all button is prototype outline, short label", () => {
  const ws = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(ws, /dynamic\(\(\) => import\("\.\/CareRequestForm"\)/);
  // The notification switches live on the account page only; Bondhon links there.
  assert.doesNotMatch(ws, /NotificationPreferences/);
  assert.match(read("src/features/bondhon/BondhonHome.tsx"), /href="\/app\/account#notifications"/);
  const css = read("src/features/bondhon/bondhon.module.css");
  assert.match(css, /\.railStop :global\(\.pro-btn\) \{ background: var\(--pro-elevated\); border-color: var\(--pro-danger\); color: var\(--pro-danger\); min-height: 2\.875rem; padding: \.625rem 1\.25rem;/);
  const sharing = read("src/features/bondhon/SharingNow.tsx");
  assert.match(sharing, /সব শেয়ার বন্ধ করুন \(/);
});

test("Barta safety CTA hands exact question to Bondhon composer (no retyping)", () => {
  const links = read("src/features/barta/BartaActionLinks.tsx");
  assert.match(links, /sessionStorage\.setItem\(doctorConsultDraftKey/);
  assert.match(links, /href=\{bartaActions\.doctorConsult\.href\}/);
  const ws = read("src/features/bondhon/BondhonWorkspace.tsx");
  assert.match(ws, /initialMessage=\{consultFlow \? draftMessage : ""\}/);
  assert.match(ws, /parseDoctorConsultDraft/);
});
