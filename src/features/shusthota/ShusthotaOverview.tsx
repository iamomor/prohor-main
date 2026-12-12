"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { CalmSupport } from "./CalmSupport";
import { CheckIn } from "./CheckIn";
import { DiaryPage } from "./DiaryPage";
import { FoodMovement } from "./FoodMovement";
import { LookingBack } from "./LookingBack";
import { ShareSupport } from "./ShareSupport";
import { ShusthotaRail } from "./ShusthotaRail";
import { GroupHeading, StatusLabel } from "./V6Ui";
import { WaterHabits } from "./WaterHabits";
import { OutsideToday, type OutsideSummary } from "./weather/OutsideToday";
import { useLifeStage } from "./useLifeStage";
import "./shusthota-v6.css";

/** Shusthota page (v6 design): check-in, water, outside, diary, looking back, calm, food and movement, sharing. Manual paths always work; AI parts are labelled demos. */
const stageLabel = {
  before_pregnancy: { en: "Before pregnancy", bn: "গর্ভধারণের আগে" },
  pregnancy: { en: "During pregnancy", bn: "গর্ভকালে" },
  after_birth: { en: "After birth", bn: "সন্তান জন্মের পরে" },
} as const;
const moodWords: Record<string, { en: string; bn: string }> = {
  comfortable: { en: "Comfortable", bn: "স্বস্তিতে" }, mixed: { en: "Mixed", bn: "মিশ্র" },
  difficult: { en: "Difficult", bn: "কঠিন" }, prefer_not_to_say: { en: "Prefer not to say", bn: "বলতে চাই না" },
};

export function ShusthotaOverview() {
  const { language, t } = useLanguage();
  const stage = useLifeStage();
  const [revision, setRevision] = useState(0);
  const [mood, setMood] = useState<string | null>(null);
  const [water, setWater] = useState({ ml: 0, done: 0, total: 0 });
  const [outside, setOutside] = useState<OutsideSummary | null>(null);
  const [shares, setShares] = useState(0);
  const bump = useCallback(() => setRevision(value => value + 1), []);
  const moodText = mood && moodWords[mood] ? t(moodWords[mood]) : null;

  return (
    <div className="sv6" lang={language}>
      <header className="hello">
        <div>
          <p className="src">{t({ en: "Wellbeing & diary · Shusthota", bn: "সুস্থতা ও ডায়েরি · Shusthota" })}</p>
          <h1>{t({ en: "A little care for yourself", bn: "নিজের জন্য একটু যত্ন" })}</h1>
          <p className="mu">{t({ en: "A quiet place to notice how today feels. Take what is useful, leave the rest.", bn: "আজ কেমন লাগছে তা খেয়াল করার একটি শান্ত জায়গা। যেটুকু কাজের, নিন; বাকিটা থাক।" })}</p>
        </div>
      </header>
      <p className="ctx" aria-label={t({ en: "Context", bn: "প্রেক্ষাপট" })}>
        <Link href="/app/jibonrekha"><span>{t({ en: "Stage ", bn: "ধাপ " })}</span><b>{t(stageLabel[stage.stage])}{stage.week ? ` · ${t({ en: "week", bn: "সপ্তাহ" })} ${stage.week}` : ""}</b></Link>
        {outside && outside.feels !== null && <a href="#outside"><span>{outside.district} </span><b>{outside.feels}°{outside.aqi !== null ? ` · ${t({ en: "air index", bn: "বায়ুমান" })} ${outside.aqi}` : ""}</b></a>}
        <span><StatusLabel kind="limited">{t({ en: "Test records only", bn: "শুধু পরীক্ষামূলক রেকর্ড" })}</StatusLabel></span>
      </p>
      <div className="body">
        <main>
          <GroupHeading title={t({ en: "Today", bn: "আজ" })} hint={t({ en: "check in, water, outside, a page for yourself", bn: "খোঁজখবর, পানি, বাইরের অবস্থা, নিজের জন্য একটি পাতা" })} />
          <CheckIn stage={stage.stage} onSaved={bump} onMood={next => setMood(next)} />
          <WaterHabits onSaved={bump} onToday={setWater}><OutsideToday onSummary={setOutside} /></WaterHabits>
          <DiaryPage />
          <GroupHeading title={t({ en: "My reflections", bn: "আমার প্রতিফলন" })} hint={t({ en: "your history and an optional reflection", bn: "আপনার ইতিহাস ও ঐচ্ছিক প্রতিফলন" })} />
          <LookingBack refreshVersion={revision} />
          <GroupHeading title={t({ en: "Calm and support", bn: "শান্ত থাকা ও সহায়তা" })} hint={t({ en: "quiet guides and reviewed information", bn: "শান্ত গাইড ও যাচাই করা তথ্য" })} />
          <CalmSupport onCount={bump} />
          <FoodMovement stage={stage.stage} fromRecords={stage.fromRecords} onSaved={bump} />
          <GroupHeading title={t({ en: "Preferences and privacy", bn: "পছন্দ ও গোপনীয়তা" })} hint={t({ en: "sharing and reminders", bn: "শেয়ার ও রিমাইন্ডার" })} />
          <ShareSupport onShares={setShares} />
          <p className="xs mu" style={{ marginTop: 28 }}>{t({ en: "Your diary is never sent to AI, Barta or providers. Control every AI feature in ", bn: "আপনার ডায়েরি কখনো এআই, বার্তা বা সেবাদাতার কাছে যায় না। সব এআই সুবিধা নিয়ন্ত্রণ করুন " })}<Link href="/app/account#ai">{t({ en: "Settings › AI and privacy", bn: "সেটিংস › এআই ও গোপনীয়তা" })}</Link>.</p>
        </main>
        <ShusthotaRail today={{ mood: moodText, ml: water.ml, done: water.done, total: water.total, shares, week: stage.week }} hot={mood === "difficult"} />
      </div>
    </div>
  );
}
