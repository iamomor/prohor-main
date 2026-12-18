import { z } from "zod";
import { createSupportRequestRequestSchema } from "@/lib/contracts/bondhon";
import { accommodationKeys } from "@/lib/contracts/coordination";
import { shonketConcernTypes, shonketOnsetValues } from "@/lib/contracts/shonket-requests";

const prefix = "prohor-shonket-draft-v1:";

const draftSchema = z.strictObject({
  step: z.number().int().min(1).max(6),
  method: z.enum(["text", "aac", "call"]).nullable(),
  message: z.string().max(1000),
  heldAac: z.string().max(2000),
  concerns: z.array(z.enum(shonketConcernTypes)).max(shonketConcernTypes.length),
  onset: z.enum(shonketOnsetValues).nullable(),
  to: z.uuid().nullable(),
  purpose: z.string().max(200),
  own: z.string().max(200),
  selection: z.record(z.string().max(120), z.array(z.string().max(80)).max(40)),
  hours: z.number().int().positive().max(720),
  replies: z.boolean(),
  needs: z.array(z.enum(accommodationKeys)).max(accommodationKeys.length),
  retry: z.strictObject({ key: z.uuid(), body: createSupportRequestRequestSchema }).nullable(),
});
export type CareFlowDraft = z.infer<typeof draftSchema>;

export function readFlowDraft(account: string) {
  try {
    const parsed = draftSchema.safeParse(JSON.parse(sessionStorage.getItem(prefix + account) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

export function saveFlowDraft(account: string, draft: CareFlowDraft | null) {
  try {
    if (draft) sessionStorage.setItem(prefix + account, JSON.stringify(draft));
    else sessionStorage.removeItem(prefix + account);
  } catch { /* The current inputs still work when tab storage is unavailable. */ }
}

export function clearFlowDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) sessionStorage.removeItem(key);
    }
  } catch { /* Storage may be disabled. */ }
}
