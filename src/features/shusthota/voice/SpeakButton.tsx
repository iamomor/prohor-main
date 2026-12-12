"use client";

import { Pause, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { fetchReadBack, speechChunks } from "@/features/voice/voice-speak";
import { useLanguage } from "@/i18n/use-language";

/**
 * Reads text aloud. Uses PROHOR's hosted voice (the same route Barta's read-back uses), so Bangla works on
 * devices with no Bangla voice; falls back to the device voice. Only reviewed or her own on-screen text is read.
 */
export function SpeakButton({ text, label, showRate = false }: { text: string; label?: string; showRate?: boolean }) {
  const { language, t } = useLanguage();
  const lang = language === "bn" ? "bn" : "en";
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const stopRef = useRef(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => { stopRef.current = true; audio.current?.pause(); window.speechSynthesis?.cancel(); }, []);

  function deviceSpeak(piece: string) {
    return new Promise<void>(resolve => {
      if (!("speechSynthesis" in window)) { resolve(); return; }
      const utterance = new SpeechSynthesisUtterance(piece);
      utterance.lang = lang === "bn" ? "bn-BD" : "en-US";
      utterance.rate = rate;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });
  }
  async function play() {
    stopRef.current = false;
    setPlaying(true);
    for (const piece of speechChunks(text)) {
      if (stopRef.current) break;
      const clip = await fetchReadBack(piece, lang);
      if (stopRef.current) break;
      if (!clip) { await deviceSpeak(piece); continue; }
      await new Promise<void>(resolve => {
        const element = new Audio(URL.createObjectURL(clip));
        element.playbackRate = rate;
        element.onended = () => resolve();
        element.onerror = () => resolve();
        audio.current = element;
        void element.play().catch(() => resolve());
      });
    }
    setPlaying(false);
  }
  function stop() {
    stopRef.current = true;
    audio.current?.pause();
    window.speechSynthesis?.cancel();
    setPlaying(false);
  }
  return (
    <span className="speak">
      <button type="button" className={`mic${playing ? " on" : ""}`} aria-pressed={playing} onClick={() => (playing ? stop() : void play())} disabled={!text.trim()}>
        {playing ? <Pause size={15} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
        <span>{playing ? t({ en: "Stop", bn: "থামুন" }) : label ?? t({ en: "Listen", bn: "শুনুন" })}</span>
      </button>
      {showRate && (
        <span className="rate">
          <span className="xs mu">{t({ en: "Speed", bn: "গতি" })}</span>
          <Slider aria-label={t({ en: "Reading speed", bn: "পড়ার গতি" })} className="w-28" min={0.6} max={1.4} step={0.1} value={rate} onValueChange={value => setRate(Array.isArray(value) ? value[0] : value)} />
          <span className="xs mu" style={{ minWidth: "2.5em" }}>{rate.toFixed(1)}×</span>
        </span>
      )}
    </span>
  );
}
