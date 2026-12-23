import { z } from "zod";
import { idSchema, languageSchema, timestampSchema } from "./common";

const outdoorFacts = ["current_temperature", "today_peak", "us_aqi", "pm25"] as const;
const fact = z.enum(outdoorFacts);
export const outdoorExplanationRequest = z.strictObject({
  language: languageSchema,
  facts: z.array(fact).min(1).max(outdoorFacts.length).refine(ids => new Set(ids).size === ids.length),
  demo: z.literal(true).optional(),
});
export type OutdoorFact = z.infer<typeof fact>;
export const outdoorExplanationSelection = z.strictObject({ templateId: z.union([idSchema, z.literal("no_match")]) });
export const outdoorHighlightSelection = z.strictObject({ fact: z.union([fact, z.literal("no_match")]) });
export const outdoorExplanationResponse = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("selected"), templateId: idSchema }),
  z.strictObject({ mode: z.literal("highlight"), fact }),
  z.strictObject({ mode: z.enum(["off", "no_match", "unavailable", "invalid", "forbidden", "busy"]),
    // Distinct, truthful cause: her consent is off, the server AI switch is
    // off, or the request was refused for another reason. Never conflated.
    reason: z.enum(["consent_off", "forbidden", "unavailable", "flag_off", "key_missing", "model_invalid"]).optional() }),
]);

const outdoorTemplate = z.strictObject({
  id: idSchema, language: languageSchema, fact,
  text: z.string().trim().min(1).max(1000),
  sourceReference: z.string().trim().min(1).max(500),
  review: z.strictObject({ status: z.literal("approved"), reviewerId: idSchema, reviewedAt: timestampSchema }),
  publicationStatus: z.literal("published"),
});

// Only owner-approved public explanations belong here. Raw provider data works with an empty catalogue.
const candidates: readonly unknown[] = [];

export function publishedOutdoorTemplates(input: z.infer<typeof outdoorExplanationRequest>) {
  return candidates.flatMap(candidate => {
    const parsed = outdoorTemplate.safeParse(candidate);
    return parsed.success && parsed.data.language === input.language && input.facts.includes(parsed.data.fact) ? [parsed.data] : [];
  }).slice(0, 20);
}
