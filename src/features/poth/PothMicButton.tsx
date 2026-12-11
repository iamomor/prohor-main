"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import styles from "./poth.module.css";

type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type RecognitionConstructor = new () => Recognition;

function recognitionClass(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

/**
 * One tap starts listening, the words appear in the search field, a second tap stops.
 * Speech goes to the browser's own recognition service; nothing is stored by PROHOR.
 */
export function PothMicButton({ language, value, onChange, onFinish, t }: {
  language: "en" | "bn"; value: string;
  onChange: (text: string) => void; onFinish: (text: string) => void;
  t: (en: string, bn: string) => string;
}) {
  const [state, setState] = useState<"idle" | "listening" | "unsupported" | "denied">("idle");
  const recognition = useRef<Recognition | null>(null);
  const base = useRef("");
  const latest = useRef("");

  useEffect(() => () => recognition.current?.abort(), []);

  function start() {
    const Engine = recognitionClass();
    if (!Engine) { setState("unsupported"); return; }
    const engine = new Engine();
    engine.lang = language === "bn" ? "bn-BD" : "en-US";
    engine.interimResults = true;
    engine.continuous = false;
    base.current = value.trim() ? value.trim() + " " : "";
    latest.current = value;
    engine.onresult = event => {
      const text = Array.from(event.results).map(result => result[0]?.transcript ?? "").join("");
      latest.current = (base.current + text).slice(0, 120);
      onChange(latest.current);
    };
    engine.onerror = event => setState(event.error === "not-allowed" || event.error === "service-not-allowed" ? "denied" : "idle");
    engine.onend = () => {
      recognition.current = null;
      setState(current => current === "listening" ? "idle" : current);
      if (latest.current.trim() && latest.current !== value) onFinish(latest.current);
    };
    recognition.current = engine;
    try { engine.start(); setState("listening"); } catch { setState("idle"); }
  }

  const listening = state === "listening";
  const message = state === "unsupported" ? t("Voice input is not supported in this browser. Please type.", "এই ব্রাউজারে কণ্ঠে লেখা যায় না। অনুগ্রহ করে লিখুন।")
    : state === "denied" ? t("Microphone permission was refused. You can type instead.", "মাইক্রোফোনের অনুমতি দেওয়া হয়নি। লিখে খুঁজতে পারেন।")
    : listening ? t("Listening… speak now", "শুনছি… এখন বলুন") : "";

  return <>
    <button type="button" className={styles.micButton} data-listening={listening || undefined} aria-pressed={listening}
      onClick={() => listening ? recognition.current?.stop() : start()}>
      {state === "unsupported" || state === "denied" ? <MicOff size={19} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
      <span className="sr-only">{listening ? t("Stop voice input", "কণ্ঠে লেখা থামান") : t("Search by voice", "কণ্ঠে খুঁজুন")}</span>
    </button>
    <span role="status" className={message ? styles.micStatus : "sr-only"}>{message}</span>
  </>;
}
