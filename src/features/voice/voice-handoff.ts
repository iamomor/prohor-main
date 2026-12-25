// In-memory handoff from Prohor Voice to a module page: used once, expires after 60 seconds,
// never written to the URL, storage, logs or analytics. A full reload clears it.
import type { VoiceHandoff } from "./voice-actions";

const TTL_MS = 60_000;
let pending: { handoff: VoiceHandoff; at: number; path: string | null } | null = null;
const listeners = new Set<() => void>();

/** `path` is the allowlisted destination; navigating anywhere else drops the handoff. */
export function setVoiceHandoff(handoff: VoiceHandoff, path: string | null = null, now = Date.now()) {
  pending = { handoff, at: now, path };
  listeners.forEach((listener) => listener());
}

/** Take the handoff if it matches; it is removed whether or not it was still fresh. */
export function takeVoiceHandoff<T extends VoiceHandoff["type"]>(
  type: T,
  match?: (handoff: Extract<VoiceHandoff, { type: T }>) => boolean,
  now = Date.now(),
): Extract<VoiceHandoff, { type: T }> | null {
  if (!pending || pending.handoff.type !== type) return null;
  const candidate = pending.handoff as Extract<VoiceHandoff, { type: T }>;
  if (match && !match(candidate)) return null;
  const fresh = now - pending.at <= TTL_MS;
  pending = null;
  return fresh ? candidate : null;
}

/** Read without removing, for a useState initializer (React may run it twice); the page then takes it in an effect. */
export function peekVoiceHandoff<T extends VoiceHandoff["type"]>(
  type: T,
  match?: (handoff: Extract<VoiceHandoff, { type: T }>) => boolean,
  now = Date.now(),
): Extract<VoiceHandoff, { type: T }> | null {
  if (!pending || pending.handoff.type !== type || now - pending.at > TTL_MS) return null;
  const candidate = pending.handoff as Extract<VoiceHandoff, { type: T }>;
  return match && !match(candidate) ? null : candidate;
}

export function clearVoiceHandoff() { pending = null; }

/** Called on every route change: a handoff meant for another page (or already stale) is dropped. */
export function clearVoiceHandoffUnlessFor(pathname: string, now = Date.now()) {
  if (pending && (now - pending.at > TTL_MS || (pending.path !== null && pending.path !== pathname))) pending = null;
}

/** For pages that are already open when the handoff arrives (no navigation needed). */
export function subscribeVoiceHandoff(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** A page asks the voice panel to read text she asked for by voice (e.g. Barta's answer after a spoken question). */
export const VOICE_SAY_EVENT = "prohor-voice-say";
/** `more`: after reading, the panel listens once for a follow-up (Barta's "anything else?"). */
export function sayAloud(text: string, lang: "en" | "bn", more = false) {
  window.dispatchEvent(new CustomEvent(VOICE_SAY_EVENT, { detail: { text, lang, more } }));
}

/** Barta's answer, said as Barta's (PROHOR Voice only carries it), with its source, then "anything else?". */
export function bartaRelay(reply: string, source: string, lang: "en" | "bn") {
  // The on-screen prompt for topic buttons ("…start with one of these:") means nothing when heard.
  const said = reply.trim().replace(/\s*[^.!?।]*:$/u, "").trim();
  return lang === "bn"
    ? `বার্তা বলেছে: ${said}${source ? ` সূত্র: ${source}।` : ""} আর কিছু জানতে চান?`
    : `Barta says: ${said}${source ? ` Source: ${source}.` : ""} Do you want to know anything else?`;
}

/** The first-tab-stop start link asks the voice panel to greet her and listen (a keypress the browser counts as consent to sound). */
export const VOICE_START_EVENT = "prohor-voice-start";
/** Focus reached the start link: fetch the greeting audio early so Enter plays it at once. */
export const VOICE_WARM_EVENT = "prohor-voice-warm";
/** Adapt asks the voice panel to open (its settings, or ready to talk). */
export const VOICE_OPEN_EVENT = "prohor-voice-open";
export function openVoicePanel(settings = false) {
  window.dispatchEvent(new CustomEvent(VOICE_OPEN_EVENT, { detail: { settings } }));
}

const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
/** The microphone caught the end of PROHOR's own reply ("কাছাকাছি যা"): not her words. A short yes or no always counts. */
export function heardItself(heard: string, spoken: string) {
  const said = plain(heard);
  return (said.includes(" ") || said.length >= 6) && plain(spoken).includes(said);
}
