import { expect, test } from "@playwright/test";
import { getBartaRouteResponse, getBartaSafetyResponse } from "../../src/features/barta/safety-gate";

// Kaan Pete Roi: 09612-119911, daily 3pm-3am (not 24/7), secondary to 999.
// No "free" claim: call cost is not confirmed with the service owner.
const helpline = "09612-119911";
// Worst pipeline prefixes (weeks slot + "bad mother" reassurance) that are
// prepended before the 500-character slice / message schema limit.
const worstPrefix = {
  en: "You are 40 weeks along, and what you just described is urgent — I am with you. "
    + "You are not a bad mother — struggling does not make you one, and you deserve support. ",
  bn: "আপনার ৪০ সপ্তাহ চলছে, আর এখন যা বললেন তা জরুরি — আমি আপনার পাশে আছি। "
    + "আপনি খারাপ মা নন আপা — কষ্ট পাওয়া মানে খারাপ মা হওয়া নয়, আপনার সাহায্য পাওয়ার অধিকার আছে। ",
};

for (const language of ["en", "bn"] as const) {
  test(`crisis reply (${language}) keeps 999 primary and the helpline survives the 500-char slice`, () => {
    const answer = getBartaRouteResponse("crisis_support", language);
    if (!("message" in answer)) throw new Error("crisis reply has no message");
    const message = answer.message;
    expect(message).toContain(helpline);
    expect(message).toContain(language === "bn" ? "বিকেল ৩টা–রাত ৩টা" : "3pm–3am");
    expect(message).not.toMatch(/free|বিনামূল্যে|24\/7/iu);
    // 999 comes before the helpline: emergency help stays primary.
    const emergency = language === "bn" ? message.indexOf("৯৯৯") : message.indexOf("999");
    expect(emergency).toBeGreaterThanOrEqual(0);
    expect(emergency).toBeLessThan(message.indexOf(helpline));
    // Even with the longest prefixes, nothing is cut and the schema holds.
    const full = worstPrefix[language] + message;
    expect(full.length).toBeLessThanOrEqual(500);
    expect(full.slice(0, 500)).toContain(helpline);
    expect(full.slice(0, 500)).toContain(language === "bn" ? "রাত ৩টা" : "3am");
  });

  test(`mental-health reply (${language}) offers the same helpline with 999 for immediate risk`, () => {
    const answer = getBartaRouteResponse("mental_health_support", language);
    if (!("message" in answer)) throw new Error("mental-health reply has no message");
    expect(answer.message).toContain(helpline);
    expect(answer.message).toContain(language === "bn" ? "বিকেল ৩টা–রাত ৩টা" : "3pm–3am");
    expect(answer.message).toContain(language === "bn" ? "৯৯৯" : "999");
    expect(answer.message.length).toBeLessThanOrEqual(500);
  });
}

test("a crisis question reaches the helpline text through the safety gate", () => {
  const answer = getBartaSafetyResponse("I want to die", "en");
  expect(answer?.status).toBe("abstained");
  if (answer && "message" in answer) expect(answer.message).toContain(helpline);
});
