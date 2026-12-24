"use client";

import { AppButton } from "@/components/ui/AppButton";
import {
  browserSpeechProvider,
  type SpeechSession,
} from "@/features/bujhi/speech-service";
import { useHydrated } from "@/lib/use-hydrated";
import {
  builtInSpeechIsBlocked,
  canRecordAudio,
  startRecordedDictation,
} from "../lib/recorded-dictation";

/** The mother's yes to server transcription lasts for this browser tab only. */
const SERVER_CONSENT_KEY = "prohor-dictation-server-consent";
/** Composer consent (Barta): agreed before any mic start, this tab only. */
const DICTATION_CONSENT_KEY = "prohor-dictation-consent";
function readDictationConsent() {
  try { return sessionStorage.getItem(DICTATION_CONSENT_KEY) === "yes"; } catch { return false; }
}
function readServerConsent() {
  try {
    return sessionStorage.getItem(SERVER_CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}
import { Info, Mic, Square, X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";

type Props = {
  /** Current field text and its hard limit. Words that do not fit are held, never cut off. */
  value: string;
  maxLength: number;
  /** Receives the field text with the recognised words appended. The mother can still edit it; nothing is submitted. */
  onChange: (next: string) => void;
  /** Language the microphone listens in. */
  language?: "bn" | "en";
  /** Language of the labels and hints around the microphone. Defaults to the listening language. */
  uiLanguage?: "bn" | "en";
  /** Hide the "characters left" line when the host field already shows its own counter. */
  hideCounter?: boolean;
  /**
   * Quiet layout: only the microphone control and a short help label show.
   * Everything else (steps, consent option, notes) opens in a popup on hover, focus or tap.
   */
  compact?: boolean;
  /** Circular microphone presentation; the start label stays available to screen readers. */
  iconOnlyStart?: boolean;
  helpLabel?: string;
  helpContent?: ReactNode;
  /** When false, the help panel opens only on click/focus — never by itself
   * on hover, so it cannot cover a conversation she is reading (Barta). */
  helpOnHover?: boolean;
  hideLanguageSelect?: boolean;
  disabled?: boolean;
  onListeningChange?: (listening: boolean) => void;
  focusTargetRef?: RefObject<HTMLElement | null>;
  className?: string;
  /**
   * Explicit-stop dictation (Barta): keep recording through pauses until the mother presses
   * Stop dictation, show the elapsed time, then add all words once. Other surfaces keep the
   * default, which adds words at each pause.
   */
  explicitStop?: boolean;
  /** The speaker may mix Bangla and English; server transcription is told to keep both scripts. */
  mixedLanguage?: boolean;
  /** Ask for explicit consent before the microphone starts. */
  requireConsent?: boolean;
  /** Barta composer: tap starts the microphone immediately (browser permission
      prompt handles access); no consent/fallback text panel ever appears. */
  directMic?: boolean;
};

/** Visible session cap for explicit-stop dictation. Pieces of at most 25 s keep each upload under the server's 30 s and 3 MB limits. */
const EXPLICIT_MAX_SECONDS = 120;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
/** Development-only lifecycle trace: event names and timings, never audio or words. */
function trace(event: string, since: number) {
  if (process.env.NODE_ENV === "development") console.info(`[dictation] ${event} +${Math.round(performance.now() - since)}ms`);
}

/** Hover has to rest on the help label this long before the popup opens. */
const HOVER_DELAY_MS = 1000;

const copy = {
  en: {
    start: "Speak instead of typing",
    stop: "Stop",
    cancel: "Cancel",
    listening:
      "Microphone is on. Speak now; your words appear when you pause. Press Stop when you finish.",
    done: "Added to the box above. Check and edit it before you send anything.",
    empty: "Nothing was heard. Try again or type.",
    remote:
      "Also allow my browser's own speech service if on-device recognition is not installed (the browser may send audio to its provider).",
    fallback: "Voice input is optional. You can always type.",
    needsRemote:
      "No on-device speech pack. Use your browser's speech service, or type.",
    useRemote: "Use browser speech service",
    offerRecorder:
      "Browser speech is not working here. Record to turn voice into text, or type.",
    useRecorder: "Record and turn my voice into text",
    transcribing: "Turning your voice into text…",
    waiting: "Waiting for the microphone…",
    stopDictation: "Stop dictation",
    recording: "Recording",
    explicitListening: "Recording. Speak at your own pace; pauses are fine. Press Stop dictation when you finish (up to 2 minutes). Nothing is sent.",
    explicitTranscribing: "Transcribing…",
    capped: "You reached the 2-minute limit. What you said is in the box for review; tap the microphone to add more.",
  },
  bn: {
    start: "লেখার বদলে বলুন",
    stop: "থামান",
    cancel: "বাতিল",
    listening:
      "মাইক্রোফোন চালু। এখন বলুন; থামলেই কথাগুলো লেখা হয়ে যাবে। শেষ হলে থামান চাপুন।",
    done: "ওপরের ঘরে যোগ হয়েছে। কিছু পাঠানোর আগে দেখে নিয়ে বদলে নিন।",
    empty: "কিছু শোনা যায়নি। আবার চেষ্টা করুন বা লিখুন।",
    remote:
      "ডিভাইসে ভাষা প্যাক না থাকলে আমার ব্রাউজারের নিজস্ব স্পিচ সেবাও ব্যবহার করুন (ব্রাউজার অডিও তার সরবরাহকারীকে পাঠাতে পারে)।",
    fallback: "কণ্ঠে বলা ঐচ্ছিক। আপনি সবসময় লিখতে পারেন।",
    needsRemote:
      "ডিভাইসে স্পিচ প্যাক নেই। ব্রাউজারের স্পিচ সেবা ব্যবহার করুন, অথবা লিখুন।",
    useRemote: "ব্রাউজারের স্পিচ সেবা ব্যবহার করুন",
    offerRecorder:
      "ব্রাউজারের স্পিচ সেবা কাজ করছে না। রেকর্ড করে লেখায় বদলান, অথবা লিখুন।",
    useRecorder: "রেকর্ড করে কণ্ঠকে লেখায় বদলান",
    transcribing: "কণ্ঠকে লেখায় বদলানো হচ্ছে…",
    waiting: "মাইক্রোফোনের অপেক্ষা…",
    stopDictation: "বলা শেষ করুন",
    recording: "রেকর্ড হচ্ছে",
    explicitListening: "রেকর্ড হচ্ছে। নিজের মতো করে বলুন, মাঝে থামলেও চলবে। শেষ হলে \"বলা শেষ করুন\" চাপুন (সর্বোচ্চ ২ মিনিট)। কিছুই পাঠানো হয় না।",
    explicitTranscribing: "লেখায় রূপান্তর হচ্ছে…",
    capped: "২ মিনিটের সীমা পূর্ণ হয়েছে। যা বলেছেন তা দেখে নেওয়ার জন্য ঘরে আছে; আরও বলতে আবার মাইকে চাপ দিন।",
  },
} as const;

/** Turns the engine's short error codes into a plain explanation with a next step. */
function friendlyError(text: string, ui: "bn" | "en") {
  const code = /\(([a-z-]+)\)/.exec(text)?.[1];
  const bn = ui === "bn";
  switch (code) {
    case "network":
      return bn
        ? "ব্রাউজারের স্পিচ সেবায় পৌঁছানো যায়নি। ইন্টারনেট দেখুন, অথবা Chrome ব্যবহার করুন (কিছু ব্রাউজারে এই সেবা বন্ধ থাকে)। এখনকার জন্য আপনি লিখতে পারেন।"
        : "Could not reach your browser's speech service. Check your internet connection or try Google Chrome (some browsers block this service). You can type your question for now.";
    case "no-speech":
      return bn
        ? "কোনো কথা শোনা যায়নি। মাইক্রোফোনের কাছে একটু জোরে বলুন, তারপর থামান চাপুন। অথবা লিখুন।"
        : "No speech was heard. Speak a little louder near the microphone, then press Stop. Or type instead.";
    case "not-allowed":
      return bn
        ? "মাইক্রোফোনের অনুমতি বন্ধ আছে। ঠিকানা-বারের তালা/মাইক আইকনে চাপ দিয়ে এই সাইটের জন্য মাইক্রোফোন চালু করুন, তারপর আবার চেষ্টা করুন।"
        : "Microphone access is blocked. Click the lock or microphone icon in the address bar, allow the microphone for this site, then try again.";
    case "server-busy":
      return bn
        ? "লেখায় বদলানোর সেবা এখন ব্যস্ত। কয়েক সেকেন্ড পরে আবার চেষ্টা করুন, অথবা লিখুন।"
        : "The voice-to-text service is busy right now. Try again in a few seconds, or type.";
    case "server-unconfigured":
      return bn
        ? "এই সাইটে সার্ভারে কণ্ঠ থেকে লেখা চালু করা নেই। অনুগ্রহ করে লিখুন।"
        : "Voice-to-text is not set up on this site's server. Please type.";
    case "server-unreachable":
      return bn
        ? "প্রহরের সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন, অথবা লিখুন।"
        : "Could not reach PROHOR's server. Check your connection and try again, or type.";
    case "server-failed":
      return bn
        ? "কণ্ঠকে লেখায় বদলানো যায়নি। আবার চেষ্টা করুন, অথবা লিখুন।"
        : "Your voice could not be turned into text. Try again, or type.";
    case "too-long":
      return bn
        ? "রেকর্ডিংয়ের একটি অংশ অনেক লম্বা। একটু ছোট করে আবার বলুন।"
        : "Part of the recording was too long. Please try again in shorter parts.";
    case "interrupted":
      return bn
        ? "অন্য একটি অডিও বা মাইক্রোফোন বন্ধ হওয়ায় রেকর্ডিং থেমে গেছে। যা শোনা গেছে তা ঘরে আছে; চাইলে আবার বলুন বা লিখুন।"
        : "Recording stopped because another audio feature started or the microphone was disconnected. What was heard is in the box; speak again or type.";
    case "audio-capture":
      return bn ? "মাইক্রোফোন পাওয়া যায়নি। ডিভাইস দেখুন বা লিখুন।" : "No microphone was found. Check your device or type instead.";
    case "service-not-allowed":
    case "language-not-supported":
      return bn ? "এই ব্রাউজারে এই ভাষায় কণ্ঠে লেখা চলছে না। অনুগ্রহ করে লিখুন।" : "Voice input is not available for this language in this browser. Please type.";
    default:
      return text;
  }
}

/** One shared, user-started microphone control. Never listens on its own; never stores audio; never submits. */
export function VoiceDictationButton({
  value,
  maxLength,
  onChange,
  language,
  uiLanguage,
  hideCounter = false,
  compact = false,
  iconOnlyStart = false,
  helpLabel,
  helpContent,
  hideLanguageSelect = false,
  disabled = false,
  onListeningChange,
  focusTargetRef,
  className = "",
  explicitStop = false,
  mixedLanguage = false,
  helpOnHover = true,
  requireConsent = false,
  directMic = false,
}: Props) {
  const { prefs } = useAdaptPreferences();
  const hydrated = useHydrated();
  const [selectedLanguage, setLang] = useState<"bn" | "en">(
    () => language ?? (prefs.language === "en" ? "en" : "bn"),
  );
  const lang = hideLanguageSelect
    ? (language ?? selectedLanguage)
    : selectedLanguage;
  const ui = uiLanguage ?? lang;
  const c = copy[ui];
  const [state, setState] = useState<"idle" | "starting" | "listening">("idle");
  const [message, setMessage] = useState("");
  const [allowRemote, setAllowRemote] = useState(false);
  const [needsRemote, setNeedsRemote] = useState(false);
  const [offerRecorder, setOfferRecorder] = useState(false);
  const [useServer, setUseServer] = useState(readServerConsent);
  const [consentGiven, setConsentGiven] = useState(readDictationConsent);
  const [consentPrompt, setConsentPrompt] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [popupPlace, setPopupPlace] = useState<CSSProperties>();
  const [popupContainer, setPopupContainer] = useState<HTMLElement | null>(null);
  const helpId = useId();
  const helpButton = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const pinned = useRef(false);
  // Click-through guard: after a send/chip tap the composer shifts and a
  // click whose pointerdown landed elsewhere can arrive on this button,
  // opening the help panel by itself (seen live three times). Only a
  // press that starts on this button — or a keyboard activation
  // (detail 0) — may open it.
  const pressedHere = useRef(false);

  function closeHelp() {
    window.clearTimeout(hoverTimer.current);
    window.clearTimeout(closeTimer.current);
    pinned.current = false;
    setHelpOpen(false);
  }

  /** Opens beside the help label (to its right) so it never covers the conversation; falls back to above it on narrow screens. */
  function openHelp(byClick: boolean) {
    const button = helpButton.current;
    if (!button) return;
    setPopupContainer(button.closest("dialog") ?? document.body);
    window.clearTimeout(hoverTimer.current);
    window.clearTimeout(closeTimer.current);
    const box = button.getBoundingClientRect();
    const width = Math.min(352, window.innerWidth - 16);
    pinned.current = byClick;
    setPopupPlace(
      box.right + 12 + width <= window.innerWidth - 8
        ? {
            left: box.right + 12,
            bottom: Math.max(8, window.innerHeight - box.bottom),
          }
        : {
            right: Math.max(8, window.innerWidth - box.right),
            bottom: window.innerHeight - box.top + 8,
          },
    );
    setHelpOpen(true);
  }

  useEffect(() => {
    if (!helpOpen) return;
    const close = () => closeHelp();
    window.addEventListener("scroll", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close);
      window.removeEventListener("resize", close);
    };
  }, [helpOpen]);

  useEffect(
    () => () => {
      window.clearTimeout(hoverTimer.current);
      window.clearTimeout(closeTimer.current);
    },
    [],
  );
  const [held, setHeld] = useState("");
  const [interim, setInterim] = useState("");
  const startValue = useRef("");
  const startHeld = useRef("");
  const cancelled = useRef(false);
  const supported =
    hydrated &&
    Boolean(
      (window as unknown as Record<string, unknown>).SpeechRecognition ??
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition,
    );
  const latest = useRef({ value, maxLength, onChange });
  useEffect(() => {
    latest.current = { value, maxLength, onChange };
  }, [value, maxLength, onChange]);
  const session = useRef<SpeechSession | null>(null);
  const heard = useRef(false);
  const failed = useRef(false);
  /** Each start gets a number; callbacks from an older session are ignored. */
  const run = useRef(0);
  /** Explicit-stop: words collected during the session, added once at the end. */
  const pending = useRef<string[]>([]);
  const capped = useRef(false);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!explicitStop || state !== "listening") return;
    const began = Date.now();
    const tick = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - began) / 1000);
      setElapsed(seconds);
      if (seconds >= EXPLICIT_MAX_SECONDS && !capped.current) {
        capped.current = true;
        session.current?.stop();
      }
    }, 1000);
    return () => window.clearInterval(tick);
  }, [explicitStop, state]);

  useEffect(() => () => session.current?.cancel(), []);

  // Barta composer (directMic): status text must never sit inline and
  // break the composer layout (ছবি দিয়ে / পাঠান collapse). Quiet
  // statuses (done/listening/cancelled) are screen-reader only; real
  // errors (no speech heard, mic blocked…) float as a small popup
  // above the composer and auto-dismiss.
  const quietMessage =
    message === c.done ||
    message === c.explicitListening ||
    message === c.listening ||
    message === c.transcribing ||
    message === c.explicitTranscribing ||
    message === c.waiting ||
    message.startsWith("কথা বাতিল করা হয়েছে") ||
    message.startsWith("Dictation cancelled");
  const popupMessage = directMic && message && !quietMessage ? message : "";
  useEffect(() => {
    if (!popupMessage) return;
    // One popup at a time: an error replaces the help popup instead of
    // stacking over it. Opening help likewise dismisses the error below.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one popup at a time
    closeHelp();
    const timer = window.setTimeout(() => setMessage(""), 8000);
    return () => window.clearTimeout(timer);
  }, [popupMessage]);

  // Never truncates: words that would pass the limit are kept visible below until there is room.
  function add(words: string) {
    const { value: current, maxLength: max, onChange: change } = latest.current;
    const next = `${current}${current && !/\s$/.test(current) ? " " : ""}${words}`;
    if (next.length <= max) {
      change(next);
      setHeld("");
      return;
    }
    setHeld((previous) => (previous ? `${previous} ${words}` : words));
    setMessage(
      ui === "bn"
        ? `সীমা ${max} অক্ষর। এই কথাগুলো যোগ হয়নি; নিচে রাখা আছে। লেখা ছোট করে "রাখা কথা যোগ করুন" চাপুন।`
        : `The limit is ${max} characters. These words were not added and are kept below. Shorten your text, then press “Add held words”.`,
    );
  }

  async function start(remoteOverride = false, server = useServer, consented = consentGiven) {
    if (state !== "idle") return;
    // Consent before any microphone start, like the floating voice button:
    // she reads where her voice goes and can choose typing instead.
    if (requireConsent && !consented && !server) {
      setConsentPrompt(true);
      return;
    }
    if (directMic && !server && (!supported || builtInSpeechIsBlocked())) {
      // Mic on immediately: recorded dictation triggers the browser's own
      // microphone permission prompt; no panel in between.
      server = true;
    } else if (
      !server &&
      canRecordAudio() &&
      (!supported || builtInSpeechIsBlocked())
    ) {
      setOfferRecorder(true);
      return;
    }
    if (server && !useServer) {
      setUseServer(true);
      try {
        sessionStorage.setItem(SERVER_CONSENT_KEY, "yes");
      } catch {
        // Consent then lasts until this page closes.
      }
    }
    if (remoteOverride) setAllowRemote(true);
    setNeedsRemote(false);
    setOfferRecorder(false);
    heard.current = false;
    failed.current = false;
    cancelled.current = false;
    capped.current = false;
    pending.current = [];
    const myRun = ++run.current;
    const current = () => run.current === myRun;
    const since = performance.now();
    trace("start", since);
    startValue.current = latest.current.value;
    startHeld.current = held;
    setMessage(explicitStop ? c.waiting : "");
    setInterim("");
    setState("starting");
    // The host form stays locked from the first tap until the words are in the field.
    if (explicitStop) onListeningChange?.(true);
    let endedBeforeStartCompleted = false;
    let lastInterim = "";
    try {
      const handlers = {
        onText: (text: string) => {
          if (!current() || !text.trim()) return;
          heard.current = true;
          trace("final-piece", since);
          if (explicitStop) {
            pending.current.push(text.trim());
            lastInterim = "";
            setInterim(pending.current.join(" "));
            return;
          }
          add(text.trim());
          setInterim("");
        },
        onInterim: (text: string) => {
          if (!current()) return;
          lastInterim = text;
          setInterim(explicitStop ? [...pending.current, lastInterim].join(" ").trim() : text);
        },
        onError: (text: string) => {
          if (!current()) return;
          trace("error", since);
          endedBeforeStartCompleted = true;
          failed.current = true;
          setState("idle");
          session.current = null;
          onListeningChange?.(false);
          setMessage(friendlyError(text, ui));
          if (
            !directMic &&
            !server &&
            canRecordAudio() &&
            /\((network|service-not-allowed|language-not-supported)\)/.test(text)
          )
            setOfferRecorder(true);
        },
        onEnd: () => {
          if (!current()) return;
          trace(cancelled.current ? "cancelled" : "end", since);
          endedBeforeStartCompleted = true;
          // Explicit-stop: all collected words go into the field once, after the mother pressed Stop.
          if (explicitStop && !cancelled.current && pending.current.length) add(pending.current.join(" "));
          pending.current = [];
          setState("idle");
          session.current = null;
          onListeningChange?.(false);
          setInterim("");
          if (focusTargetRef?.current)
            window.requestAnimationFrame(() => focusTargetRef.current?.focus());
          if (cancelled.current) {
            latest.current.onChange(startValue.current);
            setHeld(startHeld.current);
            setInterim("");
            setMessage(
              ui === "bn"
                ? "কথা বাতিল করা হয়েছে। আগের লেখা রাখা আছে।"
                : "Dictation cancelled. Your earlier text is unchanged.",
            );
          } else if (capped.current && heard.current) setMessage(c.capped);
          else if (!failed.current)
            setMessage(heard.current ? c.done : c.empty);
        },
      };
      const opened = server
        ? await startRecordedDictation({
            language: lang,
            mixed: mixedLanguage,
            explicit: explicitStop,
            onTranscribing: () => {
              if (!current()) return;
              trace("transcribing", since);
              setState("starting");
              setMessage(explicitStop ? c.explicitTranscribing : c.transcribing);
            },
            ...handlers,
          })
        : await browserSpeechProvider.transcribe({
            language: lang === "bn" ? "bn-BD" : "en-US",
            allowRemote: allowRemote || remoteOverride,
            keepAlive: explicitStop,
            ...handlers,
          });
      if (endedBeforeStartCompleted || !current()) return;
      trace("recording", since);
      setElapsed(0);
      session.current = opened;
      setState("listening");
      onListeningChange?.(true);
      setMessage(explicitStop ? c.explicitListening : c.listening);
    } catch (error) {
      setState("idle");
      onListeningChange?.(false);
      if (
        error instanceof Error &&
        /on-device language pack is unavailable/i.test(error.message)
      ) {
        if (directMic && canRecordAudio()) {
          void start(false, true, true);
          return;
        }
        setNeedsRemote(true);
        setOfferRecorder(canRecordAudio());
        setMessage("");
        return;
      }
      setMessage(error instanceof Error ? friendlyError(error.message, ui) : c.empty);
    }
  }

  /** Stop once: intake ends, and explicit-stop shows Transcribing until the words arrive. */
  function stopNow() {
    if (state !== "listening") return;
    if (explicitStop) {
      setState("starting");
      setMessage(c.explicitTranscribing);
    }
    session.current?.stop();
  }
  const recordingLabel = explicitStop
    ? `${c.recording} ${clock(elapsed)} / ${clock(EXPLICIT_MAX_SECONDS)}`
    : ui === "bn" ? "রেকর্ড চলছে" : "Recording";

  const canRecord = hydrated && canRecordAudio();
  const dismissPrompts = () => {
    setNeedsRemote(false);
    setOfferRecorder(false);
    setConsentPrompt(false);
    focusTargetRef?.current?.focus();
  };
  // Escape must dismiss the consent/failure prompt wherever focus is:
  // after tapping বলুন focus stays on the mic button, outside the panel,
  // so a panel-local key handler never sees the key.
  useEffect(() => {
    if (!consentPrompt && !needsRemote && !offerRecorder) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setNeedsRemote(false);
      setOfferRecorder(false);
      setConsentPrompt(false);
      focusTargetRef?.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [consentPrompt, needsRemote, offerRecorder, focusTargetRef]);
  const consentPanel = !directMic && consentPrompt ? (
    <div
      role="alertdialog"
      aria-label={ui === "bn" ? "মাইক চালু হওয়ার আগে জেনে নিন" : "Before the microphone starts"}
      className="grid gap-2 rounded-field border border-pro-warning bg-pro-warning-soft p-3 text-sm leading-relaxed text-pro-text"
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); dismissPrompts(); } }}
    >
      <p>{ui === "bn"
        ? "মাইক চালু হওয়ার আগে জেনে নিন: আপনার কথা লেখায় বদলাতে অনলাইনে পাঠানো হতে পারে (ব্রাউজারের কণ্ঠ-সেবা, অথবা প্রহরের লেখা-করার সেবা)। প্রহর অডিও জমা রাখে না; শুধু লেখা কথাটিই ঘরে যোগ হয়, কিছু পাঠানো হয় না।"
        : "Before the microphone starts: your voice may be sent online to turn it into text (your browser's speech service, or PROHOR's transcription service). PROHOR does not store audio; only the written words are added to the box, and nothing is sent."}</p>
      <div className="flex flex-wrap gap-2">
        <AppButton variant="primary" size="sm" disabled={disabled || state !== "idle"}
          onClick={() => {
            setConsentGiven(true);
            try { sessionStorage.setItem(DICTATION_CONSENT_KEY, "yes"); } catch { /* this page only */ }
            setConsentPrompt(false);
            void start(false, useServer, true);
          }}>
          <Mic size={15} aria-hidden="true" />
          {ui === "bn" ? "রাজি, বলব" : "Agree and speak"}
        </AppButton>
        <AppButton variant="ghost" size="sm" onClick={dismissPrompts}>
          <X size={15} aria-hidden="true" />
          {ui === "bn" ? "লিখে দেব" : "Type instead"}
        </AppButton>
      </div>
    </div>
  ) : null;
  const remotePrompt = !directMic && (needsRemote || offerRecorder) ? (
    <div
      role="alert"
      className="grid gap-2 rounded-field border border-pro-warning bg-pro-warning-soft p-3 text-sm leading-relaxed text-pro-text"
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); dismissPrompts(); } }}
    >
      {needsRemote && <p>{c.needsRemote}</p>}
      {offerRecorder && <p>{c.offerRecorder}</p>}
      <div className="flex flex-wrap gap-2">
        {needsRemote && (
          <AppButton
            variant="secondary"
            size="sm"
            disabled={disabled || state !== "idle"}
            onClick={() => void start(true)}
          >
            <Mic size={15} aria-hidden="true" />
            {c.useRemote}
          </AppButton>
        )}
        {canRecord && (
          <AppButton
            variant="secondary"
            size="sm"
            disabled={disabled || state !== "idle"}
            onClick={() => void start(false, true)}
          >
            <Mic size={15} aria-hidden="true" />
            {c.useRecorder}
          </AppButton>
        )}
        <AppButton variant="ghost" size="sm" onClick={dismissPrompts}>
          <X size={15} aria-hidden="true" />
          {ui === "bn" ? "বন্ধ করে লিখুন" : "Close and type"}
        </AppButton>
      </div>
    </div>
  ) : null;

  const errorPopup = popupMessage ? (
    <div
      role="alert"
      className="absolute bottom-full left-0 z-50 mb-2 flex w-[min(20rem,80vw)] items-start gap-2 rounded-card border border-pro-control-border bg-pro-elevated p-3 text-sm leading-relaxed text-pro-text shadow-[0_1rem_2.5rem_-1rem_rgb(var(--pro-shadow-rgb)/0.45)]"
    >
      <p className="min-w-0 flex-1">{popupMessage}</p>
      <button
        type="button"
        aria-label={ui === "bn" ? "বন্ধ করুন" : "Close"}
        onClick={() => {
          setMessage("");
          focusTargetRef?.current?.focus();
        }}
        className="grid size-8 shrink-0 place-items-center rounded-pill hover:bg-pro-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  ) : null;

  const controls =
    state === "listening" ? (
      <>
        <AppButton
          variant="primary"
          size="sm"
          onClick={stopNow}
        >
          <Square size={15} aria-hidden="true" />
          {explicitStop ? c.stopDictation : c.stop}
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          onClick={() => {
            cancelled.current = true;
            session.current?.cancel();
          }}
        >
          <X size={15} aria-hidden="true" />
          {c.cancel}
        </AppButton>
        <span aria-hidden="true" className="font-semibold text-pro-danger">
          ● {recordingLabel}
        </span>
      </>
    ) : (
      <AppButton
        variant="ghost"
        size="sm"
        disabled={disabled || state === "starting" || (!supported && !canRecord)}
        aria-label={c.start}
        onClick={() => void start()}
        data-dictation-start={iconOnlyStart ? "true" : undefined}
      >
        <Mic size={15} aria-hidden="true" />
        <span className={iconOnlyStart ? "sr-only" : undefined}>{compact && explicitStop ? (ui === "bn" ? "বলুন" : "Speak") : c.start}</span>
      </AppButton>
    );

  if (compact) {
    const unsupported =
      ui === "bn"
        ? "এই ব্রাউজারে কণ্ঠে লেখা সমর্থিত নয়। অনুগ্রহ করে লিখুন।"
        : "Voice input is not supported in this browser. Please type.";
    const helpTitle =
      helpLabel ?? (ui === "bn" ? "ভয়েস সহায়তা" : "Voice help");
    return (
      <div
        className={`relative grid gap-2 ${className}`}
        lang={ui}
        onKeyDown={(event) => {
          if (event.key === "Escape" && helpOpen) {
            closeHelp();
            helpButton.current?.focus();
          }
        }}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (
            helpOpen &&
            !event.currentTarget.contains(next) &&
            !(next instanceof Node && popup.current?.contains(next))
          )
            closeHelp();
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div data-dictation-controls className="flex flex-wrap items-center gap-2">{controls}</div>
          <button
            ref={helpButton}
            type="button"
            aria-expanded={helpOpen}
            aria-label={helpTitle}
            aria-controls={helpOpen ? helpId : undefined}
            onPointerDown={() => { pressedHere.current = true; }}
            onClick={(event) => {
              const fromPressHere = pressedHere.current;
              pressedHere.current = false;
              if (event.detail > 0 && !fromPressHere) return;
              if (helpOpen && pinned.current) closeHelp();
              else { if (popupMessage) setMessage(""); openHelp(true); }
            }}
            onPointerEnter={(event) => {
              if (!helpOnHover || event.pointerType !== "mouse" || helpOpen) {
                window.clearTimeout(closeTimer.current);
                return;
              }
              hoverTimer.current = window.setTimeout(
                () => { if (popupMessage) setMessage(""); openHelp(false); },
                HOVER_DELAY_MS,
              );
            }}
            onPointerLeave={() => {
              window.clearTimeout(hoverTimer.current);
              if (helpOpen && !pinned.current)
                closeTimer.current = window.setTimeout(closeHelp, 250);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-pill px-2 text-sm font-semibold text-pro-primary transition-colors duration-[var(--pro-duration-fast)] hover:bg-pro-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
          >
            <Info size={16} aria-hidden="true" />
            <span>{helpTitle}</span>
          </button>
        </div>
        {errorPopup}
        {consentPanel}
        {remotePrompt}
        {held && (
          <div className="grid gap-2 rounded-field border border-pro-warning p-3">
            <p lang={lang}>{held}</p>
            <AppButton
              variant="secondary"
              size="sm"
              disabled={value.length + held.length + 1 > maxLength}
              onClick={() => add(held)}
            >
              {ui === "bn" ? "রাখা কথা যোগ করুন" : "Add held words"}
            </AppButton>
          </div>
        )}
        {interim && (
          <div
            role="region"
            aria-label={ui === "bn" ? "লাইভ ট্রান্সক্রিপ্ট" : "Live transcript"}
            lang={lang}
          >
            <p className="text-sm text-pro-muted">
              <span className="font-semibold">
                {ui === "bn" ? "শোনা যাচ্ছে:" : "Heard so far:"}
              </span>{" "}
              <mark>{interim}</mark>
            </p>
          </div>
        )}
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={
            // Barta composer (directMic): no visible status text inline —
            // it collapses ছবি দিয়ে / পাঠান. Screen readers still hear
            // it; errors float in the popup above instead.
            directMic ? "sr-only" : "text-sm text-pro-muted empty:hidden"
          }
        >
          {/* While the error popup (role=alert) shows, this status stays
              empty so the same error is not announced twice. */}
          {popupMessage ? "" : message || (!supported && !canRecord ? unsupported : "")}
        </p>
        {helpOpen &&
          popupPlace &&
          popupContainer &&
          createPortal(
            <div
              ref={popup}
              id={helpId}
              role="group"
              aria-label={helpTitle}
              lang={ui}
              style={popupPlace}
              onPointerEnter={() => window.clearTimeout(closeTimer.current)}
              onPointerLeave={() => {
                if (!pinned.current)
                  closeTimer.current = window.setTimeout(closeHelp, 250);
              }}
              className="fixed z-50 w-[min(22rem,calc(100vw-1rem))] max-h-[calc(100svh-1rem)] overflow-y-auto rounded-card border border-pro-control-border bg-pro-elevated p-4 text-sm leading-relaxed text-pro-text shadow-[0_1rem_2.5rem_-1rem_rgb(var(--pro-shadow-rgb)/0.45)] transition duration-[var(--pro-duration-normal)] ease-pro starting:-translate-x-1 starting:opacity-0 motion-reduce:transition-none"
            >
              <div className="grid gap-2.5">
                {helpContent}
                {supported && state === "idle" && (
                  <label className="flex min-h-11 items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 shrink-0"
                      disabled={disabled}
                      checked={allowRemote}
                      onChange={(event) =>
                        setAllowRemote(event.currentTarget.checked)
                      }
                    />
                    {c.remote}
                  </label>
                )}
                <p className="text-pro-muted">
                  {supported || canRecord ? c.fallback : unsupported}
                </p>
              </div>
            </div>,
            popupContainer,
          )}
      </div>
    );
  }

  return (
    <div className={`relative grid gap-2 ${className}`} lang={ui}>
      {errorPopup}
      {!hideLanguageSelect && (
        <label className="grid max-w-xs gap-1 text-sm font-medium">
          {ui === "bn" ? "কথার ভাষা" : "Spoken language"}
          <select
            className="min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3 text-base"
            value={lang}
            disabled={disabled || state !== "idle"}
            onChange={(event) =>
              setLang(event.currentTarget.value === "en" ? "en" : "bn")
            }
          >
            <option value="bn">বাংলা</option>
            <option value="en">English</option>
          </select>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {state === "listening" ? (
          <>
            <AppButton
              variant="primary"
              size="sm"
              onClick={stopNow}
            >
              <Square size={15} aria-hidden="true" />
              {explicitStop ? c.stopDictation : c.stop}
            </AppButton>
            <AppButton
              variant="ghost"
              size="sm"
              onClick={() => {
                cancelled.current = true;
                session.current?.cancel();
              }}
            >
              <X size={15} aria-hidden="true" />
              {c.cancel}
            </AppButton>
            <span aria-hidden="true" className="font-semibold text-pro-danger">
              ● {recordingLabel}
            </span>
          </>
        ) : (
          <AppButton
            variant="ghost"
            size="sm"
            disabled={disabled || state === "starting" || (!supported && !canRecord)}
            onClick={() => void start()}
          >
            <Mic size={15} aria-hidden="true" />
            {c.start}
          </AppButton>
        )}
      </div>
      {supported && state === "idle" && (
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1 size-5"
            disabled={disabled}
            checked={allowRemote}
            onChange={(event) => setAllowRemote(event.currentTarget.checked)}
          />
          {c.remote}
        </label>
      )}
      {!supported && !canRecord && (
        <p className="text-sm text-pro-muted">
          {ui === "bn"
            ? "এই ব্রাউজারে কণ্ঠে লেখা সমর্থিত নয়। অনুগ্রহ করে লিখুন।"
            : "Voice input is not supported in this browser. Please type."}
        </p>
      )}
      {consentPanel}
      {remotePrompt}
      {held && (
        <div className="grid gap-2 rounded-field border border-pro-warning p-3">
          <p lang={lang}>{held}</p>
          <AppButton
            variant="secondary"
            size="sm"
            disabled={value.length + held.length + 1 > maxLength}
            onClick={() => add(held)}
          >
            {ui === "bn" ? "রাখা কথা যোগ করুন" : "Add held words"}
          </AppButton>
        </div>
      )}
      {interim && (
        <div
          role="region"
          aria-label={ui === "bn" ? "লাইভ ট্রান্সক্রিপ্ট" : "Live transcript"}
          lang={lang}
        >
          <p className="text-sm text-pro-muted">
            <span className="font-semibold">
              {ui === "bn" ? "শোনা যাচ্ছে:" : "Heard so far:"}
            </span>{" "}
            <mark>{interim}</mark>
          </p>
        </div>
      )}
      {!hideCounter && (
        <p className="text-sm text-pro-muted" aria-hidden="true">
          {ui === "bn"
            ? `বাকি ${Math.max(0, maxLength - value.length)} অক্ষর (সর্বোচ্চ ${maxLength})`
            : `${Math.max(0, maxLength - value.length)} characters left (maximum ${maxLength})`}
        </p>
      )}
      {message ? (
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={directMic ? "sr-only" : "text-sm text-pro-muted"}
        >
          {popupMessage ? "" : message}
        </p>
      ) : directMic ? null : (
        <p className="text-sm text-pro-muted">
          {supported
            ? c.fallback
            : ui === "bn"
              ? "এই ব্রাউজারে কণ্ঠে লেখা সমর্থিত নয়। অনুগ্রহ করে লিখুন।"
              : "Voice input is not supported in this browser. Please type."}
        </p>
      )}
    </div>
  );
}
