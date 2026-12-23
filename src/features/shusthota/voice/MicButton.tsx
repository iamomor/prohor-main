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
  const [note, setNote] = useState("");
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
    if (!voiceOn) abortAll();
  }, [voiceOn, abortAll]);
  const [prevVoiceOn, setPrevVoiceOn] = useState(voiceOn);
  if (voiceOn !== prevVoiceOn) {
    setPrevVoiceOn(voiceOn);
    if (!voiceOn && state !== "idle") setState("idle");
  }

  async function start() {
    if (!voiceOn) {
      setNote(t({ en: "Voice AI is turned off. Turn it on to speak instead of typing, or type below.", bn: "ভয়েস এআই বন্ধ আছে। বলে লিখতে চালু করুন, অথবা নিচে লিখুন।" }));
      return;
    }
    if (state !== "idle") return; // a start is already pending or recording
    const mine = ++generation.current;
    setState("starting");
    setNote("");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
      if (generation.current === mine) {
        setState("idle");
        setNote(t({ en: "Microphone permission was not given. You can type instead.", bn: "মাইক্রোফোনের অনুমতি পাওয়া যায়নি। আপনি লিখতে পারেন।" }));
      }
      return;
    }
    if (generation.current !== mine) { // unmounted or voice turned off while waiting
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    streamRef.current = stream;
    const chunks: Blob[] = [];
    let media: MediaRecorder;
    try {
      media = new MediaRecorder(stream);
    } catch {
      stopTracks();
      setState("idle");
      setNote(t({ en: "Recording is not available in this browser. You can type instead.", bn: "এই ব্রাউজারে রেকর্ড করা যায় না। আপনি লিখতে পারেন।" }));
      return;
    }
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onerror = () => {
      clearCap();
      stopRecognition();
      stopTracks();
      if (recorder.current === media) recorder.current = null;
      if (generation.current === mine) {
        setState("idle");
        setNote(t({ en: "Recording stopped because of an error. You can type instead.", bn: "ত্রুটির কারণে রেকর্ড থেমে গেছে। আপনি লিখতে পারেন।" }));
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
      try { text = await transcribeTurn(await toWav(new Blob(chunks, { type: media.mimeType })), lang); } catch { text = null; }
      if (generation.current !== mine) return;
      const words = (text ?? live.current).trim();
      if (words) onText(words); else setNote(t({ en: "Nothing was heard. Try again, closer to the microphone.", bn: "কিছু শোনা যায়নি। মাইক্রোফোনের কাছে আবার চেষ্টা করুন।" }));
      setState("idle");
    };
    live.current = "";
    const Ctor = (window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;
    if (Ctor) {
      const rec = new Ctor();
      rec.lang = lang === "bn" ? "bn-BD" : "en-US";
      rec.interimResults = false;
      rec.continuous = true;
      rec.onresult = event => { live.current = Array.from(event.results).map(result => result[0].transcript).join(" "); };
      rec.onerror = () => undefined;
      rec.onend = null;
      try { rec.start(); recognition.current = rec; } catch { recognition.current = null; }
    }
    recorder.current = media;
    try {
      media.start();
    } catch {
      recorder.current = null;
      stopRecognition();
      stopTracks();
      setState("idle");
      setNote(t({ en: "Recording could not start. You can type instead.", bn: "রেকর্ড শুরু করা যায়নি। আপনি লিখতে পারেন।" }));
      return;
    }
    logAiDemo(
      t({ en: "Voice", bn: "ভয়েস" }),
      t({ en: "Your recorded speech, for transcription (browser recogniser may also process it)", bn: "আপনার রেকর্ড করা কথা, লেখায় রূপান্তরের জন্য (ব্রাউজারের শনাক্তকারীও তা প্রক্রিয়া করতে পারে)" }),
    );
    capTimer.current = window.setTimeout(() => stop(), MAX_RECORDING_MS);
    setState("rec");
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
    setState("idle");
  }
  const text = label ?? t({ en: "Say it instead", bn: "বলে লিখুন" });
  return (
    <span className="micwrap">
      <button type="button" className={`mic${state === "rec" ? " on" : ""}`} aria-pressed={state === "rec"}
        disabled={state === "busy" || state === "starting" || supported === false}
        onClick={() => (state === "rec" ? stop() : void start())}>
        {state === "busy" || state === "starting" ? <Loader2 size={16} className="spin" aria-hidden="true" /> : state === "rec" ? <Square size={14} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        <span>{state === "rec" ? t({ en: "Stop and write", bn: "থামুন ও লিখুন" }) : state === "busy" ? t({ en: "Writing…", bn: "লেখা হচ্ছে…" }) : state === "starting" ? t({ en: "Starting…", bn: "শুরু হচ্ছে…" }) : text}</span>
      </button>
      {supported === false && <span className="xs mu" role="status">{t({ en: "Recording is not available in this browser. You can type instead.", bn: "এই ব্রাউজারে রেকর্ড করা যায় না। আপনি লিখতে পারেন।" })}</span>}
      {!voiceOn && supported !== false && <span className="xs mu" role="status">
        {t({ en: "Voice AI is turned off. ", bn: "ভয়েস এআই বন্ধ আছে। " })}
        <button type="button" className="link plain xs" onClick={() => setAiFeature("voice", true)}>{t({ en: "Turn it on", bn: "চালু করুন" })}</button>
      </span>}
      {voiceOn && <span className="xs mu">
        {t({ en: "Speech is sent for transcription; your browser's recogniser may send audio to its own service. Up to 60 seconds.", bn: "কথা লেখায় রূপান্তরের জন্য পাঠানো হয়; ব্রাউজারের শনাক্তকারী অডিও নিজের সেবায় পাঠাতে পারে। সর্বোচ্চ ৬০ সেকেন্ড।" })}
      </span>}
      {note && <span className="xs mu" role="status">{note}</span>}
    </span>
  );
}
