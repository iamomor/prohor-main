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

type MicState = "idle" | "listening" | "unsupported" | "denied" | "no-speech" | "network" | "aborted" | "error";

/**
 * One tap starts listening, the words appear in the search field, a second tap stops.
 * Speech goes to the browser's own recognition service; nothing is stored by PROHOR,
 * and the button says so before she speaks. Only a final transcript starts a search:
 * interim words are shown in the field but never submitted, and an error never
 * submits a partial transcript.
 */
export function PothMicButton({ language, value, onChange, onFinish, t, resetKey = "" }: {
  language: "en" | "bn"; value: string; resetKey?: string;
  onChange: (text: string) => void; onFinish: (text: string) => void;
  t: (en: string, bn: string) => string;
}) {
  const [state, setState] = useState<MicState>("idle");
  const recognition = useRef<Recognition | null>(null);
  const base = useRef("");
  const finalText = useRef("");
  const failed = useRef(false);
  const valueRef = useRef(value);
  useEffect(() => { valueRef.current = value; });

  useEffect(() => () => { recognition.current?.abort(); recognition.current = null; }, []);
  // An old error must not sit under a later, unrelated search: once the field
  // text changes for another reason (typing, a chip, a new search), clear it.
  const shownFor = useRef("");
  useEffect(() => {
    if (state !== "idle" && state !== "listening" && value !== shownFor.current) setState("idle");
  }, [value, state]);
  // A new search (chip, filter, submit) also clears an old mic error.
  const lastResetKey = useRef(resetKey);
  useEffect(() => {
    if (lastResetKey.current === resetKey) return;
    lastResetKey.current = resetKey;
    setState(current => current === "listening" ? current : "idle");
  }, [resetKey]);

  function start() {
    if (recognition.current) return; // Double-tap must not orphan a second engine.
    const Engine = recognitionClass();
    if (!Engine) { shownFor.current = value; setState("unsupported"); return; }
    const engine = new Engine();
    engine.lang = language === "bn" ? "bn-BD" : "en-US";
    engine.interimResults = true;
    engine.continuous = false;
    // A new dictation is a new search: it never appends to the old query,
    // so stale words cannot silently narrow her results.
    base.current = "";
    finalText.current = "";
    failed.current = false;
    engine.onresult = event => {
      if (recognition.current !== engine) return;
      let interim = "";
      let final = "";
      for (const result of Array.from(event.results)) {
        if (result.isFinal) final += result[0]?.transcript ?? "";
        else interim += result[0]?.transcript ?? "";
      }
      if (final) finalText.current = final;
      onChange((base.current + (final || interim)).slice(0, 120));
    };
    engine.onerror = event => {
      if (recognition.current !== engine) return;
      failed.current = true;
      shownFor.current = valueRef.current;
      setState(event.error === "not-allowed" || event.error === "service-not-allowed" ? "denied"
        : event.error === "no-speech" ? "no-speech"
        : event.error === "network" ? "network"
        : event.error === "aborted" ? "aborted" : "error");
    };
    engine.onend = () => {
      if (recognition.current !== engine) return;
      recognition.current = null;
      setState(current => current === "listening" ? "idle" : current);
      // Search only on a final transcript, and never after an error.
      const spoken = finalText.current.trim();
      if (!failed.current && spoken) onFinish((base.current + spoken).slice(0, 120));
    };
    recognition.current = engine;
    try { engine.start(); setState("listening"); }
    catch { recognition.current = null; shownFor.current = value; setState("error"); }
  }

  const listening = state === "listening";
  const message = state === "unsupported" ? t("Voice input is not supported in this browser. Please type.", "এই ব্রাউজারে কণ্ঠে লেখা যায় না। অনুগ্রহ করে লিখুন।")
    : state === "denied" ? t("Microphone permission was refused. You can type instead.", "মাইক্রোফোনের অনুমতি দেওয়া হয়নি। লিখে খুঁজতে পারেন।")
    : state === "no-speech" ? t("No speech was heard. Try again, or type instead.", "কোনো কথা শোনা যায়নি। আবার চেষ্টা করুন, বা লিখে খুঁজুন।")
    : state === "network" ? t("Voice recognition needs a network connection and it failed. You can type instead.", "কণ্ঠ চেনার জন্য ইন্টারনেট লাগে, সেটা কাজ করেনি। লিখে খুঁজতে পারেন।")
    : state === "aborted" ? t("Voice input stopped before finishing. You can type instead.", "কণ্ঠে লেখা শেষ হওয়ার আগেই থেমে গেছে। লিখে খুঁজতে পারেন।")
    : state === "error" ? t("Voice input did not work. You can type instead.", "কণ্ঠে লেখা কাজ করেনি। লিখে খুঁজতে পারেন।")
    : listening ? t("Listening… speak now. Your voice goes to your browser's speech service, not to PROHOR.", "শুনছি… এখন বলুন। আপনার কণ্ঠ ব্রাউজারের কণ্ঠ-সেবায় যায়, প্রহরে নয়।") : "";

  return <>
    <button type="button" className={styles.micButton} data-listening={listening || undefined} aria-pressed={listening}
      title={t("Search by voice. Your voice goes to your browser's speech service, not to PROHOR.", "কণ্ঠে খুঁজুন। আপনার কণ্ঠ ব্রাউজারের কণ্ঠ-সেবায় যায়, প্রহরে নয়।")}
      onClick={() => listening ? recognition.current?.stop() : start()}>
      {state === "unsupported" || state === "denied" ? <MicOff size={19} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
      <span>{listening ? t("Stop", "থামান") : t("Voice", "কণ্ঠে")}</span>
      <span className="sr-only">{listening ? t("Stop voice input", "কণ্ঠে লেখা থামান") : t("Search by voice", "কণ্ঠে খুঁজুন")}</span>
    </button>
    <span role="status" className={message ? styles.micStatus : "sr-only"}>{message}</span>
    {!message && <span className={styles.micHint}>{t(
      "Voice: your speech goes to your browser's speech service, not to PROHOR. Spoken words replace the search box text.",
      "কণ্ঠে: আপনার কথা ব্রাউজারের কণ্ঠ-সেবায় যায়, প্রহরে নয়। বলা কথা খোঁজের ঘরের আগের লেখার বদলে বসবে।")}</span>}
  </>;
}
