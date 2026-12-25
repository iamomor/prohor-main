"use client";

import { useId, useRef, useState } from "react";
import { MessageSquare, X } from "lucide-react";
import "./feedback.css";
import { AppDialog } from "@/components/ui/AppDialog";
import { useLanguage } from "@/i18n/use-language";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX,
  canSendFeedback,
  countCodePoints,
  feedbackCounter,
  feedbackErrorKind,
  type FeedbackCategory,
  type FeedbackErrorKind,
} from "./feedback-logic";

const CATEGORY_LABELS: Record<FeedbackCategory, { en: string; bn: string }> = {
  idea: { en: "Idea", bn: "পরামর্শ" },
  problem: { en: "Problem", bn: "সমস্যা" },
  other: { en: "Other", bn: "অন্য কিছু" },
};

/** Send feedback row (inside the sidebar bottom card) + dialog for sending
 * feedback to the PROHOR team.
 * The draft lives in component state only (never localStorage): closing the
 * dialog keeps it for this session, signing out or reloading drops it.
 * Identity is attached server-side from the session, never typed here. */
export function SendFeedbackButton({ className }: { className?: string }) {
  const { language, t } = useLanguage();
  const uid = useId();
  const titleId = `${uid}-feedback-title`;
  const messageId = `${uid}-feedback-message`;
  const counterId = `${uid}-feedback-counter`;
  const hintId = `${uid}-feedback-hint`;
  const errorId = `${uid}-feedback-error`;
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("idea");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorKind, setErrorKind] = useState<FeedbackErrorKind>("unavailable");
  // One retry key per exact draft: retrying after a lost response re-sends
  // the same key so the server returns the first row instead of a duplicate;
  // editing the draft mints a fresh key.
  const retry = useRef<{ key: string; fingerprint: string } | null>(null);

  const overLimit = countCodePoints(message.trim()) > FEEDBACK_MESSAGE_MAX;
  const canSend = canSendFeedback(category, message) && state !== "sending";

  function close() {
    if (state === "sending") return;
    setOpen(false);
    if (state === "sent") {
      setState("idle");
      setCategory("idea");
      setMessage("");
      retry.current = null;
    }
  }

  async function send() {
    if (!canSend) return;
    const pagePath = window.location.pathname;
    const fingerprint = `${category}\n${message.trim()}\n${pagePath}`;
    if (!retry.current || retry.current.fingerprint !== fingerprint)
      retry.current = { key: crypto.randomUUID(), fingerprint };
    setState("sending");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          category,
          message: message.trim(),
          pagePath,
          retryKey: retry.current.key,
        }),
      });
      const payload = await response.json().catch(() => null) as
        { error?: { code?: unknown } } | null;
      if (!response.ok) {
        setErrorKind(feedbackErrorKind(response.status, payload?.error?.code));
        setState("error");
        return;
      }
      setState("sent");
    } catch {
      // Offline or a lost response: the draft (and its retry key) stay put,
      // so pressing Send again cannot create a duplicate.
      setErrorKind("unavailable");
      setState("error");
    }
  }

  const errorText = errorKind === "rate_limited"
    ? t({
        en: "You have sent several messages recently. Please wait a while, then send this one again. Your draft is kept here.",
        bn: "আপনি সম্প্রতি কয়েকটি বার্তা পাঠিয়েছেন। কিছুক্ষণ অপেক্ষা করে আবার পাঠান। আপনার লেখা এখানেই রাখা আছে।",
      })
    : errorKind === "migration_pending"
      ? t({
          en: "Feedback is not switched on yet, so this was not sent. Your draft is kept here; please try again later.",
          bn: "মতামত পাঠানোর ব্যবস্থা এখনো চালু হয়নি, তাই এটি পাঠানো হয়নি। আপনার লেখা এখানেই রাখা আছে; পরে আবার চেষ্টা করুন।",
        })
      : errorKind === "invalid"
        ? t({
            en: "This could not be sent as written. Check the message length, then try again.",
            bn: "এভাবে লিখে পাঠানো যায়নি। বার্তার দৈর্ঘ্য দেখে আবার চেষ্টা করুন।",
          })
        : errorKind === "forbidden"
          ? t({
              en: "Your session could not be confirmed, so this was not sent. Sign in again, then resend. Your draft is kept here.",
              bn: "আপনার সাইন-ইন নিশ্চিত করা যায়নি, তাই এটি পাঠানো হয়নি। আবার সাইন ইন করে পাঠান। আপনার লেখা এখানেই রাখা আছে।",
            })
          : t({
              en: "Feedback could not be sent just now. Your draft is kept here; please try again.",
              bn: "এখন মতামত পাঠানো যায়নি। আপনার লেখা এখানেই রাখা আছে; আবার চেষ্টা করুন।",
            });

  return (
    <>
      <button
        ref={setTrigger}
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "feedback-trigger-row"}
      >
        <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
        {t({ en: "Send feedback", bn: "মতামত পাঠান" })}
      </button>
      <AppDialog bare open={open} onClose={close} labelledBy={titleId} returnFocusTo={trigger} className="feedback-dialog">
        <div className="feedback-modal">
          <header className="feedback-modal-header">
            <div>
              <h2 id={titleId} className="feedback-modal-title">
                {t({ en: "Send feedback", bn: "মতামত পাঠান" })}
              </h2>
              {state !== "sent" && (
                <p className="feedback-modal-subtitle">
                  {t({
                    en: "Tell us what works, what doesn't, or what you'd like next.",
                    bn: "যা ভালো লাগে, যা কাজ করে না, বা এরপর যা চান — আমাদের জানান।",
                  })}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={close}
              disabled={state === "sending"}
              aria-label={t({ en: "Close", bn: "বন্ধ করুন" })}
              className="feedback-modal-close"
            >
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </header>
          {state === "sent" ? (
            <>
              <p role="status" className="feedback-sent">
                {t({
                  en: "Thank you — your feedback reached the PROHOR team. We read every message; we may not be able to reply to each one.",
                  bn: "ধন্যবাদ — আপনার মতামত প্রহর টিমের কাছে পৌঁছেছে। আমরা প্রতিটি বার্তা পড়ি; তবে প্রতিটির উত্তর দেওয়া সম্ভব নাও হতে পারে।",
                })}
              </p>
              <button type="button" onClick={close} className="feedback-send">
                {t({ en: "Done", bn: "ঠিক আছে" })}
              </button>
            </>
          ) : (
            <>
              <fieldset className="feedback-categories">
                <legend className="sr-only">
                  {t({ en: "What is this about?", bn: "এটি কী বিষয়ে?" })}
                </legend>
                <div className="feedback-category-row">
                  {FEEDBACK_CATEGORIES.map((value) => (
                    <label
                      key={value}
                      data-selected={category === value}
                      className="feedback-category"
                    >
                      <input
                        type="radio"
                        name={`${uid}-feedback-category`}
                        value={value}
                        checked={category === value}
                        onChange={() => setCategory(value)}
                        className="sr-only"
                      />
                      {t(CATEGORY_LABELS[value])}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="feedback-message-field">
                <label htmlFor={messageId} className="feedback-message-label">
                  {t({ en: "Your message", bn: "আপনার বার্তা" })}
                </label>
                {/* Kept for screen readers: who receives it, and the
                    no-medical-details / urgent-help boundary. */}
                <p id={hintId} className="sr-only">
                  {t({
                    en: "It goes to the PROHOR team with your name, email, role and the page you are on. Please do not include medical details or anything urgent — use Urgent help for that.",
                    bn: "আপনার নাম, ইমেইল, পরিচয় ও এই পাতার নামসহ এটি প্রহর টিমের কাছে যাবে। অনুগ্রহ করে চিকিৎসার বিবরণ বা জরুরি কিছু এখানে লিখবেন না — সেজন্য জরুরি সাহায্য ব্যবহার করুন।",
                  })}
                </p>
                <textarea
                  id={messageId}
                  value={message}
                  onChange={(event) => {
                    setMessage(event.target.value);
                    if (state === "error") setState("idle");
                  }}
                  rows={4}
                  aria-invalid={overLimit || undefined}
                  aria-describedby={`${hintId} ${counterId}${state === "error" ? ` ${errorId}` : ""}`}
                  placeholder={t({
                    en: "What would make PROHOR better for you?",
                    bn: "প্রহর আরও ভালো করতে কী করা যায়?",
                  })}
                  className="feedback-message-input"
                />
                <p
                  id={counterId}
                  data-over={overLimit || undefined}
                  className="feedback-counter"
                >
                  <span aria-hidden="true">{feedbackCounter(message, language).replace("/", " / ")}</span>
                  <span className="sr-only">
                    {overLimit
                      ? t({ en: "Message is too long to send.", bn: "বার্তাটি পাঠানোর জন্য বেশি লম্বা।" })
                      : t({ en: "Characters used out of the limit.", bn: "সীমার মধ্যে ব্যবহৃত অক্ষর।" })}
                  </span>
                </p>
              </div>
              {state === "error" && (
                <p id={errorId} role="alert" className="feedback-error">
                  {errorText}
                </p>
              )}
              <button
                type="button"
                onClick={() => void send()}
                disabled={!canSend}
                className="feedback-send"
              >
                {state === "sending"
                  ? t({ en: "Sending…", bn: "পাঠানো হচ্ছে…" })
                  : t({ en: "Send", bn: "পাঠান" })}
              </button>
            </>
          )}
        </div>
      </AppDialog>
    </>
  );

}
