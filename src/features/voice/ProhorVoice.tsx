"use client";

import { AlertCircle, Keyboard, Loader2, Mic, MicOff, PhoneCall, Repeat2, Square, Volume2, X } from "lucide-react";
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
import { commandsForPath, confirmedNavigation, moduleNames, planVoiceAction, type ConfirmStep, type VoicePlan, type Words } from "./voice-actions";
import { clearVoiceHandoffUnlessFor, setVoiceHandoff, takeVoiceHandoff } from "./voice-handoff";
import "./prohor-voice.css";

/** The quick-exit page must look like nothing, so the circle never renders there. */
const hiddenPaths = ["/neutral"];
/** Words spoken on these pages, or about the diary, never go to a model. */
const privatePaths = /^\/app\/(?:wellbeing|shusthota)(?:\/|$)/u;
const privateWords = /diary|ডায়েরি|journal/iu;
const SETTINGS_KEY = "prohor-voice-settings-v1";
const SERVER_CONSENT_KEY = "prohor-dictation-server-consent";
const LISTEN_TIMEOUT_MS = 15_000;
const COLLAPSE_AFTER_MS = 5_000;
const scales: ProhorTextScale[] = ["default", "large", "extra-large"];

type Settings = { speak: boolean; slow: boolean; ai: boolean };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  start(): void; stop(): void; abort(): void;
};
type Pending =
  | { type: "confirm"; step: ConfirmStep; say: Words; previewScale?: ProhorTextScale; from?: ProhorTextScale }
  | { type: "leave"; href: string; say: Words }
  | { type: "suggest"; href: string; say: Words }
  | { type: "clarify"; options: ModuleId[]; say: Words }
  | { type: "help"; say: Words }
  | { type: "urgent"; say: Words }
  | { type: "consent" };

function readSettings(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Settings> | null;
    return { speak: value?.speak !== false, slow: value?.slow === true, ai: value?.ai === true };
  } catch {
    return { speak: true, slow: false, ai: false };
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

/** Retry briefly while the new page streams in. */
function focusWhenReady(find: () => HTMLElement | null | undefined, attempt = 0) {
  const element = find();
  if (element) {
    if (!element.matches("a, button, input, textarea, select, [tabindex]")) element.tabIndex = -1;
    element.focus();
    return;
  }
  if (attempt < 20) window.setTimeout(() => focusWhenReady(find, attempt + 1), 150);
}
const emergencyLink = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href="tel:999"], a[href="tel:999"]'))
  .find((element) => element.offsetParent !== null && !element.closest(".prohor-voice"));
