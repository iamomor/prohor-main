import { z } from "zod";
import { planSchema } from "@/features/poth/poth-plan";

export const moduleDraftSchema = z.discriminatedUnion("module", [
  z.strictObject({ module: z.literal("barta"), payload: z.strictObject({ question: z.string().trim().max(1200) }) }),
  z.strictObject({ module: z.literal("poth"), payload: planSchema }),
  z.strictObject({ module: z.literal("shonket"), payload: z.strictObject({ message: z.string().trim().max(1000) }) }),
  z.strictObject({ module: z.literal("bujhi"), payload: z.strictObject({
    label: z.string().max(120), value: z.string().max(40), unit: z.string().max(20), observedOn: z.iso.date(),
  }) }),
]);
export type ModuleDraft = z.infer<typeof moduleDraftSchema>;
