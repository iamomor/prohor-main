"use client";

import { Check, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { useLanguage } from "@/i18n/use-language";
import {
  addHydration, createHabit, createHabitEvent, getHabitEvents, getHabits, getHydration,
  type HabitEventRecord, type HabitRecord, type HydrationRecord,
} from "./api";

/** v6 "Water and small habits". Pour glass + tick circles, on top of the existing hydration and habit APIs. */
export const HABITS_CHANGED = "prohor-shusthota-habits-changed";
type Habit = HabitRecord & { events: HabitEventRecord[]; done: boolean | null; busy: boolean };
type Icon = HabitRecord["icon"];
const symbols: { icon: Icon; mark: string; label: string }[] = [
  { icon: "custom", mark: "🌿", label: "leaf" }, { icon: "care", mark: "💊", label: "tablet" }, { icon: "movement", mark: "🦶", label: "feet" },
  { icon: "water", mark: "💧", label: "water" }, { icon: "rest", mark: "🛏", label: "rest" }, { icon: "reading", mark: "📖", label: "reading" },
];
const markFor = (icon: Icon) => symbols.find(item => item.icon === icon)?.mark ?? "🌿";
const cups = [
  { ml: 150, name: { en: "Small cup", bn: "ছোট কাপ" }, shape: "M6 10h20l-3 20H9z" },
  { ml: 250, name: { en: "Glass", bn: "গ্লাস" }, shape: "M5 4h22l-3 28H8z" },
  { ml: 500, name: { en: "Bottle", bn: "বোতল" }, shape: "M12 2h8v5l3 4v21H9V11l3-4z" },
];
const MAX_ML = 5000;

function completionToday(events: HabitEventRecord[]) {
  const today = localDateIn(Date.now());
  const undone = new Set(events.filter(item => item.event_type === "completion_undone").map(item => item.related_event_id));
  return events.find(item => item.event_type === "completed" && !undone.has(item.id) && localDateIn(new Date(item.occurred_at)) === today);
}

export function WaterHabits({ onSaved, onToday, refreshVersion = 0, children }: {
  onSaved?: () => void; onToday?: (today: { ml: number | null; done: number | null; total: number }) => void;
  refreshVersion?: number; children?: ReactNode;
}) {
  const { language, t } = useLanguage();
  const [entries, setEntries] = useState<HydrationRecord[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [loading, setLoading] = useState(true);
  const [waterLoaded, setWaterLoaded] = useState(false);
  const [habitsLoaded, setHabitsLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cup, setCup] = useState(250);
  const [level, setLevel] = useState(250);
  const [custom, setCustom] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState<Icon>("custom");
  const submitting = useRef(false);
  const loadRevision = useRef({ value: 0 });
  const pending = useRef(new Set<string>());
  const total = entries.reduce((sum, entry) => sum + entry.amount_ml, 0);
  const locale = language === "bn" ? "bn-BD" : "en-BD";

  const load = useCallback(async () => {
    const revision = ++loadRevision.current.value;
    setLoadError(false);
    try {
      const [water, active] = await Promise.allSettled([getHydration("today"), getHabits()]);
      if (revision !== loadRevision.current.value) return;
      setWaterLoaded(water.status === "fulfilled");
      setEntries(water.status === "fulfilled" ? water.value : []);
      const withEvents = active.status === "fulfilled" ? await Promise.all(active.value.map(async habit => {
        try {
          const events = await getHabitEvents(habit.id);
          return { ...habit, events, done: Boolean(completionToday(events)), busy: false };
        } catch { return { ...habit, events: [], done: null, busy: false }; }
      })) : [];
      if (revision !== loadRevision.current.value) return;
      setHabitsLoaded(active.status === "fulfilled");
      setHabits(withEvents);
      setLoadError(water.status === "rejected" || active.status === "rejected" || withEvents.some(item => item.done === null));
    } catch {
      if (revision === loadRevision.current.value) setLoadError(true);
    } finally {
      if (revision === loadRevision.current.value) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const revision = loadRevision.current;
    void Promise.resolve().then(load);
    const reload = () => void load();
    window.addEventListener(HABITS_CHANGED, reload);
    return () => { revision.value++; window.removeEventListener(HABITS_CHANGED, reload); };
  }, [load, refreshVersion]);
  useEffect(() => {
    onToday?.({ ml: waterLoaded ? total : null,
      done: habitsLoaded && habits.every(habit => habit.done !== null) ? habits.filter(habit => habit.done).length : null,
      total: habits.length });
  }, [total, habits, onToday, waterLoaded, habitsLoaded]);

  async function pour(raw: number) {
    if (!Number.isInteger(raw) || raw <= 0 || raw > MAX_ML) { setError(t({ en: "Enter a whole amount above zero.", bn: "শূন্যের বেশি একটি পূর্ণ সংখ্যা লিখুন।" })); return; }
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await addHydration(raw);
      setLevel(0);
      window.setTimeout(() => setLevel(cup), 750);
      setCustom("");
      await load();
      onSaved?.();
    } catch {
      setError(t({ en: "The server did not confirm this change. Check the connection and try again.", bn: "সার্ভার পরিবর্তনটি নিশ্চিত করেনি। সংযোগ দেখে আবার চেষ্টা করুন।" }));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function addHabit() {
    const label = name.trim();
    if (!label || busy || habits.length >= 100) return;
    setBusy(true);
    setError("");
    try {
      await createHabit(label, symbol);
      setName("");
      await load();
      onSaved?.();
    } catch {
      setError(t({ en: "The server did not confirm this change. Check the connection and try again.", bn: "সার্ভার পরিবর্তনটি নিশ্চিত করেনি। সংযোগ দেখে আবার চেষ্টা করুন।" }));
    } finally {
      setBusy(false);
    }
  }
  async function habitAction(habit: Habit, action: "completed" | "completion_undone" | "archived") {
    if (habit.busy || pending.current.has(habit.id)) return;
    pending.current.add(habit.id);
    setHabits(list => list.map(item => (item.id === habit.id ? { ...item, busy: true } : item)));
    try {
      if (action === "completion_undone") {
        const completion = completionToday(habit.events);
        if (!completion) throw new Error("Completion unavailable");
        await createHabitEvent(habit.id, { eventType: action, relatedEventId: completion.id });
      } else await createHabitEvent(habit.id, { eventType: action });
      await load();
      onSaved?.();
    } catch {
      setError(t({ en: "The server did not confirm this change. Check the connection and try again.", bn: "সার্ভার পরিবর্তনটি নিশ্চিত করেনি। সংযোগ দেখে আবার চেষ্টা করুন।" }));
      setHabits(list => list.map(item => (item.id === habit.id ? { ...item, busy: false } : item)));
    } finally {
      pending.current.delete(habit.id);
    }
  }

  const fillHeight = Math.min(1, level / 500) * 144;
  const time = (value: string) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }).format(new Date(value));
  const eventWord = (type: string) => type === "completed" ? t({ en: "Recorded", bn: "নথিভুক্ত" }) : type === "completion_undone" ? t({ en: "Undone", bn: "সরানো হয়েছে" }) : t({ en: "Archived", bn: "আর্কাইভ" });

  return (
    <section className="sec" id="water" lang={language}>
      <div className="sh"><div><h2>{t({ en: "Water and small habits", bn: "পানি ও ছোট অভ্যাস" })}</h2><p>{t({ en: "Just for you. No targets and no streaks.", bn: "শুধু আপনার জন্য। কোনো লক্ষ্য বা ধারাবাহিকতার চাপ নেই।" })}</p></div></div>
      {loadError && <p className="note w" role="alert">{t({ en: "Your records could not be loaded. ", bn: "আপনার রেকর্ড আনা যায়নি। " })}<button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      <div className="two">
        <div className="water">
          <svg className="glass" viewBox="0 0 120 160" role="img" aria-labelledby="glT">
            <title id="glT">{t({ en: "Glass showing the amount you chose", bn: "আপনার বেছে নেওয়া পরিমাণ দেখানো গ্লাস" })}</title>
            <defs><clipPath id="gc"><path d="M14 8h92l-10 144H24z" /></clipPath></defs>
            <g clipPath="url(#gc)">
              <rect id="lvl" x="0" y={152 - fillHeight} width="120" height={fillHeight + 8} fill="#5fa8d3" opacity=".75" />
              <path id="wave" d="M0 80q15-6 30 0t30 0 30 0 30 0v6H0z" fill="#8cc3e3" transform={`translate(0 ${152 - fillHeight - 80})`} />
            </g>
            <path d="M14 8h92l-10 144H24z" fill="none" stroke="var(--pr)" strokeWidth="3" strokeLinejoin="round" />
          </svg>
          <div>
            <p className="sm mu">{t({ en: "Pick a size, then pour", bn: "একটি মাপ বেছে ঢালুন" })}</p>
            <div className="cups" role="group" aria-label={t({ en: "Amount", bn: "পরিমাণ" })}>
              {cups.map(item => (
                <button key={item.ml} type="button" className="cup" aria-pressed={cup === item.ml} onClick={() => { setCup(item.ml); setLevel(item.ml); }}>
                  <svg viewBox="0 0 32 34" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><path d={item.shape} /></svg>
                  {item.ml.toLocaleString(locale)} ml<span className="xs">{t(item.name)}</span>
                </button>
              ))}
            </div>
            <div className="row">
              <button type="button" className="btn p" disabled={busy || loading} onClick={() => void pour(cup)}>{t({ en: "Pour", bn: "ঢালুন" })} {cup.toLocaleString(locale)} ml</button>
              <button type="button" className="link plain sm" aria-expanded={customOpen} onClick={() => setCustomOpen(value => !value)}>{t({ en: "Other amount", bn: "অন্য পরিমাণ" })}</button>
            </div>
            {customOpen && (
              <form className="row" style={{ marginTop: 8 }} onSubmit={event => { event.preventDefault(); void pour(Number(custom.trim())); }}>
                <input value={custom} inputMode="numeric" aria-label={t({ en: "Amount in ml", bn: "মিলিলিটারে পরিমাণ" })} placeholder="ml" style={{ width: "7em" }} onChange={event => setCustom(event.target.value)} />
                <button type="submit" className="btn" disabled={busy || !custom}>{t({ en: "Add", bn: "যোগ করুন" })}</button>
              </form>
            )}
            <p className="sm" style={{ color: "var(--warn)" }} role="alert">{error}</p>
            <p style={{ marginTop: 10 }}><b className="big" aria-live="polite" style={{ fontFamily: "var(--head)", fontSize: "1.6em" }}>{loading ? "—" : total.toLocaleString(locale)}</b> <span className="mu sm">{t({ en: "ml today", bn: "ml আজ" })}</span></p>
            <div className="pours">
              {entries.length === 0 ? <span className="mu">{loading ? t({ en: "Loading…", bn: "আনা হচ্ছে…" }) : !waterLoaded ? t({ en: "Water log unavailable", bn: "পানির হিসাব পাওয়া যায়নি" }) : t({ en: "No water noted yet today", bn: "আজকের পানির হিসাব এখনও রাখা হয়নি" })}</span>
                : entries.map(entry => <span key={entry.id}><time dateTime={entry.occurred_at}>{time(entry.occurred_at)}</time> · {entry.amount_ml.toLocaleString(locale)} ml</span>)}
            </div>
          </div>
        </div>
        <div>
          <h3>{t({ en: "Habits you chose", bn: "আপনার বেছে নেওয়া অভ্যাস" })}</h3>
          <div style={{ marginTop: 6 }}>
            {habits.length === 0 ? <p className="sm mu">{loading ? t({ en: "Loading…", bn: "আনা হচ্ছে…" }) : t({ en: "No habits yet. Add one only if it helps.", bn: "এখনও কোনো অভ্যাস নেই। কাজে লাগলে তবেই যোগ করুন।" })}</p>
              : habits.map(habit => (
                <div className={`habit${habit.done ? " done" : ""}`} key={habit.id}>
                  <button type="button" className="ck" aria-pressed={habit.done ?? undefined} disabled={habit.done === null || habit.busy || busy}
                    aria-label={`${habit.label}, ${t({ en: "done today", bn: "আজ করা হয়েছে" })}`} onClick={() => void habitAction(habit, habit.done ? "completion_undone" : "completed")}><Check size={16} strokeWidth={3} aria-hidden="true" /></button>
                  <span className="hmark" aria-hidden="true">{markFor(habit.icon)}</span><span><b className="hl">{habit.label}</b><br />
                    <span className="xs mu">{habit.done === null ? t({ en: "Status unavailable", bn: "অবস্থা জানা যায়নি" }) : habit.done ? t({ en: "Done today", bn: "আজ করা হয়েছে" }) : t({ en: "Not yet today", bn: "আজ এখনও করা হয়নি" })}
                      {habit.events.length > 0 && <> · <details className="more" style={{ display: "inline" }}><summary>{t({ en: "history", bn: "ইতিহাস" })}</summary>
                        <div>{habit.events.map(event => `${eventWord(event.event_type)} ${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(event.occurred_at))}`).join(" · ")} ({t({ en: "newest 100 kept", bn: "সর্বশেষ ১০০টি রাখা হয়" })})</div></details></>}
                    </span></span>
                  <button type="button" className="link plain xs" style={{ color: "var(--mu)" }} disabled={habit.busy || busy} aria-label={`${t({ en: "Archive habit", bn: "অভ্যাসটি আর্কাইভ করুন" })}: ${habit.label}`} onClick={() => void habitAction(habit, "archived")}>{t({ en: "Archive", bn: "আর্কাইভ" })}</button>
                </div>
              ))}
          </div>
          <form className="hadd" onSubmit={event => { event.preventDefault(); void addHabit(); }}>
          <div className="symr" role="group" aria-label={t({ en: "Habit symbol", bn: "অভ্যাসের প্রতীক" })}>
            {symbols.map(item => <button key={item.icon} type="button" aria-label={item.label} aria-pressed={symbol === item.icon} onClick={() => setSymbol(item.icon)}>{item.mark}</button>)}
          </div>
                      <input value={name} maxLength={60} aria-label={t({ en: "New habit", bn: "নতুন অভ্যাস" })} placeholder={t({ en: "Add a habit, e.g. feet up after lunch", bn: "একটি অভ্যাস যোগ করুন, যেমন দুপুরের পর পা উঁচু করা" })} onChange={event => setName(event.target.value)} />
            <button type="submit" className="btn p" aria-label={t({ en: "Add habit", bn: "অভ্যাস যোগ করুন" })} disabled={!name.trim() || busy || habits.length >= 100}><Plus size={16} aria-hidden="true" /> {t({ en: "Add", bn: "যোগ" })}</button>
          </form>
          <p className="xs mu" style={{ marginTop: 8 }}>{t({ en: "Not medical advice. Want a nudge? ", bn: "চিকিৎসা-পরামর্শ নয়। মনে করিয়ে দিতে চান? " })}<a href="#share">{t({ en: "Reminders", bn: "রিমাইন্ডার" })}</a></p>
        </div>
      </div>
      {children}
    </section>
  );
}
