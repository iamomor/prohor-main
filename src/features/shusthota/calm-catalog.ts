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

/**
 * The four sample guides a real mother can already start in CalmSupport
 * (draft scripts from FiveMinutes: breathing / rest / sleep / quiet),
 * described for matching. Status is truthful: sample, awaiting review —
 * never clinician-approved, and Gemini must not be presented as having
 * reviewed them.
 *
 * There are currently NO published reviewed calm resources
 * (reviewed-content.ts candidate list is empty), so the calm AI route
 * honestly returns no_match for a real mother instead of calling Gemini
 * over an empty catalog; CalmSupport then falls back to the approved
 * public-education pick and to these labelled sample guides, which she can
 * start immediately. When reviewed guides are published they flow through
 * calmOption() above with no change here.
 */
export type SampleCalmGuide = {
  sampleId: "S1" | "S2" | "S3" | "S4";
  guideId: "breathing" | "sleep" | "rest" | "quiet";
  category: ResourceCategory;
  status: "sample_awaiting_review";
  label: { en: string; bn: string };
};

export const sampleCalmGuides: readonly SampleCalmGuide[] = [
  { sampleId: "S1", guideId: "breathing", category: "breathing", status: "sample_awaiting_review", label: { en: "Sample · awaiting review", bn: "নমুনা · যাচাই বাকি" } },
  { sampleId: "S2", guideId: "sleep", category: "gentle_rest", status: "sample_awaiting_review", label: { en: "Sample · awaiting review", bn: "নমুনা · যাচাই বাকি" } },
  { sampleId: "S3", guideId: "rest", category: "body_awareness", status: "sample_awaiting_review", label: { en: "Sample · awaiting review", bn: "নমুনা · যাচাই বাকি" } },
  { sampleId: "S4", guideId: "quiet", category: "mindful_calm", status: "sample_awaiting_review", label: { en: "Sample · awaiting review", bn: "নমুনা · যাচাই বাকি" } },
];

export function sampleCalmGuideForCategory(category: ResourceCategory): SampleCalmGuide | undefined {
  return sampleCalmGuides.find(guide => guide.category === category);
}
