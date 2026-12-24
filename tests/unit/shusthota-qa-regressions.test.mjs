// Shusthota QA fix round (2026-12-23): regression guards for the live-QA
// bug classes. Source assertions where behaviour needs a browser/DB.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";

test("clear answers deletes server-side and confirms unless load proved empty", () => {
  assert.match(read(`${S}api.ts`), /deleteWellnessToday/);
  assert.match(read(`${S}CheckIn.tsx`), /recordedLoaded/);
  assert.match(read("src/app/api/wellness/route.ts"), /shusthota_clear_today_checkins/);
});

test("water and diary entries are deletable server-side with owner policies", () => {
  assert.match(read("src/app/api/hydration/route.ts"), /export async function DELETE/);
  assert.match(read("src/app/api/diary/route.ts"), /export async function DELETE/);
  const migration = read("supabase/migrations/20261223200000_shusthota_water_diary_delete.sql");
  assert.match(migration, /hydration_entries_owner_delete/);
  assert.match(migration, /wellness_diary_entries_owner_delete/);
  assert.match(read(`${S}WaterHabits.tsx`), /deleteHydration/);
  assert.match(read(`${S}DiaryPage.tsx`), /deleteDiaryEntry/);
});

test("habit duplicates are prevented client and server, BN/EN pair aware", () => {
  assert.match(read(`${S}api.ts`), /normalizeHabitLabel/);
  assert.match(read(`${S}api.ts`), /habitDisplayLabel/);
  assert.match(read("src/app/api/wellness-habits/route.ts"), /duplicate: true/);
  assert.match(read(`${S}WaterHabits.tsx`), /ইতিমধ্যে আপনার তালিকায় আছে/);
});

test("guide heading is truthful while guides are samples awaiting review", () => {
  const calm = read(`${S}CalmSupport.tsx`);
  assert.match(calm, /published\.length/);
  assert.match(calm, /নমুনা গাইড যাচাই বাকি/);
});

test("date inputs carry locale and a formatted echo", () => {
  const back = read(`${S}LookingBack.tsx`);
  assert.match(back, /bn-BD/);
  assert.match(back, /aria-describedby/);
});

test("sentence-board tab colour survives the .sv6 button reset", () => {
  const css = read(`${S}shusthota-v6.css`);
  assert.match(css, /\.sv6 \.text-pro-on-primary\{color:var\(--pro-on-primary\)\}/);
  assert.match(css, /aspect-ratio:1/);
});

test("internal fixture wording is scrubbed at render, demo tag gated", () => {
  assert.match(read(`${S}LookingBack.tsx`), /synthetic showcase fixture/);
  assert.match(read(`${S}ShusthotaOverview.tsx`), /demoAccount/);
});

test("loading states never present false zeros or false empty", () => {
  assert.match(read(`${S}WaterHabits.tsx`), /waterLoaded/);
  assert.match(read(`${S}ShareSupport.tsx`), /consentsFailed/);
  assert.match(read(`${S}LookingBack.tsx`), /showBodies/);
});

test("calm recording entry is reachable in the diary", () => {
  assert.match(read(`${S}DiaryPage.tsx`), /শান্ত রেকর্ডিং/);
  assert.match(read(`${S}CalmSupport.tsx`), /#diary/);
});

test("API registry covers every new/changed Shusthota route method", () => {
  const registry = read("src/lib/contracts/current-api.ts");
  for (const key of ["DELETE /api/wellness", "DELETE /api/diary", "DELETE /api/hydration"]) {
    assert.ok(registry.includes(`"${key}"`), key);
  }
  assert.match(registry, /duplicate: z\.literal\(true\)/);
  const docs = read("docs/architecture/api-contracts.md");
  for (const key of ["DELETE /api/wellness", "DELETE /api/diary", "DELETE /api/hydration"]) {
    assert.ok(docs.includes(key), key);
  }
});

test("chepta layouts: rail and splits stack before columns squeeze", () => {
  const css = read(`${S}shusthota-v6.css`);
  assert.match(css, /@media\(max-width:1280px\)\{\.sv6 \.body\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /\.sv6 #history \.lb-cal-layout\{display:grid;grid-template-columns:minmax\(0,340px\) minmax\(0,1fr\)/);
  assert.match(css, /\.sv6 \.habit \.ck,\.sv6 \.tick \.ck\{width:44px;height:44px/);
});

test("AI guide search never auto-enables; consent stays explicit", () => {
  const calm = read(`${S}CalmSupport.tsx`);
  // Only the explicit "Turn it on and search" button may enable-first.
  assert.equal((calm.match(/runFinder\([^)]*false, true\)/g) ?? []).length, 1);
  assert.match(calm, /Turn it on and search/);
});

test("sentence board primary labels follow Bangla, reminders switch exposes state", () => {
  const aac = read("src/features/adapt/components/AACComposer.tsx");
  assert.match(aac, /bn \? item\.labelBn : item\.labelEn/);
  assert.match(aac, /ছবির দল/);
  assert.match(read(`${S}V6Ui.tsx`), /role="switch" aria-checked=\{on\}/);
  assert.match(read(`${S}WaterHabits.tsx`), /মি\.লি\. আজ/);
});
