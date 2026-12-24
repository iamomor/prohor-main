"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { contactState, dialable, type ContactState } from "@/features/shonket/emergency-contact";
import { useLanguage } from "@/i18n/use-language";
import { bdDigits } from "./V6Ui";
import { countWithWord, deviceDateWords, numberWithUnit, shusthotaNumber } from "./format";

/** v6 right rail: today so far, what this page connects to, and someone to talk to (highlighted on a difficult day). No AI here. */
export type RailToday = {
  mood: string | null;
  /** False until today's check-in has loaded: the rail shows "—", never a
   * false "Not said" that disagrees with the main column's loading state. */
  moodKnown: boolean;
  ml: number | null; done: number | null; total: number;
  /** Null until sharing state is known: "—", not a false 0. */
  shares: number | null;
  week: number | null;
};

/** Loading placeholder sized like the value it becomes, so the rail does
 *  not visibly swap dashes for content seconds after first paint. */
function RailSkeleton({ label }: { label: string }) {
  return <span role="status" aria-label={label}><span className="wh-skeleton wh-skeleton-chip" aria-hidden="true" /></span>;
}

export function ShusthotaRail({ today, hot }: { today: RailToday; hot: boolean }) {
  const { language, t } = useLanguage();
  const [contact, setContact] = useState<ContactState>({ kind: "loading" });
  const [sleep, setSleep] = useState<{ minutes: number; date: string } | null>(null);

  const [contactAttempt, setContactAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/auth/account", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async response => { if (!controller.signal.aborted) setContact(contactState(response.status, await response.json().catch(() => null))); })
      .catch(() => { if (!controller.signal.aborted) setContact({ kind: "failed" }); });
    void fetch("/api/google-health/wellbeing?days=7", { cache: "no-store", signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then((body: { days?: { minutes: number; date: string }[] } | null) => {
        // Latest by its own date, never "first row wins".
        const latest = [...(body?.days ?? [])]
          .filter(day => Number.isFinite(day.minutes) && day.minutes >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(day.date))
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        if (latest && !controller.signal.aborted) setSleep(latest);
      })
      .catch(() => { /* not connected */ });
    return () => controller.abort();
  }, [contactAttempt]);

  return (
    <aside className="rail" aria-label={t({ en: "Today and help", bn: "আজ ও সাহায্য" })}>
      <div className="glance"><h3>{t({ en: "TODAY SO FAR", bn: "আজ এখন পর্যন্ত" })}</h3>
        <div className="gl">
          <div><span className="mu">{t({ en: "Feeling", bn: "অনুভূতি" })}</span><b>{!today.moodKnown ? <RailSkeleton label={t({ en: "Loading today’s feeling…", bn: "আজকের অনুভূতি আনা হচ্ছে…" })} /> : today.mood ?? t({ en: "Not said", bn: "লেখা হয়নি" })}</b></div>
          <div><span className="mu">{t({ en: "Water", bn: "পানি" })}</span><b>{today.ml === null ? <RailSkeleton label={t({ en: "Loading today’s water…", bn: "আজকের পানির হিসাব আনা হচ্ছে…" })} /> : numberWithUnit(today.ml, t({ en: "mL", bn: "মি.লি." }), language)}</b></div>
          <div><span className="mu">{t({ en: "Habits", bn: "অভ্যাস" })}</span><b>{today.done === null ? <RailSkeleton label={t({ en: "Loading today’s habits…", bn: "আজকের অভ্যাস আনা হচ্ছে…" })} /> : today.total === 0 ? t({ en: "None yet", bn: "এখনও নেই" }) : `${bdDigits(today.done, language)} ${t({ en: "of", bn: "/" })} ${bdDigits(today.total, language)}`}</b></div>
          {sleep !== null && <div><span className="mu">{t({ en: "Sleep (device)", bn: "ঘুম (ডিভাইস)" })} · {t(deviceDateWords(sleep.date, language))}</span><b>{bdDigits(Math.floor(sleep.minutes / 60), language)} {t({ en: "h", bn: "ঘ" })} {bdDigits(sleep.minutes % 60, language)} {t({ en: "m", bn: "মি" })}</b></div>}
        </div></div>
      <div className="conn"><h3>{t({ en: "CONNECTED IN PROHOR", bn: "প্রহরে যুক্ত" })}</h3>
        <div className="cn">
          <Link href="/app/jibonrekha"><b>{today.week ? t({ en: `Week ${shusthotaNumber(today.week, language)} timeline`, bn: `সপ্তাহ ${shusthotaNumber(today.week, language)}-এর সময়রেখা` }) : t({ en: "Your timeline", bn: "আপনার সময়রেখা" })}</b><small>{t({ en: "Jibonrekha", bn: "জীবনরেখা" })}</small></Link>
          <Link href="/app/bondhon"><b>{t({ en: "Who can see your check-ins", bn: "কারা আপনার খোঁজখবর দেখতে পারেন" })}</b><small>{t({ en: "Bondhon", bn: "বন্ধন" })} · {today.shares === null ? <RailSkeleton label={t({ en: "Loading sharing…", bn: "শেয়ারের হিসাব আনা হচ্ছে…" })} /> : countWithWord(today.shares, t({ en: today.shares === 1 ? "active share" : "active shares", bn: "টি চলমান শেয়ার" }), language)}</small></Link>
          <Link href="/app/ask"><b>{t({ en: "Ask about how you feel", bn: "কেমন লাগছে তা নিয়ে জিজ্ঞাসা করুন" })}</b><small>{t({ en: "Barta", bn: "বার্তা" })}</small></Link>
        </div></div>
      <div className={`help${hot ? " hot" : ""}`} id="help"><h3 style={{ margin: 0 }}>{t({ en: "SOMEONE TO TALK TO", bn: "কারো সাথে কথা বলুন" })}</h3>
        <p className="sm">{hot ? t({ en: "It sounds like a hard day. You are not alone.", bn: "কঠিন দিন যাচ্ছে, বুঝতে পারছি। আপনি একা নন।" }) : t({ en: "If today is hard, you are not alone.", bn: "আজ কঠিন লাগলে আপনি একা নন।" })}</p>
        <Link className="btn" href="/app/safety/information/perinatal-mental-health">{t({ en: "Read what can help now", bn: "এখন কী সাহায্য করতে পারে, পড়ুন" })}</Link>
        <Link className="btn" href="/app/care/new">{t({ en: "Ask a person to contact me", bn: "কেউ আমার সাথে যোগাযোগ করুক" })}</Link>
        {contact.kind === "ready"
          ? <a className="btn" href={`tel:${dialable(contact.phone)}`}>{t({ en: "Call ", bn: "ফোন করুন " })}{contact.name || contact.relation} · {t({ en: "your saved contact", bn: "আপনার সংরক্ষিত পরিচিত" })}</a>
          : contact.kind === "loading" ? <span className="sm mu" role="status">{t({ en: "Loading your saved contact…", bn: "আপনার সংরক্ষিত যোগাযোগ আনা হচ্ছে…" })}</span>
          : contact.kind === "failed" ? <span className="sm mu" role="status">{t({ en: "Your saved contact could not be loaded — it may still be saved. ", bn: "আপনার সংরক্ষিত যোগাযোগ আনা যায়নি — এটি সংরক্ষিত থাকতে পারে। " })}<button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => { setContact({ kind: "loading" }); setContactAttempt(value => value + 1); }}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></span>
          : contact.kind === "invalid" ? <Link className="btn" href="/app/account">{t({ en: "Fix your saved emergency number", bn: "সংরক্ষিত জরুরি নম্বর ঠিক করুন" })}</Link>
          : <Link className="btn" href="/app/account">{t({ en: "Save an emergency contact", bn: "জরুরি যোগাযোগ সংরক্ষণ করুন" })}</Link>}
        <div className="row"><a className="btn" href="tel:16263">{t({ en: "16263", bn: "১৬২৬৩" })}</a><a className="btn p" href="tel:999">{t({ en: "Emergency 999", bn: "জরুরি ৯৯৯" })}</a></div>
        <Link className="sm" href="/app/safety">{t({ en: "Body warning signs (Shonket) →", bn: "শরীরের সতর্ক লক্ষণ (সংকেত) →" })}</Link>
        <p className="xs mu">{t({ en: "No AI here. A request is sent only if you send it.", bn: "এখানে কোনো এআই নেই। আপনি নিজে না পাঠালে কোনো অনুরোধ যায় না।" })}</p></div>
    </aside>
  );
}
