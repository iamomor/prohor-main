"use client";

import { useState } from "react";
import { whoModelContactWeeks } from "../care-guide-data";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";

type Milestone = { key: string; week: number; date: string; en: string; bn: string; kind: "general" | "personal" };

/** Chronological journey. General milestones are the WHO contact model and trimester starts, labelled as general;
 * personal ones are only visits the mother recorded herself. Reaching a week never marks anything as medically confirmed. */
export function JourneyTimeline({ dueDate, currentWeek, visits, afterBirth, onAddVisit }: {
  dueDate: string;
  currentWeek: number;
  afterBirth: boolean;
  onAddVisit?: () => void;
  visits: { id: string; occurred_at: string; place_note: string | null }[];
}) {
  const t = useL();
  const [showAll, setShowAll] = useState(false);
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const format = new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  const weekDate = (week: number) => new Date(due - (280 - week * 7) * 86_400_000).toISOString().slice(0, 10);
  const start = due - 280 * 86_400_000;
  const items: Milestone[] = [
    { key: "t2", week: 14, date: weekDate(14), en: "Second trimester begins", bn: "দ্বিতীয় ত্রৈমাসিক শুরু", kind: "general" as const },
    { key: "t3", week: 28, date: weekDate(28), en: "Third trimester begins", bn: "তৃতীয় ত্রৈমাসিক শুরু", kind: "general" as const },
    ...whoModelContactWeeks.map(week => ({ key: `who-${week}`, week, date: weekDate(week), en: `Usual antenatal contact (WHO model), week ${week}`, bn: `সাধারণ গর্ভকালীন যোগাযোগ (ডব্লিউএইচও মডেল), ${number.format(week)} সপ্তাহ`, kind: "general" as const })),
    { key: "due", week: 40, date: dueDate, en: "Estimated due date (from your record)", bn: "প্রসবের আনুমানিক তারিখ (আপনার নথি থেকে)", kind: "general" as const },
    ...visits.map(visit => {
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(visit.occurred_at));
      const week = Math.floor((Date.parse(`${date}T00:00:00Z`) - start) / (7 * 86_400_000));
      return { key: `visit-${visit.id}`, week, date,
        en: `${week < 0 ? "Visit before pregnancy began" : "Visit you recorded"}${visit.place_note ? `: ${visit.place_note}` : ""}`,
        bn: `${week < 0 ? "গর্ভকাল শুরুর আগের ভিজিট" : "আপনার লেখা ভিজিট"}${visit.place_note ? `: ${visit.place_note}` : ""}`, kind: "personal" as const };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.week - b.week);
  const past = items.filter(item => item.week < currentWeek);
  const upcoming = items.filter(item => item.week >= currentWeek);
  const shown = showAll ? items : [...past.slice(-2), ...upcoming.slice(0, 3)];
  const hidden = items.length - shown.length;
  const nextContact = afterBirth ? undefined : upcoming.find(item => item.key.startsWith("who-"));

  return (
    <section aria-labelledby="journey-title" className="jr-prototype-timeline grid gap-4">
      <div className="grid gap-1">
        <h2 id="journey-title" className="text-2xl font-semibold">{t("Your journey", "আপনার যাত্রা")}</h2>
        <p className="text-sm text-pro-muted">{t("“General” means a usual milestone. “You recorded” comes from your own visits. The due date is an estimate from your record.",
          "“সবার জন্য” মানে সাধারণ ধাপ। “আপনার লেখা” এসেছে আপনার নিজের ভিজিট থেকে। সম্ভাব্য প্রসবের তারিখ আপনার নথি থেকে হিসাব করা।")}</p>
      </div>
      <div className="jr-timeline-legend"><span>● {t("Your visit", "আপনার ভিজিট")}</span><span>○ {t("General milestone", "সাধারণ ধাপ")}</span></div>
      <ol className="grid">
        {shown.map((item, index) => {
          const next = item === nextContact;
          return <li key={item.key} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3">
            <span className="flex flex-col items-center" aria-hidden="true">
              <span className={`mt-1 size-[18px] rounded-full border-2 ${next ? "jr-ink-clay border-current bg-current" : item.kind === "personal" ? "border-pro-primary bg-pro-primary" : "border-pro-control-border bg-pro-bg"}`} />
              {index < shown.length - 1 && <span className="w-0.5 flex-1 bg-pro-border" />}
            </span>
            <div className="grid gap-0.5 pb-4">
              <p className="text-sm text-pro-muted"><time dateTime={item.date}>{format.format(new Date(`${item.date}T00:00:00Z`))}</time>{item.week >= 0 && <> · {t(`week ${item.week}`, `${number.format(item.week)} সপ্তাহ`)}</>}
                {next && <> · <strong className="text-pro-text">{t("Next usual contact", "পরের সাধারণ যোগাযোগ")}</strong></>}</p>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <p className="min-w-0 font-semibold [overflow-wrap:anywhere]">{t(item.en, item.bn)}</p>
                <span className={ui.tag}>{item.kind === "personal" ? t("You recorded", "আপনার লেখা") : item.key === "due" ? t("Estimate", "আনুমানিক") : afterBirth && item.key.startsWith("who-") ? t("General step (past)", "সাধারণ ধাপ (অতীত)") : t("General", "সবার জন্য")}</span>
              </div>
            </div>
          </li>;
        })}
      </ol>
      {(hidden > 0 || showAll) && <button type="button" aria-expanded={showAll} onClick={() => setShowAll(value => !value)} className={`${ui.link} w-fit`}>
        {showAll ? t("Show fewer", "কম দেখান") : t(`Show all milestones (${hidden} more)`, `সব ধাপ দেখান (আরও ${number.format(hidden)}টি)`)}</button>}
      {onAddVisit && <button type="button" className={`${ui.secondary} ${ui.small} w-fit`} onClick={onAddVisit}>{t("+ Write a doctor visit", "+ ডাক্তার দেখানো লিখুন")}</button>}
    </section>
  );
}
