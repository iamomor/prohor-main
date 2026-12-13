import { bartaEducationCorpus } from "../barta/education-corpus";
import { educationTopics, type EducationTopic } from "../barta/education-topics";
import type { EducationFocus } from "@/lib/contracts/shusthota-education";

const topics: Record<EducationFocus, readonly EducationTopic[]> = {
  food: ["nutrition", "balancedMeals", "foodSafety", "ironFolate"],
  movement: ["exercise", "everydayWellbeing"],
  gentle_rest: ["pregnancySleep", "everydayWellbeing"],
  breathing: ["everydayWellbeing", "mentalWellbeing"],
  body_awareness: ["pregnancySleep", "everydayWellbeing"],
  mindful_calm: ["mentalWellbeing", "everydayWellbeing"],
};

export function publicEducationOptions(focus: EducationFocus, language: "bn" | "en") {
  return topics[focus].flatMap(topic => {
    const passage = bartaEducationCorpus.passages.find(item => item.topic === topic && item.language === language && item.reviewStatus === "approved");
    const source = passage && bartaEducationCorpus.sources.find(item => item.id === passage.sourceId && item.reviewStatus === "approved");
    return passage && source ? [{ topic, question: educationTopics[topic][language], text: passage.text, source }] : [];
  });
}
