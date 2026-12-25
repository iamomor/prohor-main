"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { accountJourney, type PregnancyDateRecord } from "./account-journey";
import { BabyGrowthVisual } from "./BabyGrowthVisual";
import { localDateIn, nextLocalMidnight, DEFAULT_TIME_ZONE } from "./day-status";
import { useL } from "./use-l";

const bn = (value: number) => new Intl.NumberFormat("bn-BD").format(value);
const bnDate = (value: string) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(value));
const enDate = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(value));
const trimesterNames = ["প্রথম", "দ্বিতীয়", "তৃতীয়"];
const trimesterNamesEn = ["First", "Second", "Third"];

/** The pregnancy at a glance: today's week, the days left to the entered due date and an illustration.
 * Recomputes at local midnight so the week and countdown stay current while the page is open. */
export function PregnancyHero({ pregnancy, preview, selector, onAddDates, onExplore, message }: {
  pregnancy: PregnancyDateRecord | null;
  /** A week chosen in the weekly guide, shown instead of today's week without changing the record. */
  preview?: { week: number; day: number } | null;
  selector: ReactNode;
  onAddDates: () => void;
  /** Opens the baby development explorer. */
  onExplore?: () => void;
  /** A short sourced line for this week, e.g. what is usually discussed. */
  message?: string | null;
}) {
  const L = useL();
  const num = L.bn ? bn : (value: number) => new Intl.NumberFormat("en-GB").format(value);
  const date = L.bn ? bnDate : enDate;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1000, nextLocalMidnight(now, DEFAULT_TIME_ZONE) - Date.now() + 1000));
    return () => clearTimeout(timer);
  }, [now]);
  const today = localDateIn(now, DEFAULT_TIME_ZONE);
  const journey = pregnancy ? accountJourney(pregnancy, today) : null;
  const weeks = preview?.week ?? journey?.weeks ?? 0;
  const days = preview?.day ?? journey?.days ?? 0;
  const elapsed = weeks * 7 + days;
  const left = journey ? Math.max(0, Math.round((Date.parse(`${journey.dueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)) : 0;
  const trimester = weeks < 14 ? 0 : weeks < 28 ? 1 : 2;

  return (
    <section className={`@container relative isolate grid min-w-0 content-start gap-5 overflow-hidden rounded-hero p-5 sm:p-7 ${journey ? "bg-pro-surface text-pro-text" : "bg-pro-primary text-pro-on-primary"}`} aria-label={L("Pregnancy line", "গর্ভকালের রেখা")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {selector}
        <p className={`text-sm ${journey ? "text-pro-muted" : "text-pro-on-primary-muted"}`}>{L(`Today ${date(today)}`, `আজ ${bnDate(today)}`)}</p>
      </div>
      {journey ? <>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
          <div className="grid min-w-0 content-center gap-1">
            <span className="w-fit rounded-pill bg-pro-elevated px-2.5 py-0.5 text-xs font-semibold text-pro-primary">{L(`${trimesterNamesEn[trimester]} trimester`, `${trimesterNames[trimester]} ত্রৈমাসিক`)}</span>
            <p className="mt-2 text-sm text-pro-muted">{preview ? L("Week chosen in the guide (preview)", "গাইডে বাছা সপ্তাহ (প্রিভিউ)") : L("You are now", "আপনি এখন")}</p>
            <p className="text-[clamp(2.75rem,13cqi,4rem)] font-semibold leading-none text-pro-primary">{num(weeks)} <span className="text-[0.55em]">{L("weeks", "সপ্তাহ")}</span></p>
            <p className="text-lg font-semibold">+ {L(`${num(days)} days`, `${bn(days)} দিন`)}</p>
          </div>
          <figure className="m-0">
            <div className="aspect-square w-[clamp(7.5rem,34cqi,12rem)] overflow-hidden rounded-[1.5rem] shadow-sm">
              <BabyGrowthVisual week={weeks} label={L(`Illustration: a general baby posture and proportions near ${num(weeks)} weeks. This is not a picture or scan of your baby.`, `চিত্রণ: ${bn(weeks)} সপ্তাহের কাছাকাছি একটি সাধারণ শিশুর ভঙ্গি ও অনুপাত। এটি আপনার শিশুর ছবি বা স্ক্যান নয়।`)} />
            </div>
          </figure>
        </div>
        <div className="grid gap-1.5">
          <div className="relative h-1.5 rounded-pill bg-pro-border" role="progressbar" aria-label={L("Pregnancy progress", "গর্ভকালের অগ্রগতি")} aria-valuemin={0} aria-valuemax={280} aria-valuenow={Math.min(280, elapsed)} aria-valuetext={L(`${num(Math.min(280, elapsed))} of 280 days`, `২৮০ দিনের মধ্যে ${bn(Math.min(280, elapsed))} দিন`)}>
            <div className="h-full rounded-pill bg-pro-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.min(100, (elapsed / 280) * 100)}%` }} />
          </div>
          <ol className="grid grid-cols-3 text-xs text-pro-muted" aria-label={L("Trimester", "ত্রৈমাসিক")}>
            {(L.bn ? ["১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক"] : ["1st trimester", "2nd trimester", "3rd trimester"]).map((name, index) => <li key={name} aria-current={index === trimester ? "step" : undefined} className={`${index === 1 ? "text-center" : index === 2 ? "text-right" : ""} ${index === trimester ? "font-semibold text-pro-text" : ""}`}>{name}</li>)}
          </ol>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-pro-muted">{L("Estimated due date", "প্রসবের আনুমানিক তারিখ")}</dt><dd className="font-semibold">{date(journey.dueDate)}</dd></div>
          <div><dt className="text-pro-muted">{L("Estimated remaining", "আনুমানিক বাকি")}</dt><dd className="font-semibold">{elapsed > 280 ? L("The estimated date has passed", "সম্ভাব্য তারিখ পেরিয়ে গেছে") : L(`${num(left)} days`, `${bn(left)} দিন`)}</dd></div>
        </dl>
        {onExplore && <button type="button" onClick={onExplore} className="group flex min-h-14 w-full items-center justify-between gap-3 border-t border-pro-border pt-4 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
          <span className="grid"><span className="font-semibold">{L("See your little one", "আপনার ছোট্টজনকে দেখুন")}</span><span className="text-sm text-pro-muted">{message ?? L("Explore this week's development", "এই সপ্তাহের বিকাশ ঘুরে দেখুন")}</span></span>
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-pro-primary text-pro-on-primary transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none">→</span>
        </button>}
        <p className="text-xs text-pro-muted">{L(`Educational illustration, not an ultrasound or a direct picture of your baby · Source: ${journey.sourceEn}, not clinician confirmation`, `শিক্ষামূলক চিত্রণ, আল্ট্রাসাউন্ড বা আপনার শিশুর সরাসরি ছবি নয় · সূত্র: ${journey.source}, চিকিৎসকের নিশ্চিতকরণ নয়`)}</p>
      </> : <div className="grid gap-3 py-6">
        <p className="text-xl font-semibold">{L("Pregnancy dates cannot be shown yet", "গর্ভকালের তারিখ এখনও দেখানো যাচ্ছে না")}</p>
        <p className="text-pro-on-primary-muted">{L("If there is no date or the estimated date has passed, weeks are not guessed and shown.", "তারিখ না থাকলে বা সম্ভাব্য তারিখ পেরিয়ে গেলে সপ্তাহ অনুমান করে দেখানো হয় না।")}</p>
        <button type="button" onClick={onAddDates} className="inline-flex min-h-12 w-fit items-center gap-2 rounded-pill bg-pro-elevated px-5 font-semibold text-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary"><Plus className="size-5" aria-hidden="true" />{L("Add pregnancy dates", "গর্ভকালের তারিখ যোগ করুন")}</button>
      </div>}
    </section>
  );
}
