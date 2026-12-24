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
import { CALM_COUNT_CHANGED, calmSessionsThisWeek, weeklyRecap } from "./weekly-recap";
import { HABITS_CHANGED, HABIT_EVENT_CHANGED, WATER_CHANGED } from "./WaterHabits";
import { SpeakButton } from "./voice/SpeakButton";
import { countWithWord } from "./format";

/** v6 "Looking back": calendar, timeline and this-week views over her own entries, plus the opt-in demo reflection. */
type Cat = "mood" | "energy" | "activity" | "rest" | "hydration" | "habit" | "preference";
type Item = { id: string; cat: Cat; at: string; value: string; habitId?: string; eventType?: string; relatedId?: string | null };
type DateState = "empty" | "partial" | "invalid" | "future" | "ok";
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
function DateField({ label, value, max, language, describedBy, onChange, onStateChange }: {
  label: string; value: string; max: string; language: string;
  describedBy?: string; onChange: (iso: string) => void; onStateChange?: (state: DateState) => void;
}) {
  const { t } = useLanguage();
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
  const digits = (text: string) => text.replace(/[০-৯]/gu, ch => String("০১২৩৪৫৬৭৮৯".indexOf(ch))).replace(/\D/gu, "");
  const shown = (iso: string) => {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    const plain = `${d}/${m}/${y}`;
    return language === "bn" ? plain.replace(/\d/gu, ch => "০১২৩৪৫৬৭৮৯"[Number(ch)]) : plain;
  };
  const [text, setText] = useState(() => shown(value));
  const [state, setState] = useState<DateState>(value ? "ok" : "empty");
  // The last value this field itself reported up. A parent echo of it
  // (valid -> invalid/partial/future reports "") must never erase the
  // typed text; only a genuinely external change resyncs the field.
  // Clear filters also remounts this component (key change in the
  // parent), so invalid/future/partial text clears even when the
  // applied value was already "".
  const [reported, setReported] = useState(value);
  const [synced, setSynced] = useState({ value, language });
  if (synced.value !== value || synced.language !== language) {
    const languageChanged = synced.language !== language;
    setSynced({ value, language });
    if (languageChanged) {
      // Keep the typed digits and the invalid/future/partial state;
      // only the digit script follows the new language.
      const all = digits(text);
      const formatted = [all.slice(0, 2), all.slice(2, 4), all.slice(4, 8)].filter(Boolean).join("/");
      setText(language === "bn" ? formatted.replace(/\d/gu, ch => "০১২৩৪৫৬৭৮৯"[Number(ch)]) : formatted);
    } else if (value !== reported) {
      setText(shown(value));
      setState(value ? "ok" : "empty");
      setReported(value);
    }
  }
  const hintId = useId();
  function report(next: DateState, iso: string) {
    setState(next);
    setReported(iso);
    onStateChange?.(next);
    onChange(iso);
  }
  function handle(raw: string, caretDigits = -1, input?: HTMLInputElement) {
    const all = digits(raw).slice(0, 8);
    const parts = [all.slice(0, 2), all.slice(2, 4), all.slice(4, 8)].filter(Boolean);
    const formatted = parts.join("/");
    // The typed text is always preserved (invalid and future dates too);
    // only the applied filter value is withheld until the date is usable.
    const nextText = language === "bn" ? formatted.replace(/\d/gu, ch => "০১২৩৪৫৬৭৮৯"[Number(ch)]) : formatted;
    setText(nextText);
    // Reformatting must not throw the caret to the end while she edits the
    // middle of the date: restore it after the same number of digits.
    if (input && caretDigits >= 0) {
      requestAnimationFrame(() => {
        let seen = 0; let pos = nextText.length;
        for (let i = 0; i < nextText.length; i += 1) {
          if (/[0-9০-৯]/u.test(nextText[i])) seen += 1;
          if (seen >= caretDigits) { pos = i + 1; break; }
        }
        try { input.setSelectionRange(caretDigits === 0 ? 0 : pos, caretDigits === 0 ? 0 : pos); } catch { /* not focused */ }
      });
    }
    if (all.length === 0) { report("empty", ""); return; }
    if (all.length < 8) { report("partial", ""); return; }
    const day = Number(all.slice(0, 2)), month = Number(all.slice(2, 4)), year = Number(all.slice(4, 8));
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const real = year >= 2000 && month >= 1 && month <= 12 && day >= 1 && toKey(fromKey(iso)) === iso;
    if (!real) { report("invalid", ""); return; }
    if (iso > max) { report("future", ""); return; }
    report("ok", iso);
  }
  const invalid = state === "invalid" || state === "future";
  return (
    <label className="f">{label}
      <input type="text" inputMode="numeric" autoComplete="off" lang={language === "bn" ? "bn-BD-u-nu-beng" : "en-BD"}
        value={text} placeholder={language === "bn" ? "দিন/মাস/বছর" : "dd/mm/yyyy"}
        aria-invalid={invalid || undefined}
        aria-describedby={[describedBy, hintId].filter(Boolean).join(" ") || undefined}
        onChange={event => handle(event.target.value,
          digits(event.target.value.slice(0, event.target.selectionStart ?? event.target.value.length)).length,
          event.target)} />
      <span className="xs" id={hintId} style={invalid ? { color: "var(--warn)" } : undefined}>
        {state === "future"
          ? t({ en: "That date is in the future, so it was not applied. Your typed date is still here — change it to today or earlier.", bn: "ওই তারিখটি ভবিষ্যতের, তাই প্রয়োগ করা হয়নি। আপনার লেখা তারিখটি এখানেই আছে — আজ বা আগের তারিখ দিন।" })
          : state === "invalid"
            ? t({ en: "That is not a real date, so it was not applied. Check the day and month, like 23/12/2026.", bn: "এটি সঠিক তারিখ নয়, তাই প্রয়োগ করা হয়নি। দিন ও মাস দেখুন, যেমন ২৩/১২/২০২৬।" })
            : state === "partial"
              ? t({ en: "Keep typing: day/month/year. The filter applies when the date is complete.", bn: "লিখতে থাকুন: দিন/মাস/বছর। তারিখটি পুরো হলেই ফিল্টার প্রয়োগ হবে।" })
              : value
                ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(fromKey(value))
                : t({ en: "Day/month/year", bn: "দিন/মাস/বছর" })}
      </span>
    </label>
  );
}

