"use client";

import { NetworkStatus } from "@/components/pwa/NetworkStatus";
import {
  AACComposer,
  HeldAacText,
  VoiceDictationButton,
  clearStoredAacDraft,
  getStoredAacDraft,
  mergeAacText,
} from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { useHydrated } from "@/lib/use-hydrated";
import { bartaAnswerSchema, type BartaAnswer } from "@/lib/contracts/barta";
import { Bookmark, History, Image as PictureIcon, LayoutGrid, Trash2, X } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { bartaRelay, peekVoiceHandoff, sayAloud, subscribeVoiceHandoff, takeVoiceHandoff } from "@/features/voice/voice-handoff";
import { createPortal } from "react-dom";
import { BartaEducationChat, type BartaSlots } from "./BartaEducationChat";
import { handleBartaQuestionKeyDown } from "./barta-composer";
import { educationCopy, type Language } from "./barta-education-copy";
import styles from "./barta-education.module.css";
import workspaceStyles from "./barta-workspace.module.css";
import { detectBartaLanguage } from "./chat-language";
import { bartaDemoQuestions, getBartaDemoLanguage } from "./demo-questions";
import { BartaBoardIcon, BartaIconSprite } from "./BartaBoardIcons";
import { bartaHistoryResponseSchema, type SavedBartaTurn } from "./saved-history";

type ChatState =
  | { status: "idle" | "checking" }
  | { status: "response"; result: BartaAnswer; language: "bn" | "en" }
  | { status: "error"; message: string; language: "en" | "bn" };

