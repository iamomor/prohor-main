"use client";

import { Mic, Square, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { transcribeTurn } from "@/features/voice/voice-whisper";
import { useLanguage } from "@/i18n/use-language";
import { logAiDemo, setAiFeature, useAiDemo } from "../ai-demo-store";
import { toWav } from "./wav";

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
type RecognitionCtor = new () => Recognition;

const MAX_RECORDING_MS = 60_000;

// Only one microphone records at a time, across every MicButton on the page.
// The holder is a module-level token; other buttons hear about it through an
// event so they can show why they are waiting instead of recording over her.
let activeMic: symbol | null = null;
const MIC_CHANGED = "prohor-shusthota-mic-changed";
function announceMic() { try { window.dispatchEvent(new Event(MIC_CHANGED)); } catch { /* no window */ } }

/**
 * Speak instead of typing. Records with the microphone and writes the words with PROHOR's transcription route
 * (the same one the voice assistant uses). When that route is off, the browser's own recogniser is the only
 * live-text path, so it is kept — but only while the Voice AI setting is on, and the disclosure under the
 * button says the browser may send audio to its own service. The text is only appended to the field;
 * nothing is saved until she presses Save.
 *
 * Every exit path (stop, error, 60s cap, voice turned off, unmount) stops the
 * recogniser and every media track, so the microphone is never left open.
 */
export function MicButton({ onText, label }: { onText: (text: string) => void; label?: string }) {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const voiceOn = ai.enabled.voice;
  const lang = language === "bn" ? "bn" : "en";
  const [state, setState] = useState<"idle" | "starting" | "rec" | "busy">("idle");
  const [note, setNote] = useState<{ en: string; bn: string } | null>(null);
  const [liveText, setLiveText] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [anotherRecording, setAnotherRecording] = useState(false);
  const micToken = useRef<symbol | null>(null);
  useEffect(() => {
    const read = () => setAnotherRecording(activeMic !== null && activeMic !== micToken.current);
    read();
    window.addEventListener(MIC_CHANGED, read);
    return () => window.removeEventListener(MIC_CHANGED, read);
  }, []);
  function claimMic(): boolean {
    if (activeMic !== null && activeMic !== micToken.current) return false;
    micToken.current = Symbol("mic");
    activeMic = micToken.current;
    announceMic();
    return true;
  }
  function releaseMic() {
    if (micToken.current !== null && activeMic === micToken.current) {
      activeMic = null;
      announceMic();
    }
    micToken.current = null;
  }
  // Visible countdown while recording (also announced politely below).
  useEffect(() => {
    if (state !== "rec") return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setSecondsLeft(Math.max(0, 60 - Math.floor((Date.now() - started) / 1000)));
    }, 500);
    return () => window.clearInterval(timer);
  }, [state]);
  const supported = useSyncExternalStore(
    () => () => undefined,
    () => typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
    () => null,
  );
  const recorder = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const live = useRef("");
  const recognition = useRef<Recognition | null>(null);
  const capTimer = useRef<number | null>(null);
  const generation = useRef(0);

  function stopTracks() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }
  function stopRecognition(graceful = false) {
    // Graceful stop lets the recogniser deliver its final words; abort is for
    // cleanup paths where nothing more should be heard or kept.
    try { if (graceful) recognition.current?.stop(); else recognition.current?.abort(); } catch { /* already stopped */ }
    if (!graceful) recognition.current = null;
  }
  function clearCap() {
    if (capTimer.current !== null) window.clearTimeout(capTimer.current);
    capTimer.current = null;
  }
  /** Abort without transcribing: unmount, or voice AI turned off mid-recording. */
  const abortAll = useCallback(() => {
    if (micToken.current !== null && activeMic === micToken.current) { activeMic = null; announceMic(); }
    micToken.current = null;
    generation.current += 1;
    if (capTimer.current !== null) window.clearTimeout(capTimer.current);
    capTimer.current = null;
    try { recognition.current?.abort(); } catch { /* already stopped */ }
    recognition.current = null;
    const media = recorder.current;
    recorder.current = null;
    if (media && media.state !== "inactive") {
      media.onstop = null;
      media.ondataavailable = null;
      try { media.stop(); } catch { /* already stopped */ }
    }
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => () => abortAll(), [abortAll]);
  // Voice AI turned off mid-recording: abort the capture (external cleanup,
  // in an effect) and return to idle (state adjusted during render when the
  // toggle changes, per React's recommended pattern).
  useEffect(() => {
    if (ai.consentLoaded && !voiceOn) abortAll();
  }, [ai.consentLoaded, voiceOn, abortAll]);
  const [prevVoiceOn, setPrevVoiceOn] = useState(voiceOn);
  if (voiceOn !== prevVoiceOn) {
    setPrevVoiceOn(voiceOn);
    if (ai.consentLoaded && !voiceOn && state !== "idle") setState("idle");
  }

  async function start() {
    if (!ai.consentLoaded) {
      setNote({ en: "Loading your voice choice… try again in a moment, or type below.", bn: "আপনার ভয়েস বাছাই আনা হচ্ছে… একটু পরে আবার চেষ্টা করুন, অথবা নিচে লিখুন।" });
      return;
    }
    if (!voiceOn) {
      setNote({ en: "Voice AI is turned off. Turn it on to speak instead of typing, or type below.", bn: "ভয়েস এআই বন্ধ আছে। বলে লিখতে চালু করুন, অথবা নিচে লিখুন।" });
      return;
    }
    if (state !== "idle") return; // a start is already pending or recording
    if (!claimMic()) {
      setNote({ en: "Another microphone is recording right now. Wait for it to stop, then try again — or type below.", bn: "এখন অন্য একটি মাইক্রোফোন রেকর্ড করছে। সেটি থামলে আবার চেষ্টা করুন — অথবা নিচে লিখুন।" });
      return;
    }
    const mine = ++generation.current;
    setState("starting");
    setNote(null);
    setLiveText("");
    setSecondsLeft(60);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
      releaseMic();
      if (generation.current === mine) {
        setState("idle");
        setNote({ en: "Microphone permission was not given. You can type instead.", bn: "মাইক্রোফোনের অনুমতি পাওয়া যায়নি। আপনি লিখতে পারেন।" });
      }
      return;
    }
    if (generation.current !== mine) { // unmounted or voice turned off while waiting
      releaseMic();
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    streamRef.current = stream;
    const chunks: Blob[] = [];
    let media: MediaRecorder;
    try {
      media = new MediaRecorder(stream);
    } catch {
      releaseMic();
      stopTracks();
      setState("idle");
      setNote({ en: "Recording is not available in this browser. You can type instead.", bn: "এই ব্রাউজারে রেকর্ড করা যায় না। আপনি লিখতে পারেন।" });
      return;
    }
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onerror = () => {
      releaseMic();
      clearCap();
      stopRecognition();
      stopTracks();
      if (recorder.current === media) recorder.current = null;
      if (generation.current === mine) {
        setState("idle");
        setNote({ en: "Recording stopped because of an error. You can type instead.", bn: "ত্রুটির কারণে রেকর্ড থেমে গেছে। আপনি লিখতে পারেন।" });
      }
    };
    media.onstop = async () => {
      clearCap();
      stopRecognition();
      stopTracks();
      if (recorder.current === media) recorder.current = null;
      if (generation.current !== mine) return;
      setState("busy");
      let text: string | null = null;
      // Purpose header: the shared transcribe route enforces her persisted
      // Shusthota voice consent server-side for this call (keep the value in
      // sync with SHUSTHOTA_VOICE_PURPOSE in ai-route-auth.ts).
      try { text = await transcribeTurn(await toWav(new Blob(chunks, { type: media.mimeType })), lang,
        (input, init) => fetch(input, { ...init, headers: { ...init?.headers, "x-prohor-purpose": "shusthota-voice" } })); } catch { text = null; }
      if (generation.current !== mine) return;
      const words = (text ?? live.current).trim();
      releaseMic();
      setLiveText("");
      if (words) { setNote(null); onText(words); } else setNote({ en: "Nothing was heard. Try again, closer to the microphone.", bn: "কিছু শোনা যায়নি। মাইক্রোফোনের কাছে আবার চেষ্টা করুন।" });
      setState("idle");
    };
    live.current = "";
    const Ctor = (window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;
    if (Ctor) {
      const rec = new Ctor();
      rec.lang = lang === "bn" ? "bn-BD-u-nu-beng" : "en-US";
      rec.interimResults = true;
      rec.continuous = true;
      rec.onresult = event => {
        live.current = Array.from(event.results).map(result => result[0].transcript).join(" ");
        setLiveText(live.current);
      };
      rec.onerror = () => undefined;
      rec.onend = null;
      try { rec.start(); recognition.current = rec; } catch { recognition.current = null; }
    }
    recorder.current = media;
    try {
      media.start();
    } catch {
      releaseMic();
      recorder.current = null;
      stopRecognition();
      stopTracks();
      setState("idle");
      setNote({ en: "Recording could not start. You can type instead.", bn: "রেকর্ড শুরু করা যায়নি। আপনি লিখতে পারেন।" });
      return;
    }
    logAiDemo(
      t({ en: "Voice", bn: "ভয়েস" }),
      t({ en: "Your recorded speech, for transcription (browser recogniser may also process it)", bn: "আপনার রেকর্ড করা কথা, লেখায় রূপান্তরের জন্য (ব্রাউজারের শনাক্তকারীও তা প্রক্রিয়া করতে পারে)" }),
    );
    capTimer.current = window.setTimeout(() => stop(), MAX_RECORDING_MS);
    setState("rec");
  }
  /** Cancel: discard the recording, transcribe nothing, free the microphone. */
  function cancel() {
    generation.current += 1;
    clearCap();
    stopRecognition();
    const media = recorder.current;
    recorder.current = null;
    if (media && media.state !== "inactive") {
      media.onstop = null;
      media.ondataavailable = null;
      try { media.stop(); } catch { /* already stopped */ }
    }
    stopTracks();
    releaseMic();
    live.current = "";
    setLiveText("");
    setState("idle");
    setNote({ en: "Recording cancelled. Nothing was written.", bn: "রেকর্ড বাতিল হয়েছে। কিছু লেখা হয়নি।" });
  }
  function stop() {
    clearCap();
    stopRecognition(true);
    const media = recorder.current;
    if (media && media.state !== "inactive") {
      try { media.stop(); return; } catch { /* fall through to cleanup */ }
    }
    stopTracks();
    recorder.current = null;
    releaseMic();
    setLiveText("");
    setState("idle");
  }
  const text = label ?? t({ en: "Say it instead", bn: "বলে লিখুন" });
  return (
    <span className="micwrap">
      <button type="button" className={`mic${state === "rec" ? " on" : ""}`} aria-pressed={state === "rec"}
        disabled={state === "busy" || state === "starting" || supported === false || !ai.consentLoaded || (anotherRecording && state === "idle")}
        aria-describedby={!ai.consentLoaded ? "mic-loading" : undefined}
        onClick={() => (state === "rec" ? stop() : void start())}>
        {state === "busy" || state === "starting" ? <Loader2 size={16} className="spin" aria-hidden="true" /> : state === "rec" ? <Square size={14} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        <span>{state === "rec" ? t({ en: "Stop and write", bn: "থামুন ও লিখুন" }) : state === "busy" ? t({ en: "Writing…", bn: "লেখা হচ্ছে…" }) : state === "starting" ? t({ en: "Starting…", bn: "শুরু হচ্ছে…" }) : text}</span>
      </button>
      {supported === false && <span className="xs mu" role="status">{t({ en: "Recording is not available in this browser. You can type instead.", bn: "এই ব্রাউজারে রেকর্ড করা যায় না। আপনি লিখতে পারেন।" })}</span>}
      {!ai.consentLoaded && supported !== false && <span className="xs mu" role="status" id="mic-loading">{t({ en: "Loading your voice choice…", bn: "আপনার ভয়েস বাছাই আনা হচ্ছে…" })}</span>}
      {ai.consentLoaded && !voiceOn && supported !== false && <span className="xs mu" role="status">
        {t({ en: "Voice AI is turned off. ", bn: "ভয়েস এআই বন্ধ আছে। " })}
        <button type="button" className="link plain xs" style={{ minHeight: 44 }} onClick={() => setAiFeature("voice", true)}>{t({ en: "Turn it on", bn: "চালু করুন" })}</button>
      </span>}
      {ai.consentLoaded && voiceOn && <span className="xs mu">
        {t({ en: "Speech is sent for transcription; your browser's recogniser may send audio to its own service. Up to 60 seconds.", bn: "কথা লেখায় রূপান্তরের জন্য পাঠানো হয়; ব্রাউজারের শনাক্তকারী অডিও নিজের সেবায় পাঠাতে পারে। সর্বোচ্চ ৬০ সেকেন্ড।" })}
      </span>}
      {state === "rec" && <>
        <span className="sm" role="status">{t({ en: `Recording… ${secondsLeft} seconds left.`, bn: `রেকর্ড হচ্ছে… আর ${secondsLeft.toLocaleString("bn-BD-u-nu-beng")} সেকেন্ড।` })}</span>
        <button type="button" className="mic" onClick={cancel}>{t({ en: "Cancel recording", bn: "রেকর্ড বাতিল করুন" })}</button>
        {liveText && <span className="sm" lang={lang} aria-live="polite">{liveText}</span>}
      </>}
      {anotherRecording && state === "idle" && <span className="sm mu" role="status">{t({ en: "Another microphone is recording. This one will work when it stops.", bn: "অন্য একটি মাইক্রোফোন রেকর্ড করছে। সেটি থামলে এটি কাজ করবে।" })}</span>}
      {note && <span className="sm mu" role="status">{t(note)}</span>}
    </span>
  );
}
