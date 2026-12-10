"use client";

import { Home, Moon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { EMPTY_WATCH, readWatch, saveWatch, subscribeWatch } from "@/features/shonket/first-24h";
import { needQuestions, type PothNeed } from "./poth-intent";
import styles from "./poth.module.css";

// Poth final edition: what we don't know yet (V4), ask before the night comes (V1), and
// "where I'll give birth" (M-W) shared with Shonket's First 24 Hours plan. All on this device.
type Place = { id: string; name: string; area?: string | null; district?: string | null; phone?: string | null; hours?: string | null; reviewedOn?: string | null; accessibility: Record<string, string> };
type Notes = Record<string, Partial<Record<PothNeed, { answer: string; on: string }>>>;
const NOTES_KEY = "prohor-poth-call-notes-v1";
const asked: PothNeed[] = ["night", "caesarean", "blood", "newborn"];

const accessWords: Record<string, { en: string; bn: string }> = {
  wheelchair: { en: "wheelchair entry", bn: "হুইলচেয়ার প্রবেশ" },
  accessibleToilet: { en: "accessible toilet", bn: "প্রবেশগম্য টয়লেট" },
  hearingLoop: { en: "hearing loop", bn: "হিয়ারিং লুপ" },
};

/** Facts the directory does not hold for this place; each one is something to ask, never a "no". */
export function unknownFacts(place: Place, verified: (key: string) => boolean) {
  const facts: { en: string; bn: string }[] = [];
  if (!place.area) facts.push({ en: "address", bn: "ঠিকানা" });
  if (!place.district) facts.push({ en: "district", bn: "জেলা" });
  if (!place.phone) facts.push({ en: "phone number", bn: "ফোন নম্বর" });
  if (!place.hours) facts.push({ en: "opening hours", bn: "খোলার সময়" });
  if (!place.reviewedOn) facts.push({ en: "when the source was checked", bn: "উৎস কবে দেখা হয়েছে" });
  for (const [key, value] of Object.entries(place.accessibility)) if (value === "unknown" && !verified(key)) facts.push(accessWords[key] ?? { en: key, bn: key });
  return facts;
}

function readNotes(): Notes {
  try { const v: unknown = JSON.parse(localStorage.getItem(NOTES_KEY) ?? "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v as Notes : {}; } catch { return {}; }
}

export function PothBirthReady({ place, bn, verified }: { place: Place; bn: boolean; verified: (key: string) => boolean }) {
  const t = (en: string, bangla: string) => (bn ? bangla : en);
  const id = useId();
  const watch = useSyncExternalStore(subscribeWatch, readWatch, () => EMPTY_WATCH);
  const [notes, setNotes] = useState<Notes>({});
  const [status, setStatus] = useState("");
  useEffect(() => { void Promise.resolve().then(() => setNotes(readNotes())); }, []);
  const unknown = unknownFacts(place, verified);
  const mine = notes[place.id] ?? {};
  const chosen = watch.facilityName === place.name;
  const note = (need: PothNeed, answer: string) => {
    const next: Notes = { ...notes, [place.id]: { ...mine, [need]: { answer: answer.slice(0, 200), on: new Date().toISOString().slice(0, 10) } } };
    if (!answer.trim()) delete next[place.id]![need];
    setNotes(next);
    try { localStorage.setItem(NOTES_KEY, JSON.stringify(next)); } catch { setStatus(t("Could not save on this device.", "এই ডিভাইসে রাখা গেল না।")); }
  };
  return (
    <div className={`grid gap-3 ${styles.birthReady}`} data-birth-ready>
      <p data-unknown-count={unknown.length}>
        {unknown.length
          ? t(`We don't know ${unknown.length} things about this place yet: ${unknown.map((f) => f.en).join(", ")}. Call to ask.`, `এই কেন্দ্রের ${unknown.length.toLocaleString("bn-BD")}টি তথ্য আমরা এখনো জানি না: ${unknown.map((f) => f.bn).join(", ")}। ফোন করে জেনে নিন।`)
          : t("The directory holds every basic fact for this place. Still confirm before you travel.", "এই কেন্দ্রের মূল তথ্যগুলো আছে। তবুও যাওয়ার আগে নিশ্চিত হয়ে নিন।")}
      </p>
      <fieldset className="grid gap-2">
        <legend className="flex items-center gap-2 font-semibold"><Moon size={16} aria-hidden="true" />{t("Ask before the night comes", "রাতের আগেই জেনে নিন")}</legend>
        {asked.map((need) => (
          <label key={need} className="grid gap-1">
            <span>{t(needQuestions[need].en, needQuestions[need].bn)}</span>
            <input className="min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3" id={`${id}-${need}`} maxLength={200} defaultValue={mine[need]?.answer ?? ""} key={`${place.id}-${need}-${mine[need]?.on ?? ""}`} onBlur={(e) => note(need, e.target.value)} placeholder={t("What they told you", "তাঁরা যা বললেন")} />
            {mine[need] && <span className="text-sm text-pro-muted" data-told-on>{t(`Told by phone on ${mine[need]!.on}`, `ফোনে জানা, ${mine[need]!.on}`)}</span>}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={chosen} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-pro-control-border bg-pro-elevated px-4 font-semibold text-pro-primary"
          onClick={() => { saveWatch({ ...watch, facilityName: chosen ? undefined : place.name }); setStatus(chosen ? t("Removed as your birth place.", "প্রসবের জায়গা থেকে সরানো হয়েছে।") : t("Saved as where you'll give birth. It shows on the First 24 Hours screen.", "প্রসবের জায়গা হিসেবে রাখা হলো। প্রথম ২৪ ঘণ্টার পাতায় দেখা যাবে।")); }}>
          <Home size={16} aria-hidden="true" />{chosen ? t("Where I'll give birth ✓", "এখানেই প্রসব ✓") : t("Where I'll give birth", "এখানেই প্রসব")}
        </button>
        <Link href="/safety/first-24-hours" className="inline-flex min-h-11 items-center font-semibold text-pro-primary underline">{t("Transport and blood donors", "যাতায়াত ও রক্তদাতা")}</Link>
      </div>
      <p role="status" className="text-sm">{status}</p>
    </div>
  );
}
