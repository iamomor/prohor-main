export type SpeechLanguage = "en-US" | "bn-BD";
import { claimAudioSession, ownsAudioSession, releaseAudioSession } from "@/lib/audio-session";
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal?: boolean; [index: number]: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null; onaudiostart?: (() => void) | null; onstart?: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type Constructor = { new(): Recognition; available?: (options: { langs: string[]; processLocally: true }) => Promise<string> };
export type SpeechSession = { stop: () => void; cancel: () => void };
export type SpeechOptions = { signal?: AbortSignal; language: SpeechLanguage; allowRemote: boolean; onText: (text: string) => void; onInterim?: (text: string) => void; onError: (message: string) => void; onEnd: () => void;
  /** Explicit-stop dictation: keep listening through pauses until stop() or cancel(); the engine's own end-of-speech restarts quietly. */
  keepAlive?: boolean };

/** Provider boundary. No Azure SDK, credentials, API endpoint, or saved recording. */
export async function transcribeSpeech(options: SpeechOptions): Promise<SpeechSession> {
  const browser = window as unknown as { SpeechRecognition?: Constructor; webkitSpeechRecognition?: Constructor };
  const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  if (!Engine) throw new Error("Speech recognition is unsupported in this browser. Type or paste your transcript instead.");
  const recognition = new Engine();
  let local = false;
  if (Engine.available && "processLocally" in recognition) {
    try { local = await Engine.available({ langs: [options.language], processLocally: true }) === "available"; } catch { local = false; }
  }
  if (options.signal?.aborted) throw new Error("Speech cancelled before microphone start.");
  if (!local && !options.allowRemote) throw new Error("An installed on-device language pack is unavailable. Type your transcript, or explicitly allow browser-managed external recognition.");
  // Edge's remote service is not enabled in this MVP to avoid Azure-backed processing.
  if (!local && /Edg\//.test(navigator.userAgent)) throw new Error("Remote speech in Microsoft Edge is not enabled here. Use on-device recognition or type the transcript.");
  if ("processLocally" in recognition) recognition.processLocally = local;
  recognition.lang = options.language; recognition.continuous = Boolean(options.keepAlive); recognition.interimResults = true;
  const owner = Symbol("bujhi-microphone");
  // keepAlive: true once the mother pressed Stop or a fatal error happened, so the engine's end is final.
  let finalEnd = !options.keepAlive;
  let restarts = 0;
  let markStarted: () => void = () => undefined;
  const audioStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const cleanup = () => { releaseAudioSession(owner); options.signal?.removeEventListener("abort", cancel); };
  const cancel = () => {
    recognition.onresult = null; recognition.onerror = null; recognition.onend = null;
    recognition.abort(); cleanup(); options.onEnd();
  };
  const completedResults = new Set<number>();
  recognition.onresult = (event) => {
    if (!ownsAudioSession(owner)) return;
    const interim: string[] = [];
    for (let index = 0; index < event.results.length; index += 1) {
      const result = event.results[index];
      const transcript = result?.[0]?.transcript?.trim();
      if (!transcript) continue;
      if (result.isFinal === false) interim.push(transcript);
      else if (!completedResults.has(index)) { completedResults.add(index); options.onText(transcript); }
    }
    options.onInterim?.(interim.join(" "));
  };
  // Both fire only after the microphone was granted and the engine is listening.
  recognition.onstart = () => markStarted();
  recognition.onaudiostart = () => markStarted();
  recognition.onerror = (event) => {
    // A pause with no words is normal in explicit-stop dictation; the restart below keeps listening.
    if (!finalEnd && event.error === "no-speech") return;
    finalEnd = true; markStarted(); cleanup(); options.onError(event.error === "not-allowed" ? "Microphone permission was denied. You can type the same information below." : `Speech could not complete (${event.error}). Retry or type your information.`); };
  recognition.onend = () => {
    // Chrome ends a recognition after silence or about a minute; that is not the mother's Stop.
    if (!finalEnd && ownsAudioSession(owner) && restarts < 100) {
      restarts += 1; completedResults.clear();
      try { recognition.start(); return; } catch { /* fall through and end */ }
    }
    markStarted(); cleanup(); options.onEnd();
  };
  if (options.signal?.aborted) throw new Error("Speech cancelled before microphone start.");
  claimAudioSession({ id: owner, stop: cancel });
  options.signal?.addEventListener("abort", cancel, { once: true });
  try { recognition.start(); } catch (error) { cleanup(); throw error; }
  // Show "Recording" only once the microphone really runs, never while the permission prompt waits.
  if (options.keepAlive) await audioStarted;
  return { stop: () => { finalEnd = true; if (ownsAudioSession(owner)) recognition.stop(); }, cancel };
}

export type SpeechProvider = { transcribe: typeof transcribeSpeech };
export const browserSpeechProvider: SpeechProvider = { transcribe: transcribeSpeech };
