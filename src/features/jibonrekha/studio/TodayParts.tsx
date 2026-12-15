"use client";

import Link from "next/link";
import { BabyGrowthVisual } from "../BabyGrowthVisual";
import { ui } from "../jibonrekha-ui";

const bn = (n: number) => new Intl.NumberFormat("bn-BD").format(n);

type TodayHeroProps = {
  weeks: number;
  days: number;
  trimester: string;
  daysLeft: number | null;
  lastVisit: string | null;
  topic: string | null;
  onExplore: () => void;
  onAddReading: () => void;
  onAddNote: () => void;
};

/** Today hero for a pregnancy, as in the redesign prototype: illustration, week, key facts, this week's topic, three actions. */
export function TodayHero({ weeks, days, trimester, daysLeft, lastVisit, topic, onExplore, onAddReading, onAddNote }: TodayHeroProps) {
  return <section aria-label="আজকের গর্ভকাল" className="grid items-center gap-8 sm:grid-cols-[14.5rem_1fr]">
    <button type="button" onClick={onExplore} aria-label={`শিশুর বিকাশ দেখুন, সপ্তাহ ${bn(weeks)}`}
      className="mx-auto aspect-square w-[14.5rem] overflow-hidden rounded-[28px] border-[6px] border-pro-primary focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-pro-focus">
      <BabyGrowthVisual week={Math.min(41, Math.max(1, weeks))} label="" />
    </button>
    <div className="min-w-0">
      <p className="font-[family-name:var(--pro-font-heading)] text-6xl leading-none text-pro-accent">{bn(weeks)} <small className="text-base text-pro-muted">সপ্তাহ</small> <small className="text-base text-pro-muted">+ {bn(days)} দিন</small></p>
      <dl className="my-4 flex flex-wrap gap-x-8 gap-y-2">
        <div><dt className="text-sm text-pro-muted">ত্রৈমাসিক</dt><dd className="text-[1.05rem] font-semibold">{trimester}</dd></div>
        {daysLeft !== null && <div><dt className="text-sm text-pro-muted">{daysLeft >= 0 ? "বাকি" : "তারিখ পেরিয়েছে"}</dt><dd className="text-[1.05rem] font-semibold">{bn(Math.abs(daysLeft))} দিন</dd></div>}
        <div><dt className="text-sm text-pro-muted">সর্বশেষ ভিজিট</dt><dd className="text-[1.05rem] font-semibold">{lastVisit ?? "লেখা নেই"}</dd></div>
      </dl>
      {topic && <p className="mb-3 text-sm text-pro-muted"><b className="text-pro-text">এই সপ্তাহে প্রায়ই আলোচনা হয়:</b> {topic}</p>}
      <div className="flex flex-wrap gap-2.5">
        <button type="button" onClick={onExplore} className={`${ui.primary} !bg-pro-accent !text-pro-on-accent`}>শিশুর বিকাশ দেখুন →</button>
        <button type="button" onClick={onAddReading} className={ui.secondary}>+ মাপ লিখুন</button>
        <button type="button" onClick={onAddNote} className={ui.secondary}>উপসর্গ বা নোট</button>
      </div>
      <p className="mt-2.5 text-xs text-pro-muted">শিক্ষামূলক চিত্র, আল্ট্রাসাউন্ড বা আপনার শিশুর সরাসরি ছবি নয় · উৎস: নিজের লেখা সম্ভাব্য তারিখ</p>
    </div>
  </section>;
}

const feelings = ["ভালো", "শান্ত", "ক্লান্ত", "চিন্তিত", "মন খারাপ"] as const;

/** Mood shortcut. The mood is kept privately in Shusthota; Jibonrekha stores nothing here. */
export function FeelingRow() {
  return <section aria-labelledby="feel-title" className="grid gap-2">
    <h2 id="feel-title" className="text-xl font-semibold">এখন কেমন লাগছে?</h2>
    <p className="text-sm text-pro-muted">মনের অবস্থা সুস্থতায় ব্যক্তিগতভাবে থাকে। কাউকে পাঠানো হয় না।</p>
    <ul className="flex flex-wrap gap-2">{feelings.map((feeling) => <li key={feeling}>
      <Link href="/app/shusthota" className="inline-flex min-h-11 items-center rounded-full border border-pro-border bg-pro-elevated px-4 hover:border-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{feeling}</Link>
    </li>)}</ul>
  </section>;
}
