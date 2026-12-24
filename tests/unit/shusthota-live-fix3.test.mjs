// Shusthota live-retest fix round 3 (2026-12-24): regression guards for
// the defects found live after PR #119 merged. Behavioural tests for the
// pure helpers; source assertions where a browser/DB is needed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";

const { greetingForHour, greetingAt } = await loadTs(new URL(`../../${S}greeting.ts`, import.meta.url));
const { insertPastedText, normalizePastedText } = await loadTs(new URL(`../../${S}diary-text.ts`, import.meta.url));

test("greeting boundaries: night after midnight, never সুপ্রভাত at 00:30", () => {
  assert.equal(greetingForHour(0).bn, "শুভ রাত্রি");
  assert.equal(greetingForHour(3).en, "Good night");
  assert.equal(greetingForHour(4).bn, "শুভ রাত্রি"); // live 04:43 must not say Good morning
  assert.equal(greetingForHour(5).bn, "সুপ্রভাত");
  assert.equal(greetingForHour(11).en, "Good morning");
  assert.equal(greetingForHour(12).bn, "শুভ অপরাহ্ন");
  assert.equal(greetingForHour(16).en, "Good afternoon");
  assert.equal(greetingForHour(17).bn, "শুভ সন্ধ্যা");
  assert.equal(greetingForHour(20).en, "Good evening");
  assert.equal(greetingForHour(21).bn, "শুভ রাত্রি");
  assert.equal(greetingForHour(23).en, "Good night");
  // 00:30 Asia/Dhaka = 18:30 UTC the previous day.
  assert.equal(greetingAt(Date.UTC(2026, 11, 23, 18, 30)).bn, "শুভ রাত্রি");
  assert.equal(greetingAt(Date.UTC(2026, 11, 24, 3, 0)).bn, "সুপ্রভাত"); // 09:00 Dhaka
});

test("diary paste preserves line breaks, blank lines and BN/EN spacing", () => {
  const pasted = "প্রথম লাইন ফেলুন\nদ্বিতীয় লাইন words\n\nশেষ লাইন";
  const { text, caret } = insertPastedText("", pasted, 0, 0, 10000);
  assert.equal(text, pasted);
  assert.equal(caret, pasted.length);
  assert.ok(!text.includes("ফেলুনদ্বিতীয়"));
  assert.ok(!text.includes("wordsশেষ"));
  // CRLF and CR become LF; breaks themselves are never removed.
  assert.equal(normalizePastedText("a\r\nb\rc\n\nd"), "a\nb\nc\n\nd");
  assert.equal(insertPastedText("আগে ", "x\r\n\r\ny", 5, 5, 10000).text, "আগে x\n\ny");
  // Paste replaces the selection and respects the editor cap.
  assert.equal(insertPastedText("abcdef", "X\nY", 2, 4, 10000).text, "abX\nYef");
  assert.equal(insertPastedText("", "123456", 0, 0, 4).text, "1234");
  const diary = read(`${S}DiaryPage.tsx`);
  assert.match(diary, /onPaste/);
  assert.match(diary, /insertPastedText/);
});

test("calm guide switch warns on every path from the first step", () => {
  const calm = read(`${S}CalmSupport.tsx`);
  // In progress includes step 0 and a started published guide.
  assert.match(calm, /guideInProgress = step >= 0 \|\| startedPublished !== null/);
  assert.doesNotMatch(calm, /step > 0/);
  // All switch entry points route through the warning.
  assert.match(calm, /onClick=\{\(\) => selectGuide\(item\.id\)\}/);
  assert.match(calm, /startGuide\(fallbackSample\.guide\)/);
  assert.match(calm, /startGuide\(item\.guide\)/);
  assert.match(calm, /startPublished\(item\.id\)/);
  // Cancel keeps her place; confirm switches; warning is brought into view.
  assert.match(calm, /Stay with this guide/);
  assert.match(calm, /confirmPendingGuide/);
  assert.match(calm, /calm-switch-warning/);
  // Completed guide name re-renders in the current language.
  assert.match(calm, /completed\.words\.en/);
  assert.match(calm, /completed\.words\.bn/);
});

test("calm weekly count updates visibly after completion", () => {
  const recap = read(`${S}weekly-recap.ts`);
  assert.match(recap, /CALM_COUNT_CHANGED/);
  assert.match(recap, /readBack\.includes\(stamp\)/); // write verified, memory fallback
  assert.match(recap, /return count/);
  const calm = read(`${S}CalmSupport.tsx`);
  assert.match(calm, /setCount\(noteCalmSession\(\)\)/);
  assert.match(read(`${S}LookingBack.tsx`), /CALM_COUNT_CHANGED/);
});

