"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { HeartHandshake, Plus } from "lucide-react";
import { fortyDays } from "../weekly-letter";
import { useL } from "../use-l";

const shell = "grid min-w-0 content-start gap-4 border-b border-pro-border pb-8";
const light = "inline-flex min-h-12 w-fit items-center gap-2 rounded-pill bg-pro-accent px-5 font-semibold text-pro-on-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus";

/** Shown when no pregnancy is recorded for today. Never inferred from any measurement. */
export function PreparationHero({ onAddDates, onNote, onAddMedicine, onCondition, onVisit }: {
  onAddDates: () => void; onNote: () => void; onAddMedicine: () => void; onCondition: () => void; onVisit: () => void;
}) {
  const t = useL();
  const action = (label: [string, string], onClick: () => void) => <button type="button" onClick={onClick} className="inline-flex min-h-11 items-center rounded-pill border border-pro-border px-4 text-sm font-semibold hover:border-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{t(...label)}</button>;
  const rows: { title: [string, string]; hint: [string, string]; action: ReactNode }[] = [
    { title: ["Period notes", "মাসিকের নোট"], hint: ["Kept with your health notes", "স্বাস্থ্য নোটে থাকে"], action: action(["Write a note", "নোট লিখুন"], onNote) },
    { title: ["Symptoms or feelings", "উপসর্গ বা অনুভূতি"], hint: ["In your own words", "নিজের ভাষায় লিখুন"], action: action(["Write", "লিখুন"], onNote) },
    { title: ["Mind and stress", "মন ও চাপ"], hint: ["Kept privately in Shusthota", "সুস্থতায় ব্যক্তিগতভাবে থাকে"], action: <Link href="/app/shusthota" className="inline-flex min-h-11 items-center rounded-pill border border-pro-border px-4 text-sm font-semibold hover:border-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{t("Write in Shusthota", "সুস্থতায় লিখুন")} ↗</Link> },
    { title: ["Medicines and supplements", "ওষুধ ও সাপ্লিমেন্ট"], hint: ["What you take, in your words", "যা খান, নিজের লেখায়"], action: action(["Add", "যোগ করুন"], onAddMedicine) },
    { title: ["Past health history", "আগের স্বাস্থ্য ইতিহাস"], hint: ["Conditions you have noticed", "নিজের লক্ষ্য করা অবস্থা"], action: action(["Add", "যোগ করুন"], onCondition) },
    { title: ["Planned appointments", "পরিকল্পিত অ্যাপয়েন্টমেন্ট"], hint: ["Visits you have or plan", "যে ভিজিট হয়েছে বা হবে"], action: action(["Add", "যোগ করুন"], onVisit) },
  ];
  return <div className="grid gap-8">
    <section className="grid gap-3 rounded-card border border-pro-border bg-pro-surface p-5" aria-labelledby="prep-hero-title">
      <h2 id="prep-hero-title" className="text-lg font-semibold">{t("Pregnant?", "গর্ভবতী হয়েছেন?")}</h2>
      <p className="max-w-[60ch] text-pro-muted">{t("Add your estimated due date or the first day of your last period. Whatever week you join, Jibonrekha works out the rest.",
        "সম্ভাব্য প্রসবের তারিখ বা শেষ মাসিকের প্রথম দিন দিন — যে সপ্তাহেই যোগ দিন, বাকিটা জীবনরেখা নিজে হিসাব করবে।")}</p>
      <button type="button" onClick={onAddDates} className={light}><Plus className="size-5" aria-hidden="true" />{t("Add pregnancy dates", "গর্ভকালের তারিখ যোগ করুন")}</button>
    </section>
    <section aria-labelledby="own-health-title" className="grid gap-3">
      <div><h2 id="own-health-title" className="text-xl font-semibold">{t("Your own health", "নিজের স্বাস্থ্য")}</h2>
        <p className="text-sm text-pro-muted">{t("What is useful to know before pregnancy. Everything stays in your account.", "গর্ভধারণের আগে যা জানা থাকলে পরে কাজে আসে — সব আপনার অ্যাকাউন্টে থাকে।")}</p></div>
      <ul className="border-t border-pro-border">{rows.map(row => <li key={row.title[0]} className="grid grid-cols-[1fr_auto] items-center gap-4 border-b border-pro-border py-3.5">
        <span><b>{t(...row.title)}</b><small className="block text-pro-muted">{t(...row.hint)}</small></span>{row.action}</li>)}</ul>
    </section>
  </div>;
}

/** After a birth recorded in a baby record. Recovery-focused, no baby imagery is generated. */
export function PostpartumHero({ babyLabel, birthDate, weeksSinceBirth, now, onOpenCare }: {
  babyLabel: string; birthDate: string | null; weeksSinceBirth: number | null; now: number; onOpenCare: () => void;
}) {
  const t = useL();
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const forty = fortyDays(birthDate ? `${birthDate}T00:00:00+06:00` : null, new Date(now));
  return <section className={shell} aria-labelledby="pp-hero-title">
    <HeartHandshake className="size-10 text-pro-accent" aria-hidden="true" />
    <p className="text-pro-muted [overflow-wrap:anywhere]">{t(`After birth · ${babyLabel}`, `জন্মের পরে · ${babyLabel}`)}</p>
    <h2 id="pp-hero-title" className="font-[family-name:var(--pro-font-heading)] text-[clamp(2.5rem,7vw,3.75rem)] leading-none text-pro-accent">
      {forty ? t(`Day ${forty.day}`, `${forty.dayLabel} দিন`) : weeksSinceBirth !== null ? t(`${weeksSinceBirth} weeks`, `${number.format(weeksSinceBirth)} সপ্তাহ`) : t("Your recovery", "আপনার সেরে ওঠা")}</h2>
    <p className="max-w-[55ch] text-pro-muted">{t("Recovery takes time. Rest when you can, and keep your own health notes here alongside your baby's separate record.",
      "সেরে উঠতে সময় লাগে। সুযোগ পেলে বিশ্রাম নিন, আর শিশুর আলাদা নথির পাশে নিজের স্বাস্থ্য নোটও এখানে রাখুন।")}</p>
    {forty && <ol className="grid gap-1.5 sm:grid-cols-4" aria-label={t("Postnatal contacts (WHO model)", "প্রসবোত্তর যোগাযোগ (ডব্লিউএইচও মডেল)")}>
      {forty.contacts.map(contact => <li key={contact.id} aria-current={contact.state === "now" ? "step" : undefined}
        className={`rounded-field p-2.5 text-sm ${contact.state === "now" ? "bg-pro-accent font-semibold text-pro-on-accent" : "bg-pro-surface"}`}>
        {t(contact.labelEn, contact.label)}{contact.state === "past" ? t(" · time window passed", " · সময়সীমা পেরিয়েছে") : contact.state === "now" ? t(" · now", " · এখন") : ""}</li>)}
    </ol>}
    {forty && <p className="text-sm text-pro-muted">{t("These are the WHO's suggested times for postnatal contacts. PROHOR does not know whether a visit happened; record your visits yourself.",
      "এগুলো প্রসবোত্তর যোগাযোগের জন্য ডব্লিউএইচও-র প্রস্তাবিত সময়। ভিজিট হয়েছে কি না প্রহর জানে না; নিজের ভিজিট নিজেই লিখে রাখুন।")}</p>}
    <button type="button" onClick={onOpenCare} className={light}>{t("See my care plan", "যত্নের পরিকল্পনা দেখুন")}</button>
  </section>;
}
