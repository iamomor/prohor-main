"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { ArrowUpRight, Soup } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { stageOn } from "@/features/jibonrekha/life-stage";
import { deriveStageOn } from "@/features/jibonrekha/motherhood-stage";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { fieldClass, SectionHeader } from "./ShusthotaUi";
import { foodFor, type FoodStage } from "./nutrition";

const stageLabel: Record<FoodStage, { en: string; bn: string }> = {
  before_pregnancy: { en: "Before pregnancy", bn: "গর্ভধারণের আগে" },
  pregnancy: { en: "During pregnancy", bn: "গর্ভকালে" },
  after_birth: { en: "After birth", bn: "সন্তান জন্মের পরে" },
};

/**
 * Reviewed food information for her life stage. The stage comes from her own Jibonrekha dates when she is signed in,
 * and she can change it here; the choice is not saved and changes nothing in her records.
 */
export function FoodForYourStage() {
  const { language, t } = useLanguage();
  const id = useId();
  const [fromRecords, setFromRecords] = useState<FoodStage | null>(null);
  const [chosen, setChosen] = useState<FoodStage | null>(null);
  useEffect(() => {
    let active = true;
    void fetch("/api/jibonrekha", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then((body: { pregnancies?: { id: string; estimated_due_date: string | null; last_menstrual_period_date: string | null }[]; babies?: { id: string; pregnancy_id: string | null; birth_date: string | null }[] } | null) => {
        if (!active || !body?.pregnancies || !body.babies) return;
        // Same derivation as the dashboard: a recorded birth is after_birth
        // even beside an older/demo pregnancy record covering today.
        const today = localDateIn(Date.now());
        const derived = deriveStageOn(today, { pregnancies: body.pregnancies, babies: body.babies }).stage;
        setFromRecords(
          derived === "postpartum_recovery" || derived === "early_motherhood" ? "after_birth"
            : derived ? "pregnancy"
              : stageOn(today, { pregnancies: body.pregnancies, babies: body.babies }).stage,
        );
      })
      .catch(() => { /* signed out or unavailable: she chooses */ });
    return () => { active = false; };
  }, []);
  const stage = chosen ?? fromRecords ?? "pregnancy";
  const items = foodFor(stage, language === "bn" ? "bn" : "en");

  return <section aria-labelledby={`${id}-title`} className="grid gap-5 rounded-hero border border-pro-border bg-pro-surface p-5 sm:p-7">
    <SectionHeader id={`${id}-title`} Icon={Soup}
      title={t({ en: "Food for your stage", bn: "আপনার সময়ের খাবার" })}
      lead={t({ en: "Reviewed information with its source. It is general education, not a diet plan for you.", bn: "উৎসসহ যাচাই করা তথ্য। এটি সাধারণ শিক্ষা, আপনার জন্য খাদ্য-পরিকল্পনা নয়।" })}
      badge={<label className="grid min-w-0 gap-1 sm:w-56">
        <span className="font-medium">{t({ en: "Stage", bn: "সময়" })}</span>
        <select className={fieldClass} value={stage} onChange={event => setChosen(event.target.value as FoodStage)}>
          {(Object.keys(stageLabel) as FoodStage[]).map(key => <option key={key} value={key}>{t(stageLabel[key])}</option>)}
        </select>
      </label>} />
    <p className="pro-muted text-sm">{chosen === null && fromRecords
      ? t({ en: "Stage taken from your Jibonrekha dates. You can change it here; this does not change your records.", bn: "সময়টি আপনার জীবনরেখার তারিখ থেকে নেওয়া। এখানে বদলাতে পারেন; এতে আপনার নথি বদলাবে না।" })
      : t({ en: "Choose the stage that fits you. Nothing is saved.", bn: "আপনার সাথে মেলে এমন সময় বেছে নিন। কিছু সংরক্ষণ হয় না।" })}</p>
    {items.length ? <ul className="grid gap-3">
      {items.map(item => <li key={item.topic}>
        <details className="rounded-card border border-pro-border bg-pro-elevated">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">{item.question}</summary>
          <div className="grid gap-3 border-t border-pro-border p-4">
            <p className="max-w-prose leading-relaxed">{item.text}</p>
            <p className="pro-muted text-sm">{t({ en: "Source", bn: "উৎস" })}: <a className="underline" href={item.url}>{item.publisher}, {item.title}</a>{item.page !== null && `, ${t({ en: "page", bn: "পৃষ্ঠা" })} ${item.page.toLocaleString(language === "bn" ? "bn-BD" : "en")}`}
              {item.reviewDue && <> · {t({ en: "Review due", bn: "পুনর্বিবেচনার তারিখ" })} <time dateTime={item.reviewDue}>{item.reviewDue}</time></>}</p>
            <Link href={item.askHref} className="inline-flex w-fit items-center gap-1 font-semibold text-pro-primary underline">{t({ en: "Ask a follow-up in Barta", bn: "বার্তায় আরও জিজ্ঞাসা করুন" })}<ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
        </details>
      </li>)}
    </ul> : <p className="rounded-card border border-dashed border-pro-border p-4">{t({ en: "PROHOR has no reviewed food information for this stage yet, so none is shown. A health worker can advise you.", bn: "এই সময়ের জন্য প্রহরে এখনও যাচাই করা খাবারের তথ্য নেই, তাই কিছু দেখানো হচ্ছে না। একজন স্বাস্থ্যকর্মী পরামর্শ দিতে পারবেন।" })}</p>}
    {stage === "after_birth" && <p className="pro-muted text-sm">{t({ en: "Reviewed information about your own meals after birth is not available yet; only breastfeeding information is shown.", bn: "জন্মের পরে আপনার নিজের খাবার নিয়ে যাচাই করা তথ্য এখনও নেই; শুধু বুকের দুধ খাওয়ানোর তথ্য দেখানো হচ্ছে।" })}</p>}
  </section>;
}