const phoneQuery = "(max-width: 640px)";
function subscribePhone(onChange: () => void) {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const isPhone = () => window.matchMedia(phoneQuery).matches;

type Turn = {
  question: string;
  questionLanguage?: string;
  result: BartaAnswer;
  language: Language;
};
const subscribeDraft = (callback: () => void) => {
  window.addEventListener("prohor-aac-draft-change", callback);
  return () => window.removeEventListener("prohor-aac-draft-change", callback);
};
// Her explicit answer-language choice persists on this device: choosing
// English once must not silently revert to Bangla on the next visit,
// tab switch or reload (live audit: EN did not persist).
const subscribeAnswerLanguage = (callback: () => void) => {
  window.addEventListener("prohor-barta-answer-language-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("prohor-barta-answer-language-change", callback);
    window.removeEventListener("storage", callback);
  };
};
const readAnswerLanguage = (): Language | "auto" => {
  try {
    const saved = localStorage.getItem("prohor:barta-answer-language");
    return saved === "en" || saved === "bn" ? saved : "auto";
  } catch { return "auto"; }
};

function readErrorMessage(body: unknown): string {
  return body !== null &&
    typeof body === "object" &&
    "message" in body &&
    typeof body.message === "string" &&
    body.message.trim()
    ? body.message
    : "Barta is unavailable. Try again.";
}

/** `initialQuestion` only pre-fills the editable draft (e.g. from the dashboard); it is never sent automatically. */
export function BartaChatStarter({
  mode = "demo",
  initialQuestion = "",
  account,
  slots,
  onTopicPicked,
  onHistoryChange,
  onShowTopics,
  onShowHistory,
  onShowVisit,
  onShowHow,
}: {
  mode?: "demo" | "education";
  initialQuestion?: string;
  account?: string;
  /** Workspace targets: side panels and the history controls render there. */
  slots?: BartaSlots & { history?: HTMLElement | null };
  /** Called after a suggested question is placed in the draft, so the workspace can show the chat. */
  onTopicPicked?: () => void;
  /** Reports whether account history saving is on, for the page summary. */
  onHistoryChange?: (saving: boolean) => void;
  /** Opens the workspace Topics tab. */
  onShowTopics?: () => void;
  onShowHistory?: () => void;
  onShowVisit?: () => void;
  onShowHow?: () => void;
}) {
  const demo = mode === "demo";
  const { language: siteLanguage } = useLanguage();
  const [incoming, setIncoming] = useState("");
  const [symbolsOpen, setSymbolsOpen] = useState(false);
  // Remounts the picture board on "নতুন কথা" so a retained AAC sentence
  // or inserted state never leaks into the fresh conversation.
  const [aacEpoch, setAacEpoch] = useState(0);
  const storedDraft = useSyncExternalStore(
    subscribeDraft,
    () => getStoredAacDraft(account),
    () => null,
  );
  const answerLanguage = useSyncExternalStore(
    subscribeAnswerLanguage, readAnswerLanguage, () => "auto" as const,
  );
  const setAnswerLanguage = useCallback((next: Language | "auto") => {
    try { localStorage.setItem("prohor:barta-answer-language", next); }
    catch { /* storage unavailable */ }
    window.dispatchEvent(new CustomEvent("prohor-barta-answer-language-change"));
  }, []);
  const questionInput = useRef<HTMLTextAreaElement>(null);
  const pendingRequest = useRef<AbortController | null>(null);
  // A confirmed Prohor Voice draft arrives in memory (never in the URL) and is only pre-filled, never sent.
  const [question, setQuestion] = useState(() => {
    const spoken = peekVoiceHandoff("draft", (handoff) => handoff.module === "barta")?.text;
    return (spoken ? (initialQuestion.trim() ? `${initialQuestion.trimEnd()} ${spoken}` : spoken) : initialQuestion).slice(0, 1200);
  });
  // "Hey Prohor, ask Barta …": the question is sent through the same submit as her Send button.
  const sendSpoken = useRef<(text: string) => void>(() => {});
  // Asked by voice while Barta was still answering: sent as soon as that answer is in.
  const spokenNext = useRef<string | null>(null);
  // Kept in a ref and sent on the next tick, so a remount (React Strict Mode) neither aborts nor repeats it.
  const sendOnArrival = useRef<string | null>(null);
  useEffect(() => {
    const first = takeVoiceHandoff("draft", (item) => item.module === "barta"); // used by the initializer above
    if (first?.send) sendOnArrival.current = first.text;
    const timer = window.setTimeout(() => {
      const text = sendOnArrival.current;
      sendOnArrival.current = null;
      if (text) sendSpoken.current(text);
    }, 0);
    const unsubscribe = subscribeVoiceHandoff(() => {
      const handoff = takeVoiceHandoff("draft", (item) => item.module === "barta");
      if (!handoff) return;
      // Her existing draft is kept unless she chose Replace in Prohor Voice. A question already sent is not a draft.
      const replace = handoff.mode === "replace" || Boolean(questionInput.current?.dataset.sent);
      setQuestion((current) => (!replace && current.trim() ? `${current.trimEnd()} ${handoff.text}` : handoff.text).slice(0, 1200));
      if (handoff.send) sendSpoken.current(handoff.text);
      questionInput.current?.focus();
    });
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, []);
  // Her unsent draft survives leaving and returning in this tab, kept
  // under her own account's key so another account never sees it. A
  // handed-off/initial question wins over a stored draft.
  const draftKey = `prohor:barta-draft:${account ?? "guest"}`;
  const draftRestoredFor = useRef<string | null>(null);
  useEffect(() => {
    if (demo || draftRestoredFor.current === draftKey) return;
    const firstRestore = draftRestoredFor.current === null;
    draftRestoredFor.current = draftKey;
    try {
      const stored = sessionStorage.getItem(draftKey);
      if (stored && (firstRestore ? !question : true))
        // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring her saved draft
        setQuestion(stored.slice(0, 1200));
      else if (!firstRestore) setQuestion("");
    } catch { /* session storage unavailable: start fresh */ }
    // question is read once for the prefill check on first restore.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, draftKey]);
  const draftSaveArmedFor = useRef<string | null>(null);
  useEffect(() => {
    if (demo || draftRestoredFor.current !== draftKey) return;
    // First run for a key only arms saving: on an account switch the
    // question on screen is still the previous account's until restore
    // replaces it, and it must never be written under the new key.
    if (draftSaveArmedFor.current !== draftKey) {
      draftSaveArmedFor.current = draftKey;
      return;
    }
    try {
      if (question) sessionStorage.setItem(draftKey, question.slice(0, 1200));
      else sessionStorage.removeItem(draftKey);
    } catch { /* session storage unavailable */ }
  }, [demo, draftKey, question]);
  const [turns, setTurns] = useState<Turn[]>([]);
  // The thread survives a trip to Bondhon and back in this tab only
  // (session storage, never the URL or account history): returning from a
  // doctor consult must not erase the conversation she was in.
  const threadKey = `prohor:barta-thread:${account ?? "guest"}`;
  const threadRestored = useRef(false);
  useEffect(() => {
    if (demo || threadRestored.current) return;
    threadRestored.current = true;
    try {
      const raw = sessionStorage.getItem(threadKey);
      const parsed = raw ? JSON.parse(raw) as unknown : null;
      if (Array.isArray(parsed)) {
        const restored = parsed.slice(-12).flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const turn = item as { question?: unknown; result?: unknown; language?: unknown };
          const result = bartaAnswerSchema.safeParse(turn.result);
          return typeof turn.question === "string" && result.success
            ? [{ question: turn.question.slice(0, 1200), result: result.data, language: turn.language === "en" ? "en" as const : "bn" as const }]
            : [];
        });
        if (restored.length) window.setTimeout(() => setTurns(restored), 0);
      }
    } catch { /* session storage unavailable: start fresh */ }
  }, [demo, threadKey]);
  useEffect(() => {
    if (demo || !threadRestored.current) return;
    try {
      if (turns.length) sessionStorage.setItem(threadKey, JSON.stringify(turns.slice(-12)));
      else sessionStorage.removeItem(threadKey);
    } catch { /* session storage unavailable */ }
  }, [demo, turns, threadKey]);
  // A handed-off question explains itself once; after she sends or clears,
  // the note must not linger over an empty composer.
  const [prefillDone, setPrefillDone] = useState(false);
  const [saveHistory, setSaveHistory] = useState(false);
  // Internet/AI answers are opt-in only, off by default, remembered this
  // tab under her own account's key: one account's yes is never another
  // account's consent on a shared browser. The old shared key is ignored.
  const webConsentKey = `prohor:barta-web-consent:${account ?? "guest"}`;
  const readWebConsent = useCallback((key: string) => {
    try { return sessionStorage.getItem(key) === "yes"; } catch { return false; }
  }, []);
  const [webConsent, setWebConsent] = useState(() => readWebConsent(webConsentKey));
  const webConsentKeySeen = useRef(webConsentKey);
  useEffect(() => {
    if (webConsentKeySeen.current === webConsentKey) return;
    webConsentKeySeen.current = webConsentKey;
    setWebConsent(readWebConsent(webConsentKey));
  }, [webConsentKey, readWebConsent]);
  const toggleWebConsent = () => setWebConsent((on) => {
    try { sessionStorage.setItem(webConsentKey, on ? "no" : "yes"); } catch { /* this page only */ }
    return !on;
  });
  useEffect(() => {
    onHistoryChange?.(saveHistory);
  }, [saveHistory, onHistoryChange]);
  const [savedTurns, setSavedTurns] = useState<SavedBartaTurn[] | null>(null);
  const [historyNotice, setHistoryNotice] = useState("");
  const [deletingConversation, setDeletingConversation] = useState<string | null>(null);
  const [historyDeleteNotice, setHistoryDeleteNotice] = useState("");
  const conversation = useRef<string | null>(null);
  const savedRequest = useRef<{ key: string; text: string; language: string } | null>(null);
  const loadHistory = useCallback(async (signal?: AbortSignal) => {
    if (!account) return;
    try {
      const response = await fetch("/api/barta/history", { credentials: "same-origin", cache: "no-store", signal });
      const parsed = bartaHistoryResponseSchema.safeParse(await response.json());
      if (!response.ok || !parsed.success || parsed.data.userId !== account) throw new Error("History unavailable");
      if (!signal?.aborted) { setSavedTurns(parsed.data.turns); setHistoryNotice(""); }
    } catch {
      if (!signal?.aborted) setHistoryNotice(siteLanguage === "bn" ? "ইতিহাস আনা যায়নি। আবার চেষ্টা করুন।" : "History could not be loaded. Try again.");
    }
  }, [account, siteLanguage]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { if (account && !demo) void loadHistory(controller.signal); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [account, demo, loadHistory]);
  const [pendingQuestion, setPendingQuestion] = useState<string>();
  // The shell (labels, topics, composer) always follows the site
  // language she chose for PROHOR. Only the answer language follows her
  // explicit choice, or the detected language of her question in auto
  // mode (see requestedLanguage in submit) — the shell never flips
  // mid-conversation because one answer came back in English.
  const formLanguage = siteLanguage;
  const [previousChunkId, setPreviousChunkId] = useState<string>();
  const [state, setState] = useState<ChatState>({ status: "idle" });
  const busy = state.status === "checking";
  const reply = state.status === "response" ? state.result : undefined;
  const language = state.status === "response" ? state.language : undefined;
  const educationReply = state.status === "response" ? state : undefined;
  const educationError = state.status === "error" ? state : undefined;

  function insertText(text: string) {
    const next = mergeAacText(question, text);
    if (next.length > 1200) {
      setIncoming(text);
      return;
    }
    setQuestion(next);
    setIncoming("");
    clearStoredAacDraft(account);
    // Return to the editable composer after inserting; nothing is sent automatically.
    setSymbolsOpen(false);
    requestAnimationFrame(() => questionInput.current?.focus());
  }
  const chatCopy = educationCopy[formLanguage];
  const bnForm = formLanguage === "bn";
  const ready = useHydrated();
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const sheetBoard = phone && (symbolsOpen || (!storedDraft && !incoming));
  const pictureOpener = useRef<HTMLButtonElement | null>(null);
  const openSymbols = useCallback(() => {
    setSymbolsOpen(true);
  }, []);
  useEffect(() => {
    if (symbolsOpen && !phone) document.getElementById("barta-symbol-input")?.focus();
  }, [symbolsOpen, phone]);
  const closeSymbols = useCallback(() => {
    setSymbolsOpen(false);
    requestAnimationFrame(() => pictureOpener.current?.focus({ preventScroll: true }));
  }, []);
  // Asking with pictures is a first-class way to ask: a labelled button beside the microphone, never icon-only.
  const symbolToggle = (
    <button
      type="button"
      id="barta-symbol-toggle"
      disabled={!ready}
      className={styles.wTool}
      aria-expanded={symbolsOpen}
      aria-controls="barta-symbol-input"
      aria-label={bnForm ? "ছবি দিয়ে বলুন · Say it with pictures" : "Say it with pictures · ছবি দিয়ে বলুন"}
      onClick={event => {
        if (symbolsOpen) closeSymbols();
        else {
          pictureOpener.current = event.currentTarget;
          openSymbols();
        }
      }}
    >
      {phone ? <LayoutGrid size={20} aria-hidden="true" /> : <PictureIcon size={16} aria-hidden="true" />}
      <span>{bnForm ? "ছবি দিয়ে" : "Pictures"}</span>
    </button>
  );
  const aacSection = (
    <section
      id="barta-symbol-input"
      tabIndex={-1}
      onKeyDown={event => {
        // Desktop inline board: Escape closes it like the phone sheet.
        if (event.key === "Escape" && symbolsOpen) {
          event.preventDefault();
          event.stopPropagation();
          closeSymbols();
        }
      }}
      className={styles.wTray}
      data-open={symbolsOpen || undefined}
      lang={formLanguage}
      hidden={!symbolsOpen && !storedDraft && !incoming}
    >
      <BartaIconSprite />
      <div className={styles.wTrayHead}>
        <div>
          <h2 id="barta-symbol-title">
            {bnForm ? "ছবি দিয়ে বলুন" : "Say it with pictures"}{" "}
            <small>{bnForm ? "ছবিতে চাপ দিন — আমরা বাক্য বানিয়ে দেব" : "Tap pictures — we’ll build your sentence"}</small>
          </h2>
        </div>
        {symbolsOpen && (
          <button type="button" className={styles.wTrayClose} onClick={closeSymbols} aria-label={bnForm ? "বন্ধ করুন" : "Close"}>
            <X size={18} aria-hidden="true" />
            {!phone && (bnForm ? "বন্ধ করুন" : "Close")}
          </button>
        )}
      </div>
      <div id="barta-symbol-body" className={styles.wTrayBody} hidden={!symbolsOpen}>
        <AACComposer
          key={aacEpoch}
          account={account}
          bare
          sentenceFirst={!phone}
          pictureBoard
          initialLanguage={formLanguage}
          renderPictureIcon={item => <BartaBoardIcon itemId={item.id} />}
          onInsert={insertText}
          targetLabel={chatCopy.insertQuestion}
        />
      </div>
      {symbolsOpen && (
        <p className={styles.wTrayNote}>
          {bnForm ? "নিজে থেকে কিছু পাঠানো হয় না। আপনি দেখে নিয়ে পাঠাবেন।" : "Nothing is sent by itself. Review your question before sending."}
        </p>
      )}
      {storedDraft && (
        <div className={styles.savedDraft}>
          <p>
            {chatCopy.savedAacDraft}: {storedDraft}
          </p>
          <div className={styles.helpActions}>
            <button
              type="button"
              className="pro-btn pro-btn-secondary"
              onClick={() => insertText(storedDraft)}
            >
              {chatCopy.insertSavedAac}
            </button>
            <button
              type="button"
              className="pro-btn pro-btn-secondary"
              onClick={() => clearStoredAacDraft(account)}
            >
              {chatCopy.dismissSavedAac}
            </button>
          </div>
        </div>
      )}
      {incoming && (
        <HeldAacText
          text={incoming}
          value={question}
          maxLength={1200}
          lang={formLanguage === "bn" ? "bn" : "en"}
          onDismiss={() => setIncoming("")}
          onAdd={(next) => {
            setSymbolsOpen(false);
            setQuestion(next);
            setIncoming("");
            clearStoredAacDraft(account);
            requestAnimationFrame(() => questionInput.current?.focus());
          }}
        />
      )}
    </section>
  );

  useEffect(
    () => () => {
      pendingRequest.current?.abort();
      pendingRequest.current = null;
    },
    [],
  );

  function clearConversation() {
    // Truly clear: thread, draft, held AAC text, prefill note and saved-thread
    // pointers. No confirmation dialog — she tapped "নতুন কথা" on purpose, and
    // a dialog she does not notice reads as the button doing nothing.
    pendingRequest.current?.abort();
    pendingRequest.current = null;
    spokenNext.current = null;
    setQuestion("");
    setIncoming("");
    setSymbolsOpen(false);
    setPrefillDone(true);
    setState({ status: "idle" });
    setTurns([]);
    setAacEpoch(epoch => epoch + 1);
    try { sessionStorage.removeItem(threadKey); sessionStorage.removeItem(draftKey); } catch { /* unavailable */ }
    setPendingQuestion(undefined);
    setPreviousChunkId(undefined);
    conversation.current = null;
    savedRequest.current = null;
    questionInput.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>, spoken?: string) {
    event.preventDefault();
    const text = (spoken ?? question).trim();
    if (busy || pendingRequest.current || !text) {
      if (spoken && text) spokenNext.current = text;
      return;
    }
    // Chips and voice questions are reviewed before sending in every
    // mode: they land in the draft and open the same review dialog as
    // typed text, so nothing is sent by a single tap or by voice alone.
    if (spoken) {
      setQuestion(text);
      requestAnimationFrame(() => questionInput.current?.form?.requestSubmit());
      return;
    }

    const previousReply = turns.at(-1)?.result;
    const followUpContext =
      previousReply?.status === "clarification"
        ? previousReply.followUpContext
        : undefined;
    const detected = detectBartaLanguage(text);
    const requestedLanguage =
      answerLanguage === "auto" ? (detected ?? formLanguage) : answerLanguage;
    setState({ status: "checking" });
    // Sending returns her to the conversation, so the answer is never hidden behind the picture board.
    setSymbolsOpen(false);
    if (!demo) setPendingQuestion(text);
    const controller = new AbortController();
    pendingRequest.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 60_000);
    const retaining = !demo && saveHistory && Boolean(account);
    if (retaining) {
      conversation.current ??= crypto.randomUUID();
      if (savedRequest.current?.text !== text || savedRequest.current?.language !== requestedLanguage) {
        savedRequest.current = { key: crypto.randomUUID(), text, language: requestedLanguage };
      }
    }
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json",
          ...(retaining && savedRequest.current && account ? { "Idempotency-Key": savedRequest.current.key, "X-Prohor-Account": account } : {}) },
        body: JSON.stringify(
          demo
            ? { question: text }
            : {
                question: text,
                language: requestedLanguage,
                retention: retaining ? { mode: "saved", confirmed: true, conversationId: conversation.current } : { mode: "ephemeral" },
                // Her own last messages, so Barta can use the stage/topic she
                // already gave instead of asking again. Bounded by contract.
                ...(turns.length && {
                  recentUserMessages: turns.slice(-6).map((turn) => turn.question.slice(0, 300)),
                }),
                ...(previousChunkId && { previousChunkId }),
                ...(webConsent && { webConsent: true }),
                ...(followUpContext && { followUpContext }),
              },
        ),
      });
      const body: unknown = await response.json();
      if (pendingRequest.current !== controller) return;
      const parsed = bartaAnswerSchema.safeParse(body);
      if (!demo && parsed.success && parsed.data.status === "not_connected") {
        setState({
          status: "error",
          message: parsed.data.message,
          language: requestedLanguage,
        });
        return;
      }
      if (!demo && !response.ok) {
        setState({
          status: "error",
          language: requestedLanguage,
          message:
            parsed.success && parsed.data.status !== "grounded"
              ? parsed.data.message
              : educationCopy[requestedLanguage].failure,
        });
        return;
      }
      if (parsed.success && response.ok) {
        if (retaining) {
          const savedKey = savedRequest.current?.key;
          savedRequest.current = null;
          if (response.headers.get("X-Prohor-History-Saved") === "no") setHistoryNotice(siteLanguage === "bn" ? "উত্তরটি দেখানো হয়েছে। ইতিহাসে সংরক্ষণ হয়নি।" : "The answer is shown. It was not saved to history.");
          else {
            // Optimistic row: the conversation appears in history at
            // once, then the refetch reconciles it with the server copy.
            if (savedKey && conversation.current) {
              const optimistic: SavedBartaTurn = {
                id: savedKey, conversation_id: conversation.current,
                question: text, language: requestedLanguage,
                result: parsed.data, created_at: new Date().toISOString(),
              };
              setSavedTurns(previous => [
                optimistic,
                ...(previous ?? []).filter(turn => turn.id !== savedKey),
              ]);
            }
            void loadHistory();
          }
        }
        const result = parsed.data;
        const replyText =
          result.status === "grounded" ? result.answer : result.message;
        if (!demo) {
          // Keep the thread in memory for this tab. Send the current
          // question, her last few messages for context, an optional public
          // chunk ID and a fixed follow-up code.
          const questionLanguage = /[\u0980-\u09ff]/u.test(text)
            ? "bn"
            : detected === "bn"
              ? "bn-Latn"
              : detected;
          setTurns((history) => [
            ...history,
            {
              question: text,
              questionLanguage,
              result,
              language: requestedLanguage,
            },
          ]);
          if (
            result.status !== "grounded" &&
            result.status !== "conversation" &&
            result.status !== "clarification"
          ) {
            setPreviousChunkId(undefined);
          }
          // She may already be typing her next question while this answer
          // was searching; only clear the box if it still holds the sent text.
          setQuestion((current) => current.trim() === text ? "" : current);
          if (result.status === "grounded")
            setPreviousChunkId(result.citations[0].chunkId);
        }
        setState({
          status: "response",
          result,
          language: demo ? getBartaDemoLanguage(replyText) : requestedLanguage,
        });
        // Asked by voice: the answer is read aloud too, with the source it came from.
        if (spoken !== undefined && replyText) {
          const bnVoice = requestedLanguage !== "en";
          // PROHOR Voice carries it: "Barta says: …", the source, then "anything else?" and one turn of listening.
          const source = result.status === "grounded"
            ? [result.citations[0].title, result.origin === "web" && result.limitations[0].replace(/[.।]$/u, "")].filter(Boolean).join(". ") : "";
          sayAloud(bartaRelay(replyText, source, bnVoice ? "bn" : "en"), bnVoice ? "bn" : "en", true);
        }
        return;
      }

      setState({
        status: "error",
        message:
          demo && !response.ok
            ? readErrorMessage(body)
            : educationCopy[demo ? "en" : requestedLanguage].failure,
        language: demo ? "en" : requestedLanguage,
      });
    } catch {
      if (pendingRequest.current !== controller) return;
      setState({
        status: "error",
        message: controller.signal.aborted
          ? educationCopy[demo ? "en" : requestedLanguage].timeout
          : educationCopy[demo ? "en" : requestedLanguage].failure,
        language: demo ? "en" : requestedLanguage,
      });
    } finally {
      window.clearTimeout(timeout);
      if (pendingRequest.current === controller) {
        pendingRequest.current = null;
        setPendingQuestion(undefined);
      }
    }
  }

  useEffect(() => { sendSpoken.current = (text) => void submit({ preventDefault() {} } as FormEvent<HTMLFormElement>, text); });
  useEffect(() => {
    const next = spokenNext.current;
    if (busy || !next) return;
    // A tick later, once the finished request has let go.
    const timer = window.setTimeout(() => { spokenNext.current = null; sendSpoken.current(next); }, 0);
    return () => window.clearTimeout(timer);
  }, [busy]);

  // A chip/suggestion label is the full question she is choosing. It goes
  // to the draft and the review dialog first; only her separate Send in
  // that dialog sends it, so an accidental tap sends nothing.
  const sendQuestion = useCallback((text: string) => {
    onTopicPicked?.();
    setPrefillDone(true);
    void submit({ preventDefault() {} } as FormEvent<HTMLFormElement>, text);
    // submit is re-created each render; the latest closure is what we want.
    // webConsent must be a dependency: without it a chip tap after she
    // toggles internet search off could send the stale captured consent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onTopicPicked, turns, question, busy, previousChunkId, answerLanguage, saveHistory, account, webConsent, siteLanguage]);

  const webToggle = (
    <button
      type="button"
      className={phone ? styles.settingsRow : styles.wToggle}
      role="switch"
      aria-checked={webConsent}
      disabled={busy}
      title={siteLanguage === "bn" ? "চালু করলে আপনার প্রশ্নটি নাম-যোগাযোগ বাদ দিয়ে AI সেবায় পাঠানো হতে পারে — তথ্যভাণ্ডারের মিল খুঁজতে, আর উত্তর না থাকলে ওয়েব সার্চে। বন্ধ থাকলে প্রশ্ন শুধু তথ্যভাণ্ডারেই খোঁজা হয়।" : "When on, your question may be sent without name/contact details to an AI service — to match it against the dataset, and to web search if there is no answer. When off, only the dataset is searched."}
      onClick={toggleWebConsent}
    >
      {phone ? <><span>{siteLanguage === "bn" ? "ইন্টারনেটে খুঁজুন" : "Search the internet"}<small>{siteLanguage === "bn" ? "প্রশ্ন AI মিল/ওয়েব সার্চে যেতে পারে" : "Question may go to AI matching/web search"}</small></span><span className={styles.settingsSwitch} aria-hidden="true" /></>
        : webConsent
          ? siteLanguage === "bn" ? "ইন্টারনেট খোঁজা চালু" : "Internet search on"
          : siteLanguage === "bn" ? "ইন্টারনেটে খুঁজুন" : "Search the internet"}
    </button>
  );
  const historyToggle = account ? (
    <button
      type="button"
      className={phone ? styles.settingsRow : styles.wToggle}
      role={phone ? "switch" : undefined}
      aria-checked={phone ? saveHistory : undefined}
      aria-pressed={phone ? undefined : saveHistory}
      disabled={busy}
      title={siteLanguage === "bn" ? "চালু করার পরের প্রশ্ন-উত্তর এই অ্যাকাউন্টে রাখা হবে" : "Questions and answers after you turn this on are kept in this account"}
      onClick={() => setSaveHistory((on) => !on)}
    >
      {phone ? <><Bookmark size={20} aria-hidden="true" /><span>{siteLanguage === "bn" ? "ইতিহাসে রাখুন" : "Save to history"}</span><span className={styles.settingsSwitch} aria-hidden="true" /></> : saveHistory
        ? siteLanguage === "bn" ? "ইতিহাসে রাখছি" : "Saving to history"
        : siteLanguage === "bn" ? "ইতিহাসে রাখুন" : "Save to history"}
    </button>
  ) : null;

  const recentConversations = [...new Map(savedTurns?.map(turn => [turn.conversation_id, turn])).values()]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  function openConversation(id: string) {
    conversation.current = id;
    savedRequest.current = null;
    const selected = savedTurns?.filter(turn => turn.conversation_id === id) ?? [];
    setTurns(selected.map(turn => ({ question: turn.question, result: turn.result, language: turn.language })));
    setState({ status: "idle" });
    const last = selected.at(-1)?.result;
    setPreviousChunkId(last?.status === "grounded" ? last.citations[0].chunkId : undefined);
    onTopicPicked?.();
    requestAnimationFrame(() => {
      if (phone) questionInput.current?.focus();
      else document.getElementById("barta-tab-chat")?.focus();
    });
  }

  async function deleteConversation(id: string, label: string) {
    if (busy || deletingConversation) return;
    const bn = siteLanguage === "bn";
    // Native confirm, like the e1 port: ConfirmDialog is not in this tree.
    if (!window.confirm(bn
      ? `এই সংরক্ষিত কথোপকথনটি মুছে ফেলবেন?\n\n“${label}”\n\nমুছে ফেললে ফিরিয়ে আনা যাবে না।`
      : `Delete this saved conversation?\n\n“${label}”\n\nThis cannot be undone.`)) return;
    const previous = savedTurns;
    const wasOpen = conversation.current === id;
    // Optimistic: the row leaves at once; a failure puts it back and
    // says honestly that nothing was deleted.
    setDeletingConversation(id);
    setHistoryDeleteNotice("");
    setSavedTurns(turnsNow => turnsNow?.filter(turn => turn.conversation_id !== id) ?? turnsNow);
    if (wasOpen) {
      conversation.current = null;
      savedRequest.current = null;
      setTurns([]);
      setState({ status: "idle" });
      setPendingQuestion(undefined);
      setPreviousChunkId(undefined);
      try { sessionStorage.removeItem(threadKey); } catch { /* unavailable */ }
    }
    try {
      const response = await fetch("/api/barta/history", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: id }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(readErrorMessage(body));
      setHistoryDeleteNotice(bn ? "কথোপকথনটি মুছে ফেলা হয়েছে।" : "Conversation deleted.");
    } catch {
      setSavedTurns(previous);
      await loadHistory();
      // After the refetch, so its notice-clearing cannot erase this.
      setHistoryDeleteNotice(bn
        ? "মুছে ফেলা যায়নি। কথোপকথনটি আগের মতোই আছে।"
        : "Could not delete. The conversation is still saved.");
    } finally {
      setDeletingConversation(null);
    }
  }

  const historyPanel = account ? (
    <div>
      <label className={workspaceStyles.historyToggle}>
        <input type="checkbox" checked={saveHistory} disabled={busy} onChange={event => setSaveHistory(event.target.checked)} />
        {siteLanguage === "bn" ? "ইতিহাস রাখুন" : "Save to history"}
      </label>
      {recentConversations.length > 0 ? (
        <ul className={workspaceStyles.plainList}>
          {recentConversations.map(turn => (
            <li key={turn.conversation_id}>
              <button type="button" className={workspaceStyles.historyRow} style={{ flex: "1 1 auto", minWidth: 0 }} disabled={busy || deletingConversation === turn.conversation_id} onClick={() => openConversation(turn.conversation_id)}>
                <History size={16} aria-hidden="true" />
                <span><time dateTime={turn.created_at}>{new Date(turn.created_at).toLocaleDateString(siteLanguage === "bn" ? "bn-BD" : "en", { dateStyle: "medium" })}</time> · <span lang={turn.language}>{turn.question.slice(0, 80)}</span></span>
              </button>
              <button type="button" className={workspaceStyles.historyDelete}
                disabled={busy || deletingConversation !== null}
                aria-label={siteLanguage === "bn" ? `সংরক্ষিত কথোপকথন মুছুন: ${turn.question.slice(0, 80)}` : `Delete saved conversation: ${turn.question.slice(0, 80)}`}
                onClick={() => void deleteConversation(turn.conversation_id, turn.question.slice(0, 80))}>
                <Trash2 size={16} aria-hidden="true" />{deletingConversation === turn.conversation_id
                  ? (siteLanguage === "bn" ? "মোছা হচ্ছে…" : "Deleting…")
                  : (siteLanguage === "bn" ? "মুছুন" : "Delete")}
              </button>
            </li>
          ))}
        </ul>
      ) : !historyNotice && (
        <p role="status">{savedTurns
          ? (siteLanguage === "bn" ? "এখনও কোনো কথোপকথন রাখা হয়নি।" : "No saved conversations yet.")
          : (siteLanguage === "bn" ? "ইতিহাস আনা হচ্ছে…" : "Loading history…")}</p>
      )}
      {historyDeleteNotice && <p role="status">{historyDeleteNotice}</p>}
      {historyNotice && <><p role="status">{historyNotice}</p><button className="pro-btn pro-btn-secondary" type="button" onClick={() => void loadHistory()}>{siteLanguage === "bn" ? "আবার আনুন" : "Retry history"}</button></>}
    </div>
  ) : null;

  if (!demo) {
    return (
      <div className={styles.workspace}>
        <NetworkStatus message={educationCopy[formLanguage].offline} />
        {historyPanel && (slots?.history ? createPortal(historyPanel, slots.history) : historyPanel)}
        <BartaEducationChat account={account}
          symbolPanel={(
            <AppDialog bare inline={!sheetBoard} open={symbolsOpen} onClose={closeSymbols} labelledBy="barta-symbol-title" className={sheetBoard ? styles.mobileSheet : styles.inlineBoard}>
              {aacSection}
            </AppDialog>
          )}
          symbolToggle={symbolToggle}
          onOpenPictures={opener => { pictureOpener.current = opener; openSymbols(); }}
          phone={phone}
          onShowVisit={onShowVisit}
          onShowHow={onShowHow}
          symbolsOpen={symbolsOpen}
          headerActions={<>{historyToggle}{webToggle}</>}
          onShowTopics={onShowTopics}
          onShowHistory={onShowHistory}
          languageChoice={answerLanguage}
          formLanguage={formLanguage}
          siteLanguage={siteLanguage}
          hasPrefill={Boolean(initialQuestion) && !prefillDone}
          question={question}
          questionInput={questionInput}
          turns={turns}
          reply={educationReply}
          pendingQuestion={pendingQuestion}
          error={educationError}
          busy={busy}
          onLanguage={setAnswerLanguage}
          onQuestion={setQuestion}
          onSelect={sendQuestion}
          onClear={clearConversation}
          onSubmit={submit}
          slots={slots}
        />
      </div>
    );
  }

  return (
    <section className="max-w-3xl rounded-2xl border border-pro-border bg-pro-elevated p-4 sm:p-6">
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-2" lang="en">
          <label htmlFor="barta-question" className="font-semibold">
            Your question (Bangla or English)
          </label>
          <details className="text-pro-muted">
            <summary className="w-fit cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-pro-focus">
              Choose a sample question
            </summary>
            <ul className="mt-2 space-y-1">
              {Object.values(bartaDemoQuestions).flatMap((examples) =>
                (["en", "bn"] as const).map((locale) => (
                  <li key={examples[locale]}>
                    <button
                      type="button"
                      lang={locale}
                      className="min-h-11 rounded px-2 text-start text-pro-primary underline focus-visible:outline-2 focus-visible:outline-pro-focus"
                      disabled={busy}
                      onClick={(event) => {
                        setQuestion(examples[locale]);
                        setState({ status: "idle" });
                        event.currentTarget.form
                          ?.querySelector<HTMLTextAreaElement>(
                            "#barta-question",
                          )
                          ?.focus();
                      }}
                    >
                      {examples[locale]}
                    </button>
                  </li>
                )),
              )}
            </ul>
          </details>
          <textarea
            id="barta-question"
            ref={questionInput}
            className="min-h-32 w-full rounded-xl border border-pro-control-border bg-pro-bg p-3 text-pro-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
            value={question}
            onChange={(event) => {
              setQuestion(event.currentTarget.value);
              setState({ status: "idle" });
            }}
            onKeyDown={handleBartaQuestionKeyDown}
            maxLength={1200}
            required
          />
          <VoiceDictationButton
            directMic
            language={formLanguage}
            value={question}
            maxLength={1200}
            onChange={(next) => {
              setQuestion(next);
              setState({ status: "idle" });
            }}
            focusTargetRef={questionInput}
          />
        </div>
        <button
          type="submit"
          className="pro-btn pro-btn-primary w-fit"
          disabled={busy || !question.trim()}
          lang={formLanguage}
        >
          {busy ? (formLanguage === "bn" ? "দেখা হচ্ছে…" : "Checking…") : (formLanguage === "bn" ? "প্রহরকে জিজ্ঞেস করুন" : "Ask PROHOR")}
        </button>
      </form>
      <div role="status" aria-atomic="true">
        {busy && (
          <p lang={formLanguage} className="mt-6 text-pro-muted">
            {formLanguage === "bn" ? "নমুনা সূত্র দেখা হচ্ছে…" : "Checking the demo source…"}
          </p>
        )}
        {state.status === "error" && (
          <p lang={state.language} className="mt-6">
            {state.message}
          </p>
        )}
        {reply && reply.status !== "grounded" && (
          <p lang={language} className="mt-6">
            {reply.message}
          </p>
        )}
        {reply?.status === "grounded" && (
          <div className="mt-6 space-y-3 border-t border-pro-border pt-5">
            <h2 lang={formLanguage} className="text-lg font-semibold">
              {formLanguage === "bn" ? "নমুনা উত্তর" : "Sample answer"}
            </h2>
            <p lang={language}>{reply.answer}</p>
            <h3 lang={formLanguage} className="font-semibold">
              {formLanguage === "bn" ? "নমুনা সূত্র (ডেমো)" : "Synthetic source"}
            </h3>
            <ul className="list-disc space-y-1 ps-5">
              {reply.citations.map((citation) => (
                <li key={citation.chunkId}>
                  {citation.title}. {citation.locator}.
                </li>
              ))}
            </ul>
            <ul
              lang={language}
              className="list-disc space-y-1 ps-5 text-pro-muted"
            >
              {reply.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
