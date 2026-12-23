import { useSyncExternalStore } from "react";
import { readFlowDraft } from "./care/care-flow-draft";

export type CareRequestMethod = "text" | "aac" | "call";
export type CareRequestDraft = { message: string; method: CareRequestMethod };

const emptyDraft: CareRequestDraft = Object.freeze({ message: "", method: "text" });
// Account-keyed: a previous mother's words on a shared phone/tab must never
// prefill the next account's review. No account = public/legacy surface.
const drafts = new Map<string, CareRequestDraft>();
const listeners = new Set<() => void>();
const keyOf = (account?: string | null) => account || "public";

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function getServerSnapshot() {
  return emptyDraft;
}

export function updateCareRequestDraft(patch: Partial<CareRequestDraft>, account?: string | null) {
  const key = keyOf(account);
  drafts.set(key, { ...(drafts.get(key) ?? emptyDraft), ...patch });
  listeners.forEach(listener => listener());
}

/** /app/care/review used to depend on in-memory state only, so a reload or
 * a draft written in the wizard showed "nothing here". Seed from the
 * persisted, account-scoped flow draft when memory is empty. */
export function seedCareRequestDraftFromFlow(account: string) {
  const key = keyOf(account);
  if (drafts.get(key)?.message.trim()) return;
  const flow = readFlowDraft(account);
  if (flow?.message.trim())
    drafts.set(key, { message: flow.message, method: flow.method ?? "text" });
  listeners.forEach(listener => listener());
}

export function useCareRequestDraft(account?: string | null) {
  const key = keyOf(account);
  return useSyncExternalStore(subscribe, () => drafts.get(key) ?? emptyDraft, getServerSnapshot);
}
