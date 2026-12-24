"use client";

import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import {
  feedbackErrorKind,
  parseFeedbackItem,
  type FeedbackFilter,
  type FeedbackItem,
} from "./feedback-logic";

const CATEGORY_LABELS = {
  idea: { en: "Idea", bn: "পরামর্শ" },
  problem: { en: "Problem", bn: "সমস্যা" },
  other: { en: "Other", bn: "অন্য কিছু" },
} as const;
const STATUS_LABELS = {
  new: { en: "New", bn: "নতুন" },
  read: { en: "Read", bn: "পড়া হয়েছে" },
  resolved: { en: "Resolved", bn: "সমাধান হয়েছে" },
} as const;
const ROLE_LABELS: Record<string, { en: string; bn: string }> = {
  mother: { en: "Mother", bn: "মা" },
  provider: { en: "Care provider", bn: "সেবাদাতা" },
  supporter: { en: "Supporter", bn: "সহায়ক" },
  member: { en: "Member", bn: "সদস্য" },
};

/** Admin feedback inbox. The API/RPC re-check prohor_admins on every call;
 * this panel only renders what the server returned and says plainly when
 * the migration or the admin registration is still missing. No email is
 * sent anywhere — feedback is read here. */
export function FeedbackInbox() {
  const { language, t } = useLanguage();
  const [filter, setFilter] = useState<FeedbackFilter>("new");
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`/api/feedback/admin?status=${filter}`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        signal,
      });
      const payload = await response.json().catch(() => null) as
        { data?: { items?: unknown }; error?: { code?: unknown } } | null;
      if (!response.ok) {
        const kind = feedbackErrorKind(response.status, payload?.error?.code);
        setItems(null);
        setError(kind === "migration_pending"
          ? t({
              en: "Feedback storage is not switched on yet. Run migration 20261225040000_user_feedback.sql, then reload.",
              bn: "মতামত সংরক্ষণের ব্যবস্থা এখনো চালু হয়নি। 20261225040000_user_feedback.sql মাইগ্রেশন চালিয়ে আবার লোড করুন।",
            })
          : kind === "admin_not_registered"
            ? t({
                en: "Your email is in ADMIN_EMAILS, but this account is not registered in prohor_admins yet, so the inbox stays locked until that insert is run.",
                bn: "আপনার ইমেইল ADMIN_EMAILS-এ আছে, কিন্তু এই অ্যাকাউন্ট এখনো prohor_admins-এ নথিভুক্ত নয়; সেই ইনসার্ট না চালানো পর্যন্ত ইনবক্স বন্ধ থাকবে।",
              })
            : kind === "forbidden"
              ? t({
                  en: "This inbox is for registered PROHOR admins only.",
                  bn: "এই ইনবক্স শুধু নথিভুক্ত প্রহর অ্যাডমিনদের জন্য।",
                })
              : t({
                  en: "Feedback could not be loaded just now. Try again.",
                  bn: "এখন মতামত আনা যায়নি। আবার চেষ্টা করুন।",
                }));
        return;
      }
      const rows = Array.isArray(payload?.data?.items) ? payload.data.items : [];
      setError(null);
      setItems(rows.map(parseFeedbackItem).filter((item): item is FeedbackItem => item !== null));
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return;
      setItems(null);
      setError(t({
        en: "Feedback could not be loaded just now. Try again.",
        bn: "এখন মতামত আনা যায়নি। আবার চেষ্টা করুন।",
      }));
    }
  }, [filter, t]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => load(controller.signal));
    return () => controller.abort();
  }, [load, revision]);

  async function setStatus(item: FeedbackItem, status: "read" | "resolved") {
    setBusyId(item.id);
    setNotice(null);
    try {
      const response = await fetch("/api/feedback/admin", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ id: item.id, status }),
      });
      const payload = await response.json().catch(() => null) as
        { data?: { item?: unknown }; error?: { code?: unknown } } | null;
      const updated = response.ok ? parseFeedbackItem(payload?.data?.item) : null;
      if (!updated) {
        const kind = feedbackErrorKind(response.status, payload?.error?.code);
        setNotice(kind === "migration_pending"
          ? t({
              en: "Feedback storage is not switched on yet, so nothing was changed.",
              bn: "মতামত সংরক্ষণের ব্যবস্থা এখনো চালু হয়নি, তাই কিছু বদলানো হয়নি।",
            })
          : t({
              en: "That change could not be saved. Reload and try again.",
              bn: "পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার লোড করে চেষ্টা করুন।",
            }));
        return;
      }
      setItems((current) => current === null ? current
        : filter === "new" && updated.status !== "new"
          ? current.filter((row) => row.id !== updated.id)
          : current.map((row) => row.id === updated.id ? updated : row));
      setNotice(status === "read"
        ? t({ en: "Marked as read.", bn: "পড়া হয়েছে বলে চিহ্নিত করা হয়েছে।" })
        : t({ en: "Marked as resolved.", bn: "সমাধান হয়েছে বলে চিহ্নিত করা হয়েছে।" }));
    } catch {
      setNotice(t({
        en: "That change could not be saved. Reload and try again.",
        bn: "পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার লোড করে চেষ্টা করুন।",
      }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-labelledby="feedback-inbox-title"
      className="grid gap-4 rounded-card border border-pro-border bg-pro-elevated p-5 shadow-pro-1 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="feedback-inbox-title" className="text-xl font-semibold">
          {t({ en: "User feedback", bn: "ব্যবহারকারীর মতামত" })}
        </h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t({ en: "Feedback filter", bn: "মতামতের ছাঁকনি" })}>
          {(["new", "all"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => { setFilter(value); setItems(null); setError(null); }}
              className={`inline-flex min-h-11 items-center rounded-pill border px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus ${
                filter === value
                  ? "border-pro-primary bg-pro-surface text-pro-primary"
                  : "border-pro-border hover:bg-pro-surface/60"
              }`}
            >
              {value === "new" ? t({ en: "New", bn: "নতুন" }) : t({ en: "All", bn: "সব" })}
            </button>
          ))}
        </div>
      </div>
      {notice && <p role="status" className="rounded-card border border-pro-border bg-pro-surface p-3">{notice}</p>}
      {error ? (
        <div className="grid gap-3">
          <p role="alert" className="rounded-card border border-pro-danger bg-pro-danger-soft p-3 leading-relaxed text-pro-danger">{error}</p>
          <button
            type="button"
            onClick={() => { setError(null); setItems(null); setRevision((value) => value + 1); }}
            className="inline-flex min-h-11 w-fit items-center rounded-control border border-pro-border px-4 font-semibold hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
          >
            {t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}
          </button>
        </div>
      ) : items === null ? (
        <p role="status" className="text-pro-muted">
          {t({ en: "Loading feedback…", bn: "মতামত আনা হচ্ছে…" })}
        </p>
      ) : items.length === 0 ? (
        <p role="status" className="text-pro-muted">
          {filter === "new"
            ? t({ en: "No new feedback waiting.", bn: "নতুন কোনো মতামত অপেক্ষায় নেই।" })
            : t({ en: "No feedback has been sent yet.", bn: "এখনো কোনো মতামত পাঠানো হয়নি।" })}
        </p>
      ) : (
        <ul className="grid gap-3">
          {items.map((item) => (
            <li key={item.id} className="grid gap-2 rounded-card border border-pro-border bg-pro-bg p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-pill bg-pro-surface px-2.5 py-0.5 font-semibold text-pro-primary">
                  {t(CATEGORY_LABELS[item.category])}
                </span>
                <span className="rounded-pill border border-pro-border px-2.5 py-0.5 font-semibold">
                  {t(STATUS_LABELS[item.status])}
                </span>
                <span className="text-pro-muted">
                  {new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
                    dateStyle: "medium", timeStyle: "short",
                  }).format(new Date(item.createdAt))}
                </span>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{item.message}</p>
              <p className="text-sm leading-relaxed text-pro-muted [overflow-wrap:anywhere]">
                {item.displayName ?? t({ en: "No name", bn: "নাম নেই" })}
                {item.email ? ` · ${item.email}` : ""}
                {" · "}{t(ROLE_LABELS[item.role] ?? ROLE_LABELS.member)}
                {" · "}<span lang="en">{item.pagePath}</span>
              </p>
              {(item.status === "new" || item.status === "read") && (
                <div className="flex flex-wrap gap-2">
                  {item.status === "new" && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void setStatus(item, "read")}
                      className="inline-flex min-h-11 items-center rounded-control border border-pro-border px-4 font-semibold hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:opacity-60"
                    >
                      {t({ en: "Mark read", bn: "পড়া হয়েছে" })}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void setStatus(item, "resolved")}
                    className="inline-flex min-h-11 items-center rounded-control bg-pro-primary px-4 font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:opacity-60"
                  >
                    {t({ en: "Resolve", bn: "সমাধান হয়েছে" })}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
