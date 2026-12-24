// Final-front regression ledger: false-OFF gates, share truthfulness,
// calm finder races, diary/water/food honesty, AAC custom-edit state,
// privacy marking, anchors, .ics, and dead-code deletion.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));

const S = "src/features/shusthota/";
const read = (path) => readFileSync(path, "utf8");
const { busyWaitWords, deviceDateWords } = await import("../../src/features/shusthota/format.ts");
const { reflectionFacts } = await import("../../src/features/shusthota/wellness-reflection.ts");

test("P2-13/P2-11 helpers: actual busy wait and actual device date", () => {
  assert.match(busyWaitWords(5).en, /5 seconds/);
  assert.match(busyWaitWords(121).en, /3 minutes/);
  assert.doesNotMatch(busyWaitWords(121).en, /hour/);
  assert.match(busyWaitWords(3600).en, /1 hour/);
  assert.match(busyWaitWords(undefined).en, /Wait a little/);
  const now = Date.parse("2026-12-24T10:00:00+06:00");
  assert.equal(deviceDateWords("2026-12-24", "en", now).en, "Today");
  assert.equal(deviceDateWords("2026-12-23", "en", now).en, "Yesterday");
  assert.match(deviceDateWords("2026-12-20", "en", now).en, /20 December 2026/);
  assert.match(deviceDateWords("2026-12-20", "bn", now).bn, /[০-৯]/u);
});

test("P3 reflection denominator is days answered, not the window", () => {
  const facts = reflectionFacts({
    window: 7,
    wellbeing: { entries: 5, days: 5, limited: false,
      mood: { comfortable: 3, mixed: 2, difficult: 0, prefer_not_to_say: 0 },
      energy: { low: 1, medium: 3, high: 1, prefer_not_to_say: 0 } },
    hydration: null,
  }, ["mood", "energy", "water"]);
  assert.ok(facts.length > 0);
  for (const fact of facts) assert.equal(fact.denominator, 5, fact.id);
});

test("P1-1 false-OFF: four surfaces gate on consentLoaded with loading copy", () => {
  for (const file of [`${S}weather/OutsideToday.tsx`, `${S}voice/MicButton.tsx`,
    `${S}PublicEducationPick.tsx`, `${S}voice/SpeakButton.tsx`]) {
    const src = read(file);
    assert.match(src, /consentLoaded/, file);
    assert.match(src, /Loading your (AI|voice) choice/, file);
  }
  assert.doesNotMatch(read(`${S}voice/MicButton.tsx`), /\{!voiceOn && supported/);
  assert.match(read(`${S}PublicEducationPick.tsx`), /loading_choice/);
});

test("P1-2/P2-6/P2-7 share: care-failed disables bulk stop, server list is truth, errors do not overclaim", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /careFailed/);
  assert.match(share, /if \(careFailed \|\| stoppingAll/);
  assert.match(share, /disabled=\{careFailed\}/);
  assert.match(share, /justSharedId/);
  assert.match(share, /Date\.parse\(grant\.expiresAt\) > nowMs/);
  assert.match(share, /onShares\?\.\(loading \|\| consentsFailed \? null : activeShareCount\)/);
  assert.doesNotMatch(share, /Nothing was shared/);
  assert.match(share, /may or may not have been created/);
  assert.doesNotMatch(share, /"verified"/);
  assert.match(share, /connected in Bondhon/);
  // single stop asks first
  assert.match(share, /confirmStopId/);
  assert.match(share, /Yes, stop it/);
});

test("P2-18 ics: VALARM, today when future, localized", () => {
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /BEGIN:VALARM/);
  assert.match(share, /TRIGGER:PT0M/);
  assert.match(share, /if \(start\.getTime\(\) <= now\.getTime\(\)\) start\.setDate/);
  assert.match(share, /নিজের জন্য শান্ত মুহূর্ত/);
  assert.match(share, /icsFile\(icsTime, icsFrequency, language\)/);
});

