"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { accountJourney, type PregnancyDateRecord } from "./account-journey";
import { BabyGrowthVisual } from "./BabyGrowthVisual";
import { localDateIn, nextLocalMidnight, DEFAULT_TIME_ZONE } from "./day-status";

const bn = (value: number) => new Intl.NumberFormat("bn-BD").format(value);
const bnDate = (value: string) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(value));
const trimesterNames = ["প্রথম", "দ্বিতীয়", "তৃতীয়"];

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
    <section className="@container relative isolate grid min-w-0 content-start gap-4 overflow-hidden rounded-hero bg-pro-primary p-5 text-pro-on-primary sm:p-6" aria-label="গর্ভকালের রেখা">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {selector}
        <p className="text-sm text-pro-on-primary-muted">আজ {bnDate(today)}</p>
      </div>
      {journey ? <>
        <div className="grid items-center gap-4 @[28rem]:grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)] @[38rem]:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <figure className="mx-auto grid w-full max-w-[10rem] gap-1 @[28rem]:max-w-[12rem] @[38rem]:max-w-[14rem]">
            <div className="aspect-square w-full">
              <BabyGrowthVisual week={weeks} label={`চিত্রণ: ${bn(weeks)} সপ্তাহের কাছাকাছি একটি সাধারণ শিশুর ভঙ্গি। এটি আপনার শিশুর ছবি বা স্ক্যান নয়।`} />
            </div>
            <figcaption className="text-center text-xs text-pro-on-primary-muted">চিত্রণ · আপনার শিশুর স্ক্যান নয়</figcaption>
          </figure>
          <div className="grid min-w-0 gap-3">
            <div>
              <p className="text-[clamp(2.5rem,10cqi,4rem)] font-semibold leading-none whitespace-nowrap">{bn(weeks)} সপ্তাহ <span className="text-[0.6em]">{bn(days)} দিন</span></p>
              <p className="text-pro-on-primary-muted">{trimesterNames[trimester]} ত্রৈমাসিক{preview ? " · গাইডে বাছা সপ্তাহের প্রিভিউ" : ""}</p>
            </div>
            <div className="grid gap-1.5">
              <div className="relative h-2.5 overflow-hidden rounded-pill bg-pro-on-primary/20" role="progressbar" aria-label="গর্ভকালের অগ্রগতি" aria-valuemin={0} aria-valuemax={280} aria-valuenow={elapsed} aria-valuetext={`২৮০ দিনের মধ্যে ${bn(elapsed)} দিন`}>
                <div className="h-full rounded-pill bg-pro-accent transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.min(100, (elapsed / 280) * 100)}%` }} />
                <span className="absolute inset-y-0 left-[35%] w-0.5 bg-pro-primary" aria-hidden="true" />
                <span className="absolute inset-y-0 left-[70%] w-0.5 bg-pro-primary" aria-hidden="true" />
              </div>
              <ol className="grid grid-cols-3 text-xs text-pro-on-primary-muted" aria-label="ত্রৈমাসিক">
                {["১ম", "২য়", "৩য়"].map((name, index) => <li key={name} aria-current={index === trimester ? "step" : undefined} className={index === trimester ? "font-semibold text-pro-on-primary" : ""}>{name}{index === trimester ? " · এখন" : ""}</li>)}
              </ol>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <p className="grid rounded-card bg-pro-on-primary/10 p-3"><span className="text-2xl font-semibold leading-tight">{bn(left)}</span><span className="text-sm text-pro-on-primary-muted">দিন বাকি (আনুমানিক)</span></p>
              <p className="grid rounded-card bg-pro-on-primary/10 p-3"><span className="text-base font-semibold leading-tight">{bnDate(journey.dueDate)}</span><span className="text-sm text-pro-on-primary-muted">প্রসবের আনুমানিক তারিখ</span></p>
            </div>
          </div>
        </div>
        {(message || onExplore) && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-pro-on-primary/25 pt-4">
          {message && <p className="max-w-[50ch] text-pro-on-primary">{message}</p>}
          {onExplore && <button type="button" onClick={onExplore} className="inline-flex min-h-12 items-center gap-2 rounded-pill bg-pro-elevated px-5 font-semibold text-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary">আমার শিশুকে দেখুন<span aria-hidden="true">→</span></button>}
        </div>}
        <p className="text-xs text-pro-on-primary-muted">সূত্র: {journey.source} · হিসাবটি চিকিৎসকের নিশ্চিতকরণ নয়। প্রতিদিন মধ্যরাতে নিজে থেকে হালনাগাদ হয়।</p>
      </> : <div className="grid gap-3 py-6">
        <p className="text-xl font-semibold">গর্ভকালের তারিখ এখনও দেখানো যাচ্ছে না</p>
        <p className="text-pro-on-primary-muted">তারিখ না থাকলে বা সম্ভাব্য তারিখ পেরিয়ে গেলে সপ্তাহ অনুমান করে দেখানো হয় না।</p>
        <button type="button" onClick={onAddDates} className="inline-flex min-h-12 w-fit items-center gap-2 rounded-pill bg-pro-elevated px-5 font-semibold text-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary"><Plus className="size-5" aria-hidden="true" />গর্ভকালের তারিখ যোগ করুন</button>
      </div>}
    </section>
  );
}
