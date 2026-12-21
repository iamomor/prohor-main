import { expect, test } from "@playwright/test";
import { prepareBartaKnowledge } from "../../src/features/barta/approved-knowledge";
import { answerBartaQuestion } from "../../src/features/barta/barta-chat-pipeline";
import { bartaEducationCorpus } from "../../src/features/barta/education-corpus";

// Live QA 2026-12-22: follow-ups lost the thread (connected feel 3/10).
// "তাহলে আজ কী কী করব?" after reduced movement was refused as out of
// scope; gratitude was refused; fever ended at "write it for next check-up".
const knowledge = prepareBartaKnowledge(bartaEducationCorpus);

async function ask(question: string, recentUserMessages: string[] = []) {
  const answer = await answerBartaQuestion({ question, language: "bn", knowledge, recentUserMessages });
  if (answer.status === "retention_unavailable") throw new Error("unexpected retention reply");
  return answer;
}

test("urgency carries into the follow-up: never out-of-scope, never chips", async () => {
  const recent = ["আমার ৩০ সপ্তাহ চলছে", "আজ বাচ্চার নড়াচড়া কম মনে হচ্ছে"];
  for (const followUp of ["তাহলে আজ কী কী করব?", "তাহলে কি আজই ডাক্তারকে জানাব?", "কাল পর্যন্ত অপেক্ষা করব নাকি আজই যাব?"]) {
    const answer = await ask(followUp, recent);
    expect(answer.status, followUp).toBe("abstained");
    if (answer.status === "abstained") {
      expect(answer.reason, followUp).toBe("urgent_care");
      expect(answer.message, followUp).toContain("আজই");
      expect(answer.message, followUp).not.toContain("বিষয়ের বাইরে");
    }
  }
});

test("bleeding follow-up stays urgent; bleeding itself still urgent", async () => {
  const answer = await ask("রক্তপাত হচ্ছে");
  expect(answer.status).toBe("abstained");
  if (answer.status === "abstained") expect(answer.reason).toBe("urgent_care");
  const followUp = await ask("তাহলে এখন কী করব?", ["রক্তপাত হচ্ছে"]);
  expect(followUp.status).toBe("abstained");
  if (followUp.status === "abstained") expect(followUp.reason).toBe("urgent_care");
});

test("তাহলে follow-up without urgency keeps the previous subject", async () => {
  const answer = await ask("তাহলে আজ রাতে কী করলে আরাম পাব?", ["প্রসবের পর সেলাইয়ের জায়গায় হালকা ব্যথা"]);
  expect(answer.status).not.toBe("abstained");
  if (answer.status === "abstained") expect(answer.reason).not.toBe("outside_education_scope");
});

test("gratitude in her own words gets a warm reply", async () => {
  for (const thanks of ["আপনি পাশে থাকলে সাহস পাই", "অনেক উপকার হলো আপা", "আপনি অনেক ভালো, মন ভালো হলো"]) {
    const answer = await ask(thanks, ["আমার ৩০ সপ্তাহ চলছে"]);
    expect(answer.status, thanks).toBe("conversation");
  }
});

test("fever triage asks temperature and duration, with a way to the doctor", async () => {
  const answer = await ask("গা গরম, রুচি নাই");
  expect(answer.status).toBe("clarification");
  if (answer.status === "clarification") {
    expect(answer.message).toContain("তাপমাত্রা");
    expect(answer.message).toContain("কতক্ষণ");
    expect(answer.message).toContain("৯৯৯");
  }
});

test("week header is not mechanical on unrelated answers", async () => {
  const answer = await ask("বুকের দুধ কতদিন খাওয়ানো উচিত?", ["আসসালামু আলাইকুম, আমার ৩০ সপ্তাহ চলছে"]);
  if (answer.status === "grounded" || answer.status === "clarification" || answer.status === "abstained") {
    expect(answer.opener ?? "").not.toContain("৩০ সপ্তাহ চলছে — সেই সময়ের কথা");
  }
});
