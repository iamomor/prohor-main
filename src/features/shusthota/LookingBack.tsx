"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import {
  getActivityPreferences, getCombinedHabitEvents, getHydration, habitDisplayLabel, loadWellnessEntries, shusthotaErrorCopy,
  type WellnessHistoryEntry,
} from "./api";
import { setAiFeature, useAiDemo } from "./ai-demo-store";
import { ReflectionDemo } from "./ReflectionDemo";
import { projectWellnessReflection, reflectionFacts, reflectionMetrics, type WellnessReflection } from "./wellness-reflection";
import { AiBadge, StatusLabel } from "./V6Ui";
import { subscribeDeviceOwner } from "./device-prefs";
import { calmSessionsThisWeek, weeklyRecap } from "./weekly-recap";
import { HABITS_CHANGED } from "./WaterHabits";

/** v6 "Looking back": calendar, timeline and this-week views over her own entries, plus the opt-in demo reflection. */
type Cat = "mood" | "energy" | "activity" | "rest" | "hydration" | "habit" | "preference";
type Item = { id: string; cat: Cat; at: string; value: string };
type Words = { en: string; bn: string };
type View = "cal" | "tl" | "st";

const catMeta: Record<Cat, { label: Words; cls: string }> = {
  mood: { label: { en: "Mood", bn: "মন" }, cls: "c-m" }, energy: { label: { en: "Energy", bn: "শক্তি" }, cls: "c-e" },
  hydration: { label: { en: "Water", bn: "পানি" }, cls: "c-w" }, activity: { label: { en: "Activity", bn: "কাজকর্ম" }, cls: "c-a" },
  rest: { label: { en: "Rest note", bn: "বিশ্রামের নোট" }, cls: "c-r" }, habit: { label: { en: "Habit", bn: "অভ্যাস" }, cls: "c-h" },
  preference: { label: { en: "Activity preference", bn: "কাজকর্মের পছন্দ" }, cls: "c-a" },
};
const legend: Cat[] = ["mood", "energy", "hydration", "activity", "rest", "habit"];
const valueWords: Record<string, Words> = {
  comfortable: { en: "Comfortable", bn: "স্বস্তিতে" }, mixed: { en: "Mixed", bn: "মিশ্র" }, difficult: { en: "Difficult", bn: "কঠিন" },
  prefer_not_to_say: { en: "Prefer not to say", bn: "বলতে চাই না" }, low: { en: "Low", bn: "কম" }, medium: { en: "Medium", bn: "মাঝারি" }, high: { en: "High", bn: "বেশি" },
  walking: { en: "Walking", bn: "হাঁটা" }, assisted: { en: "Assisted activity", bn: "সহায়তায় কাজকর্ম" }, seated: { en: "Seated or wheelchair-friendly activity", bn: "বসে বা হুইলচেয়ারে করা যায় এমন কাজকর্ম" },
  gentle_movement: { en: "Gentle movement", bn: "হালকা নড়াচড়া" }, resting: { en: "Resting", bn: "বিশ্রাম" }, other: { en: "Other", bn: "অন্য কিছু" }, none: { en: "No preference", bn: "কোনো পছন্দ নেই" },
  completed: { en: "Recorded", bn: "নথিভুক্ত" }, completion_undone: { en: "Completion undone", bn: "সম্পন্ন চিহ্ন সরানো হয়েছে" }, archived: { en: "Archived", bn: "আর্কাইভ করা হয়েছে" },
};
// Seeded/weather habit labels display per language via habitDisplayLabel
// (api.ts); a label she wrote herself is never rewritten.
// Activity notes are stored in the bilingual wording CheckIn saves; show
// only the current language's wording in history.
const storedActivityWords: Record<string, Words> = {
  "Walking (হাঁটা)": { en: "Walking", bn: "হাঁটা" },
  "Assisted activity (সহায়তা নিয়ে কাজকর্ম)": { en: "Assisted activity", bn: "সহায়তা নিয়ে কাজকর্ম" },
  "Seated or wheelchair-friendly activity (বসে বা হুইলচেয়ার ব্যবহার করে করা যায় এমন কাজ)": { en: "Seated or wheelchair-friendly activity", bn: "বসে বা হুইলচেয়ার ব্যবহার করে করা যায় এমন কাজ" },
  "Resting (বিশ্রাম)": { en: "Resting", bn: "বিশ্রাম" },
  "Other (অন্য কিছু)": { en: "Other", bn: "অন্য কিছু" },
  "None (কোনোটিই নয়)": { en: "None", bn: "কোনোটিই নয়" },
};
// Exact known internal fixture strings seeded into demo rows. Only these
// patterns are relabelled as a sample record; her own notes are untouched.
const fixturePattern = /^synthetic showcase fixture\b/i;
const dayKey = (value: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
const fromKey = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
const toKey = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
const shift = (key: string, days: number) => { const date = fromKey(key); date.setUTCDate(date.getUTCDate() + days); return toKey(date); };
const monthOf = (key: string) => key.slice(0, 7);
const shiftMonth = (month: string, by: number) => { const [y, m] = month.split("-").map(Number); const next = new Date(Date.UTC(y, m - 1 + by, 1, 12)); return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`; };

function fromWellness(entries: WellnessHistoryEntry[]): Item[] {
  return entries.flatMap(entry => [
    ...(entry.mood ? [{ id: `${entry.id}-m`, cat: "mood" as const, at: entry.occurred_at, value: entry.mood }] : []),
    ...(entry.energy ? [{ id: `${entry.id}-e`, cat: "energy" as const, at: entry.occurred_at, value: entry.energy }] : []),
    ...(entry.activity_note ? [{ id: `${entry.id}-a`, cat: "activity" as const, at: entry.occurred_at, value: entry.activity_note }] : []),
    ...(entry.rest_note ? [{ id: `${entry.id}-r`, cat: "rest" as const, at: entry.occurred_at, value: entry.rest_note }] : []),
  ]);
}


/**
 * Day/month/year date entry. The native date input renders mm/dd/yyyy in
 * en-US browsers regardless of lang, which confuses Bangla readers, so the
 * field is a text input that always shows dd/mm/yyyy (Bangla digits are
 * accepted and shown back in the current language). The value handed up is
 * the ISO day key the filters already use; an incomplete or impossible date
 * applies no filter and says why.
 */
function DateField({ label, value, max, language, describedBy, onChange }: {
  label: string; value: string; max: string; language: string;
  describedBy?: string; onChange: (iso: string) => void;
}) {
  const { t } = useLanguage();
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const digits = (text: string) => text.replace(/[০-৯]/gu, ch => String("০১২৩৪৫৬৭৮৯".indexOf(ch))).replace(/\D/gu, "");
  const shown = (iso: string) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    const plain = `${d}/${m}/${y}`;
    return language === "bn" ? plain.replace(/\d/gu, ch => "০১২৩৪৫৬৭৮৯"[Number(ch)]) : plain;
  };
  const [text, setText] = useState(() => shown(value));
  const [invalid, setInvalid] = useState(false);
  // External resets (Clear filters, language switch) resync the field;
  // typing itself never changes `value` until a complete date parses.
  const [synced, setSynced] = useState({ value, language });
  if (synced.value !== value || synced.language !== language) {
    const languageChanged = synced.language !== language;
    setSynced({ value, language });
    if (languageChanged || digits(text) !== digits(shown(value))) { setText(shown(value)); setInvalid(false); }
  }
  const hintId = useId();
  function handle(raw: string) {
    const all = digits(raw).slice(0, 8);
    const parts = [all.slice(0, 2), all.slice(2, 4), all.slice(4, 8)].filter(Boolean);
    const formatted = parts.join("/");
    setText(language === "bn" ? formatted.replace(/\d/gu, ch => "০১২৩৪৫৬৭৮৯"[Number(ch)]) : formatted);
    if (all.length === 0) { setInvalid(false); onChange(""); return; }
    if (all.length < 8) { setInvalid(false); return; }
    const day = Number(all.slice(0, 2)), month = Number(all.slice(2, 4)), year = Number(all.slice(4, 8));
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const real = month >= 1 && month <= 12 && day >= 1 && toKey(fromKey(iso)) === iso;
    if (!real || iso > max) { setInvalid(true); onChange(""); return; }
    setInvalid(false);
    onChange(iso);
  }
  return (
    <label className="f">{label}
      <input type="text" inputMode="numeric" autoComplete="off" lang={language === "bn" ? "bn-BD" : "en-GB"}
        value={text} placeholder={language === "bn" ? "দিন/মাস/বছর" : "dd/mm/yyyy"}
        aria-invalid={invalid || undefined}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(" ") || undefined}
        onChange={event => handle(event.target.value)} />
      <span className="xs mu" id={hintId}>
        {invalid
          ? t({ en: "Write a real date up to today, like 23/12/2026.", bn: "আজ পর্যন্ত একটি সঠিক তারিখ লিখুন, যেমন ২৩/১২/২০২৬।" })
          : value
            ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(fromKey(value))
            : t({ en: "Day/month/year", bn: "দিন/মাস/বছর" })}
      </span>
    </label>
  );
}

export function LookingBack({ refreshVersion = 0, renderedAt }: { refreshVersion?: number; renderedAt: number }) {
  const { language, t } = useLanguage();
  const id = useId();
  const ai = useAiDemo();
  const today = dayKey(new Date(renderedAt).toISOString());
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [partial, setPartial] = useState(false);
  const [view, setView] = useState<View>("cal");
  const [month, setMonth] = useState(monthOf(today));
  const [selected, setSelected] = useState(today);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cat, setCat] = useState<Cat | "all">("all");
  const [span, setSpan] = useState<7 | 30>(7);
  const request = useRef<AbortController | null>(null);
  // After the first load, refreshes (a save elsewhere bumps refreshVersion)
  // keep the current calendar/day detail on screen until the new history
  // arrives, instead of blanking back to a loading state for seconds.
  const loadedOnce = useRef(false);
  const [reflection, setReflection] = useState<WellnessReflection | null>(null);
  const [calm, setCalm] = useState(0);
  useEffect(() => {
    const read = () => setCalm(calmSessionsThisWeek());
    void Promise.resolve().then(read);
    // The calm count is namespaced per user; re-read once identity is verified.
    return subscribeDeviceOwner(read);
  }, [refreshVersion]);

  const word = (value: string) => (valueWords[value] ? t(valueWords[value]) : value);
  const display = (item: Item): string => {
    if (fixturePattern.test(item.value.trim())) return t({ en: "Sample record", bn: "নমুনা রেকর্ড" });
    if (item.cat === "hydration") return `${Number(item.value).toLocaleString(locale)} ${t({ en: "mL", bn: "মি.লি." })}`;
    if (item.cat === "habit") {
      const cut = item.value.lastIndexOf(" · ");
      const name = cut > 0 ? item.value.slice(0, cut) : item.value;
      const event = cut > 0 ? item.value.slice(cut + 3) : "";
      const shownName = fixturePattern.test(name.trim())
        ? t({ en: "Sample record", bn: "নমুনা রেকর্ড" })
        : habitDisplayLabel(name, language);
      return event && valueWords[event] ? `${shownName} · ${word(event)}` : shownName;
    }
    if (storedActivityWords[item.value]) return t(storedActivityWords[item.value]);
    return word(item.value);
  };
  const load = useCallback(async () => {
    const label = (value: string) => (valueWords[value] ? t(valueWords[value]) : value);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const firstLoad = !loadedOnce.current;
    if (firstLoad) { setLoading(true); setError(""); setPartial(false); setReflection(null); }
    try {
      const [wellness, water, habits, prefs] = await Promise.allSettled([loadWellnessEntries(controller.signal), getHydration("history", controller.signal), getCombinedHabitEvents(), getActivityPreferences()]);
      if (controller.signal.aborted) return;
      if (wellness.status === "rejected") throw wellness.reason;
      const next: Item[] = [...fromWellness(wellness.value)];
      if (water.status === "fulfilled") next.push(...water.value.map(e => ({ id: e.id, cat: "hydration" as const, at: e.occurred_at, value: String(e.amount_ml) })));
      if (habits.status === "fulfilled") next.push(...habits.value.map(e => ({ id: e.id, cat: "habit" as const, at: e.occurred_at, value: `${e.habit_label} · ${e.event_type}` })));
      if (prefs.status === "fulfilled") next.push(...prefs.value.map(e => ({ id: e.id, cat: "preference" as const, at: e.occurred_at, value: e.preferences.length ? e.preferences.map(label).join(", ") : label("none") })));
      loadedOnce.current = true;
      setError("");
      setPartial(water.status === "rejected" || habits.status === "rejected" || prefs.status === "rejected");
      setItems(next.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)));
      setReflection(projectWellnessReflection(
        wellness.value.map(({ id, occurred_at, mood, energy }) => ({ id, occurred_at, mood, energy })),
        water.status === "fulfilled" ? water.value : null, today, 7,
      ).summary);
    } catch (cause) {
      if (!controller.signal.aborted) setError(t(shusthotaErrorCopy(cause, "load")));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [t, today, setLoading, setError, setPartial, setItems, setReflection]);
  // Reload when a save elsewhere on the page bumps refreshVersion, or the language changes.
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => { if (active) void load(); });
    return () => { active = false; request.current?.abort(); };
  }, [refreshVersion, load]);
  // Habit creations, water/check-in saves and clears elsewhere on the page
  // announce themselves; refetch at once instead of waiting for a reload.
  // A confirmed clear also drops today's check-in items immediately, so a
  // deleted mood never lingers in history while the refetch is in flight.
  useEffect(() => {
    const onHabits = () => { void load(); };
    const onCheckIn = (event: Event) => {
      if ((event as CustomEvent<{ cleared?: boolean }>).detail?.cleared) {
        setItems(current => current.filter(item => !(dayKey(item.at) === today && ["mood", "energy", "activity", "rest"].includes(item.cat))));
        setReflection(null);
      }
      void load();
    };
    window.addEventListener(HABITS_CHANGED, onHabits);
    window.addEventListener("prohor-shusthota-checkin-changed", onCheckIn);
    return () => {
      window.removeEventListener(HABITS_CHANGED, onHabits);
      window.removeEventListener("prohor-shusthota-checkin-changed", onCheckIn);
    };
  }, [load, today]);

  const rangeInvalid = Boolean(from && to && from > to);
  const filtered = useMemo(() => items.filter(item => {
    const day = dayKey(item.at);
    // An inverted range is a mistake, not an empty history: do not apply it.
    return (cat === "all" || item.cat === cat) && (rangeInvalid || ((!from || day >= from) && (!to || day <= to)));
  }), [items, cat, from, to, rangeInvalid]);
  const byDay = useMemo(() => {
    const map = new Map<string, Cat[]>();
    for (const item of filtered) { const day = dayKey(item.at); const list = map.get(day) ?? []; if (!list.includes(item.cat)) list.push(item.cat); map.set(day, list); }
    return map;
  }, [filtered]);
  const dayItems = filtered.filter(item => dayKey(item.at) === selected);

  // Counted only from her own entries in the last 7 days. These are the only facts a reflection may use.
  const weekStart = shift(today, -6);
  const week = items.filter(item => dayKey(item.at) >= weekStart && dayKey(item.at) <= today);
  const checkDays = new Set(week.filter(item => ["mood", "energy", "activity", "rest"].includes(item.cat)).map(item => dayKey(item.at))).size;
  const restNotes = week.filter(item => item.cat === "rest").length;
  const recap = weeklyRecap({ days: checkDays, rest: restNotes, calm }, language === "bn" ? "bn" : "en");
  const facts = reflection ? reflectionFacts(reflection, reflectionMetrics) : [];
  const stats = (kind: "mood" | "energy") => {
    const start = shift(today, -(span - 1));
    const counts = new Map<string, Set<string>>();
    for (const item of items.filter(entry => entry.cat === kind && dayKey(entry.at) >= start && dayKey(entry.at) <= today)) counts.set(item.value, (counts.get(item.value) ?? new Set()).add(dayKey(item.at)));
    return [...counts.entries()].map(([value, days]) => [word(value), days.size] as const).sort((a, b) => b[1] - a[1]);
  };

  const firstDow = fromKey(`${month}-01`).getUTCDay();
  const gridStart = shift(`${month}-01`, -firstDow);
  const cells = Array.from({ length: 42 }, (_, index) => shift(gridStart, index));
  const weekdays = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "Asia/Dhaka" }).format(fromKey(shift("2026-01-04", index))));
  const views: { value: View; label: Words }[] = [{ value: "cal", label: { en: "Calendar", bn: "ক্যালেন্ডার" } }, { value: "tl", label: { en: "Timeline", bn: "সময়রেখা" } }, { value: "st", label: { en: "This week", bn: "এই সপ্তাহ" } }];
  const bars = (rows: (readonly [string, number])[]) => rows.length ? rows.map(([name, count]) => <div className="bar" key={name}><span>{name}</span><span className="t"><i style={{ width: `${Math.min(100, (count / span) * 100)}%` }} /></span><span className="mu">{count.toLocaleString(locale)} {t({ en: "d", bn: "দিন" })}</span></div>) : <p className="sm mu">{t({ en: "Nothing noted in this period.", bn: "এই সময়ে কিছু নোট করা হয়নি।" })}</p>;
  const fmt = (value: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...opts, timeZone: "Asia/Dhaka" }).format(fromKey(value));
  // Calendar, timeline, stats and the recap must not render 0 / "Nothing
  // noted" while the first load is still running, nor after a failed load
  // with nothing to show. A refresh keeps the loaded bodies on screen
  // (loading stays false then), and a failed refresh keeps the last items.
  const showBodies = !loading && !(error && items.length === 0);

  return (
    <section className="sec looking-back" id="history" aria-labelledby={`${id}-t`} lang={language}>
      <div className="sh">
        <div><h2 id={`${id}-t`}>{t({ en: "Looking back", bn: "পেছনে ফিরে দেখা" })}</h2><p>{t({ en: "Your own entries. No scores and no medical meaning.", bn: "আপনার নিজের এন্ট্রি। কোনো স্কোর নেই, চিকিৎসাগত অর্থও নেই।" })}</p></div>
        <div className="opts" role="group" aria-label={t({ en: "View", bn: "দেখার ধরন" })}>
          {views.map(option => <button key={option.value} type="button" className="opt" aria-pressed={view === option.value} onClick={() => setView(option.value)}>{t(option.label)}</button>)}
        </div>
      </div>
      {partial && <p className="note w" style={{ marginBottom: 10 }}>{t({ en: "Some history could not load right now. You are seeing entries only from the parts that answered. ", bn: "কিছু ইতিহাস এখন আনা যায়নি। যে অংশগুলো সাড়া দিয়েছে শুধু সেগুলোর এন্ট্রি দেখছেন। " })}<button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      {showBodies && recap && <p className="note" style={{ marginBottom: 14 }} data-weekly-recap>{recap}</p>}
      {loading && <p className="sm mu" role="status">{t({ en: "Loading your entries…", bn: "আপনার এন্ট্রি আনা হচ্ছে…" })}</p>}
      {error && <p className="note w" role="alert">{error} <button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      {view === "cal" && showBodies && (
        <div className="lb-cal-wrap">
        <div className="split lb-cal-layout">
          <div className="calbox lb-calendar">
            <div className="calhead">
              <button type="button" className="btn q" aria-label={t({ en: "Previous month", bn: "আগের মাস" })} onClick={() => { const next = shiftMonth(month, -1); setMonth(next); setSelected(`${next}-01`); }}>←</button>
              <h3>{fmt(`${month}-01`, { month: "long", year: "numeric" })}</h3>
              <button type="button" className="btn q" aria-label={t({ en: "Next month", bn: "পরের মাস" })} onClick={() => { const next = shiftMonth(month, 1); setMonth(next); setSelected(`${next}-01`); }}>→</button>
            </div>
            <div className="grid7">
              {weekdays.map(name => <span className="dw" key={name}>{name}</span>)}
              {cells.map(day => {
                const outside = monthOf(day) !== month;
                const cats = outside ? [] : byDay.get(day) ?? [];
                return <button key={day} type="button" className={`day${outside ? " o" : ""}${day === today ? " t" : ""}`} disabled={outside} aria-pressed={day === selected} data-calendar-date={day}
                  aria-label={`${fmt(day, { dateStyle: "full" })}, ${cats.length.toLocaleString(locale)} ${cats.length === 1 ? t({ en: "entry type", bn: "ধরনের এন্ট্রি" }) : t({ en: "entry types", bn: "ধরনের এন্ট্রি" })}`} onClick={() => setSelected(day)}>
                  <span style={{ position: "relative", zIndex: 1 }}>{Number(day.slice(8)).toLocaleString(locale)}</span>{cats.length > 0 && <span className="d">{cats.map(item => <i key={item} className={catMeta[item].cls} />)}</span>}
                </button>;
              })}
            </div>
            <div className="lg">{legend.map(item => <span key={item}><i className={catMeta[item].cls} />{t(catMeta[item].label)}</span>)}</div>
          </div>
          <div className="dayd lb-day-detail" aria-live="polite">
            <div className="row" style={{ justifyContent: "space-between" }}><h3>{fmt(selected, { weekday: "long", day: "numeric", month: "long" })}</h3><span className="mu sm">{dayItems.length.toLocaleString(locale)} {dayItems.length === 1 ? t({ en: "entry", bn: "এন্ট্রি" }) : t({ en: "entries", bn: "এন্ট্রি" })}</span></div>
            <div>{dayItems.length ? dayItems.map(item => <div className="ent" key={item.id}><b className="sm"><i className={catMeta[item.cat].cls} style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%" }} /> {t(catMeta[item.cat].label)}</b><p className="sm">{display(item)}</p></div>) : <p className="sm mu" style={{ marginTop: 8 }}>{t({ en: "Nothing noted on this day.", bn: "এই দিনে কিছু নোট করা হয়নি।" })}</p>}</div>
          </div>
        </div>
        <div className="lb-filters">
            <div className="row lb-filter-row" style={{ marginTop: 12, gap: 8 }}>
              <DateField label={t({ en: "From", bn: "থেকে" })} value={from} max={today} language={language} describedBy={rangeInvalid ? `${id}-range-error` : undefined} onChange={setFrom} />
              <DateField label={t({ en: "To", bn: "পর্যন্ত" })} value={to} max={today} language={language} describedBy={rangeInvalid ? `${id}-range-error` : undefined} onChange={setTo} />
            </div>
            {rangeInvalid && <p id={`${id}-range-error`} role="alert" className="sm" style={{ marginTop: 8, color: "var(--warn)" }}>{t({ en: "The From date is after the To date, so this filter was not applied. Your entries are still here — swap the dates to filter.", bn: "‘থেকে’ তারিখটি ‘পর্যন্ত’ তারিখের পরে, তাই এই ফিল্টার প্রয়োগ করা হয়নি। আপনার এন্ট্রি ঠিকই আছে — ফিল্টার করতে তারিখ দুটি বদলে দিন।" })}</p>}
            <label className="f" style={{ marginTop: 8 }}>{t({ en: "Show", bn: "দেখান" })}
              <select value={cat} onChange={event => setCat(event.target.value as Cat | "all")}>
                <option value="all">{t({ en: "Everything", bn: "সবকিছু" })}</option>
                {(Object.keys(catMeta) as Cat[]).map(item => <option key={item} value={item}>{t(catMeta[item].label)}</option>)}
              </select>
            </label>
            <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => { setFrom(""); setTo(""); setCat("all"); }}>{t({ en: "Clear filters", bn: "ফিল্টার মুছুন" })}</button>
        </div>
        </div>
      )}
      {view === "tl" && showBodies && (
        <div className="lb-timeline">
          {filtered.length === 0 && !loading ? <p className="sm mu">{t({ en: "Nothing noted yet.", bn: "এখনও কিছু নোট করা হয়নি।" })}</p> : filtered.map(item => (
            <div className="tick lb-timeline-row" key={item.id} style={{ gridTemplateColumns: "6.5em minmax(0,1fr)" }}>
              <b className="sm"><time dateTime={item.at}>{new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(new Date(item.at))}</time></b>
              <span className="sm"><i className={catMeta[item.cat].cls} style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginInlineEnd: 6 }} />{t(catMeta[item.cat].label)}: {display(item)}</span>
            </div>
          ))}
        </div>
      )}
      {view === "st" && showBodies && (
        <div>
          <div className="opts" role="group" aria-label={t({ en: "Period", bn: "সময়কাল" })} style={{ marginBottom: 8 }}>
            {([7, 30] as const).map(days => <button key={days} type="button" className="opt" aria-pressed={span === days} onClick={() => setSpan(days)}>{days.toLocaleString(locale)} {t({ en: "days", bn: "দিন" })}</button>)}
          </div>
          <div className="two lb-stats"><div><h3>{t({ en: "Mood", bn: "মন" })}</h3><div className="bars" style={{ marginTop: 8 }}>{bars(stats("mood"))}</div></div><div><h3>{t({ en: "Energy", bn: "শক্তি" })}</h3><div className="bars" style={{ marginTop: 8 }}>{bars(stats("energy"))}</div></div></div>
        </div>
      )}
      <div className="aicard" id="refl" style={{ marginTop: 20 }}>
        <div className="row sb"><b>{t({ en: "Your week, arranged for you", bn: "আপনার সপ্তাহ, আপনার জন্য সাজানো" })}</b><span><AiBadge>{t({ en: "Gemini · sample only", bn: "Gemini · শুধু নমুনা" })}</AiBadge> <StatusLabel kind="limited">{t({ en: "Personal counts on device", bn: "ব্যক্তিগত হিসাব ডিভাইসে" })}</StatusLabel></span></div>
        <p className="sm mu">{t({ en: "Your logged patterns are calculated on this device. Personal AI is unavailable. The optional AI demo uses synthetic facts.", bn: "আপনার নথিভুক্ত তথ্য এই ডিভাইসেই গোনা হয়। ব্যক্তিগত এআই এখন নেই। ঐচ্ছিক এআই ডেমোতে কৃত্রিম তথ্য ব্যবহৃত হয়।" })}</p>
        <p className="xs mu">{fmt(weekStart, { day: "numeric", month: "short" })} – {fmt(today, { day: "numeric", month: "short", year: "numeric" })} · {t({ en: "Bangladesh time", bn: "বাংলাদেশ সময়" })}</p>
        <div className="two">
          <div><p className="xs mu" style={{ fontWeight: 600 }}>{t({ en: "Facts PROHOR counted", bn: "আপনার হিসাব" })}</p>
            {reflection?.wellbeing && <p className="sm">{t({ en: "Days with check-ins", bn: "যেদিন খোঁজখবর লিখেছেন" })} · {reflection.wellbeing.days.toLocaleString(locale)} / {(7).toLocaleString(locale)}</p>}
            {reflection?.hydration && reflection.hydration.entries > 0 && <p className="sm">{t({ en: "Days with water entries", bn: "যেদিন পানির হিসাব রেখেছেন" })} · {reflection.hydration.days.toLocaleString(locale)} / {(7).toLocaleString(locale)}</p>}
            {reflection && !reflection.hydration && <p className="xs mu">{t({ en: "Water history is unavailable.", bn: "পানির ইতিহাস পাওয়া যায়নি।" })}</p>}
          </div>
          <div aria-live="polite">
            {loading ? <p className="sm">{t({ en: "Counting entries…", bn: "এন্ট্রি গোনা হচ্ছে…" })}</p>
              : !reflection ? <p className="sm">{t({ en: "The reflection is unavailable.", bn: "প্রতিফলন পাওয়া যায়নি।" })}</p>
              : facts.length === 0 ? <p className="sm">{t({ en: "Not enough entries for a pattern. Your history is in the calendar above.", bn: "ধরন বোঝার মতো যথেষ্ট এন্ট্রি নেই। ওপরের ক্যালেন্ডারে আপনার ইতিহাস আছে।" })}</p>
              : <ol className="facts">{facts.map(fact => <li key={fact.id}>{fact.unit === "mL"
                ? <>{language === "bn" ? <>পানির হিসাব · {fact.denominator.toLocaleString(locale)} দিনে মোট {fact.numerator.toLocaleString(locale)} মি.লি.</> : <>Recorded water · {fact.numerator.toLocaleString(locale)} mL over {fact.denominator.toLocaleString(locale)} logged days</>}</>
                : <>{t(catMeta[fact.metric === "mood" ? "mood" : "energy"].label)} · {word(fact.id.split("-")[2])} · {language === "bn" ? <>{fact.denominator.toLocaleString(locale)} দিনের মধ্যে {fact.numerator.toLocaleString(locale)} দিন</> : <>{fact.numerator.toLocaleString(locale)} of {fact.denominator.toLocaleString(locale)} days</>}</>}
              </li>)}</ol>}
          </div>
        </div>
        <details className="more"><summary>{t({ en: "Exactly what the AI receives", bn: "এআই ঠিক কী পায়" })}</summary><div>{t({ en: "Only fixed example facts in the demo. Your entries, notes, diary and account details stay out of the request. Counts here use the latest answered mood and energy per day.", bn: "ডেমোতে শুধু নির্ধারিত উদাহরণ যায়। আপনার এন্ট্রি, নোট, ডায়েরি বা অ্যাকাউন্টের তথ্য পাঠানো হয় না। এখানে প্রতিদিনের মন ও শক্তির শেষ দেওয়া উত্তর গোনা হয়।" })}</div></details>
        {ai.enabled.reflection ? <><ReflectionDemo /><button type="button" className="link plain xs" onClick={() => setAiFeature("reflection", false)}>{t({ en: "Turn AI demo off", bn: "এআই ডেমো বন্ধ করুন" })}</button></> :
          <button type="button" className="link plain xs" onClick={() => setAiFeature("reflection", true)}>{t({ en: "Open Gemini sample", bn: "Gemini-এর নমুনা খুলুন" })}</button>}
      </div>
    </section>
  );
}
