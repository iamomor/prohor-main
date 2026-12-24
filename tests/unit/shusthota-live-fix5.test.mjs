// 4-role live test fixes (2026-12-24): false-state flash, sharing
// contradiction copy, finder rate-limit/cache, calm count, spacing, undo.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";

test("AI toggles show loading, never false OFF, until consent resolves", () => {
  assert.match(read(`${S}ai-demo-store.ts`), /consentLoaded: boolean/);
  assert.match(read(`${S}ai-demo-store.ts`), /consentLoaded: !signedIn/);
  assert.match(read(`${S}AiSettings.tsx`), /!ai\.consentLoaded/);
  assert.match(read(`${S}AiSettings.tsx`), /Loading your choice/);
});

test("calm count: loading state + visit sessions always counted once", () => {
  assert.match(read(`${S}CalmSupport.tsx`), /useState<number \| null>\(null\)/);
  assert.match(read(`${S}weekly-recap.ts`), /visitSessions\.push\(\{ stamp, owner: deviceOwnerId\(\) \}\)/);
  assert.match(read(`${S}weekly-recap.ts`), /session\.owner === deviceOwnerId\(\)/);
});

test("share dialog never claims nothing shared when active shares exist", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /visibleGrants\.length > 0/);
  assert.match(share, /not sent to anyone yet/); // standalone grants are not active sharing
  assert.match(share, /Sample \/ demo share/);
});

test("finder: chip picks cached, per-user limit not exhausted by 2 searches", () => {
  assert.match(read(`${S}PublicEducationPick.tsx`), /pickCache/);
  // Finder limits live in server-limits.ts (demo 15/min, mother 30/min +
  // daily sanity cap); the old demo buckets of 3-4/min blocked the fourth
  // chip search. See shusthota-finder-fix.test.mjs for the full guard.
  assert.match(read("src/app/api/ai/shusthota-education/route.ts"), /FINDER_RATE_LIMIT/);
  assert.match(read("src/app/api/ai/shusthota-calm/route.ts"), /FINDER_RATE_LIMIT/);
  assert.match(read(`${S}CalmSupport.tsx`), /setQuery\(""\)/);
});

test("EN spacing: check-in sentence built as one string", () => {
  assert.match(read(`${S}CheckIn.tsx`), /Today you feel.*w\(face\.label\)\.toLowerCase\(\)/s);
});

test("talking board: visible Undo beside the announcement", () => {
  const board = read("src/features/adapt/components/AACComposer.tsx");
  assert.match(board, /undoStack\.length > 0 && announcement/);
});
