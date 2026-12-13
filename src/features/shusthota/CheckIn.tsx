"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MicButton } from "./voice/MicButton";
import { useLanguage } from "@/i18n/use-language";
import type { FoodStage } from "./nutrition";
import { saveWellnessEntry, shusthotaErrorCopy } from "./api";
import { bdDigits } from "./V6Ui";

/** v6 check-in: four drawn faces, a sentence reply, and an optional "+ Energy, activity and rest" reveal. Keeps the existing save contract. */
type Mood = "comfortable" | "mixed" | "difficult" | "prefer_not_to_say";
type Energy = "low" | "medium" | "high" | "prefer_not_to_say";
type Activity = "walking" | "assisted" | "seated" | "resting" | "other" | "none";
type Words = { en: string; bn: string };

const eyes = <><circle cx="22" cy="26" r="2.6" fill="currentColor" /><circle cx="42" cy="26" r="2.6" fill="currentColor" /></>;
const faces: { value: Mood; color: string; label: Words; reply: Words; mouth: React.ReactNode }[] = [
  { value: "comfortable", color: "#f6dca5", label: { en: "Comfortable", bn: "স্বস্তিতে" }, mouth: <><path d="M20 38q12 11 24 0" /><path d="M15 33h3M46 33h3" stroke="#e7a0a0" strokeWidth="3" /></>,
    reply: { en: "Lovely. If you like, notice one small thing you appreciate right now.", bn: "ইচ্ছা হলে, এই মুহূর্তে ভালো লাগা ছোট্ট একটি বিষয় খেয়াল করুন।" } },
  { value: "mixed", color: "#cfe3ee", label: { en: "Mixed", bn: "মিশ্র" }, mouth: <path d="M21 41q5-4 11 0t11 0" />,
    reply: { en: "More than one feeling can be here at once. That is all right.", bn: "একই সঙ্গে একাধিক অনুভূতি থাকা স্বাভাবিক।" } },
  { value: "difficult", color: "#e3d4ee", label: { en: "Difficult", bn: "কঠিন" }, mouth: <><path d="M21 44q11-9 22 0" /><path d="M19 20l6 3M45 20l-6 3" /></>,
    reply: { en: "You do not have to solve everything right now.", bn: "এখনই সবকিছুর সমাধান করতে হবে না।" } },
  { value: "prefer_not_to_say", color: "#e6e8e3", label: { en: "Rather not say", bn: "বলতে চাই না" }, mouth: <path d="M22 41h20" strokeDasharray="3 4" />,
    reply: { en: "That is fine. Nothing else is needed.", bn: "ঠিক আছে। আর কিছু দরকার নেই।" } },
];
const energyBars: { value: Exclude<Energy, "prefer_not_to_say">; label: Words }[] = [
  { value: "low", label: { en: "Low", bn: "কম" } },
  { value: "medium", label: { en: "Medium", bn: "মাঝারি" } },
  { value: "high", label: { en: "High", bn: "বেশি" } },
];
const activities: { value: Activity; label: Words }[] = [
  { value: "walking", label: { en: "Walking", bn: "হাঁটা" } },
  { value: "seated", label: { en: "Seated or wheelchair", bn: "বসে বা হুইলচেয়ারে" } },
  { value: "assisted", label: { en: "Assisted", bn: "সহায়তা নিয়ে" } },
  { value: "resting", label: { en: "Resting", bn: "বিশ্রাম" } },
  { value: "other", label: { en: "Other", bn: "অন্য কিছু" } },
  { value: "none", label: { en: "None", bn: "কোনোটিই নয়" } },
];
// The stored activity note keeps the wording the existing saved entries use, in both languages.
const storedActivity: Record<Activity, string> = {
  walking: "Walking (হাঁটা)", assisted: "Assisted activity (সহায়তা নিয়ে কাজকর্ম)",
  seated: "Seated or wheelchair-friendly activity (বসে বা হুইলচেয়ার ব্যবহার করে করা যায় এমন কাজ)",
  resting: "Resting (বিশ্রাম)", other: "Other (অন্য কিছু)", none: "None (কোনোটিই নয়)",
};

type Sleep = { minutes: number; date: string } | null;

