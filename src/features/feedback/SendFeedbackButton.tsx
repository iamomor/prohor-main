"use client";

import { useId, useRef, useState } from "react";
import { MessageSquarePlus, X } from "lucide-react";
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

/** Small sidebar entry + dialog for sending feedback to the PROHOR team.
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
        className={className ?? "inline-flex min-h-11 w-fit items-center gap-1.5 rounded-pill border border-pro-border bg-pro-elevated px-3 text-sm font-semibold text-pro-primary hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"}
      >
        <MessageSquarePlus size={16} aria-hidden="true" />
        {t({ en: "Send feedback", bn: "মতামত পাঠান" })}
      </button>
      <AppDialog open={open} onClose={close} labelledBy={titleId} returnFocusTo={trigger}>
        <div className="grid gap-4 p-5 sm:p-6">
          <header className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="text-xl font-semibold leading-snug">
              {t({ en: "Send feedback", bn: "মতামত পাঠান" })}
            </h2>
            <button
              type="button"
              onClick={close}
              disabled={state === "sending"}
              aria-label={t({ en: "Close", bn: "বন্ধ করুন" })}
              className="grid size-11 shrink-0 place-items-center rounded-control text-pro-muted hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-pro-focus disabled:opacity-60"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          {state === "sent" ? (
            <>
              <p role="status" className="rounded-card border border-pro-border bg-pro-surface p-4 leading-relaxed">
                {t({
                  en: "Thank you — your feedback reached the PROHOR team. We read every message; we may not be able to reply to each one.",
                  bn: "ধন্যবাদ — আপনার মতামত প্রহর টিমের কাছে পৌঁছেছে। আমরা প্রতিটি বার্তা পড়ি; তবে প্রতিটির উত্তর দেওয়া সম্ভব নাও হতে পারে।",
                })}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={close}
                  className="inline-flex min-h-11 items-center rounded-control bg-pro-primary px-4 font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
                >
                  {t({ en: "Done", bn: "ঠিক আছে" })}
                </button>
              </div>
            </>
          ) : (
            <>
              <fieldset className="grid gap-2">
                <legend className="mb-1 font-semibold">
                  {t({ en: "What is this about?", bn: "এটি কী বিষয়ে?" })}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {FEEDBACK_CATEGORIES.map((value) => (
                    <label
                      key={value}
                      className={`inline-flex min-h-11 cursor-pointer items-center rounded-pill border px-4 font-semibold focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-pro-focus ${
                        category === value
                          ? "border-pro-primary bg-pro-surface text-pro-primary"
                          : "border-pro-border text-pro-text hover:bg-pro-surface/60"
                      }`}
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
              <div className="grid gap-1.5">
                <label htmlFor={messageId} className="font-semibold">
                  {t({ en: "Your message", bn: "আপনার বার্তা" })}
                </label>
                <p id={hintId} className="text-sm leading-relaxed text-pro-muted">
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
                  rows={5}
                  aria-invalid={overLimit || undefined}
                  aria-describedby={`${hintId} ${counterId}${state === "error" ? ` ${errorId}` : ""}`}
                  placeholder={t({
                    en: "What worked, what did not, or what you wish PROHOR had…",
                    bn: "কী ভালো লেগেছে, কী কাজ করেনি, বা প্রহরে আর কী থাকলে ভালো হতো…",
                  })}
                  className="w-full rounded-field border border-pro-border bg-pro-elevated p-3 leading-relaxed text-pro-text placeholder:text-pro-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
                />
                <p
                  id={counterId}
                  className={`text-sm ${overLimit ? "font-semibold text-pro-danger" : "text-pro-muted"}`}
                >
                  <span aria-hidden="true">{feedbackCounter(message, language)}</span>
                  <span className="sr-only">
                    {overLimit
                      ? t({ en: "Message is too long to send.", bn: "বার্তাটি পাঠানোর জন্য বেশি লম্বা।" })
                      : t({ en: "Characters used out of the limit.", bn: "সীমার মধ্যে ব্যবহৃত অক্ষর।" })}
                  </span>
                </p>
              </div>
              {state === "error" && (
                <p id={errorId} role="alert" className="rounded-card border border-pro-danger bg-pro-danger-soft p-3 leading-relaxed text-pro-danger">
                  {errorText}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={close}
                  disabled={state === "sending"}
                  className="inline-flex min-h-11 items-center rounded-control border border-pro-border px-4 font-semibold hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:opacity-60"
                >
                  {t({ en: "Cancel", bn: "বাতিল" })}
                </button>
                <button
                  type="button"
                  onClick={() => void send()}
                  disabled={!canSend}
                  className="inline-flex min-h-11 items-center rounded-control bg-pro-primary px-4 font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {state === "sending"
                    ? t({ en: "Sending…", bn: "পাঠানো হচ্ছে…" })
                    : t({ en: "Send", bn: "পাঠান" })}
                </button>
              </div>
            </>
          )}
        </div>
      </AppDialog>
    </>
  );
}
