import { useSyncExternalStore } from "react";
import { loadMe } from "./me";

/**
 * Optional AI consent. For a signed-in mother the account copy
 * (/api/ai/shusthota-consent, checked server-side before any Gemini call) is
 * the source of truth; this store mirrors it so toggles respond instantly and
 * caches it per account on this device. Server flags and content gates
 * independently determine whether a model request is available.
 * Every feature defaults OFF, including voice.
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
export type AiDemoState = {
  enabled: Record<AiFeature, boolean>;
  log: readonly AiLogEntry[];
  /** Whether her latest toggle actually reached her account. "failed" must
   *  be shown honestly — never leave her believing ON saved when it did not. */
  consentSync: "idle" | "saving" | "saved" | "failed";
  /** False until identity + account consent resolve: toggles must show
   *  loading, never a false OFF that flips ON seconds later. */
  consentLoaded: boolean;
};

const LEGACY_KEY = "prohor.shusthota.ai-demo";
const MAX_LOG = 30;
const defaults: AiDemoState = {
  enabled: { reflection: false, finder: false, outdoor: false, stage: false, voice: false },
  log: [],
  consentSync: "idle",
  consentLoaded: false,
};

let state: AiDemoState = defaults;
let owner: string | null = null; // null = identity not resolved yet; otherwise a namespace suffix
let signedIn = false; // resolved identity is a real account (consent syncs to the server)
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

const FEATURES: readonly AiFeature[] = ["reflection", "finder", "outdoor", "stage", "voice"];

function parseEnabled(value: unknown): Record<AiFeature, boolean> | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const enabled = { ...defaults.enabled };
  for (const feature of FEATURES) {
    if (typeof record[feature] !== "boolean") return null;
    enabled[feature] = record[feature];
  }
  return enabled;
}

let consentDirty = false;
let consentPushInFlight: Promise<boolean> | null = null;

/**
 * Push the full consent set to her account and report whether the server
 * confirmed it. This used to be fire-and-forget, which hid a real failure:
 * every toggle after the first save was refused server-side while the UI
 * showed ON, and the next AI call then told her her setting was off.
 * Callers that are about to use AI await syncAiConsent() first, so a toggle
 * she just made is never raced by the search it was made for.
 */
function pushConsent(): Promise<boolean> {
  if (!signedIn || typeof window === "undefined") return Promise.resolve(true);
  if (consentPushInFlight) return consentPushInFlight;
  consentDirty = true;
  state = { ...state, consentSync: "saving" };
  notify();
  const sent = state.enabled;
  consentPushInFlight = (async () => {
    try {
      const response = await fetch("/api/ai/shusthota-consent", {
        method: "PUT", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: sent }),
      });
      const body = response.ok ? (await response.json().catch(() => null)) as { enabled?: unknown } | null : null;
      const saved = parseEnabled(body?.enabled);
      if (!response.ok || !saved) throw new Error("consent save not confirmed");
      // A newer toggle landed while this push was in flight: push again so
      // the account ends with her latest choice, not this snapshot.
      if (state.enabled !== sent) {
        consentPushInFlight = null;
        return pushConsent();
      }
      consentDirty = false;
      state = { ...state, enabled: saved, consentSync: "saved" };
      persist();
      notify();
      return true;
    } catch {
      state = { ...state, consentSync: "failed" };
      notify();
      return false;
    } finally {
      consentPushInFlight = null;
    }
  })();
  return consentPushInFlight;
}

/** Wait until her latest AI choices are confirmed on her account. */
export async function syncAiConsent(): Promise<boolean> {
  ensureIdentity();
  if (owner === null) await resolveIdentity();
  if (!signedIn) return true;
  if (!consentDirty && state.consentSync !== "failed") return true;
  return pushConsent();
}

async function pullConsent(): Promise<Record<AiFeature, boolean> | null> {
  try {
    const response = await fetch("/api/ai/shusthota-consent", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return null;
    const body = (await response.json().catch(() => null)) as { enabled?: unknown } | null;
    return parseEnabled(body?.enabled);
  } catch {
    return null;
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
    // Shared with the greeting/device-preference identity reads: one
    // in-flight /api/me for the whole page, not one per surface.
    const me = await loadMe();
    const userId = me.id;
    try {
      window.localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* storage unavailable */
    }
    const nextOwner = namespaceFor(userId);
    if (nextOwner === owner) return;
    const firstResolve = owner === null;
    owner = nextOwner;
    signedIn = userId !== null;
    if (firstResolve && dirtyBeforeIdentity) {
      // She already toggled something this visit: keep her choice, save it
      // under her own namespace and push it to her account.
      dirtyBeforeIdentity = false;
      state = { ...state, consentLoaded: true };
      persist();
      notify();
      void pushConsent();
      return;
    }
    // New account (or first resolve): the account copy wins when reachable
    // (it is what the server enforces); the per-account device cache is the
    // offline fallback. Drop log entries from the previous account.
    const local = readStored(nextOwner);
    state = { enabled: local, log: firstResolve ? state.log : [], consentSync: "idle", consentLoaded: !signedIn };
    notify();
    if (signedIn) {
      const server = await pullConsent();
      // Guard against an account switch while the request was in flight.
      if (owner === nextOwner) {
        state = { ...state, ...(server ? { enabled: server } : {}), consentLoaded: true };
        if (server) persist();
        notify();
      }
    }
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

export function setAiFeature(feature: AiFeature, on: boolean): Promise<boolean> {
  ensureIdentity();
  commit({ ...state, enabled: { ...state.enabled, [feature]: on } });
  // Persist to her account so the server gate honours OFF (and ON) on every
  // device and for direct requests, not only in this browser. Resolves
  // false when the server did not confirm, so callers can say so honestly.
  consentDirty = true;
  return owner === null ? syncAiConsent() : pushConsent();
}

/**
 * Wait until identity + account consent have resolved, then return the
 * settled state. Surfaces that act on a toggle (the calm finder) await
 * this instead of reading the pre-load defaults, so a mother whose finder
 * is ON is never told it is off while her choice is still loading.
 */
export async function waitForAiConsentLoaded(): Promise<AiDemoState> {
  ensureIdentity();
  while (!state.consentLoaded && identityInFlight) await identityInFlight;
  return state;
}

/** Record what an AI call sent, for "What AI received today". Describe the payload; never pass her words. */
export function logAiDemo(area: string, text: string) {
  ensureIdentity();
  commit({ ...state, log: [{ at: Date.now(), area, text }, ...state.log].slice(0, MAX_LOG) }, false);
}

export function clearAiLog() {
  commit({ ...state, log: [] }, false);
}
