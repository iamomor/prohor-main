import { z } from "zod";

/** Bondhon support tasks: practical help only. The note is free text the mother writes; no health data is pulled in. */
export const supportTaskKinds = ["transport", "hospital_bag", "appointment_logistics", "daily_help", "review_plan_item"] as const;
export const supportTaskStatuses = ["assigned", "acknowledged", "completed", "cancelled"] as const;

const timestamp = z.string().refine(v => !Number.isNaN(Date.parse(v)));
export const supportTaskSchema = z.object({
  id: z.uuid(), connectionId: z.uuid(), kind: z.enum(supportTaskKinds), note: z.string().max(300).nullable(), noteVisible: z.boolean().optional(),
  status: z.enum(supportTaskStatuses), createdAt: timestamp, acknowledgedAt: timestamp.nullable(),
  completedAt: timestamp.nullable(), cancelledAt: timestamp.nullable(), mine: z.boolean(), connectionActive: z.boolean(),
  // Present once migration 20261224010000 is applied; absent before it.
  dueAt: timestamp.nullable().optional(), priority: z.enum(["normal", "urgent"]).nullable().optional(),
  archivedAt: timestamp.nullable().optional(),
}).strict();
// The route aggregates every page from prohor_support_tasks_page, so this
// cap is only a sanity bound (50 pages x 200), never a truncation point:
// exceeding it answers an honest 503 instead of silently dropping tasks.
export const supportTaskListSchema = z.array(supportTaskSchema).max(10000);
export const supportTaskPageSchema = z.strictObject({
  items: z.array(supportTaskSchema).max(200),
  nextCursor: z.strictObject({ createdAt: timestamp, id: z.uuid() }).nullable(),
});
export type SupportTask = z.infer<typeof supportTaskSchema>;

const dueAt = z.string().refine(v => !Number.isNaN(Date.parse(v))).optional();
export const supportTaskActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), connectionId: z.uuid(), kind: z.enum(supportTaskKinds), note: z.string().trim().max(300).optional(), noteVisible: z.boolean().optional(),
    clientKey: z.uuid().optional(), dueAt, priority: z.enum(["normal", "urgent"]).optional() }).strict(),
  z.object({ action: z.literal("reassign"), taskId: z.uuid(), connectionId: z.uuid() }).strict(),
  z.object({ action: z.literal("edit"), taskId: z.uuid(), kind: z.enum(supportTaskKinds), note: z.string().trim().max(300).optional(), noteVisible: z.boolean().optional(), dueAt, priority: z.enum(["normal", "urgent"]).optional() }).strict(),
  z.object({ action: z.enum(["acknowledge", "complete", "cancel", "restore", "delete", "archive"]), taskId: z.uuid() }).strict(),
]);
export type SupportTaskAction = z.infer<typeof supportTaskActionSchema>;
