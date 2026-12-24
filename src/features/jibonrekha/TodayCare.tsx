"use client";

import { Baby, Check, Mail, MailOpen, PenLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ReadAloudButton } from "@/features/adapt";
import { parseVisitQuestions, readVisitQuestionSnapshot, subscribeToVisitQuestions } from "@/features/shared/visit-questions";
import type { LifeStage } from "@/lib/contracts/context-wallet";
import { fortyDays, visitReadyDue, weeklyLetter } from "./weekly-letter";
import { localDateIn } from "./day-status";
import { useL } from "./use-l";

const card = "rounded-card border border-pro-border bg-pro-surface p-5";
const button = "min-h-11 rounded-pill border border-pro-control-border bg-pro-elevated px-4 py-2 font-semibold text-pro-primary";

type Letter = { id: string; week: number | null; text: string; openOn: string | null; opened: boolean; createdAt: string };
// Demo-namespaced keys; the pre-fix unscoped keys are orphaned, not adopted.
const LETTERS_KEY = "prohor-demo-baby-letters-v1";
const READY_KEY = "prohor-demo-visit-ready-v1";

function readJson<T>(key: string, fallback: T, valid: (v: unknown) => v is T): T {
  try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null"); return valid(v) ? v : fallback; } catch { return fallback; }
}
const isLetters = (v: unknown): v is Letter[] => Array.isArray(v) && v.every((l) => l && typeof l === "object" && typeof (l as Letter).id === "string" && typeof (l as Letter).text === "string");
const isReady = (v: unknown): v is { date: string; ticks: string[] } => Boolean(v && typeof v === "object" && typeof (v as { date?: unknown }).date === "string" && Array.isArray((v as { ticks?: unknown }).ticks));

