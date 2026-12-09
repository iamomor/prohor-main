// Hands-free standby uses the browser's own recogniser on this device (processLocally), so standby
// audio is never sent anywhere. Where that is missing she may opt in to the browser's online
// recogniser instead (local: false); without that opt-in hands-free stays off.
import { claimAudioSession, releaseAudioSession } from "@/lib/audio-session";
import { builtInSpeechIsBlocked } from "@/features/adapt/lib/recorded-dictation";

type Result = ArrayLike<{ transcript: string }> & { isFinal: boolean };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number; processLocally?: boolean;
  onstart: (() => void) | null; onend: (() => void) | null; onspeechstart: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null;
  start(): void; stop(): void; abort(): void;
};
type Availability = "available" | "downloadable" | "downloading" | "unavailable";
type Engine = {
  new(): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<Availability>;
  install?: (options: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

function engine(): Engine | null {
  if (typeof window === "undefined" || builtInSpeechIsBlocked()) return null;
  const w = window as unknown as { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type WakeSupport = "available" | "downloadable" | "insecure" | "remote_only" | "unsupported";

/** What this browser can really do for hands-free, for one language. Never opens the microphone. */
export async function wakeSupport(lang: "bn-BD" | "en-US"): Promise<WakeSupport> {
  if (typeof window !== "undefined" && !window.isSecureContext) return "insecure";
  const Engine = engine();
  if (!Engine) return "unsupported";
  if (!Engine.available) return "remote_only";
  try {
    const state = await Engine.available({ langs: [lang], processLocally: true });
    return state === "available" ? "available" : state === "unavailable" ? "remote_only" : "downloadable";
  } catch {
    return "remote_only";
  }
}

/** Download the on-device language pack. Must be called from her tap. */
export async function installWakeLanguage(lang: "bn-BD" | "en-US") {
  try { return (await engine()?.install?.({ langs: [lang], processLocally: true })) === true; } catch { return false; }
}

export type WakeListener = { stop(): void; abort(): void };
export type WakeListenerOptions = {
  lang: "bn-BD" | "en-US";
  /** true: on-device only. false: her explicit opt-in to the browser's online (Google) recogniser. */
  local: boolean;
  onStart(): void;
  /** Whole transcript of this recogniser session, and its final part. */
  onHeard(heard: string, settled: string): void;
  onSpeech(): void;
  onEnd(): void;
  onError(error: string): void;
  /** Another PROHOR audio owner (Barta playback, read-aloud, dictation) took the microphone or speaker. */
  onPreempted(): void;
};

/** One continuous recogniser session, on-device unless she opted in to online. Null when it cannot run. */
export function startWakeListener(options: WakeListenerOptions): WakeListener | null {
  const Engine = engine();
  if (!Engine) return null;
  const rec = new Engine();
  if (options.local) {
    if (!("processLocally" in rec)) return null; // cannot promise on-device processing
    rec.processLocally = true;
  }
  rec.lang = options.lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  const owner = Symbol("prohor-wake");
  let live = true;
  const detach = () => {
    live = false;
    rec.onstart = null; rec.onresult = null; rec.onend = null; rec.onerror = null; rec.onspeechstart = null;
    releaseAudioSession(owner);
  };
  rec.onstart = () => { if (live) options.onStart(); };
  rec.onspeechstart = () => { if (live) options.onSpeech(); };
  rec.onresult = (event) => {
    if (!live) return;
    let heard = ""; let settled = "";
    for (let i = 0; i < event.results.length; i += 1) {
      const result = event.results[i];
      const words = result[0]?.transcript ?? "";
      heard += words;
      if (result.isFinal) settled += words;
    }
    options.onHeard(heard, settled);
  };
  rec.onerror = (event) => { if (live) options.onError(event.error ?? "unknown"); };
  rec.onend = () => { if (!live) return; detach(); options.onEnd(); };
  claimAudioSession({ id: owner, stop: () => { if (!live) return; detach(); try { rec.abort(); } catch { /* ended */ } options.onPreempted(); } });
  try { rec.start(); } catch { detach(); return null; }
  return {
    /** Ask for the final text; onEnd follows. */
    stop() { if (live) { try { rec.stop(); } catch { /* ended */ } } },
    /** Close the microphone now; no callback follows. */
    abort() { if (!live) return; detach(); try { rec.abort(); } catch { /* ended */ } },
  };
}
