"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Check, Volume2 } from "lucide-react";
import { Baby, Gauge, Smile } from "./PrototypeIcons";
import { ReadAloudButton } from "@/features/adapt";
import { saveDiaryEntry, shusthotaErrorCopy } from "@/features/shusthota/api";
import { BabyStage } from "./BabyStage";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";

type TodayHeroProps = {
  weeks: number;
  pressure: string | null;
  topic: string | null;
  onExplore: () => void;
  onAddReading: () => void;
  onAddNote: () => void;
  feeling: ReactNode;
  children: ReactNode;
};

export function TodayHero({ weeks, pressure, topic, onExplore, onAddReading, onAddNote, feeling, children }: TodayHeroProps) {
  const t = useL();
  return <div className="jr-v4-today jr-today-premium" lang={t("en", "bn")}>
      <section aria-labelledby="jr-today-tasks" className="grid min-w-0 gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="jr-today-tasks">{t("Today’s check-in", "আজকের খোঁজ")}</h2></div>
        <div className="jr-action-row">
          <span className="jr-row-icon">{pressure ? <Check size={20} aria-hidden="true" /> : <Gauge size={20} aria-hidden="true" />}</span>
          <span><b>{t("Blood pressure", "রক্তচাপ")}</b><small>{pressure ?? t("Use the two numbers on your monitor.", "মেশিনে দেখানো দুটি মান লিখুন।")}</small></span>
          {pressure ? <span className={ui.tag}>{t("Saved", "সংরক্ষিত")}</span> : <button type="button" onClick={onAddReading} className={ui.primary} aria-label={t("Add blood pressure", "+ মাপ লিখুন")}>{t("Add", "লিখুন")}</button>}
        </div>
        {feeling}
        {topic && <div className="jr-action-row jr-weekly-audio">
          <span className="jr-row-icon"><Volume2 size={20} aria-hidden="true" /></span>
          <div><b>{t("Listen to this week’s topic", "এই সপ্তাহের কথা শুনুন")}</b><small>{topic}</small></div>
          <ReadAloudButton compact text={topic} language={t.bn ? "bn" : "en"} label={t("Listen", "শুনুন")} />
        </div>}
      </section>
    <BabyStage compact week={weeks} action={<button type="button" onClick={onExplore} className="jr-stage-primary"><Baby size={19} aria-hidden="true" />{t("Explore baby growth", "শিশুর বৃদ্ধি দেখুন")}</button>} />
    <div className="grid min-w-0 gap-6">
      {children}
      <button type="button" onClick={onAddNote} className={`${ui.link} w-fit`}>{t("Write a note", "নোট লিখুন")}</button>
    </div>
  </div>;
}

const feelings = [["Good", "ভালো"], ["Calm", "শান্ত"], ["Tired", "ক্লান্ত"], ["Worried", "চিন্তিত"], ["Low", "মন খারাপ"]] as const;

/** A one-tap entry in the owner's private Shusthota diary. */
type FeelingEntry = { feeling: string; date: string; day: string };

export function FeelingRow({ today, entry, onSaved }: {
  today: string;
  entry: FeelingEntry | null;
  onSaved: (entry: FeelingEntry) => void;
}) {
  const t = useL();
  const feelTitleId = useId();
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saved = entry?.day === today ? entry : null;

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

  return <section aria-labelledby={feelTitleId} className="jr-feeling-card grid gap-2">
    <div className="flex items-center gap-3">
      <span className="jr-row-icon shrink-0"><Smile size={20} aria-hidden="true" /></span>
      <div>
        <h2 id={feelTitleId} className="font-semibold">{t("How are you feeling?", "মন কেমন আছে?")}</h2>
        <p className="text-sm text-pro-muted">{t("Choose one. It stays private.", "একটা বেছে নিন। কাউকে পাঠানো হয় না।")}</p>
      </div>
    </div>
    <ul className="jr-feelings flex flex-wrap gap-2">{feelings.map(([en, bnLabel]) => {
      const feeling = t(en, bnLabel);
      return <li key={en}><button type="button" aria-disabled={saving || undefined} aria-pressed={saved?.feeling === feeling}
        onClick={() => void record(feeling)} className="min-h-11 rounded-full border border-pro-border bg-pro-bg px-4 font-semibold hover:border-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{feeling}</button></li>;
    })}</ul>
    <div role="status">
      {saving ? t("Saving…", "সংরক্ষণ হচ্ছে…") : saved && <p className="rounded-field bg-pro-success-soft p-3 text-pro-success">{t(`“${saved.feeling}” saved in Shusthota · ${saved.date}`, `“${saved.feeling}” সুস্থতায় রাখা হয়েছে · ${saved.date}`)}</p>}
    </div>
    {error && <p role="alert" className="text-pro-danger">{error}</p>}
  </section>;
}