/** Letters to my baby (V2): private, on this device only, opened only when she chooses. */
function LettersToBaby({ week, today }: { week: number | null; today: string }) {
  const L = useL();
  const [letters, setLetters] = useState<Letter[]>([]);
  const [text, setText] = useState("");
  const [openOn, setOpenOn] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => { void Promise.resolve().then(() => setLetters(readJson(LETTERS_KEY, [], isLetters))); }, []);
  const write = (next: Letter[]) => { try { localStorage.setItem(LETTERS_KEY, JSON.stringify(next)); setLetters(next); return true; } catch { setStatus(L("Could not be kept on this device. The writing is still here.", "এই ডিভাইসে রাখা গেল না। লেখাটি এখানেই আছে।")); return false; } };
  const add = () => {
    const body = text.trim().slice(0, 2000);
    if (!body) { setStatus(L("Write something in the letter.", "চিঠিতে কিছু লিখুন।")); return; }
    if (write([...letters, { id: crypto.randomUUID(), week, text: body, openOn: openOn || null, opened: false, createdAt: new Date().toISOString() }])) { setText(""); setOpenOn(""); setStatus(L("The letter was kept in a sealed envelope. Only on this device.", "চিঠিটি বন্ধ খামে রাখা হলো। শুধু এই ডিভাইসে।")); }
  };
  return (
    <section className={card} aria-labelledby="baby-letters-title" data-baby-letters>
      <h2 id="baby-letters-title" className="flex items-center gap-2 text-xl font-semibold"><PenLine className="size-5 text-pro-primary" aria-hidden="true" />{L("Letters to my baby", "বাবুর জন্য চিঠি")}</h2>
      <p className="mt-1 text-pro-muted">{L("Write today's words to your baby. No one will read it, not even any AI. Nothing is sent.", "আজকের কথা বাবুকে লিখে রাখুন। কেউ পড়বে না, কোনো এআই-ও না। কিছু পাঠানো হয় না।")}</p>
      <label className="mt-3 grid gap-1"><span className="font-semibold">{L("Letter", "চিঠি")}</span>
        <textarea value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} rows={3} className="rounded-field border border-pro-control-border bg-pro-bg p-3" placeholder={L("For example: today while cooking you kicked for the first time.", "যেমন: আজ রান্না করার সময় তুমি প্রথম লাথি দিলে।")} />
      </label>
      <label className="mt-2 grid max-w-xs gap-1"><span className="font-semibold">{L("When to open it (if you wish)", "কবে খুলবেন (চাইলে)")}</span>
        <input type="date" min={today} value={openOn} onChange={(e) => setOpenOn(e.target.value)} className="min-h-11 rounded-field border border-pro-control-border bg-pro-bg px-3" />
      </label>
      <button type="button" onClick={add} className={`${button} mt-3`}>{L("Keep in the envelope", "খামে রাখুন")}</button>
      <p role="status" className="mt-2 text-sm">{status}</p>
      {letters.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {letters.map((l) => (
            <li key={l.id} className="rounded-field border border-pro-border bg-pro-elevated p-3">
              <p className="flex items-center gap-2 font-semibold">{l.opened ? <MailOpen className="size-4" aria-hidden="true" /> : <Mail className="size-4" aria-hidden="true" />}{l.week ? L(`Written at ${l.week} weeks`, `${l.week} সপ্তাহে লেখা`) : L("Written letter", "লেখা চিঠি")}{l.openOn && !l.opened ? L(` · opening day ${l.openOn}`, ` · খোলার দিন ${l.openOn}`) : ""}</p>
              {l.opened ? <p className="mt-1 whitespace-pre-wrap">{l.text}</p> : (
                <button type="button" className="mt-1 min-h-11 font-semibold text-pro-primary underline" onClick={() => write(letters.map((x) => (x.id === l.id ? { ...x, opened: true } : x)))}>
                  {l.openOn && l.openOn > today ? L("Open before the day comes", "দিন আসার আগেই খুলুন") : L("Open the letter", "চিঠি খুলুন")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Today's care cards: weekly letter or the 40-day programme, the visit-ready check, and letters to the baby. */
export function TodayCare({ weeks, nextVisit, asOf, lifeStage }: { weeks: number | null; nextVisit: { date: string; title: string } | null; asOf: string; lifeStage: LifeStage | null }) {
  const L = useL();
  // Demo only: birth tap stays in local state, never writes the real Shonket watch store.
  const [birthAt, setBirthAt] = useState<string | null>(null);
  const questions = parseVisitQuestions(useSyncExternalStore(subscribeToVisitQuestions, readVisitQuestionSnapshot, () => "[]"));
  const [now, setNow] = useState<Date | null>(null);
  const [ticks, setTicks] = useState<string[]>([]);
  const [tapped, setTapped] = useState(false);
  useEffect(() => { void Promise.resolve().then(() => { setNow(new Date()); const saved = readJson(READY_KEY, { date: "", ticks: [] as string[] }, isReady); setTicks(saved.date === nextVisit?.date ? saved.ticks : []); }); }, [nextVisit?.date]);
  const quiet = lifeStage === "after_loss" || lifeStage === "baby_in_hospital";
  const postnatal = now && !quiet ? fortyDays(birthAt, now) : null;
  const letter = !quiet && !postnatal && weeks !== null ? weeklyLetter({ week: weeks, nextVisit, savedQuestion: questions[0] ?? null, asOf, hideSize: false, language: L.bn ? "bn" : "en" }) : null;
  const tick = (id: string) => { const next = ticks.includes(id) ? ticks.filter((t) => t !== id) : [...ticks, id]; setTicks(next); try { localStorage.setItem(READY_KEY, JSON.stringify({ date: nextVisit?.date, ticks: next })); } catch { /* ticks stay for this visit */ } };

  return (
    <>
      {postnatal && (
        <section className={card} aria-labelledby="forty-days-title" data-forty-days>
          <h2 id="forty-days-title" className="flex items-center gap-2 text-xl font-semibold"><Baby className="size-5 text-pro-primary" aria-hidden="true" />{L(`Forty days of care · day ${postnatal.day}`, `চল্লিশ দিনের যত্ন · দিন ${postnatal.dayLabel}`)}</h2>
          <p className="mt-1">{L("First your own recovery, then your baby's care. WHO says to be seen at least four times in the first six weeks after birth:", "আগে আপনার নিজের সেরে ওঠা, তারপর বাবুর যত্ন। ডব্লিউএইচও জন্মের পর প্রথম ছয় সপ্তাহে অন্তত চারবার দেখা করার কথা বলে:")}</p>
          <ol className="mt-3 grid gap-2">
            {postnatal.contacts.map((c) => (
              <li key={c.id} data-contact-state={c.state} className={`rounded-field border p-3 ${c.state === "now" ? "border-pro-primary bg-pro-elevated font-semibold" : "border-pro-border"}`}>
                {L.bn ? c.label : c.labelEn}{c.state === "now" ? L(" · now", " · এখন") : c.state === "past" ? L(" · has passed", " · পার হয়েছে") : ""}
              </li>
            ))}
          </ol>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/app/safety/first-24-hours" className={button}>{L("First 24 hours and danger signs", "প্রথম ২৪ ঘণ্টা ও বিপদচিহ্ন")}</Link>
            <Link href="/safety/information/postpartum" className={button}>{L("Mother's danger signs", "মায়ের বিপদচিহ্ন")}</Link>
          </div>
          {tapped && <button type="button" className={`${button} mt-3`} onClick={() => { setBirthAt(null); setTapped(false); }}>{L("Undo if pressed by mistake", "ভুল করে চাপলে ফিরিয়ে নিন")}</button>}
          <p className="mt-2 text-sm text-pro-muted">{L("Source: WHO recommendations on maternal and newborn care for a positive postnatal experience (2022). Clinician checking still pending.", "সূত্র: WHO recommendations on maternal and newborn care for a positive postnatal experience (2022)। চিকিৎসকের যাচাই বাকি।")}</p>
        </section>
      )}
      {!postnatal && !quiet && (
        <button type="button" className={button} onClick={() => { setBirthAt(new Date().toISOString()); setTapped(true); setNow(new Date()); }}>{L("Baby is here", "শিশু জন্মেছে · Baby is here")}</button>
      )}
      {letter && (
        <section className={card} aria-labelledby="weekly-letter-title" data-weekly-letter>
          <h2 id="weekly-letter-title" className="flex items-center gap-2 text-xl font-semibold"><Mail className="size-5 text-pro-primary" aria-hidden="true" />{L("Apa's letter", "আপার চিঠি")}</h2>
          <div className="mt-2 grid gap-2">{letter.lines.map((line) => <p key={line}>{line}</p>)}</div>
          {letter.savedQuestion && <p className="mt-2">{L("Your saved question:", "আপনার রাখা প্রশ্ন:")} <q>{letter.savedQuestion}</q></p>}
          <div className="mt-3"><ReadAloudButton sensitive text={[...letter.lines, letter.savedQuestion ? L(`Your saved question: ${letter.savedQuestion}`, `আপনার রাখা প্রশ্ন: ${letter.savedQuestion}`) : ""].join(" ")} language={L.bn ? "bn" : "en"} label={L("Listen to the letter", "চিঠিটি শুনুন")} /></div>
          <p className="mt-2 text-sm text-pro-muted">{L("Written by rules, not AI. The size comparison is only a guess; clinician checking is still pending.", "নিয়মে লেখা, এআই নয়। আকারের তুলনা শুধু আন্দাজ, চিকিৎসকের যাচাই বাকি।")}</p>
        </section>
      )}
      {nextVisit && visitReadyDue(nextVisit.date, asOf) && (
        <section className={card} aria-labelledby="visit-ready-title" data-visit-ready>
          <h2 id="visit-ready-title" className="text-xl font-semibold">{L("Check-up tomorrow or today: is everything ready?", "কাল বা আজ চেকআপ: সব গুছানো?")}</h2>
          <div className="mt-2 grid gap-2">
            {[["card", L("Mother's card", "মায়ের কার্ড")], ["reports", L("The reports", "রিপোর্টগুলো")], ["questions", L(`Your questions (${questions.length} saved)`, `আপনার প্রশ্ন (${questions.length}টি রাখা আছে)`)]].map(([id, label]) => (
              <label key={id} className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-pro-primary" checked={ticks.includes(id)} onChange={() => tick(id)} />{label}{ticks.includes(id) && <Check className="size-4 text-pro-primary" aria-hidden="true" />}</label>
            ))}
          </div>
        </section>
      )}
      {lifeStage !== "after_loss" && <LettersToBaby week={weeks} today={now ? localDateIn(now) : asOf} />}
    </>
  );
}
