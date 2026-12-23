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

export const FLOW_DRAFT_MAX_AGE_MS = 30 * 24 * 3_600_000;
const lastKnownSavedAt = new Map<string, number>();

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
 * Corrupt or expired drafts are never silently deleted: corrupt data is
 * quarantined (auto-deleted after 7 days) and the caller is told, so the
 * mother hears "your saved writing could not be read" instead of a blank.
 */
export type FlowDraftRead = { draft: CareFlowDraft | null; corrupt: boolean; expired: boolean };
export function readFlowDraftStatus(account: string): FlowDraftRead {
  try {
    // Quarantine housekeeping.
    const qKey = `${prefix}${account}:quarantine`;
    const quarantined = localStorage.getItem(qKey);
    if (quarantined) {
      try {
        const at = (JSON.parse(quarantined) as { at?: unknown }).at;
        if (typeof at !== "number" || Date.now() - at > 7 * 24 * 3_600_000) localStorage.removeItem(qKey);
      } catch { localStorage.removeItem(qKey); }
    }
    const raw = localStorage.getItem(prefix + account) ?? sessionStorage.getItem(prefix + account);
    if (raw) {
      let savedAt: unknown = null;
      try { savedAt = (JSON.parse(raw) as { savedAt?: unknown }).savedAt; } catch { /* corrupt below */ }
      if (typeof savedAt === "number" && Date.now() - savedAt > FLOW_DRAFT_MAX_AGE_MS) {
        localStorage.removeItem(prefix + account);
        sessionStorage.removeItem(prefix + account);
        return { draft: null, corrupt: false, expired: true };
      }
      const current = parseDraft(raw);
      if (current) {
        if (typeof savedAt === "number") lastKnownSavedAt.set(account, savedAt);
        if (!localStorage.getItem(prefix + account)) saveFlowDraft(account, current);
        sessionStorage.removeItem(prefix + account);
        return { draft: current, corrupt: false, expired: false };
      }
      // Present but unreadable (or only the seeded sample). The seeded
      // sample is dropped quietly by design; anything else is quarantined
      // and reported, never silently deleted.
      let seededOnly = false;
      try {
        const parsed = JSON.parse(raw) as { message?: unknown; retry?: unknown };
        seededOnly = !parsed.retry && typeof parsed.message === "string" && isSeededSample(parsed.message);
      } catch { /* corrupt */ }
      localStorage.removeItem(prefix + account);
      sessionStorage.removeItem(prefix + account);
      if (seededOnly) return { draft: null, corrupt: false, expired: false };
      try { localStorage.setItem(qKey, JSON.stringify({ at: Date.now(), raw: raw.slice(0, 10000) })); } catch { /* full */ }
      return { draft: null, corrupt: true, expired: false };
    }
    return { draft: null, corrupt: false, expired: false };
  } catch { return { draft: null, corrupt: false, expired: false }; }
}
export function readFlowDraft(account: string) {
  return readFlowDraftStatus(account).draft;
}

/** Returns false when device storage refused the write, so the UI can stop
 * promising "kept on this device". A stale tab must not clobber a frozen
 * retry (retry:null autosave over a newer stored retry = duplicate risk). */
export function saveFlowDraft(account: string, draft: CareFlowDraft | null): boolean {
  try {
    if (draft) {
      if (!draft.retry) {
        const existing = parseDraft(localStorage.getItem(prefix + account));
        const known = lastKnownSavedAt.get(account) ?? 0;
        if (existing?.retry && (existing.savedAt ?? 0) > known) return false;
      }
      const savedAt = Date.now();
      localStorage.setItem(prefix + account, JSON.stringify({ ...draft, savedAt }));
      lastKnownSavedAt.set(account, savedAt);
    } else {
      localStorage.removeItem(prefix + account);
      sessionStorage.removeItem(prefix + account);
      lastKnownSavedAt.delete(account);
    }
    return true;
  } catch { return false; }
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
