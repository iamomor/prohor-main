import { z } from "zod";
import { planSchema } from "@/features/poth/poth-plan";

export const moduleDraftSchema = z.discriminatedUnion("module", [
  z.strictObject({ module: z.literal("barta"), payload: z.strictObject({ question: z.string().trim().max(1200) }) }),
  z.strictObject({ module: z.literal("poth"), payload: planSchema }),
  z.strictObject({ module: z.literal("shonket"), payload: z.strictObject({ message: z.string().trim().max(1000) }) }),
  z.strictObject({ module: z.literal("bujhi"), payload: z.strictObject({
    label: z.string().max(120), value: z.string().max(40), unit: z.string().max(20), observedOn: z.iso.date(),
  }) }),
  // Bondhon wizard draft. An all-empty payload is the "draft cleared"
  // tombstone (there is no DELETE on /api/module-drafts).
  // Needs migration 20261224010000 before the database accepts module
  // 'bondhon'; until then the client keeps the draft on the device only.
  z.strictObject({ module: z.literal("bondhon"), payload: z.strictObject({
    version: z.literal(1), savedAt: z.string().max(40), step: z.number().int().min(0).max(3),
    purposeKey: z.string().max(60), purpose: z.string().max(300), ownPurpose: z.boolean(),
    message: z.string().max(1000), recipient: z.string().max(80),
    method: z.enum(["text", "aac", "call"]), hours: z.number().int(),
    allowReplies: z.boolean(), needs: z.array(z.string().max(40)).max(12),
    selection: z.record(z.string().max(200), z.array(z.string().max(80)).max(40)),
    consult: z.boolean(),
  }) }),
]);
export type ModuleDraft = z.infer<typeof moduleDraftSchema>;
