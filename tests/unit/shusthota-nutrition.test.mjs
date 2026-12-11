import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";

register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) { if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
const { foodFor, foodTopicsByStage } = await import("../../src/features/shusthota/nutrition.ts");

test("pregnancy: reviewed DGHS balanced-meals passage with familiar Bangladeshi foods, plus iron-folate and food safety", () => {
  const en = foodFor("pregnancy", "en"), bn = foodFor("pregnancy", "bn");
  assert.deepEqual(en.map(i => i.topic), ["balancedMeals", "ironFolate", "foodSafety"]);
  assert.deepEqual(bn.map(i => i.topic), ["balancedMeals", "ironFolate", "foodSafety"]);
  const meals = en[0];
  assert.match(meals.publisher, /Directorate General of Health Services, Bangladesh/);
  for (const food of ["Rice", "lentils", "vegetables", "fruit", "Fish", "eggs"]) assert.ok(meals.text.includes(food), food);
  for (const food of ["ভাত", "ডাল", "শাকসবজি", "ফল", "মাছ", "ডিম"]) assert.ok(bn[0].text.includes(food), food);
  for (const item of [...en, ...bn]) { assert.equal(item.reviewStatus, "approved"); assert.match(item.url, /^https:\/\//); assert.match(item.askHref, /^\/app\/ask\?q=/); }
});

test("stages without reviewed content show nothing rather than invented advice", () => {
  assert.deepEqual(foodFor("before_pregnancy", "en"), []);
  assert.deepEqual(foodFor("after_birth", "en").map(i => i.topic), ["breastfeeding"]);
  assert.deepEqual(Object.keys(foodTopicsByStage).sort(), ["after_birth", "before_pregnancy", "pregnancy"]);
});

test("no diet prescription, calorie deficit, weight-loss target or restriction programme is written", () => {
  const noComments = text => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const src = noComments(readFileSync("src/features/shusthota/nutrition.ts", "utf8") + readFileSync("src/features/shusthota/FoodForYourStage.tsx", "utf8"));
  const shown = [...foodFor("pregnancy", "en"), ...foodFor("after_birth", "en")].map(i => i.text).join(" ");
  for (const bad of [/\bkcal\b/i, /calorie deficit/i, /lose weight/i, /weight.loss/i, /\bdiet plan for you\b(?!, )/i]) {
    assert.equal(bad.test(shown), false, String(bad));
  }
  assert.doesNotMatch(src, /calorie|kcal|weight.?loss|lose weight/i);
});

test("outdoor card: no invented advice; model estimates labelled; hydration and Shonket linked", () => {
  const src = readFileSync("src/features/shusthota/weather/OutdoorConditions.tsx", "utf8");
  assert.match(src, /not a reading of your home or your health/);
  assert.match(src, /href="#hydration-habits"/);
  assert.match(readFileSync("src/features/shusthota/HydrationHabits.tsx", "utf8"), /id="hydration-habits"/);
  assert.doesNotMatch(src, /drink \d|stay indoors|unhealthy|hazardous|dangerous/i);
  const route = readFileSync("src/app/api/outdoor-conditions/route.ts", "utf8");
  assert.match(route, /if \(!result\.success \|\| \(!weather && !air\)\)/);
});
