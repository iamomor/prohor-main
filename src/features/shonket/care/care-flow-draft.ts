import { z } from "zod";
import { createSupportRequestRequestSchema } from "@/lib/contracts/bondhon";
import { accommodationKeys } from "@/lib/contracts/coordination";
import { shonketConcernTypes, shonketOnsetValues } from "@/lib/contracts/shonket-requests";
import { hasMeaningfulDraft, isSeededSample, stripSeededSample } from "./care-flow-logic";

const prefix = "prohor-shonket-draft-v1:";

export const callTimeValues = ["morning", "midday", "afternoon", "evening", "any"] as const;
export type CallTime = (typeof callTimeValues)[number];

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
  // Added with the callback fields; defaults let older saved drafts still load.
  phone: z.string().max(24).default(""),
  callTime: z.enum(callTimeValues).nullable().default(null),
  savedAt: z.number().int().positive().nullable().default(null),
  retry: z.strictObject({ key: z.uuid(), body: createSupportRequestRequestSchema }).nullable(),
});
export type CareFlowDraft = z.infer<typeof draftSchema>;

function parseDraft(raw: string | null): CareFlowDraft | null {
  try {
    const parsed = draftSchema.safeParse(JSON.parse(raw ?? "null"));
    if (!parsed.success) return null;
    const draft = parsed.data;
    // A previously seeded sample must not resurrect as her own words, and a
    // frozen retry carrying it must never be sent.
    if (draft.retry && isSeededSample(draft.retry.body.message)) return null;
    draft.message = stripSeededSample(draft.message);
    draft.heldAac = stripSeededSample(draft.heldAac);
    return hasMeaningfulDraft(draft) ? draft : null;
  } catch { return null; }
}

/**
 * The draft lives in localStorage so it survives closing the tab/app, not
 * just the session. Drafts saved by the older sessionStorage version are
 * migrated once. It stays on this device, under her account key.
 */
export function readFlowDraft(account: string) {
  try {
    const current = parseDraft(localStorage.getItem(prefix + account));
    if (current) return current;
    const legacy = parseDraft(sessionStorage.getItem(prefix + account));
    if (legacy) {
      saveFlowDraft(account, legacy);
      sessionStorage.removeItem(prefix + account);
      return legacy;
    }
    // Nothing meaningful (or only the seeded sample): clear the leftovers.
    localStorage.removeItem(prefix + account);
    sessionStorage.removeItem(prefix + account);
    return null;
  } catch { return null; }
}

export function saveFlowDraft(account: string, draft: CareFlowDraft | null) {
  try {
    if (draft) {
      localStorage.setItem(prefix + account, JSON.stringify({ ...draft, savedAt: Date.now() }));
    } else {
      localStorage.removeItem(prefix + account);
      sessionStorage.removeItem(prefix + account);
    }
  } catch { /* The current inputs still work when device storage is unavailable. */ }
}

export function clearFlowDrafts() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      for (const key of Object.keys(store)) {
        if (key.startsWith(prefix)) store.removeItem(key);
      }
    } catch { /* Storage may be disabled. */ }
  }
}
