import { useSyncExternalStore } from "react";

/**
 * Demo AI switches and the "what AI received" list.
 * There is no AI behind these yet. They only drive the demo cards so the UI can be reviewed,
 * and they are kept on this device (not health data, never sent anywhere).
 */
export type AiFeature = "reflection" | "finder" | "outdoor" | "stage" | "voice";
export type AiLogEntry = { at: number; area: string; text: string };
export type AiDemoState = { enabled: Record<AiFeature, boolean>; log: readonly AiLogEntry[] };

const KEY = "prohor.shusthota.ai-demo";
const MAX_LOG = 30;
const defaults: AiDemoState = {
  enabled: { reflection: false, finder: true, outdoor: true, stage: false, voice: true },
  log: [],
};

let state: AiDemoState = defaults;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<AiDemoState>;
    state = {
      enabled: { ...defaults.enabled, ...(parsed.enabled ?? {}) },
      log: Array.isArray(parsed.log) ? parsed.log.slice(0, MAX_LOG) : [],
    };
  } catch {
    /* storage unavailable or malformed: keep defaults */
  }
}

function commit(next: AiDemoState) {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable: the choice still works for this visit */
  }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => {
  load();
  return state;
};
const getServerSnapshot = () => defaults;

export function useAiDemo(): AiDemoState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setAiFeature(feature: AiFeature, on: boolean) {
  load();
  commit({ ...state, enabled: { ...state.enabled, [feature]: on } });
}

export function logAiDemo(area: string, text: string) {
  load();
  commit({ ...state, log: [{ at: Date.now(), area, text }, ...state.log].slice(0, MAX_LOG) });
}

export function clearAiLog() {
  load();
  commit({ ...state, log: [] });
}
