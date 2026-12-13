"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import {
  getActivityPreferences, getCombinedHabitEvents, getHydration, loadWellnessEntries, shusthotaErrorCopy,
  type WellnessHistoryEntry,
} from "./api";
import { logAiDemo, setAiFeature, useAiDemo } from "./ai-demo-store";
import { AiBadge, StatusLabel } from "./V6Ui";
import { calmSessionsThisWeek, weeklyRecap } from "./weekly-recap";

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

export function LookingBack({ refreshVersion = 0 }: { refreshVersion?: number }) {
  const { language, t } = useLanguage();
  const id = useId();
  const ai = useAiDemo();
  const today = dayKey(new Date().toISOString());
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
  const [picked, setPicked] = useState<string[] | null>(null);
  const [calm, setCalm] = useState(0);
  useEffect(() => { void Promise.resolve().then(() => setCalm(calmSessionsThisWeek())); }, [refreshVersion]);

  const word = (value: string) => (valueWords[value] ? t(valueWords[value]) : value);
  async function load() {
    const label = (value: string) => (valueWords[value] ? t(valueWords[value]) : value);
    setLoading(true); setError(""); setPartial(false);
    try {
      const [wellness, water, habits, prefs] = await Promise.allSettled([loadWellnessEntries(), getHydration("history"), getCombinedHabitEvents(), getActivityPreferences()]);
      if (wellness.status === "rejected") throw wellness.reason;
      const next: Item[] = [...fromWellness(wellness.value)];
      if (water.status === "fulfilled") next.push(...water.value.map(e => ({ id: e.id, cat: "hydration" as const, at: e.occurred_at, value: `${e.amount_ml.toLocaleString(locale)} ml` })));
      if (habits.status === "fulfilled") next.push(...habits.value.map(e => ({ id: e.id, cat: "habit" as const, at: e.occurred_at, value: `${e.habit_label} · ${label(e.event_type)}` })));
      if (prefs.status === "fulfilled") next.push(...prefs.value.map(e => ({ id: e.id, cat: "preference" as const, at: e.occurred_at, value: e.preferences.length ? e.preferences.map(label).join(", ") : label("none") })));
      setPartial(water.status === "rejected" || habits.status === "rejected" || prefs.status === "rejected");
      setItems(next.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)));
    } catch (cause) {
      setError(t(shusthotaErrorCopy(cause, "load")));
    } finally {
      setLoading(false);
    }
  }
  // Reload when a save elsewhere on the page bumps refreshVersion, or the language changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void Promise.resolve().then(load); }, [refreshVersion, language]);

  const filtered = useMemo(() => items.filter(item => {
    const day = dayKey(item.at);
    return (cat === "all" || item.cat === cat) && (!from || day >= from) && (!to || day <= to);
  }), [items, cat, from, to]);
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
  const moodCounts = new Map<string, Set<string>>();
  for (const item of week.filter(entry => entry.cat === "mood")) moodCounts.set(item.value, (moodCounts.get(item.value) ?? new Set()).add(dayKey(item.at)));
  const topMood = [...moodCounts.entries()].sort((a, b) => b[1].size - a[1].size)[0];
  const waterDays = new Set(week.filter(item => item.cat === "hydration").map(item => dayKey(item.at))).size;
  const restNotes = week.filter(item => item.cat === "rest").length;
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const facts: { id: string; text: string }[] = [
    { id: "F1", text: t({ en: `You checked in on ${checkDays} of the last 7 days.`, bn: `গত ৭ দিনের মধ্যে ${checkDays} দিন আপনি খোঁজখবর দিয়েছেন।` }) },
    ...(topMood ? [{ id: "F2", text: t({ en: `${word(topMood[0])} was the feeling you chose most, on ${topMood[1].size} ${plural(topMood[1].size, "day", "days")}.`, bn: `আপনি সবচেয়ে বেশি বেছেছেন “${word(topMood[0])}”, ${topMood[1].size} দিন।` }) }] : []),
    { id: "F3", text: t({ en: `You noted water on ${waterDays} ${plural(waterDays, "day", "days")}.`, bn: `আপনি ${waterDays} দিন পানির নোট রেখেছেন।` }) },
    { id: "F4", text: t({ en: `You took calm time ${calm} ${plural(calm, "time", "times")}.`, bn: `আপনি ${calm} বার শান্ত সময় নিয়েছেন।` }) },
    { id: "F5", text: t({ en: `You wrote about rest ${restNotes} ${plural(restNotes, "time", "times")}.`, bn: `আপনি ${restNotes} বার বিশ্রামের কথা লিখেছেন।` }) },
  ];
  const recap = weeklyRecap({ days: checkDays, rest: restNotes, calm }, language === "bn" ? "bn" : "en");
  const thin = checkDays < 3;
  const stats = (kind: "mood" | "energy") => {
    const start = shift(today, -(span - 1));
    const counts = new Map<string, Set<string>>();
    for (const item of items.filter(entry => entry.cat === kind && dayKey(entry.at) >= start && dayKey(entry.at) <= today)) counts.set(item.value, (counts.get(item.value) ?? new Set()).add(dayKey(item.at)));
    return [...counts.entries()].map(([value, days]) => [word(value), days.size] as const).sort((a, b) => b[1] - a[1]);
  };

  function arrange() {
    // Demo: a live AI would return fact IDs. Here the first non-empty facts are chosen, and nothing is sent anywhere.
    const chosen = facts.filter(fact => !/ 0 /.test(fact.text) && !fact.text.includes("0 of")).slice(0, 3).map(fact => fact.id);
    setPicked(chosen.length ? chosen : facts.slice(0, 1).map(fact => fact.id));
    logAiDemo("Weekly reflection", `${facts.length} fact IDs · demo, no AI called`);
  }
  const firstDow = fromKey(`${month}-01`).getUTCDay();
  const gridStart = shift(`${month}-01`, -firstDow);
  const cells = Array.from({ length: 42 }, (_, index) => shift(gridStart, index));
  const weekdays = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "Asia/Dhaka" }).format(fromKey(shift("2026-01-04", index))));
  const views: { value: View; label: Words }[] = [{ value: "cal", label: { en: "Calendar", bn: "ক্যালেন্ডার" } }, { value: "tl", label: { en: "Timeline", bn: "সময়রেখা" } }, { value: "st", label: { en: "This week", bn: "এই সপ্তাহ" } }];
  const bars = (rows: (readonly [string, number])[]) => rows.length ? rows.map(([name, count]) => <div className="bar" key={name}><span>{name}</span><span className="t"><i style={{ width: `${Math.min(100, (count / span) * 100)}%` }} /></span><span className="mu">{count} {t({ en: "d", bn: "দিন" })}</span></div>) : <p className="sm mu">{t({ en: "Nothing noted in this period.", bn: "এই সময়ে কিছু নোট করা হয়নি।" })}</p>;
  const fmt = (value: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...opts, timeZone: "Asia/Dhaka" }).format(fromKey(value));

  return (
    <section className="sec" id="history" aria-labelledby={`${id}-t`} lang={language}>
      <div className="sh">
        <div><h2 id={`${id}-t`}>{t({ en: "Looking back", bn: "পেছনে ফিরে দেখা" })}</h2><p>{t({ en: "Your own entries. No scores and no medical meaning.", bn: "আপনার নিজের এন্ট্রি। কোনো স্কোর নেই, চিকিৎসাগত অর্থও নেই।" })}</p></div>
        <div className="opts" role="group" aria-label={t({ en: "View", bn: "দেখার ধরন" })}>
          {views.map(option => <button key={option.value} type="button" className="opt" aria-pressed={view === option.value} onClick={() => setView(option.value)}>{t(option.label)}</button>)}
        </div>
      </div>
      {partial && <p className="note w" style={{ marginBottom: 10 }}>{t({ en: "Some history could not load right now. You are seeing entries only from the parts that answered. ", bn: "কিছু ইতিহাস এখন আনা যায়নি। যে অংশগুলো সাড়া দিয়েছে শুধু সেগুলোর এন্ট্রি দেখছেন। " })}<button type="button" className="link plain sm" style={{ minHeight: 28 }} onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      {recap && <p className="note" style={{ marginBottom: 14 }} data-weekly-recap>{recap}</p>}
      {loading && <p className="sm mu" role="status">{t({ en: "Loading your entries…", bn: "আপনার এন্ট্রি আনা হচ্ছে…" })}</p>}
      {error && <p className="note w" role="alert">{error} <button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      {view === "cal" && (
        <div className="split">
          <div className="calbox">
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
                  aria-label={`${fmt(day, { dateStyle: "full" })}, ${cats.length} ${t({ en: "entries", bn: "ধরনের এন্ট্রি" })}`} onClick={() => setSelected(day)}>
                  {Number(day.slice(8))}{cats.length > 0 && <span className="d">{cats.map(item => <i key={item} className={catMeta[item].cls} />)}</span>}
                </button>;
              })}
            </div>
            <div className="lg">{legend.map(item => <span key={item}><i className={catMeta[item].cls} />{t(catMeta[item].label)}</span>)}</div>
          </div>
          <div className="dayd" aria-live="polite">
            <div className="row" style={{ justifyContent: "space-between" }}><h3>{fmt(selected, { weekday: "long", day: "numeric", month: "long" })}</h3><span className="mu sm">{dayItems.length} {dayItems.length === 1 ? t({ en: "entry", bn: "এন্ট্রি" }) : t({ en: "entries", bn: "এন্ট্রি" })}</span></div>
            <div>{dayItems.length ? dayItems.map(item => <div className="ent" key={item.id}><b className="sm"><i className={catMeta[item.cat].cls} style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%" }} /> {t(catMeta[item.cat].label)}</b><p className="sm">{valueWords[item.value] ? word(item.value) : item.value}</p></div>) : <p className="sm mu" style={{ marginTop: 8 }}>{t({ en: "Nothing noted on this day.", bn: "এই দিনে কিছু নোট করা হয়নি।" })}</p>}</div>
            <div className="row" style={{ marginTop: 12, gap: 8 }}>
              <label className="f">{t({ en: "From", bn: "থেকে" })}<input type="date" value={from} max={to || today} onChange={event => setFrom(event.target.value)} /></label>
              <label className="f">{t({ en: "To", bn: "পর্যন্ত" })}<input type="date" value={to} min={from || undefined} max={today} onChange={event => setTo(event.target.value)} /></label>
            </div>
            <label className="f" style={{ marginTop: 8 }}>{t({ en: "Show", bn: "দেখান" })}
              <select value={cat} onChange={event => setCat(event.target.value as Cat | "all")}>
                <option value="all">{t({ en: "Everything", bn: "সবকিছু" })}</option>
                {(Object.keys(catMeta) as Cat[]).map(item => <option key={item} value={item}>{t(catMeta[item].label)}</option>)}
              </select>
            </label>
            <button type="button" className="link plain sm" onClick={() => { setFrom(""); setTo(""); setCat("all"); }}>{t({ en: "Clear filters", bn: "ফিল্টার মুছুন" })}</button>
          </div>
        </div>
      )}
      {view === "tl" && (
        <div>
          {filtered.length === 0 && !loading ? <p className="sm mu">{t({ en: "Nothing noted yet.", bn: "এখনও কিছু নোট করা হয়নি।" })}</p> : filtered.map(item => (
            <div className="tick" key={item.id} style={{ gridTemplateColumns: "6.5em minmax(0,1fr)" }}>
              <b className="sm"><time dateTime={item.at}>{new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(new Date(item.at))}</time></b>
              <span className="sm"><i className={catMeta[item.cat].cls} style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginInlineEnd: 6 }} />{t(catMeta[item.cat].label)}: {valueWords[item.value] ? word(item.value) : item.value}</span>
            </div>
          ))}
        </div>
      )}
      {view === "st" && (
        <div>
          <div className="opts" role="group" aria-label={t({ en: "Period", bn: "সময়কাল" })} style={{ marginBottom: 8 }}>
            {([7, 30] as const).map(days => <button key={days} type="button" className="opt" aria-pressed={span === days} onClick={() => setSpan(days)}>{days} {t({ en: "days", bn: "দিন" })}</button>)}
          </div>
          <div className="two"><div><h3>{t({ en: "Mood", bn: "মন" })}</h3><div className="bars" style={{ marginTop: 8 }}>{bars(stats("mood"))}</div></div><div><h3>{t({ en: "Energy", bn: "শক্তি" })}</h3><div className="bars" style={{ marginTop: 8 }}>{bars(stats("energy"))}</div></div></div>
        </div>
      )}
      <div className="aicard" id="refl" style={{ marginTop: 20 }}>
        <div className="row sb"><b>{t({ en: "Your week, arranged for you", bn: "আপনার সপ্তাহ, আপনার জন্য সাজানো" })}</b><span><AiBadge>{t({ en: "AI · opt-in", bn: "এআই · ঐচ্ছিক" })}</AiBadge> <StatusLabel kind="prototype" /></span></div>
        <p className="sm mu">{t({ en: "PROHOR counts your entries first. AI may only choose which facts to show and in what order. It cannot add facts, diagnose or predict.", bn: "প্রহর আগে আপনার এন্ট্রি গোনে। এআই শুধু বেছে নিতে পারে কোন তথ্য, কোন ক্রমে দেখানো হবে। সে নতুন তথ্য যোগ, রোগ নির্ণয় বা ভবিষ্যদ্বাণী করতে পারে না।" })}</p>
        <div className="two">
          <div><p className="xs mu" style={{ fontWeight: 600 }}>{t({ en: "Facts PROHOR counted", bn: "প্রহর যা গুনেছে" })}</p>
            <ol className="facts">{thin ? <li className="mu">{t({ en: `Only ${checkDays} ${plural(checkDays, "day", "days")} of check-ins so far.`, bn: `এ পর্যন্ত মাত্র ${checkDays} দিনের খোঁজখবর।` })}</li> : facts.map(fact => <li key={fact.id}><b>{fact.id}</b>{fact.text}</li>)}</ol></div>
          <div aria-live="polite">
            {thin ? <p className="sm">{t({ en: "A reflection needs at least 3 days of check-ins. Your entries are safe in the calendar above.", bn: "প্রতিফলনের জন্য অন্তত ৩ দিনের খোঁজখবর লাগে। আপনার এন্ট্রি ওপরের ক্যালেন্ডারে নিরাপদ আছে।" })}</p>
              : !ai.enabled.reflection ? <><p className="sm">{t({ en: "Off. Turn it on to let AI choose which of your facts to show each week.", bn: "বন্ধ আছে। চালু করলে এআই প্রতি সপ্তাহে বেছে দেবে কোন তথ্য দেখানো হবে।" })}</p><button type="button" className="btn" onClick={() => setAiFeature("reflection", true)}>{t({ en: "Turn on reflection", bn: "প্রতিফলন চালু করুন" })}</button><p className="xs mu" style={{ marginTop: 6 }}>{t({ en: "You can turn it off here at any time.", bn: "যেকোনো সময় এখানে বন্ধ করতে পারবেন।" })}</p></>
              : !picked ? <><button type="button" className="btn p" onClick={arrange}>{t({ en: "Arrange my week", bn: "আমার সপ্তাহ সাজান" })}</button><p className="xs mu" style={{ marginTop: 6 }}>{t({ en: "AI may only pick and order fact IDs. ", bn: "এআই শুধু তথ্যের আইডি বেছে ক্রম ঠিক করতে পারে। " })}<button type="button" className="link plain xs" onClick={() => { setAiFeature("reflection", false); setPicked(null); }}>{t({ en: "Turn reflection off", bn: "প্রতিফলন বন্ধ করুন" })}</button></p></>
              : <div className="rcard">{picked.map(pid => <p key={pid}>{facts.find(fact => fact.id === pid)?.text}</p>)}
                <p className="xs mu">{t({ en: "Demo: chosen by a sample rule, no AI was called. A live AI would choose from ", bn: "ডেমো: একটি নমুনা নিয়মে বাছা, কোনো এআই ডাকা হয়নি। প্রকৃত এআই বাছবে এগুলো থেকে " })}{picked.join(", ")}. {t({ en: "Every sentence is PROHOR's own wording. Not medical advice.", bn: "প্রতিটি বাক্য প্রহরের নিজের ভাষা। চিকিৎসা-পরামর্শ নয়।" })}</p>
                <div className="row"><button type="button" className="link plain sm" onClick={arrange}>{t({ en: "Arrange again", bn: "আবার সাজান" })}</button><button type="button" className="link plain sm" onClick={() => setPicked(null)}>{t({ en: "Not helpful, hide", bn: "কাজে লাগেনি, লুকান" })}</button><button type="button" className="link plain sm" onClick={() => { setAiFeature("reflection", false); setPicked(null); }}>{t({ en: "Turn reflection off", bn: "প্রতিফলন বন্ধ করুন" })}</button></div></div>}
          </div>
        </div>
        <details className="more"><summary>{t({ en: "Exactly what the AI receives", bn: "এআই ঠিক কী পায়" })}</summary><div><code>{`{"facts":[${facts.map(fact => `"${fact.id}"`).join(",")}],"language":"${language === "bn" ? "bn" : "en"}"}`}</code><br />{t({ en: "Fact IDs only. No notes, no diary, no water amounts, no names, no dates.", bn: "শুধু তথ্যের আইডি। কোনো নোট, ডায়েরি, পানির পরিমাণ, নাম বা তারিখ নয়।" })}</div></details>
      </div>
    </section>
  );
}
