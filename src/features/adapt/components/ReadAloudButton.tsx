"use client";

import { Copy, Pause, Play, Square, Type, Volume2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { AppButton } from "@/components/ui/AppButton";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { useSpeechSynthesis } from "../hooks/useSpeechSynthesis";
import type { SpeechLanguage, SpeechStatus } from "../hooks/useSpeechSynthesis";
import { claimSpeech, releaseSpeech } from "../lib/speech-engine";

type ReadAloudButtonProps = {
  /** The original, reviewed text. It is only passed to the local browser speech engine. */
  text: string;
  /** Language of this content; defaults to the user's selected interface/content language. */
  language?: SpeechLanguage;
  /** Label for the explicit start action. */
  label?: string;
  className?: string;
  /** Ask for an additional, per-reading confirmation before sending private text to Cartesia. */
  sensitive?: boolean;
  compact?: boolean;
  /** AAC speak-my-message: her own voice output, exempt from Listen off. */
  ownVoice?: boolean;
  /** Language for status text; defaults to content language. Bondhon passes
   * the interface language so English mode never shows Bangla status. */
  uiLanguage?: SpeechLanguage;
};

const statusCopy: Record<SpeechLanguage, Record<SpeechStatus, string>> = {
  en: {
    loading: "Loading available voices…",
    ready: "Ready. Your text remains available to read.",
    starting: "Starting playback…",
    playing: "Playing aloud.",
    paused: "Paused.",
    completed: "Finished reading.",
    "voice-unavailable": "No voice for this language on this device yet. Press the button to see the text large and copy it.",
    unsupported: "This browser cannot read aloud. Press the button to see the text large and copy it.",
    failed: "Speech could not be played. Your original text remains available to read.",
  },
  bn: {
    loading: "উপলভ্য কণ্ঠ খোঁজা হচ্ছে…",
    ready: "প্রস্তুত। মূল লেখাটি পড়ার জন্য এখানেই আছে।",
    starting: "পড়া শুরু হচ্ছে…",
    playing: "পড়ে শোনানো হচ্ছে।",
    paused: "পড়া থামানো হয়েছে।",
    completed: "পড়া শেষ হয়েছে।",
    "voice-unavailable": "এই ডিভাইসে এই ভাষার কণ্ঠ এখনো পাওয়া যায়নি। বোতাম চাপলে লেখা বড় করে দেখতে ও কপি করতে পারবেন।",
    unsupported: "এই ব্রাউজারে পড়ে শোনানো যায় না। বোতাম চাপলে লেখা বড় করে দেখতে ও কপি করতে পারবেন।",
    failed: "পড়ে শোনানো যায়নি। মূল লেখাটি পড়ার জন্য এখানেই আছে।",
  },
};

const actionCopy: Record<SpeechLanguage, { pause: string; resume: string; stop: string; voice: string; rate: string }> = {
  en: { pause: "Pause reading", resume: "Resume reading", stop: "Stop reading", voice: "Speech voice", rate: "Speech rate" },
  bn: { pause: "পড়া থামান", resume: "আবার পড়ুন", stop: "পড়া বন্ধ করুন", voice: "পড়ার কণ্ঠ", rate: "পড়ার গতি" },
};

export function ReadAloudButton({
  text,
  language: contentLanguage,
  label,
  className = "",
  sensitive = false,
  compact = false,
  ownVoice = false,
  uiLanguage,
}: ReadAloudButtonProps) {
  const { prefs } = useAdaptPreferences();
  const language = contentLanguage ?? prefs.language;
  const actions = actionCopy[uiLanguage ?? language];
  const voiceId = useId();
  const rateId = useId();
  const speech = useSpeechSynthesis(text, language);
  const stopSpeech = speech.stop;
  const [cloudConsent, setCloudConsent] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const audioOwner = useRef(Symbol("prohor-cartesia-audio"));
  const active = speech.status === "starting" || speech.status === "playing" || speech.status === "paused" || ["playing", "paused", "loading"].includes(cloudStatus ?? "");
  // The button is never dead for lack of a voice: with no matching voice it
  // opens the large-text / copy fallback below instead of sitting disabled.
  const canStart = Boolean(text.trim());
  const [showFallback, setShowFallback] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const ui = uiLanguage ?? language;
  const fallbackCopy = ui === "bn"
    ? { title: "বড় লেখায় পড়ুন", copy: "লেখা কপি করুন", copied: "কপি হয়েছে। অন্য ফোনে বা কাউকে পাঠিয়ে পড়ে শোনাতে পারবেন।", copyFailed: "কপি করা যায়নি। লেখাটি চেপে ধরে নিজে কপি করুন।", close: "বন্ধ করুন",
        why: speech.voicesLoaded
          ? "এই ডিভাইসে এই ভাষায় পড়ে শোনানোর কণ্ঠ নেই, তাই আওয়াজ হচ্ছে না। লেখাটি বড় করে দেওয়া হলো — নিজে পড়ুন, বা কপি করে পরিবারের কাউকে পাঠান। কণ্ঠ পরে এলে বোতামটি আবার চাপলেই শুনতে পাবেন।"
          : "কণ্ঠ এখনো খোঁজা হচ্ছে। ততক্ষণ লেখাটি বড় করে পড়ুন বা কপি করুন; একটু পরে বোতামটি আবার চাপলে হয়তো শুনতে পাবেন।" }
    : { title: "Read it in large text", copy: "Copy the text", copied: "Copied. You can send it to someone or another phone to hear it read.", copyFailed: "Copy did not work. Press and hold the text to copy it yourself.", close: "Close",
        why: speech.voicesLoaded
          ? "This device has no voice for this language, so there is no sound. Here is the text large — read it, or copy it for family. If a voice appears later, pressing the button again will play it."
          : "Voices are still loading. Meanwhile read the text large or copy it; pressing the button again in a moment may play it." };
  const copyText = async () => {
    try { await navigator.clipboard.writeText(text); setCopyNote(fallbackCopy.copied); }
    catch { setCopyNote(fallbackCopy.copyFailed); }
  };
  useEffect(() => {
    const ownerId = audioOwner.current;
    const timer = window.setTimeout(() => setCloudConsent(localStorage.getItem("prohor-cartesia-cloud-consent-v1") === "yes"), 0);
    return () => { window.clearTimeout(timer); audioRef.current?.pause(); releaseSpeech(ownerId); if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current); };
  }, []);
  useEffect(() => { if (prefs.readAloud === false && !ownVoice) { audioRef.current?.pause(); releaseSpeech(audioOwner.current); stopSpeech(); } }, [prefs.readAloud, ownVoice, stopSpeech]);
  const start = async () => {
    setCloudStatus(null);
    if (speech.matchingVoices.length) { setShowFallback(false); speech.start(); return; }
    if (!cloudConsent) {
      // No voice (yet): explain calmly and offer large text + copy, on this
      // press — never a silent dead button. voiceschanged in the hook means
      // a late-arriving voice makes the next press speak.
      setShowFallback(true); setCopyNote(null); return;
    }
    if (sensitive && !window.confirm(language === "bn" ? "এই ব্যক্তিগত লেখাটি Cartesia ক্লাউডে পাঠিয়ে পড়ে শোনাব?" : "Send this private text to Cartesia for cloud reading?")) return;
    setCloudStatus("loading");
    try {
      const response = await fetch("/api/tts/cartesia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text.slice(0, 2500), language }) });
      if (!response.ok) throw new Error(response.status === 422 ? (language === "bn" ? "বাংলা কণ্ঠটি এখনো কনফিগার করা নেই।" : "No suitable voice is configured for this language.") : (language === "bn" ? "ক্লাউডে পড়ে শোনানো যায়নি।" : "Cloud reading is unavailable right now."));
      const url = URL.createObjectURL(await response.blob());
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = url;
      const audio = new Audio(url); audioRef.current = audio;
      audio.onended = () => { releaseSpeech(audioOwner.current); setCloudStatus("completed"); }; audio.onerror = () => { releaseSpeech(audioOwner.current); setCloudStatus(language === "bn" ? "অডিও চালানো যায়নি।" : "Audio could not be played."); };
      claimSpeech({ id: audioOwner.current, stop: () => { audio.pause(); audio.currentTime = 0; setCloudStatus(null); } });
      await audio.play(); setCloudStatus("playing");
    } catch (error) { setShowFallback(true); setCloudStatus(error instanceof Error ? error.message : (language === "bn" ? "ক্লাউডে পড়ে শোনানো যায়নি।" : "Cloud reading is unavailable right now.")); }
  };
  const stop = () => { audioRef.current?.pause(); if (audioRef.current) audioRef.current.currentTime = 0; releaseSpeech(audioOwner.current); speech.stop(); setCloudStatus(null); };
  const pause = () => { audioRef.current?.pause(); speech.pause(); setCloudStatus("paused"); };
  const resume = () => { if (audioRef.current) void audioRef.current.play().then(() => setCloudStatus("playing")).catch(() => setCloudStatus(language === "bn" ? "অডিও চালানো যায়নি।" : "Audio could not be played.")); else speech.resume(); };

  // An explicit "off" in Adapt hides every listen control; null (never chosen) leaves them available on request. Text is unaffected.
  // AAC "speak my message" is her own voice output, not a Listen extra: it stays.
  if (prefs.readAloud === false && !ownVoice) return null;

  return (
    <div className={`inline-flex flex-col gap-2 ${compact ? "pro-read-compact" : ""} ${className}`}>
      <div className="inline-flex flex-wrap items-center gap-2">
        {speech.status === "playing" || cloudStatus === "playing" ? (
          <AppButton variant="ghost" size="sm" onClick={pause} aria-label={actions.pause}>
            <Pause size={15} aria-hidden="true" />
            {actions.pause}
          </AppButton>
        ) : speech.status === "paused" || cloudStatus === "paused" ? (
          <AppButton variant="ghost" size="sm" onClick={resume} aria-label={actions.resume}>
            <Play size={15} aria-hidden="true" />
            {actions.resume}
          </AppButton>
        ) : speech.status === "starting" || cloudStatus === "loading" ? (
          <AppButton variant="ghost" size="sm" disabled>
            <Volume2 size={15} aria-hidden="true" />
            {language === "bn" ? "শুরু হচ্ছে…" : "Starting…"}
          </AppButton>
        ) : (
          <AppButton
            variant="ghost"
            size="sm"
            onClick={() => void start()}
            disabled={!canStart}
            aria-label={label ?? (language === "bn" ? "পড়ে শোনান" : "Read aloud")}
          >
            <Volume2 size={15} aria-hidden="true" />
            {label ?? (language === "bn" ? "পড়ে শোনান" : "Read aloud")}
          </AppButton>
        )}
        {active && (
          <AppButton variant="ghost" size="sm" onClick={stop} aria-label={actions.stop}>
            <Square size={15} aria-hidden="true" />
            {actions.stop}
          </AppButton>
        )}
      </div>

      {speech.voicesLoaded && speech.matchingVoices.length > 0 && <details open={compact ? undefined : true}>
        <summary hidden={!compact} className="cursor-pointer text-xs text-pro-primary">{language === "bn" ? "পড়ার বিকল্প" : "Reading options"}</summary>
      {speech.matchingVoices.length > 1 && (
        <label htmlFor={voiceId} className="flex flex-wrap items-center gap-2 text-sm text-pro-text">
          <span>{actions.voice}</span>
          <select
            id={voiceId}
            value={speech.selectedVoice?.voiceURI ?? ""}
            onChange={(event) => speech.setSelectedVoiceURI(event.target.value)}
            disabled={active}
            className="min-h-11 max-w-full rounded-field border border-pro-control-border bg-pro-elevated px-2 text-pro-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
          >
            {speech.matchingVoices.map((voice) => (
              <option key={`${voice.voiceURI}-${voice.lang}`} value={voice.voiceURI}>
                {voice.name} ({voice.lang})
              </option>
            ))}
          </select>
        </label>
      )}

      {speech.voicesLoaded && speech.matchingVoices.length > 0 && (
        <label htmlFor={rateId} className="flex flex-wrap items-center gap-2 text-sm text-pro-text">
          <span>{actions.rate}</span>
          <input
            id={rateId}
            type="range"
            min="0.75"
            max="1.5"
            step="0.25"
            value={speech.rate}
            onChange={(event) => speech.setRate(Number(event.target.value))}
            disabled={active}
            aria-valuetext={`${speech.rate}×`}
            className="accent-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
          />
          <output htmlFor={rateId}>{speech.rate}×</output>
        </label>
      )}

      </details>}
      {showFallback && (
        <div className="flex max-w-prose flex-col gap-2 rounded-field border border-pro-control-border bg-pro-elevated p-3">
          <p className="flex items-center gap-2 text-sm font-medium text-pro-text">
            <Type size={16} aria-hidden="true" />{fallbackCopy.title}
          </p>
          <p className="text-sm text-pro-muted" lang={ui}>{fallbackCopy.why}</p>
          <p className="text-lg leading-relaxed text-pro-text" lang={language}>{text}</p>
          <div className="inline-flex flex-wrap items-center gap-2">
            <AppButton variant="ghost" size="sm" onClick={() => void copyText()}>
              <Copy size={15} aria-hidden="true" />{fallbackCopy.copy}
            </AppButton>
            <AppButton variant="ghost" size="sm" onClick={() => setShowFallback(false)}>
              {fallbackCopy.close}
            </AppButton>
          </div>
          {copyNote && <p className="text-xs text-pro-muted" role="status" aria-live="polite" lang={ui}>{copyNote}</p>}
        </div>
      )}
      <p className={compact && !active && !cloudStatus && !showFallback && speech.status !== "failed" ? "sr-only" : "text-xs text-pro-muted"} role="status" aria-live="polite" aria-atomic="true" lang={uiLanguage ?? language}>
        {cloudStatus ?? statusCopy[uiLanguage ?? language][speech.status]}
      </p>
    </div>
  );
}
