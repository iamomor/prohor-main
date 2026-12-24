"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MicButton } from "./voice/MicButton";
import { useLanguage } from "@/i18n/use-language";
import type { FoodStage } from "./nutrition";
import { deleteWellnessToday, saveWellnessEntry, shusthotaErrorCopy } from "./api";
import { bdDigits } from "./V6Ui";
import { characterCount, deviceDateWords } from "./format";
import { deviceKey, ensureDeviceOwner, subscribeDeviceOwner } from "./device-prefs";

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
/** Today's already-saved check-in, passed by value so the form can reflect it. */
export type RecordedCheckIn = { mood: Mood | null; energy: Energy | null; activityNote: string | null; restNote: string | null };
type Answers = { mood: Mood | null; energy: Energy | null; activity: Activity | null; activityNote: string | null; rest: string };
const emptyAnswers: Answers = { mood: null, energy: null, activity: null, activityNote: null, rest: "" };
const sameAnswers = (a: Answers, b: Answers) =>
  a.mood === b.mood && a.energy === b.energy && a.activity === b.activity
  && a.activityNote === b.activityNote && a.rest === b.rest;
const answersOf = (recorded: RecordedCheckIn): Answers => ({
  mood: recorded.mood,
  energy: recorded.energy,
  activity: (Object.keys(storedActivity) as Activity[]).find(key => storedActivity[key] === recorded.activityNote) ?? null,
  // A note this form does not recognise (older wording, another surface) is
  // kept exactly as saved; saving must never silently erase it.
  activityNote: recorded.activityNote,
  rest: recorded.restNote ?? "",
});

