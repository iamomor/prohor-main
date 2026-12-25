// Regression tests: My pregnancy header follows the chosen language (EN screenshot
// showed Bangla heading/Listen/trimester labels). Bangla wording stays unchanged.
// Run: node --test src/features/jibonrekha/pregnancy-header-labels.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  babyArrivesLine, headerListenText, listenLabel, lifelineSegmentLabels,
  nowSuffix, trimesterBarLabels, trimesterName, weeksDaysHeading,
} from "./studio/pregnancy-header-labels.ts";

test("English header: 27 weeks 5 days, Listen, second trimester, about 86 days", () => {
  assert.deepEqual(weeksDaysHeading("en", 27, 5), { weeks: "27 weeks", days: "5 days" });
  assert.equal(listenLabel("en"), "Listen");
  assert.equal(trimesterName("en", 27), "Second trimester");
  const line = babyArrivesLine("en", 86);
  assert.equal(`${trimesterName("en", 27)} · ${line.before}${line.bold}`,
    "Second trimester · baby arrives in about 86 days");
  assert.deepEqual(trimesterBarLabels("en"), ["1st trimester", "2nd trimester", "3rd trimester"]);
  assert.equal(`${trimesterBarLabels("en")[1]}${nowSuffix("en")}`, "2nd trimester · now");
  assert.equal(headerListenText("en", "Pregnancy week 27 + 5 days", 27, 86),
    "Pregnancy week 27 + 5 days. Second trimester. Baby arrives in about 86 days.");
});

test("Bangla header unchanged, with Bengali digits", () => {
  assert.deepEqual(weeksDaysHeading("bn", 27, 5), { weeks: "২৭ সপ্তাহ", days: "৫ দিন" });
  assert.equal(listenLabel("bn"), "শুনুন");
  assert.equal(trimesterName("bn", 27), "দ্বিতীয় ত্রৈমাসিক");
  const line = babyArrivesLine("bn", 86);
  assert.equal(`${trimesterName("bn", 27)} · ${line.before}${line.bold}`,
    "দ্বিতীয় ত্রৈমাসিক · শিশু আসতে আনুমানিক ৮৬ দিন");
  assert.deepEqual(trimesterBarLabels("bn"), ["১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক"]);
  assert.equal(`${trimesterBarLabels("bn")[1]}${nowSuffix("bn")}`, "২য় ত্রৈমাসিক · এখন");
  assert.deepEqual(lifelineSegmentLabels("bn"), ["আগে", "১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক · জন্ম"]);
  assert.equal(headerListenText("bn", "গর্ভকাল ২৭ সপ্তাহ ৫ দিন", 27, 86),
    "গর্ভকাল ২৭ সপ্তাহ ৫ দিন। দ্বিতীয় ত্রৈমাসিক। শিশু আসতে আনুমানিক ৮৬ দিন।");
});

test("trimester boundaries and singular units", () => {
  assert.equal(trimesterName("en", 13), "First trimester");
  assert.equal(trimesterName("en", 14), "Second trimester");
  assert.equal(trimesterName("en", 28), "Third trimester");
  assert.deepEqual(weeksDaysHeading("en", 1, 1), { weeks: "1 week", days: "1 day" });
  assert.equal(babyArrivesLine("en", 1).bold, "1 day");
  assert.deepEqual(lifelineSegmentLabels("en"),
    ["Before", "1st trimester", "2nd trimester", "3rd trimester · birth"]);
});
