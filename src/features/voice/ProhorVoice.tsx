"use client";

import { UrgentHelpers } from "@/features/shonket/FirstDayWatch";
import { AlertCircle, Keyboard, Loader2, Mic, Pause, PhoneCall, Play, Repeat2, SendHorizontal, Settings2, Volume2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useReducer, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "@/i18n/use-language";
import { applyPreferences, readLocalPreferences, saveLocalPreferences, type ProhorTextScale } from "@/lib/access-preferences";
import { audioSessionBusy, claimAudioSession, releaseAudioSession } from "@/lib/audio-session";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { preferredVoice } from "@/features/adapt/lib/speech-engine";
import { builtInSpeechIsBlocked, canRecordAudio, recordTurn, startRecordedDictation } from "@/features/adapt/lib/recorded-dictation";
import { transcribeTurn, turnText, whisperOn, type WhisperVia } from "./voice-whisper";
import { proposeAccessPatch, type AccessChange } from "@/features/adapt/lib/access-proposal";
import { previewAccessChanges, restoreSavedAccess, saveAccessChanges } from "@/features/adapt/lib/apply-access-changes";
import { instantCommand, isQuestion, needsDecision, withoutMotionCommand, moduleRequest, parseVoiceCommand, PRIVATE_PATHS as privatePaths, PRIVATE_WORDS as privateWords, questionAction, routeSpoken, type ModuleId, type VoiceAction } from "./voice-commands";
import { idleVoice, micMayBeOpen, voiceReducer } from "./voice-machine";
import { commandsForPath, confirmedNavigation, moduleNames, planVoiceAction, roleForPath, type ConfirmStep, type VoiceHandoff, type VoicePlan, type Words } from "./voice-actions";
import { clearVoiceHandoffUnlessFor, heardItself, setVoiceHandoff, takeVoiceHandoff, VOICE_OPEN_EVENT, VOICE_SAY_EVENT, VOICE_START_EVENT, VOICE_WARM_EVENT } from "./voice-handoff";
import { answerTask, isNo, isYes, startTask, statusWords, taskFormHref, type TaskContext, type TaskStep } from "./voice-tasks";
import { loadTaskContext, runRequests } from "./voice-run";
import { aboutModule, aboutQuestion, aboutSummary, pickModule } from "./voice-about";
import type { ModuleId as CatalogModule } from "@/features/product/feature-catalog";
import { fetchReadBack, speechChunks } from "./voice-speak";
import { chime } from "./voice-chime";
import { easeLevel, primeAudio, trackAudio } from "./voice-level";
import { toVoiceAction, type VoiceToolCall } from "./voice-intent";
import { createWakeTurn, findWake, handsFreeStep, isEcho, saidDone, TAP_TIMING, tapSilenceMs, WAKE_TIMING, type Clock, type HandsFree, type WakeTurn } from "./voice-wake";
import { installWakeLanguage, startWakeListener, wakeSupport, type WakeListener, type WakeSupport } from "./wake-listener";
import "./prohor-voice.css";

/** The quick-exit page must look like nothing, so the circle never renders there. */
const hiddenPaths = ["/neutral"];
const SETTINGS_KEY = "prohor-voice-settings-v1";
const SERVER_CONSENT_KEY = "prohor-dictation-server-consent";
/** First tap on the floating talk button: consent card before any microphone start (session only). */
const MIC_CONSENT_KEY = "prohor-voice-mic-consent";
/** Her answer about Whisper, kept on this device ("yes"/"no"). sessionStorage marks that this visit already asked. */
// Whisper writes every spoken turn when the server has it; the browser's own listening is the fallback. Never asked:
// only the Voice settings switch turns it off on this device.
const WHISPER_OFF_KEY = "prohor-voice-whisper-off";
const whisperUsed = () => { try { return localStorage.getItem(WHISPER_OFF_KEY) !== "1"; } catch { return true; } };
const COLLAPSE_AFTER_MS = 5_000;
/** A hands-free result stays readable this long, across its own navigation, then the card folds away. */
const HANDS_FREE_COLLAPSE_MS = 2_800;
/** The recogniser closing this often means it cannot keep listening here. */
/** Said over PROHOR's reply: stop talking and listen (no request of its own). */
const BARGE_STOP = /^(?:থামো|থামুন|থাম|চুপ|চুপ করো|এক মিনিট|stop|wait|hold on)$/iu;
const RESTART_LIMIT = { count: 5, withinMs: 10_000 };
const scales: ProhorTextScale[] = ["default", "large", "extra-large", "huge"];
const clock: Clock = { now: () => performance.now(), set: (fn, ms) => window.setTimeout(fn, ms), clear: (id) => window.clearTimeout(id) };
const clearCommand = (command: string) => {
  const action = parseVoiceCommand(command);
  return action.type !== "write" && action.type !== "search_poth" && action.type !== "unknown";
};
// Spoken answers while a card waits; anything else is treated as a new request.
const LEAVE = /^(?:leave|go|go ahead|চলে যা\S*|যাও|যান|যাব|যাবো)$/iu;
const STAY = /^(?:stay|থাকো|থাকেন|থাকুন|থাকব|থাকবো|থাক)$/iu;
const APPEND = /^(?:add|append|add (?:them|it)|যোগ(?: কর\S*)?)$/iu;
const REPLACE = /^(?:replace|replace it|বদলে (?:দাও|দেন|দিন)|বদলাও|বদলান|নতুন)$/iu;
const PAUSE_WAKE = /^(?:stop listening|pause|pause wake|pause listening|শোনা বন্ধ(?: করো)?|বিরতি)$/iu;

/** cloudWake: her explicit opt-in to online standby listening where on-device recognition is missing. */
/** aiChosen: she set the decision step herself. Before 26 Dec 2026 it was off by default and saved as off without her choosing. */
type Settings = { speak: boolean; slow: boolean; ai: boolean; aiChosen?: boolean; wake: boolean; longPause: boolean; wakeOffer: boolean; cloudWake: boolean };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  start(): void; stop(): void; abort(): void;
};
type Pending =
  | { type: "confirm"; step: ConfirmStep; say: Words; previewScale?: ProhorTextScale; from?: ProhorTextScale }
  | { type: "leave"; href: string; say: Words; handoff?: VoiceHandoff; focus?: "heading" | "draft" }
  | { type: "suggest"; href: string; say: Words }
  | { type: "clarify"; options: ModuleId[]; say: Words }
  | { type: "draft_conflict"; text: string; say: Words }
  /** Adapt A1: several settings from one sentence, each previewed and chosen before saving. */
  | { type: "settings"; changes: AccessChange[]; chosen: string[]; say: Words }
  | { type: "help"; say: Words }
  | { type: "urgent"; say: Words }
  /** whisper: the notice for sending her finished turns to OpenAI Whisper (answerable by voice: the browser still listens). */
  | { type: "consent" }
  /** Hey Prohor Phase 1 task: asking for a detail, or a read-back waiting for her yes. */
  | { type: "task"; step: Extract<TaskStep, { kind: "ask" | "confirm" }>; say: Words; ctx: TaskCtx }
  /** "What can I get here?": PROHOR's parts from the feature catalog; she picks one to hear more. */
  | { type: "about"; say: Words; choices: Words[]; order: CatalogModule[] }
  /** "Turn on Hey Prohor" by voice: what standby means was read to her; it starts only on her yes. */
  | { type: "wake_consent"; say: Words; cloud: boolean };
type TaskCtx = TaskContext & { accountId: string | null };
/** Quiet this long and her words so far are written down and placed early (her turn still ends only at tapSilenceMs). */
const EARLY_MS = 1_000;
const TASK_ACTIONS = new Set<VoiceAction["type"]>(["save_measurement", "book_visit", "share_record", "request_status", "stop_sharing", "ask_barta", "create_account", "sign_in", "read_record", "note_activity", "save_mood", "save_diary", "message_doctor", "log_water", "set_pregnancy"]);
/** After these save, their page opens so she sees the result. */
const SHOW_AFTER = new Set<VoiceAction["type"]>(["log_water", "set_pregnancy", "save_mood", "save_diary"]);
const NO_CONTEXT: TaskCtx = { role: "other", accountId: null, pregnancies: [], providers: [], hemoglobin: null, requests: [] };
/** Cards that wait for her answer: in hands-free a short follow-up window listens for it. */
/** A task step asking for her password: never shown, never read back. */
const isSecret = (p: Pending | null) => p?.type === "task" && p.step.kind === "ask" && p.step.secret === true;
/** A task step whose answer is said in English (an email or password), whatever the page language. */
const listensInEnglish = (p: Pending | null) => p?.type === "task" && p.step.kind === "ask" && p.step.listen === "en";
const asksForAnswer = (p: Pending | null): boolean => p !== null && ["confirm", "leave", "suggest", "clarify", "draft_conflict", "settings", "task", "about", "wake_consent"].includes(p.type);