export function CheckIn({ stage, onSaved, onCleared, onMood, recordedMood, recorded, recordedLoaded = false, recordedLoadFailed = false, demoAccount = false }: {
  stage: FoodStage; onSaved?: (saved: RecordedCheckIn) => void; onCleared?: () => void; onMood?: (mood: Mood | null) => void;
  recordedMood?: string | null; recorded?: RecordedCheckIn | null;
  /** True only once today's saved entry has actually loaded. Until then (or
   * if that load failed) "no recorded entry" is unknown, not a fact: Save and
   * Clear stay disabled while loading, and clearing always asks first. */
  recordedLoaded?: boolean;
  /** The load of today's saved entry failed, so whether one exists is unknown. */
  recordedLoadFailed?: boolean;
  /** Demo/test account: only then is a save called a test entry. */
  demoAccount?: boolean;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const submitting = useRef(false);
  const [mood, setMoodState] = useState<Mood | null>(null);
  const [energy, setEnergy] = useState<Energy | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [activityNote, setActivityNote] = useState<string | null>(null);
  const [rest, setRest] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [saved, setSaved] = useState(false);
  // The answers known to be saved on the server (from the recorded entry, or
  // from a save in this visit). Save stays disabled while the form still
  // matches them, and re-enables as soon as anything changes.
  const [baseline, setBaseline] = useState<Answers | null>(null);
  // One submission keeps one retry key and timestamp until it succeeds, so a
  // retry after a lost response returns the first entry instead of saving a
  // duplicate. Editing the answers changes the fingerprint and starts a new
  // submission with a fresh key.
  const pendingSave = useRef<{ key: string; fingerprint: string; occurredAt: string } | null>(null);
  // Unsaved check-in draft, owner-namespaced like the diary draft: a reload
  // must not lose her answers, and the next user of a shared device must
  // never see them. Same Dhaka day only; cleared on save/clear.
  const draftKeyRef = useRef<string | null>(null);
  const draftRestoredRef = useRef(false);
  function clearDraft() {
    try { if (draftKeyRef.current) window.localStorage.removeItem(draftKeyRef.current); } catch { /* ignore */ }
  }
  useEffect(() => {
    let cancelled = false;
    const apply = () => {
      if (cancelled) return;
      const key = deviceKey("prohor-shusthota-checkin-draft-v1");
      if (!key) {
        if (draftKeyRef.current !== null) {
          draftKeyRef.current = null;
          draftRestoredRef.current = false;
          setMoodState(null); setEnergy(null); setActivity(null); setActivityNote(null); setRest("");
        }
        return;
      }
      if (key === draftKeyRef.current) return;
      const firstOwner = draftKeyRef.current === null;
      draftKeyRef.current = key;
      if (!firstOwner) {
        draftRestoredRef.current = false;
        setMoodState(null); setEnergy(null); setActivity(null); setActivityNote(null); setRest("");
      }
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { day?: string; answers?: Answers };
        const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.now());
        if (parsed.day !== todayKey || !parsed.answers) { window.localStorage.removeItem(key); return; }
        const a = parsed.answers;
        draftRestoredRef.current = true;
        setMoodState(a.mood ?? null);
        setEnergy(a.energy ?? null);
        setActivity(a.activity ?? null);
        setActivityNote(a.activityNote ?? null);
        setRest(typeof a.rest === "string" ? a.rest.slice(0, 1000) : "");
        if (a.energy || a.activity || a.activityNote || a.rest) setOpen(true);
      } catch { /* storage unavailable */ }
    };
    void ensureDeviceOwner().then(apply);
    const off = subscribeDeviceOwner(apply);
    return () => { cancelled = true; off(); };
  }, []);
  const [message, setMessage] = useState<{ kind: "ok" | "cleared" | "error" | "hint"; text: Words } | null>(null);
  const [sleep, setSleep] = useState<Sleep>(null);

  // Sleep from Google Health, only if she connected it in Jibonrekha. It is shown as information; nothing is written from it.
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/google-health/wellbeing?days=7", { cache: "no-store", signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then((body: { days?: { date: string; minutes: number }[] } | null) => {
        const latest = [...(body?.days ?? [])]
          .filter(day => Number.isFinite(day.minutes) && day.minutes >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(day.date))
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        if (latest) setSleep({ minutes: latest.minutes, date: latest.date });
      })
      .catch(() => { /* not connected or signed out: the line simply does not show */ });
    return () => controller.abort();
  }, []);

  // Any new action retires the previous success/error/hint message, so a
  // stale "Saved" or empty-save hint never sits next to changed answers.
  // Any edit retires a pending clear confirmation: it was asked about the
  // answers as they were, and must never delete a just-saved check-in.
  const touch = () => { setMessage(null); setConfirmingClear(false); };
  const setMood = (next: Mood | null) => { setMoodState(next); touch(); };
  const chooseEnergy = (next: Energy | null) => { setEnergy(next); touch(); };
  const chooseActivity = (next: Activity | null) => { setActivity(next); setActivityNote(next ? storedActivity[next] : null); touch(); };
  // Notify the parent whenever the mood actually changes, whether by a tap,
  // clearing, or reflecting the saved entry below.
  const notifiedMood = useRef<Mood | null>(null);
  useEffect(() => {
    if (notifiedMood.current !== mood) { notifiedMood.current = mood; onMood?.(mood); }
  }, [mood, onMood]);
  const hasAnswers = Boolean(mood || energy || activity || activityNote || rest.trim());
  const answers: Answers = { mood, energy, activity, activityNote, rest };
  const recordedAnswers = recorded ? answersOf(recorded) : null;
  const savedAnswers = baseline ?? recordedAnswers;
  const dirty = savedAnswers ? !sameAnswers(answers, savedAnswers) : hasAnswers;
  // A recorded check-in with nothing changed must not be saved again as a
  // duplicate; any change (a different face, energy, activity or rest note)
  // makes Save available again.
  const saveBlocked = savedAnswers !== null && !dirty;
  useEffect(() => {
    const key = draftKeyRef.current;
    if (!key) return;
    try {
      if (dirty && hasAnswers) {
        const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.now());
        window.localStorage.setItem(key, JSON.stringify({ day, answers }));
      } else if (!dirty) {
        window.localStorage.removeItem(key);
      }
    } catch { /* draft simply is not kept */ }
    // answers is rebuilt each render; its fields are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, hasAnswers, mood, energy, activity, activityNote, rest]);

  // Reflect today's saved check-in in the form when it arrives (page load or
  // a refresh after save/clear): the saved face shows pressed, with its
  // energy, activity and rest note. Unsaved edits are never overwritten, and
  // a recorded entry that disappears (cleared) empties an untouched form.
  const recordedKey = recorded ? JSON.stringify(recorded) : null;
  // Adjust state during render when the recorded entry changes (React's
  // recommended alternative to syncing props in an effect). The undefined
  // sentinel makes the first render reflect an already-recorded entry too.
  const [prevRecordedKey, setPrevRecordedKey] = useState<string | null | undefined>(undefined);
  if (recordedKey !== prevRecordedKey) {
    setPrevRecordedKey(recordedKey);
    const next = recordedKey ? answersOf(JSON.parse(recordedKey) as RecordedCheckIn) : null;
    if (next && sameAnswers(answers, next)) {
      setBaseline(next);
    } else if (baseline && next && sameAnswers(answers, baseline)) {
      // The form still shows the answers this visit confirmed saved, but the
      // recorded prop disagrees — e.g. it was merged newest-non-null across
      // today's entries, resurrecting a mood/energy/activity/rest field she
      // deliberately cleared and saved as an explicit null. The confirmed
      // save wins; do not put the cleared field back.
    } else {
      const untouched = baseline ? sameAnswers(answers, baseline) : sameAnswers(answers, emptyAnswers);
      if (untouched) {
        setBaseline(next);
        setMoodState(next?.mood ?? null);
        setEnergy(next?.energy ?? null);
        setActivity(next?.activity ?? null);
        setActivityNote(next?.activityNote ?? null);
        setRest(next?.rest ?? "");
        // Saved energy/activity/rest must not hide behind the reveal.
        if (next && (next.energy || next.activity || next.activityNote || next.rest)) setOpen(true);
        if (!next) setSaved(false);
      }
    }
  }
  const face = faces.find(item => item.value === mood);
  const energyLabel = energyBars.find(item => item.value === energy)?.label;
  const activityLabel = activities.find(item => item.value === activity)?.label;
  const hours = sleep ? Math.floor(sleep.minutes / 60) : 0;

  // Clear answers must remove today's saved check-in on the server too, not just
  // reset this form; otherwise the rail and history keep showing it. When a
  // saved entry exists, the first tap only asks for confirmation below; an
  // unsaved form clears directly.
  const hasSavedEntry = saved || baseline !== null || Boolean(recorded) || Boolean(recordedMood);
  // While today's entry is still loading, neither Save nor Clear may act on
  // the false "nothing saved yet" state. After a failed load the entry's
  // existence is unknown, so clearing still asks first (below).
  const recordedLoading = !recordedLoaded && !recordedLoadFailed;
  // Known-empty state: the clear/delete action stays visible but disabled
  // with its reason, instead of vanishing or acting on nothing.
  const nothingToClear = recordedLoaded && !hasSavedEntry && !hasAnswers;
  function requestClear() {
    if (clearing || saving || submitting.current || recordedLoading) return;
    // Skip the confirmation only when the load succeeded AND there is
    // definitely no saved entry to delete.
    if ((!recordedLoaded || hasSavedEntry) && !confirmingClear) { setConfirmingClear(true); setMessage(null); return; }
    void clear();
  }
  async function clear() {
    if (clearing || saving || submitting.current) return;
    submitting.current = true;
    setClearing(true);
    setMessage(null);
    try {
      const count = await deleteWellnessToday();
      setMood(null); setEnergy(null); setActivity(null); setActivityNote(null); setRest(""); setSaved(false); setBaseline(null); clearDraft();
      pendingSave.current = null;
      setMessage(count > 0
        ? { kind: "cleared", text: { en: "All of today's check-ins have been cleared.", bn: "আজকের সব খোঁজখবর মুছে দেওয়া হয়েছে।" } }
        : null);
      onCleared?.();
    } catch (error) {
      setMessage({ kind: "error", text: shusthotaErrorCopy(error, "delete") });
    } finally {
      submitting.current = false;
      setClearing(false);
      setConfirmingClear(false);
    }
  }
  async function save() {
    if (saving || clearing || submitting.current || saveBlocked || recordedLoading) return;
    if (!hasAnswers) {
      // Clearing the last remaining field cannot be saved as an entry (the
      // contract requires at least one field), so it goes through the same
      // confirmed clear as "Clear answers" instead of a dead-end hint.
      // With nothing saved before, the empty-save guard still applies.
      if (hasSavedEntry) { setMessage(null); setConfirmingClear(true); }
      else setMessage({ kind: "hint", text: { en: "Tap a face first, or write a note.", bn: "আগে একটি মুখ বেছে নিন, অথবা একটি নোট লিখুন।" } });
      return;
    }
    submitting.current = true;
    setSaving(true);
    setMessage(null);
    // Every field is sent explicitly: a deselected mood/energy/activity or
    // an emptied rest note is an explicit null, so this save clears that one
    // field while the others are preserved exactly as shown. The rest note
    // goes exactly as written, blank lines included; only a note with
    // nothing but whitespace counts as cleared.
    const answers = { mood, energy, activityNote: activity ? storedActivity[activity] : activityNote, restNote: rest.trim() ? rest : null };
    const fingerprint = JSON.stringify(answers);
    if (!pendingSave.current || pendingSave.current.fingerprint !== fingerprint)
      pendingSave.current = { key: crypto.randomUUID(), fingerprint, occurredAt: new Date().toISOString() };
    const submission = pendingSave.current;
    try {
      await saveWellnessEntry({ ...answers, occurredAt: submission.occurredAt }, { retryKey: submission.key });
      pendingSave.current = null;
      setSaved(true);
      setConfirmingClear(false);
      clearDraft();
      setBaseline({ mood, energy, activity, activityNote: answers.activityNote, rest });
      setMessage({ kind: "ok", text: demoAccount
        ? { en: "Saved. The server confirmed this test entry.", bn: "সংরক্ষিত। সার্ভার এই পরীক্ষামূলক এন্ট্রি নিশ্চিত করেছে।" }
        : { en: "Saved. Your check-in is recorded.", bn: "সংরক্ষিত। আপনার খোঁজখবর রাখা হয়েছে।" } });
      onSaved?.({ mood, energy, activityNote: answers.activityNote, restNote: answers.restNote });
    } catch (error) {
      setMessage({ kind: "error", text: shusthotaErrorCopy(error, "save") });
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
        <span className="tag" aria-live="polite">{saved && !dirty ? t({ en: "Saved", bn: "সংরক্ষিত" }) : savedAnswers && !dirty ? t({ en: "Check-in recorded today", bn: "আজকের অনুভূতি রাখা আছে" }) : recordedLoading ? t({ en: "Loading today's check-in…", bn: "আজকের খোঁজখবর আনা হচ্ছে…" }) : recordedLoadFailed && !savedAnswers ? t({ en: "Could not check today's saved check-in", bn: "আজকের সংরক্ষিত খোঁজখবর যাচাই করা যায়নি" }) : t({ en: "Not saved yet", bn: "এখনও সংরক্ষিত হয়নি" })}</span>
      </div>
      <div className="faces" role="group" aria-label={t({ en: "How you feel", bn: "আপনার অনুভূতি" })}>
        {faces.map(item => (
          <button key={item.value} type="button" className="face" aria-pressed={mood === item.value} disabled={saving || clearing}
            style={{ "--fc": item.color } as React.CSSProperties}
            onClick={() => setMood(mood === item.value ? null : item.value)}>
            <span className="blob"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true" style={{ color: "var(--tx)" }}>{eyes}{item.mouth}</svg></span>
            {w(item.label)}
          </button>
        ))}
      </div>
      <p className="said" aria-live="polite">
        {!face && (energyLabel || activityLabel || activityNote || rest.trim()) && <>
          {[energyLabel ? `${t({ en: "Energy", bn: "শক্তি" })} ${w(energyLabel).toLowerCase()}` : null,
            activityLabel ? w(activityLabel) : activityNote,
            rest.trim() ? t({ en: "A rest note is written.", bn: "বিশ্রামের নোট লেখা আছে।" }) : null].filter(Boolean).join(" · ")}
        </>}
        {face && <>
          {`${t({ en: "Today you feel", bn: "আজ আপনি অনুভব করছেন" })} ${w(face.label).toLowerCase()}${energyLabel ? `${t({ en: ", energy", bn: ", শক্তি" })} ${w(energyLabel).toLowerCase()}` : ""}${activityLabel ? `, ${w(activityLabel).toLowerCase()}` : ""}. ${w(face.reply)}`}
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
                return <button key={bar.value} type="button" className="lvl" disabled={saving || clearing} aria-pressed={energy === bar.value}
                  style={{ width: "auto", minWidth: 56, minHeight: 72 }}
                  onClick={() => chooseEnergy(energy === bar.value ? null : bar.value)}><i style={{ height: 16 + index * 12, background: reached ? "var(--pr)" : undefined }} aria-hidden="true" /><span>{w(bar.label)}</span></button>;
              })}
            </div>
                        <button type="button" className="link plain sm" style={{ minHeight: 44 }} aria-pressed={energy === "prefer_not_to_say"} disabled={saving || clearing} onClick={() => chooseEnergy(energy === "prefer_not_to_say" ? null : "prefer_not_to_say")}>{t({ en: "Prefer not to say", bn: "বলতে চাই না" })}</button>
          </div>
          <div>
            <h3>{t({ en: "Activity today", bn: "আজকের কাজকর্ম" })}</h3>
            {!activity && activityNote && <p className="sm mu" style={{ marginBottom: 8 }}>{t({ en: "Saved activity note: ", bn: "সংরক্ষিত কাজকর্মের নোট: " })}{activityNote}</p>}
            <div className="chips" role="group" aria-label={t({ en: "Activity today", bn: "আজকের কাজকর্ম" })}>
              {activities.map(item => <button key={item.value} type="button" className="chip" style={{ minHeight: 44 }} disabled={saving || clearing} aria-pressed={activity === item.value} onClick={() => chooseActivity(activity === item.value ? null : item.value)}>{w(item.label)}</button>)}
            </div>
          </div>
          <div>
            <h3>{t({ en: "Rest", bn: "বিশ্রাম" })}</h3>
            {stage === "after_birth" && <p className="device"><span className="src"><b>{t({ en: "Recovery", bn: "সুস্থ হয়ে ওঠা" })}</b> · {t({ en: "Jibonrekha", bn: "জীবনরেখা" })}</span><br />{t({ en: "Body symptoms after birth go in your ", bn: "প্রসবের পরের শারীরিক লক্ষণ লিখুন আপনার " })}<a href="/app/jibonrekha">{t({ en: "recovery notes", bn: "রিকভারি নোটে" })}</a>{t({ en: ", not here.", bn: ", এখানে নয়।" })}</p>}
            {sleep && <p className="device"><span className="src"><b>Google Health</b> · {t({ en: "via Jibonrekha", bn: "জীবনরেখার মাধ্যমে" })}</span><br />{t({ en: "Sleep ", bn: "ঘুম " })}{t(deviceDateWords(sleep.date, language))}{" "}<b>{bdDigits(hours, language)} {t({ en: "h", bn: "ঘ" })} {bdDigits(sleep.minutes % 60, language)} {t({ en: "m", bn: "মি" })}</b></p>}
            <textarea className="restnote" data-private value={rest} maxLength={1000} rows={2} disabled={saving || clearing} onChange={event => { setRest(event.target.value); touch(); }}
              aria-label={t({ en: "A note about rest", bn: "বিশ্রাম নিয়ে একটি নোট" })} placeholder={t({ en: "A note about rest, in your words", bn: "নিজের কথায় বিশ্রাম নিয়ে একটি নোট" })} data-voice-target="shusthota" />
            <p className="xs mu"><span className="num">{characterCount(rest.length, 1000, t({ en: "characters", bn: "অক্ষর" }), language)}</span> · {t({ en: "a note, not sleep tracking", bn: "এটি নোট, ঘুমের ট্র্যাকিং নয়" })}</p>
            <MicButton onText={words => { setRest(current => (current && !/\s$/.test(current) ? current + " " + words : current + words).slice(0, 1000)); touch(); }} />
          </div>
        </div>
      )}
      <div className="row" style={{ marginTop: 18 }}>
        <button type="button" className="btn p" onClick={() => void save()} disabled={saving || clearing || saveBlocked || recordedLoading} aria-describedby={saveBlocked ? `${id}-save-blocked` : recordedLoading ? `${id}-save-loading` : undefined}
          style={saving || clearing || saveBlocked || recordedLoading ? { opacity: 0.45, cursor: "not-allowed" } : undefined}>{saving ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" }) : t({ en: "Save how I feel", bn: "আমার অনুভূতি সংরক্ষণ করুন" })}</button>
        {saveBlocked && <span className="xs mu" id={`${id}-save-blocked`}>{t({ en: "Already saved as shown. Change something to save again.", bn: "দেখানো অবস্থাতেই সংরক্ষিত আছে। আবার সংরক্ষণ করতে কিছু বদলান।" })}</span>}
        {recordedLoading && <span className="xs mu" id={`${id}-save-loading`}>{t({ en: "Loading today's check-in first…", bn: "আগে আজকের খোঁজখবর আনা হচ্ছে…" })}</span>}
        <button type="button" className="link plain" aria-expanded={open} aria-controls="ext" onClick={() => setOpen(value => !value)}>{open ? t({ en: "− Fewer questions", bn: "− কম প্রশ্ন" }) : t({ en: "+ Energy, activity and rest", bn: "+ শক্তি, কাজকর্ম ও বিশ্রাম" })}</button>
        <button type="button" className="link plain" style={{ color: "var(--mu)" }}
          disabled={clearing || saving || recordedLoading || nothingToClear}
          aria-describedby={nothingToClear ? `${id}-nothing-to-clear` : undefined}
          onClick={requestClear}>{clearing ? t({ en: "Clearing…", bn: "মোছা হচ্ছে…" }) : t({ en: "Clear answers", bn: "উত্তর মুছে দিন" })}</button>
        {nothingToClear && <span className="xs mu" id={`${id}-nothing-to-clear`}>{t({ en: "Nothing saved yet to clear.", bn: "মোছার মতো এখনও কিছু সংরক্ষিত নেই।" })}</span>}
      </div>
      {confirmingClear && (
        <div className="row" style={{ marginTop: 10 }} role="group" aria-label={t({ en: "Confirm clearing all of today's check-ins", bn: "আজকের সব খোঁজখবর মোছা নিশ্চিত করুন" })}>
          <span className="sm">{t({ en: "This deletes all of today's saved check-ins. It cannot be undone.", bn: "এতে আজকের সংরক্ষিত সব খোঁজখবর মুছে যাবে। এটি ফেরানো যাবে না।" })}</span>
          <button type="button" autoFocus className="btn p" disabled={clearing || saving} onClick={() => void clear()}
            style={clearing || saving ? { opacity: 0.45, cursor: "not-allowed" } : undefined}>{clearing ? t({ en: "Clearing…", bn: "মোছা হচ্ছে…" }) : t({ en: "Yes, clear it", bn: "হ্যাঁ, মুছে দিন" })}</button>
          <button type="button" className="link plain" disabled={clearing || saving} onClick={() => { setConfirmingClear(false); touch(); }}>{t({ en: "Keep it", bn: "রেখে দিন" })}</button>
        </div>
      )}
      <p className="sm" role={message?.kind === "error" ? "alert" : "status"} style={{ marginTop: 8, color: message?.kind === "error" ? "var(--warn)" : undefined }}>
        {message ? t(message.text) : null}{message?.kind === "ok" && <> <a href="#history">{t({ en: "Find it in Looking back", bn: "দেখুন ‘পেছনে ফিরে দেখা’ অংশে" })}</a>.</>}
      </p>
      <p className="sm" style={{ marginTop: 6 }}>{t({ en: "Need a pause? ", bn: "একটু থামতে চান? " })}<a href="#calm">{t({ en: "Take a quiet moment", bn: "একটু শান্ত সময় নিন" })}</a></p>
    </section>
  );
}
