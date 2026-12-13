"use client";

import { useEffect, useId, useRef, useState } from "react";
import { claimSpeech, releaseSpeech } from "@/features/adapt/lib/speech-engine";
import { useLanguage } from "@/i18n/use-language";
import type { ReviewedResource } from "./reviewed-content";

export function CalmRecording({ recording }: { recording: NonNullable<ReviewedResource["audio"]> }) {
  const { language, t } = useLanguage();
  const transcript = useId();
  const audioRef = useRef<HTMLAudioElement>(null);
  const owner = useRef(Symbol("calm recording"));
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "failed">("idle");

  useEffect(() => {
    const audio = audioRef.current;
    const id = owner.current;
    return () => { audio?.pause(); releaseSpeech(id); };
  }, []);

  function stop() {
    const audio = audioRef.current;
    if (audio) { audio.pause(); audio.currentTime = 0; }
    releaseSpeech(owner.current);
    setState("idle");
  }

  async function play() {
    const audio = audioRef.current;
    if (!audio) return;
    claimSpeech({ id: owner.current, stop });
    setState("loading");
    try { await audio.play(); }
    catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      releaseSpeech(owner.current);
      setState("failed");
    }
  }

  const seconds = recording.durationSeconds.toLocaleString(language);
  return (
    <div className="grid gap-2">
      <audio ref={audioRef} src={recording.src} preload="none" aria-describedby={transcript}
        onPlaying={() => setState("playing")} onEnded={stop}
        onError={() => { releaseSpeech(owner.current); setState("failed"); }} />
      <p className="text-sm text-pro-muted">{t({ en: `Recorded audio · ${seconds} seconds`, bn: `রেকর্ড করা অডিও · ${seconds} সেকেন্ড` })}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="pro-btn pro-btn-secondary" disabled={state === "loading"} onClick={() => {
          if (state === "playing") { audioRef.current?.pause(); setState("paused"); }
          else void play();
        }}>{state === "playing" ? t({ en: "Pause audio", bn: "অডিও থামান" }) :
          state === "paused" ? t({ en: "Resume audio", bn: "আবার অডিও চালান" }) :
          t({ en: "Play audio", bn: "অডিও চালান" })}</button>
        {(state === "loading" || state === "playing" || state === "paused") &&
          <button type="button" className="pro-btn pro-btn-secondary" onClick={stop}>{t({ en: "Stop audio", bn: "অডিও বন্ধ করুন" })}</button>}
      </div>
      <p role="status" className="text-sm">{state === "failed" && t({ en: "Audio could not play. The transcript is below.", bn: "অডিও চালানো যায়নি। লিখিত পাঠ নিচে আছে।" })}</p>
      <div id={transcript}>
        <p className="font-semibold">{t({ en: "Transcript", bn: "অডিওর লিখিত পাঠ" })}</p>
        <p className="whitespace-pre-wrap">{recording.transcript}</p>
      </div>
    </div>
  );
}
