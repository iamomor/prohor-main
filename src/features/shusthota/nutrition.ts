import { bartaEducationCorpus } from "../barta/education-corpus";
import { educationTopics, type EducationTopic } from "../barta/education-topics";

/**
 * Food guidance by life stage, read only from Barta's approved corpus (same passages, sources and review status).
 * Nothing here is written for Shusthota: no diet, calorie, weight or restriction advice is added.
 * A stage without reviewed passages returns an empty list and the UI says so.
 */
export type FoodStage = "before_pregnancy" | "pregnancy" | "after_birth";

export const foodTopicsByStage: Record<FoodStage, readonly EducationTopic[]> = {
  before_pregnancy: [],
  pregnancy: ["balancedMeals", "ironFolate", "foodSafety"],
  // Maternal eating after birth has no reviewed passage yet; breastfeeding is the reviewed feeding topic.
  after_birth: ["breastfeeding"],
};

export type FoodPassage = {
  topic: EducationTopic;
  question: string;
  text: string;
  publisher: string;
  title: string;
  url: string;
  page: number | null;
  reviewStatus: string;
  reviewDue: string | null;
  askHref: string;
};

export function foodFor(stage: FoodStage, language: "en" | "bn"): FoodPassage[] {
  const sources = new Map(bartaEducationCorpus.sources.map(source => [source.id, source]));
  return foodTopicsByStage[stage].flatMap(topic => {
    const passage = bartaEducationCorpus.passages.find(item => item.topic === topic && item.language === language && item.reviewStatus === "approved");
    const source = passage ? sources.get(passage.sourceId) : undefined;
    if (!passage || !source || source.reviewStatus !== "approved") return [];
    const question = educationTopics[topic][language];
    return [{
      topic, question, text: passage.text,
      publisher: source.publisher, title: source.title, url: source.url,
      page: typeof passage.page === "number" ? passage.page : null,
      reviewStatus: source.reviewStatus, reviewDue: "reviewDue" in source && typeof source.reviewDue === "string" ? source.reviewDue : null,
      askHref: `/app/ask?q=${encodeURIComponent(question)}`,
    }];
  });
}