test("P1-3/P2-12/P2-13 calm: clear on abort, race token, count on finish, stop resets", () => {
  const calm = read(`${S}CalmSupport.tsx`);
  assert.match(calm, /finderSeq/);
  assert.match(calm, /current\?\.kind === "loading" \? null/);
  assert.match(calm, /busyWaitWords\(result\.retryAfter\)/);
  assert.doesNotMatch(calm, /retryAfter \/ 3600/);
  assert.match(calm, /function stopGuide\(\)/);
  assert.match(calm, /Stopping does not count/);
  const five = read(`${S}FiveMinutes.tsx`);
  assert.doesNotMatch(five, /setOpen\(c\.id\); noteCalmSession/);
  assert.match(five, /noteCalmSession\(\); setDone\(chosen\.label\)/);
});

test("P1-4 hot-day samples copy is truthful", () => {
  const outside = read(`${S}weather/OutsideToday.tsx`);
  assert.match(outside, /Samples shown now · awaiting approval/);
  assert.doesNotMatch(outside, /would appear only after a midwife approves/);
});

test("P1-5/P2-10 diary: user-namespaced draft, offset shrinks after delete, no dev label", () => {
  const diary = read(`${S}DiaryPage.tsx`);
  assert.match(diary, /deviceKey\(DRAFT_KEY\)/);
  assert.match(diary, /removeItem\(DRAFT_KEY\)/);
  assert.doesNotMatch(diary, /localStorage\.(getItem|setItem)\(DRAFT_KEY/);
  assert.match(diary, /serverOffset\.current = Math\.max\(0, serverOffset\.current - 1\)/);
  assert.doesNotMatch(diary, /needs clinical sign-off/);
  assert.match(diary, /data-private/);
});

test("P2-8/P2-9/P2-11 food chips, water total, sleep/steps dates", () => {
  const food = read(`${S}FoodMovement.tsx`);
  assert.match(food, /disabled=\{!loaded \|\| busy\}/);
  assert.match(food, /loadFailed/);
  assert.match(food, /deviceDateWords\(steps\.date/);
  const water = read(`${S}WaterHabits.tsx`);
  assert.doesNotMatch(water, /setEntries\(list => \(list\.some\(item => item\.id === tempId\)[^\n]*\n\s*setWaterLoaded\(true\)/);
  assert.match(water, /identical\.has/);
  assert.match(water, /aria-busy=\{habit\.busy/);
  assert.match(read(`${S}CheckIn.tsx`), /deviceDateWords\(sleep\.date/);
  assert.doesNotMatch(read(`${S}CheckIn.tsx`), /Sleep last night/);
  assert.match(read(`${S}ShusthotaRail.tsx`), /deviceDateWords\(sleep\.date/);
});

test("P2-14 AAC custom-edit: warn, undo preserves custom, clear custom-only, no repeat insert", () => {
  const aac = read("src/features/adapt/components/AACComposer.tsx");
  assert.match(aac, /customStale/);
  assert.match(aac, /previous\.customText/);
  assert.match(aac, /selected\.length === 0 && !customText/);
  assert.match(aac, /insertedText/);
  assert.match(aac, /finalText === insertedText/);
});

test("P2-15/P2-16/P2-17 privacy, anchors, timeline cap", () => {
  assert.match(read("src/components/accessibility/ModuleCommunication.tsx"), /element\.closest\("\[data-private\]"\)/);
  assert.match(read(`${S}CheckIn.tsx`), /data-private value=\{rest\}/);
  assert.match(read(`${S}LookingBack.tsx`), /lb-day-detail" data-private/);
  const overview = read(`${S}ShusthotaOverview.tsx`);
  assert.match(overview, /anchorId="share"/);
  assert.doesNotMatch(overview, /shusthota-anchors/); // UI restore 85e9222: no added top pills
  assert.match(read(`${S}shusthota-v6.css`), /scroll-margin-top:96px/);
  const back = read(`${S}LookingBack.tsx`);
  assert.match(back, /timelineShown/);
  assert.match(back, /filtered\.slice\(0, timelineShown\)/);
  assert.match(back, /Show more entries/);
});

test("P3 speak cross-instance, greeting refresh, tap targets, paper theme", () => {
  assert.match(read(`${S}voice/SpeakButton.tsx`), /activeSpeaker/);
  assert.match(read(`${S}ShusthotaOverview.tsx`), /setInterval\(tick, 60_000\)/);
  const css = read(`${S}shusthota-v6.css`);
  assert.doesNotMatch(css, /\.paper\{background:#fffdf6/);
  assert.match(css, /\.paper\{background:var\(--sf\)/);
  for (const file of [`${S}CalmSupport.tsx`, `${S}FoodMovement.tsx`, `${S}weather/OutsideToday.tsx`]) {
    assert.doesNotMatch(read(file), /minHeight: (24|28|32)\b/, file);
  }
});

test("all components kept, mounted surfaces remain", () => {
  for (const name of ["ActivityCheckIn", "ActivityPlans", "ActivityPreferences", "EnergyCheckIn",
    "MoodCheckIn", "PrivateDiary", "ProviderWellnessSharing", "RelaxationResources",
    "RestSleepCheckIn", "WellnessTrendSummary", "FoodForYourStage", "HydrationHabits",
    "RemindersGuide", "ShusthotaHistory", "Wellbeing"]) {
    assert.equal(existsSync(`${S}${name}.tsx`), true, name);
  }
  for (const name of ["CalmSupport", "CheckIn", "DiaryPage", "FoodMovement", "LookingBack",
    "ShareSupport", "WaterHabits", "ShusthotaOverview", "FiveMinutes"]) {
    assert.equal(existsSync(`${S}${name}.tsx`), true, name);
  }
});

test("live H1/H2/M14 finder single source, reminder feedback, real AI toggles", () => {
  const calm = read(`${S}CalmSupport.tsx`);
  assert.match(calm, /AI search: On — turn off/);
  assert.match(calm, /aria-pressed=\{finderOn\}/);
  assert.match(calm, /result\?\.kind === "off" && !finderOn/);
  assert.match(calm, /disabled=\{searching \|\| !ai\.consentLoaded\}/);
  const share = read(`${S}ShareSupport.tsx`);
  assert.match(share, /browserSupported/);
  assert.match(share, /setBrowserNote\("off"\)/);
  assert.match(share, /Asking the browser for permission/);
  assert.match(read(`${S}PublicEducationPick.tsx`), /aria-pressed=\{ai\.consentLoaded \? ai\.enabled\.stage/);
});

test("live H3/H5/H6/H10/M2/M7 loading, contrast, diary text, rail, numerals, greeting", async () => {
  const css = read(`${S}shusthota-v6.css`);
  assert.match(css, /\.wx b[^{]*\{color:var\(--tx\)\}/);
  assert.match(css, /\.paper textarea\{color:var\(--tx\)/);
  assert.match(css, /\.gl b\{min-width:0;overflow:visible/);
  assert.match(read(`${S}format.ts`), /bn-BD-u-nu-beng/);
  const { greetingAt } = await import("../../src/features/shusthota/greeting.ts");
  assert.equal(greetingAt(Date.parse("2026-12-24T04:43:00+06:00")).en, "Good night");
  assert.equal(greetingAt(Date.parse("2026-12-24T05:00:00+06:00")).en, "Good morning");
  assert.equal(greetingAt(Date.parse("2026-12-24T04:43:00Z")).en, "Good morning"); // 10:43 Dhaka
});

test("live H8/M5/M6/M11 week dedupe, board EN leaks, range swap, habit order", () => {
  assert.match(read(`${S}LookingBack.tsx`), /row\.id === added\.id/); // identical pours both count; dedupe by row id only
  assert.match(read(`${S}LookingBack.tsx`), /swap the dates/);
  const aac = read("src/features/adapt/components/AACComposer.tsx");
  assert.doesNotMatch(aac, /<small lang="en">\{cat\.labelEn\}/);
  assert.doesNotMatch(aac, /<small lang="en">\{item\.labelEn\}/);
  assert.match(aac, /flex flex-wrap gap-1\.5 rounded-card/);
  assert.match(read(`${S}WaterHabits.tsx`), /Date\.parse\(a\.created_at\) - Date\.parse\(b\.created_at\)/);
});
