"use client";

import { Check, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { useLanguage } from "@/i18n/use-language";
import {
  addHydration, createHabit, createHabitEvent, deleteHydration, getCombinedHabitEvents, getHabits, getHydration,
  habitDisplayLabel, normalizeHabitLabel,
  type HabitEventRecord, type HabitRecord, type HydrationRecord,
} from "./api";
import { characterCount } from "./format";

/** v6 "Water and small habits". Pour glass + tick circles, on top of the existing hydration and habit APIs. */
export const HABITS_CHANGED = "prohor-shusthota-habits-changed";
/** Confirmed water add/remove, carried in the event detail so history and
 * the calendar agree at once instead of lagging until the refetch lands.
 * Detail: { added: { id, amount_ml, occurred_at } } or { removedId }. */
export const WATER_CHANGED = "prohor-shusthota-water-changed";
/** Optimistic habit tick/undo for history: detail { habitId, label,
 * eventType, at } or { habitId, undoneToday: true } or { rollback: ... }.
 * History applies it at once; the server write reconciles behind it. */
export const HABIT_EVENT_CHANGED = "prohor-shusthota-habit-event-changed";
type Habit = HabitRecord & { events: HabitEventRecord[]; done: boolean | null; busy: boolean };
/** Notices stay structured so a language switch re-renders them instead of
 *  leaving the previous language on screen (live: “সরানো হয়েছে।” in EN). */
type Words = { en: string; bn: string };
type Icon = HabitRecord["icon"];
const symbols: { icon: Icon; mark: string; label: { en: string; bn: string } }[] = [
  { icon: "custom", mark: "🌿", label: { en: "leaf", bn: "পাতা" } }, { icon: "care", mark: "💊", label: { en: "tablet", bn: "ওষুধ" } }, { icon: "movement", mark: "🦶", label: { en: "feet", bn: "পা" } },
  { icon: "water", mark: "💧", label: { en: "water", bn: "পানি" } }, { icon: "rest", mark: "🛏", label: { en: "rest", bn: "বিশ্রাম" } }, { icon: "reading", mark: "📖", label: { en: "reading", bn: "পড়া" } },
];
const markFor = (icon: Icon) => symbols.find(item => item.icon === icon)?.mark ?? "🌿";
const cups = [
  { ml: 150, name: { en: "Small cup", bn: "ছোট কাপ" }, shape: "M6 10h20l-3 20H9z" },
  { ml: 250, name: { en: "Glass", bn: "গ্লাস" }, shape: "M5 4h22l-3 28H8z" },
  { ml: 500, name: { en: "Bottle", bn: "বোতল" }, shape: "M12 2h8v5l3 4v21H9V11l3-4z" },
];
const MAX_ML = 5000;
const MAX_HABIT_CHARS = 60;
/** Bangla digits (০-৯) are accepted wherever a number is typed. */
const toLatinDigits = (text: string) => text.replace(/[০-৯]/gu, ch => String("০১২৩৪৫৬৭৮৯".indexOf(ch)));

/** Every still-standing completion of today (duplicates included). */
function completionsToday(events: HabitEventRecord[]) {
  const today = localDateIn(Date.now());
  const undone = new Set(events.filter(item => item.event_type === "completion_undone").map(item => item.related_event_id));
  return events.filter(item => item.event_type === "completed" && !undone.has(item.id) && localDateIn(new Date(item.occurred_at)) === today);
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
  // Separate busy/error/notice per column, so a habit message never
  // appears under water (or the reverse) and one column's work never
  // blocks the other's button.
  const [waterBusy, setWaterBusy] = useState(false);
  const [habitBusy, setHabitBusy] = useState(false);
  const [waterError, setWaterError] = useState<Words | null>(null);
  const [waterNotice, setWaterNotice] = useState<Words | null>(null);
  const [habitError, setHabitError] = useState<Words | null>(null);
  const [habitNotice, setHabitNotice] = useState<Words | null>(null);
  const [cup, setCup] = useState(250);
  const [level, setLevel] = useState(250);
  const [custom, setCustom] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState<Icon>("custom");
  const [removingWater, setRemovingWater] = useState<ReadonlySet<string>>(new Set());
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [confirmRemoveWaterId, setConfirmRemoveWaterId] = useState<string | null>(null);
  const submitting = useRef(false);
  const habitSubmitting = useRef(false);
  // Stable retry keys: one key (and occurrence time) per intended action,
  // reused when that same action is retried after a failure, minted fresh
  // after success or when the input changes, so a double-tap or a retry
  // cannot create a duplicate record.
  const pourAttempt = useRef<{ amount: number; retryKey: string; occurredAt: string } | null>(null);
  const habitAttempt = useRef<{ label: string; icon: Icon; retryKey: string } | null>(null);
  const eventAttempts = useRef(new Map<string, { retryKey: string; occurredAt: string }>());
  const loadRevision = useRef({ value: 0 });
  const pending = useRef(new Set<string>());
  // Writes the server has confirmed in this visit, applied to the list at
  // once (with the server-returned id) instead of waiting for the slow
  // refetch. load() merges these back in by id, so a stale or partial
  // refetch can never revert what she just saw happen; the refetch still
  // runs in the background to reconcile everything else.
  const optimisticWater = useRef(new Map<string, HydrationRecord>());
  // Entries she removed in this visit: a refetch that started before the
  // delete must not resurrect them.
  const removedWater = useRef(new Set<string>());
  const optimisticHabits = useRef(new Map<string, Habit>());
  const archivedHabits = useRef(new Set<string>());
  const optimisticEvents = useRef(new Map<string, { done: boolean; events: HabitEventRecord[] }>());
  const total = entries.reduce((sum, entry) => sum + entry.amount_ml, 0);
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";

  const load = useCallback(async () => {
    const revision = ++loadRevision.current.value;
    setLoadError(false);
    try {
      // Parallel, not waterfall: habit events used to wait for the habit
      // list, adding a whole round-trip before the circles could settle.
      const [water, active, combined] = await Promise.allSettled([getHydration("today"), getHabits(), getCombinedHabitEvents()]);
      if (revision !== loadRevision.current.value) return;
      if (water.status === "fulfilled") {
        setWaterLoaded(true);
        const known = new Set(water.value.map(entry => entry.id));
        const identical = new Set(water.value.map(entry => `${entry.amount_ml}@${entry.occurred_at}`));
        const missing = [...optimisticWater.current.values()].filter(entry => !known.has(entry.id)
          && !identical.has(`${entry.amount_ml}@${entry.occurred_at}`) && !removedWater.current.has(entry.id));
        setEntries([...water.value.filter(entry => !removedWater.current.has(entry.id)), ...missing]);
      }
      const withEvents = active.status === "fulfilled" ? active.value.map(habit => {
        if (combined.status !== "fulfilled") return { ...habit, events: [], done: null, busy: false };
        const events = combined.value
          .filter(entry => entry.habit_id === habit.id)
          .map(entry => ({
            id: entry.id, habit_id: entry.habit_id, event_type: entry.event_type,
            related_event_id: entry.related_event_id, occurred_at: entry.occurred_at, created_at: entry.created_at,
          }));
        return { ...habit, events, done: completionsToday(events).length > 0, busy: false };
      }) : [];
      if (revision !== loadRevision.current.value) return;
      if (active.status === "fulfilled") {
        setHabitsLoaded(true);
        const merged = withEvents
          .filter(habit => !archivedHabits.current.has(habit.id))
          .map(habit => {
            const optimistic = optimisticEvents.current.get(habit.id);
            if (!optimistic) return habit;
            const known = new Set(habit.events.map(event => event.id));
            const events = [...optimistic.events.filter(event => !known.has(event.id)), ...habit.events];
            if (optimistic.events.every(event => known.has(event.id))) {
              // The server now holds these events: trust its net state
              // (duplicate completions included) instead of the stale
              // optimistic flag, so a reload cannot flip done back.
              optimisticEvents.current.delete(habit.id);
              return { ...habit, events, done: completionsToday(events).length > 0 };
            }
            return { ...habit, done: optimistic.done, events };
          });
        const known = new Set(merged.map(habit => habit.id));
        // Stable position: oldest first, newly added habits append at the
        // end and never jump to the top after the background reload.
        const sorted = [...merged, ...[...optimisticHabits.current.values()].filter(habit => !known.has(habit.id) && !archivedHabits.current.has(habit.id))]
          .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id));
        // One habit, one row, in either language: a Bangla-labelled and an
        // English-labelled copy of the same known habit (created before
        // the duplicate guard, or seeded in one language after being added
        // in the other) rendered as two rows and doubled the rail count
        // (live: BN 8/8 vs EN 4/4 for the same data). Keep the oldest row;
        // done is true when either copy was completed today.
        const byLabel = new Map<string, Habit>();
        for (const habit of sorted) {
          const key = normalizeHabitLabel(habit.label);
          const prior = byLabel.get(key);
          if (!prior) byLabel.set(key, habit);
          else byLabel.set(key, { ...prior, done: prior.done === null || habit.done === null ? (prior.done ?? habit.done) : prior.done || habit.done, events: [...prior.events, ...habit.events.filter(event => !prior.events.some(item => item.id === event.id))] });
        }
        const ordered = [...byLabel.values()];
        setHabits(ordered);
      }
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
    const reload = (event: Event) => {
      // A created habit may ride along with the event (weather ideas):
      // show it at once, then reconcile by refetch. If the refetch fails,
      // load() leaves the list untouched, so the habit stays visible.
      const detail = (event as CustomEvent<{ id?: unknown; label?: unknown; icon?: unknown }>).detail;
      if (detail && typeof detail.id === "string" && typeof detail.label === "string" && detail.label
        && !archivedHabits.current.has(detail.id) && !optimisticHabits.current.has(detail.id)) {
        const icon: Icon = symbols.some(item => item.icon === detail.icon) ? detail.icon as Icon : "custom";
        const habit: Habit = { id: detail.id, label: detail.label, icon, created_at: new Date().toISOString(), events: [], done: false, busy: false };
        optimisticHabits.current.set(habit.id, habit);
        setHabits(list => (list.some(item => item.id === habit.id) ? list : [...list, habit]));
        // Not habitsLoaded: one optimistic habit is not the whole list, and
        // the rail must not present a partial total as the true one.
      }
      void load();
    };
    window.addEventListener(HABITS_CHANGED, reload);
    return () => { revision.value++; window.removeEventListener(HABITS_CHANGED, reload); };
  }, [load, refreshVersion]);
  useEffect(() => {
    onToday?.({ ml: waterLoaded ? total : null,
      done: habitsLoaded && habits.every(habit => habit.done !== null) ? habits.filter(habit => habit.done).length : null,
      total: habits.length });
  }, [total, habits, onToday, waterLoaded, habitsLoaded]);

  const amountRangeError = (): Words => ({
    en: `Enter a whole amount from ${(1).toLocaleString("en-BD")} to ${MAX_ML.toLocaleString("en-BD")} mL.`,
    bn: `${(1).toLocaleString("bn-BD-u-nu-beng")} থেকে ${MAX_ML.toLocaleString("bn-BD-u-nu-beng")} মি.লি.-এর মধ্যে একটি পূর্ণ সংখ্যা লিখুন।`,
  });
  /** Custom amount typed by hand: Bangla digits welcome, decimals not. */
  function pourCustom() {
    const typed = toLatinDigits(custom.trim());
    if (!/^\d+$/u.test(typed)) { setWaterError(amountRangeError()); setWaterNotice(null); return; }
    void pour(Number(typed));
  }
  async function pour(raw: number) {
    if (!Number.isInteger(raw) || raw <= 0 || raw > MAX_ML) { setWaterError(amountRangeError()); setWaterNotice(null); return; }
    if (submitting.current) return;
    submitting.current = true;
    setWaterBusy(true);
    setWaterError(null);
    setWaterNotice(null);
    if (pourAttempt.current?.amount !== raw) {
      pourAttempt.current = { amount: raw, retryKey: crypto.randomUUID(), occurredAt: new Date().toISOString() };
    }
    const attempt = pourAttempt.current;
    // Optimistic: the pour and the new total show the moment she taps;
    // the server write reconciles behind it and a failure rolls back
    // with an honest error. Waiting on the round-trip felt like a hang.
    const tempId = `pending-${attempt.retryKey}`;
    const tempEntry: HydrationRecord = { id: tempId, amount_ml: raw, occurred_at: attempt.occurredAt, created_at: new Date().toISOString() };
    setEntries(list => (list.some(item => item.id === tempId) ? list : [...list, tempEntry]));
    // Not waterLoaded: a pour before today's log loads must not present
    // its amount as today's total. The total stays unknown until load.
    window.dispatchEvent(new CustomEvent(WATER_CHANGED, { detail: { added: { id: tempId, amount_ml: raw, occurred_at: attempt.occurredAt } } }));
    try {
      const savedPour = await addHydration(raw, { retryKey: attempt.retryKey, occurredAt: attempt.occurredAt });
      pourAttempt.current = null;
      const entry: HydrationRecord = { id: savedPour.id, amount_ml: raw, occurred_at: attempt.occurredAt, created_at: new Date().toISOString() };
      optimisticWater.current.set(entry.id, entry);
      setEntries(list => {
        const withoutTemp = list.filter(item => item.id !== tempId);
        return withoutTemp.some(item => item.id === entry.id) ? withoutTemp : [...withoutTemp, entry];
      });
      setLevel(0);
      window.setTimeout(() => setLevel(cup), 750);
      setCustom("");
      window.dispatchEvent(new CustomEvent(WATER_CHANGED, { detail: { removedId: tempId } }));
      window.dispatchEvent(new CustomEvent(WATER_CHANGED, { detail: { added: { id: entry.id, amount_ml: entry.amount_ml, occurred_at: entry.occurred_at } } }));
      onSaved?.();
      void load();
    } catch {
      setEntries(list => list.filter(item => item.id !== tempId));
      window.dispatchEvent(new CustomEvent(WATER_CHANGED, { detail: { removedId: tempId } }));
      setWaterError({ en: "The server did not confirm this change. Check the connection and try again.", bn: "সার্ভার পরিবর্তনটি নিশ্চিত করেনি। সংযোগ দেখে আবার চেষ্টা করুন।" });
    } finally {
      submitting.current = false;
      setWaterBusy(false);
    }
  }
  async function removeWater(entry: HydrationRecord) {
    if (removingWater.has(entry.id)) return;
    const index = entries.findIndex(item => item.id === entry.id);
    // Optimistic eviction: the pour and its share of the total go at once.
    removedWater.current.add(entry.id);
    optimisticWater.current.delete(entry.id);
    setEntries(list => list.filter(item => item.id !== entry.id));
    window.dispatchEvent(new CustomEvent(WATER_CHANGED, { detail: { removedId: entry.id } }));
    setWaterError(null);
    setWaterNotice(null);
    // An entry without a server id (never confirmed) exists only on this
    // screen, so removing it locally is the whole job.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.id)) {
      setWaterNotice({ en: "Removed.", bn: "সরানো হয়েছে।" });
      onSaved?.();
      return;
    }
    setRemovingWater(list => new Set(list).add(entry.id));
    try {
      await deleteHydration(entry.id);
      setWaterNotice({ en: "Removed.", bn: "সরানো হয়েছে।" });
      onSaved?.();
      void load();
    } catch {
      // Keep the entry, exactly where it was, and say it was not removed.
      removedWater.current.delete(entry.id);
      setEntries(list => (list.some(item => item.id === entry.id) ? list
        : [...list.slice(0, Math.max(0, index)), entry, ...list.slice(Math.max(0, index))]));
      window.dispatchEvent(new CustomEvent(WATER_CHANGED, { detail: { added: { id: entry.id, amount_ml: entry.amount_ml, occurred_at: entry.occurred_at } } }));
      setWaterError({ en: "This water entry could not be removed. It is still in your list.", bn: "পানির এই হিসাবটি সরানো যায়নি। এটি এখনও আপনার তালিকায় আছে।" });
    } finally {
      setRemovingWater(list => { const next = new Set(list); next.delete(entry.id); return next; });
    }
  }
  async function addHabit() {
    const label = name.trim();
    if (!label || habitSubmitting.current || habits.length >= 100) return;
    if (label.length > MAX_HABIT_CHARS) {
      setHabitError({
        en: `Keep the habit name to ${MAX_HABIT_CHARS.toLocaleString("en-BD")} characters or fewer. Nothing was cut or saved.`,
        bn: `অভ্যাসের নাম ${MAX_HABIT_CHARS.toLocaleString("bn-BD-u-nu-beng")} অক্ষর বা তার কম রাখুন। কিছু কাটা বা সংরক্ষণ করা হয়নি।`,
      });
      return;
    }
    if (habits.some(habit => normalizeHabitLabel(habit.label) === normalizeHabitLabel(label))) {
      setHabitError({ en: "That habit is already in your list.", bn: "এই অভ্যাসটি ইতিমধ্যে আপনার তালিকায় আছে।" });
      setHabitNotice(null);
      return;
    }
    habitSubmitting.current = true;
    setHabitBusy(true);
    setHabitError(null);
    setHabitNotice(null);
    if (habitAttempt.current?.label !== label || habitAttempt.current?.icon !== symbol) {
      habitAttempt.current = { label, icon: symbol, retryKey: crypto.randomUUID() };
    }
    try {
      const savedHabit = await createHabit(label, symbol, { retryKey: habitAttempt.current.retryKey });
      habitAttempt.current = null;
      if (savedHabit.duplicate) {
        // The server already had this habit (stale list here): say so and
        // resync instead of showing a second copy.
        setHabitError({ en: "That habit is already in your list.", bn: "এই অভ্যাসটি ইতিমধ্যে আপনার তালিকায় আছে।" });
        window.dispatchEvent(new Event(HABITS_CHANGED));
        return;
      }
      // Show the new habit now, with the server-returned id; the dispatch
      // below reconciles in the background (and resyncs the weather buttons).
      const habit: Habit = { id: savedHabit.id, label, icon: symbol, created_at: new Date().toISOString(), events: [], done: false, busy: false };
      optimisticHabits.current.set(habit.id, habit);
      setHabits(list => (list.some(item => item.id === habit.id) ? list : [...list, habit]));
      // Not habitsLoaded until a real load settles (see above).
      setName("");
      // Reload this list (via its own listener) and resync the weather
      // heat-idea buttons, which listen for the same event.
      window.dispatchEvent(new Event(HABITS_CHANGED));
      onSaved?.();
    } catch {
      setHabitError({ en: "The server did not confirm this change. Check the connection and try again.", bn: "সার্ভার পরিবর্তনটি নিশ্চিত করেনি। সংযোগ দেখে আবার চেষ্টা করুন।" });
    } finally {
      habitSubmitting.current = false;
      setHabitBusy(false);
    }
  }
  async function habitAction(habit: Habit, action: "completed" | "completion_undone" | "archived") {
    if (habit.busy || pending.current.has(habit.id)) return;
    if (action === "archived") setConfirmArchiveId(null);
    pending.current.add(habit.id);
    setHabitError(null);
    setHabitNotice(null);
    // Optimistic: the tick flips the moment she taps. Waiting for the
    // server round-trip (then a full list reload) is what made the
    // circle feel broken. A failure rolls back with an honest error;
    // history hears about it at once via HABIT_EVENT_CHANGED.
    const habitIndex = habits.findIndex(item => item.id === habit.id);
    if (action === "archived") {
      setHabits(list => list.filter(item => item.id !== habit.id));
    } else {
      setHabits(list => list.map(item => (item.id === habit.id ? { ...item, busy: true, done: action === "completed" } : item)));
      window.dispatchEvent(new CustomEvent(HABIT_EVENT_CHANGED, {
        detail: action === "completed"
          ? { habitId: habit.id, label: habit.label, eventType: "completed", at: new Date().toISOString() }
          : { habitId: habit.id, undoneToday: true },
      }));
    }
    // Undo clears every standing completion of today, duplicates included,
    // so one tap really means "not done" and a reload cannot flip it back.
    // Tick/archive are single events. Each event keeps its own retry key,
    // so retrying after a failure replays the same intended event.
    const targets: (HabitEventRecord | null)[] = action === "completion_undone" ? completionsToday(habit.events) : [null];
    const savedEvents: HabitEventRecord[] = [];
    try {
      if (targets.length === 0) throw new Error("Completion unavailable");
      for (const completion of targets) {
        const attemptKey = `${habit.id}:${action}:${completion?.id ?? ""}`;
        if (!eventAttempts.current.has(attemptKey)) {
          eventAttempts.current.set(attemptKey, { retryKey: crypto.randomUUID(), occurredAt: new Date().toISOString() });
        }
        const attempt = eventAttempts.current.get(attemptKey) as { retryKey: string; occurredAt: string };
        const savedEvent = await createHabitEvent(
          habit.id,
          completion ? { eventType: action, relatedEventId: completion.id } : { eventType: action },
          { retryKey: attempt.retryKey, occurredAt: attempt.occurredAt },
        );
        eventAttempts.current.delete(attemptKey);
        savedEvents.push({
          id: savedEvent.id, habit_id: habit.id, event_type: action,
          related_event_id: completion?.id ?? null, occurred_at: attempt.occurredAt, created_at: new Date().toISOString(),
        });
      }
    } catch {
      // Archive retry reconciliation: if an earlier archive actually
      // landed (its response was lost), the habit is already gone from
      // the active list — that is success, not a failure to report.
      if (action === "archived") {
        try {
          const active = await getHabits();
          if (!active.some(item => item.id === habit.id)) {
            archivedHabits.current.add(habit.id);
            optimisticHabits.current.delete(habit.id);
            setHabits(list => list.filter(item => item.id !== habit.id));
            clearArchivedName(habit);
            setHabitNotice(archiveNotice(habit));
            window.dispatchEvent(new Event(HABITS_CHANGED));
            onSaved?.();
            pending.current.delete(habit.id);
            return;
          }
        } catch { /* fall through to the honest error below */ }
      }
      if (savedEvents.length > 0) {
        // Part of a multi-undo landed; reflect it and resync.
        const previous = optimisticEvents.current.get(habit.id);
        optimisticEvents.current.set(habit.id, {
          done: completionsToday([...savedEvents, ...habit.events]).length > 0,
          events: [...savedEvents, ...(previous?.events ?? []).filter(item => !savedEvents.some(saved => saved.id === item.id))],
        });
        setHabits(list => list.map(item => (item.id === habit.id
          ? { ...item, busy: false, done: completionsToday([...savedEvents, ...item.events]).length > 0, events: [...savedEvents, ...item.events.filter(existing => !savedEvents.some(saved => saved.id === existing.id))] }
          : item)));
        window.dispatchEvent(new Event(HABITS_CHANGED));
      } else if (action === "archived") {
        // Roll the optimistic removal back, in its original place.
        setHabits(list => (list.some(item => item.id === habit.id) ? list
          : [...list.slice(0, Math.max(0, habitIndex)), { ...habit, busy: false }, ...list.slice(Math.max(0, habitIndex))]));
      } else {
        setHabits(list => list.map(item => (item.id === habit.id ? { ...item, busy: false, done: habit.done } : item)));
        window.dispatchEvent(new CustomEvent(HABIT_EVENT_CHANGED, {
          detail: action === "completed"
            ? { habitId: habit.id, undoneToday: true }
            : { habitId: habit.id, label: habit.label, eventType: "completed", at: new Date().toISOString() },
        }));
      }
      setHabitError({ en: "The server did not confirm this change. Check the connection and try again.", bn: "সার্ভার পরিবর্তনটি নিশ্চিত করেনি। সংযোগ দেখে আবার চেষ্টা করুন।" });
      pending.current.delete(habit.id);
      return;
    }
    // Reflect the tick/undo/archive now, with the server-returned event
    // ids; the dispatch below reconciles in the background and load()
    // merges by id, so the slow refetch cannot flip it back.
    if (action === "archived") {
      archivedHabits.current.add(habit.id);
      optimisticHabits.current.delete(habit.id);
      setHabits(list => list.filter(item => item.id !== habit.id));
      clearArchivedName(habit);
      setHabitNotice(archiveNotice(habit));
    } else {
      const previous = optimisticEvents.current.get(habit.id);
      optimisticEvents.current.set(habit.id, {
        done: action === "completed",
        events: [...savedEvents, ...(previous?.events ?? []).filter(item => !savedEvents.some(saved => saved.id === item.id))],
      });
      setHabits(list => list.map(item => (item.id === habit.id
        ? { ...item, done: action === "completed", busy: false, events: [...savedEvents, ...item.events.filter(existing => !savedEvents.some(saved => saved.id === existing.id))] }
        : item)));
    }
    if (action === "archived") {
      // Resync the weather heat-idea buttons, which listen for this
      // event: archiving a heat-idea habit re-enables its "Add as
      // habit" button. Tick/undo skip the full reload entirely — the
      // optimistic state and history event already agree, and the
      // reload was a second slow round-trip after every tap.
      window.dispatchEvent(new Event(HABITS_CHANGED));
      onSaved?.();
    }
    pending.current.delete(habit.id);
  }
  // Archive cannot be undone from here yet (append-only events, no
  // unarchive endpoint): say so plainly, with the way back that exists.
  // After archiving, an input still holding that habit's name would invite
  // an accidental re-add; clear exactly that text. Unrelated typing stays.
  function clearArchivedName(habit: Habit) {
    setName(current => {
      const typed = normalizeHabitLabel(current);
      return typed && (typed === normalizeHabitLabel(habit.label)
        || typed === normalizeHabitLabel(habitDisplayLabel(habit.label, "bn"))
        || typed === normalizeHabitLabel(habitDisplayLabel(habit.label, "en"))) ? "" : current;
    });
  }
  function archiveNotice(habit: Habit): Words {
    return {
      bn: `“${habitDisplayLabel(habit.label, "bn")}” আর্কাইভ করা হয়েছে। এখান থেকে এটি ফেরানো যায় না এখনও — চাইলে একই নামে নতুন অভ্যাস হিসেবে আবার যোগ করতে পারবেন।`,
      en: `“${habitDisplayLabel(habit.label, "en")}” is archived. It cannot be brought back from here yet — you can add it again as a new habit with the same name.`,
    };
  }

  const fillHeight = Math.min(1, level / 500) * 144;
  const time = (value: string) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }).format(new Date(value));
  const eventWord = (type: string) => type === "completed" ? t({ en: "Recorded", bn: "নথিভুক্ত" }) : type === "completion_undone" ? t({ en: "Undone", bn: "সরানো হয়েছে" }) : t({ en: "Archived", bn: "আর্কাইভ" });

  return (
    <section className="sec" id="water" lang={language}>
      <div className="sh"><div><h2>{t({ en: "Water and small habits", bn: "পানি ও ছোট অভ্যাস" })}</h2><p>{t({ en: "Just for you. No targets and no streaks.", bn: "শুধু আপনার জন্য। কোনো লক্ষ্য বা ধারাবাহিকতার চাপ নেই।" })}</p></div></div>
      {loadError && <p className="note w" role="alert">{t({ en: "Your records could not be loaded. ", bn: "আপনার রেকর্ড আনা যায়নি। " })}<button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
      <div className="two water-habits-grid">
        <div className="water water-panel" style={{ minWidth: 0 }}>
          <svg className="glass" viewBox="0 0 120 160" role="img" aria-labelledby="glT">
            <title id="glT">{t({ en: "Glass showing the amount you chose", bn: "আপনার বেছে নেওয়া পরিমাণ দেখানো গ্লাস" })}</title>
            <defs><clipPath id="gc"><path d="M14 8h92l-10 144H24z" /></clipPath></defs>
            {/* The fill previews the size she chose; it is not water already
                drunk. Pale + dashed until something is actually poured. */}
            <g clipPath="url(#gc)" opacity={total > 0 ? 1 : 0.35}>
              <rect id="lvl" x="0" y={152 - fillHeight} width="120" height={fillHeight + 8} fill="#5fa8d3" opacity=".75" />
              <path id="wave" d="M0 80q15-6 30 0t30 0 30 0 30 0v6H0z" fill="#8cc3e3" stroke={total > 0 ? "none" : "var(--pr)"} strokeDasharray={total > 0 ? undefined : "5 4"} transform={`translate(0 ${152 - fillHeight - 80})`} />
            </g>
            <path d="M14 8h92l-10 144H24z" fill="none" stroke="var(--pr)" strokeWidth="3" strokeLinejoin="round" />
          </svg>
          <div>
            <p className="sm mu">{t({ en: "Pick a size, then pour", bn: "একটি মাপ বেছে ঢালুন" })}</p>
            <p className="xs mu">{!waterLoaded
              ? t({ en: `Today's water is still loading. The glass only previews the ${cup.toLocaleString(locale)} mL you chose.`, bn: `আজকের পানির হিসাব এখনও আনা হচ্ছে। গ্লাসে শুধু আপনার বেছে নেওয়া ${cup.toLocaleString(locale)} মি.লি. দেখানো হচ্ছে।` })
              : total > 0
              ? t({ en: `The glass previews the ${cup.toLocaleString(locale)} mL you chose.`, bn: `গ্লাসে আপনার বেছে নেওয়া ${cup.toLocaleString(locale)} মি.লি. দেখানো হচ্ছে।` })
              : t({ en: `Nothing poured yet today. The pale glass only previews the ${cup.toLocaleString(locale)} mL you chose.`, bn: `আজ এখনও কিছু ঢালা হয়নি। হালকা গ্লাসে শুধু আপনার বেছে নেওয়া ${cup.toLocaleString(locale)} মি.লি. দেখানো হচ্ছে।` })}</p>
            <div className="cups" role="group" aria-label={t({ en: "Amount", bn: "পরিমাণ" })}>
              {cups.map(item => (
                <button key={item.ml} type="button" className="cup" aria-pressed={cup === item.ml} onClick={() => { setCup(item.ml); setLevel(item.ml); setWaterError(null); setWaterNotice(null); }}>
                  <svg viewBox="0 0 32 34" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true"><path d={item.shape} /></svg>
                  {`${item.ml.toLocaleString(locale)} ${t({ en: "mL", bn: "মি.লি." })}`}<span className="xs">{t(item.name)}</span>
                </button>
              ))}
            </div>
            <div className="row">
              <button type="button" className="btn p" disabled={waterBusy} aria-busy={waterBusy || undefined} onClick={() => void pour(cup)}>{`${t({ en: "Pour", bn: "ঢালুন" })} ${cup.toLocaleString(locale)} ${t({ en: "mL", bn: "মি.লি." })}`}</button>
              <button type="button" className="link plain sm" aria-expanded={customOpen} onClick={() => setCustomOpen(value => !value)}>{t({ en: "Other amount", bn: "অন্য পরিমাণ" })}</button>
            </div>
            {customOpen && (
              <form className="water-custom-form" onSubmit={event => { event.preventDefault(); pourCustom(); }}>
                <input value={custom} inputMode="numeric" autoComplete="off"
                  aria-label={t({ en: `Amount in mL, ${(1).toLocaleString(locale)} to ${MAX_ML.toLocaleString(locale)}`, bn: `মিলিলিটারে পরিমাণ, ${(1).toLocaleString(locale)} থেকে ${MAX_ML.toLocaleString(locale)}` })}
                  aria-invalid={waterError ? true : undefined}
                  placeholder={language === "bn" ? `যেমন ${(250).toLocaleString(locale)}` : `e.g. ${(250).toLocaleString(locale)}`}
                  onChange={event => { setCustom(event.target.value); setWaterError(null); setWaterNotice(null); }} />
                <button type="submit" className="btn" disabled={waterBusy || !custom.trim()}>{t({ en: "Add", bn: "যোগ করুন" })}</button>
              </form>
            )}
            {waterError && <p className="sm water-error" role="alert">{t(waterError)}</p>}
            {waterNotice && !waterError && <p className="sm mu" role="status">{t(waterNotice)}</p>}
            <p style={{ marginTop: 10 }}>
              {loading && !waterLoaded
                ? <span role="status" aria-label={t({ en: "Loading today's water…", bn: "আজকের পানির হিসাব আনা হচ্ছে…" })}><span className="lb-sr-only">{t({ en: "Loading today's water…", bn: "আজকের পানির হিসাব আনা হচ্ছে…" })}</span><span className="wh-skeleton wh-skeleton-total" aria-hidden="true" /></span>
                : <b className="big" aria-live="polite" style={{ fontFamily: "var(--head)", fontSize: "1.6em" }}>{waterLoaded ? total.toLocaleString(locale) : "—"}</b>}
              {" "}<span className="mu sm">{t({ en: "mL today", bn: "মি.লি. আজ" })}</span>
            </p>
            <div className="pours">
              {entries.length === 0 ? (loading && !waterLoaded
                  ? <span role="status" aria-label={t({ en: "Loading…", bn: "আনা হচ্ছে…" })}><span className="lb-sr-only">{t({ en: "Loading…", bn: "আনা হচ্ছে…" })}</span><span className="wh-skeleton wh-skeleton-chip" aria-hidden="true" /></span>
                  : <span className="mu">{!waterLoaded ? t({ en: "Water log unavailable", bn: "পানির হিসাব পাওয়া যায়নি" }) : t({ en: "No water noted yet today", bn: "আজকের পানির হিসাব এখনও রাখা হয়নি" })}</span>)
                : [...entries].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at)).map(entry => (
                  <span key={entry.id}><time dateTime={entry.occurred_at}>{time(entry.occurred_at)}</time> · {entry.amount_ml.toLocaleString(locale)} {t({ en: "mL", bn: "মি.লি." })}
                    {confirmRemoveWaterId === entry.id ? <>
                      <button type="button" autoFocus disabled={removingWater.has(entry.id)} style={{ minHeight: 44, minWidth: 44, paddingInline: 8 }}
                        aria-label={`${t({ en: "Yes, remove", bn: "হ্যাঁ, সরান" })} ${entry.amount_ml.toLocaleString(locale)} ${t({ en: "mL", bn: "মি.লি." })}, ${time(entry.occurred_at)}`}
                        onClick={() => { setConfirmRemoveWaterId(null); void removeWater(entry); }}>{t({ en: "Yes, remove", bn: "হ্যাঁ, সরান" })}</button>
                      <button type="button" style={{ minHeight: 44, minWidth: 44, paddingInline: 8 }}
                        onClick={() => setConfirmRemoveWaterId(null)}>{t({ en: "Keep", bn: "রাখুন" })}</button>
                    </> : <button type="button" disabled={removingWater.has(entry.id)} style={{ minHeight: 44, minWidth: 44, paddingInline: 8 }}
                      aria-label={`${t({ en: "Remove", bn: "সরান" })} ${entry.amount_ml.toLocaleString(locale)} ${t({ en: "mL", bn: "মি.লি." })}, ${time(entry.occurred_at)}`}
                      onClick={() => setConfirmRemoveWaterId(entry.id)}>{t({ en: "Remove", bn: "সরান" })}</button>}
                  </span>
                ))}
            </div>
          </div>
        </div>
        <div className="habits-panel" style={{ minWidth: 0 }}>
          <h3>{t({ en: "Habits you chose", bn: "আপনার বেছে নেওয়া অভ্যাস" })}</h3>
          {habitNotice && <p className="note sm" role="status" style={{ marginTop: 8 }}>{t(habitNotice)}</p>}
          <div className="habit-list" style={{ marginTop: 6 }}>
            {habits.length === 0 ? (loading && !habitsLoaded
              ? <div role="status" aria-label={t({ en: "Loading your habits…", bn: "আপনার অভ্যাস আনা হচ্ছে…" })}><span className="lb-sr-only">{t({ en: "Loading your habits…", bn: "আপনার অভ্যাস আনা হচ্ছে…" })}</span><div className="wh-skeleton-rows" aria-hidden="true"><i /><i /></div></div>
              : <p className="sm mu">{!habitsLoaded ? t({ en: "Habit list unavailable", bn: "অভ্যাসের তালিকা পাওয়া যায়নি" }) : t({ en: "No habits yet. Add one only if it helps.", bn: "এখনও কোনো অভ্যাস নেই। কাজে লাগলে তবেই যোগ করুন।" })}</p>)
              : habits.map(habit => {
                const displayLabel = habitDisplayLabel(habit.label, language);
                return (
                <div className={`habit habit-card${habit.done ? " done" : ""}`} key={habit.id}>
                  <button type="button" className="ck habit-toggle" style={{ width: 44, height: 44, flex: "none", aspectRatio: "1", alignSelf: "center" }} aria-pressed={habit.done ?? undefined} aria-busy={habit.busy || undefined} aria-describedby={habit.done === null ? `habit-status-${habit.id}` : undefined} disabled={habit.done === null || habit.busy}
                    aria-label={`${displayLabel}, ${habit.done === null ? t({ en: "status unavailable", bn: "অবস্থা জানা যায়নি" }) : habit.done ? t({ en: "done today", bn: "আজ করা হয়েছে" }) : t({ en: "not yet today", bn: "আজ এখনও করা হয়নি" })}`} onClick={() => void habitAction(habit, habit.done ? "completion_undone" : "completed")}><Check size={16} strokeWidth={3} aria-hidden="true" /></button>
                  <span className="hmark habit-mark" aria-hidden="true" style={{ flex: "none", alignSelf: "center" }}>{markFor(habit.icon)}</span><span className="habit-body" style={{ minWidth: 0 }}><b className="hl habit-title">{displayLabel}</b><br />
                    <span className="xs mu" id={`habit-status-${habit.id}`}>{habit.done === null ? t({ en: "Status unavailable — try again above", bn: "অবস্থা জানা যায়নি — ওপরে আবার চেষ্টা করুন" }) : habit.done ? t({ en: "Done today", bn: "আজ করা হয়েছে" }) : t({ en: "Not yet today", bn: "আজ এখনও করা হয়নি" })}
                      {habit.events.length > 0 && <> · <details className="more" style={{ display: "inline" }}><summary className="habit-history-summary">{t({ en: "history", bn: "ইতিহাস" })}</summary>
                        <div>{[...habit.events].sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at)).map(event => `${eventWord(event.event_type)} ${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(event.occurred_at))}`).join(" · ")} ({language === "bn" ? `সর্বশেষ ${(100).toLocaleString(locale)} টি রাখা হয়` : `newest ${(100).toLocaleString(locale)} kept`})</div></details></>}
                    </span></span>
                  {confirmArchiveId === habit.id ? (
                    <span className="row habit-archive-confirm" style={{ gap: 6, gridColumn: "1 / -1", flexWrap: "wrap", alignItems: "center" }}>
                      <span className="xs">{t({ en: "Archive this habit? It cannot be brought back from here yet, but you can add it again later.", bn: "এই অভ্যাসটি আর্কাইভ করবেন? এখান থেকে এখনও ফেরানো যায় না, তবে পরে আবার যোগ করতে পারবেন।" })}</span>
                      <button type="button" autoFocus className="link plain xs" style={{ minHeight: 44, paddingInline: 8 }} disabled={habit.busy}
                        aria-label={`${t({ en: "Yes, archive habit", bn: "হ্যাঁ, অভ্যাসটি আর্কাইভ করুন" })}: ${displayLabel}`}
                        onClick={() => void habitAction(habit, "archived")}>{t({ en: "Archive", bn: "আর্কাইভ করুন" })}</button>
                      <button type="button" className="link plain xs" style={{ minHeight: 44, paddingInline: 8 }} disabled={habit.busy}
                        aria-label={`${t({ en: "Keep habit", bn: "অভ্যাসটি রাখুন" })}: ${displayLabel}`}
                        onClick={() => setConfirmArchiveId(null)}>{t({ en: "Keep", bn: "রাখুন" })}</button>
                    </span>
                  ) : (
                    <button type="button" className="link plain xs habit-archive" style={{ color: "var(--mu)", minHeight: 44, paddingInline: 8, alignSelf: "center", whiteSpace: "normal" }} disabled={habit.busy} aria-label={`${t({ en: "Archive habit", bn: "অভ্যাসটি আর্কাইভ করুন" })}: ${displayLabel}`} onClick={() => setConfirmArchiveId(habit.id)}>{t({ en: "Archive", bn: "আর্কাইভ" })}</button>
                  )}
                </div>
                );
              })}
          </div>
          <form className="hadd habit-add" style={{ flexWrap: "wrap" }} onSubmit={event => { event.preventDefault(); void addHabit(); }}>
          <div className="symr habit-add-symbols" style={{ flexBasis: "100%", flexWrap: "wrap" }} role="group" aria-label={t({ en: "Habit symbol", bn: "অভ্যাসের প্রতীক" })}>
            {symbols.map(item => <button key={item.icon} type="button" className="habit-add-symbol" style={{ width: 44, height: 44, flex: "none" }} aria-label={`${t({ en: "Symbol", bn: "প্রতীক" })}: ${t(item.label)}`} aria-pressed={symbol === item.icon} onClick={() => { setSymbol(item.icon); setHabitError(null); }}>{item.mark}</button>)}
          </div>
            <input className="habit-add-input" style={{ flex: "1 1 10em", minWidth: 0, minHeight: 44 }} value={name}
              aria-label={t({ en: "New habit", bn: "নতুন অভ্যাস" })}
              aria-invalid={habitError || name.trim().length > MAX_HABIT_CHARS ? true : undefined}
              aria-describedby="habit-add-hint"
              placeholder={t({ en: "Write a habit name", bn: "অভ্যাসের নাম লিখুন" })}
              onChange={event => { setName(event.target.value); setHabitError(null); setHabitNotice(null); }} />
            <button type="submit" className="btn p habit-add-button" style={{ flex: "none", minHeight: 44 }} aria-label={t({ en: "Add habit", bn: "অভ্যাস যোগ করুন" })} disabled={!name.trim() || habitBusy || habits.length >= 100}><Plus size={16} aria-hidden="true" /> {t({ en: "Add", bn: "যোগ" })}</button>
          </form>
          <p id="habit-add-hint" className="xs mu habit-add-hint">
            {t({ en: "For example: feet up after lunch. ", bn: "যেমন: দুপুরের পর পা উঁচু করা। " })}
            <span aria-live="polite" className="num">{characterCount(name.trim().length, MAX_HABIT_CHARS, t({ en: "characters", bn: "অক্ষর" }), language)}</span>
          </p>
          {(habitError || name.trim().length > MAX_HABIT_CHARS) && (
            <p className="sm habit-error" role="alert">
              {habitError ? t(habitError) : t({
                en: `Keep the habit name to ${MAX_HABIT_CHARS.toLocaleString(locale)} characters or fewer. Nothing was cut or saved.`,
                bn: `অভ্যাসের নাম ${MAX_HABIT_CHARS.toLocaleString(locale)} অক্ষর বা তার কম রাখুন। কিছু কাটা বা সংরক্ষণ করা হয়নি।`,
              })}
            </p>
          )}
          {habits.length >= 100 && <p className="sm habit-error" role="status">{t({ en: `You have ${(100).toLocaleString(locale)} habits, the most this list holds. Archive one before adding another.`, bn: `আপনার ${(100).toLocaleString(locale)} টি অভ্যাস আছে, এই তালিকায় সর্বোচ্চ এতগুলোই থাকে। নতুন যোগ করার আগে একটি আর্কাইভ করুন।` })}</p>}
          <p className="xs mu" style={{ marginTop: 8 }}>{t({ en: "Not medical advice. Want a nudge? ", bn: "চিকিৎসা-পরামর্শ নয়। মনে করিয়ে দিতে চান? " })}<a href="#share">{t({ en: "Reminders", bn: "রিমাইন্ডার" })}</a></p>
        </div>
      </div>
      {children}
    </section>
  );
}