function readSettings(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<Settings> | null;
    return { speak: value?.speak !== false, slow: value?.slow === true, ai: value?.aiChosen !== true || value.ai !== false, aiChosen: value?.aiChosen === true, wake: value?.wake === true, longPause: value?.longPause === true, wakeOffer: value?.wakeOffer !== false, cloudWake: value?.cloudWake === true };
  } catch {
    return { speak: true, slow: false, ai: true, wake: false, longPause: false, wakeOffer: true, cloudWake: false };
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
    .some((field) => !field.readOnly && !field.dataset.sent && field.value.trim() !== "" && field.value !== field.defaultValue);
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
const bartaComposer = () => document.querySelector<HTMLTextAreaElement | HTMLInputElement>('[data-voice-target="barta"], #barta-question');
/** A question Barta is already answering stays in its box until the answer comes: that is not a draft. */
const bartaHasDraft = () => { const field = bartaComposer(); return Boolean(field && !field.dataset.sent && field.value.trim()); };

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
  const [hf, hfStep] = useReducer(handsFreeStep, "disabled" as HandsFree);
  const [support, setSupport] = useState<WakeSupport | null>(null);
  const [micBlocked, setMicBlocked] = useState(false);
  const [open, setOpen] = useState(false);
  // The FAB must not sit over a modal dialog/panel or the page's bottom
  // controls (side panel, save bars). Behaviour only: it steps aside
  // while either is in the way and returns on scroll-up/close. Never
  // while its own panel is open or it is listening.
  const [obscured, setObscured] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const modal = document.querySelector('dialog[open][aria-modal="true"]');
      const root = document.documentElement;
      const nearBottom = root.scrollHeight > window.innerHeight + 240
        && window.innerHeight + window.scrollY >= root.scrollHeight - 120;
      setObscured(Boolean(modal) || nearBottom);
    };
    const queue = () => { if (!frame) frame = window.requestAnimationFrame(check); };
    check();
    const observer = new MutationObserver(queue);
    observer.observe(document.body, { attributes: true, attributeFilter: ["open"], childList: true, subtree: true });
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => { observer.disconnect(); window.removeEventListener("scroll", queue); window.removeEventListener("resize", queue); if (frame) window.cancelAnimationFrame(frame); };
  }, []);
  const openRef = useRef(false);
  useEffect(() => { openRef.current = open; }, [open]);
  const [typing, setTyping] = useState(false); // she asked to type: the text box stays open
  const [showSettings, setShowSettings] = useState(false);
  const [heard, setHeard] = useState(""); // her final words, editable; never stored
  const [caption, setCaption] = useState(""); // provisional words while she speaks
  const [fromSpeech, setFromSpeech] = useState(false);
  const [reply, setReply] = useState("");
  const [placed, setPlaced] = useState<{ text: string; module: "barta" | "shusthota" } | null>(null); // the exact words just placed, to check at a glance
  const [status, setStatus] = useState("");
  const [pending, setPendingState] = useState<Pending | null>(null);
  const [settings, setSettings] = useState<Settings>({ speak: true, slow: false, ai: true, wake: false, longPause: false, wakeOffer: true, cloudWake: false });
  const [busy, setBusy] = useState(false);
  const panelId = useId();
  const inputId = useId();
  const fab = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const session = useRef(0);
  const recognition = useRef<Recognition | null>(null);
  // OpenAI Whisper writes her finished turn when the server has it and she agreed; the browser still listens live.
  const whisper = useRef<WhisperVia | null>(null); // which service writes her turns; null when Whisper is off
  const [whisperShown, setWhisperShown] = useState<WhisperVia | null>(null); // the same, for what the panel says
  const [whisperYes, setWhisperYes] = useState(true); // the Voice settings switch
  const setWhisper = useCallback((on: boolean) => {
    try { if (on) localStorage.removeItem(WHISPER_OFF_KEY); else localStorage.setItem(WHISPER_OFF_KEY, "1"); } catch { /* private mode: on again next visit */ }
    setWhisperYes(on);
  }, []);
  /** The decision for her words so far, asked during her closing pause. */
  const earlyDecision = useRef<{ text: string; reply: ReturnType<typeof askDecision> } | null>(null);
  const turnRecording = useRef<ReturnType<typeof recordTurn> | null>(null);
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
  // Hands-free: one listener and one turn at a time; every callback checks it is still the current one.
  const wake = useRef<WakeListener | null>(null);
  const turn = useRef<WakeTurn | null>(null);
  const turnIsFollowUp = useRef(false);
  const spokenTurn = useRef(false); // the command being handled came from hands-free speech
  const userPaused = useRef(false);
  const rearmTimer = useRef<number | undefined>(undefined);
  const restarts = useRef<number[]>([]);
  const pendingNow = useRef<Pending | null>(null);
  const settingsNow = useRef(settings);
  const supportNow = useRef<WakeSupport | null>(null);
  const pathNow = useRef(pathname);
  const answers = useRef<{ confirm(): void; cancel(): void; stay(): void; draft(mode: "append" | "replace"): void } | null>(null);

  const setPending = useCallback((next: Pending | null) => { pendingNow.current = next; setPendingState(next); }, []);
  useEffect(() => { settingsNow.current = settings; }, [settings]);
  useEffect(() => { supportNow.current = support; }, [support]);
  useEffect(() => { pathNow.current = pathname; }, [pathname]);

  useEffect(() => {
    tabId.current = Math.random().toString(36).slice(2);
    const id = window.setTimeout(() => setSettings(readSettings()), 0);
    // Manifest shortcut /?voice=1 opens the panel; the microphone still waits for her tap.
    if (new URLSearchParams(window.location.search).get("voice") === "1") window.setTimeout(() => setOpen(true), 0);
    return () => window.clearTimeout(id);
  }, []);

  // Voice-only use: after PROHOR asks her something out loud, the microphone reopens once it has finished speaking.
  const spoken = useRef(0); // id of the last reply started
  const speaking = useRef(0); // id of the reply still being said, 0 when quiet
  const misses = useRef(0);
  const stopReply = useRef<(() => void) | null>(null); // the hosted reply playing now; a newer reply or her click ends it
  const [talking, setTalking] = useState(false); // the orb shows PROHOR speaking
  const whenQuiet = useRef<((carry: string) => void) | null>(null);
  const voiceTurn = useRef(false);
  const listenRef = useRef<(carry?: string) => void>(() => {});
  const bartaMore = useRef(false); // Barta's answer just asked "anything else?"
  const bartaTalk = useRef(false); // she is in a spoken exchange with Barta: nothing else interrupts it

  // The orb moves with PROHOR's voice while it replies and is still otherwise: no idle animation.
  // Values go straight to CSS variables on the orb, so a frame never re-renders React.
  const orbRef = useRef<HTMLSpanElement>(null);
  const panelOrbRef = useRef<HTMLSpanElement>(null); // the same orb, large, inside the open panel
  const orbMotion = useRef({ turn: 0, level: 0, target: 0, frame: 0 });
  const drawOrb = useCallback((level: number) => {
    const m = orbMotion.current;
    m.turn = (m.turn + 0.3 + level * 4) % 360;
    for (const orb of [orbRef.current, panelOrbRef.current]) {
      orb?.style.setProperty("--level", level.toFixed(3));
      orb?.style.setProperty("--turn", `${m.turn.toFixed(1)}deg`);
    }
  }, []);
  /** For a voice the page cannot measure (the device's own voice, or before sound analysis is allowed): a speech-like pulse. */
  const pulseOrb = useCallback(() => {
    const m = orbMotion.current;
    if (m.frame || stillMotion()) return;
    const tick = () => {
      const base = 0.22 + 0.2 * Math.abs(Math.sin(performance.now() / 170));
      m.level = easeLevel(m.level, Math.max(base, m.target));
      m.target *= 0.9;
      drawOrb(m.level);
      m.frame = requestAnimationFrame(tick);
    };
    m.frame = requestAnimationFrame(tick);
  }, [drawOrb]);
  const stopOrb = useCallback(() => {
    const m = orbMotion.current;
    cancelAnimationFrame(m.frame);
    m.frame = 0; m.level = 0; m.target = 0;
    drawOrb(0);
  }, [drawOrb]);

  // Interrupting PROHOR: while it answers someone who is talking by voice, a listener waits for her own words.
  const byVoice = useRef(false); // her last turn was spoken (not typed); only then does PROHOR listen while speaking
  const barge = useRef<Recognition | null>(null);
  const bargeHeard = useRef(""); // her words heard over the reply that were too short to interrupt it
  const startBargeRef = useRef<(text: string) => void>(() => {}); // restarts the listener if the browser closes it mid-reply
  const stopBarge = useCallback(() => {
    const rec = barge.current;
    barge.current = null;
    bargeHeard.current = "";
    if (rec) { rec.onresult = null; rec.onend = null; rec.onerror = null; try { rec.abort(); } catch { /* ended */ } }
  }, []);

  const quietNow = useCallback((n: number) => {
    if (n !== speaking.current) return; // a newer reply is still speaking
    speaking.current = 0;
    setTalking(false);
    // Words she began saying before the reply ended are kept for her turn ("মর্জিনা" said over "আপনার নাম কী?").
    const carry = bargeHeard.current;
    stopBarge();
    stopOrb();
    const next = whenQuiet.current; whenQuiet.current = null;
    if (next) window.setTimeout(() => next(carry), carry ? 0 : 300);
  }, [stopBarge, stopOrb]);
  const stopSpeech = useCallback(() => {
    whenQuiet.current = null;
    speaking.current = 0;
    setTalking(false);
    stopBarge();
    stopOrb();
    const playing = stopReply.current; stopReply.current = null; playing?.();
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    releaseAudioSession(speechOwner.current);
    window.speechSynthesis.cancel();
  }, [stopBarge, stopOrb]);

  /**
   * While PROHOR says `text`, listen for her talking over it. Its own voice coming back through the microphone is
   * ignored (isEcho); her words stop the reply at once and become the start of her turn, so she need not repeat them.
   */
  const startBarge = useCallback((text: string) => {
    const Recognizer = builtInSpeechIsBlocked() ? null : recognitionClass();
    if (!Recognizer || barge.current) return;
    const rec = new Recognizer();
    rec.lang = bn ? "bn-BD" : "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      if (barge.current !== rec) return;
      // Her words are the newest results that are not PROHOR's own voice.
      let mine = "";
      for (let i = event.results.length - 1; i >= 0; i -= 1) {
        const piece = event.results[i][0].transcript;
        if (isEcho(piece, text)) break;
        mine = `${piece} ${mine}`;
      }
      mine = mine.trim();
      bargeHeard.current = mine;
      const stop = BARGE_STOP.test(mine);
      if (!stop && mine.split(/\s+/u).length < 2) return; // one stray word is not enough to cut her reply off
      stopSpeech(); // also closes this listener
      listenRef.current(stop ? "" : mine);
    };
    rec.onend = () => { if (barge.current === rec) { barge.current = null; if (speaking.current) startBargeRef.current(text); } }; // the recogniser closed itself mid-reply: listen on
    rec.onerror = () => undefined; // no-speech while she just listens is normal; onend decides
    barge.current = rec;
    try { rec.start(); } catch { barge.current = null; }
  }, [bn, stopSpeech]);
  useEffect(() => { startBargeRef.current = startBarge; }, [startBarge]);

  /** Close the tap-to-talk microphone: recogniser, recorder tracks, the timeout, any pending intent request. */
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
    const turn = turnRecording.current;
    turnRecording.current = null;
    void turn?.then((clip) => clip?.cancel());
    setCaption("");
  }, []);

  /** Close the hands-free microphone and drop the current hands-free turn. */
  const stopWake = useCallback(() => {
    window.clearTimeout(rearmTimer.current);
    turn.current?.cancel();
    turn.current = null;
    const listener = wake.current;
    wake.current = null;
    listener?.abort();
  }, []);

  const stopAll = useCallback(() => {
    session.current += 1; // any late result from the stopped session is dropped
    stopListening();
    stopSpeech();
    setBusy(false);
    dispatch({ e: "stop" });
  }, [stopListening, stopSpeech]);

  const claimTabs = useCallback(() => channel.current?.postMessage({ tab: tabId.current }), []);

  const speak = useCallback((text: string, lang: "bn" | "en", rate?: number) => {
    lastReply.current = { text, lang };
    setReply(text);
    setStatus(text);
    const quiet = document.documentElement.dataset.quiet === "true";
    if (quiet || !settings.speak || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    const voice = preferredVoice(window.speechSynthesis.getVoices(), lang);
    // A newer reply replaces whatever PROHOR was still saying, at once (she picked something else).
    { const playing = stopReply.current; stopReply.current = null; whenQuiet.current = null; speaking.current = 0; stopBarge(); playing?.(); }
    const n = ++spoken.current;
    speaking.current = n; // until quietNow(n)
    setTalking(true);
    if (byVoice.current) startBarge(text); // she can talk over the reply
    // Never listen to her own reply: hands-free waits until the reply has finished (it re-arms after).
    if (!voice) {
      // No device voice for this language (never Bangla read by an English voice): the hosted voice reads it;
      // if that fails, the words stay on screen.
      // Long replies (a Barta answer) are read piece by piece, fetching the next piece while one plays.
      const pieces = speechChunks(text);
      const fetched: (Promise<Blob | null> | undefined)[] = [];
      const piece = (i: number) => (fetched[i] ??= fetchReadBack(pieces[i], lang));
      const id = speechOwner.current;
      let stopped = false;
      let playing: HTMLAudioElement | null = null;
      const finish = () => { releaseAudioSession(id); quietNow(n); };
      const play = async (i: number) => {
        const blob = i < pieces.length ? await piece(i) : null;
        // No voice, the end, stopped, or a newer reply replaced this one.
        if (!blob || stopped || lastReply.current?.text !== text) { if (!stopped) finish(); return; }
        if (i + 1 < pieces.length) void piece(i + 1);
        if (i === 0) {
          if (wake.current && turn.current?.phase === "ready") stopWake();
          claimAudioSession({ id, stop: () => { stopped = true; playing?.pause(); finish(); } });
          stopReply.current = () => { stopped = true; playing?.pause(); finish(); };
        }
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        playing = audio;
        audio.playbackRate = rate ?? (settings.slow ? 0.8 : 1);
        // The orb follows this reply's real loudness; if the browser does not allow measuring it yet, it pulses.
        const stopLevel = stillMotion() ? null : trackAudio(audio, drawOrb);
        if (!stopLevel) pulseOrb();
        const next = () => { stopLevel?.(); URL.revokeObjectURL(url); void play(i + 1); };
        audio.onended = next; audio.onerror = next;
        void audio.play().catch(next);
      };
      void play(0);
      return;
    }
    if (wake.current && turn.current?.phase === "ready") stopWake();
    stopReply.current = null;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate ?? (settings.slow ? 0.8 : 1);
    const id = speechOwner.current;
    claimAudioSession({ id, stop: () => window.speechSynthesis.cancel() });
    claimTabs();
    utterance.onend = () => { releaseAudioSession(id); quietNow(n); };
    utterance.onerror = () => { releaseAudioSession(id); quietNow(n); };
    // The device voice cannot be measured: the orb pulses, with a lift on each spoken word.
    utterance.onboundary = () => { orbMotion.current.target = 0.55 + Math.random() * 0.35; };
    pulseOrb();
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, [claimTabs, drawOrb, pulseOrb, quietNow, settings, startBarge, stopBarge, stopWake]);

  const say = useCallback((words: Words) => speak(w(words), bn ? "bn" : "en"), [bn, speak, w]);
  // A page asks the panel to read something she asked for by voice (Barta's answer and its source).
  const speakRef = useRef(speak);
  /** The hands-free switches, for a spoken yes (the functions are defined with the settings UI below). */
  const wakeSwitch = useRef<{ local: () => Promise<void>; cloud: () => void }>({ local: async () => {}, cloud: () => {} });
  useEffect(() => { speakRef.current = speak; }, [speak]);
  useEffect(() => {
    const onSay = (event: Event) => {
      const detail = (event as CustomEvent<{ text?: unknown; lang?: unknown; more?: unknown }>).detail;
      if (typeof detail?.text !== "string" || !detail.text.trim()) return;
      speakRef.current(detail.text.trim(), detail.lang === "en" ? "en" : "bn");
      // Barta asked "anything else?": listen once when it has been said —
      // but only inside a voice session she opened herself. A typed chat
      // with read-aloud must never pop the panel over her composer.
      if (detail.more === true && openRef.current) {
        bartaMore.current = true;
        const listen = () => { if (openRef.current) listenRef.current(); }; // she may have closed the panel meanwhile
        if (speaking.current) whenQuiet.current = listen; else window.setTimeout(listen, 300);
      }
    };
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ settings?: unknown }>).detail;
      setOpen(true);
      if (detail?.settings === true) setShowSettings(true);
    };
    window.addEventListener(VOICE_SAY_EVENT, onSay);
    window.addEventListener(VOICE_OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener(VOICE_SAY_EVENT, onSay);
      window.removeEventListener(VOICE_OPEN_EVENT, onOpen);
    };
  }, []);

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
    if (pendingNow.current?.type === "settings") restoreSavedAccess();
    if (previewBase.current === null) return;
    applyPreferences({ ...readLocalPreferences(), textScale: previewBase.current });
    previewBase.current = null;
  }, []);

  /** After a finished action the panel folds back to the circle; the last result reopens with it. */
  const collapseSoon = useCallback((ms = COLLAPSE_AFTER_MS) => {
    window.clearTimeout(collapseTimer.current);
    collapseTimer.current = window.setTimeout(() => {
      if (!panel.current?.contains(document.activeElement) && !panel.current?.matches(":hover")) setOpen(false);
    }, ms);
  }, []);

  /** Hands-free may listen only with her opt-in, on-device recognition (or her online opt-in), this tab in front and a non-private page. */
  const wakeAllowed = useCallback(() => settingsNow.current.wake && !userPaused.current
    && (supportNow.current === "available" || (supportNow.current === "remote_only" && settingsNow.current.cloudWake))
    && document.visibilityState === "visible" && !privatePaths.test(pathNow.current), []);

  // Declared before use through a ref so the listener callbacks always reach the newest version.
  const armRef = useRef<(followUp?: boolean) => void>(() => {});
  const onTurnResultRef = useRef<(text: string, id: number) => void>(() => {});

  const armWake = useCallback((followUp = false) => {
    window.clearTimeout(rearmTimer.current);
    if (!wakeAllowed()) return;
    // Wait for her reply, Barta playback, read-aloud or other dictation to finish before listening again.
    // speaking.current covers a hosted reply that is still being fetched, before its audio starts.
    if (window.speechSynthesis?.speaking || speaking.current || audioSessionBusy() || recognition.current || recorder.current) {
      rearmTimer.current = window.setTimeout(() => armRef.current(followUp), 400);
      return;
    }
    stopWake();
    const listen = (t: WakeTurn) => {
      const listener = startWakeListener({
        lang: bn ? "bn-BD" : "en-US",
        local: supportNow.current === "available",
        onStart: () => { if (turn.current === t) { hfStep("armed"); if (followUp) hfStep("wake"); } },
        onHeard: (all, settled) => { if (turn.current === t) t.heard(all, settled); },
        onSpeech: () => { if (turn.current !== t) return; t.activity(); if (t.phase === "listening") hfStep("speech"); },
        onEnd: () => {
          if (turn.current !== t) return;
          wake.current = null;
          t.end();
          if (turn.current !== t || t.phase === "done") return;
          // The recogniser closed by itself (silence, a pause in the provider): keep the same turn going.
          const now = performance.now();
          restarts.current = [...restarts.current.filter((at) => now - at < RESTART_LIMIT.withinMs), now];
          if (restarts.current.length >= RESTART_LIMIT.count) {
            stopWake();
            hfStep("unsupported");
            setStatus(w({ en: "Hands-free stopped: this browser keeps closing the microphone. Tap the orb to talk, or type.", bn: "হাত ছাড়া শোনা বন্ধ: এই ব্রাউজার বারবার মাইক বন্ধ করছে। অর্বে চাপুন বা লিখুন।" }));
            return;
          }
          rearmTimer.current = window.setTimeout(() => { if (turn.current === t) listen(t); }, 150);
        },
        onError: (error) => {
          if (turn.current !== t) return;
          if (error === "no-speech" || error === "aborted") return; // onEnd restarts
          stopWake();
          if (error === "not-allowed" || error === "service-not-allowed") {
            hfStep("blocked");
            setStatus(w({ en: "The microphone is not available to PROHOR. Tap to resume, or allow it in the browser's site settings.", bn: "প্রহর মাইক পাচ্ছে না। আবার চালু করতে চাপুন, বা ব্রাউজারের সাইট সেটিংসে অনুমতি দিন।" }));
          } else if (error === "audio-capture") {
            hfStep("pause");
            setStatus(w({ en: "No microphone found. Reconnect it, then press Resume.", bn: "মাইক পাওয়া যায়নি। আবার লাগিয়ে চালু করুন চাপুন।" }));
          } else if (supportNow.current === "available") {
            // On-device listening failed after all: offer the online opt-in instead of a dead end.
            hfStep("disable");
            setSupport("remote_only");
            const next = { ...settingsNow.current, wake: false, wakeOffer: true };
            settingsNow.current = next; setSettings(next);
            try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
            setStatus(w({ en: "On-device listening is not available here. You can turn on “Hey Prohor” online in the voice panel, or tap the orb to talk.", bn: "এখানে ডিভাইসে শোনা যাচ্ছে না। ভয়েস প্যানেলে অনলাইনে “হেই প্রহর” চালু করতে পারেন, বা অর্বে চাপুন।" }));
          } else {
            hfStep("pause"); // shows Resume
            setStatus(w({ en: "Online listening stopped. Check the connection, then press Resume, or tap the orb to talk.", bn: "অনলাইনে শোনা বন্ধ হয়েছে। সংযোগ দেখে চালু করুন চাপুন, বা অর্বে চাপুন।" }));
          }
        },
        onPreempted: () => {
          // Barta playback, read-aloud or dictation took the audio: stand by, re-arm when it is free.
          if (turn.current !== t) return;
          turn.current = null; t.cancel(); wake.current = null;
          hfStep("settle");
          rearmTimer.current = window.setTimeout(() => armRef.current(), 400);
        },
      });
      if (!listener) { turn.current = null; hfStep("unsupported"); return; }
      wake.current = listener;
    };
    const t = createWakeTurn({
      clock,
      isClear: clearCommand,
      longPause: settingsNow.current.longPause,
      followUp,
      onWake: () => {
        if (turn.current !== t) return;
        session.current += 1;
        stopListening();
        stopSpeech();
        cancelPreview();
        window.clearTimeout(collapseTimer.current);
        claimTabs(); // another tab stops listening: one utterance, one tab
        setOpen(true); // feedback without moving focus or opening a keyboard
        setHeard(""); setCaption(""); setFromSpeech(true); setReply(""); setPlaced(null);
        if (!followUp) setPending(null);
        hfStep("wake");
        chime("wake");
        setStatus(w({ en: "Listening…", bn: "শুনছি…" }));
      },
      onCommand: (command) => { if (turn.current === t) { setCaption(command); hfStep("speech"); } },
      requestStop: () => { if (turn.current === t) { wake.current?.stop(); hfStep("endpoint"); } },
      onResult: (result) => {
        if (turn.current !== t) return;
        turn.current = null;
        const listener = wake.current; wake.current = null; listener?.abort();
        setCaption("");
        if (result.kind === "wake_only") {
          // She only called PROHOR: answer like a person would ("yes?") and listen for her request, once,
          // without the wake words. Nothing runs from silence.
          if (!followUp) {
            const ask = { en: "Yes? Tell me what you need, for example “what can I get here” or “create account”.", bn: "জি, বলুন। যেমন: “প্রহরে কী আছে” বা “অ্যাকাউন্ট খোলো”।" };
            setReply(w(ask));
            say(ask);
            hfStep("settle");
            armRef.current(true); // waits until the prompt has been said
            return;
          }
          hfStep("settle");
          armRef.current();
          return;
        }
        setHeard(isSecret(pendingNow.current) ? "" : result.text); // exactly what the recogniser returned; a password is never shown
        byVoice.current = true;
        setFromSpeech(true);
        if (result.partial) {
          // Cut at the 15 s cap: she checks the words before anything runs.
          const check = { en: "That was long, so I stopped at 15 seconds. Check the words, then press Use these words.", bn: "কথা লম্বা ছিল, ১৫ সেকেন্ডে থেমেছি। কথাগুলো দেখে “এই কথাগুলো চালান” চাপুন।" };
          setReply(w(check)); setStatus(w(check));
          hfStep("settle");
          armRef.current();
          return;
        }
        hfStep("execute");
        onTurnResultRef.current(result.text, session.current);
      },
    });
    turn.current = t;
    turnIsFollowUp.current = followUp;
    if (!followUp) hfStep("settle");
    listen(t);
  }, [bn, cancelPreview, claimTabs, say, setPending, stopListening, stopSpeech, stopWake, w, wakeAllowed]);
  useEffect(() => { armRef.current = armWake; }, [armWake]);

  /** After any turn: hands-free listens again, for her answer if a card is waiting. */
  const afterTurn = useCallback(() => {
    const spoke = voiceTurn.current || spokenTurn.current;
    spokenTurn.current = false;
    voiceTurn.current = false;
    // She spoke and PROHOR asked something back: listen for the answer once the question has been said.
    // An email or password is heard by the tap microphone in English, even when hands-free is on.
    // An email or password is heard in English, and with Whisper every answer is recorded: both use the tap listener.
    const english = listensInEnglish(pendingNow.current)
      || (whisper.current !== null && whisperUsed());
    // "I didn't understand" twice in a row: stop reopening, so background noise cannot keep the mic open.
    misses.current = pendingNow.current?.type === "clarify" ? misses.current + 1 : 0;
    if (spoke && asksForAnswer(pendingNow.current) && misses.current <= 1 && (!settingsNow.current.wake || english)) {
      const listen = (carry = "") => { if (openRef.current && asksForAnswer(pendingNow.current)) listenRef.current(carry); };
      if (speaking.current) whenQuiet.current = listen; else window.setTimeout(listen, 300);
      if (english) return;
    }
    if (!settingsNow.current.wake) return;
    hfStep("settle");
    armRef.current(asksForAnswer(pendingNow.current));
  }, []);

  /** Cancel this one turn (not hands-free): nothing pending runs, drafts on the page stay. */
  const cancelTurn = useCallback(() => {
    stopWake();
    stopAll();
    cancelPreview();
    setPending(null);
    const done = { en: "Cancelled. Nothing changed.", bn: "বাতিল করা হয়েছে। কিছু বদলায়নি।" };
    setReply(w(done)); setStatus(w(done));
    afterTurn();
  }, [afterTurn, cancelPreview, setPending, stopAll, stopWake, w]);

  const pauseWake = useCallback(() => {
    userPaused.current = true;
    stopWake();
    hfStep("pause");
    const paused = { en: "Hands-free is paused. The microphone is off until you press Resume.", bn: "হাত ছাড়া শোনা বিরতিতে। চালু করুন না চাপা পর্যন্ত মাইক বন্ধ।" };
    setReply(w(paused)); setStatus(w(paused));
  }, [stopWake, w]);

  const resumeWake = useCallback(() => {
    userPaused.current = false;
    setMicBlocked(false);
    hfStep("enable");
    armRef.current();
  }, []);

  // Two tabs: when one starts listening or speaking, the other stops (one microphone, one voice).
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const bc = new BroadcastChannel("prohor-voice");
    channel.current = bc;
    bc.onmessage = (event: MessageEvent<{ tab?: string }>) => {
      if (!event.data?.tab || event.data.tab === tabId.current) return;
      stopAll();
      if (wake.current || turn.current) { stopWake(); hfStep("pause"); } // resumes when this tab is used again
    };
    return () => { bc.close(); channel.current = null; };
  }, [stopAll, stopWake]);

  const execute = useCallback((plan: VoicePlan, fromModel = false) => {
    repeats.current = 0;
    const hands = spokenTurn.current;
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
        if (plan.href.split("#")[0] === pathname && !plan.href.includes("#")) {
          // Already here: no second navigation.
          say({ en: `${moduleNames[plan.module].en} is already open.`, bn: `${moduleNames[plan.module].bn} খোলা আছে।` });
          focusWhenReady(pageHeading);
        } else {
          say(plan.say);
          go(plan.href, "heading");
        }
        collapseSoon(hands ? HANDS_FREE_COLLAPSE_MS : COLLAPSE_AFTER_MS);
        return;
      }
      case "handoff": {
        const nav = confirmedNavigation(plan.step, { pathname });
        if (!nav) return;
        const path = nav.href.split("#")[0];
        const focus = plan.step.type === "write" ? "draft" : "heading";
        if (plan.step.type === "write" && path === pathname && bartaHasDraft()) {
          // Her own draft is never overwritten without her choice.
          const ask = { en: "Barta already has a draft. Add these words, replace it, or cancel?", bn: "বার্তায় আগে থেকে খসড়া আছে। কথাগুলো যোগ করব, বদলে দেব, না বাতিল করব?" };
          setPending({ type: "draft_conflict", text: plan.step.text, say: ask });
          say(ask);
          return;
        }
        if (path !== pathname && pageHasUnsavedText()) {
          const ask = { en: "You have unsaved writing on this page. Stay or leave?", bn: "এই পাতায় না-রাখা লেখা আছে। থাকবেন, না চলে যাবেন?" };
          setPending({ type: "leave", href: nav.href, say: ask, handoff: nav.handoff, focus });
          say(ask);
          return;
        }
        setPending(null);
        setVoiceHandoff(nav.handoff, path);
        if (plan.step.type === "write") setPlaced({ text: plan.step.text, module: plan.step.module === "shusthota" ? "shusthota" : "barta" });
        say(plan.say);
        go(nav.href, focus);
        collapseSoon(hands ? HANDS_FREE_COLLAPSE_MS : COLLAPSE_AFTER_MS);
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
        if (plan.step === "stop") {
          if (hands) { // a spoken "cancel" ends this turn only; hands-free keeps listening
            cancelPreview();
            const done = { en: "Cancelled. Nothing changed.", bn: "বাতিল করা হয়েছে। কিছু বদলায়নি।" };
            setReply(w(done)); setStatus(w(done));
            collapseSoon(HANDS_FREE_COLLAPSE_MS);
            return;
          }
          stopAll(); setReply(w(plan.say)); setStatus(w(plan.say)); return;
        }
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
  }, [bn, cancelPreview, collapseSoon, go, pathname, router, say, setPending, speak, stopAll, w]);

  const showTaskStep = useCallback(async (step: TaskStep, ctx: TaskCtx) => {
    switch (step.kind) {
      case "ask":
      case "confirm":
        setPending({ type: "task", step, say: step.say, ctx });
        // The spoken voice is made online: her diary words stay on the card, never in the voice.
        say(step.state.action.type === "save_diary" ? { en: "Save this in your private diary? Check it here, then say yes or no.", bn: "এটা আপনার ব্যক্তিগত ডায়েরিতে রাখব? এখানে দেখে হ্যাঁ বা না বলুন।" } : step.say);
        return;
      case "say":
      case "cancelled":
        setPending(null); say(step.say); setReply(w(step.say));
        return;
      case "form":
        setPending(null); say(step.say); go(step.href, "heading");
        return;
      case "run": {
        if (step.requests[0]?.url === "/api/ai/chat") {
          // Barta answers in its own conversation, with its sources; an existing draft there is never overwritten.
          const question = String((step.requests[0].body as { question?: unknown }).question ?? "");
          const href = pathname.startsWith("/app") ? "/app/ask" : "/ask";
          if (href === pathname && bartaHasDraft()) { execute(planVoiceAction({ type: "write", text: question, module: "barta" }, { pathname })); return; }
          setPending(null);
          setVoiceHandoff({ type: "draft", module: "barta", text: question, mode: "replace", send: true }, href);
          say(step.say); go(href, "draft");
          // The answer lands in Barta's conversation; the panel must not stay on "asking…" after it.
          setReply(w({ en: "Barta's answer is in the conversation.", bn: "বার্তার উত্তর কথোপকথনে দেখুন।" }));
          return;
        }
        setPending(null); setBusy(true);
        const result = await runRequests(step.requests, fetch, ctx.accountId);
        setBusy(false);
        if (step.requests[0]?.url === "/auth/sign-up") {
          // Only the server's answer counts: a new account is announced only when it says so.
          const target = (result.data as { redirectTo?: unknown } | undefined)?.redirectTo;
          const to = typeof target === "string" && target.startsWith("/") && !target.startsWith("//") ? target : null; // same site only
          const words = result.outcome === "done" && to ? { en: "Your account is ready. Opening PROHOR.", bn: "আপনার অ্যাকাউন্ট তৈরি হয়েছে। প্রহর খুলছি।" }
            : result.code === "account-already-exists" ? { en: "This email already has an account. Say “sign in” or open sign-in.", bn: "এই ইমেইলে আগেই অ্যাকাউন্ট আছে। সাইন ইন করুন।" }
              : result.code === "invalid-input" ? { en: "The email or password was not accepted. Say “create account” to try again.", bn: "ইমেইল বা পাসওয়ার্ড গ্রহণ হয়নি। আবার চেষ্টা করতে বলুন “অ্যাকাউন্ট খোলো”।" }
                : result.code === "profile-pending" ? { en: "Your account was made, but setup did not finish. Open sign-up to finish it.", bn: "অ্যাকাউন্ট তৈরি হয়েছে, কিন্তু সেটআপ শেষ হয়নি। শেষ করতে সাইন-আপ পাতা খুলুন।" }
                  : { en: "The account was not created. Please try again, or use the sign-up page.", bn: "অ্যাকাউন্ট তৈরি হয়নি। আবার চেষ্টা করুন, বা সাইন-আপ পাতা ব্যবহার করুন।" };
          say(words); setReply(w(words));
          if (result.outcome === "done" && to) window.setTimeout(() => window.location.assign(to), 2500);
          return;
        }
        // A request reached the list; acceptance is the provider's, and is never claimed here.
        const words = result.outcome === "done" && step.requests[0]?.url === "/api/care-requests"
          ? { en: `${result.say.en} Status: ${statusWords("delivered").en}.`, bn: `${result.say.bn} অবস্থা: ${statusWords("delivered").bn}।` } : result.say;
        // A failure keeps the same read-back, so "yes" again retries with the same retry keys (no duplicate if it had saved).
        if (result.outcome === "failed" && step.retry?.requests) {
          const again = { en: `${words.en} Say yes to try again, or no.`, bn: `${words.bn} আবার চেষ্টা করতে হ্যাঁ বলুন, নইলে না।` };
          setPending({ type: "task", step: { kind: "confirm", state: step.retry, say: again, requests: step.retry.requests }, say: again, ctx });
          say(again);
          return;
        }
        say(words); setReply(w(words));
        if (result.outcome === "done") {
          router.refresh();
          if (step.retry && SHOW_AFTER.has(step.retry.action.type)) go(taskFormHref(step.retry.action), "heading");
        }
        if (result.outcome === "signin") go(`/sign-in?next=${encodeURIComponent(pathname)}`, "heading");
        return;
      }
    }
  }, [execute, go, pathname, router, say, setPending, w]);

  const beginTask = useCallback(async (action: VoiceAction) => {
    setBusy(true);
    const ctx = action.type === "ask_barta" ? NO_CONTEXT : await loadTaskContext(fetch, Date.now());
    setBusy(false);
    await showTaskStep(startTask(action, ctx, bn ? "bn" : "en", Date.now(), () => crypto.randomUUID()), ctx);
  }, [bn, showTaskStep]);

  const continueTask = useCallback(async (waiting: Extract<Pending, { type: "task" }>, reply: string) => {
    await showTaskStep(answerTask(waiting.step.state, reply, waiting.ctx, bn ? "bn" : "en", Date.now(), () => crypto.randomUUID()), waiting.ctx);
  }, [bn, showTaskStep]);

  /** "Turn on Hey Prohor": read what standby means (on-device, or online to Google) and wait for her yes. */
  const offerHandsFree = useCallback(async () => {
    if (settingsNow.current.wake) {
      const on = { en: "“Hey Prohor” is already on. Say it any time while PROHOR is open.", bn: "“হেই প্রহর” আগেই চালু। প্রহর খোলা থাকলে যেকোনো সময় বলুন।" };
      say(on); setReply(w(on)); return;
    }
    const value = supportNow.current ?? await wakeSupport(bn ? "bn-BD" : "en-US");
    setSupport(value);
    if (value === "insecure" || value === "unsupported") { const words = supportWords(value); say(words); setReply(w(words)); return; }
    const notice = value === "available" ? ON_DEVICE_WAKE_NOTICE : CLOUD_WAKE_NOTICE;
    const ask = { en: `${notice.en} Turn it on? Say yes or no.`, bn: `${notice.bn} চালু করব? হ্যাঁ বা না বলুন।` };
    setPending({ type: "wake_consent", say: ask, cloud: value !== "available" && value !== "downloadable" });
    say(ask);
  }, [bn, say, setPending, w]);

  /** Answers about PROHOR itself come from the feature catalog and her own data, never from a model. */
  const explain = useCallback(async (module: CatalogModule | null) => {
    setBusy(true);
    const ctx = await loadTaskContext(fetch, Date.now());
    setBusy(false);
    if (module) {
      const words = aboutModule(module, ctx.signedIn);
      setPending(null); say(words); setReply(w(words));
      return;
    }
    const mine = ctx.role === "mother" ? { pregnancies: ctx.pregnancies.length, activeRequests: ctx.requests.filter((r) => r.active).length } : undefined;
    const summary = aboutSummary({ signedIn: ctx.signedIn, mine });
    setPending({ type: "about", say: summary.say, choices: summary.choices, order: summary.order });
    say(summary.say);
  }, [say, setPending, w]);

  /** "Call the first one": point her at that result's real call link; only her own tap dials. */
  const callPlace = useCallback((index: number | null) => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('main a[href^="tel:"]')].filter((link) => !/tel:(?:999|911|112)$/u.test(link.getAttribute("href") ?? ""));
    const link = links[(index ?? 1) - 1];
    const words = link
      ? { en: "Press the highlighted call button to call.", bn: "কল করতে চিহ্নিত বোতামটি চাপুন।" }
      : { en: "Search for a place in Poth first, then say which one to call.", bn: "আগে পথে জায়গা খুঁজুন, তারপর বলুন কোনটায় ফোন করবেন।" };
    if (link) { link.scrollIntoView({ block: "center" }); link.focus(); }
    setPending(null); say(words); setReply(w(words));
  }, [say, setPending, w]);

  /** The decision step sees only words the rules do not know, never private ones, and only while she allows it. */
  const mayDecide = useCallback((text: string) => settingsNow.current.ai && !privatePaths.test(pathNow.current) && !privateWords.test(text) && navigator.onLine, []);

  const handle = useCallback(async (raw: string, id: number) => {
    const text = raw.trim().slice(0, 300);
    if (!text) { dispatch({ e: "done", id }); afterTurn(); return; }
    const startPath = pathname;
    // A spoken answer to a waiting card; anything else is a fresh request that replaces it.
    const waiting = pendingNow.current;
    const answer = (findWake(text)?.command ?? text).replace(/[।?!.,]+$/u, "").trim();
    // Her answer to a card, whether said to the microphone button, said hands-free or typed.
    const a = answers.current;
    const reply = !waiting || !a ? null
      : (waiting.type === "confirm" || waiting.type === "suggest" || waiting.type === "settings") ? (isYes(answer) ? a.confirm : isNo(answer) ? a.cancel : null)
        : waiting.type === "leave" ? (LEAVE.test(answer) ? a.confirm : STAY.test(answer) || isNo(answer) ? a.stay : isYes(answer) ? () => say(waiting.say) : null)
          : waiting.type === "draft_conflict" ? (APPEND.test(answer) ? () => a.draft("append") : REPLACE.test(answer) ? () => a.draft("replace") : isNo(answer) ? a.cancel : isYes(answer) ? () => say(waiting.say) : null)
            : null;
    if (reply) { reply(); dispatch({ e: "done", id }); afterTurn(); return; }
    // A part she picks from the list PROHOR just read out is her choice, not an echo of it.
    const picksOffered = (waiting?.type === "about" || waiting?.type === "clarify") && instantCommand(answer);
    // The microphone caught the end of PROHOR's own reply ("কাছাকাছি যা"), not her: nothing runs; a follow-up listen reopens for her.
    if (!picksOffered && (spokenTurn.current || byVoice.current) && lastReply.current && heardItself(answer, lastReply.current.text)) {
      dispatch({ e: "done", id });
      if (bartaMore.current) { const listen = () => listenRef.current(); if (speaking.current) whenQuiet.current = listen; else window.setTimeout(listen, 300); }
      else afterTurn();
      return;
    }
    // Just after Barta's "anything else?": no ends it, yes asks what; anything else is her next question.
    const more = bartaMore.current;
    bartaMore.current = false;
    if (more && !waiting && isNo(answer)) {
      bartaTalk.current = false;
      const bye = { en: "OK.", bn: "ঠিক আছে।" };
      say(bye); setReply(w(bye)); dispatch({ e: "done", id }); afterTurn(); return;
    }
    if (more && !waiting && isYes(answer)) {
      const go = { en: "Go ahead, what would you like to know?", bn: "বলুন, কী জানতে চান?" };
      say(go); setReply(w(go)); dispatch({ e: "done", id });
      bartaMore.current = true;
      const listen = () => listenRef.current();
      if (speaking.current) whenQuiet.current = listen; else window.setTimeout(listen, 300);
      return;
    }
    // While a task card waits, what she says or types is its answer (a detail, yes, or no), except:
    // danger words always open help, and a clear new request replaces a waiting read-back.
    // A password is never interpreted.
    if (waiting?.type === "task") {
      const fresh = isSecret(waiting) ? null : parseVoiceCommand(answer);
      const danger = !isSecret(waiting) && (fresh?.type === "urgent" || isUrgent(answer));
      // A name, an email or a day is not a command; a clear new request or a question about PROHOR is.
      const replaces = fresh !== null && !isYes(answer) && !isNo(answer)
        && ((fresh.type !== "unknown" && fresh.type !== "help") || aboutQuestion(answer) !== null
          // A fresh health question is never a provider/name answer: it escapes the waiting card.
          || (isQuestion(answer) && routeSpoken(answer, pathname).type === "ask_barta"));
      if (!danger && !replaces) { await continueTask(waiting, isSecret(waiting) ? raw : answer); dispatch({ e: "done", id }); afterTurn(); return; }
      setPending(null); // nothing was saved or sent; the new request or help runs below
    }
    if (spokenTurn.current && PAUSE_WAKE.test(answer)) { pauseWake(); dispatch({ e: "done", id }); spokenTurn.current = false; return; }
    let action: VoiceAction = parseVoiceCommand(text);
    // Layer 0: Barta's reviewed danger rules run before anything else and open Shonket's help.
    if (isUrgent(text)) action = { type: "urgent" };
    // "What can I get here?" and her pick from that list: answered from the catalog, not by Barta.
    if (action.type !== "urgent" && waiting?.type === "wake_consent") {
      setPending(null);
      if (isYes(answer)) {
        if (waiting.cloud) wakeSwitch.current.cloud(); else await wakeSwitch.current.local();
        const on = { en: "“Hey Prohor” is on. From now on, just call me while PROHOR is open.", bn: "“হেই প্রহর” চালু হয়েছে। এখন থেকে প্রহর খোলা থাকলে শুধু ডাকুন।" };
        say(on); setReply(w(on));
      }
      else { const off = { en: "OK, “Hey Prohor” stays off.", bn: "ঠিক আছে, “হেই প্রহর” বন্ধ থাকছে।" }; say(off); setReply(w(off)); }
      dispatch({ e: "done", id }); afterTurn(); return;
    }
    if (action.type === "hands_free") { await offerHandsFree(); dispatch({ e: "done", id }); afterTurn(); return; }
    if (action.type !== "urgent") {
      const picked = waiting?.type === "about" ? pickModule(answer, waiting.order) : null;
      const about = picked ? { module: picked } : aboutQuestion(answer);
      if (about) { await explain(about.module); dispatch({ e: "done", id }); afterTurn(); return; }
    }
    // Unclear so far: a place or care need with "where" opens Poth's removable filters ("ঢাকায় মাতৃসেবা কেন্দ্র কোথায়");
    // any other question goes to Barta, which answers from reviewed sources (routeSpoken, tested in voice-meaning).
    // "সুস্থতাকে বলো …", "go to Bujhi and …": the named module's feature runs, or Barta gets her question (not just an open).
    if (action.type === "open" || action.type === "unknown" || action.type === "help") action = moduleRequest(answer) ?? action;
    // Exact commands run as said. Everything else is the decision step's to place; the rules' own guess is only for when
    // that step is off, unreachable or unsure.
    if (action.type === "unknown") action = routeSpoken(answer, pathname);
    let guess: VoiceAction | null = null;
    if (needsDecision(action, answer)) { guess = action; if (mayDecide(text)) action = { type: "unknown", text }; }
    // "Make the text bigger and reduce motion": several settings at once, previewed, she chooses.
    if (action.type === "text_size" || action.type === "quiet_mode" || guess?.type === "unknown") {
      const changes = proposeAccessPatch(answer, readLocalPreferences());
      if (changes.length >= 2 || (guess?.type === "unknown" && changes.length === 1)) {
        const ask = { en: "Here is a preview. Keep the changes you want, then apply.", bn: "আগে দেখে নিন। যেগুলো চান রেখে প্রয়োগ করুন।" };
        previewAccessChanges(changes);
        setPending({ type: "settings", changes, chosen: changes.map((change) => change.key), say: ask });
        say(ask);
        dispatch({ e: "done", id });
        if (spokenTurn.current) hfStep("respond");
        afterTurn();
        return;
      }
    }
    let fromModel = false;
    const early = earlyDecision.current;
    earlyDecision.current = null;
    if (action.type === "unknown" && mayDecide(text)) {
      setBusy(true);
      const controller = new AbortController();
      intentRequest.current = controller;
      try {
        // Already asked during her closing pause when the words are the same.
        const data = await (early?.text === text ? early.reply : askDecision(text, controller.signal));
        if (session.current !== id || startPath !== window.location.pathname) { afterTurn(); return; } // stale: newer session or another page
        const call = data?.call;
        if (data?.reason === "urgent") action = { type: "urgent" };
        else if (call?.name === "open_module") action = { type: "open", module: call.args.module as ModuleId };
        else if (call?.name === "start_draft") action = { type: "write", text: String(call.args.text ?? ""), module: call.args.module === "shusthota" ? "shusthota" : "barta" };
        else if (call?.name === "search_poth") action = { type: "search_poth", text: String(call.args.text ?? "") };
        else if (call?.name === "show_help") action = { type: "help" };
        else if (call?.name === "read_aloud") action = { type: "read_aloud" };
        else if (call) action = toVoiceAction(call as VoiceToolCall) ?? action;
        // "What can I say" is caught by the rules; the model's help is its "no command here", so Barta gets the words.
        if (action.type === "help") action = { type: "unknown", text };
        // The model asking her to choose is a real clarify, never a silent Barta dump.
        if (call?.name === "clarify" && action.type === "unknown" && guess?.type === "unknown") {
          const options = ((call.args.optionKeys as ModuleId[] | undefined) ?? ["barta", "poth", "shonket"]).filter((m) => m !== "home");
          const ask = { en: "I want to do the right thing. Which one did you mean?", bn: "ঠিক কাজটাই করতে চাই। কোনটা বোঝাতে চেয়েছেন?" };
          setPending({ type: "clarify", options: options.length ? options : ["barta", "poth", "shonket"], say: ask });
          say(ask); dispatch({ e: "done", id }); afterTurn(); return;
        }
        fromModel = data?.source === "model" && action.type !== "unknown";
      } catch {
        if (session.current !== id) { afterTurn(); return; } // aborted by Stop or a route change
      } finally {
        if (intentRequest.current === controller) intentRequest.current = null;
        setBusy(false);
      }
    }
    if (session.current !== id) { afterTurn(); return; }
    if (action.type === "unknown" && guess) action = guess;
    // Diary words stay on her device; when they are neither an entry nor a question, she chooses. They are never put in Barta.
    if (action.type === "unknown" && privateWords.test(text) && !isQuestion(text)) {
      const plan = planVoiceAction(action, { pathname });
      execute(plan); dispatch({ e: "done", id }); afterTurn(); return;
    }
    // Words for her diary are read back and saved after her yes, not left as a draft to press save on.
    if (action.type === "write" && action.module === "shusthota" && (roleForPath(pathname) === "mother" || await signedIn())) action = { type: "save_diary", text: action.text };
    // Still no command: Barta gets her words and answers from reviewed sources, or says it cannot. PROHOR Voice never answers.
    if (action.type === "unknown") action = questionAction(answer, pathname);
    bartaTalk.current = action.type === "ask_barta";
    dispatch({ e: "act", id });
    if (TASK_ACTIONS.has(action.type) || action.type === "call_place") {
      if (action.type === "call_place") callPlace(action.index); else await beginTask(action);
      dispatch({ e: "done", id });
      if (spokenTurn.current) hfStep("respond");
      afterTurn();
      return;
    }
    const plan = planVoiceAction(action, { pathname });
    // A model guess never writes a draft directly: she confirms it first.
    execute(fromModel && plan.kind === "handoff" ? { kind: "confirm", step: plan.step, say: plan.say } : plan, fromModel);
    dispatch({ e: "done", id });
    if (spokenTurn.current) hfStep("respond");
    afterTurn();
  }, [afterTurn, beginTask, callPlace, continueTask, execute, explain, offerHandsFree, mayDecide, pathname, pauseWake, say, setPending, w]);

  useEffect(() => {
    onTurnResultRef.current = (text, id) => { spokenTurn.current = true; dispatch({ e: "typed", id, text }); void handle(text, id); };
  }, [handle]);

  /** carry: words she already said while interrupting PROHOR; they start this turn so she need not repeat them. */
  const startListening = useCallback(async (carry = "") => {
    stopWake(); // tap-to-talk takes the microphone; hands-free re-arms after this turn
    stopSpeech();
    cancelPreview();
    stopListening();
    if (privatePaths.test(pathNow.current)) {
      setOpen(true);
      setStatus(w({ en: "Type a command here, or use the diary’s text box or phrase board to write privately.", bn: "এখানে নির্দেশ লিখুন, অথবা ব্যক্তিগতভাবে লিখতে ডায়েরির লেখার ঘর বা বাক্যের বোর্ড ব্যবহার করুন।" }));
      return;
    }
    // Consent first: the floating button must never start the microphone
    // before she has seen where her voice goes and agreed (same disclosure
    // as the Barta mic). Agreeing is remembered for this session only.
    let micConsented = false;
    try { micConsented = sessionStorage.getItem(MIC_CONSENT_KEY) === "yes"; } catch { micConsented = false; }
    if (!micConsented) {
      setOpen(true);
      setPending({ type: "consent" });
      return;
    }
    window.clearTimeout(collapseTimer.current);
    const id = ++session.current;
    // A card waiting for her answer stays: this microphone is how she answers it (name, email, yes, a choice).
    if (!asksForAnswer(pendingNow.current)) setPending(null);
    setOpen(true);
    setCaption("");
    setPlaced(null);
    claimTabs();
    dispatch({ e: "press", id });
    const lang = bn ? "bn" : "en";
    const fail = (message: Words) => {
      if (session.current !== id) return;
      window.clearTimeout(timer.current);
      recognition.current = null;
      const turn = turnRecording.current;
      turnRecording.current = null;
      void turn?.then((clip) => clip?.cancel());
      setCaption("");
      dispatch({ e: "error", id });
      setStatus(w(message));
      afterTurn();
    };
    timer.current = window.setTimeout(() => {
      if (session.current !== id) return;
      stopListening();
      fail({ en: "Stopped listening after 30 seconds. Try again, or type.", bn: "৩০ সেকেন্ড পর শোনা বন্ধ হয়েছে। আবার চেষ্টা করুন বা লিখুন।" });
    }, TAP_TIMING.capMs);
    // Asked on each press, never at page load: standby and an unused page send nothing.
    // Every press asks again (a server switched on later is used without a reload), but the microphone
    // never waits on that answer: after 350 ms her turn starts with the last known service, and the
    // fresh answer lands in whisper.current for the next press and the consent notice.
    const whisperAnswer = whisperOn(fetch, true);
    void whisperAnswer.then((via) => { whisper.current = via; setWhisperShown(via); });
    whisper.current = await Promise.race([whisperAnswer, new Promise<WhisperVia | null>((resolve) => window.setTimeout(() => resolve(whisper.current), 350))]);
    setWhisperShown(whisper.current);
    setWhisperYes(whisperUsed());
    if (session.current !== id) return; // she pressed again or closed the panel meanwhile
    const Recognizer = builtInSpeechIsBlocked() ? null : recognitionClass();
    // Whisper is asked about after her first request (afterTurn), never before it; a password is never recorded.
    const recording = Recognizer && whisper.current && whisperUsed() && !isSecret(pendingNow.current)
      ? recordTurn().catch(() => null) : null;
    turnRecording.current = recording;
    if (Recognizer) {
      const rec = new Recognizer();
      recognition.current = rec;
      rec.lang = lang === "bn" && !listensInEnglish(pendingNow.current) ? "bn-BD" : "en-US";
      rec.interimResults = true;
      rec.continuous = true; // a thinking pause must not end her turn; our own silence timer does
      rec.maxAlternatives = 1;
      let finalText = carry;
      let quiet = 0;
      let lastHeard = "";
      // A complete command, or yes / no to a waiting card: she need not wait out the long pause, nor for Whisper.
      const instant = (text: string) => !isSecret(pendingNow.current) && (instantCommand(text) || (asksForAnswer(pendingNow.current) && (isYes(text) || isNo(text))));
      // Her closing pause is used, not wasted: after a second of quiet her words so far are written down and placed.
      // If she speaks again that work is dropped. Nothing runs before her turn really ends.
      let early: Promise<string | null> | null = null;
      let earlyTimer = 0;
      let stopping = false;
      earlyDecision.current = null;
      const speechLanguage = () => listensInEnglish(pendingNow.current) || !bn ? "en" as const : "bn" as const;
      const mayWrite = (text: string) => !instant(text) && !privateWords.test(text) && !privatePaths.test(pathNow.current);
      const finished = (written: string | null, browser: string) => saidDone(turnText({ whisper: written, browser, carry }, (text) => parseVoiceCommand(text).type !== "unknown")).text;
      const forget = () => { window.clearTimeout(earlyTimer); early = null; earlyDecision.current = null; };
      const startEarly = (heardNow: string) => {
        if (session.current !== id || isSecret(pendingNow.current) || !mayWrite(heardNow)) return;
        const work = recording ? recording.then((clip) => clip?.peek() ?? null).then((clip) => clip ? transcribeTurn(clip, speechLanguage()) : null) : Promise.resolve(null);
        if (recording) early = work;
        void work.then((written) => {
          const text = finished(written, heardNow).trim().slice(0, 300);
          // Dropped meanwhile, answering a card, or already understood by the rules: no decision is needed.
          if (session.current !== id || (recording && early !== work) || lastHeard !== heardNow || pendingNow.current) return;
          if (!text || !mayDecide(text) || isUrgent(text) || !needsDecision(moduleRequest(text) ?? routeSpoken(text, pathNow.current), text)) return;
          earlyDecision.current = { text, reply: askDecision(text).catch(() => null) };
        });
      };
      const waitForSilence = (text: string) => {
        window.clearTimeout(quiet);
        if (!stopping) { forget(); earlyTimer = window.setTimeout(() => startEarly(text), EARLY_MS); }
        quiet = window.setTimeout(() => { if (session.current === id) { stopping = true; try { rec.stop(); } catch { /* ended */ } } }, !settingsNow.current.longPause && instant(text) ? WAKE_TIMING.clearSilenceMs : tapSilenceMs(settingsNow.current.longPause));
      };
      rec.onstart = () => { if (session.current === id) { dispatch({ e: "granted", id }); setStatus(w({ en: "Listening", bn: "শুনছি" })); } };
      rec.onresult = (event) => {
        if (session.current !== id) return;
        let interim = "";
        finalText = carry ? `${carry} ` : "";
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal) finalText += result[0].transcript;
          else interim += result[0].transcript;
        }
        const heardNow = `${finalText}${interim}`;
        setCaption(heardNow); // provisional, replaced in place; nothing runs from it
        if (saidDone(heardNow).done) { window.clearTimeout(quiet); if (heardNow !== lastHeard) forget(); try { rec.stop(); } catch { /* ended */ } }
        else if (heardNow !== lastHeard) waitForSilence(heardNow); // unchanged interim repeats must not push the end of her turn back
        lastHeard = heardNow;
      };
      rec.onerror = (event) => (event.error === "no-speech" && carry) ? undefined /* her words so far are used on end */ : fail(event.error === "not-allowed" || event.error === "service-not-allowed"
        ? { en: "Microphone permission is off for this site. Turn it on in the browser's site settings, or type.", bn: "এই সাইটে মাইকের অনুমতি বন্ধ। ব্রাউজারের সাইট সেটিংসে চালু করুন, বা লিখে দিন।" }
        : event.error === "no-speech" ? { en: "I did not hear anything. Try again or type.", bn: "কিছু শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }
          : event.error === "network" ? { en: "Speech recognition needs a connection on this browser. Type instead.", bn: "এই ব্রাউজারে কথা চেনার জন্য ইন্টারনেট লাগে। লিখে দিন।" }
            : { en: "I could not hear that. Try again or type.", bn: "শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" });
      rec.onend = async () => {
        window.clearTimeout(quiet);
        window.clearTimeout(earlyTimer);
        if (session.current !== id) { void recording?.then((clip) => clip?.cancel()); return; }
        window.clearTimeout(timer.current);
        recognition.current = null;
        setCaption("");
        let words = saidDone(finalText.trim()).text;
        // Whisper writes the finished turn; the live words are kept if it is off, busy or heard nothing.
        const clip = words && recording ? (await recording)?.stop() ?? null : null;
        if (turnRecording.current === recording) turnRecording.current = null;
        if (clip && mayWrite(words)) {
          setStatus(w({ en: "Writing down what you said…", bn: "আপনার কথা লিখছি…" }));
          const written = await (early ?? transcribeTurn(clip, speechLanguage()));
          if (session.current !== id) return;
          words = finished(written, words);
        }
        if (!words) { fail({ en: "I did not hear anything. Try again or type.", bn: "কিছু শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }); return; }
        dispatch({ e: "end_speech", id });
        const hidden = isSecret(pendingNow.current);
        dispatch({ e: "transcript", id, text: hidden ? "•••" : words });
        setHeard(hidden ? "" : words); // exactly what the recogniser returned; a password is never shown
        setFromSpeech(true);
        voiceTurn.current = true;
        byVoice.current = true;
        void handle(words, id);
      };
      try { rec.start(); } catch { fail({ en: "The microphone could not start. You can type instead.", bn: "মাইক চালু হয়নি। চাইলে লিখে দিন।" }); }
      if (carry) { setCaption(carry); waitForSilence(carry); } // if she already finished, her words run after the usual pause
      return;
    }
    if (!canRecordAudio()) {
      window.clearTimeout(timer.current);
      dispatch({ e: "denied", id });
      setStatus(w({ en: "Voice input is not available in this browser. Type your command instead.", bn: "এই ব্রাউজারে কণ্ঠে বলা যায় না। নির্দেশটি লিখে দিন।" }));
      input.current?.focus();
      return;
    }
    // No built-in listening (Firefox): Whisper on the server writes her words without a question; without Whisper the old card stays.
    if (!(whisper.current && whisperUsed()) && sessionStorage.getItem(SERVER_CONSENT_KEY) !== "yes") {
      window.clearTimeout(timer.current);
      dispatch({ e: "denied", id });
      setPending({ type: "consent" });
      return;
    }
    let collected = "";
    try {
      recorder.current = await startRecordedDictation({
        language: listensInEnglish(pendingNow.current) ? "en" : lang,
        onText: (piece: string) => { if (session.current === id) collected = `${collected} ${piece}`.trim(); },
        onError: (message: string) => { if (session.current === id) { dispatch({ e: "error", id }); setStatus(message); } },
        onTranscribing: () => { if (session.current === id) { dispatch({ e: "end_speech", id }); setStatus(w({ en: "Writing down what you said…", bn: "আপনার কথা লিখছি…" })); } },
        onEnd: () => {
          if (session.current !== id) return;
          window.clearTimeout(timer.current);
          recorder.current = null;
          if (!collected) { fail({ en: "I did not hear anything. Try again or type.", bn: "কিছু শুনতে পাইনি। আবার চেষ্টা করুন বা লিখুন।" }); return; }
          const hidden = isSecret(pendingNow.current);
          dispatch({ e: "transcript", id, text: hidden ? "•••" : collected });
          setHeard(hidden ? "" : collected);
          setFromSpeech(true);
          voiceTurn.current = true;
          byVoice.current = true;
          void handle(collected, id);
        },
      });
      // This path returns text only after each pause: say so instead of inventing live captions.
      if (session.current === id) { dispatch({ e: "granted", id }); setStatus(w({ en: "Recording. Press Stop when you finish.", bn: "রেকর্ড হচ্ছে। শেষ হলে থামুন চাপুন।" })); }
    } catch {
      fail({ en: "The microphone could not start. You can type instead.", bn: "মাইক চালু হয়নি। চাইলে লিখে দিন।" });
    }
  }, [afterTurn, bn, cancelPreview, claimTabs, handle, mayDecide, setPending, stopListening, stopSpeech, stopWake, w]);

  useEffect(() => { listenRef.current = (carry?: string) => void startListening(carry); }, [startListening]);

  // The start link: greet her out loud, then open the microphone once the greeting has been said.
  const greetRef = useRef(() => {});
  useEffect(() => {
    greetRef.current = () => {
      primeAudio(); // her Enter press is what lets the page measure sound for the orb
      byVoice.current = true; // she chose to talk: she may interrupt the greeting
      stopWake(); // the greeting owns this turn: standby must not catch room sound and cut it off
      chime("wake"); // heard at once, while the greeting audio arrives
      setOpen(true);
      const hello = greetingWords(settingsNow.current.wake);
      setReply(w(hello));
      say(hello);
      const listen = (carry = "") => listenRef.current(carry);
      if (speaking.current) whenQuiet.current = listen; else window.setTimeout(listen, 300);
    };
  }, [say, stopWake, w]);
  useEffect(() => {
    const onStart = () => greetRef.current();
    // Focus on the start link: fetch the greeting now, so it plays as soon as she presses Enter.
    const onWarm = () => {
      const lang = bn ? "bn" : "en";
      if (preferredVoice(window.speechSynthesis?.getVoices() ?? [], lang)) return; // the device voice needs no download
      for (const piece of speechChunks(greetingWords(settingsNow.current.wake)[lang])) void fetchReadBack(piece, lang);
    };
    window.addEventListener(VOICE_START_EVENT, onStart);
    window.addEventListener(VOICE_WARM_EVENT, onWarm);
    return () => { window.removeEventListener(VOICE_START_EVENT, onStart); window.removeEventListener(VOICE_WARM_EVENT, onWarm); };
  }, [bn]);

  /** Stop keeps the words already heard; Close throws them away. */
  const finishListening = useCallback(() => {
    if (recognition.current) { try { recognition.current.stop(); } catch { /* ended */ } return; }
    if (recorder.current) { recorder.current.stop(); return; }
    stopAll();
  }, [stopAll]);

  const typeInstead = () => { stopAll(); setFromSpeech(false); setTyping(true); afterTurn(); window.setTimeout(() => input.current?.focus(), 0); };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = heard.trim();
    if (!text) return;
    setTyping(true); // she is typing: the box stays for her next words
    stopListening();
    cancelPreview();
    const id = ++session.current;
    spokenTurn.current = false;
    byVoice.current = false; // she typed: PROHOR does not listen while it replies
    const hidden = isSecret(pendingNow.current);
    // An answer to a question card leaves the box as soon as it is used (a typed password most of all).
    if (pendingNow.current?.type === "task" || pendingNow.current?.type === "about") setHeard("");
    dispatch({ e: "typed", id, text: hidden ? "•••" : text });
    void handle(hidden ? heard : text, id);
  };

  const resolveDraft = (mode: "append" | "replace") => {
    if (pendingNow.current?.type !== "draft_conflict") return;
    const text = pendingNow.current.text;
    setPending(null);
    setVoiceHandoff({ type: "draft", module: "barta", text, ...(mode === "replace" ? { mode } : {}) }, pathname);
    setPlaced({ text, module: "barta" });
    say({ en: "Draft ready in Barta. Check it and send it yourself.", bn: "বার্তায় খসড়া তৈরি হয়েছে। দেখে নিজে পাঠান।" });
    focusWhenReady(draftField);
    collapseSoon();
  };

  const confirm = () => {
    const current = pendingNow.current;
    if (!current) return;
    if (current.type === "leave" || current.type === "suggest") {
      const href = current.href;
      setPending(null);
      if (current.type === "leave" && current.handoff) {
        setVoiceHandoff(current.handoff, href.split("#")[0]);
        if (current.handoff.type === "draft") setPlaced({ text: current.handoff.text, module: current.handoff.module });
      }
      go(href, current.type === "leave" ? current.focus ?? "heading" : "heading");
      collapseSoon();
      return;
    }
    if (current.type === "settings") {
      const accepted = current.changes.filter((change) => current.chosen.includes(change.key));
      setPending(null);
      saveAccessChanges(accepted);
      const done = accepted.length
        ? { en: `Saved on this device: ${accepted.map((change) => change.label.en).join(", ")}.`, bn: `এই ডিভাইসে রাখা হলো: ${accepted.map((change) => change.label.bn).join(", ")}।` }
        : { en: "Nothing changed.", bn: "কিছু বদলায়নি।" };
      setReply(w(done)); setStatus(w(done));
      return;
    }
    if (current.type !== "confirm") return;
    const step = current.step;
    setPending(null);
    if (step.type === "text_size" && current.previewScale) {
      const next = { ...readLocalPreferences(), textScale: current.previewScale };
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

  useEffect(() => {
    answers.current = { confirm, cancel: () => { cancelPreview(); setPending(null); const done = { en: "Cancelled. Nothing changed.", bn: "বাতিল করা হয়েছে। কিছু বদলায়নি।" }; setReply(w(done)); setStatus(w(done)); }, stay: () => setPending(null), draft: resolveDraft };
  });

  const close = useCallback(() => {
    cancelPreview();
    setTyping(false); setShowSettings(false); // the next open starts with the orb alone
    if (turn.current && turn.current.phase !== "ready") cancelTurn(); // Escape cancels this turn; hands-free stays on
    else stopAll();
    const current = pendingNow.current;
    if (current && ["confirm", "leave", "suggest", "draft_conflict", "settings"].includes(current.type)) setPending(null);
    setOpen(false);
    window.setTimeout(() => fab.current?.focus(), 0);
  }, [cancelPreview, cancelTurn, setPending, stopAll]);

  // Is on-device listening possible here? Asked only when it matters; never opens the microphone.
  useEffect(() => {
    if (!open && !settings.wake) return;
    let live = true;
    void wakeSupport(bn ? "bn-BD" : "en-US").then((value) => { if (live) setSupport(value); });
    return () => { live = false; };
  }, [bn, open, settings.wake]);

  // Turn hands-free on or off as her stored choice and this browser allow.
  useEffect(() => {
    if (!settings.wake) { stopWake(); hfStep("disable"); return; }
    if (support === null) return;
    if (support !== "available" && !(support === "remote_only" && settings.cloudWake)) { stopWake(); hfStep("unsupported"); return; }
    if (userPaused.current) return;
    hfStep("enable");
    armRef.current();
  }, [settings.wake, settings.cloudWake, support, stopWake]);

  // A changed language means a different on-device recogniser.
  useEffect(() => {
    if (!wake.current || turn.current?.phase !== "ready") return;
    armRef.current();
  }, [bn]);

  // Microphone permission revoked or restored in the browser while the page is open.
  useEffect(() => {
    if (!settings.wake || !navigator.permissions?.query) return;
    let status: PermissionStatus | null = null;
    let live = true;
    navigator.permissions.query({ name: "microphone" as PermissionName }).then((value) => {
      if (!live) return;
      status = value;
      const apply = () => {
        setMicBlocked(value.state === "denied");
        if (value.state === "denied") { stopWake(); hfStep("blocked"); }
      };
      apply();
      value.onchange = () => { apply(); if (value.state === "granted" && !userPaused.current) { hfStep("enable"); armRef.current(); } };
    }).catch(() => { /* not supported: errors from the recogniser still show */ });
    return () => { live = false; if (status) status.onchange = null; };
  }, [settings.wake, stopWake]);

  // Route change: close the tap microphone, drop stale work and handoffs meant for other pages, then focus.
  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    session.current += 1;
    stopListening();
    clearVoiceHandoffUnlessFor(pathname);
    const focus = afterNavigation.current;
    afterNavigation.current = null;
    // A page she opened herself cancels cards waiting for an answer; a voice-opened page keeps its result.
    if (!focus && asksForAnswer(pendingNow.current)) { cancelPreview(); setPending(null); }
    if (!focus) stopSpeech(); // she opened a page herself: the reply about the previous one is no longer what she wants
    if (takeVoiceHandoff("focus_emergency") || focus === "emergency") window.setTimeout(() => focusWhenReady(emergencyLink), 150); // Shonket focuses its own heading as it opens; 999 comes after it
    else if (focus === "draft") focusWhenReady(draftField);
    else if (focus === "heading") focusWhenReady(pageHeading);
    if (settingsNow.current.wake) {
      // Hands-free follows her across pages; a follow-up window ends with the page it belonged to.
      if (privatePaths.test(pathname)) { stopWake(); hfStep("pause"); }
      else if (!userPaused.current && (!turn.current || turn.current.phase === "ready" || turnIsFollowUp.current)) { hfStep("enable"); armRef.current(); }
    }
  }, [cancelPreview, pathname, setPending, stopListening, stopSpeech, stopWake]);

  // Hidden tab, page hide, back/forward cache or unmount: every microphone and utterance stops.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { stopListening(); stopSpeech(); stopWake(); dispatch({ e: "stop" }); if (settingsNow.current.wake) hfStep("pause"); return; }
      if (settingsNow.current.wake && !userPaused.current) { hfStep("enable"); armRef.current(); }
    };
    const onPageHide = () => { stopListening(); stopSpeech(); stopWake(); };
    const onFocus = () => { if (settingsNow.current.wake && !userPaused.current && !wake.current) { hfStep("enable"); armRef.current(); } };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("focus", onFocus);
      stopListening();
      stopWake();
      window.clearTimeout(collapseTimer.current);
    };
  }, [stopListening, stopSpeech, stopWake]);

  // Escape stops and closes, from anywhere, unless a page dialog owns Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog:modal")) return;
      event.preventDefault();
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close, open]);

  const listening = micMayBeOpen(state);
  const handsFreeTurn = hf === "waiting" || hf === "listening" || hf === "finalizing";
  const setSetting = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    settingsNow.current = next;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* private mode: keep for this visit */ }
    if (!next.speak) stopSpeech();
  };
  const enableWake = async () => {
    const lang = bn ? "bn-BD" : "en-US";
    let value = await wakeSupport(lang);
    if (value === "downloadable") {
      setStatus(w({ en: "Downloading on-device speech…", bn: "ডিভাইসে কথা চেনার প্যাক নামানো হচ্ছে…" }));
      if (await installWakeLanguage(lang)) value = await wakeSupport(lang);
    }
    // The pack could not be installed: on-device is out, so offer the online opt-in instead of a dead end.
    if (value === "downloadable") value = "remote_only";
    setSupport(value);
    if (value !== "available") { setStatus(w(value === "remote_only" ? CLOUD_WAKE_NOTICE : supportWords(value))); return; }
    userPaused.current = false;
    setSetting({ wake: true, wakeOffer: false });
    setStatus(w({ en: "Hands-free is on. Allow the microphone if the browser asks.", bn: "হাত ছাড়া শোনা চালু। ব্রাউজার জিজ্ঞেস করলে মাইকের অনুমতি দিন।" }));
  };
  /** Online standby: only from her tap on the card that says the room's sound goes to Google while PROHOR is open. */
  const enableCloudWake = () => {
    userPaused.current = false;
    setSetting({ wake: true, cloudWake: true, wakeOffer: false });
    setStatus(w({ en: "Hands-free is on, listening online. Allow the microphone if the browser asks.", bn: "হাত ছাড়া শোনা চালু, অনলাইনে শোনা হচ্ছে। ব্রাউজার জিজ্ঞেস করলে মাইকের অনুমতি দিন।" }));
  };
  useEffect(() => { wakeSwitch.current = { local: enableWake, cloud: enableCloudWake }; });
  const turnOffWake = () => { userPaused.current = false; stopWake(); setSetting({ wake: false, cloudWake: false }); hfStep("disable"); };

  const label = w({ en: "Talk to PROHOR", bn: "প্রহরের সাথে কথা বলুন" });
  const hfWords: Partial<Record<HandsFree, Words>> = {
    ready: { en: "Ready for “Hey Prohor”", bn: "“হেই প্রহর” বলার জন্য প্রস্তুত" },
    waiting: { en: "Listening…", bn: "শুনছি…" },
    listening: { en: "Listening…", bn: "শুনছি…" },
    finalizing: { en: "Writing down…", bn: "লিখছি…" },
    executing: { en: "Working on it…", bn: "করছি…" },
    responding: { en: "Done", bn: "হয়েছে" },
    arming: { en: "Starting hands-free…", bn: "হাত ছাড়া শোনা চালু হচ্ছে…" },
    rearming: { en: "Getting ready…", bn: "প্রস্তুত হচ্ছি…" },
    paused: { en: "Wake paused", bn: "ভয়েস জাগানো বিরতিতে আছে" },
    permission: { en: "Microphone needed", bn: "মাইক দরকার" },
    unavailable: { en: "Hands-free unavailable here", bn: "এখানে হাত ছাড়া শোনা নেই" },
  };
  const stateView = busy ? { icon: <Loader2 size={15} aria-hidden="true" />, text: w({ en: "Working it out", bn: "বুঝে নিচ্ছি" }), key: "busy" }
    : handsFreeTurn ? { icon: <Mic size={15} aria-hidden="true" />, text: w(hfWords[hf]!), key: "listening" }
      : state.s === "permission" ? { icon: <Loader2 size={15} aria-hidden="true" />, text: w({ en: "Starting the microphone", bn: "মাইক চালু হচ্ছে" }), key: state.s }
        : state.s === "listening" ? { icon: <Mic size={15} aria-hidden="true" />, text: w({ en: "Listening", bn: "শুনছি" }), key: state.s }
          : state.s === "finalizing" ? { icon: <Loader2 size={15} aria-hidden="true" />, text: w({ en: "Writing down", bn: "লিখছি" }), key: state.s }
            : state.s === "error" ? { icon: <AlertCircle size={15} aria-hidden="true" />, text: w({ en: "Didn't work: try again or type", bn: "হয়নি: আবার চেষ্টা করুন বা লিখুন" }), key: state.s }
              : settings.wake && hfWords[hf] ? { icon: hf === "ready" ? <Mic size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />, text: w(hfWords[hf]!), key: hf }
                : { icon: <Keyboard size={15} aria-hidden="true" />, text: w({ en: "Ready: speak or type", bn: "প্রস্তুত: বলুন বা লিখুন" }), key: "idle" };
  const pendingDraft = pending?.type === "draft_conflict" ? pending.text
    : pending?.type === "confirm" && (pending.step.type === "write" || pending.step.type === "search_poth") ? pending.step.text : null;
  const orbState = listening || handsFreeTurn ? "listening" : talking ? "speaking" : busy || hf === "executing" ? "working" : hf === "responding" ? "settled"
    : hf === "ready" ? "ready" : settings.wake && (hf === "paused" || hf === "permission" || hf === "unavailable") ? "paused" : "idle";
  const showOffer = !settings.wake && settings.wakeOffer && support !== null && support !== "unsupported";
  // The text box shows when she asks for it, when speech failed, or when a card asks something best typed (email, password).
  const showForm = typing || state.s === "error" || isSecret(pending) || listensInEnglish(pending) || pending?.type === "task";

  return (
    <div className="prohor-voice" lang={language} data-open={open ? "true" : undefined} style={obscured && !open ? { visibility: "hidden", pointerEvents: "none" } : undefined} aria-hidden={obscured && !open || undefined}>
      {open && (
        <div ref={panel} id={panelId} className="prohor-voice-panel" role="region" aria-label={label}>
          <div className="prohor-voice-top">
            <button type="button" className="prohor-voice-icon ghost" onClick={close} aria-label={w({ en: "Close Prohor Voice", bn: "প্রহর ভয়েস বন্ধ করুন" })}><X size={20} aria-hidden="true" /></button>
          </div>
          {/* The orb is the microphone: tap to speak, tap again to stop. It moves with listening and with PROHOR's voice. */}
          <button type="button" className="prohor-voice-hero" disabled={busy && !listening}
            onClick={() => { primeAudio(); if (handsFreeTurn) cancelTurn(); else if (listening) finishListening(); else void startListening(); }}
            aria-label={handsFreeTurn ? w({ en: "Cancel", bn: "বাতিল" }) : listening ? w({ en: "Stop", bn: "থামুন" }) : state.s === "error" ? w({ en: "Try again", bn: "আবার চেষ্টা করুন" }) : w({ en: "Speak", bn: "বলুন" })}>
            <span ref={panelOrbRef} className="prohor-orb" data-state={orbState} aria-hidden="true"><span className="prohor-orb-swirl" /><span className="prohor-orb-grain" /></span>
          </button>
          <p className="prohor-voice-state" data-state={stateView.key}>{stateView.icon}{stateView.text}</p>

          {(listening || handsFreeTurn) && (
            <p className="prohor-voice-said live" role="group" aria-label={handsFreeTurn ? w({ en: "What I heard", bn: "আমি যা শুনেছি" }) : w({ en: "Hearing (not final)", bn: "শুনছি (চূড়ান্ত নয়)" })}>{isSecret(pending) && caption ? "••••••" : caption || "…"}</p>
          )}
          {!listening && !handsFreeTurn && !showForm && heard.trim() && !isSecret(pending) && <p className="prohor-voice-said">{heard}</p>}

          {pending?.type === "consent" && (
            <div className="prohor-voice-card">
              <p>{w({ en: "Before the microphone starts: your voice is sent online to be written down (your browser's speech service, or PROHOR's transcription service). PROHOR does not store the audio; only the written words are used. Agree to start speaking, or type instead.", bn: "মাইক চালু হওয়ার আগে জেনে নিন: আপনার কথা লেখায় বদলাতে অনলাইনে পাঠানো হয় (ব্রাউজারের কণ্ঠ-সেবা, অথবা প্রহরের লেখা-করার সেবা)। প্রহর অডিও রাখে না; শুধু লেখা কথাটাই ব্যবহার হয়। রাজি হলে বলা শুরু করুন, না হলে লিখে দিন।" })}</p>
              <div className="prohor-voice-row">
                <button type="button" className="prohor-voice-btn primary" onClick={() => { try { sessionStorage.setItem(SERVER_CONSENT_KEY, "yes"); sessionStorage.setItem(MIC_CONSENT_KEY, "yes"); } catch { /* consent still applies to this tap via pending clear below */ } setPending(null); void startListening(); }}>{w({ en: "Agree and speak", bn: "রাজি, বলব" })}</button>
                <button type="button" className="prohor-voice-btn" onClick={() => { setPending(null); input.current?.focus(); }}>{w({ en: "Type instead", bn: "লিখে দেব" })}</button>
                <button type="button" className="prohor-voice-btn" onClick={() => { setPending(null); close(); }}>{w({ en: "Cancel", bn: "বাতিল" })}</button>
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
              {pending.type === "urgent" && <UrgentHelpers />}
              {pending.type === "settings" && (
                <fieldset className="prohor-voice-changes">
                  <legend className="sr-only">{w({ en: "Changes to apply", bn: "যে পরিবর্তনগুলো হবে" })}</legend>
                  {pending.changes.map((change) => (
                    <label key={change.key}>
                      <input
                        type="checkbox"
                        checked={pending.chosen.includes(change.key)}
                        onChange={(event) => {
                          const chosen = event.currentTarget.checked ? [...pending.chosen, change.key] : pending.chosen.filter((key) => key !== change.key);
                          setPending({ ...pending, chosen });
                          previewAccessChanges(pending.changes.filter((item) => chosen.includes(item.key)));
                        }}
                      />
                      {w(change.label)}
                    </label>
                  ))}
                </fieldset>
              )}
              {(pending.type === "confirm" || pending.type === "suggest" || pending.type === "settings") && (
                <div className="prohor-voice-row">
                  <button type="button" className="prohor-voice-btn primary" onClick={confirm}>{w({ en: "Confirm", bn: "নিশ্চিত করুন" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={cancel}>{w({ en: "Cancel", bn: "বাতিল" })}</button>
                </div>
              )}
              {pending.type === "task" && pending.step.kind === "confirm" && (
                <div className="prohor-voice-row">
                  {/* Focus lands on Yes so a keyboard or screen-reader user hears the read-back and answers here. */}
                  <button type="button" className="prohor-voice-btn primary" autoFocus onClick={() => void continueTask(pending, "yes")}>{w({ en: "Yes", bn: "হ্যাঁ" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={() => void continueTask(pending, "no")}>{w({ en: "No", bn: "না" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={() => { setPending(null); go(taskFormHref(pending.step.state.action), "heading"); }}>{w({ en: "Edit", bn: "ঠিক করুন" })}</button>
                </div>
              )}
              {pending.type === "wake_consent" && (
                <div className="prohor-voice-row">
                  <button type="button" className="prohor-voice-btn primary" autoFocus onClick={() => { setPending(null); if (pending.cloud) enableCloudWake(); else void enableWake(); }}>{w({ en: "Yes, turn on “Hey Prohor”", bn: "হ্যাঁ, “হেই প্রহর” চালু করুন" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={() => setPending(null)}>{w({ en: "No", bn: "না" })}</button>
                </div>
              )}
              {pending.type === "about" && (
                <div className="prohor-voice-row">
                  {pending.choices.map((choice, index) => <button key={choice.en} type="button" className="prohor-voice-btn" onClick={() => void explain(pending.order[index])}>{w(choice)}</button>)}
                </div>
              )}
              {pending.type === "task" && pending.step.kind === "ask" && pending.step.choices.length > 0 && (
                <div className="prohor-voice-row">
                  {pending.step.choices.map((choice, index) => <button key={choice.en} type="button" className="prohor-voice-btn" onClick={() => void continueTask(pending, String(index + 1))}>{w(choice)}</button>)}
                </div>
              )}
              {pending.type === "draft_conflict" && (
                <div className="prohor-voice-row">
                  <button type="button" className="prohor-voice-btn primary" onClick={() => resolveDraft("append")}>{w({ en: "Add to my draft", bn: "খসড়ায় যোগ করুন" })}</button>
                  <button type="button" className="prohor-voice-btn" onClick={() => resolveDraft("replace")}>{w({ en: "Replace", bn: "বদলে দিন" })}</button>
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
              {settings.wake && hf !== "disabled" && asksForAnswer(pending) && <p className="prohor-voice-meta">{w({ en: "You can also answer out loud.", bn: "চাইলে মুখে বলেও উত্তর দিতে পারেন।" })}</p>}
            </section>
          )}

          {reply && !pending && <p className="prohor-voice-reply">{reply}</p>}
          {placed && !pending && (
            <div className="prohor-voice-card">
              <p className="prohor-voice-card-label">{placed.module === "shusthota" ? w({ en: "Draft in your diary", bn: "ডায়েরিতে খসড়া" }) : w({ en: "Draft in Barta", bn: "বার্তায় খসড়া" })}</p>
              <blockquote>{placed.text}</blockquote>
            </div>
          )}

          {showForm && <form className="prohor-voice-form" onSubmit={submit}>
            <label htmlFor={inputId} className="sr-only">{fromSpeech ? w({ en: "What I heard (you can edit)", bn: "যা শুনেছি (বদলাতে পারেন)" }) : w({ en: "Type a command", bn: "নির্দেশ লিখুন" })}</label>
            <input
              ref={input}
              id={inputId}
              value={heard}
              type={isSecret(pending) ? "password" : "text"}
              onChange={(event) => { setHeard(event.currentTarget.value); if (pendingNow.current?.type === "task" || pendingNow.current?.type === "about") return; /* typing answers these cards */ cancelPreview(); setPending(null); }}
              maxLength={300}
              autoComplete={isSecret(pending) ? "new-password" : "off"}
              spellCheck={false}
              placeholder={isSecret(pending) ? w({ en: "Password (hidden)", bn: "পাসওয়ার্ড (লুকানো)" }) : w({ en: "Type here", bn: "এখানে লিখুন" })}
              onFocus={() => { if (listening) typeInstead(); }}
            />
            {/* Send stays visible in text mode, disabled until there are words,
                so she never has to guess how to send what she typed. */}
            <button type="submit" className="prohor-voice-icon primary prohor-voice-send" disabled={busy || !heard.trim()} aria-label={fromSpeech ? w({ en: "Use these words", bn: "এই কথাগুলো পাঠান" }) : w({ en: "Send", bn: "পাঠান" })}><SendHorizontal size={18} aria-hidden="true" /><span>{fromSpeech ? w({ en: "Use these words", bn: "এই কথাগুলো পাঠান" }) : w({ en: "Send", bn: "পাঠান" })}</span></button>
          </form>}
          <div className="prohor-voice-tools">
            <button type="button" className="prohor-voice-icon ghost" aria-pressed={typing} onClick={() => { if (typing) setTyping(false); else typeInstead(); }} aria-label={w({ en: "Type instead", bn: "লিখে দেব" })}><Keyboard size={20} aria-hidden="true" /></button>
            <button type="button" className="prohor-voice-icon ghost" aria-expanded={showSettings} aria-controls={`${panelId}-settings`} onClick={() => setShowSettings((on) => !on)} aria-label={w({ en: "Voice settings", bn: "ভয়েস সেটিংস" })}><Settings2 size={20} aria-hidden="true" /></button>
          </div>

          {showSettings && <div id={`${panelId}-settings`} className="prohor-voice-settings" role="group" aria-label={w({ en: "Voice settings", bn: "ভয়েস সেটিংস" })}>
            <div className="prohor-voice-row">
              <button type="button" className="prohor-voice-btn" disabled={!reply} onClick={() => execute(planVoiceAction({ type: "repeat" }, { pathname }))}><Repeat2 size={16} aria-hidden="true" />{w({ en: "Repeat", bn: "আবার শোনান" })}</button>
              <button type="button" className="prohor-voice-btn" disabled={!reply} onClick={() => execute(planVoiceAction({ type: "slower" }, { pathname }))}>{w({ en: "Repeat more slowly", bn: "আস্তে শোনান" })}</button>
              {heard.trim() && <button type="button" className="prohor-voice-btn" onClick={() => speak(heard.trim(), /[ঀ-৿]/u.test(heard) ? "bn" : "en")}><Volume2 size={16} aria-hidden="true" />{w({ en: "Read back what I said", bn: "আমার কথা পড়ে শোনান" })}</button>}
              <button type="button" className="prohor-voice-btn" onClick={() => execute(planVoiceAction({ type: "help" }, { pathname }))}>{w({ en: "What can I say here?", bn: "এখানে কী বলতে পারি?" })}</button>
            </div>
          {showOffer && (
              <section className="prohor-voice-card offer" aria-label={w({ en: "Hands-free", bn: "হাত ছাড়া" })}>
                <p className="prohor-voice-card-label">{w({ en: "Hands-free", bn: "হাত ছাড়া" })}</p>
                {support === "available" || support === "downloadable" ? <>
                  <p>{w({ en: "Say “Hey Prohor, open Barta” without touching the phone. While this page is open and in front, PROHOR listens for “Hey Prohor” on this device. Standby sound is not sent anywhere or kept. Nothing runs until you say the words.", bn: "ফোন না ছুঁয়ে বলুন “হেই প্রহর, বার্তা খোলো”। এই পাতা খোলা ও সামনে থাকলে প্রহর এই ডিভাইসেই “হেই প্রহর” শোনার অপেক্ষা করে। অপেক্ষার সময়ের শব্দ কোথাও পাঠানো বা রাখা হয় না। কথাগুলো না বলা পর্যন্ত কিছু চলে না।" })}</p>
                  <p className="prohor-voice-meta">{w({ en: "It stops when you leave the page, switch tabs, lock the phone, or press Pause. The browser will ask for the microphone.", bn: "পাতা ছাড়লে, ট্যাব বদলালে, ফোন লক করলে বা বিরতি চাপলে থেমে যায়। ব্রাউজার মাইকের অনুমতি চাইবে।" })}</p>
                  <div className="prohor-voice-row">
                    <button type="button" className="prohor-voice-btn primary" onClick={() => void enableWake()}>{support === "downloadable" ? w({ en: "Download speech pack and enable “Hey Prohor”", bn: "প্যাক নামিয়ে “হেই প্রহর” চালু করুন" }) : w({ en: "Enable “Hey Prohor”", bn: "“হেই প্রহর” চালু করুন" })}</button>
                    <button type="button" className="prohor-voice-btn" onClick={() => setSetting({ wakeOffer: false })}>{w({ en: "Not now", bn: "এখন না" })}</button>
                  </div>
                </> : support === "remote_only" ? <>
                  <p>{w(CLOUD_WAKE_NOTICE)}</p>
                  <p className="prohor-voice-meta">{w({ en: "It stops when you leave the page, switch tabs, lock the phone, or press Pause. You can turn it off any time in Voice settings.", bn: "পাতা ছাড়লে, ট্যাব বদলালে, ফোন লক করলে বা বিরতি চাপলে থেমে যায়। ভয়েস সেটিংসে যেকোনো সময় বন্ধ করতে পারেন।" })}</p>
                  <div className="prohor-voice-row">
                    <button type="button" className="prohor-voice-btn primary" onClick={enableCloudWake}>{w({ en: "I agree: turn on “Hey Prohor” online", bn: "রাজি: অনলাইনে “হেই প্রহর” চালু করুন" })}</button>
                    <button type="button" className="prohor-voice-btn" onClick={() => setSetting({ wakeOffer: false })}>{w({ en: "Not now", bn: "এখন না" })}</button>
                  </div>
                </> : <>
                  <p>{w(supportWords(support))}</p>
                  <div className="prohor-voice-row"><button type="button" className="prohor-voice-btn" onClick={() => setSetting({ wakeOffer: false })}>{w({ en: "OK", bn: "ঠিক আছে" })}</button></div>
                </>}
              </section>
            )}

            <label><input type="checkbox" checked={settings.speak} onChange={(event) => setSetting({ speak: event.currentTarget.checked })} />{w({ en: "Speak short replies (never in quiet mode)", bn: "ছোট উত্তর শুনিয়ে বলুন (শান্ত মোডে নয়)" })}</label>
            <label><input type="checkbox" checked={settings.slow} onChange={(event) => setSetting({ slow: event.currentTarget.checked })} />{w({ en: "Slow voice", bn: "ধীর কণ্ঠ" })}</label>
            <label><input type="checkbox" checked={settings.longPause} onChange={(event) => setSetting({ longPause: event.currentTarget.checked })} />{w({ en: "Give me more time to finish speaking", bn: "কথা শেষ করতে আমাকে আরও সময় দিন" })}</label>
            <label><input type="checkbox" checked={settings.ai} onChange={(event) => setSetting({ ai: event.currentTarget.checked, aiChosen: true })} />{w({ en: "Help me with unclear requests (your words go online; diary words never do)", bn: "অস্পষ্ট কথা বুঝতে সাহায্য করো (কথা অনলাইনে যায়; ডায়েরির কথা কখনো নয়)" })}</label>
            {whisperShown && <label><input type="checkbox" checked={whisperYes} onChange={(event) => setWhisper(event.currentTarget.checked)} />{w(WHISPER_SETTING)}</label>}
            {settings.wake
              ? <div className="prohor-voice-row">
                <p className="prohor-voice-meta">{settings.cloudWake && support !== "available"
                  ? w({ en: "Hands-free “Hey Prohor”: on, online. While PROHOR is open, the room's sound goes online to listen for it.", bn: "হাত ছাড়া “হেই প্রহর”: চালু, অনলাইনে। প্রহর খোলা থাকলে ঘরের শব্দ শোনার জন্য অনলাইনে যায়।" })
                  : w({ en: "Hands-free “Hey Prohor”: on", bn: "হাত ছাড়া “হেই প্রহর”: চালু" })}</p>
                {hf === "paused" || hf === "permission"
                  ? <button type="button" className="prohor-voice-btn" onClick={resumeWake}><Play size={16} aria-hidden="true" />{w({ en: "Resume", bn: "চালু করুন" })}</button>
                  : <button type="button" className="prohor-voice-btn" onClick={pauseWake}><Pause size={16} aria-hidden="true" />{w({ en: "Pause and turn off microphone", bn: "বিরতি, মাইক বন্ধ" })}</button>}
                <button type="button" className="prohor-voice-btn" onClick={turnOffWake}>{w({ en: "Turn off hands-free", bn: "হাত ছাড়া বন্ধ করুন" })}</button>
              </div>
              : !showOffer && support !== null && <div className="prohor-voice-row">
                <p className="prohor-voice-meta">{w({ en: "Hands-free “Hey Prohor”: off", bn: "হাত ছাড়া “হেই প্রহর”: বন্ধ" })}</p>
                {(support === "available" || support === "downloadable") && <button type="button" className="prohor-voice-btn" onClick={() => void enableWake()}>{w({ en: "Enable “Hey Prohor”", bn: "“হেই প্রহর” চালু করুন" })}</button>}
                {support === "remote_only" && <>
                  <p className="prohor-voice-meta">{w(CLOUD_WAKE_NOTICE)}</p>
                  <button type="button" className="prohor-voice-btn" onClick={enableCloudWake}>{w({ en: "I agree: turn on “Hey Prohor” online", bn: "রাজি: অনলাইনে “হেই প্রহর” চালু করুন" })}</button>
                </>}
              </div>}
            <p className="prohor-voice-note">{w({ en: "Voice saves, sends or shares only after you say yes, and never makes a call for you. Your words are not kept after this visit.", bn: "ভয়েস শুধু আপনার “হ্যাঁ” শোনার পরই সংরক্ষণ, পাঠানো বা শেয়ার করে; আপনার হয়ে কখনো কল করে না। এই ভিজিটের পর আপনার কথা রাখা হয় না।" })}</p>
          </div>}
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{status}</p>
      {settings.wake && !open && hf !== "disabled" && (
        hf === "paused" || hf === "permission"
          ? <button type="button" className="prohor-voice-chip" onClick={resumeWake} disabled={micBlocked} title={micBlocked ? w({ en: "Allow the microphone in the browser's site settings", bn: "ব্রাউজারের সাইট সেটিংসে মাইকের অনুমতি দিন" }) : undefined}>
            <Play size={14} aria-hidden="true" />{micBlocked ? w({ en: "Microphone blocked", bn: "মাইক বন্ধ" }) : w({ en: "Tap to resume “Hey Prohor”", bn: "“হেই প্রহর” আবার চালু করতে চাপুন" })}
          </button>
          : <p className="prohor-voice-chip" data-state={hf}>{w(hfWords[hf] ?? hfWords.rearming!)}</p>
      )}
      <button
        ref={fab}
        type="button"
        className="prohor-voice-fab"
        aria-label={listening || handsFreeTurn ? w({ en: "Stop listening", bn: "শোনা থামান" }) : label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-listening={listening || handsFreeTurn ? "true" : undefined}
        onClick={() => { primeAudio(); if (handsFreeTurn) cancelTurn(); else if (listening) finishListening(); else void startListening(); }}
      >
        {/* The orb plus a visible words label, so the floating button says
            what it does without needing a screen reader or a guess. */}
        <span ref={orbRef} className="prohor-orb" data-state={orbState} aria-hidden="true"><span className="prohor-orb-swirl" /><span className="prohor-orb-grain" /></span>
        <span className="prohor-voice-fab-label">{listening || handsFreeTurn ? w({ en: "Stop listening", bn: "শোনা থামান" }) : label}</span>
      </button>
    </div>
  );
}

const ON_DEVICE_WAKE_NOTICE: Words = {
  en: "PROHOR can keep listening for “Hey Prohor” on this device while this page is open and in front. That sound is not sent anywhere or kept.",
  bn: "এই পাতা খোলা ও সামনে থাকলে প্রহর এই ডিভাইসেই “হেই প্রহর” শোনার অপেক্ষা করতে পারে। সেই শব্দ কোথাও পাঠানো বা রাখা হয় না।",
};
/** Asked once on this device, after her first spoken request: plain words, no company names (those are in Voice settings). */
/** The settings switch, in plain words: no company or model names are shown (the service is a server setting). */
const WHISPER_SETTING: Words = {
  en: "Understand my words more accurately (sent online, nothing kept; passwords never sent)",
  bn: "আমার কথা আরও নির্ভুলভাবে বোঝো (অনলাইনে যায়, কিছু রাখা হয় না; পাসওয়ার্ড কখনো নয়)",
};
const CLOUD_WAKE_NOTICE: Words = {
  en: "This device cannot listen for “Hey Prohor” on its own. If you agree, PROHOR listens online: while this page is open and in front, the sound of the room is sent online so it can hear “Hey Prohor”. PROHOR does not keep it. Nothing runs until you say the words.",
  bn: "এই ডিভাইস নিজে “হেই প্রহর” শুনতে পারে না। আপনি রাজি হলে প্রহর অনলাইনে শুনবে: এই পাতা খোলা ও সামনে থাকলে ঘরের শব্দ অনলাইনে পাঠানো হবে, যাতে “হেই প্রহর” শোনা যায়। প্রহর তা রাখে না। কথাগুলো না বলা পর্যন্ত কিছু চলে না।",
};

const signedIn = () => fetch("/api/me").then((response) => response.ok, () => false);

type Decision = { call?: { name: string; args: Record<string, unknown> }; reason?: string; source?: string } | null;
/** Which one thing she wants (/api/ai/voice-intent). It only names an action; nothing runs from here. */
async function askDecision(text: string, signal?: AbortSignal): Promise<Decision> {
  const response = await fetch("/api/ai/voice-intent", { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcript: text }) });
  return (await response.json().catch(() => null)) as Decision;
}

/** Barta's reviewed danger rules (bleeding, fits, crisis): these always open help. */
function isUrgent(said: string) {
  const text = withoutMotionCommand(said);
  const safety = getBartaSafetyResponse(text, /[ঀ-৿]/u.test(text) ? "bn" : "en");
  return !!safety && "reason" in safety && (safety.reason === "urgent_care" || safety.reason === "crisis_support");
}

/** What PROHOR says when she presses the start link: who it is, what to say, and how to call it next time. */
function greetingWords(wakeOn: boolean): Words {
  const hint = wakeOn ? { en: "", bn: "" }
    : { en: " To call me next time without a button, say “turn on Hey Prohor”.", bn: " পরের বার বোতাম ছাড়া ডাকতে চাইলে বলুন “হেই প্রহর চালু করো”।" };
  return {
    en: `I'm PROHOR, here for mothers' care. Tell me what you need, for example “what can I get here” or “create account”.${hint.en}`,
    bn: `আমি প্রহর, মায়েদের যত্নের সাথী। বলুন কী করতে চান, যেমন “প্রহরে কী আছে” বা “অ্যাকাউন্ট খোলো”।${hint.bn}`,
  };
}

/** Reduced motion (system or PROHOR setting): the orb stays still and state is given in words. */
function stillMotion() {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce");
}

function supportWords(support: WakeSupport | null): Words {
  if (support === "insecure") return { en: "Hands-free needs a secure (https) page. Tap the orb to talk, or type.", bn: "হাত ছাড়া শোনার জন্য নিরাপদ (https) পাতা দরকার। অর্বে চাপুন বা লিখুন।" };
  if (support === "remote_only") return { en: "This browser can only recognise speech on its provider's servers, so hands-free stays off here: standby sound would leave your phone. Tap the orb to talk, or type.", bn: "এই ব্রাউজার শুধু তাদের সার্ভারে কথা চেনে, তাই এখানে হাত ছাড়া বন্ধ থাকে: অপেক্ষার শব্দ ফোনের বাইরে যেত। অর্বে চাপুন বা লিখুন।" };
  if (support === "downloadable") return { en: "On-device speech for this language is not installed yet.", bn: "এই ভাষার ডিভাইস-ভিত্তিক কথা চেনা এখনো নামানো হয়নি।" };
  return { en: "This browser cannot listen for “Hey Prohor”. Tap the orb to talk, or type.", bn: "এই ব্রাউজার “হেই প্রহর” শুনতে পারে না। অর্বে চাপুন বা লিখুন।" };
}

function scaleName(scale: ProhorTextScale, bn: boolean) {
  const names = { default: ["Standard", "সাধারণ"], large: ["Large", "বড়"], "extra-large": ["Extra large", "আরও বড়"], huge: ["Largest", "সবচেয়ে বড়"] } as const;
  return names[scale][bn ? 1 : 0];
}
