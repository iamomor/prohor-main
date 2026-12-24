"use client";

import { Moon, Route } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { saveVisitQuestion, visitQuestionsHrefFor } from "@/features/shared/visit-questions";
import type { BartaAnswer } from "@/lib/contracts/barta";
import type { Language } from "./barta-education-copy";
import styles from "./barta-education.module.css";

type Links = NonNullable<Extract<BartaAnswer, { status: "grounded" }>["careLinks"]>;
const t = (locale: Language, en: string, bn: string) => (locale === "bn" ? bn : en);

function SaveAll({ items, locale, label, account }: { items: string[]; locale: Language; label: string; account?: string }) {
  const [status, setStatus] = useState<"saved" | "full" | "unavailable">();
  const save = () => {
    let last: typeof status = "saved";
    for (const item of items) {
      const result = saveVisitQuestion(item, account);
      if (result !== "saved") { last = result; break; }
    }
    setStatus(last);
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" className={styles.read} onClick={save}>{label}</button>
      {status === "saved" && <Link href={visitQuestionsHrefFor(account ? "/app/ask" : "/ask")} className={styles.read}>{t(locale, "See my visit questions", "আমার ভিজিটের প্রশ্ন দেখুন")}</Link>}
      <p role="status" className="w-full text-sm">
        {status === "saved" ? t(locale, "Saved for your visit — see it in the Questions tab and in Poth.", "ভিজিটের জন্য রাখা হয়েছে — ডাক্তারকে জিজ্ঞাসা ট্যাবে ও পথে দেখতে পারবেন।")
          : status === "full" ? t(locale, "Your visit list is full. Remove one first.", "ভিজিটের তালিকা ভরে গেছে। আগে একটি সরান।")
            : status === "unavailable" ? t(locale, "Could not save the question.", "প্রশ্নটি রাখা গেল না।") : ""}
      </p>
    </div>
  );
}

/** Care Graph next steps under an answer: one action card, visit questions, and the caesarean list. */
export function BartaCareSteps({ links, locale, account }: { links: Links; locale: Language; account?: string }) {
  return (
    <section className={styles.careSteps} aria-label={t(locale, "Next steps", "পরের ধাপ")} data-care-links>
      {links.action && (
        <div>
          <Link href={links.action.href} className={styles.careAction}><Route size={17} aria-hidden="true" />{links.action.label}</Link>
          <p className="mt-1 text-sm">{links.action.note}</p>
        </div>
      )}
      {links.questions.length > 0 && !links.caesareanQuestions && (
        <div>
          <h3>{t(locale, "Questions for your doctor", "ডাক্তারকে যা জিজ্ঞেস করবেন")}</h3>
          <ul>{links.questions.map((item) => <li key={item}>{item}</li>)}</ul>
          <SaveAll account={account} items={links.questions} locale={locale} label={t(locale, "Save these to my visit", "ভিজিটের তালিকায় রাখুন")} />
        </div>
      )}
      {links.caesareanQuestions && (
        <div data-caesarean>
          <h3>{t(locale, "Before a caesarean: questions to ask", "সিজারের আগে জেনে নিন")}</h3>
          <p className="text-sm">{t(locale, "PROHOR does not recommend for or against a caesarean. These questions help you ask.", "প্রহর সিজারের পক্ষে বা বিপক্ষে কিছু বলে না। এই প্রশ্নগুলো আপনাকে জিজ্ঞেস করতে সাহায্য করবে।")}</p>
          <ul>{links.caesareanQuestions.map((item) => <li key={item}>{item}</li>)}</ul>
          <SaveAll account={account} items={links.caesareanQuestions} locale={locale} label={t(locale, "Save all to my visit", "সবগুলো ভিজিটের তালিকায় রাখুন")} />
        </div>
      )}
      <p className="text-sm text-pro-muted">
        {links.reviewed
          ? t(locale, "Linked by reviewed rules, not AI.", "যাচাই করা নিয়মে যুক্ত, এআই নয়।")
          : t(locale, "Linked by fixed rules, not AI. These links still await clinician review.", "নির্দিষ্ট নিয়মে যুক্ত, এআই নয়। এই সংযোগগুলো এখনো চিকিৎসকের যাচাইয়ের অপেক্ষায়।")}
      </p>
    </section>
  );
}

// Night companion (V2): 10 pm to 6 am on her own clock, unless she turns it off.
const nightKey = "prohor-barta-night-v1";
const nightEvent = "prohor-barta-night-change";
const isNightHour = () => { const hour = new Date().getHours(); return hour >= 22 || hour < 6; };
const readNight = () => { try { const choice = localStorage.getItem(nightKey); return choice === "on" || (choice !== "off" && isNightHour()); } catch { return isNightHour(); } };
const subscribeNight = (change: () => void) => {
  window.addEventListener(nightEvent, change);
  const timer = window.setInterval(change, 60_000);
  return () => { window.removeEventListener(nightEvent, change); window.clearInterval(timer); };
};

export function useBartaNight() {
  const night = useSyncExternalStore(subscribeNight, readNight, () => false);
  useEffect(() => {
    const html = document.documentElement;
    if (night) html.dataset.bartaNight = "on"; else delete html.dataset.bartaNight;
    return () => { delete html.dataset.bartaNight; };
  }, [night]);
  const turnOff = () => { try { localStorage.setItem(nightKey, "off"); } catch { /* stays on for this visit */ } window.dispatchEvent(new Event(nightEvent)); };
  const toggle = () => { try { localStorage.setItem(nightKey, night ? "off" : "on"); } catch { /* Keep the current mode if preferences cannot be saved. */ } window.dispatchEvent(new Event(nightEvent)); };
  return { night, turnOff, toggle };
}

export function BartaNightNote({ locale, onTurnOff }: { locale: Language; onTurnOff: () => void }) {
  return (
    <div className={styles.nightNote} role="note" lang={locale} data-night-note>
      <Moon size={18} aria-hidden="true" />
      <div>
        <p className="font-semibold">{t(locale, "Night companion", "রাতের সঙ্গী")}</p>
        <p>{t(locale, "It is late. If you are worried, you can wake someone at home. Answers stay short and the voice is softer.", "রাত অনেক হয়েছে। চিন্তা লাগলে বাসার কাউকে ডাকতে পারেন। উত্তর ছোট থাকবে, কণ্ঠ নরম থাকবে।")}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <a href="tel:999" className={styles.read}>{t(locale, "Emergency: call 999", "জরুরি হলে ৯৯৯-এ কল করুন")}</a>
          <button type="button" className={styles.read} onClick={onTurnOff}>{t(locale, "Turn off night mode", "রাতের মোড বন্ধ করুন")}</button>
        </div>
      </div>
    </div>
  );
}

/** Softer, slower read-aloud while the night companion is on. */
export const nightVoice = () => typeof document !== "undefined" && document.documentElement.dataset.bartaNight === "on";
