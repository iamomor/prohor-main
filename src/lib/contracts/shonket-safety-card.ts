import { z } from "zod";

const planSchema = z.strictObject({
  facility: z.string().trim().max(120),
  contacts: z.array(z.strictObject({
    name: z.string().trim().min(1).max(60),
    phone: z.string().regex(/^\+?[0-9]{6,15}$/),
    kind: z.enum(["driver", "donor"]),
  })).max(4),
}).refine(plan => Boolean(plan.facility || plan.contacts.length));

export const safetyCardsSchema = z.array(z.strictObject({
  connectionId: z.uuid(),
  motherName: z.string().max(120),
  expiresAt: z.iso.datetime({ offset: true }),
  plan: planSchema,
}));
export const shareSafetyCardSchema = z.strictObject({ connectionId: z.uuid(), plan: planSchema.nullable() });
export type SafetyCard = z.infer<typeof safetyCardsSchema>[number];