/**
 * Net history for display and counts. Append-only habit events can hold
 * duplicates from retries/other devices: a completion that was undone and
 * its undo cancel out, repeated completions/archives of one habit on one
 * day count once, and exact duplicate rows (same kind, moment and value)
 * count once. Deleted water rows never return from the API, so no
 * tombstone can inflate the count either.
 */
function canonicalItems(items: Item[]): Item[] {
  const undoneIds = new Set(items.filter(item => item.eventType === "completion_undone" && item.relatedId).map(item => item.relatedId as string));
  const seen = new Set<string>();
  const kept: Item[] = [];
  // Oldest first so the first of a duplicate set is the one kept.
  for (const item of [...items].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id))) {
    if (item.eventType === "completion_undone") continue;
    if (item.eventType === "completed" && undoneIds.has(item.id)) continue;
    const day = dayKey(item.at);
    // Water is keyed by its own row id: two identical pours at the same
    // moment are two pours, not one. Other kinds keep exact-duplicate
    // folding so an optimistic row and its server row count once.
    const key = item.cat === "habit" && item.habitId
      ? `habit|${item.habitId}|${item.eventType ?? ""}|${day}`
      : item.cat === "hydration"
        ? `hydration|${item.id}`
        : `${item.cat}|${item.at}|${item.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(item);
  }
  return kept.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Entries shown at a time; "Show more" adds the next ten. */
const PAGE_SIZE = 10;

export function LookingBack({ refreshVersion = 0, renderedAt }: { refreshVersion?: number; renderedAt: number }) {
  const { language, t } = useLanguage();
  const id = useId();
  const ai = useAiDemo();
  const [nowMs, setNowMs] = useState(renderedAt);
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const today = dayKey(new Date(nowMs).toISOString());
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Words | null>(null);
  const [partial, setPartial] = useState(false);
  const [view, setView] = useState<View>("cal");
  const [month, setMonth] = useState(monthOf(today));
  const [selected, setSelected] = useState(today);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [fromState, setFromState] = useState<DateState>("empty");
  const [toState, setToState] = useState<DateState>("empty");
  // Bumped on Clear filters so both date fields remount empty, whatever
  // invalid/future/partial text they held and in whatever order it came.
  const [filterReset, setFilterReset] = useState(0);
  const [cat, setCat] = useState<Cat | "all">("all");
  const [span, setSpan] = useState<7 | 30>(7);
  // Timeline renders a capped page first; show-more reveals the next page.
  const [timelineShown, setTimelineShown] = useState(PAGE_SIZE);
  const [dayShown, setDayShown] = useState(PAGE_SIZE);
  const prevToday = useRef(today);
  useEffect(() => {
    if (prevToday.current === today) return;
    const wasToday = selected === prevToday.current;
    prevToday.current = today;
    if (wasToday) { setSelected(today); setMonth(monthOf(today)); }
  }, [today, selected]);
  const request = useRef<AbortController | null>(null);
  // Load sequence + invalidation epoch: a load that started before a
  // check-in/water deletion must never apply its pre-delete rows over the
  // optimistic removal, or the weekly aggregates go stale until reload.
  // Deletion handlers bump the epoch; only loads started after it apply.
  const loadSeq = useRef(0);
  const invalidatedBefore = useRef(0);
  // After the first load, refreshes (a save elsewhere bumps refreshVersion)
  // keep the current calendar/day detail on screen until the new history
  // arrives, instead of blanking back to a loading state for seconds.
  const loadedOnce = useRef(false);
  // Raw rows behind the reflection card, kept so switching 7/30 days
  // recomputes the card for that range without refetching.
  const [reflectionRows, setReflectionRows] = useState<{
    checkIns: { id: string; occurred_at: string; mood: WellnessHistoryEntry["mood"]; energy: WellnessHistoryEntry["energy"] }[];
    water: { id: string; occurred_at: string; amount_ml: number }[] | null;
  } | null>(null);
  const reflection: WellnessReflection | null = useMemo(() => reflectionRows
    ? projectWellnessReflection(reflectionRows.checkIns, reflectionRows.water, today, span).summary
    : null, [reflectionRows, today, span]);
  const [calm, setCalm] = useState(0);
  useEffect(() => {
    const read = () => setCalm(calmSessionsThisWeek());
    void Promise.resolve().then(read);
    // The calm count is namespaced per user; re-read once identity is
    // verified, and the moment a session is counted.
    const offOwner = subscribeDeviceOwner(read);
    window.addEventListener(CALM_COUNT_CHANGED, read);
    return () => { offOwner(); window.removeEventListener(CALM_COUNT_CHANGED, read); };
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
    if (item.cat === "preference") {
      // Stored as raw preference keys; translated at display time so the
      // history follows the current language without a refetch.
      return item.value.split("\u001f").map(key => word(key)).join(", ");
    }
    if (storedActivityWords[item.value]) return t(storedActivityWords[item.value]);
    return word(item.value);
  };
  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const seq = ++loadSeq.current;
    const firstLoad = !loadedOnce.current;
    if (firstLoad) { setLoading(true); setError(null); setPartial(false); setReflectionRows(null); }
    try {
      const [wellness, water, habits, prefs] = await Promise.allSettled([loadWellnessEntries(controller.signal), getHydration("history", controller.signal), getCombinedHabitEvents(), getActivityPreferences()]);
      if (controller.signal.aborted || seq !== loadSeq.current || seq <= invalidatedBefore.current) return;
      // One failed source must not discard the rest: whatever answered is
      // shown, labelled partial. Only a total failure is an error.
      if (wellness.status === "rejected" && water.status === "rejected"
        && habits.status === "rejected" && prefs.status === "rejected") throw wellness.reason;
      const next: Item[] = wellness.status === "fulfilled" ? [...fromWellness(wellness.value)] : [];
      if (water.status === "fulfilled") next.push(...water.value.map(e => ({ id: e.id, cat: "hydration" as const, at: e.occurred_at, value: String(e.amount_ml) })));
      if (habits.status === "fulfilled") next.push(...habits.value.map(e => ({ id: e.id, cat: "habit" as const, at: e.occurred_at, value: `${e.habit_label} · ${e.event_type}`, habitId: e.habit_id, eventType: e.event_type, relatedId: e.related_event_id })));
      if (prefs.status === "fulfilled") next.push(...prefs.value.map(e => ({ id: e.id, cat: "preference" as const, at: e.occurred_at, value: e.preferences.length ? e.preferences.join("\u001f") : "none" })));
      loadedOnce.current = true;
      setError(null);
      setPartial(wellness.status === "rejected" || water.status === "rejected" || habits.status === "rejected" || prefs.status === "rejected");
      setItems(canonicalItems(next));
      setReflectionRows(wellness.status === "fulfilled" ? {
        checkIns: wellness.value.map(({ id, occurred_at, mood, energy }) => ({ id, occurred_at, mood, energy })),
        water: water.status === "fulfilled" ? water.value : null,
      } : null);
    } catch (cause) {
      if (!controller.signal.aborted && seq === loadSeq.current && seq > invalidatedBefore.current) setError(shusthotaErrorCopy(cause, "load"));
    } finally {
      if (!controller.signal.aborted && seq === loadSeq.current) setLoading(false);
    }
  }, [t, setLoading, setError, setPartial, setItems, setReflectionRows]);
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
      const detail = (event as CustomEvent<{ cleared?: boolean; saved?: { mood: WellnessHistoryEntry["mood"]; energy: WellnessHistoryEntry["energy"] } }>).detail;
      // Any load already in flight predates this save/clear: invalidate it
      // so its rows cannot resurrect the deleted check-in in the weekly
      // recap, period stats or reflection counts.
      invalidatedBefore.current = loadSeq.current;
      if (detail?.cleared) {
        setItems(current => current.filter(item => !(dayKey(item.at) === today && ["mood", "energy", "activity", "rest"].includes(item.cat))));
        setReflectionRows(current => current
          ? { ...current, checkIns: current.checkIns.filter(row => dayKey(row.occurred_at) !== today) }
          : current);
      } else if (detail?.saved) {
        const saved = detail.saved;
        const at = new Date().toISOString();
        setItems(current => canonicalItems([
          ...current.filter(item => !(dayKey(item.at) === today && ["mood", "energy"].includes(item.cat))),
          ...(saved.mood ? [{ id: `saved-mood-${today}`, cat: "mood" as const, at, value: saved.mood }] : []),
          ...(saved.energy ? [{ id: `saved-energy-${today}`, cat: "energy" as const, at, value: saved.energy }] : []),
        ]));
        setReflectionRows(current => current
          ? { ...current, checkIns: [...current.checkIns.filter(row => dayKey(row.occurred_at) !== today), { id: `saved-${today}`, occurred_at: at, mood: saved.mood, energy: saved.energy }] }
          : current);
      }
      void load();
    };
    // A confirmed pour/removal is applied to history and the reflection
    // rows immediately; the refetch that follows reconciles with the
    // server, so the day detail never lags behind the water panel.
    const onWater = (event: Event) => {
      const detail = (event as CustomEvent<{ added?: { id: string; amount_ml: number; occurred_at: string }; removedId?: string }>).detail;
      // Same invalidation as check-ins: a pre-pour/pre-removal load must
      // not overwrite the optimistic water rows behind the weekly totals.
      invalidatedBefore.current = loadSeq.current;
      if (detail?.added) {
        const added = detail.added;
        setItems(current => canonicalItems([...current, { id: added.id, cat: "hydration" as const, at: added.occurred_at, value: String(added.amount_ml) }]));
        setReflectionRows(current => current?.water
          ? { ...current, water: current.water.some(row => row.id === added.id) ? current.water : [...current.water, added] }
          : current);
      }
      if (detail?.removedId) {
        const removedId = detail.removedId;
        setItems(current => current.filter(item => item.id !== removedId));
        setReflectionRows(current => current?.water
          ? { ...current, water: current.water.filter(row => row.id !== removedId) }
          : current);
      }
      void load();
    };
    // Optimistic habit tick/undo: reflect in history at once, no refetch.
    const onHabitEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ habitId?: string; label?: string; eventType?: string; at?: string; undoneToday?: boolean }>).detail;
      if (!detail?.habitId) return;
      if (detail.undoneToday) {
        setItems(current => current.filter(item => !(item.cat === "habit" && item.habitId === detail.habitId
          && item.eventType === "completed" && dayKey(item.at) === today)));
      } else if (detail.eventType === "completed" && detail.at) {
        const at = detail.at;
        setItems(current => canonicalItems([...current, {
          id: `optimistic-${detail.habitId}-${at}`, cat: "habit" as const, at,
          value: `${detail.label ?? ""} · completed`, habitId: detail.habitId, eventType: "completed",
        }]));
      }
    };
    window.addEventListener(HABITS_CHANGED, onHabits);
    window.addEventListener(HABIT_EVENT_CHANGED, onHabitEvent);
    window.addEventListener(WATER_CHANGED, onWater);
    window.addEventListener("prohor-shusthota-checkin-changed", onCheckIn);
    return () => {
      window.removeEventListener(HABITS_CHANGED, onHabits);
      window.removeEventListener(HABIT_EVENT_CHANGED, onHabitEvent);
      window.removeEventListener(WATER_CHANGED, onWater);
      window.removeEventListener("prohor-shusthota-checkin-changed", onCheckIn);
    };
  }, [load, today]);

  const rangeInvalid = Boolean(from && to && from > to);
  const futureRange = fromState === "future" || toState === "future";
  const filterActive = Boolean(from || to || cat !== "all" || fromState !== "empty" || toState !== "empty");
  // One reliable clear for every sequence (valid, reversed, invalid,
  // future, partial, in any order): fields and errors empty, type back to
  // everything, selection back to today in the current month — never a
  // jump to an empty first of the month.
  const clearFilters = () => {
    setFrom(""); setTo("");
    setFromState("empty"); setToState("empty");
    setCat("all");
    setMonth(monthOf(today));
    setSelected(today);
    setFilterReset(value => value + 1);
    setTimelineShown(PAGE_SIZE);
  };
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
  const spanStart = shift(today, -(span - 1));
  // The period view respects the same type/date filter as the calendar
  // and timeline, intersected with the chosen 7/30-day window.
  const periodItems = filtered.filter(item => dayKey(item.at) >= spanStart && dayKey(item.at) <= today);
  const stats = (kind: "mood" | "energy") => {
    const counts = new Map<string, Set<string>>();
    for (const item of periodItems.filter(entry => entry.cat === kind)) counts.set(item.value, (counts.get(item.value) ?? new Set()).add(dayKey(item.at)));
    return [...counts.entries()].map(([value, days]) => [word(value), days.size] as const).sort((a, b) => b[1] - a[1]);
  };
  const periodDays = new Set(periodItems.map(item => dayKey(item.at))).size;
  const periodWaterMl = periodItems.filter(item => item.cat === "hydration").reduce((sum, item) => sum + Number(item.value), 0);

  const firstDow = fromKey(`${month}-01`).getUTCDay();
  const gridStart = shift(`${month}-01`, -firstDow);
  const cells = Array.from({ length: 42 }, (_, index) => shift(gridStart, index));
  const weekdays = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "Asia/Dhaka" }).format(fromKey(shift("2026-01-04", index))));
  const views: { value: View; label: Words }[] = [
    { value: "cal", label: { en: "Calendar", bn: "ক্যালেন্ডার" } },
    { value: "tl", label: { en: "Timeline", bn: "সময়রেখা" } },
    { value: "st", label: span === 7 ? { en: "This week", bn: "এই সপ্তাহ" } : { en: `Last ${(30).toLocaleString("en-BD")} days`, bn: `শেষ ${(30).toLocaleString("bn-BD-u-nu-beng")} দিন` } },
  ];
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
          {views.map(option => <button key={option.value} type="button" className="opt" aria-pressed={view === option.value} onClick={() => { setView(option.value); setTimelineShown(PAGE_SIZE); }}>{t(option.label)}</button>)}
        </div>
      </div>
      {partial && <p className="note w" style={{ marginBottom: 10 }}>{t({ en: "Some history could not load right now. You are seeing entries only from the parts that answered. ", bn: "কিছু ইতিহাস এখন আনা যায়নি। যে অংশগুলো সাড়া দিয়েছে শুধু সেগুলোর এন্ট্রি দেখছেন। " })}<button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      {showBodies && recap && <p className="note" style={{ marginBottom: 14 }} data-weekly-recap>{recap}</p>}
      {loading && (
        <div role="status" aria-label={t({ en: "Loading your entries…", bn: "আপনার এন্ট্রি আনা হচ্ছে…" })}>
          <span className="lb-sr-only">{t({ en: "Loading your entries…", bn: "আপনার এন্ট্রি আনা হচ্ছে…" })}</span>
          <div className="lb-skeleton" aria-hidden="true"><i /><i /><i /><i /></div>
        </div>
      )}
      {error && <p className="note w" role="alert">{t(error)} <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      {showBodies && filterActive && !rangeInvalid && !futureRange && (
        <p className="note lb-filter-banner" role="status">
          {t({ en: "A filter is applied to the calendar, timeline and period view below. ", bn: "নিচের ক্যালেন্ডার, সময়রেখা ও সময়কালের দৃশ্যে ফিল্টার প্রয়োগ হয়েছে। " })}
          <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={clearFilters}>{t({ en: "Clear filters", bn: "ফিল্টার মুছুন" })}</button>
        </p>
      )}
      {view === "cal" && showBodies && (
        <div className="lb-cal-wrap">
        <div className="split lb-cal-layout">
          <div className="calbox lb-calendar">
            <div className="calhead">
              <button type="button" className="btn q lb-month-nav" aria-label={t({ en: "Previous month", bn: "আগের মাস" })} onClick={() => {
                const next = shiftMonth(month, -1);
                const lastDay = Number(shift(`${shiftMonth(next, 1)}-01`, -1).slice(8));
                setMonth(next);
                setSelected(`${next}-${String(Math.min(Number(selected.slice(8)), lastDay)).padStart(2, "0")}`);
              }}>←</button>
              <h3>{fmt(`${month}-01`, { month: "long", year: "numeric" })}</h3>
              <button type="button" className="btn q lb-month-nav" disabled={month >= monthOf(today)} aria-describedby={month >= monthOf(today) ? `${id}-future-month` : undefined}
                aria-label={month >= monthOf(today)
                  ? t({ en: "Next month is in the future", bn: "পরের মাস ভবিষ্যতের" })
                  : t({ en: "Next month", bn: "পরের মাস" })}
                title={month >= monthOf(today) ? t({ en: "Future", bn: "ভবিষ্যৎ" }) : undefined}
                onClick={() => {
                  const next = shiftMonth(month, 1);
                  if (next > monthOf(today)) return;
                  const lastDay = Number(shift(`${shiftMonth(next, 1)}-01`, -1).slice(8));
                  const candidate = `${next}-${String(Math.min(Number(selected.slice(8)), lastDay)).padStart(2, "0")}`;
                  setMonth(next);
                  setSelected(candidate > today ? today : candidate);
                }}>→</button>
              {month >= monthOf(today) && <span className="xs mu" id={`${id}-future-month`}>{t({ en: "Next month is in the future.", bn: "পরের মাস ভবিষ্যতের।" })}</span>}
            </div>
            <div className="grid7">
              {weekdays.map(name => <span className="dw" key={name}>{name}</span>)}
              {cells.map(day => {
                const outside = monthOf(day) !== month;
                const future = day > today;
                const cats = byDay.get(day) ?? [];
                return <button key={day} type="button" className={`day${outside ? " o" : ""}${day === today ? " t" : ""}${future ? " future" : ""}`}
                  disabled={future} aria-pressed={day === selected} data-calendar-date={day}
                  tabIndex={day === selected || (selected > today && day === today) ? 0 : -1}
                  onKeyDown={event => {
                    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1
                      : event.key === "ArrowDown" ? 7 : event.key === "ArrowUp" ? -7 : 0;
                    if (!delta) return;
                    event.preventDefault();
                    const next = shift(day, delta);
                    if (next > today) return;
                    setSelected(next);
                    if (monthOf(next) !== month) setMonth(monthOf(next));
                    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-calendar-date="${next}"]`)?.focus());
                  }}
                  title={future ? t({ en: "Future", bn: "ভবিষ্যৎ" }) : undefined}
                  aria-label={future
                    ? `${fmt(day, { dateStyle: "full" })} — ${t({ en: "Future, not available yet", bn: "ভবিষ্যৎ, এখনও আসেনি" })}`
                    : `${fmt(day, { dateStyle: "full" })}, ${cats.length.toLocaleString(locale)} ${cats.length === 1 ? t({ en: "entry type", bn: "ধরনের এন্ট্রি" }) : t({ en: "entry types", bn: "ধরনের এন্ট্রি" })}`}
                  onClick={() => { setSelected(day); setDayShown(PAGE_SIZE); if (outside) setMonth(monthOf(day)); }}>
                  <span style={{ position: "relative", zIndex: 1 }}>{Number(day.slice(8)).toLocaleString(locale)}</span>
                  {future && !outside && <span className="future-label">{t({ en: "Future", bn: "ভবিষ্যৎ" })}</span>}
                  {cats.length > 0 && !future && <span className="d">{cats.map(item => <i key={item} className={catMeta[item].cls} />)}</span>}
                </button>;
              })}
            </div>
            <div className="lg">{legend.map(item => <span key={item}><i className={catMeta[item].cls} />{t(catMeta[item].label)}</span>)}</div>
          </div>
          <div className="dayd lb-day-detail" data-private aria-live="polite">
            <div className="row" style={{ justifyContent: "space-between" }}><h3>{fmt(selected, { weekday: "long", day: "numeric", month: "long" })}</h3><span className="mu sm">{dayItems.length.toLocaleString(locale)} {dayItems.length === 1 ? t({ en: "entry", bn: "এন্ট্রি" }) : t({ en: "entries", bn: "এন্ট্রি" })}</span></div>
            {dayItems.length > 0 && selected <= today && <SpeakButton
              text={`${fmt(selected, { weekday: "long", day: "numeric", month: "long" })}. ${dayItems.map(item => `${t(catMeta[item.cat].label)}: ${display(item)}`).join(". ")}`}
              label={t({ en: "Read this day aloud", bn: "এই দিনটি পড়ে শোনান" })} />}
            <div>{selected > today
              ? <p className="sm mu" style={{ marginTop: 8 }}>{t({ en: "This day is in the future. Entries can only be noted up to today.", bn: "এই দিনটি ভবিষ্যতের। আজ পর্যন্তই এন্ট্রি নোট করা যায়।" })}</p>
              : dayItems.length ? <><div className="scroll-box" role="region" tabIndex={0} aria-label={t({ en: "Entries on this day", bn: "এই দিনের এন্ট্রি" })}>{dayItems.slice(0, dayShown).map(item => <div className="ent" key={item.id}><b className="sm"><i className={catMeta[item.cat].cls} style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%" }} /> {t(catMeta[item.cat].label)}</b><p className="sm" style={item.cat === "rest" ? { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : undefined}>{display(item)}</p></div>)}</div>
              {dayShown < dayItems.length && <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => setDayShown(value => value + PAGE_SIZE)}>{t({ en: `Show more entries (${Math.min(dayShown, dayItems.length).toLocaleString(locale)} of ${dayItems.length.toLocaleString(locale)} shown)`, bn: `আরও এন্ট্রি দেখান (${dayItems.length.toLocaleString(locale)} টির মধ্যে ${Math.min(dayShown, dayItems.length).toLocaleString(locale)} টি দেখানো হচ্ছে)` })}</button>}</>
              : <p className="sm mu" style={{ marginTop: 8 }}>{filterActive
                  ? t({ en: "Nothing noted on this day for this filter.", bn: "এই ফিল্টারে এই দিনে কিছু নোট করা হয়নি।" })
                  : t({ en: "Nothing noted on this day.", bn: "এই দিনে কিছু নোট করা হয়নি।" })}</p>}</div>
          </div>
        </div>
        </div>
      )}
      {showBodies && (
        <div className="lb-filters">
            <div className="row lb-filter-row">
              <DateField key={`from-${filterReset}`} label={t({ en: "From", bn: "থেকে" })} value={from} max={today} language={language}
                describedBy={rangeInvalid ? `${id}-range-error` : undefined}
                onChange={setFrom} onStateChange={setFromState} />
              <DateField key={`to-${filterReset}`} label={t({ en: "To", bn: "পর্যন্ত" })} value={to} max={today} language={language}
                describedBy={rangeInvalid ? `${id}-range-error` : undefined}
                onChange={setTo} onStateChange={setToState} />
            </div>
            {rangeInvalid && <p id={`${id}-range-error`} role="alert" className="sm lb-filter-error">{t({ en: "The From date is after the To date, so this filter was not applied. Your entries are still here — swap the dates to filter, or ", bn: "‘থেকে’ তারিখটি ‘পর্যন্ত’ তারিখের পরে, তাই এই ফিল্টার প্রয়োগ করা হয়নি। আপনার এন্ট্রি ঠিকই আছে — ফিল্টার করতে তারিখ দুটি বদলে দিন, অথবা " })}<button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => { const nextFrom = to; setTo(from); setFrom(nextFrom); setTimelineShown(PAGE_SIZE); }}>{t({ en: "swap the dates", bn: "তারিখ দুটি বদলে দিন" })}</button> {t({ en: "or", bn: "অথবা" })} <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={clearFilters}>{t({ en: "clear the filters", bn: "ফিল্টার মুছুন" })}</button>.</p>}
            <label className="f">{t({ en: "Show", bn: "দেখান" })}
              <select value={cat} onChange={event => { setCat(event.target.value as Cat | "all"); setTimelineShown(PAGE_SIZE); }}>
                <option value="all">{t({ en: "Everything", bn: "সবকিছু" })}</option>
                {(Object.keys(catMeta) as Cat[]).map(item => <option key={item} value={item}>{t(catMeta[item].label)}</option>)}
              </select>
            </label>
            <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={clearFilters}>{t({ en: "Clear filters", bn: "ফিল্টার মুছুন" })}</button>
        </div>
      )}
      {view === "tl" && showBodies && (
        <div className="lb-timeline">
          {filtered.length === 0 && !loading ? <p className="sm mu">{filterActive
            ? t({ en: "Nothing matches this filter in the timeline.", bn: "সময়রেখায় এই ফিল্টারে কিছু মেলেনি।" })
            : t({ en: "Nothing noted yet.", bn: "এখনও কিছু নোট করা হয়নি।" })}</p> : <>
            <div className="scroll-box" role="region" tabIndex={0} aria-label={t({ en: "Timeline entries", bn: "সময়রেখার এন্ট্রি" })}>
            {filtered.slice(0, timelineShown).map(item => (
            <div className="tick lb-timeline-row" key={item.id} data-private={item.cat === "rest" ? true : undefined} style={{ gridTemplateColumns: "6.5em minmax(0,1fr)" }}>
              <b className="sm"><time dateTime={item.at}>{new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(new Date(item.at))}</time></b>
              <span className="sm" style={item.cat === "rest" ? { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : undefined}><i className={catMeta[item.cat].cls} style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginInlineEnd: 6 }} />{t(catMeta[item.cat].label)}: {display(item)}</span>
            </div>
            ))}
            </div>
            <p className="xs mu" role="status" style={{ marginTop: 8 }}>{t({ en: `Showing ${Math.min(timelineShown, filtered.length).toLocaleString(locale)} of ${filtered.length.toLocaleString(locale)} entries.`, bn: `${filtered.length.toLocaleString(locale)} টি এন্ট্রির মধ্যে ${Math.min(timelineShown, filtered.length).toLocaleString(locale)} টি দেখানো হচ্ছে।` })}</p>
            {timelineShown < filtered.length && <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => setTimelineShown(value => value + PAGE_SIZE)}>{t({ en: "Show more entries", bn: "আরও এন্ট্রি দেখান" })}</button>}
          </>}
        </div>
      )}
      {view === "st" && showBodies && (
        <div>
          <div className="opts" role="group" aria-label={t({ en: "Period", bn: "সময়কাল" })} style={{ marginBottom: 8 }}>
            {([7, 30] as const).map(days => <button key={days} type="button" className="opt" aria-pressed={span === days} onClick={() => setSpan(days)}>{countWithWord(days, t({ en: "days", bn: "দিন" }), language)}</button>)}
          </div>
          <p className="xs mu" style={{ marginBottom: 8 }}>{fmt(spanStart, { day: "numeric", month: "short" })} – {fmt(today, { day: "numeric", month: "short", year: "numeric" })}{filterActive ? t({ en: " · filter applied", bn: " · ফিল্টার প্রয়োগ হয়েছে" }) : ""}</p>
          {cat === "all" || cat === "mood" || cat === "energy" ? (
            <div className="two lb-stats">
              {(cat === "all" || cat === "mood") && <div><h3>{t({ en: "Mood", bn: "মন" })}</h3><div className="bars" style={{ marginTop: 8 }}>{bars(stats("mood"))}</div></div>}
              {(cat === "all" || cat === "energy") && <div><h3>{t({ en: "Energy", bn: "শক্তি" })}</h3><div className="bars" style={{ marginTop: 8 }}>{bars(stats("energy"))}</div></div>}
            </div>
          ) : (
            <div>
              <h3>{t(catMeta[cat].label)}</h3>
              {periodItems.length === 0
                ? <p className="sm mu" style={{ marginTop: 8 }}>{t({ en: "Nothing noted for this filter in this period.", bn: "এই সময়ে এই ফিল্টারে কিছু নোট করা হয়নি।" })}</p>
                : <p className="sm" style={{ marginTop: 8 }}>
                    {language === "bn"
                      ? <>{periodDays.toLocaleString(locale)} দিনে {periodItems.length.toLocaleString(locale)} টি এন্ট্রি{cat === "hydration" ? <> · মোট {periodWaterMl.toLocaleString(locale)} মি.লি.</> : null}</>
                      : <>{periodItems.length.toLocaleString(locale)} {periodItems.length === 1 ? "entry" : "entries"} on {periodDays.toLocaleString(locale)} {periodDays === 1 ? "day" : "days"}{cat === "hydration" ? <> · {periodWaterMl.toLocaleString(locale)} mL in total</> : null}</>}
                  </p>}
            </div>
          )}
        </div>
      )}
      <div className="aicard" id="refl" style={{ marginTop: 20 }}>
        <div className="row sb"><b>{span === 7
          ? t({ en: "Your week, arranged for you", bn: "আপনার সপ্তাহ, আপনার জন্য সাজানো" })
          : t({ en: `Your last ${(30).toLocaleString("en-BD")} days, arranged for you`, bn: `আপনার শেষ ${(30).toLocaleString("bn-BD-u-nu-beng")} দিন, আপনার জন্য সাজানো` })}</b><span><AiBadge>{t({ en: "AI · sample only", bn: "এআই · শুধু নমুনা" })}</AiBadge> <StatusLabel kind="limited">{t({ en: "Personal counts on device", bn: "ব্যক্তিগত হিসাব ডিভাইসে" })}</StatusLabel></span></div>
        <p className="sm mu">{t({ en: "Your logged patterns are calculated on this device. Personal AI is unavailable. The optional AI demo uses synthetic facts.", bn: "আপনার নথিভুক্ত তথ্য এই ডিভাইসেই গোনা হয়। ব্যক্তিগত এআই এখন নেই। ঐচ্ছিক এআই ডেমোতে কৃত্রিম তথ্য ব্যবহৃত হয়।" })}</p>
        <p className="xs mu">{fmt(spanStart, { day: "numeric", month: "short" })} – {fmt(today, { day: "numeric", month: "short", year: "numeric" })} · {countWithWord(span, t({ en: "days", bn: "দিন" }), language)} · {t({ en: "Bangladesh time", bn: "বাংলাদেশ সময়" })}</p>
        <div className="two">
          <div><p className="xs mu" style={{ fontWeight: 600 }}>{t({ en: "Facts PROHOR counted", bn: "আপনার হিসাব" })}</p>
            {reflection?.wellbeing && <p className="sm">{t({ en: "Days with check-ins", bn: "যেদিন খোঁজখবর লিখেছেন" })} · {reflection.wellbeing.days.toLocaleString(locale)} / {span.toLocaleString(locale)}</p>}
            {reflection?.hydration && reflection.hydration.entries > 0 && <p className="sm">{t({ en: "Days with water entries", bn: "যেদিন পানির হিসাব রেখেছেন" })} · {reflection.hydration.days.toLocaleString(locale)} / {span.toLocaleString(locale)}</p>}
            {reflection && !reflection.hydration && <p className="xs mu">{t({ en: "Water history is unavailable.", bn: "পানির ইতিহাস পাওয়া যায়নি।" })}</p>}
          </div>
          <div aria-live="polite">
            {loading ? <div role="status" aria-label={t({ en: "Counting entries…", bn: "এন্ট্রি গোনা হচ্ছে…" })}><span className="lb-sr-only">{t({ en: "Counting entries…", bn: "এন্ট্রি গোনা হচ্ছে…" })}</span><div className="lb-skeleton" aria-hidden="true"><i /><i /></div></div>
              : !reflection ? <p className="sm">{t({ en: "The reflection is unavailable.", bn: "প্রতিফলন পাওয়া যায়নি।" })}</p>
              : facts.length === 0 ? <p className="sm">{t({ en: "Not enough entries for a pattern. Your history is in the calendar above.", bn: "ধরন বোঝার মতো যথেষ্ট এন্ট্রি নেই। ওপরের ক্যালেন্ডারে আপনার ইতিহাস আছে।" })}</p>
              : <ol className="facts">{facts.map(fact => <li key={fact.id}>{fact.unit === "mL"
                ? <>{language === "bn" ? <>পানির হিসাব · {fact.denominator.toLocaleString(locale)} দিনে মোট {fact.numerator.toLocaleString(locale)} মি.লি.</> : <>Recorded water · {fact.numerator.toLocaleString(locale)} mL over {fact.denominator.toLocaleString(locale)} logged days</>}</>
                : <>{t(catMeta[fact.metric === "mood" ? "mood" : "energy"].label)} · {word(fact.id.split("-")[2])} · {language === "bn" ? <>উত্তর দেওয়া {fact.denominator.toLocaleString(locale)} দিনের মধ্যে {fact.numerator.toLocaleString(locale)} দিন</> : <>{fact.numerator.toLocaleString(locale)} of {fact.denominator.toLocaleString(locale)} days you answered</>}</>}
              </li>)}</ol>}
          </div>
        </div>
        <details className="more"><summary>{t({ en: "Exactly what the AI receives", bn: "এআই ঠিক কী পায়" })}</summary><div>{t({ en: "Only fixed example facts in the demo. Your entries, notes, diary and account details stay out of the request. Counts here use the latest answered mood and energy per day.", bn: "ডেমোতে শুধু নির্ধারিত উদাহরণ যায়। আপনার এন্ট্রি, নোট, ডায়েরি বা অ্যাকাউন্টের তথ্য পাঠানো হয় না। এখানে প্রতিদিনের মন ও শক্তির শেষ দেওয়া উত্তর গোনা হয়।" })}</div></details>
        {!ai.consentLoaded ? <span className="sm mu" role="status">{t({ en: "Loading your AI choice…", bn: "আপনার এআই বাছাই আনা হচ্ছে…" })}</span>
          : ai.enabled.reflection ? <><ReflectionDemo /><button type="button" className="btn" aria-pressed={true} onClick={() => setAiFeature("reflection", false)}>{t({ en: "Turn AI demo off", bn: "এআই ডেমো বন্ধ করুন" })}</button></> :
          <button type="button" className="btn" aria-pressed={false} onClick={() => setAiFeature("reflection", true)}>{t({ en: "Open AI sample", bn: "এআই নমুনা খুলুন" })}</button>}
      </div>
    </section>
  );
}
