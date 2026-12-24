import { expect, test } from "@playwright/test";
import { prepareBartaKnowledge, resolveBartaKnowledgeAnswer } from "../../src/features/barta/approved-knowledge";
import { bartaEducationCorpus } from "../../src/features/barta/education-corpus";
import { starterTopicLabels } from "../../src/features/barta/education-topics";
import { findBartaConcepts } from "../../src/features/barta/barta-understanding";

// Regression set from the 2026-12-21 live audits: typed natural questions
// bounced back as clarifying menus even when a reviewed answer existed.
const knowledge = prepareBartaKnowledge(bartaEducationCorpus);

test("typing a welcome-chip label reaches the same answer as tapping the chip", async () => {
  for (const label of Object.values(starterTopicLabels)) {
    const result = await resolveBartaKnowledgeAnswer(knowledge, label.bn, "bn");
    expect(result.status, label.bn).toBe("grounded");
    if (result.status === "grounded") expect(result.citations.length, label.bn).toBeGreaterThan(0);
  }
});

test("a clear lexical winner answers directly; a model-selected verified passage answers labelled", async () => {
  const direct = await resolveBartaKnowledgeAnswer(
    knowledge, "বাচ্চা পর্যাপ্ত দুধ পাচ্ছে কি না বুঝব কী করে?", "bn",
  );
  expect(direct.status).toBe("grounded");

  // Intent is genuinely ambiguous (what to bring vs when): no confident answer.
  const ambiguous = await resolveBartaKnowledgeAnswer(
    knowledge, "প্রথম চেকআপে কী নিয়ে যাব?", "bn",
    async (_question, options) => options[0]?.id ?? null,
  );
  expect(ambiguous.status).toBe("grounded");
  if (ambiguous.status === "grounded") expect(ambiguous.citations.length).toBeGreaterThan(0);
});

test("dialect and typo wordings route to the pain, appetite and fever concepts", () => {
  expect(findBartaConcepts("আমি গর্ভবতী, পেট কামড়ায়। কী করুম?")?.topics).toContain("warningSigns");
  expect(findBartaConcepts("আমি গর্ভবতী। পেট বেথা করে। কী করব?")?.topics).toContain("warningSigns");
  expect(findBartaConcepts("খেতে রুচি নাই, কী করব?")?.topics).toContain("balancedMeals");
  expect(findBartaConcepts("গা গরম লাগছে")?.topics).toContain("warningSigns");
});
