// Shusthota AI finder fix round (2026-12-24): rate limit after 3 chip
// searches, false-OFF flash on finder reload, off-topic picks
// (শ্বাস→mental health, back pain→generic), "চালু আছে" badge beside OFF
// switches, and a clear searching state.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";

register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
const { publicEducationOptions } = await import("../../src/features/shusthota/public-education.ts");

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const S = "src/features/shusthota/";

// Exercise the shipped on-device matcher exactly as written in CalmSupport.
const calm = read(`${S}CalmSupport.tsx`);
const matcherSource = calm
  .slice(calm.indexOf("const matchers"), calm.indexOf("const topics"))
  .replace(": Matcher[]", "")
  .replace("(query: string): FinderMatch[]", "(query)");
const rankedMatches = new Function(`${matcherSource}; return rankedMatches;`)();
const topFocus = (q) => rankedMatches(q)[0]?.focus;

test("relevance: typed words reach the on-topic focus (BN/Banglish/EN)", () => {
  assert.equal(topFocus("ঘুম আসছে না"), "gentle_rest");
  assert.equal(topFocus("ghum asche na"), "gentle_rest");
  assert.equal(topFocus("I cannot sleep"), "gentle_rest");
  assert.equal(topFocus("শ্বাস"), "breathing");
  assert.equal(topFocus("I feel restless"), "breathing");
  assert.equal(topFocus("osthir lagche"), "breathing");
  assert.equal(topFocus("back pain"), "back_pain");
  assert.equal(topFocus("pain in my back"), "back_pain");
  assert.equal(topFocus("পিঠব্যথা"), "back_pain");
  assert.equal(topFocus("kamar betha"), "back_pain");
  assert.equal(topFocus("শরীরের বিশ্রাম"), "body_awareness");
  assert.equal(topFocus("khub klanto"), "body_awareness");
  assert.equal(topFocus("মন খারাপ"), "mindful_calm");
  assert.equal(topFocus("mon kharap"), "mindful_calm");
  // Generic pain has no honest reviewed topic: sample guide, no AI call.
  assert.equal(topFocus("betha"), null);
  assert.equal(rankedMatches("feedback painting").length, 0);
});

test("relevance: finder catalog lists only directly matching reviewed topics", () => {
  for (const lang of ["bn", "en"]) {
    assert.deepEqual(publicEducationOptions("gentle_rest", lang).map(o => o.topic), ["pregnancySleep"]);
    assert.deepEqual(publicEducationOptions("body_awareness", lang).map(o => o.topic), ["pregnancySleep"]);
    assert.deepEqual(publicEducationOptions("back_pain", lang).map(o => o.topic), ["pregnancyBackache"]);
    assert.deepEqual(publicEducationOptions("mindful_calm", lang).map(o => o.topic), ["mentalWellbeing"]);
    // No reviewed breathing passage yet: empty, so the sample breathing
    // guide is the result instead of a mental-health substitute.
    assert.deepEqual(publicEducationOptions("breathing", lang), []);
    for (const focus of ["gentle_rest", "body_awareness", "back_pain", "mindful_calm"]) {
      for (const option of publicEducationOptions(focus, lang)) {
        assert.ok(option.tags.length > 0, `${focus} tags`);
        assert.ok(!option.topic.includes("everydayWellbeing"));
      }
    }
  }
  // Empty-catalog focus never spends a rate-limited AI call.
  assert.match(read(`${S}PublicEducationPick.tsx`), /publicEducationOptions\(focus, language\)\.length === 0/);
  // Prompt is constrained to catalog ids and direct tag matches.
  const route = read("src/app/api/ai/shusthota-education/route.ts");
  assert.match(route, /tags directly match/);
  assert.match(route, /enum: \["no_match", \.\.\.options\.map/);
  assert.match(read("src/lib/contracts/shusthota-education.ts"), /"back_pain"/);
});

test("rate limit: chip exploration fits, daily sanity cap protects quota", () => {
  const limits = read(`${S}server-limits.ts`);
  const finder = limits.match(/FINDER_RATE_LIMIT = \{([^}]+)\}/)[1];
  const value = (name) => Number(finder.match(new RegExp(`${name}: (\\d+)`))[1]);
  // Four chips + retries + typed variants in a minute, demo account too
  // (the old education demo bucket of 3 blocked the fourth chip).
  assert.ok(value("demoPerMinute") >= 12, "demo per-minute");
  assert.ok(value("motherPerMinute") >= 20, "mother per-minute");
  assert.ok(value("motherPerDay") >= 60 && value("motherPerDay") <= 200, "mother daily sanity");
  assert.ok(value("demoPerDay") >= 40 && value("demoPerDay") <= 120, "demo daily sanity");
  for (const route of ["src/app/api/ai/shusthota-education/route.ts", "src/app/api/ai/shusthota-calm/route.ts"]) {
    const source = read(route);
    assert.match(source, /FINDER_RATE_LIMIT/, route);
    assert.match(source, /RATE_LIMIT_DAY_MS/, route);
    assert.doesNotMatch(source, /max: demoBucket \? [34] :/, route);
    // Validated picks are cached server-side (category+language only),
    // so repeats neither burn Gemini quota nor count against her limit;
    // consent is still checked first via aiRouteAccess.
    assert.match(source, /pickCache/, route);
    assert.ok(source.indexOf("aiRouteAccess") < source.indexOf("pickCache.get"), route);
    assert.match(source, /Retry-After/, route);
  }
  // Truthful busy copy: wait derived from Retry-After, with a retry action.
  assert.match(calm, /result\.retryAfter/);
  assert.match(calm, /Try again/);
  assert.match(calm, /আবার চেষ্টা করুন/);
});

test("finder never shows false OFF while consent is loading", () => {
  assert.match(calm, /const finderOn = ai\.consentLoaded && ai\.enabled\.finder/);
  assert.match(calm, /Loading your AI choice/);
  assert.match(calm, /ai\.consentLoaded && !ai\.enabled\.finder && <p/);
  assert.match(calm, /waitForAiConsentLoaded/);
  assert.doesNotMatch(calm, /\{!ai\.enabled\.finder &&/);
  assert.match(read(`${S}ai-demo-store.ts`), /export async function waitForAiConsentLoaded/);
});

test("badge: Available/ঐচ্ছিক beside switches, never চালু আছে; locked rows bare", () => {
  const v6 = read(`${S}V6Ui.tsx`);
  assert.match(v6, /working: \{ en: "Available", bn: "ঐচ্ছিক" \}/);
  assert.doesNotMatch(v6, /bn: "চালু আছে"/);
  assert.match(read(`${S}AiSettings.tsx`), /!row\.locked && <> <StatusLabel/);
  assert.match(read(`${S}AiSettings.tsx`), /built and available to turn on/);
});

test("searching state is clear on Find, chips and try-words", () => {
  assert.match(calm, /const searching = result\?\.\kind === "loading"/);
  assert.match(calm, /disabled=\{searching \|\| !ai\.consentLoaded\} aria-busy=\{searching \|\| undefined\} aria-describedby=/);
  assert.match(calm, /aria-busy=\{searching \|\| undefined\}/);
  assert.match(calm, /Looking for a guide…/);
});
