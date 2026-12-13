import type { CalmPreference } from "@/lib/contracts/shusthota-calm";
import type { ReviewedResource, ResourceCategory } from "./reviewed-content";

type CalmOption = {
  id: string;
  language: "en" | "bn";
  category: ResourceCategory;
  formats: readonly CalmPreference[];
};

export function calmOption(resource: ReviewedResource): CalmOption {
  const formats: CalmPreference[] = ["quiet_reading"];
  if (resource.audio) formats.push("audio", "visual_captions");
  if (resource.category === "gentle_rest") formats.push("gentle_rest");
  if (resource.shortForm) formats.push("short_moment");
  return { id: resource.id, language: resource.language, category: resource.category, formats };
}

// Classification fixtures only. No guide text, reviewer, provenance, or playable media.
export const syntheticCalmOptions: readonly CalmOption[] = [
  { id: "ca100000-0000-4000-8000-000000000001", language: "en", category: "mindful_calm", formats: ["quiet_reading", "short_moment"] },
  { id: "ca100000-0000-4000-8000-000000000002", language: "en", category: "gentle_rest", formats: ["quiet_reading", "audio", "gentle_rest", "visual_captions"] },
  { id: "ca100000-0000-4000-8000-000000000003", language: "bn", category: "mindful_calm", formats: ["quiet_reading", "short_moment"] },
  { id: "ca100000-0000-4000-8000-000000000004", language: "bn", category: "gentle_rest", formats: ["quiet_reading", "audio", "gentle_rest", "visual_captions"] },
];

export function eligibleCalmOptions(options: readonly CalmOption[], language: CalmOption["language"], preference: CalmPreference, category?: ResourceCategory) {
  return options.filter(option => option.language === language && option.formats.includes(preference) && (!category || option.category === category)).slice(0, 30);
}
