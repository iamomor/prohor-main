import { z } from "zod";

export const categories = {
  appointment: { en: "Appointments", bn: "সাক্ষাতের সময়" },
  preparation: { en: "Visit preparation", bn: "সাক্ষাতের প্রস্তুতি" },
  availability: { en: "Clinic availability", bn: "ক্লিনিকের সময়সূচি" },
  follow_up: { en: "Administrative follow-up", bn: "প্রশাসনিক ফলো-আপ" },
  other: { en: "Other administration", bn: "অন্যান্য প্রশাসনিক কাজ" },
} as const;
export const titleLimit = 80;
export const contentLimit = 1200;
const category = z.enum(Object.keys(categories) as (keyof typeof categories)[]);
const fields = {
  title: z.string().trim().min(1).max(titleLimit),
  category,
  content: z.string().max(contentLimit).refine(value => value.trim().length > 0),
};
const id = z.uuid();
const revision = z.number().int().min(1).max(2147483647);
export const templateAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), id, ...fields }),
  z.strictObject({ action: z.literal("edit"), id, revision, ...fields }),
  z.strictObject({ action: z.literal("delete"), id, revision }),
  z.strictObject({ action: z.literal("copy"), id, revision }),
]);
export const templateRow = z.strictObject({
  id, revision, title: z.string(), category, content: z.string(), created_at: z.string(), updated_at: z.string(),
});
export const templateListing = z.object({
  rows: z.array(templateRow).max(50),
  access: z.enum(["active", "free", "expired", "ended"]),
  expiresInMs: z.number().nonnegative().nullable(),
});
export type Template = z.infer<typeof templateRow>;
export type TemplateAction = z.infer<typeof templateAction>;
export type TemplateListing = z.infer<typeof templateListing>;
