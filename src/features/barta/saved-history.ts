import { z } from "zod";
import { bartaAnswerSchema } from "@/lib/contracts/barta";

export const savedBartaTurnSchema = z.strictObject({
  id: z.uuid(), conversation_id: z.uuid(), question: z.string().min(1).max(1200),
  language: z.enum(["bn","en"]), result: bartaAnswerSchema, created_at: z.iso.datetime({ offset: true }),
});
export type SavedBartaTurn = z.infer<typeof savedBartaTurnSchema>;
export const bartaHistoryResponseSchema = z.strictObject({
  userId: z.uuid(), turns: savedBartaTurnSchema.array().max(100), limit: z.literal(100),
});