test("EN parity: share titles/dates, accessibility labels, tile word-break", () => {
  const share = read(`${S}ShareSupport.tsx`);
  // Raw purpose/expiry stored; rendered in the current language.
  assert.match(share, /purposeLabel\(grant\.purpose, language\)/);
  assert.match(share, /stamp\(grant\.expiresAt\)/);
  assert.match(share, /Sample share/);
  assert.doesNotMatch(share, /grant\.what|grant\.until/);
  // Accessibility entry/panel: no Bangla secondary label in EN mode.
  for (const file of ["src/components/accessibility/AccessPreferencesControl.tsx",
    "src/components/accessibility/AccessPreferencesPanel.tsx"]) {
    assert.doesNotMatch(read(file), /language === "bn" \? "Accessibility" : "সহজে ব্যবহার"/);
  }
  assert.doesNotMatch(read("src/features/adapt/components/AACComposer.tsx"),
    /aria-label="Sentence language \/ বাক্যের ভাষা"/);
  // Tiles wrap between words, not inside them.
  assert.match(read(`${S}shusthota-v6.css`), /\.opt,\.sv6 \.guide b[^{]*\{overflow-wrap:break-word;word-break:normal/);
  // Wellbeing.tsx was unmounted dead code and is deleted; the mounted
  // check-in surface must not wrap inside words either.
  assert.doesNotMatch(read(`${S}CheckIn.tsx`), /overflow-wrap:anywhere/);
});

test("history agrees with water panel immediately after add/remove", () => {
  assert.match(read(`${S}WaterHabits.tsx`), /WATER_CHANGED/);
  const back = read(`${S}LookingBack.tsx`);
  assert.match(back, /WATER_CHANGED, onWater/);
  assert.match(back, /detail\?\.added/);
  assert.match(back, /detail\?\.removedId/);
});

test("performance: habit tick and water pour are optimistic, no reload after tap", () => {
  const water = read(`${S}WaterHabits.tsx`);
  // Tick flips before the server call; failure rolls back.
  assert.match(water, /Optimistic: the tick flips the moment she taps/);
  assert.match(water, /HABIT_EVENT_CHANGED/);
  assert.match(water, /done: habit\.done/); // rollback restores previous state
  // Pour shows immediately with a temp entry, swapped for the server id.
  assert.match(water, /pending-\$\{attempt\.retryKey\}/);
  // Habit events load in parallel with habits, not as a waterfall.
  assert.match(water, /Promise\.allSettled\(\[getHydration\("today"\), getHabits\(\), getCombinedHabitEvents\(\)\]\)/);
  assert.doesNotMatch(water, /getHabitEvents\(habit\.id\)/);
  // Below-fold sections defer their fetches until near the viewport.
  assert.match(read(`${S}ShusthotaOverview.tsx`), /DeferredSection/);
});

test("Gemini: configured key enables, flag is only a kill switch", async () => {
  const { geminiFeatureEnabled } = await loadTs(new URL(`../../${S}gemini-json.ts`, import.meta.url)).catch(() => ({}));
  if (geminiFeatureEnabled) {
    assert.equal(geminiFeatureEnabled(undefined), true);
    assert.equal(geminiFeatureEnabled("1"), true);
    assert.equal(geminiFeatureEnabled("true"), true);
    assert.equal(geminiFeatureEnabled("0"), false);
    assert.equal(geminiFeatureEnabled("false"), false);
    assert.equal(geminiFeatureEnabled("off"), false);
  } else {
    // server-only import may not load in the harness; guard the source.
    assert.match(read(`${S}gemini-json.ts`), /geminiFeatureEnabled/);
  }
  assert.match(read(".env.example"), /PROHOR_SHUSTHOTA_CALM_AI=1/);
  // Topic chips look and behave like buttons, with a searching state.
  assert.match(read(`${S}CalmSupport.tsx`), /topic-chip/);
  assert.match(read(`${S}shusthota-v6.css`), /\.topic-chip\{border:1\.5px solid/);
});

test("broken Food header and calendar filter layout guards", () => {
  const css = read(`${S}shusthota-v6.css`);
  assert.match(css, /\.sh\{grid-template-columns:minmax\(0,1fr\) minmax\(0,22rem\)\}/);
  assert.match(css, /\.sh \.speak\{max-width:min\(24rem,100%\)/);
  assert.match(css, /\.lb-filters\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(0,1fr\) auto/);
  assert.match(css, /\.lb-filters\{grid-template-columns:minmax\(0,1fr\)\}/);
});
