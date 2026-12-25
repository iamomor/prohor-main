import { z } from "zod";

const id = z.guid();
const storedName = z.string().min(1).refine(value => [...value].length <= 80);
const name = z.string().trim().pipe(storedName);
const notes = z.string().refine(value => [...value].length <= 1500);
const sections = z.array(z.strictObject({ id, title: name, notes })).max(12);
const identity = { id, revision: z.number().int().min(0).max(2147483647) };

export const organizerAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("save"), ...identity, name, sections }),
  z.strictObject({ action: z.literal("rename"), ...identity, name }),
  z.strictObject({ action: z.literal("delete"), ...identity }),
  z.strictObject({ action: z.enum(["template", "duplicate", "apply"]), ...identity, name, source: id }),
]);
export const organizerRow = z.strictObject({
  ...identity, name: storedName, sections: z.array(z.strictObject({ id, title: storedName, notes })).max(12),
  kind: z.enum(["visit", "template"]),
  updated_at: z.iso.datetime({ offset: true }),
});
export const organizerList = z.strictObject({ rows: z.array(organizerRow).max(60), premium: z.boolean() });
export type OrganizerAction = z.infer<typeof organizerAction>;
export type OrganizerRow = z.infer<typeof organizerRow>;
