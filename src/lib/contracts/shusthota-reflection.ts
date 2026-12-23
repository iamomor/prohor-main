import { z } from "zod";
import { reflectionTemplates, syntheticReflectionFacts } from "../../features/shusthota/wellness-reflection";

export const reflectionDemoRequest = z.strictObject({});
const arrangementShape = {
  items: z.array(z.strictObject({
    factId: z.string().max(40),
    templateId: z.enum(reflectionTemplates),
  })).min(1).max(3),
};
const validArrangement = ({ items }: z.infer<z.ZodObject<typeof arrangementShape>>) =>
  new Set(items.map(({ factId }) => factId)).size === items.length &&
  items.every(({ factId, templateId }) =>
    syntheticReflectionFacts.some(fact => fact.id === factId && fact.templateId === templateId));

export const reflectionArrangement = z.strictObject(arrangementShape).refine(validArrangement);
export const reflectionDemoResponse = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("demo"), ...arrangementShape }).refine(validArrangement),
  z.strictObject({ mode: z.enum(["off", "unavailable", "busy", "invalid", "forbidden"]), reason: z.enum(["consent_off", "forbidden", "unavailable", "flag_off", "key_missing", "model_invalid"]).optional() }),
]);
