"use client";

import { Pause, Play, Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Slider } from "@/components/ui/slider";
import { fetchReadBack, speechChunks } from "@/features/voice/voice-speak";
import { useLanguage } from "@/i18n/use-language";
import { useAdaptPreferences } from "@/features/adapt/hooks/useAdaptPreferences";
import { logAiDemo, useAiDemo } from "../ai-demo-store";

/**
 * Draft scripts use a device-local voice. Published public content may opt into hosted voice,
 * but only while the Voice AI setting is on: with it off, read-aloud stays on this device
 * (a local voice sends nothing) and no text is sent for hosted speech.
 */
export function SpeakButton({ text, label, showRate = false, allowHosted = false }: {
  text: string; label?: string; showRate?: boolean; allowHosted?: boolean;
}) {
  const { language, t } = useLanguage();
  const { prefs } = useAdaptPreferences();
  const ai = useAiDemo();
  const hostedAllowed = allowHosted && ai.enabled.voice;
  const lang = language === "bn" ? "bn" : "en";
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const audioElement = useRef<HTMLAudioElement | null>(null);
  const [rate, setRate] = useState(1);
  const [unavailable, setUnavailable] = useState(false);
  // Known-unavailable up front (no local voice for this language and no hosted
  // path): disable with an explanation instead of a click that only errors.
  // Voices load async: an empty list is "not checked yet" only briefly; if it
  // is still empty after a grace period, treat it as no voice on this device.
  const [voiceGraceOver, setVoiceGraceOver] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVoiceGraceOver(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  const deviceVoice = useSyncExternalStore(
    useCallback((onChange: () => void) => {
      const synth = window.speechSynthesis;
      synth?.addEventListener?.("voiceschanged", onChange);
      return () => synth?.removeEventListener?.("voiceschanged", onChange);
    }, []),
    () => {
      const synth = window.speechSynthesis;
      if (!synth) return false;
      const voices = synth.getVoices();
      if (voices.length === 0) return voiceGraceOver ? false : null;
      return voices.some(item => item.localService && item.lang.toLowerCase().split("-")[0] === lang);
    },
    () => null,
  );
  const cannotSpeak = !hostedAllowed && deviceVoice === false;
  const playback = useRef<AbortController | null>(null);
  // New text/language: stop, and clear stale unavailable/paused state.
  useEffect(() => {
    playback.current?.abort();
    queueMicrotask(() => { setPlaying(false); setPaused(false); setUnavailable(false); });
  }, [text, lang]);
  // Speed applies live to hosted audio; device speech picks it up next listen.
  useEffect(() => { if (audioElement.current) audioElement.current.playbackRate = rate; }, [rate]);
  useEffect(() => {
    if (prefs.readAloud === false) { playback.current?.abort(); queueMicrotask(() => setPlaying(false)); }
  }, [prefs.readAloud]);
  // Turning Voice AI off stops any hosted playback already in flight.
  const hostedWasAllowed = useRef(hostedAllowed);
  useEffect(() => {
    if (hostedWasAllowed.current && !hostedAllowed && allowHosted) {
      playback.current?.abort();
      queueMicrotask(() => setPlaying(false));
    }
    hostedWasAllowed.current = hostedAllowed;
  }, [hostedAllowed, allowHosted]);

  function deviceSpeak(piece: string, signal: AbortSignal) {
    return new Promise<boolean>(resolve => {
      const synth = window.speechSynthesis;
      const voice = synth?.getVoices().find(item => item.localService && item.lang.toLowerCase().split("-")[0] === lang);
      if (!voice || signal.aborted) { resolve(false); return; }
      const utterance = new SpeechSynthesisUtterance(piece);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = rate;
      function finish(ok: boolean) { signal.removeEventListener("abort", abort); resolve(ok); }
      function abort() { synth.cancel(); finish(false); }
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      signal.addEventListener("abort", abort, { once: true });
      synth.speak(utterance);
    });
  }
  async function play() {
    playback.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    playback.current = controller;
    setUnavailable(false);
    setPaused(false);
    setPlaying(true);
    if (hostedAllowed) {
      logAiDemo(
        t({ en: "Voice", bn: "ভয়েস" }),
        t({ en: "The text being read aloud, for hosted speech", bn: "পড়ে শোনানো লেখা, হোস্টেড ভয়েসের জন্য" }),
      );
    }
    try {
      for (const piece of speechChunks(text)) {
        if (signal.aborted) break;
        const clip = hostedAllowed ? await fetchReadBack(piece, lang, (input, init) => fetch(input, { ...init, signal })) : null;
        if (signal.aborted) break;
        if (!clip) {
          if (!await deviceSpeak(piece, signal)) {
            if (!signal.aborted) setUnavailable(true);
            break;
          }
          continue;
        }
        const url = URL.createObjectURL(clip);
        try {
          await new Promise<void>((resolve, reject) => {
            const element = new Audio(url);
            audioElement.current = element;
            element.playbackRate = rate;
            function abort() { element.pause(); if (audioElement.current === element) audioElement.current = null; resolve(); }
            signal.addEventListener("abort", abort, { once: true });
            element.onended = () => { signal.removeEventListener("abort", abort); resolve(); };
            element.onerror = () => { signal.removeEventListener("abort", abort); reject(new Error("Audio unavailable")); };
            void element.play().catch(error => { signal.removeEventListener("abort", abort); reject(error); });
          });
        } finally {
          URL.revokeObjectURL(url);
        }
      }
    } catch {
      if (!signal.aborted) setUnavailable(true);
    } finally {
      if (playback.current === controller && !signal.aborted) { setPlaying(false); setPaused(false); }
    }
  }
  function stop() {
    playback.current?.abort();
    try { window.speechSynthesis?.cancel(); } catch { /* no synth */ }
    audioElement.current?.pause();
    audioElement.current = null;
    setPlaying(false);
    setPaused(false);
  }
  // Pause really pauses (device speechSynthesis.pause / hosted audio pause)
  // and Resume continues from the same place — it is not a disguised Stop.
  function pause() {
    try { window.speechSynthesis?.pause(); } catch { /* no synth */ }
    audioElement.current?.pause();
    setPaused(true);
  }
  function resume() {
    try { window.speechSynthesis?.resume(); } catch { /* no synth */ }
    void audioElement.current?.play().catch(() => setUnavailable(true));
    setPaused(false);
  }
  if (prefs.readAloud === false) return null;
  return (
    <span className="speak">
      {!playing ? (
        <button type="button" className="mic" aria-pressed={false} onClick={() => void play()} disabled={!text.trim() || cannotSpeak}>
          <Volume2 size={16} aria-hidden="true" />
          <span>{label ?? t({ en: "Listen", bn: "শুনুন" })}</span>
        </button>
      ) : (<>
        <button type="button" className="mic on" aria-pressed={paused} onClick={() => (paused ? resume() : pause())}>
          {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          <span>{paused ? t({ en: "Resume", bn: "আবার চালু করুন" }) : t({ en: "Pause", bn: "একটু থামান" })}</span>
        </button>
        <button type="button" className="mic" onClick={stop}>
          <Square size={14} aria-hidden="true" />
          <span>{t({ en: "Stop", bn: "থামুন" })}</span>
        </button>
      </>)}
      {showRate && (
        <span className="rate">
          <span className="xs mu">{t({ en: "Speed", bn: "গতি" })}</span>
          <Slider aria-label={t({ en: "Reading speed", bn: "পড়ার গতি" })} className="w-28" min={0.6} max={1.4} step={0.1} value={rate} onValueChange={value => setRate(Array.isArray(value) ? value[0] : value)} />
          <span className="xs mu" style={{ minWidth: "2.5em" }}>{rate.toFixed(1)}×</span>
        </span>
      )}
      {cannotSpeak && <span role="status" className="sm mu">{t(allowHosted
        ? { en: "Read-aloud is not available on this device for this language. Turning Voice AI on can read published text with the hosted voice; otherwise the text is on screen to read.", bn: "এই ডিভাইসে এই ভাষায় পড়ে শোনানো যাচ্ছে না। ভয়েস এআই চালু করলে প্রকাশিত লেখা হোস্টেড কণ্ঠে শোনা যেতে পারে; নইলে লেখাটি পর্দায় পড়তে পারেন।" }
        : { en: "Read-aloud is not available on this device for this language, so this button is off. The text is on screen to read.", bn: "এই ডিভাইসে এই ভাষায় পড়ে শোনানো যাচ্ছে না, তাই এই বোতাম বন্ধ আছে। লেখাটি পর্দায় পড়তে পারেন।" })}</span>}
      {unavailable && !cannotSpeak && <span role="status" className="sm mu">{t({ en: "Read-aloud is unavailable. You can read the text on screen.", bn: "পড়ে শোনানোর সুবিধা পাওয়া যাচ্ছে না। পর্দায় লেখা পড়তে পারেন।" })}</span>}
    </span>
  );
}
