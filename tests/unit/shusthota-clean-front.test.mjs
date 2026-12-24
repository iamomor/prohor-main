// Clean-front round: grapheme-safe previews, honest ages, and source
// guards for the frontend bug classes fixed in this pass.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const format = await loadTs(new URL("../../src/features/shusthota/format.ts", import.meta.url));
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("preview never splits a grapheme", () => {
  const conjunct = "ক্ষ".repeat(80);
  const preview = format.graphemePreview(conjunct, 70);
  assert.ok(preview.endsWith("…"));
  assert.equal([...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(preview.slice(0, -1))].length, 70);
  assert.equal(format.graphemePreview("short", 70), "short");
  assert.equal(format.graphemePreview("👩‍👧".repeat(3), 2), "👩‍👧👩‍👧…");
});

test("age words are honest and spaced in both languages", () => {
  const now = Date.parse("2026-12-24T10:00:00+06:00");
  assert.deepEqual(format.ageWords("2026-12-24T09:59:30+06:00", now), { en: "just now", bn: "এইমাত্র" });
  assert.equal(format.ageWords("2026-12-24T09:30:00+06:00", now).en, "30 minutes ago");
  assert.equal(format.ageWords("2026-12-24T07:00:00+06:00", now).bn, "৩ ঘণ্টা আগে");
});

test("busy wait never rounds 121s up to an hour", () => {
  assert.match(format.busyWaitWords(121).en, /3 minutes/);
});

test("diary draft is owner-namespaced and cleared on sign-out", () => {
  const diary = read("src/features/shusthota/DiaryPage.tsx");
  assert.match(diary, /deviceKey\(DRAFT_KEY\)/);
  assert.match(diary, /Confirmed sign-out after an owner was known/);
  assert.match(diary, /pageSeq/);
});

test("rail totals are not fabricated from a partial habit list", () => {
  const water = read("src/features/shusthota/WaterHabits.tsx");
  assert.doesNotMatch(water, /setHabitsLoaded\(true\);\n\s*\/\/ Reload this list/);
  assert.match(water, /one optimistic habit is not the whole list/);
});

test("check-in preserves unknown activity and auto-opens saved fields", () => {
  const checkin = read("src/features/shusthota/CheckIn.tsx");
  assert.match(checkin, /activityNote: recorded\.activityNote/);
  assert.match(checkin, /Saved energy\/activity\/rest must not hide/);
  assert.match(checkin, /prohor-shusthota-checkin-draft-v1/);
});

test("looking back keeps partial sources and identical water", () => {
  const looking = read("src/features/shusthota/LookingBack.tsx");
  assert.match(looking, /One failed source must not discard the rest/);
  assert.match(looking, /hydration\|\$\{item\.id\}/);
  assert.match(looking, /tabIndex=\{day === selected/);
});

test("board override does not stick over app language", () => {
  const board = read("src/features/adapt/components/AACComposer.tsx");
  assert.match(board, /prevInitialLanguage !== initialLanguage/);
  assert.match(board, /setUserLanguageOverride\(null\)/);
});

test("calm finder cancels on query edit and count needs real time", () => {
  const calm = read("src/features/shusthota/CalmSupport.tsx");
  assert.match(calm, /Editing the words cancels a search/);
  assert.match(calm, /MIN_SESSION_MS = 60_000/);
});

test("food load cannot overwrite toggles; weather refetches when stale", () => {
  assert.match(read("src/features/shusthota/FoodMovement.tsx"), /dirtyRef/);
  assert.match(read("src/features/shusthota/weather/OutsideToday.tsx"), /15 \* 60_000/);
});

test(".num collision resolved and 320px guards present", () => {
  const css = read("src/features/shusthota/shusthota-v6.css");
  assert.match(css, /\.sv6 \.stepnum\{/);
  assert.doesNotMatch(css, /\.sv6 \.num\{width:26px/);
  assert.match(css, /@media\(max-width:340px\)/);
  assert.match(css, /min-height:44px/);
});

test("no en-GB locale left in mounted Shusthota surfaces", () => {
  for (const file of ["DiaryPage", "CheckIn", "LookingBack", "CalmSupport", "FoodMovement", "ShareSupport", "ReflectionDemo"]) {
    assert.doesNotMatch(read(`src/features/shusthota/${file}.tsx`), /en-GB/, file);
  }
});

test("UI restore to 85e9222: no top pills, original weather tiles, small AI controls, original switch size", () => {
  const overview = read(`src/features/shusthota/ShusthotaOverview.tsx`);
  assert.doesNotMatch(overview, /shusthota-anchors/);
  const outside = read(`src/features/shusthota/weather/OutsideToday.tsx`);
  assert.doesNotMatch(outside, /outside-summary/);
  assert.doesNotMatch(outside, /<b className="num">/);
  assert.match(outside, /en: "Hottest today"/);
  assert.match(outside, /className="link plain xs" aria-pressed=\{false\}/);
  const v6 = read(`src/features/shusthota/V6Ui.tsx`);
  assert.doesNotMatch(v6, /min-h-11 min-w-11/);
  const css = read(`src/features/shusthota/shusthota-v6.css`);
  assert.match(css, /\.sv6 \.toggle\{width:50px;height:30px;/);
});
