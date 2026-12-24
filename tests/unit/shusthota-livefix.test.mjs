// Live audit 2026-12-24 11:35-11:45 regressions: sharing-now truth,
// sidebar clipping, habit language duplicates, language flip, false
// loading, dialog reopen, spacing, duplicated titles, duplicate sign-out.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const share = read("src/features/shusthota/ShareSupport.tsx");

test("P1: a grant carried only by a closed/revoked request never reappears", () => {
  assert.match(share, /request\.status !== "closed" && request\.coordination\?\.revokedAt == null/);
  assert.match(share, /if \(!carried\.active\) return \[\];/);
  // Unlabelled, uncarried grants are saved-not-sent, never counted active.
  assert.match(share, /return \[\{ \.\.\.grant, standalone: true \}\];/);
  assert.match(share, /activeShareCount = visibleGrants\.filter\(grant => grant\.standalone !== true\)/);
});

test("P1: stop revokes the grant row too, not only the request", () => {
  const stop = share.slice(share.indexOf("async function stop("));
  assert.match(stop, /care-requests\/\$\{encodeURIComponent\(grant\.requestId\)\}\/revoke/);
  assert.match(stop, /consents\/\$\{encodeURIComponent\(grant\.id\)\}\/revoke/);
});

test("P2: sharing reads run in parallel and are time-bounded", () => {
  assert.match(share, /Promise\.all\(\[walkConsents\(\), walkRequests\(\)/);
  assert.match(share, /const \[wellness, care, consents\] = await Promise\.allSettled/);
  assert.match(share, /AbortSignal\.timeout\(20_000\)/);
  const api = read("src/features/shusthota/api.ts");
  assert.match(api, /AbortSignal\.timeout\(init\.method && init\.method !== "GET" \? 30_000 : 15_000\)/);
  assert.match(read("src/features/shusthota/useLifeStage.ts"), /AbortSignal\.timeout\(15_000\)/);
});

test("P2: sidebar account card is pinned outside the scrolling nav", () => {
  const shell = read("src/features/auth/AuthShell.tsx");
  const accountAt = shell.indexOf('className="side-account"');
  const navAt = shell.indexOf("data-shell-nav", accountAt);
  assert.ok(accountAt > 0 && navAt > accountAt, "account card before nav");
  const css = read("src/features/auth/auth.css");
  assert.match(css, /max-height: 62\.5rem/);
  assert.match(css, /\.auth-sidebar \.shell-nav-module \{ display: none; \}/);
});

test("P2: habits dedupe across languages; seed matches by meaning", () => {
  const water = read("src/features/shusthota/WaterHabits.tsx");
  assert.match(water, /const byLabel = new Map<string, Habit>\(\)/);
  assert.match(water, /normalizeHabitLabel\(habit\.label\)/);
  const seed = read("src/features/shusthota/demo/seed-demo.ts");
  assert.match(seed, /normalizeHabitLabel\(entry\.label\) === normalizeHabitLabel\(habit\.label\)/);
});

test("P2: talking board follows app language; announcement cannot outlive it", () => {
  assert.match(read("src/features/adapt/components/AdaptPage.tsx"), /initialLanguage=\{bn \? "bn" : "en"\}/);
  const aac = read("src/features/adapt/components/AACComposer.tsx");
  assert.match(aac, /prevLanguage !== language/);
});

test("P3: stopping the just-created share closes the dialog", () => {
  assert.match(share, /stop\(justShared\)\.then\(stopped => \{ if \(stopped\) close\(\); \}\)/);
});

test("P3: page titles do not duplicate the PROHOR template suffix", () => {
  for (const path of ["src/app/provider/page.tsx", "src/app/supporter/page.tsx",
    "src/app/app/account/page.tsx", "src/app/account/page.tsx"]) {
    assert.doesNotMatch(read(path), /title: "[^"]*\| PROHOR"/, path);
  }
  assert.match(read("src/app/layout.tsx"), /template: "%s \| PROHOR"/);
});

test("P4: no duplicate sign-out sentence under password", () => {
  assert.doesNotMatch(read("src/features/auth/account/SecurityPanel.tsx"), /Use this on a shared phone/);
});

test("ICS files fold long lines and end with CRLF", () => {
  for (const path of ["src/features/shusthota/ShareSupport.tsx", "src/features/shusthota/RemindersGuide.tsx"]) {
    const src = read(path);
    assert.ok(src.includes('parts.join("\\r\\n ")'), path);
    assert.ok(src.includes('.join("\\r\\n") + "\\r\\n"'), path);
  }
});

test("emergency contact: Bangla digits save; invalid saved number is named", () => {
  assert.match(read("src/lib/contracts/account.ts"), /\[0-9০-৯\+\(\) -\]/);
  assert.match(read("src/features/shusthota/ShusthotaRail.tsx"), /contact\.kind === "invalid"/);
});