const pageHeading = () => document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("h1");
const draftField = () => document.querySelector<HTMLElement>("[data-voice-target]");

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
  const [heard, setHeard] = useState(""); // her final words, editable; never stored
  const [caption, setCaption] = useState(""); // provisional words while she speaks
  const [fromSpeech, setFromSpeech] = useState(false);
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [settings, setSettings] = useState<Settings>({ speak: true, slow: false, ai: false });
  const [busy, setBusy] = useState(false);
  const panelId = useId();
  const inputId = useId();
  const fab = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const session = useRef(0);
  const recognition = useRef<Recognition | null>(null);
  const recorder = useRef<{ stop(): void; cancel(): void } | null>(null);
  const intentRequest = useRef<AbortController | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const collapseTimer = useRef<number | undefined>(undefined);
  const lastReply = useRef<{ text: string; lang: "bn" | "en" } | null>(null);
  const repeats = useRef(0);
  const speechOwner = useRef(Symbol("prohor-voice"));
  const previewBase = useRef<ProhorTextScale | null>(null);
  const previousPath = useRef(pathname);
  const afterNavigation = useRef<"heading" | "draft" | "emergency" | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const tabId = useRef("");

  useEffect(() => {
    tabId.current = Math.random().toString(36).slice(2);
    const id = window.setTimeout(() => setSettings(readSettings()), 0);
    // Manifest shortcut /?voice=1 opens the panel; the microphone still waits for her tap.
    if (new URLSearchParams(window.location.search).get("voice") === "1") window.setTimeout(() => setOpen(true), 0);
    return () => window.clearTimeout(id);
  }, []);

  const stopSpeech = useCallback(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    releaseAudioSession(speechOwner.current);
    window.speechSynthesis.cancel();
  }, []);

  /** Close the microphone: recogniser, recorder tracks, the timeout, any pending intent request. */
  const stopListening = useCallback(() => {
    window.clearTimeout(timer.current);
    intentRequest.current?.abort();
    intentRequest.current = null;
    const rec = recognition.current;
    recognition.current = null;
    if (rec) { rec.onresult = null; rec.onend = null; rec.onerror = null; try { rec.abort(); } catch { /* already stopped */ } }
    const rc = recorder.current;
    recorder.current = null;
    if (rc) { try { rc.cancel(); } catch { /* already stopped */ } }
    setCaption("");
  }, []);

  const stopAll = useCallback(() => {
    session.current += 1; // any late result from the stopped session is dropped
    stopListening();
    stopSpeech();
    setBusy(false);
    dispatch({ e: "stop" });
  }, [stopListening, stopSpeech]);

  // Two tabs: when one starts listening or speaking, the other stops (one microphone, one voice).
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel("prohor-voice");
    channel.current = bc;
    bc.onmessage = (event: MessageEvent<{ tab?: string }>) => { if (event.data?.tab && event.data.tab !== tabId.current) stopAll(); };
    return () => { bc.close(); channel.current = null; };
  }, [stopAll]);
  const claimTabs = useCallback(() => channel.current?.postMessage({ tab: tabId.current }), []);

  const speak = useCallback((text: string, lang: "bn" | "en", rate?: number) => {
    lastReply.current = { text, lang };
    setReply(text);
    setStatus(text);
    const quiet = document.documentElement.dataset.quiet === "true";
    if (quiet || !settings.speak || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    const voice = preferredVoice(window.speechSynthesis.getVoices(), lang);
    if (!voice) return; // no voice for this language: words on screen only, never Bangla read by an English voice
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate ?? (settings.slow ? 0.8 : 1);
    const id = speechOwner.current;
    claimAudioSession({ id, stop: () => window.speechSynthesis.cancel() });
    claimTabs();
    utterance.onend = () => releaseAudioSession(id);
    utterance.onerror = () => releaseAudioSession(id);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, [claimTabs, settings]);

  const say = useCallback((words: Words) => speak(w(words), bn ? "bn" : "en"), [bn, speak, w]);

  const go = useCallback((href: string, focus: "heading" | "draft" | "emergency") => {
    const [path] = href.split("#");
    if ((path || "/") === pathname) {
      if (href.includes("#")) window.location.hash = href.split("#")[1];
      focusWhenReady(focus === "draft" ? draftField : focus === "emergency" ? emergencyLink : pageHeading);
      return;
    }
    afterNavigation.current = focus;
    router.push(href);
  }, [pathname, router]);

  const cancelPreview = useCallback(() => {
    if (previewBase.current === null) return;
    applyPreferences({ ...readLocalPreferences(), textScale: previewBase.current });
    previewBase.current = null;
  }, []);

  /** After a finished action the panel folds back to the circle; the last result reopens with it. */
  const collapseSoon = useCallback(() => {
    window.clearTimeout(collapseTimer.current);
    collapseTimer.current = window.setTimeout(() => {
      if (!panel.current?.contains(document.activeElement) && !panel.current?.matches(":hover")) setOpen(false);
    }, COLLAPSE_AFTER_MS);
  }, []);

  const execute = useCallback((plan: VoicePlan, fromModel = false) => {
    repeats.current = 0;
    switch (plan.kind) {
      case "urgent":
        setPending({ type: "urgent", say: plan.say });
        say(plan.say);
        if (plan.href !== pathname) setVoiceHandoff({ type: "focus_emergency" }, plan.href);
        go(plan.href, "emergency");
        return;
      case "navigate": {
        if (fromModel) {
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
        go(plan.href, "heading");
        collapseSoon();
        return;
      }
      case "confirm": {
        let previewScale: ProhorTextScale | undefined;
        let from: ProhorTextScale | undefined;
        if (plan.step.type === "text_size") {
          const prefs = readLocalPreferences();
          from = prefs.textScale;
          previewScale = scales[Math.max(0, Math.min(scales.length - 1, scales.indexOf(prefs.textScale) + plan.step.delta))];
          previewBase.current = prefs.textScale;
          applyPreferences({ ...prefs, textScale: previewScale }); // preview only; saved after she confirms
        }
        setPending({ type: "confirm", step: plan.step, say: plan.say, previewScale, from });
        say(plan.say);
        return;
      }
      case "clarify":
        setPending({ type: "clarify", options: plan.options, say: plan.say });
        say(plan.say);
        return;
      case "local":
        setPending(null);
        if (plan.step === "stop") { stopAll(); setReply(w(plan.say)); setStatus(w(plan.say)); return; }
        if (plan.step === "back") { say(plan.say); router.back(); return; }
        if (plan.step === "help") { setPending({ type: "help", say: plan.say }); say(plan.say); return; }
        if (plan.step === "read") {
          const target = document.querySelector<HTMLElement>("[data-voice-read]") ?? document.querySelector<HTMLElement>("main") ?? document.body;
          const text = (target.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 1500);
          speak(text || w({ en: "There is nothing to read here.", bn: "এখানে পড়ার মতো কিছু নেই।" }), bn ? "bn" : "en");
          return;
        }
        if (plan.step === "repeat" || plan.step === "slower") {
          const last = lastReply.current;
          if (!last) { say({ en: "Nothing to repeat yet.", bn: "আবার বলার মতো কিছু এখনো নেই।" }); return; }
          repeats.current += 1;
          speak(last.text, last.lang, plan.step === "slower" || repeats.current > 1 ? 0.7 : undefined); // a second Repeat is slower
          return;
        }
    }
  }, [bn, collapseSoon, go, pathname, router, say, speak, stopAll, w]);

  const handle = useCallback(async (raw: string, id: number) => {
    const text = raw.trim().slice(0, 300);
    if (!text) { dispatch({ e: "done", id }); return; }
    const startPath = pathname;
    let action: VoiceAction = parseVoiceCommand(text);
    // Layer 0: Barta's reviewed danger rules run before anything else and open Shonket's help.
    const safety = getBartaSafetyResponse(text, /[ঀ-৿]/u.test(text) ? "bn" : "en");
    if (safety && "reason" in safety && (safety.reason === "urgent_care" || safety.reason === "crisis_support")) action = { type: "urgent" };
    let fromModel = false;
    // The model sees only unclear, non-private commands, and only when she has turned it on.
    if (action.type === "unknown" && settings.ai && !privatePaths.test(pathname) && !privateWords.test(text) && navigator.onLine) {
      setBusy(true);
      const controller = new AbortController();
      intentRequest.current = controller;
      try {
        const response = await fetch("/api/ai/voice-intent", { method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcript: text }) });
        const data = (await response.json().catch(() => null)) as { call?: { name: string; args: Record<string, unknown> }; reason?: string; source?: string } | null;
        if (session.current !== id || startPath !== window.location.pathname) return; // stale: newer session or another page
        const call = data?.call;
        if (data?.reason === "urgent") action = { type: "urgent" };
        else if (call?.name === "open_module") action = { type: "open", module: call.args.module as ModuleId };
        else if (call?.name === "start_draft") action = { type: "write", text: String(call.args.text ?? ""), module: "barta" };
        else if (call?.name === "search_poth") action = { type: "search_poth", text: String(call.args.text ?? "") };
        else if (call?.name === "show_help") action = { type: "help" };
        else if (call?.name === "read_aloud") action = { type: "read_aloud" };
        fromModel = data?.source === "model" && action.type !== "unknown";
      } catch {
        if (session.current !== id) return; // aborted by Stop or a route change
      } finally {
        if (intentRequest.current === controller) intentRequest.current = null;
        setBusy(false);
      }
    }
    if (session.current !== id) return;
    dispatch({ e: "act", id });
    execute(planVoiceAction(action, { pathname }), fromModel);
    dispatch({ e: "done", id });
  }, [execute, pathname, settings.ai]);

  const startListening = useCallback(async () => {
    stopSpeech();
    cancelPreview();
    stopListening();
    window.clearTimeout(collapseTimer.current);
    const id = ++session.current;
    setPending(null);
    setOpen(true);
    setCaption("");
    claimTabs();
    dispatch({ e: "press", id });
    const lang = bn ? "bn" : "en";
    const fail = (message: Words) => {
      if (session.current !== id) return;
      window.clearTimeout(timer.current);
      recognition.current = null;
      setCaption("");
      dispatch({ e: "error", id });
      setStatus(w(message));
    };
    timer.current = window.setTimeout(() => {
      if (session.current !== id) return;
      stopListening();
      fail({ en: "Stopped listening after 15 seconds. Try again, or type.", bn: "১৫ সেকেন্ড পর শোনা বন্ধ হয়েছে। আবার চেষ্টা করুন বা লিখুন।" });
    }, LISTEN_TIMEOUT_MS);
    const Recognizer = builtInSpeechIsBlocked() ? null : recognitionClass();
    if (Recognizer) {
      const rec = new Recognizer();
      recognition.current = rec;
      rec.lang = lang === "bn" ? "bn-BD" : "en-US";
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      let finalText = "";
      rec.onstart = () => { if (session.current === id) { dispatch({ e: "granted", id }); setStatus(w({ en: "Listening", bn: "শুনছি" })); } };
      rec.onresult = (event) => {
        if (session.current !== id) return;
        let interim = "";
        finalText = "";
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal) finalText += result[0].transcript;
          else interim += result[0].transcript;
        }
        setCaption(`${finalText}${interim}`); // provisional, replaced in place; nothing runs from it
      };
      rec.onerror = (event) => fail(event.error === "not-allowed" || event.error === "service-not-allowed"
        ? { en: "Microphone permission is off for this site. Turn it on in the browser's site settings, or type.", bn: "এই সাইটে মাইকের অনুমতি বন্ধ। ব্রাউজারের সাইট সেটিংসে চালু করুন, বা লিখে দিন।" }
        : event.error === "no-speech" ? { en: "I did not hear anything. Try again or type.", bn: "কিছু শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }
          : event.error === "network" ? { en: "Speech recognition needs a connection on this browser. Type instead.", bn: "এই ব্রাউজারে কথা চেনার জন্য ইন্টারনেট লাগে। লিখে দিন।" }
            : { en: "I could not hear that. Try again or type.", bn: "শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" });
      rec.onend = () => {
        if (session.current !== id) return;
        window.clearTimeout(timer.current);
        recognition.current = null;
        setCaption("");
        const words = finalText.trim();
        if (!words) { fail({ en: "I did not hear anything. Try again or type.", bn: "কিছু শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }); return; }
        dispatch({ e: "end_speech", id });
        dispatch({ e: "transcript", id, text: words });
        setHeard(words); // exactly what the recogniser returned
        setFromSpeech(true);
        void handle(words, id);
      };
      try { rec.start(); } catch { fail({ en: "The microphone could not start. You can type instead.", bn: "মাইক চালু হয়নি। চাইলে লিখে দিন।" }); }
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
    let collected = "";
    try {
      recorder.current = await startRecordedDictation({
        language: lang,
        onText: (piece: string) => { if (session.current === id) collected = `${collected} ${piece}`.trim(); },
        onError: (message: string) => { if (session.current === id) { dispatch({ e: "error", id }); setStatus(message); } },
        onTranscribing: () => { if (session.current === id) { dispatch({ e: "end_speech", id }); setStatus(w({ en: "Writing down what you said…", bn: "আপনার কথা লিখছি…" })); } },
        onEnd: () => {
          if (session.current !== id) return;
          window.clearTimeout(timer.current);
          recorder.current = null;
          if (!collected) { fail({ en: "I did not hear anything. Try again or type.", bn: "কিছু শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }); return; }
          dispatch({ e: "transcript", id, text: collected });
          setHeard(collected);
          setFromSpeech(true);
          void handle(collected, id);
        },
      });
      // This path returns text only after each pause: say so instead of inventing live captions.
      if (session.current === id) { dispatch({ e: "granted", id }); setStatus(w({ en: "Recording. Press Stop when you finish.", bn: "রেকর্ড হচ্ছে। শেষ হলে থামুন চাপুন।" })); }
    } catch {
      fail({ en: "The microphone could not start. You can type instead.", bn: "মাইক চালু হয়নি। চাইলে লিখে দিন।" });
    }
  }, [bn, cancelPreview, claimTabs, handle, stopListening, stopSpeech, w]);

  /** Stop keeps the words already heard; Close throws them away. */
  const finishListening = useCallback(() => {
    if (recognition.current) { try { recognition.current.stop(); } catch { /* ended */ } return; }
    if (recorder.current) { recorder.current.stop(); return; }
    stopAll();
  }, [stopAll]);

  const useText = () => { stopAll(); setFromSpeech(false); window.setTimeout(() => input.current?.focus(), 0); };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = heard.trim();
    if (!text) return;
    stopListening();
    cancelPreview();
    const id = ++session.current;
    dispatch({ e: "typed", id, text });
    void handle(text, id);
  };

  const confirm = () => {
    if (!pending) return;
    if (pending.type === "leave" || pending.type === "suggest") { const href = pending.href; setPending(null); go(href, "heading"); collapseSoon(); return; }
    if (pending.type !== "confirm") return;
    const step = pending.step;
    setPending(null);
    if (step.type === "text_size" && pending.previewScale) {
      const next = { ...readLocalPreferences(), textScale: pending.previewScale };
      saveLocalPreferences(next);
      applyPreferences(next);
      previewBase.current = null;
      window.dispatchEvent(new CustomEvent("prohor-preferences-change", { detail: next }));
      say({ en: "Text size saved on this device. Your account setting changes only in Adapt.", bn: "লেখার আকার এই ডিভাইসে রাখা হলো। অ্যাকাউন্টের সেটিং শুধু অ্যাডাপ্টে বদলায়।" });
      return;
    }
    if (step.type === "quiet_mode") {
      const next = { ...readLocalPreferences(), quietMode: step.on };
      saveLocalPreferences(next);
      applyPreferences(next);
      window.dispatchEvent(new CustomEvent("prohor-preferences-change", { detail: next }));
      stopSpeech();
      const done = step.on ? { en: "Quiet mode is on.", bn: "শান্ত মোড চালু।" } : { en: "Quiet mode is off.", bn: "শান্ত মোড বন্ধ।" };
      setReply(w(done)); setStatus(w(done));
      return;
    }
    const nav = confirmedNavigation(step, { pathname });
    if (!nav) { say({ en: "Please sign in to use your private diary. Your words were not kept.", bn: "ব্যক্তিগত ডায়েরির জন্য সাইন ইন করুন। আপনার কথা রাখা হয়নি।" }); return; }
    setVoiceHandoff(nav.handoff, nav.href.split("#")[0]);
    // Generic confirmation only: her own words are never read aloud unless she asks.
    say(step.type === "write" ? { en: "Your words are in the box. Check them and send or save yourself.", bn: "আপনার কথা বক্সে রাখা হয়েছে। দেখে নিজে পাঠান বা রাখুন।" } : { en: "Showing filters you can remove.", bn: "সরানো যায় এমন ফিল্টার দেখানো হচ্ছে।" });
    go(nav.href, step.type === "write" ? "draft" : "heading");
    collapseSoon();
  };

  const cancel = () => {
    cancelPreview();
    setPending(null);
    stopAll();
    const done = { en: "Cancelled. Nothing changed.", bn: "বাতিল করা হয়েছে। কিছু বদলায়নি।" };
    setReply(w(done)); setStatus(w(done));
    input.current?.focus();
  };

  const close = useCallback(() => {
    cancelPreview();
    stopAll();
    setPending((current) => (current?.type === "confirm" || current?.type === "leave" || current?.type === "suggest" ? null : current));
    setOpen(false);
    window.setTimeout(() => fab.current?.focus(), 0);
  }, [cancelPreview, stopAll]);

  // Route change: close the microphone, drop stale work and handoffs meant for other pages, then focus.
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    session.current += 1;
    stopListening();
    clearVoiceHandoffUnlessFor(pathname);
    const focus = afterNavigation.current;
    afterNavigation.current = null;
    if (takeVoiceHandoff("focus_emergency") || focus === "emergency") focusWhenReady(emergencyLink);
    else if (focus === "draft") focusWhenReady(draftField);
    else if (focus === "heading") focusWhenReady(pageHeading);
  }, [pathname, stopListening]);

  // Hidden tab, page hide, back/forward cache or unmount: every microphone track and utterance stops.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") { stopListening(); stopSpeech(); dispatch({ e: "stop" }); } };
    const onPageHide = () => { stopListening(); stopSpeech(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      stopListening();
      window.clearTimeout(collapseTimer.current);
    };
  }, [stopListening, stopSpeech]);

  // Escape stops and closes, from anywhere, unless a page dialog owns Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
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
  const stateView = busy ? { icon: <Loader2 size={15} aria-hidden="true" />, text: w({ en: "Working it out", bn: "বুঝে নিচ্ছি" }) }
    : state.s === "permission" ? { icon: <Loader2 size={15} aria-hidden="true" />, text: w({ en: "Starting the microphone", bn: "মাইক চালু হচ্ছে" }) }
      : state.s === "listening" ? { icon: <Mic size={15} aria-hidden="true" />, text: w({ en: "Listening", bn: "শুনছি" }) }
        : state.s === "finalizing" ? { icon: <Loader2 size={15} aria-hidden="true" />, text: w({ en: "Writing down", bn: "লিখছি" }) }
          : state.s === "error" ? { icon: <AlertCircle size={15} aria-hidden="true" />, text: w({ en: "Didn't work: try again or type", bn: "হয়নি: আবার বলুন বা লিখুন" }) }
            : { icon: <Keyboard size={15} aria-hidden="true" />, text: w({ en: "Ready: speak or type", bn: "প্রস্তুত: বলুন বা লিখুন" }) };
  const pendingDraft = pending?.type === "confirm" && (pending.step.type === "write" || pending.step.type === "search_poth") ? pending.step.text : null;

  return (
    <div className="prohor-voice" lang={language} data-open={open ? "true" : undefined}>
      {open && (
        <div ref={panel} id={panelId} className="prohor-voice-panel" role="region" aria-label={label}>
          <div className="prohor-voice-head">
            <p className="prohor-voice-title">
              <strong>{w({ en: "Prohor Voice", bn: "প্রহর ভয়েস" })}</strong>
              <span className="prohor-voice-state" data-state={busy ? "busy" : state.s}>{stateView.icon}{stateView.text}</span>
            </p>
            <button type="button" className="prohor-voice-icon" onClick={close} aria-label={w({ en: "Close Prohor Voice", bn: "প্রহর ভয়েস বন্ধ করুন" })}><X size={20} aria-hidden="true" /></button>
          </div>

          {listening && (
            <div className="prohor-voice-caption">
              <p className="prohor-voice-card-label">{w({ en: "Hearing (not final)", bn: "শুনছি (চূড়ান্ত নয়)" })}</p>
              <p className="prohor-voice-caption-text">{caption || "…"}</p>
            </div>
          )}

          <form className="prohor-voice-form" onSubmit={submit}>
            <label htmlFor={inputId}>{fromSpeech ? w({ en: "What I heard (you can edit)", bn: "যা শুনেছি (বদলাতে পারেন)" }) : w({ en: "Type a command", bn: "নির্দেশ লিখুন" })}</label>
            <input
              ref={input}
              id={inputId}
              value={heard}
              onChange={(event) => { setHeard(event.currentTarget.value); cancelPreview(); setPending(null); }}
              maxLength={300}
              autoComplete="off"
              spellCheck={false}
              placeholder={w({ en: "e.g. Open Barta", bn: "যেমন: বার্তা খোলো" })}
            />
            <div className="prohor-voice-row">
              <button type="submit" className="prohor-voice-btn primary" disabled={!heard.trim() || busy}>{fromSpeech ? w({ en: "Use these words", bn: "এই কথাগুলো চালান" }) : w({ en: "Run", bn: "চালান" })}</button>
              {listening
                ? <>
                  <button type="button" className="prohor-voice-btn" onClick={finishListening}><Square size={16} aria-hidden="true" />{w({ en: "Stop", bn: "থামুন" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={useText}><Keyboard size={16} aria-hidden="true" />{w({ en: "Use text", bn: "লিখে দেব" })}</button>
                </>
                : <button type="button" className="prohor-voice-btn" onClick={() => void startListening()}><Mic size={17} aria-hidden="true" />{state.s === "error" || fromSpeech ? w({ en: "Try again", bn: "আবার বলুন" }) : w({ en: "Speak", bn: "বলুন" })}</button>}
            </div>
          </form>

          {pending?.type === "consent" && (
            <div className="prohor-voice-card">
              <p>{w({ en: "This browser cannot turn speech into text by itself. If you agree, PROHOR sends the recording once to Google Gemini to write it down. PROHOR does not store it. You can type instead.", bn: "এই ব্রাউজার নিজে কথা লিখতে পারে না। আপনি রাজি হলে প্রহর রেকর্ডিংটি একবার গুগল জেমিনিতে পাঠাবে লেখার জন্য। প্রহর তা রাখে না। চাইলে লিখে দিতে পারেন।" })}</p>
              <div className="prohor-voice-row">
                <button type="button" className="prohor-voice-btn primary" onClick={() => { sessionStorage.setItem(SERVER_CONSENT_KEY, "yes"); setPending(null); void startListening(); }}>{w({ en: "Agree and speak", bn: "রাজি, বলব" })}</button>
                <button type="button" className="prohor-voice-btn" onClick={() => { setPending(null); input.current?.focus(); }}>{w({ en: "Type instead", bn: "লিখে দেব" })}</button>
              </div>
            </div>
          )}

          {pending && pending.type !== "consent" && (
            <section className={`prohor-voice-card${pending.type === "urgent" ? " urgent" : ""}`} aria-label={w({ en: "What I'll do", bn: "যা করব" })}>
              <p className="prohor-voice-card-label">{w({ en: "What I'll do", bn: "যা করব" })}</p>
              <p>{pending.type === "urgent" ? <strong>{w(pending.say)}</strong> : w(pending.say)}</p>
              {pending.type === "confirm" && pending.step.type === "text_size" && pending.from && pending.previewScale && (
                <p className="prohor-voice-meta">{w({ en: "Now", bn: "এখন" })}: {scaleName(pending.from, bn)} → {w({ en: "Preview", bn: "দেখুন" })}: {scaleName(pending.previewScale, bn)}</p>
              )}
              {pendingDraft && <blockquote>{pendingDraft}</blockquote>}
              {pending.type === "urgent" && <a className="prohor-voice-btn danger" href="tel:999"><PhoneCall size={17} aria-hidden="true" />{w({ en: "Call 999", bn: "৯৯৯-এ কল করুন" })}</a>}
              {(pending.type === "confirm" || pending.type === "suggest") && (
                <div className="prohor-voice-row">
                  <button type="button" className="prohor-voice-btn primary" onClick={confirm}>{w({ en: "Confirm", bn: "নিশ্চিত করুন" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={cancel}>{w({ en: "Cancel", bn: "বাতিল" })}</button>
                </div>
              )}
              {pending.type === "leave" && (
                <div className="prohor-voice-row">
                  <button type="button" className="prohor-voice-btn primary" onClick={() => setPending(null)}>{w({ en: "Stay", bn: "থাকব" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={confirm}>{w({ en: "Leave", bn: "চলে যাব" })}</button>
                </div>
              )}
              {pending.type === "clarify" && (
                <div className="prohor-voice-row">
                  {pending.options.map((id) => <button key={id} type="button" className="prohor-voice-btn" onClick={() => execute(planVoiceAction({ type: "open", module: id }, { pathname }))}>{w(moduleNames[id])}</button>)}
                </div>
              )}
              {pending.type === "help" && <ul>{commandsForPath(pathname).map((item) => <li key={item.en}>{w(item)}</li>)}</ul>}
            </section>
          )}

          {reply && !pending && <p className="prohor-voice-reply">{reply}</p>}
          <div className="prohor-voice-row">
            <button type="button" className="prohor-voice-btn" disabled={!reply} onClick={() => execute(planVoiceAction({ type: "repeat" }, { pathname }))}><Repeat2 size={16} aria-hidden="true" />{w({ en: "Repeat", bn: "আবার বলুন" })}</button>
            <button type="button" className="prohor-voice-btn" disabled={!reply} onClick={() => execute(planVoiceAction({ type: "slower" }, { pathname }))}>{w({ en: "Repeat more slowly", bn: "আস্তে বলুন" })}</button>
            {heard.trim() && <button type="button" className="prohor-voice-btn" onClick={() => speak(heard.trim(), /[ঀ-৿]/u.test(heard) ? "bn" : "en")}><Volume2 size={16} aria-hidden="true" />{w({ en: "Read back what I said", bn: "আমার কথা পড়ে শোনান" })}</button>}
            <button type="button" className="prohor-voice-btn" onClick={() => execute(planVoiceAction({ type: "help" }, { pathname }))}>{w({ en: "What can I say here?", bn: "এখানে কী বলতে পারি?" })}</button>
          </div>

          <details className="prohor-voice-settings">
            <summary>{w({ en: "Voice settings", bn: "ভয়েস সেটিংস" })}</summary>
            <label><input type="checkbox" checked={settings.speak} onChange={(event) => setSetting({ speak: event.currentTarget.checked })} />{w({ en: "Speak short replies (never in quiet mode)", bn: "ছোট উত্তর শুনিয়ে বলুন (শান্ত মোডে নয়)" })}</label>
            <label><input type="checkbox" checked={settings.slow} onChange={(event) => setSetting({ slow: event.currentTarget.checked })} />{w({ en: "Slow voice", bn: "ধীর কণ্ঠ" })}</label>
            <label><input type="checkbox" checked={settings.ai} onChange={(event) => setSetting({ ai: event.currentTarget.checked })} />{w({ en: "Let AI help with unclear commands. Your words go to Google Gemini; diary words never do.", bn: "অস্পষ্ট নির্দেশে এআই সাহায্য করুক। কথা গুগল জেমিনিতে যাবে; ডায়েরির কথা কখনো নয়।" })}</label>
            <p className="prohor-voice-meta">{w({ en: "Hands-free “Hey Prohor”: off. It stays off until an on-device wake engine is tested on this phone.", bn: "হাত ছাড়া “হেই প্রহর”: বন্ধ। এই ফোনে নিজস্ব শোনার ইঞ্জিন পরীক্ষা না হওয়া পর্যন্ত বন্ধ থাকবে।" })}</p>
          </details>
          <p className="prohor-voice-note">{w({ en: "Voice never calls, sends, saves or shares for you. Your words are not kept after this visit.", bn: "ভয়েস আপনার হয়ে কল, পাঠানো, সংরক্ষণ বা শেয়ার করে না। এই ভিজিটের পর আপনার কথা রাখা হয় না।" })}</p>
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{status}</p>
      <button
        ref={fab}
        type="button"
        className="prohor-voice-fab"
        aria-label={listening ? w({ en: "Stop listening", bn: "শোনা থামান" }) : label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-listening={listening ? "true" : undefined}
        onClick={() => (listening ? finishListening() : void startListening())}
      >
        {listening ? <MicOff size={24} aria-hidden="true" /> : <Mic size={24} aria-hidden="true" />}
      </button>
    </div>
  );
}

function scaleName(scale: ProhorTextScale, bn: boolean) {
  const names = { default: ["Standard", "সাধারণ"], large: ["Large", "বড়"], "extra-large": ["Extra large", "আরও বড়"] } as const;
  return names[scale][bn ? 1 : 0];
}
