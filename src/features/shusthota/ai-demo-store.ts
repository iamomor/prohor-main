import { useSyncExternalStore } from "react";

/**
 * Device-local preferences for optional AI controls. Server flags and content gates
 * independently determine whether a model request is available.
 *
 * Consent is namespaced per signed-in account (identity from /api/me), so one
 * person's AI choices on a shared device are never inherited by the next person
 * who signs in. Signed-out use gets its own "anon" namespace. The pre-namespace
 * key is never adopted (it cannot be attributed to an account) and is removed.
 * Until identity resolves, defaults apply and nothing stored is read; a toggle
 * made in that window is kept in memory and saved under the resolved account.
 * The "What AI received today" log is in memory only and clears whenever the
 * account changes.
 */
export type AiFeature = "reflection" | "finder" | "outdoor" | "stage" | "voice";
export type AiLogEntry = { at: number; area: string; text: string };
export type AiDemoState = { enabled: Record<AiFeature, boolean>; log: readonly AiLogEntry[] };

const LEGACY_KEY = "prohor.shusthota.ai-demo";
const MAX_LOG = 30;
const defaults: AiDemoState = {
  enabled: { reflection: false, finder: false, outdoor: false, stage: false, voice: true },
  log: [],
};

let state: AiDemoState = defaults;
let owner: string | null = null; // null = identity not resolved yet; otherwise a namespace suffix
let dirtyBeforeIdentity = false;
let identityInFlight: Promise<void> | null = null;
let focusHooked = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

// Namespace suffix only: the raw user id is not written to storage.
function namespaceFor(userId: string | null): string {
  if (!userId) return "anon";
  let first = 0x811c9dc5;
  let second = 0x01000193;
  for (let index = 0; index < userId.length; index += 1) {
    const code = userId.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ (code + index), 0x85ebca6b);
  }
  return `u${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

const keyFor = (namespace: string) => `${LEGACY_KEY}:${namespace}`;

function readStored(namespace: string): Record<AiFeature, boolean> {
  try {
    const raw = window.localStorage.getItem(keyFor(namespace));
    if (!raw) return { ...defaults.enabled };
    const parsed = JSON.parse(raw) as Partial<AiDemoState>;
    return { ...defaults.enabled, ...(parsed.enabled ?? {}) };
  } catch {
    return { ...defaults.enabled };
  }
}

function persist() {
  if (owner === null) {
    dirtyBeforeIdentity = true;
    return;
  }
  try {
    window.localStorage.setItem(keyFor(owner), JSON.stringify({ enabled: state.enabled }));
  } catch {
    /* storage unavailable: the choice still works for this visit */
  }
}

function commit(next: AiDemoState, save = true) {
  state = next;
  if (save) persist();
  notify();
}

async function resolveIdentity() {
  if (typeof window === "undefined") return;
  if (identityInFlight) return identityInFlight;
  identityInFlight = (async () => {
    let userId: string | null = null;
    try {
      const response = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" });
      if (response.ok) {
        const body = (await response.json().catch(() => null)) as { data?: { id?: unknown } } | null;
        if (typeof body?.data?.id === "string" && body.data.id) userId = body.data.id;
      }
    } catch {
      /* offline or signed out: the anon namespace applies */
    }
    try {
      window.localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* storage unavailable */
    }
    const nextOwner = namespaceFor(userId);
    if (nextOwner === owner) return;
    const firstResolve = owner === null;
    owner = nextOwner;
    if (firstResolve && dirtyBeforeIdentity) {
      // She already toggled something this visit: keep her choice, save it
      // under her own namespace instead of overwriting it with stored values.
      dirtyBeforeIdentity = false;
      persist();
      return;
    }
    // New account (or first resolve): load only that account's consent and
    // drop any log entries recorded under the previous one.
    state = { enabled: readStored(nextOwner), log: firstResolve ? state.log : [] };
    notify();
  })().finally(() => {
    identityInFlight = null;
  });
  return identityInFlight;
}

function ensureIdentity() {
  if (typeof window === "undefined") return;
  if (!focusHooked) {
    focusHooked = true;
    // Re-check on return to the tab so an account switch on a shared device
    // swaps namespaces instead of keeping the previous person's consent.
    window.addEventListener("focus", () => void resolveIdentity());
  }
  if (owner === null) void resolveIdentity();
}

function subscribe(listener: () => void) {
  ensureIdentity();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => {
  ensureIdentity();
  return state;
};
const getServerSnapshot = () => defaults;

export function useAiDemo(): AiDemoState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setAiFeature(feature: AiFeature, on: boolean) {
  ensureIdentity();
  commit({ ...state, enabled: { ...state.enabled, [feature]: on } });
}

/** Record what an AI call sent, for "What AI received today". Describe the payload; never pass her words. */
export function logAiDemo(area: string, text: string) {
  ensureIdentity();
  commit({ ...state, log: [{ at: Date.now(), area, text }, ...state.log].slice(0, MAX_LOG) }, false);
}

export function clearAiLog() {
  commit({ ...state, log: [] }, false);
}
