"use client";

import { Mic, Square, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { transcribeTurn } from "@/features/voice/voice-whisper";
import { useLanguage } from "@/i18n/use-language";
import { toWav } from "./wav";

type Recognition = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };
type RecognitionCtor = new () => Recognition;

/**
 * Speak instead of typing. Records with the microphone and writes the words with PROHOR's transcription route
 * (the same one the voice assistant uses). If that route is off, the browser's own recogniser is used.
 * The text is only appended to the field; nothing is saved until she presses Save.
 */
export function MicButton({ onText, label }: { onText: (text: string) => void; label?: string }) {
  const { language, t } = useLanguage();
  const lang = language === "bn" ? "bn" : "en";
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const [note, setNote] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const live = useRef("");
  const recognition = useRef<Recognition | null>(null);
  useEffect(() => () => { recorder.current?.stream.getTracks().forEach(track => track.stop()); recognition.current?.stop(); }, []);

  async function start() {
    setNote("");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
      setNote(t({ en: "Microphone permission was not given. You can type instead.", bn: "মাইক্রোফোনের অনুমতি পাওয়া যায়নি। আপনি লিখতে পারেন।" }));
      return;
    }
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      setState("busy");
      let text: string | null = null;
      try { text = await transcribeTurn(await toWav(new Blob(chunks, { type: media.mimeType })), lang); } catch { text = null; }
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
    media.start();
    setState("rec");
  }
  function stop() {
    recognition.current?.stop();
    recorder.current?.stop();
  }
  const text = label ?? t({ en: "Say it instead", bn: "বলে লিখুন" });
  return (
    <span className="micwrap">
      <button type="button" className={`mic${state === "rec" ? " on" : ""}`} aria-pressed={state === "rec"} disabled={state === "busy"}
        onClick={() => (state === "rec" ? stop() : void start())}>
        {state === "busy" ? <Loader2 size={16} className="spin" aria-hidden="true" /> : state === "rec" ? <Square size={14} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
        <span>{state === "rec" ? t({ en: "Stop and write", bn: "থামুন ও লিখুন" }) : state === "busy" ? t({ en: "Writing…", bn: "লেখা হচ্ছে…" }) : text}</span>
      </button>
      {note && <span className="xs mu" role="status">{note}</span>}
    </span>
  );
}
