import { bartaEducationCorpus } from "../barta/education-corpus";
import { educationTopics, type EducationTopic } from "../barta/education-topics";
import type { EducationFocus } from "@/lib/contracts/shusthota-education";

/**
 * Reviewed public-education topics per focus, best fit first.
 *
 * Finder focuses list only topics that directly match the chip/words she
 * chose. The generic everydayWellbeing topic used to sit in every finder
 * list, so শ্বাস (breathing) landed on a WHO mental-health passage and
 * back pain on generic wellbeing — on neither topic. It stays available
 * where it is the actual subject (movement stage pick, Barta), but it is
 * no longer filler for a specific finder search.
 *
 * "breathing" deliberately has no topic: no reviewed breathing passage
 * exists in the catalog yet, so the finder honestly falls back to the
 * labelled sample breathing guide she can start, instead of dressing up
 * an unrelated mental-health passage as a breathing result. Add a topic
 * here only when a reviewed breathing passage is published.
 */
const topics: Record<EducationFocus, readonly EducationTopic[]> = {
  food: ["nutrition", "balancedMeals", "foodSafety", "ironFolate"],
  movement: ["exercise", "everydayWellbeing"],
  gentle_rest: ["pregnancySleep"],
  breathing: [],
  body_awareness: ["pregnancySleep"],
  back_pain: ["pregnancyBackache"],
  mindful_calm: ["mentalWellbeing"],
};

/** Plain topic tags sent with the pick prompt so the model matches by
 *  subject, constrained to these catalog ids, or returns no_match. */
const topicTags: Partial<Record<EducationTopic, readonly string[]>> = {
  pregnancySleep: ["sleep", "rest", "tiredness", "ঘুম", "বিশ্রাম"],
  pregnancyBackache: ["back pain", "backache", "পিঠব্যথা", "কোমরব্যথা"],
  mentalWellbeing: ["feeling low", "emotional wellbeing", "মন খারাপ"],
  everydayWellbeing: ["everyday support", "general wellbeing"],
  exercise: ["movement", "exercise"],
  nutrition: ["food", "nutrition"],
  balancedMeals: ["food", "balanced meals"],
  foodSafety: ["food safety"],
  ironFolate: ["iron", "folic acid"],
};

export function publicEducationOptions(focus: EducationFocus, language: "bn" | "en") {
  return topics[focus].flatMap(topic => {
    const passage = bartaEducationCorpus.passages.find(item => item.topic === topic && item.language === language && item.reviewStatus === "approved");
    const source = passage && bartaEducationCorpus.sources.find(item => item.id === passage.sourceId && item.reviewStatus === "approved");
    return passage && source ? [{ topic, question: educationTopics[topic][language], text: passage.text, source, tags: topicTags[topic] ?? [] }] : [];
  });
}
