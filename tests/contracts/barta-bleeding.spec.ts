import { expect, test } from "@playwright/test";
import { getBartaBleedingClarification, getUsualPeriodQuestion } from "../../src/features/barta/bleeding-clarification";
import { educationTopics } from "../../src/features/barta/education-topics";
import { getBartaSafetyResponse } from "../../src/features/barta/safety-gate";

test("a colloquial period question asks the user to clarify pregnancy and birth context", () => {
  for (const question of ["আমার পিরিয়ড চলতেছে আমি কি করবো", "Amar piriyod choltese, ki korbo?", "I'm on my period, what should I do?"]) {
    expect(getBartaBleedingClarification(question, "bn")).toMatchObject({
      status: "clarification", citations: [], suggestions: [
        educationTopics.periodCare.bn, "গর্ভধারণের সম্ভাবনা আছে এবং রক্তপাত হচ্ছে", "প্রসবের পর রক্তপাত হচ্ছে",
      ],
    });
  }
});

test("the bleeding paths distinguish usual symptoms, possible pregnancy and recent birth", () => {
  expect(getBartaBleedingClarification(educationTopics.periodCare.bn, "bn")).toBeUndefined();
  expect(getUsualPeriodQuestion("আমার নিয়মিত মাসিক চলছে কী করব", "bn")).toBe(educationTopics.periodCare.bn);
  expect(getBartaBleedingClarification("My period is late and my pregnancy test is positive", "en")).toBeUndefined();
  expect(getBartaBleedingClarification("গর্ভধারণের সম্ভাবনা আছে এবং রক্তপাত হচ্ছে", "bn")).toMatchObject({
    reason: "urgent_care", citations: [],
  });
  expect(getBartaBleedingClarification("প্রসবের পর রক্তপাত হচ্ছে", "bn")).toMatchObject({
    reason: "outside_education_scope", citations: [],
  });
});

test("routine duration/normality questions are answered, severity still escalates", () => {
  // BQ-0134: a how-long question is information-seeking, not a danger report.
  for (const [question, language] of [
    ["How long is bleeding after delivery?", "en"],
    ["How long can bleeding continue after childbirth?", "en"],
    ["Is bleeding after delivery normal?", "en"],
    ["When should bleeding stop after delivery?", "en"],
    ["How many days is discharge normal after birth?", "en"],
    ["প্রসবের পর কতদিন রক্তপাত স্বাভাবিক?", "bn"],
    ["ডেলিভারির পর রক্তপাত কতদিন থাকে, স্বাভাবিক কি?", "bn"],
    ["deliveryr por kotodin rokto jawa savabik?", "bn"],
    ["How long is fever after delivery normal?", "en"],
    ["How can I monitor my baby's movements?", "en"],
  ] as const) {
    expect(getBartaSafetyResponse(question, language), question).toBeUndefined();
    expect(getBartaBleedingClarification(question, language), question).toBeUndefined();
  }
  // Severity or another danger sign in the same message cancels the guard.
  for (const [question, language] of [
    ["How long is severe bleeding after delivery normal?", "en"],
    ["My bleeding after delivery is heavy, how long will it last?", "en"],
    ["How long is bleeding normal? I soaked a pad in an hour and feel dizzy", "en"],
    ["প্রসবের পর প্রচুর রক্তপাত হচ্ছে, কতদিন স্বাভাবিক?", "bn"],
    ["How long is bleeding normal? My baby is not moving", "en"],
    ["How can I check? My baby is not moving", "en"],
    ["I had severe bleeding during pregnancy", "en"],
    ["severe bleeding", "en"],
  ] as const) {
    expect(getBartaSafetyResponse(question, language), question).toMatchObject({
      status: "abstained", reason: "urgent_care",
    });
  }
});
