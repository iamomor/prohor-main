"use client";

import { useEffect, useRef, useState } from "react";
import { loadDiaryEntries, saveDiaryEntry, shusthotaErrorCopy } from "@/features/shusthota/api";
import { BabyGrowthVisual } from "../BabyGrowthVisual";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";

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
  return <section aria-label="আজকের গর্ভকাল" className="jr-today-hero">
    <button type="button" onClick={onExplore} aria-label={`শিশুর বিকাশ দেখুন, সপ্তাহ ${bn(weeks)}`}
      className="jr-today-art aspect-square overflow-hidden rounded-[28px] border-[6px] border-pro-primary focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-pro-focus">
      <BabyGrowthVisual week={Math.min(41, Math.max(1, weeks))} label="" />
    </button>
    <div className="min-w-0">
      <p className="jr-today-week jr-ink-clay text-[3.4rem]">{bn(weeks)} <small className="text-base text-pro-muted">সপ্তাহ</small> <small className="text-base text-pro-muted">+ {bn(days)} দিন</small></p>
      <dl className="jr-today-facts flex flex-wrap gap-x-8 gap-y-2">
        <div><dt className="text-sm text-pro-muted">ত্রৈমাসিক</dt><dd className="text-[1.05rem] font-semibold">{trimester}</dd></div>
        {daysLeft !== null && <div><dt className="text-sm text-pro-muted">{daysLeft >= 0 ? "বাকি" : "তারিখ পেরিয়েছে"}</dt><dd className="text-[1.05rem] font-semibold">{bn(Math.abs(daysLeft))} দিন</dd></div>}
        <div><dt className="text-sm text-pro-muted">সর্বশেষ ভিজিট</dt><dd className="text-[1.05rem] font-semibold">{lastVisit ?? "লেখা নেই"}</dd></div>
      </dl>
      {topic && <p className="mb-3 text-sm text-pro-muted"><b className="text-pro-text">এই সপ্তাহে প্রায়ই আলোচনা হয়:</b> {topic}</p>}
      <div className="jr-today-actions flex flex-wrap gap-2.5">
        <button type="button" onClick={onExplore} className={`${ui.primary} jr-clay-button`}>শিশুর বিকাশ দেখুন →</button>
        <button type="button" onClick={onAddReading} className={ui.secondary}>+ মাপ লিখুন</button>
        <button type="button" onClick={onAddNote} className={ui.secondary}>উপসর্গ বা নোট</button>
      </div>
      <p className="mt-2.5 text-xs text-pro-muted">শিক্ষামূলক চিত্র, আল্ট্রাসাউন্ড বা আপনার শিশুর সরাসরি ছবি নয় · উৎস: নিজের লেখা সম্ভাব্য তারিখ</p>
    </div>
  </section>;
}

const feelings = [["Good", "ভালো"], ["Calm", "শান্ত"], ["Tired", "ক্লান্ত"], ["Worried", "চিন্তিত"], ["Low", "মন খারাপ"]] as const;

/** A one-tap entry in the owner's private Shusthota diary. */
type FeelingEntry = { feeling: string; date: string; day: string };

export function FeelingRow({ today, entry, onSaved, compact = false }: {
  today: string; compact?: boolean;
  entry: FeelingEntry | null;
  onSaved: (entry: FeelingEntry) => void;
}) {
  const t = useL();
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saved = entry?.day === today ? entry : null;
  // Read back today's mood from the private Shusthota diary so the done state survives reload.
  useEffect(() => {
    if (saved) return;
    const controller = new AbortController();
    void loadDiaryEntries(controller.signal).then(entries => {
      const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" });
      const hit = entries.filter(e => dayFmt.format(new Date(e.occurred_at)) === today)
        .map(e => /^(?:মনের অবস্থা|Feeling): (.+)$/.exec(e.text.trim())?.[1])
        .filter((v): v is string => Boolean(v)).at(-1);
      if (!hit) return;
      const pair = feelings.find(([en, bnLabel]) => en === hit || bnLabel === hit);
      const feeling = pair ? t(pair[0], pair[1]) : hit;
      const date = new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(`${today}T12:00:00+06:00`));
      onSaved({ feeling, date, day: today });
    }).catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);

  async function record(feeling: string) {
    if (pending.current || saved?.feeling === feeling) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const now = new Date();
      await saveDiaryEntry(t(`Feeling: ${feeling}`, `মনের অবস্থা: ${feeling}`), now.toISOString());
      const date = new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(now);
      onSaved({ feeling, date, day: today });
    } catch (cause) {
      const copy = shusthotaErrorCopy(cause, "save");
      setError(t(copy.en, copy.bn));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  if (compact) return <div className="moods" role="group" aria-label={t("Mood", "মন কেমন")}>
    {feelings.map(([en, bnLabel]) => { const feeling = t(en, bnLabel);
      return <button key={en} type="button" aria-disabled={saving || undefined} aria-pressed={saved?.feeling === feeling} onClick={() => void record(feeling)}>{feeling}</button>; })}
    <span role="status" className="small">{saving ? t("Saving…", "সংরক্ষণ হচ্ছে…") : saved ? t(`Saved in Shusthota · ${saved.date}`, `সুস্থতায় রাখা হয়েছে · ${saved.date}`) : ""}</span>
    {error && <span role="alert" className="small">{error}</span>}
  </div>;
  return <section aria-labelledby="feel-title" className="grid gap-2">
    <h2 id="feel-title" className="text-xl font-semibold">{t("How are you feeling?", "এখন কেমন লাগছে?")}</h2>
    <p className="text-sm text-pro-muted">{t("Your feeling stays private in Shusthota. It is never sent to anyone.", "মনের অবস্থা সুস্থতায় ব্যক্তিগতভাবে থাকে। কাউকে পাঠানো হয় না।")}</p>
    <ul className="jr-feelings flex flex-wrap gap-2">{feelings.map(([en, bnLabel]) => {
      const feeling = t(en, bnLabel);
      return <li key={en}><button type="button" aria-disabled={saving || undefined} aria-pressed={saved?.feeling === feeling}
        onClick={() => void record(feeling)} className="min-h-11 rounded-full border border-pro-border bg-pro-elevated px-4 hover:border-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{feeling}</button></li>;
    })}</ul>
    <div role="status">
      {saving ? t("Saving…", "সংরক্ষণ হচ্ছে…") : saved && <p className="rounded-field bg-pro-success-soft p-3 text-pro-success">{t(`“${saved.feeling}” saved in Shusthota · ${saved.date}`, `“${saved.feeling}” সুস্থতায় রাখা হয়েছে · ${saved.date}`)}</p>}
    </div>
    {error && <p role="alert" className="text-pro-danger">{error}</p>}
  </section>;
}
