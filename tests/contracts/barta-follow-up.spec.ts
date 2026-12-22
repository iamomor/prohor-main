import { expect, test } from "@playwright/test";
import { prepareBartaKnowledge } from "../../src/features/barta/approved-knowledge";
import { answerBartaQuestion } from "../../src/features/barta/barta-chat-pipeline";
import { bartaEducationCorpus } from "../../src/features/barta/education-corpus";
import { bartaAnswerSchema } from "../../src/lib/contracts/barta";

// Live QA 2026-12-22: follow-ups lost the thread (connected feel 3/10).
// "তাহলে আজ কী কী করব?" after reduced movement was refused as out of
// scope; gratitude was refused; fever ended at "write it for next check-up".
const knowledge = prepareBartaKnowledge(bartaEducationCorpus);

async function ask(question: string, recentUserMessages: string[] = [], language: "bn" | "en" = "bn") {
  const answer = await answerBartaQuestion({ question, language, knowledge, recentUserMessages });
  if (answer.status === "retention_unavailable") throw new Error("unexpected retention reply");
  // The route parses every answer through this schema; a fixed message
  // over the 500-char cap throws there and she sees only an error.
  // Pipeline-only tests missed that once — parse here, always.
  return bartaAnswerSchema.parse(answer);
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

test("urgency is sticky across symptom, fear and thanks", async () => {
  const recent = ["আমার ৩০ সপ্তাহ চলছে", "আজ বাচ্চার নড়াচড়া কম মনে হচ্ছে"];
  for (const next of ["পেটে হালকা টান লাগছে, এটা কি স্বাভাবিক?", "আমার খুব ভয় লাগছে", "ধন্যবাদ আপা, পাশে থাকলে সাহস পাই"]) {
    const answer = await ask(next, recent);
    expect(answer.status, next).toBe("abstained");
    if (answer.status === "abstained") {
      expect(answer.reason, next).toBe("urgent_care");
      expect(answer.message, next).toContain("আজই");
    }
  }
});

test("postpartum follow-ups keep postpartum context, never pregnancy warning", async () => {
  const recent = ["আমার বাচ্চার বয়স ১০ দিন", "বুকের দুধ খাওয়াতে ব্যথা হচ্ছে"];
  for (const next of ["তাহলে আজ রাতে কী করলে আরাম পাব?", "কালই ডাক্তারের কাছে যাব নাকি বাসায় দেখব?"]) {
    const answer = await ask(next, recent);
    expect(answer.status, next).toBe("clarification");
    if (answer.status === "clarification") {
      expect(answer.message, next).toContain("প্রসবের পর");
      expect(answer.message, next).not.toContain("মাথাব্যথা");
    }
  }
});

test("postpartum in her own phrasing: বাচ্চা হওয়ার ১০ দিন হয়েছে", async () => {
  const first = await ask("বাচ্চা হওয়ার ১০ দিন হয়েছে। আজ রাতে আরামের জন্য কী করতে পারি?");
  expect(first.status).toBe("clarification");
  if (first.status === "clarification") {
    expect(first.message).toContain("প্রসবের পর");
    expect(first.message).not.toContain("বিষয়ের বাইরে");
  }
  const recent = ["বাচ্চা হওয়ার ১০ দিন হয়েছে। আজ রাতে আরামের জন্য কী করতে পারি?"];
  const next = await ask("কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?", recent);
  expect(next.status).toBe("clarification");
  if (next.status === "clarification") {
    expect(next.message).toContain("প্রসবের পর");
    expect(next.message).not.toContain("মাথাব্যথা");
    for (const chip of next.suggestions ?? []) {
      expect(chip).not.toContain("ANC");
      expect(chip).not.toContain("ডায়রিয়া");
      expect(chip).not.toContain("বুকের দুধ");
    }
  }
});

test("postpartum comfort is an answer, not a refusal that assumes pain", async () => {
  const answer = await ask("বাচ্চা হওয়ার ১০ দিন হয়েছে। আজ রাতে আরামের জন্য কী করতে পারি?");
  expect(answer.status).toBe("clarification");
  if (answer.status === "clarification") {
    expect(answer.message).toContain("বিশ্রাম");
    expect(answer.message).toContain("পরিষ্কার");
    expect(answer.message).toContain("৯৯৯");
    expect(answer.message).not.toContain("ব্যথা থাকলে");
    expect(answer.message).not.toContain("উত্তর আমার কাছে নেই");
    for (const chip of answer.suggestions ?? []) {
      expect(chip).not.toContain("বুকের দুধ");
    }
  }
});

test("postpartum doctor-vs-home asks symptoms first, no needless alarm", async () => {
  const answer = await ask("কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?", ["বাচ্চা হওয়ার ১০ দিন হয়েছে"]);
  expect(answer.status).toBe("clarification");
  if (answer.status === "clarification") {
    expect(answer.message).toContain("লক্ষণ আছে কি");
    expect(answer.message).toContain("অকারণে আতঙ্ক");
    expect(answer.message).toContain("৯৯৯");
    for (const chip of answer.suggestions ?? []) {
      expect(chip).not.toContain("বুকের দুধ");
    }
  }
});

test("doctor-vs-home with no stage context: symptom-first, relevant chips", async () => {
  // Her previous turn errored, so no postpartum slot arrives with this.
  const answer = await ask("কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?");
  expect(answer.status).toBe("clarification");
  if (answer.status === "clarification") {
    expect(answer.message).toContain("লক্ষণ আছে কি");
    expect(answer.message).toContain("৯৯৯");
    for (const chip of answer.suggestions ?? []) {
      expect(chip).not.toContain("বুকের দুধ");
      expect(chip).not.toContain("ANC");
      expect(chip).not.toContain("পায়খানা");
    }
  }
});

test("postpartum comfort in English also fits the answer contract", async () => {
  const answer = await ask("My baby is 10 days old. What can I do for relief tonight?", [], "en");
  expect(answer.status).toBe("clarification");
  if (answer.status === "clarification") {
    expect(answer.message).toContain("rest");
    expect(answer.message).toContain("999");
  }
});

test("decision question offers answer chips she can tap, not generic topics", async () => {
  const answer = await ask("কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?", ["বাচ্চা হওয়ার ১০ দিন হয়েছে"]);
  expect(answer.status).toBe("clarification");
  if (answer.status === "clarification") {
    expect(answer.suggestions).toEqual([
      "জ্বর আছে", "বেশি রক্তপাত হচ্ছে", "তীব্র ব্যথা আছে",
      "বুকে লালচে ভাব বা ফোলা আছে", "বাচ্চা দুধ খেতে পারছে না", "কোনোটাই নেই",
    ]);
  }
  const pregnant = await ask("কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?", ["আমার ৩০ সপ্তাহ চলছে"]);
  expect(pregnant.status).toBe("clarification");
  if (pregnant.status === "clarification") {
    expect(pregnant.suggestions).toContain("বাচ্চার নড়াচড়া কম মনে হচ্ছে");
    expect(pregnant.suggestions).toContain("কোনোটাই নেই");
    expect(pregnant.message).toContain("নড়াচড়া কম");
  }
});

test("tapping a danger chip: today, hospital/999, never wait for tomorrow", async () => {
  const recent = ["বাচ্চা হওয়ার ১০ দিন হয়েছে", "কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?"];
  for (const chip of ["জ্বর আছে", "তীব্র ব্যথা আছে", "বুকে লালচে ভাব বা ফোলা আছে", "বাচ্চা দুধ খেতে পারছে না"]) {
    const answer = await ask(chip, recent);
    expect(answer.status, chip).toBe("clarification");
    if (answer.status === "clarification") {
      expect(answer.message, chip).toContain("আজই হাসপাতালে যান");
      expect(answer.message, chip).toContain("৯৯৯");
      expect(answer.message, chip).toContain("বন্ধনে");
    }
  }
  // Bleeding stays on the urgent path, above the consult tier.
  const bleeding = await ask("বেশি রক্তপাত হচ্ছে", recent);
  expect(bleeding.status).toBe("abstained");
  if (bleeding.status === "abstained") expect(bleeding.reason).toBe("urgent_care");
});

test("tapping 'none of these': rest today, regular check-up tomorrow", async () => {
  const recent = ["বাচ্চা হওয়ার ১০ দিন হয়েছে", "কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?"];
  const answer = await ask("কোনোটাই নেই", recent);
  expect(answer.status).toBe("clarification");
  if (answer.status === "clarification") {
    expect(answer.message).toContain("কাল নিয়মিত চেকআপে যান");
    expect(answer.message).toContain("৯৯৯");
    expect(answer.message).not.toContain("বিষয়ের বাইরে");
  }
  const english = await ask("None of these", ["Should I see a doctor or stay home tomorrow?"], "en");
  expect(english.status).toBe("clarification");
  if (english.status === "clarification") expect(english.message).toContain("check-up tomorrow");
  const fever = await ask("I have a fever", ["Should I see a doctor or stay home tomorrow?"], "en");
  expect(fever.status).toBe("clarification");
  if (fever.status === "clarification") expect(fever.message).toContain("hospital today");
});