export function CheckIn({ stage, onSaved, onMood, recordedMood }: { stage: FoodStage; onSaved?: () => void; onMood?: (mood: Mood | null) => void; recordedMood?: string | null }) {
  const { language, t } = useLanguage();
  const id = useId();
  const submitting = useRef(false);
  const [mood, setMoodState] = useState<Mood | null>(null);
  const [energy, setEnergy] = useState<Energy | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [rest, setRest] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error" | "hint"; text: string } | null>(null);
  const [sleep, setSleep] = useState<Sleep>(null);

  // Sleep from Google Health, only if she connected it in Jibonrekha. It is shown as information; nothing is written from it.
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/google-health/wellbeing?days=7", { cache: "no-store", signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then((body: { days?: { date: string; minutes: number }[] } | null) => {
        const latest = body?.days?.[0];
        if (latest) setSleep({ minutes: latest.minutes, date: latest.date });
      })
      .catch(() => { /* not connected or signed out: the line simply does not show */ });
    return () => controller.abort();
  }, []);

  const setMood = (next: Mood | null) => { setMoodState(next); onMood?.(next); };
  const hasAnswers = Boolean(mood || energy || activity || rest.trim());
  const face = faces.find(item => item.value === mood);
  const energyLabel = energyBars.find(item => item.value === energy)?.label;
  const activityLabel = activities.find(item => item.value === activity)?.label;
  const hours = sleep ? Math.floor(sleep.minutes / 60) : 0;

  function clear() {
    setMood(null); setEnergy(null); setActivity(null); setRest(""); setSaved(false); setMessage(null);
  }
  async function save() {
    if (saving || submitting.current || saved) return;
    if (!hasAnswers) { setMessage({ kind: "hint", text: t({ en: "Tap a face first, or write a note.", bn: "আগে একটি মুখ বেছে নিন, অথবা একটি নোট লিখুন।" }) }); return; }
    submitting.current = true;
    setSaving(true);
    setMessage(null);
    try {
      await saveWellnessEntry({ mood, energy, activityNote: activity ? storedActivity[activity] : null, restNote: rest.trim() || null });
      setSaved(true);
      setMessage({ kind: "ok", text: t({ en: "Saved. The server confirmed this test entry.", bn: "সংরক্ষিত। সার্ভার এই পরীক্ষামূলক এন্ট্রি নিশ্চিত করেছে।" }) });
      onSaved?.();
    } catch (error) {
      setMessage({ kind: "error", text: t(shusthotaErrorCopy(error, "save")) });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  const w = (words: Words) => t(words);

  return (
    <section className="focus" id="checkin" aria-labelledby={`${id}-t`} lang={language}>
      <div className="hello">
        <div>
          <h2 id={`${id}-t`}>{t({ en: "How are you feeling today?", bn: "আজ আপনার কেমন লাগছে?" })}</h2>
          <p className="sm mu" style={{ marginTop: 4 }}>{t({ en: "Tap one. There is no right answer, and that is enough for today.", bn: "একটি বেছে নিন। সঠিক বা ভুল উত্তর নেই, আজকের জন্য এটুকুই যথেষ্ট।" })}</p>
        </div>
        <span className="tag" aria-live="polite">{saved ? t({ en: "Saved", bn: "সংরক্ষিত" }) : recordedMood && mood === null ? t({ en: "Check-in recorded today", bn: "আজকের অনুভূতি রাখা আছে" }) : t({ en: "Not saved yet", bn: "এখনও সংরক্ষিত হয়নি" })}</span>
      </div>
      <div className="faces" role="group" aria-label={t({ en: "How you feel", bn: "আপনার অনুভূতি" })}>
        {faces.map(item => (
          <button key={item.value} type="button" className="face" aria-pressed={mood === item.value} disabled={saved}
            style={{ "--fc": item.color } as React.CSSProperties}
            onClick={() => setMood(mood === item.value ? null : item.value)}>
            <span className="blob"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true" style={{ color: "var(--tx)" }}>{eyes}{item.mouth}</svg></span>
            {w(item.label)}
          </button>
        ))}
      </div>
      <p className="said" aria-live="polite">
        {face && <>
          {t({ en: "Today you feel ", bn: "আজ আপনি অনুভব করছেন " })}<span className="w">{w(face.label).toLowerCase()}</span>
          {energyLabel && <>{t({ en: ", energy ", bn: ", শক্তি " })}<span className="w">{w(energyLabel).toLowerCase()}</span></>}
          {activityLabel && <>, <span className="w">{w(activityLabel).toLowerCase()}</span></>}
          {". "}{w(face.reply)}
          {mood === "difficult" && <><br /><a href="#calm">{t({ en: "Take five calm minutes", bn: "পাঁচ মিনিট শান্ত হয়ে বসুন" })}</a> · <a href="#help">{t({ en: "Someone to talk to", bn: "কারো সাথে কথা বলুন" })}</a></>}
          {energy === "low" && <> <a href="#calm">{t({ en: "Body rest guide →", bn: "শরীরের বিশ্রাম →" })}</a></>}
        </>}
      </p>
      {open && (
        <div className="ext" id="ext">
          <div>
            <h3>{t({ en: "Energy", bn: "শক্তি" })}</h3>
            <div className="batt" role="group" aria-label={t({ en: "Energy", bn: "শক্তি" })}>
              {energyBars.map((bar, index) => {
                const reached = energy !== null && energy !== "prefer_not_to_say" && energyBars.findIndex(item => item.value === energy) >= index;
                return <button key={bar.value} type="button" className={`lvl${reached ? " on" : ""}`} disabled={saved} aria-pressed={energy === bar.value}
                  onClick={() => setEnergy(energy === bar.value ? null : bar.value)}><i style={{ height: 16 + index * 12 }} aria-hidden="true" /><span>{w(bar.label)}</span></button>;
              })}
            </div>
                        <button type="button" className="link plain sm" aria-pressed={energy === "prefer_not_to_say"} disabled={saved} onClick={() => setEnergy(energy === "prefer_not_to_say" ? null : "prefer_not_to_say")}>{t({ en: "Prefer not to say", bn: "বলতে চাই না" })}</button>
          </div>
          <div>
            <h3>{t({ en: "Activity today", bn: "আজকের কাজকর্ম" })}</h3>
            <div className="chips" role="group" aria-label={t({ en: "Activity today", bn: "আজকের কাজকর্ম" })}>
              {activities.map(item => <button key={item.value} type="button" className="chip" disabled={saved} aria-pressed={activity === item.value} onClick={() => setActivity(activity === item.value ? null : item.value)}>{w(item.label)}</button>)}
            </div>
          </div>
          <div>
            <h3>{t({ en: "Rest", bn: "বিশ্রাম" })}</h3>
            {stage === "after_birth" && <p className="device"><span className="src"><b>{t({ en: "Recovery", bn: "সুস্থ হয়ে ওঠা" })}</b> · Jibonrekha</span><br />{t({ en: "Body symptoms after birth go in your ", bn: "প্রসবের পরের শারীরিক লক্ষণ লিখুন আপনার " })}<a href="/app/jibonrekha">{t({ en: "recovery notes", bn: "রিকভারি নোটে" })}</a>{t({ en: ", not here.", bn: ", এখানে নয়।" })}</p>}
            {sleep && <p className="device"><span className="src"><b>Google Health</b> · via Jibonrekha</span><br />{t({ en: "Sleep last night ", bn: "গত রাতের ঘুম " })}<b>{bdDigits(hours, language)} {t({ en: "h", bn: "ঘ" })} {bdDigits(sleep.minutes % 60, language)} {t({ en: "m", bn: "মি" })}</b></p>}
            <textarea className="restnote" value={rest} maxLength={1000} rows={2} disabled={saved} onChange={event => setRest(event.target.value)}
              aria-label={t({ en: "A note about rest", bn: "বিশ্রাম নিয়ে একটি নোট" })} placeholder={t({ en: "A note about rest, in your words", bn: "নিজের কথায় বিশ্রাম নিয়ে একটি নোট" })} data-voice-target="shusthota" />
            <p className="xs mu">{rest.length.toLocaleString(language === "bn" ? "bn-BD" : "en")} / {(1000).toLocaleString(language === "bn" ? "bn-BD" : "en")} · {t({ en: "a note, not sleep tracking", bn: "এটি নোট, ঘুমের ট্র্যাকিং নয়" })}</p>
            {!saved && <MicButton onText={words => setRest(current => (current ? current + " " + words : words).slice(0, 1000))} />}
          </div>
        </div>
      )}
      <div className="row" style={{ marginTop: 18 }}>
        <button type="button" className="btn p" onClick={() => void save()} disabled={saving || saved}>{saving ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" }) : t({ en: "Save how I feel", bn: "আমার অনুভূতি সংরক্ষণ করুন" })}</button>
        <button type="button" className="link plain" aria-expanded={open} aria-controls="ext" onClick={() => setOpen(value => !value)}>{open ? t({ en: "− Fewer questions", bn: "− কম প্রশ্ন" }) : t({ en: "+ Energy, activity and rest", bn: "+ শক্তি, কাজকর্ম ও বিশ্রাম" })}</button>
        <button type="button" className="link plain" style={{ color: "var(--mu)" }} onClick={clear}>{t({ en: "Clear answers", bn: "উত্তর মুছে দিন" })}</button>
      </div>
      <p className="sm" role={message?.kind === "error" ? "alert" : "status"} style={{ marginTop: 8, color: message?.kind === "error" ? "var(--warn)" : undefined }}>
        {message?.text}{message?.kind === "ok" && <> <a href="#history">{t({ en: "Find it in Looking back", bn: "দেখুন ‘পেছনে ফিরে দেখা’ অংশে" })}</a>.</>}
      </p>
      <p className="sm" style={{ marginTop: 6 }}>{t({ en: "Need a pause? ", bn: "একটু থামতে চান? " })}<a href="#calm">{t({ en: "Take a quiet moment", bn: "একটু শান্ত সময় নিন" })}</a></p>
    </section>
  );
}
