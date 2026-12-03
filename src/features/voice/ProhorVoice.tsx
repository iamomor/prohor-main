"use client";

import { Keyboard, Loader2, Mic, MicOff, PhoneCall, Repeat2, Square, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useReducer, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/i18n/use-language";
import { applyPreferences, readLocalPreferences, saveLocalPreferences, type ProhorTextScale } from "@/lib/access-preferences";
import { claimAudioSession, releaseAudioSession } from "@/lib/audio-session";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { preferredVoice } from "@/features/adapt/lib/speech-engine";
import { builtInSpeechIsBlocked, canRecordAudio, startRecordedDictation } from "@/features/adapt/lib/recorded-dictation";
import { parseVoiceCommand, type ModuleId, type VoiceAction } from "./voice-commands";
import { idleVoice, micMayBeOpen, voiceReducer } from "./voice-machine";
import {
  commandsForPath,
  confirmedNavigation,
  moduleNames,
  planVoiceAction,
  type ConfirmStep,
  type VoicePlan,
  type Words,
} from "./voice-actions";
import { setVoiceHandoff, takeVoiceHandoff } from "./voice-handoff";
import "./prohor-voice.css";

/** Pages where the circle is never shown: the quick-exit page must look like nothing. */
const hiddenPaths = ["/neutral"];
/** Pages whose words never go to a model (diary and wellbeing stay on her device). */
const privatePaths = /^\/app\/(?:wellbeing|shusthota)(?:\/|$)/u;
const SETTINGS_KEY = "prohor-voice-settings-v1";
const SERVER_CONSENT_KEY = "prohor-dictation-server-consent";
const LISTEN_TIMEOUT_MS = 15_000;
const scales: ProhorTextScale[] = ["default", "large", "extra-large"];

type Settings = { speak: boolean; slow: boolean };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  start(): void; stop(): void; abort(): void;
};
type Pending =
  | { type: "confirm"; step: ConfirmStep; say: Words; previewScale?: ProhorTextScale }
  | { type: "leave"; href: string; say: Words }
  | { type: "suggest"; href: string; say: Words }
  | { type: "clarify"; options: ModuleId[]; say: Words }
  | { type: "help"; say: Words }
  | { type: "urgent"; say: Words }
  | { type: "consent" };

function readSettings(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Settings> | null;
    return { speak: value?.speak !== false, slow: value?.slow === true };
  } catch {
    return { speak: true, slow: false };
  }
}

function recognitionClass(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** A typed or dictated draft she has not sent would be lost by leaving. */
function pageHasUnsavedText() {
  return Array.from(document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("main textarea, main input[type=text], main input:not([type])"))
    .some((field) => !field.readOnly && field.value.trim() !== "" && field.value !== field.defaultValue);
}

function focusEmergencyCall(attempt = 0) {
  const link = Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href="tel:999"], a[href="tel:999"]'))
    .find((element) => element.offsetParent !== null && !element.closest(".prohor-voice"));
  if (link) {
    link.scrollIntoView({ block: "center" });
    link.focus();
    return;
  }
  if (attempt < 20) window.setTimeout(() => focusEmergencyCall(attempt + 1), 150);
}

