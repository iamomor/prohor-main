// Shusthota weekly recap: counts only, never verdicts or comparisons.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "../../src/features/voice/load-ts.mjs";

const { weeklyRecap } = await loadTs(new URL("../../src/features/shusthota/weekly-recap.ts", import.meta.url));
const verdicts = /good|bad|better|worse|more|less|only|great|well done|should|ভালো|খারাপ|বেশি|কম|মাত্র|উচিত/iu;

test("nothing written means nothing said", () => {
  assert.equal(weeklyRecap({ days: 0, rest: 3, calm: 2 }, "bn"), null);
});

test("counts in her language, no verdict words, no mention of missed days", () => {
  assert.equal(weeklyRecap({ days: 4, rest: 2, calm: 0 }, "bn"), "এই সপ্তাহে আপনি ৪ দিন লিখেছেন। ২ বার বিশ্রামের কথা লিখেছেন।");
  assert.equal(weeklyRecap({ days: 1, rest: 0, calm: 1 }, "en"), "This week you wrote on 1 day. You took time for yourself once.");
  for (const c of [{ days: 1, rest: 1, calm: 1 }, { days: 7, rest: 9, calm: 4 }]) for (const lang of ["bn", "en"]) assert.doesNotMatch(weeklyRecap(c, lang), verdicts);
});