export function ProhorVoice() {
  const pathname = usePathname() ?? "/";
  if (hiddenPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return null;
  return <VoiceCircle pathname={pathname} />;
}

function VoiceCircle({ pathname }: { pathname: string }) {
  const router = useRouter();
  const { language } = useLanguage();
  const bn = language === "bn";
  const w = useCallback((words: Words) => (bn ? words.bn : words.en), [bn]);
  const [state, dispatch] = useReducer(voiceReducer, idleVoice);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [settings, setSettings] = useState<Settings>({ speak: true, slow: false });
  const [busy, setBusy] = useState(false);
  const panelId = useId();
  const inputId = useId();
  const fab = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const session = useRef(0);
  const recognition = useRef<Recognition | null>(null);
  const recorder = useRef<{ stop(): void; cancel(): void } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const lastReply = useRef<{ text: string; lang: "bn" | "en" } | null>(null);
  const repeats = useRef(0);
  const speechOwner = useRef(Symbol("prohor-voice"));
  const previewBase = useRef<ProhorTextScale | null>(null);
  const previousPath = useRef(pathname);

  // Load her voice settings once mounted (never during server render).
  useEffect(() => {
    const id = window.setTimeout(() => setSettings(readSettings()), 0);
    // Manifest shortcut and deep link: /?voice=1 opens the panel (the microphone still needs her tap).
    if (new URLSearchParams(window.location.search).get("voice") === "1") window.setTimeout(() => setOpen(true), 0);
    return () => window.clearTimeout(id);
  }, []);

  const stopSpeech = useCallback(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    releaseAudioSession(speechOwner.current);
    window.speechSynthesis.cancel();
  }, []);

  /** Close the microphone: every track, every recogniser, the timeout. */
  const stopListening = useCallback(() => {
    window.clearTimeout(timer.current);
    const rec = recognition.current;
    recognition.current = null;
    if (rec) { rec.onresult = null; rec.onend = null; rec.onerror = null; try { rec.abort(); } catch { /* already stopped */ } }
    const rc = recorder.current;
    recorder.current = null;
    if (rc) { try { rc.cancel(); } catch { /* already stopped */ } }
  }, []);

  const stopAll = useCallback(() => {
    stopListening();
    stopSpeech();
    setBusy(false);
    dispatch({ e: "stop" });
  }, [stopListening, stopSpeech]);

  const speak = useCallback((text: string, lang: "bn" | "en", rate?: number) => {
    lastReply.current = { text, lang };
    setStatus(text);
    const quiet = document.documentElement.dataset.quiet === "true";
    if (quiet || !settings.speak || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = preferredVoice(window.speechSynthesis.getVoices(), lang);
    // No voice for the language: show the words only, never read Bangla with an English voice.
    if (!voice) return;
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate ?? (settings.slow ? 0.8 : 1);
    const id = speechOwner.current;
    claimAudioSession({ id, stop: () => window.speechSynthesis.cancel() });
    utterance.onend = () => releaseAudioSession(id);
    utterance.onerror = () => releaseAudioSession(id);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, [settings]);

  const say = useCallback((words: Words) => speak(w(words), bn ? "bn" : "en"), [bn, speak, w]);

  const go = useCallback((href: string) => {
    const [path] = href.split("#");
    if (path === pathname || (href.startsWith("/#") && pathname === "/")) {
      if (href.includes("#")) window.location.hash = href.split("#")[1];
      return;
    }
    router.push(href);
  }, [pathname, router]);

  const cancelPreview = useCallback(() => {
    if (previewBase.current === null) return;
    const prefs = readLocalPreferences();
    applyPreferences({ ...prefs, textScale: previewBase.current });
    previewBase.current = null;
  }, []);

  const execute = useCallback((plan: VoicePlan, fromModel = false) => {
    repeats.current = 0;
    switch (plan.kind) {
      case "urgent": {
        const href = plan.href;
        setPending({ type: "urgent", say: plan.say });
        say(plan.say);
        if (pathname === href) focusEmergencyCall();
        else { setVoiceHandoff({ type: "focus_emergency" }); router.push(href); }
        return;
      }
      case "navigate":
        if (fromModel) {
          // A model suggestion is shown as a question; nothing opens until she confirms.
          const ask = { en: `Did you mean: open ${moduleNames[plan.module].en}?`, bn: `আপনি কি ${moduleNames[plan.module].bn} খুলতে চান?` };
          setPending({ type: "suggest", href: plan.href, say: ask });
          say(ask);
          return;
        }
        if (plan.href.split("#")[0] !== pathname && pageHasUnsavedText()) {
          const ask = { en: "You have unsaved writing on this page. Stay or leave?", bn: "এই পাতায় না-রাখা লেখা আছে। থাকবেন, না চলে যাবেন?" };
          setPending({ type: "leave", href: plan.href, say: ask });
          say(ask);
          return;
        }
        setPending(null);
        say(plan.say);
        go(plan.href);
        return;
      case "confirm": {
        let previewScale: ProhorTextScale | undefined;
        if (plan.step.type === "text_size") {
          const prefs = readLocalPreferences();
          const index = scales.indexOf(prefs.textScale) + plan.step.delta;
          previewScale = scales[Math.max(0, Math.min(scales.length - 1, index))];
          previewBase.current = prefs.textScale;
          applyPreferences({ ...prefs, textScale: previewScale }); // preview only; saved after she confirms
        }
        setPending({ type: "confirm", step: plan.step, say: plan.say, previewScale });
        say(plan.say);
        return;
      }
      case "clarify":
        setPending({ type: "clarify", options: plan.options, say: plan.say });
        say(plan.say);
        return;
      case "local":
        setPending(null);
        if (plan.step === "stop") { stopAll(); setStatus(w(plan.say)); return; }
        if (plan.step === "back") { say(plan.say); router.back(); return; }
        if (plan.step === "help") { setPending({ type: "help", say: plan.say }); say(plan.say); return; }
        if (plan.step === "read") {
          const target = document.querySelector<HTMLElement>("[data-voice-read]") ?? document.querySelector<HTMLElement>("main") ?? document.body;
          const text = (target.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 1500);
          speak(text || w({ en: "There is nothing to read here.", bn: "এখানে পড়ার মতো কিছু নেই।" }), document.documentElement.lang === "en" ? "en" : bn ? "bn" : "en");
          return;
        }
        if (plan.step === "repeat" || plan.step === "slower") {
          const last = lastReply.current;
          if (!last) { say({ en: "Nothing to repeat yet.", bn: "আবার বলার মতো কিছু এখনো নেই।" }); return; }
          repeats.current += 1;
          // A second "repeat", or "slower", says it again more slowly.
          speak(last.text, last.lang, plan.step === "slower" || repeats.current > 1 ? 0.7 : undefined);
          return;
        }
    }
  }, [bn, go, pathname, router, say, speak, stopAll, w]);

  const actionFromModel = (call: { name: string; args: Record<string, unknown> }, reason?: string): VoiceAction => {
    if (reason === "urgent") return { type: "urgent" };
    switch (call.name) {
      case "open_module": return { type: "open", module: call.args.module as ModuleId };
      case "start_draft": return { type: "write", text: String(call.args.text ?? ""), module: "barta" };
      case "search_poth": return { type: "search_poth", text: String(call.args.text ?? "") };
      case "show_help": return { type: "help" };
      case "read_aloud": return { type: "read_aloud" };
      default: return { type: "unknown", text: "" };
    }
  };

  const handle = useCallback(async (raw: string, id: number) => {
    const text = raw.trim().slice(0, 300);
    if (!text) { dispatch({ e: "done", id }); return; }
    let action = parseVoiceCommand(text);
    // Layer 0: the same danger rules Barta uses. Any match opens Shonket before anything else.
    const safety = getBartaSafetyResponse(text, /[ঀ-৿]/u.test(text) ? "bn" : "en");
    if (safety && "reason" in safety && (safety.reason === "urgent_care" || safety.reason === "crisis_support")) action = { type: "urgent" };
    let fromModel = false;
    if (action.type === "unknown" && !privatePaths.test(pathname) && navigator.onLine) {
      setBusy(true);
      try {
        const response = await fetch("/api/ai/voice-intent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcript: text }) });
        const data = (await response.json().catch(() => null)) as { call?: { name: string; args: Record<string, unknown> }; reason?: string; source?: string } | null;
        if (session.current !== id) return; // a newer session started: drop this result
        if (data?.call) {
          const modelAction = actionFromModel(data.call, data.reason);
          if (modelAction.type !== "unknown") { action = modelAction; fromModel = data.source === "model"; }
        }
      } catch { /* offline or blocked: clarify below */ } finally { setBusy(false); }
    }
    if (session.current !== id) return;
    execute(planVoiceAction(action, { pathname }), fromModel);
    dispatch({ e: "done", id });
  }, [execute, pathname]);

  const startListening = useCallback(async () => {
    stopSpeech();
    cancelPreview();
    const id = ++session.current;
    setPending(null);
    setOpen(true);
    dispatch({ e: "press", id });
    const lang = bn ? "bn" : "en";
    const Recognizer = builtInSpeechIsBlocked() ? null : recognitionClass();
    timer.current = window.setTimeout(() => {
      if (session.current !== id) return;
      stopListening();
      dispatch({ e: "stop" });
      setStatus(w({ en: "Stopped listening after 15 seconds. Press the microphone to try again, or type.", bn: "১৫ সেকেন্ড পর শোনা বন্ধ হয়েছে। আবার মাইক চাপুন বা লিখুন।" }));
    }, LISTEN_TIMEOUT_MS);
    if (Recognizer) {
      const rec = new Recognizer();
      recognition.current = rec;
      rec.lang = lang === "bn" ? "bn-BD" : "en-US";
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      let finalText = "";
      rec.onstart = () => { if (session.current === id) { dispatch({ e: "granted", id }); setStatus(w({ en: "Listening…", bn: "শুনছি…" })); } };
      rec.onresult = (event) => {
        if (session.current !== id) return;
        let interim = "";
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal) finalText += result[0].transcript;
          else interim += result[0].transcript;
        }
        setTyped((finalText || interim).trim()); // shown, editable, never stored
      };
      rec.onerror = (event) => {
        if (session.current !== id) return;
        window.clearTimeout(timer.current);
        recognition.current = null;
        dispatch({ e: "error", id });
        setStatus(event.error === "not-allowed" || event.error === "service-not-allowed"
          ? w({ en: "Microphone permission is off. You can type instead.", bn: "মাইকের অনুমতি বন্ধ। চাইলে লিখে দিন।" })
          : w({ en: "I could not hear that. Try again or type.", bn: "শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }));
        input.current?.focus();
      };
      rec.onend = () => {
        if (session.current !== id) return;
        window.clearTimeout(timer.current);
        recognition.current = null;
        if (finalText.trim()) {
          dispatch({ e: "end_speech", id });
          dispatch({ e: "transcript", id, text: finalText });
          void handle(finalText, id);
        } else {
          dispatch({ e: "error", id });
          setStatus(w({ en: "I did not hear anything. Try again or type.", bn: "কিছু শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }));
        }
      };
      try { rec.start(); } catch { dispatch({ e: "error", id }); }
      return;
    }
    if (!canRecordAudio()) {
      window.clearTimeout(timer.current);
      dispatch({ e: "denied", id });
      setStatus(w({ en: "Voice input is not available in this browser. Type your command instead.", bn: "এই ব্রাউজারে কণ্ঠে বলা যায় না। নির্দেশটি লিখে দিন।" }));
      input.current?.focus();
      return;
    }
    if (sessionStorage.getItem(SERVER_CONSENT_KEY) !== "yes") {
      window.clearTimeout(timer.current);
      dispatch({ e: "denied", id });
      setPending({ type: "consent" });
      return;
    }
    let heard = "";
    try {
      recorder.current = await startRecordedDictation({
        language: lang,
        onText: (piece: string) => { if (session.current === id) { heard = `${heard} ${piece}`.trim(); setTyped(heard); } },
        onError: (message: string) => { if (session.current === id) { setStatus(message); dispatch({ e: "error", id }); } },
        onTranscribing: () => { if (session.current === id) dispatch({ e: "end_speech", id }); },
        onEnd: () => {
          if (session.current !== id) return;
          window.clearTimeout(timer.current);
          recorder.current = null;
          if (heard) { dispatch({ e: "transcript", id, text: heard }); void handle(heard, id); }
          else dispatch({ e: "error", id });
        },
      });
      if (session.current === id) { dispatch({ e: "granted", id }); setStatus(w({ en: "Listening… press Stop when you finish.", bn: "শুনছি… শেষ হলে থামুন চাপুন।" })); }
    } catch {
      if (session.current !== id) return;
      window.clearTimeout(timer.current);
      dispatch({ e: "error", id });
      setStatus(w({ en: "The microphone could not start. You can type instead.", bn: "মাইক চালু হয়নি। চাইলে লিখে দিন।" }));
    }
  }, [bn, cancelPreview, handle, stopListening, stopSpeech, w]);

  /** Stop while listening finishes the recording (her words are kept); Cancel throws it away. */
  const finishListening = useCallback(() => {
    if (recognition.current) { try { recognition.current.stop(); } catch { /* ended */ } return; }
    if (recorder.current) { recorder.current.stop(); return; }
    stopAll();
  }, [stopAll]);

  const submitTyped = (event: FormEvent) => {
    event.preventDefault();
    const text = typed.trim();
    if (!text) return;
    stopListening();
    cancelPreview();
    const id = ++session.current;
    dispatch({ e: "typed", id, text });
    void handle(text, id);
  };

  const confirm = () => {
    if (!pending) return;
    if (pending.type === "leave" || pending.type === "suggest") { const href = pending.href; setPending(null); go(href); return; }
    if (pending.type !== "confirm") return;
    const step = pending.step;
    setPending(null);
    if (step.type === "text_size" && pending.previewScale) {
      const prefs = readLocalPreferences();
      const next = { ...prefs, textScale: pending.previewScale };
      saveLocalPreferences(next);
      applyPreferences(next);
      previewBase.current = null;
      window.dispatchEvent(new CustomEvent("prohor-preferences-change", { detail: next }));
      say({ en: "Text size saved on this device.", bn: "লেখার আকার এই ডিভাইসে রাখা হলো।" });
      return;
    }
    if (step.type === "quiet_mode") {
      const next = { ...readLocalPreferences(), quietMode: step.on };
      saveLocalPreferences(next);
      applyPreferences(next);
      window.dispatchEvent(new CustomEvent("prohor-preferences-change", { detail: next }));
      setStatus(w(step.on ? { en: "Quiet mode is on.", bn: "শান্ত মোড চালু।" } : { en: "Quiet mode is off.", bn: "শান্ত মোড বন্ধ।" }));
      return;
    }
    const nav = confirmedNavigation(step, { pathname });
    if (!nav) { say({ en: "Please sign in to use your private diary.", bn: "ব্যক্তিগত ডায়েরির জন্য সাইন ইন করুন।" }); return; }
    setVoiceHandoff(nav.handoff);
    say(step.type === "write" ? { en: "Your words are in the box. Check them and send yourself.", bn: "আপনার কথা বক্সে রাখা হয়েছে। দেখে নিজে পাঠান।" } : { en: "Showing filters you can remove.", bn: "সরানো যায় এমন ফিল্টার দেখানো হচ্ছে।" });
    go(nav.href);
  };

  const cancel = () => { cancelPreview(); setPending(null); stopAll(); setStatus(w({ en: "Cancelled.", bn: "বাতিল করা হয়েছে।" })); };

  const close = useCallback(() => {
    cancelPreview();
    stopAll();
    setPending(null);
    setOpen(false);
    fab.current?.focus();
  }, [cancelPreview, stopAll]);

  // Route change: close the microphone, stop speech, and finish an urgent handoff on the new page.
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    stopListening();
    if (takeVoiceHandoff("focus_emergency")) focusEmergencyCall();
  }, [pathname, stopListening]);

  // Tab hidden, page hidden or unmount: every microphone track and every utterance stops.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") { stopListening(); stopSpeech(); dispatch({ e: "stop" }); } };
    const onPageHide = () => { stopListening(); stopSpeech(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      stopListening();
    };
  }, [stopListening, stopSpeech]);

  // Escape stops and closes, from anywhere inside the panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return; // a page dialog handles its own Escape
      event.preventDefault();
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, open]);

  const listening = micMayBeOpen(state);
  const setSetting = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* private mode: keep for this visit */ }
    if (!next.speak) stopSpeech();
  };
  const label = w({ en: "Talk to PROHOR", bn: "প্রহরের সাথে কথা বলুন" });
  const stateText = busy ? w({ en: "Thinking…", bn: "ভাবছি…" })
    : state.s === "permission" ? w({ en: "Starting microphone…", bn: "মাইক চালু হচ্ছে…" })
      : state.s === "listening" ? w({ en: "Listening", bn: "শুনছি" })
        : state.s === "finalizing" ? w({ en: "Writing down", bn: "লিখছি" })
          : w({ en: "Ready", bn: "প্রস্তুত" });

  return (
    <div className="prohor-voice" lang={language} data-open={open ? "true" : undefined}>
      {open && (
        <div ref={panel} id={panelId} className="prohor-voice-panel" role="region" aria-label={label}>
          <div className="prohor-voice-head">
            <p className="prohor-voice-title"><strong>{w({ en: "Prohor Voice", bn: "প্রহর ভয়েস" })}</strong><span className="prohor-voice-state" data-state={listening ? "listening" : state.s}>{listening ? <Mic size={14} aria-hidden="true" /> : busy ? <Loader2 size={14} aria-hidden="true" /> : null}{stateText}</span></p>
            <button type="button" className="prohor-voice-icon" onClick={close} aria-label={w({ en: "Close Prohor Voice", bn: "প্রহর ভয়েস বন্ধ করুন" })}><X size={20} aria-hidden="true" /></button>
          </div>
          <form className="prohor-voice-form" onSubmit={submitTyped}>
            <label htmlFor={inputId}>{w({ en: "Say or type a command", bn: "বলুন বা লিখুন" })}</label>
            <div className="prohor-voice-row">
              <input ref={input} id={inputId} value={typed} onChange={(event) => setTyped(event.currentTarget.value)} maxLength={300} autoComplete="off" placeholder={w({ en: "e.g. Open Barta", bn: "যেমন: বার্তা খোলো" })} />
              <button type="submit" className="prohor-voice-btn primary" disabled={!typed.trim() || busy}><Keyboard size={17} aria-hidden="true" />{w({ en: "Run", bn: "চালান" })}</button>
            </div>
            <div className="prohor-voice-row">
              {listening
                ? <button type="button" className="prohor-voice-btn" onClick={finishListening}><Square size={16} aria-hidden="true" />{w({ en: "Stop listening", bn: "শোনা থামান" })}</button>
                : <button type="button" className="prohor-voice-btn" onClick={() => void startListening()}><Mic size={17} aria-hidden="true" />{w({ en: "Speak", bn: "বলুন" })}</button>}
              <button type="button" className="prohor-voice-btn" onClick={() => execute(planVoiceAction({ type: "repeat" }, { pathname }))}><Repeat2 size={16} aria-hidden="true" />{w({ en: "Repeat", bn: "আবার বলুন" })}</button>
              <button type="button" className="prohor-voice-btn" onClick={() => execute(planVoiceAction({ type: "help" }, { pathname }))}>{w({ en: "What can I say here?", bn: "এখানে কী বলতে পারি?" })}</button>
            </div>
          </form>

          {pending?.type === "consent" && (
            <div className="prohor-voice-card">
              <p>{w({ en: "This browser cannot turn speech into text by itself. If you agree, PROHOR sends the recording once to Google Gemini to write it down. It is not stored by PROHOR. You can type instead.", bn: "এই ব্রাউজার নিজে কথা লিখতে পারে না। আপনি রাজি হলে প্রহর রেকর্ডিংটি একবার গুগল জেমিনিতে পাঠাবে লেখার জন্য। প্রহর তা রাখে না। চাইলে লিখে দিতে পারেন।" })}</p>
              <div className="prohor-voice-row">
                <button type="button" className="prohor-voice-btn primary" onClick={() => { sessionStorage.setItem(SERVER_CONSENT_KEY, "yes"); setPending(null); void startListening(); }}>{w({ en: "Agree and speak", bn: "রাজি, বলব" })}</button>
                <button type="button" className="prohor-voice-btn" onClick={() => { setPending(null); input.current?.focus(); }}>{w({ en: "Type instead", bn: "লিখে দেব" })}</button>
              </div>
            </div>
          )}
          {pending?.type === "urgent" && (
            <div className="prohor-voice-card urgent">
              <p><strong>{w(pending.say)}</strong></p>
              <a className="prohor-voice-btn danger" href="tel:999"><PhoneCall size={17} aria-hidden="true" />{w({ en: "Call 999", bn: "৯৯৯-এ কল করুন" })}</a>
            </div>
          )}
          {(pending?.type === "confirm" || pending?.type === "leave" || pending?.type === "suggest") && (
            <div className="prohor-voice-card">
              <p>{w(pending.say)}</p>
              {pending.type === "confirm" && pending.step.type === "write" && pending.step.text && <blockquote>{pending.step.text}</blockquote>}
              {pending.type === "confirm" && pending.step.type === "search_poth" && <blockquote>{pending.step.text}</blockquote>}
              <div className="prohor-voice-row">
                {pending.type === "leave"
                  ? <><button type="button" className="prohor-voice-btn primary" onClick={() => setPending(null)}>{w({ en: "Stay", bn: "থাকব" })}</button><button type="button" className="prohor-voice-btn" onClick={confirm}>{w({ en: "Leave", bn: "চলে যাব" })}</button></>
                  : <><button type="button" className="prohor-voice-btn primary" onClick={confirm}>{w({ en: "Confirm", bn: "নিশ্চিত করুন" })}</button><button type="button" className="prohor-voice-btn" onClick={cancel}>{w({ en: "Cancel", bn: "বাতিল" })}</button></>}
              </div>
            </div>
          )}
          {pending?.type === "clarify" && (
            <div className="prohor-voice-card">
              <p>{w(pending.say)}</p>
              <div className="prohor-voice-row">
                {pending.options.map((module) => <button key={module} type="button" className="prohor-voice-btn" onClick={() => execute(planVoiceAction({ type: "open", module }, { pathname }))}>{w(moduleNames[module])}</button>)}
              </div>
            </div>
          )}
          {pending?.type === "help" && (
            <div className="prohor-voice-card">
              <p>{w(pending.say)}</p>
              <ul>{commandsForPath(pathname).map((item) => <li key={item.en}>{w(item)}</li>)}</ul>
            </div>
          )}

          <fieldset className="prohor-voice-settings">
            <legend>{w({ en: "Apa's voice", bn: "আপার কণ্ঠ" })}</legend>
            <label><input type="checkbox" checked={settings.speak} onChange={(event) => setSetting({ speak: event.currentTarget.checked })} />{w({ en: "Speak replies (off in quiet mode)", bn: "উত্তর শুনিয়ে বলুন (শান্ত মোডে বন্ধ)" })}</label>
            <label><input type="checkbox" checked={settings.slow} onChange={(event) => setSetting({ slow: event.currentTarget.checked })} />{w({ en: "Slow voice", bn: "ধীর কণ্ঠ" })}</label>
          </fieldset>
          <p className="prohor-voice-note">{w({ en: "Voice never calls, sends, saves or shares for you. Words are not kept after this visit.", bn: "ভয়েস আপনার হয়ে কল, পাঠানো, সংরক্ষণ বা শেয়ার করে না। এই ভিজিটের পর কথা রাখা হয় না।" })}</p>
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{status}</p>
      <button
        ref={fab}
        type="button"
        className="prohor-voice-fab"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-listening={listening ? "true" : undefined}
        onClick={() => {
          if (listening) { finishListening(); return; }
          if (!open) { setOpen(true); window.setTimeout(() => input.current?.focus(), 0); return; }
          void startListening();
        }}
      >
        {listening ? <MicOff size={24} aria-hidden="true" /> : <Mic size={24} aria-hidden="true" />}
        <span className="prohor-voice-fab-label">{listening ? w({ en: "Stop", bn: "থামুন" }) : label}</span>
      </button>
    </div>
  );
}
