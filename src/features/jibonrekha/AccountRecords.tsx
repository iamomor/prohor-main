"use client";

import { ReadAloudButton } from "@/features/adapt";
import Link from "next/link";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Baby, CalendarDays, CalendarPlus, ChevronRight, HeartHandshake, Info, MapPin, MessageCircle, PenLine, Plus, Printer, ShieldCheck } from "lucide-react";
import { AreaNav, areas, type Area } from "./studio/AreaNav";
import { BabyStudio } from "./studio/BabyStudio";
import { JourneyTimeline } from "./studio/JourneyTimeline";
import { MemoriesPanel } from "./studio/MemoriesPanel";
import { BirthPlanPanel } from "./care-plan/BirthPlanPanel";
import { VisitPrepPanel } from "./care-plan/VisitPrepPanel";
import { CarePassportPanel } from "./care-plan/CarePassportPanel";
import { PostpartumHero, PreparationHero } from "./studio/StageHeroes";
import { RecoveryPanel } from "./RecoveryPanel";
import { BabyPanel } from "./BabyPanel";
import { recoveryNoteStart, type RecoveryTopicId } from "./postpartum";
import { stageOn } from "./life-stage";
import { careForWeek } from "./care-guide-data";

import { PregnancyHero } from "./PregnancyHero";
import { DateField } from "./DateField";
import { FeelingRow, TodayHero } from "./studio/TodayParts";
import { AreaGrid, LifelineBar, ModuleHeader, RailBlock, RailRow, RailSoft, RailSteps, useDeviceDay, type LifeStage } from "./studio/ModuleShell";
import { GoogleHealthDrawer, GoogleHealthNotSetUp } from "./google-health/GoogleHealthDrawer";
import { RecentMeasures, series } from "./RecentMeasures";
import { DailyTracker } from "./DailyTracker";
import { CareGuide } from "./CareGuide";
import { AccountVisitPack } from "./AccountVisitPack";
import { GettingStarted } from "./FamilyProfiles";
import { accountJourney } from "./account-journey";
import { filterAccountHistory } from "./account-history";
import type { GuideSelection } from "./account-records-model";

import { accountSourceLabel } from "./account-provenance";
import { recordKindLabel, useL } from "./use-l";
import { ActionTile, Segmented, SubviewHeader, ViewSwitch, ui } from "./jibonrekha-ui";


import { selectAccountPregnancy as selectAccountPregnancyFn } from "./account-records-model";




type Pregnancy = {
  id: string;
  label: string;
  estimated_due_date: string | null;
  last_menstrual_period_date: string | null;
};
type Baby = {
  id: string;
  pregnancy_id: string | null;
  label: string;
  birth_date: string | null;
};
type Observation = {
  id: string;
  subject: "mother" | "baby";
  pregnancy_id?: string | null;
  baby_id?: string;
  kind: string;
  value: string;
  unit: string | null;
  observed_at: string;
  source: string;
  verification: string;
  source_note?: string | null;
};
type Condition = {
  id: string;
  pregnancy_id: string | null;
  label: string;
  documented_at: string;
  source_note: string | null;
};
type SymptomNote = {
  id: string;
  pregnancy_id: string | null;
  note: string;
  occurred_at: string;
};
type Visit = {
  id: string;
  subject: "mother" | "baby";
  pregnancy_id: string | null;
  baby_id: string | null;
  occurred_at: string;
  place_note: string | null;
  note: string | null;
};
type Correction = {
  id: string;
  subject: "mother" | "baby";
  old_observation_id: string;
  new_observation_id: string;
  reason: string;
  corrected_at: string;
};
type Records = {
  pregnancies: Pregnancy[];
  babies: Baby[];
  observations: Observation[];
  conditions: Condition[];
  symptomNotes: SymptomNote[];
  visits: Visit[];
  corrections: Correction[];
};

const choices = {
  mother: [
    ["weight", "kg"],
    ["temperature", "Cel"],
    ["blood_pressure", "mm[Hg]"],
    ["hemoglobin", "g/dL"],
    ["glucose", "mmol/L"],
    ["note", ""],
  ],
  baby: [
    ["weight", "kg"],
    ["temperature", "Cel"],
    ["fetal_heart_rate", "/min"],
    ["note", ""],
  ],
} as const;

const unitOptions: Record<string, string[]> = {
  weight: ["kg", "g"],
  temperature: ["Cel", "[degF]"],
  glucose: ["mmol/L", "mg/dL"],
};

type Task = "home" | "guide" | "share" | "observation" | "pregnancy" | "baby" | "note" | "visit" | "records";

type RecordsTab = "measures" | "notes" | "visits" | "profiles";

const taskCopy: Record<Exclude<Task, "home" | "guide" | "share">, { title: string; description: string; titleEn: string; descriptionEn: string }> = {
  observation: { title: "মাপ বা নোট যোগ করুন", description: "কার নথি বেছে নিন, মান লিখুন, তারপর দেখে সংরক্ষণ করুন। প্রতিটি মানের তারিখ ও উৎস থাকে।", titleEn: "Add a measurement or note", descriptionEn: "Choose whose record it belongs to, enter the value, review it, then save. Each entry keeps its date and source." },
  records: { title: "ইতিহাস", description: "মা ও শিশুর নথি আলাদা থাকে। প্রতিটি মানের উৎস দেখা যায়; সংশোধন করলে আগের মানও রাখা থাকে।", titleEn: "History", descriptionEn: "Maternal and baby records stay separate. Each value shows its source; corrections preserve the earlier value." },
  pregnancy: { title: "গর্ভকালের নথি যোগ করুন", description: "আপনি যে তারিখ লিখবেন সেটাই রাখা হয়। প্রহর ক্লিনিক্যাল প্রসবের তারিখ হিসাব বা নিশ্চিত করে না।", titleEn: "Add a pregnancy record", descriptionEn: "The date you enter is kept. PROHOR does not calculate or confirm a clinical due date." },
  baby: { title: "শিশুর নথি যোগ করুন", description: "প্রতিটি শিশুর নথি আলাদা। একই গর্ভকালের সঙ্গে একাধিক শিশু যুক্ত করা যায়।", titleEn: "Add a baby record", descriptionEn: "Each baby has a separate record. More than one baby can be linked to the same pregnancy." },
  note: { title: "স্বাস্থ্য নোট লিখুন", description: "এটি আপনার নিজের লেখা। কোনো রোগনির্ণয় তৈরি হয় না।", titleEn: "Write a health note", descriptionEn: "This is your own note. It does not create a diagnosis." },
  visit: { title: "ভিজিট লিখুন", description: "যে ভিজিট হয়ে গেছে তার কথা রাখুন। এটি অ্যাপয়েন্টমেন্ট বুক করে না, সেবাদাতাকে কিছু পাঠায় না।", titleEn: "Record a visit", descriptionEn: "Keep a note about a visit that happened. This does not book an appointment or send anything to a provider." },

};
const subjectOptions = [{ value: "mother" as const, label: "মা" }, { value: "baby" as const, label: "শিশু" }];
const pageSize = 10;


function today() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en", {
      timeZone: "Asia/Dhaka",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function formatBnDate(value: string) {
  return new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(value));
}
function formatBnDay(value: string) {
  return new Intl.DateTimeFormat("bn-BD", { dateStyle: "long", timeZone: "Asia/Dhaka" }).format(new Date(value));
}

const bengaliNumber = (value: number) => new Intl.NumberFormat("bn-BD").format(value);
/** Small text tag, as in the prototype: "মা" or "শিশু". Text, not colour alone, tells them apart. */
const subjectMark = (subject: "mother" | "baby") => subject === "mother"
  ? <span className="rounded-md bg-pro-surface px-2 py-px text-[0.7rem] font-bold text-pro-primary" aria-hidden="true">মা</span>
  : <span className="rounded-md bg-pro-accent/20 px-2 py-px text-[0.7rem] font-bold text-pro-accent" aria-hidden="true">শিশু</span>;
function provenanceClass(item: Observation) {
  if (item.source === "document_extracted" && item.verification !== "user_verified") return `${ui.tag} border-[1.5px] border-dashed border-pro-warning bg-pro-warning-soft text-pro-warning`;
  if (item.source === "document_extracted") return `${ui.tag} border-[1.5px] border-dashed border-pro-control-border`;
  if (item.verification === "clinician_confirmed") return `${ui.tag} bg-pro-success-soft text-pro-success`;
  return ui.tag;
}

export function AccountRecords({ connectedWellbeing }: { connectedWellbeing?: ReactNode } = {}) {
  const L = useL();
  // Re-renders at midnight so every date-based figure (week, days left) moves on by itself.
  const deviceDay = useDeviceDay();
  // Area content renders only after records load in the browser, so reading the URL here cannot mismatch the server render.
  const [area, setArea] = useState<Area>(() => {
    if (typeof window === "undefined") return "today";
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("area");
    // Links to the Google Health card and the return from Google's sign-in land in Wellbeing.
    if (window.location.hash === "#google-health" || params.has("googleHealth")) return "wellbeing";
    return wanted && (areas as readonly string[]).includes(wanted) ? wanted as Area : "today";
  });
  const changeArea = useCallback((next: Area) => {
    setArea(next);
    const url = new URL(window.location.href);
    url.searchParams.set("area", next);
    url.hash = next === "wellbeing" && window.location.hash === "#google-health" ? "#google-health" : "";
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.('a[href="#google-health"]')) setArea("wellbeing");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  const labels: Record<string, string> = Object.fromEntries([
    "weight", "temperature", "systolic_blood_pressure", "diastolic_blood_pressure", "hemoglobin", "glucose", "fetal_heart_rate", "note", "blood_pressure", "movement_note", "visit", "medicine", "ultrasound",
  ].map((kind) => [kind, recordKindLabel(kind, L.bn)]));
  const [records, setRecords] = useState<Records | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [subject, setSubject] = useState<"mother" | "baby">("mother");
  const [kind, setKind] = useState("weight");
  const [unit, setUnit] = useState("kg");
  const [pregnancyId, setPregnancyId] = useState("");
  const [guideSelections, setGuideSelections] = useState<Record<string, GuideSelection | null>>({});
  const [babyId, setBabyId] = useState("");
  const [historySubject, setHistorySubject] = useState<"both" | "mother" | "baby">("both");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyKind, setHistoryKind] = useState("all");
  const [historyLimit, setHistoryLimit] = useState(pageSize);
  const [recordsTab, setRecordsTab] = useState<RecordsTab>("measures");
  const [noteKind, setNoteKind] = useState<"symptom" | "condition">("symptom");
  const [noteStart, setNoteStart] = useState("");
  const [afterBirthView, setAfterBirthView] = useState<"recovery" | "baby">("recovery");
  const [task, setTask] = useState<Task>("home");
  const [dateWay, setDateWay] = useState<"edd" | "lmp" | "month">("edd");
  const [monthsAlong, setMonthsAlong] = useState<number | null>(null);
  const [planTab, setPlanTab] = useState<"birth" | "visit" | "pass" | "pack">("birth");
  const [composer, setComposer] = useState<null | "sym" | "feel" | "cond">(null);
  const taskHeading = useRef<HTMLHeadingElement>(null);
  const homeHeading = useRef<HTMLHeadingElement>(null);
  const statusFocus = useRef<HTMLParagraphElement>(null);
  const errorFocus = useRef<HTMLDivElement>(null);
  const pendingRequests = useRef(new Map<string, string>());
  const savingRequest = useRef(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [pendingObservation, setPendingObservation] = useState<{ payload: unknown; form: HTMLFormElement; summary: string } | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  // Set only when the pregnancy/baby form is editing an existing record.
  const [editingId, setEditingId] = useState<string | null>(null);
  function openTask(next: Task, tab?: RecordsTab) {
    setTask(next);
    setEditingId(null);
    if (tab) setRecordsTab(tab);
    const heading = next === "home" ? homeHeading : taskHeading;
    requestAnimationFrame(() => heading.current?.focus());
  }
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/jibonrekha", { cache: "no-store" });
      if (!response.ok)

        throw new Error("নথি আনা যায়নি। আবার চেষ্টা করুন।");
      const next = (await response.json()) as Records;

      setRecords(next);
      setBabyId((previous) => next.babies.some((baby) => baby.id === previous) ? previous : "");
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message

          : "নথি আনা যায়নি।",

      );
      requestAnimationFrame(() => errorFocus.current?.focus());
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  // The account page links here with ?open=… (a form) or #profiles; both need records loaded first.
  const hasRecords = records !== null;
  useEffect(() => {
    if (!records) return;
    const params = new URLSearchParams(window.location.search);
    const open = params.get("open");
    const id = params.get("id") ?? "";
    if (open) {
      window.history.replaceState(null, "", window.location.pathname);
      void Promise.resolve().then(() => {
        if (open === "edit-pregnancy" && records.pregnancies.some((item) => item.id === id)) editRecord("pregnancy", id);
        else if (open === "edit-baby" && records.babies.some((item) => item.id === id)) editRecord("baby", id);
        else if (open === "new-pregnancy") openTask("pregnancy");
        else if (open === "new-baby") openTask("baby");
      });
      return;
    }
    if (window.location.hash !== "#profiles") return;
    // Pregnancy and baby profiles now live in History → "গর্ভকাল ও শিশু".
    void Promise.resolve().then(() => { setArea("history"); setRecordsTab("profiles"); });
    // Runs once, when records first arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRecords]);

  async function save(payload: unknown, form: HTMLFormElement, label: string, afterTab: RecordsTab) {
    if (savingRequest.current) return false;
    savingRequest.current = true;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      // A blood-pressure entry arrives as two records (upper and lower number); each keeps its own idempotency key so a retry never saves one twice.
      for (const item of Array.isArray(payload) ? payload : [payload]) {
        const body = JSON.stringify(item);
        const key = pendingRequests.current.get(body) ?? crypto.randomUUID();
        pendingRequests.current.set(body, key);
        const response = await fetch("/api/jibonrekha", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          },
          body,
        });
        const result = (await response.json().catch(() => null)) as {
          saved?: boolean;
          id?: string;
          message?: string;

        };
        if (!response.ok || !result?.saved || !result.id)
          throw new Error(
            result?.message ||
              "কিছু সংরক্ষণ হয়নি। ঘরগুলো দেখে আবার চেষ্টা করুন।",
          );
        pendingRequests.current.delete(body);
      }
      setMessage(`${label} আপনার অ্যাকাউন্টে সংরক্ষিত হয়েছে। কাউকে পাঠানো হয়নি।`);

      form.reset();
      setCorrectingId(null);
      await load();
      openTask("records", afterTab);
      requestAnimationFrame(() => statusFocus.current?.focus());
      return true;
    } catch (cause) {
      setError(
        cause instanceof TypeError
          ? "সংরক্ষণ নিশ্চিত হয়নি। সংযোগ দেখে একই তথ্য আবার চেষ্টা করুন।"
          : cause instanceof Error
          ? cause.message

          : "কিছু সংরক্ষণ হয়নি। সংযোগ দেখে আবার চেষ্টা করুন।",

      );
      requestAnimationFrame(() => errorFocus.current?.focus());
      return false;
    } finally {
      savingRequest.current = false;
      setBusy(false);
    }
  }
  function selectSubject(next: "mother" | "baby") {
    setSubject(next);
    setKind("weight");
    setUnit("kg");
  }

  const visibleBabies =
    records?.babies.filter(
      (baby) => !pregnancyId || baby.pregnancy_id === pregnancyId,
    ) ?? [];
  const selectedBabyId = visibleBabies.some((baby) => baby.id === babyId)
    ? babyId
    : "";
  const superseded = new Set(
    records?.corrections.map((item) => item.old_observation_id) ?? [],
  );
  const activeObservations =
    records?.observations.filter((item) => !superseded.has(item.id)) ?? [];
  const visible = filterAccountHistory(activeObservations, records?.babies ?? [], { subject: historySubject, pregnancyId, babyId: selectedBabyId, kind: historyKind, query: historyQuery }, labels);
  const shown = visible.slice(0, historyLimit);
  function historyFor(id: string) {
    const history: { record: Observation; reason: string }[] = [];
    let current = id;
    while (records && history.length < 20) {
      const correction = records.corrections.find(
        (item) => item.new_observation_id === current,
      );
      if (!correction) break;
      const previous = records.observations.find(
        (item) => item.id === correction.old_observation_id,
      );
      if (!previous) break;
      history.push({ record: previous, reason: correction.reason });
      current = previous.id;
    }
    return history;
  }
  // With nothing picked, open on the pregnancy that covers today, so the hero and the stage line agree.
  const currentPregnancyId = records && !pregnancyId ? stageOn(today(), { pregnancies: records.pregnancies, babies: records.babies }).pregnancyId : null;
  const selectedPregnancy = records ? selectAccountPregnancyFn(records.pregnancies, pregnancyId, currentPregnancyId) : undefined;
  const journey = selectedPregnancy ? accountJourney(selectedPregnancy, today()) : null;

  const guideKey = selectedPregnancy?.id ?? "none";
  const guideSelection = guideSelections[guideKey] ?? null;
  const previewing = Boolean(journey && guideSelection && (guideSelection.week !== journey.weeks || guideSelection.day !== journey.days));


  const recent = [...activeObservations].sort((a, b) => b.observed_at.localeCompare(a.observed_at));

  function addForMother() { selectSubject("mother"); openTask("observation"); }
  function writeRecoveryNote(topic: RecoveryTopicId) { setNoteKind("symptom"); setNoteStart(recoveryNoteStart(topic, L.bn)); openTask("note"); }
  function openNote() { setNoteStart(""); openTask("note"); }
  function addMedicine() { selectSubject("mother"); setKind("medicine"); openTask("observation"); }
  function editRecord(next: "pregnancy" | "baby", id: string) {
    openTask(next);
    setEditingId(id);
    const pregnancy = records?.pregnancies.find((item) => item.id === id);
    if (next === "pregnancy") setDateWay(pregnancy && !pregnancy.estimated_due_date && pregnancy.last_menstrual_period_date ? "lmp" : "edd");
  }
  const editingPregnancy = records?.pregnancies.find((item) => item.id === editingId);
  const editingBaby = records?.babies.find((item) => item.id === editingId);
  const editCopy = task === "pregnancy" && editingPregnancy
    ? { title: L("Edit pregnancy record", "গর্ভকালের নথি বদলান"), description: L("Change the name or dates. The earlier values are kept in your account's history.", "নাম বা তারিখ বদলান। আগের তথ্য আপনার অ্যাকাউন্টের ইতিহাসে রাখা থাকে।") }
    : task === "baby" && editingBaby
      ? { title: L("Edit baby record", "শিশুর নথি বদলান"), description: L("Change the name, birth date or linked pregnancy. The earlier values are kept in your account's history.", "নাম, জন্মের তারিখ বা গর্ভকাল বদলান। আগের তথ্য আপনার অ্যাকাউন্টের ইতিহাসে রাখা থাকে।") }
      : null;
  function addForBaby(id: string) {
    setPregnancyId(records?.babies.find((item) => item.id === id)?.pregnancy_id ?? "");
    selectSubject("baby");
    setBabyId(id);
    openTask("observation");
  }
  const sortedVisits = [...(records?.visits ?? [])].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const recentVisit = sortedVisits[0] ?? null;
  const bpPoint = records ? series(records.observations.filter((item) => item.subject === "mother"), "bp")[0] : undefined;
  const latestBp = bpPoint ? { value: bpPoint.values.join("/"), at: bpPoint.at } : null;
  const stageNow = records ? stageOn(today(), { pregnancies: records.pregnancies, babies: records.babies }, selectedPregnancy?.id ?? null) : null;
  const afterBirth = stageNow?.stage === "after_birth";
  const latestBaby = records ? [...records.babies].filter((item) => item.birth_date).sort((a, b) => (b.birth_date ?? "").localeCompare(a.birth_date ?? ""))[0] ?? null : null;
  const heroWeeksLabel = journey && stageNow?.stage === "pregnancy" ? L(`Pregnancy week ${journey.weeks} + ${journey.days} days`, `গর্ভকাল ${new Intl.NumberFormat("bn-BD").format(journey.weeks)} সপ্তাহ ${new Intl.NumberFormat("bn-BD").format(journey.days)} দিন`) : null;
  const heroCare = journey && journey.weeks >= 1 ? careForWeek(Math.min(journey.weeks, 41))[0] : undefined;
  const heroMessage = heroCare ? L(`Around this week people often discuss: ${heroCare.title}`, `এই সময়ে সাধারণত যা নিয়ে কথা হয়: ${heroCare.title}`) : L("Take each day gently. Write down any questions for your next visit.", "প্রতিটি দিন ধীরে নিন। পরের ভিজিটের প্রশ্নগুলো লিখে রাখুন।");
  const planTabs = [["birth", "হাসপাতালে যাওয়ার প্রস্তুতি", "কোথায় যাবেন, কে সঙ্গে যাবে, ব্যাগ"], ["visit", "ডাক্তার দেখানোর আগে", "কী জিজ্ঞেস করবেন, কী নেবেন"], ["pass", "আমার স্বাস্থ্যের এক পাতা", "যে কোনো ডাক্তারকে দেখানোর জন্য"], ["pack", "মাপের তালিকা প্রিন্ট", "বাছাই করা মাপ কাগজে নিন"]] as const;
  const notesCount = (records?.conditions.length ?? 0) + (records?.symptomNotes.length ?? 0);
  const pregnancySelect = (name: string, defaultValue = "") => <select name={name} defaultValue={defaultValue} className={ui.input}>
    <option value="">কোনো গর্ভকাল বেছে নেওয়া নেই</option>
    {records?.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
  </select>;
  const babySelect = <label className={ui.field}>কোন শিশুর নথি
    <select value={selectedBabyId} disabled={pendingObservation !== null} onChange={(event) => setBabyId(event.target.value)} className={ui.input}>
      <option value="">শিশুর নথি বেছে নিন</option>
      {visibleBabies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>
    {!visibleBabies.length && <span className={ui.hint}>এখনও শিশুর নথি নেই। <button type="button" onClick={() => openTask("baby")} className="font-semibold text-pro-primary underline underline-offset-4">আগে শিশুর নথি খুলুন</button></span>}
  </label>;
  const dateField = (label: string) => <DateField name="date" label={label} defaultValue={today()} max={today()} required />;
  const formActions = (saveLabel: string, disabled = false) => <div className="flex flex-wrap items-center gap-3 border-t border-pro-border pt-4">
    <button type="submit" disabled={busy || disabled} className={`${ui.primary} max-sm:w-full`}>{busy ? "সংরক্ষণ হচ্ছে…" : saveLabel}</button>
    <button type="button" onClick={() => openTask("home")} className={`${ui.secondary} max-sm:w-full`}>বাতিল</button>
    <span className={ui.tag}>অ্যাকাউন্টে থাকবে · কাউকে পাঠানো হবে না</span>
  </div>;
  const formCard = `${ui.card} grid max-w-2xl gap-5`;
  // Approximate due date from "how many months along": week ≈ months × 4 + 1, counted from today's device date.
  const monthDueDate = (months: number) => new Date(Date.parse(`${deviceDay}T12:00:00Z`) + (280 - (months * 4 + 1) * 7) * 86_400_000).toISOString().slice(0, 10);
  const shellStage: LifeStage = stageNow?.stage === "after_birth" ? "after_birth" : journey && stageNow?.stage === "pregnancy" ? "pregnancy" : "pre";
  const daysSinceBirth = latestBaby?.birth_date ? Math.max(0, Math.round((Date.parse(`${deviceDay}T12:00:00+06:00`) - Date.parse(`${latestBaby.birth_date.slice(0, 10)}T12:00:00+06:00`)) / 86_400_000)) : null;
  const daysToDue = journey ? Math.round((Date.parse(`${journey.dueDate.slice(0, 10)}T12:00:00+06:00`) - Date.parse(`${deviceDay}T12:00:00+06:00`)) / 86_400_000) : null;
  const trimesterName = journey ? (journey.weeks < 14 ? "প্রথম ত্রৈমাসিক" : journey.weeks < 28 ? "দ্বিতীয় ত্রৈমাসিক" : "তৃতীয় ত্রৈমাসিক") : "";
  const headerLede = shellStage === "pre"
    ? L("The time before pregnancy. Keep your own health here; once you add pregnancy dates this page changes by itself.", "গর্ভধারণের আগের সময়। নিজের স্বাস্থ্য রাখুন — গর্ভকালের তারিখ দিলে এই পাতা নিজে বদলে যাবে।")
    : shellStage === "after_birth"
      ? L(`${daysSinceBirth ?? 0} days since birth. Your recovery and your baby's day are kept on two separate lines.`, `শিশুর জন্মের পর ${bengaliNumber(daysSinceBirth ?? 0)} দিন। আপনার সেরে ওঠা আর শিশুর দিন — দুটো আলাদা রেখায়।`)
      : L("Your day at a glance. Your week is worked out every day from the date you wrote.", "আজকের দিনটা এক নজরে। সপ্তাহ আপনার লেখা তারিখ থেকে প্রতিদিন নিজে হিসাব হয়।");
  const headerMeta = !records ? null : shellStage === "pregnancy" && journey && daysToDue !== null ? <>
    <span><b className="font-semibold">সপ্তাহ {bengaliNumber(journey.weeks)} + {bengaliNumber(journey.days)} দিন · {trimesterName}</b></span>
    <span><b className="font-semibold">{daysToDue >= 0 ? `আর ${bengaliNumber(daysToDue)} দিন` : `তারিখ ${bengaliNumber(-daysToDue)} দিন পেরিয়েছে`}</b> <span className="text-pro-muted">· সম্ভাব্য তারিখ {formatBnDate(journey.dueDate)} (আপনার লেখা)</span></span>
  </> : shellStage === "after_birth" && latestBaby?.birth_date ? <>
    <span><b className="font-semibold">জন্মের পর {bengaliNumber(daysSinceBirth ?? 0)} দিন</b> <span className="text-pro-muted">· জন্ম {formatBnDate(latestBaby.birth_date)}</span></span>
    <span className="text-pro-muted">আজ {formatBnDate(`${deviceDay}T12:00:00+06:00`)}</span>
  </> : <>
    <span><b className="font-semibold">তারিখ দেওয়া নেই</b> <span className="text-pro-muted">· প্রস্তুতির সময়</span></span>
    <span className="text-pro-muted">আজ {formatBnDate(`${deviceDay}T12:00:00+06:00`)}</span>
  </>;
  const headerNotice = shellStage === "pregnancy" && daysToDue !== null && daysToDue < 0
    ? <div className="grid gap-2">
      <p><b>{L(`Your written due date passed ${daysToDue === -1 ? "1 day" : `${-daysToDue} days`} ago.`, `সম্ভাব্য তারিখ ${bengaliNumber(-daysToDue)} দিন আগে পেরিয়েছে।`)}</b> {L("If your baby has been born, add the birth details so this page moves to after-birth care. If not, enter the new date your doctor gave.", "শিশু জন্মেছে? তাহলে জন্মের তথ্য লিখুন — পাতা শিশুর যত্নে বদলে যাবে। এখনো না হলে, চিকিৎসকের দেওয়া নতুন তারিখ থাকলে সেটি লিখুন।")}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <button type="button" onClick={() => openTask("baby")} className={ui.link}>{L("My baby is born — add details", "শিশু জন্মেছে — তথ্য লিখুন")}</button>
        <button type="button" onClick={() => { changeArea("history"); setRecordsTab("profiles"); }} className={ui.link}>{L("Review the due date", "তারিখ পর্যালোচনা করুন")}</button>
        <Link href="/app/safety" className={ui.link}>{L("See warning signs", "বিপদচিহ্ন দেখুন")}</Link>
      </div>
    </div>
    : shellStage === "pregnancy" && journey && journey.weeks >= 22
      ? <p>{L("Has your baby arrived earlier than planned? It happens often.", "শিশু কি নির্ধারিত সময়ের আগেই এসে গেছে? অনেক সময় এমন হয়।")} <button type="button" onClick={() => openTask("baby")} className={ui.link}>{L("Yes, add birth details", "হ্যাঁ, জন্মের তথ্য লিখুন")}</button></p>
      : null;
  const rail = (() => {
    const steps = shellStage === "pre"
      ? [{ title: "আজকের তথ্য", hint: "ঘুম, পদক্ষেপ, নাড়ি, ওজন", state: "next" as const }, { title: "মাসিক বা উপসর্গ নোট", hint: "স্বাস্থ্য নোটে থাকে" }, { title: "গর্ভকালের তারিখ", hint: "দিলে পাতা নিজে বদলাবে" }]
      : shellStage === "after_birth"
        ? [{ title: "সেরে ওঠার নোট", hint: "ব্যথা, রক্তপাত, ঘুম", state: "next" as const }, { title: "শিশুর আজকের লগ", hint: "খাওয়ানো, ঘুম, ডায়াপার" }, { title: "ফলো-আপ ভিজিট", hint: "প্রশ্ন সাজান" }]
        : [{ title: "আজকের রক্তচাপ", hint: latestBp ? `শেষ লেখা · ${latestBp.value}` : "এখনও লেখা নেই", state: latestBp && latestBp.at.slice(0, 10) === deviceDay ? "done" as const : "next" as const }, { title: "এই সপ্তাহের বিষয়", hint: heroCare?.title ?? "যত্নের পথে দেখুন" }, { title: "ঘুম ও পদক্ষেপ", hint: connectedWellbeing ? "Google Health থেকে আসে" : "নিজে লিখুন" }, { title: "প্রসবের প্রস্তুতি", hint: "যত্নের পরিকল্পনায়" }, { title: "পরের ভিজিটের প্রশ্ন", hint: "যত্নের পরিকল্পনায়" }];
    const counts = <RailBlock title="আপনার নথিতে">
      <RailRow label="মাপ" value={bengaliNumber(activeObservations.length)} />
      <RailRow label="নোট" value={bengaliNumber(notesCount)} />
      <RailRow label="ভিজিট" value={bengaliNumber(records?.visits.length ?? 0)} />
      <RailRow label="গর্ভকাল · শিশু" value={`${bengaliNumber(records?.pregnancies.length ?? 0)} · ${bengaliNumber(records?.babies.length ?? 0)}`} />
    </RailBlock>;
    const readingsToday = activeObservations.filter((item) => item.observed_at.slice(0, 10) === deviceDay).length;
    const notesToday = (records?.symptomNotes ?? []).filter((item) => item.occurred_at.slice(0, 10) === deviceDay).length;
    const linked = <RailBlock title="প্রহরের সাথে যুক্ত">
      {([["/app/bujhi", "বুঝি", "রিপোর্ট পড়ে মান যাচাই"], ["/app/bondhon", "বন্ধন", "কে কী দেখবে, আপনি বাছেন"], ["/app/safety", "সংকেত", "বিপদচিহ্ন ও জরুরি সাহায্য"]] as const).map(([href, name, hint]) =>
        <Link key={href} href={href} className="flex items-center justify-between gap-3 border-b border-pro-border py-2.5 hover:text-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"><span><b>{name}</b><small className="block text-pro-muted">{hint}</small></span><ChevronRight className="size-4 shrink-0" aria-hidden="true" /></Link>)}
    </RailBlock>;
    if (area === "today") return <>
      <RailBlock title="আজ এ পর্যন্ত">
        <RailRow label="মাপ" value={readingsToday ? `${bengaliNumber(readingsToday)}টি` : "লেখা হয়নি"} />
        <RailRow label="নোট" value={`${bengaliNumber(notesToday)}টি`} />
      </RailBlock>
      <RailBlock title="এই সপ্তাহে আপনার পথ"><RailSteps items={steps} /></RailBlock>
      <RailSoft title="Google Health">{connectedWellbeing ? "সুস্থতা ও মাপ অংশে সংযোগ ও সিঙ্ক দেখুন।" : "এখনও চালু করা হয়নি। মাপ নিজে লিখতে পারেন।"}</RailSoft>
      {linked}
    </>;
    if (area === "journey") return <>{journey ? <RailBlock title="সামনে কী আসছে">
      {([[journey.weeks + 1, "নতুন সপ্তাহ শুরু"], [28, "তৃতীয় ত্রৈমাসিক শুরু"], [40, "সম্ভাব্য প্রসবের তারিখ"]] as const).filter(([week]) => week > journey.weeks).map(([week, text]) => <RailRow key={text} label={<>{text}<small className="block text-pro-muted">সপ্তাহ {bengaliNumber(week)}</small></>} value={formatBnDate(new Date(Date.parse(journey.dueDate) - (280 - week * 7) * 86_400_000).toISOString())} />)}
    </RailBlock> : null}<RailSoft title="চিত্র নিজে বদলায়">প্রতিদিন আপনার তারিখ থেকে সপ্তাহ হিসাব হয়, তাই কিছু লিখতে হয় না। অন্য সপ্তাহ দেখলেও আপনার তারিখ বদলায় না।</RailSoft></>;
    if (area === "wellbeing") return <><RailBlock title="উৎস কীভাবে পড়বেন"><RailRow label="আপনার লেখা" value={<span className={ui.tag}>নিজে লেখা</span>} /><RailRow label="Google Health" value={<span className={ui.tag}>যন্ত্র থেকে</span>} /><RailRow label="বুঝি থেকে যাচাই" value={<span className={ui.tag}>রিপোর্ট</span>} /><p className="mt-2 text-sm text-pro-muted">দুটো উৎসে মান থাকলে দুটোই রাখা হয় — একটি অন্যটিকে মোছে না।</p></RailBlock></>;
    if (area === "history") return <>{counts}<RailSoft title="সংশোধন কীভাবে কাজ করে">“সংশোধন” চাপুন → কারণ লিখুন → সেভ। নতুন মান দেখায়, আগেরটিও ইতিহাসে থেকে যায়।</RailSoft></>;
    return <>{counts}<RailSoft title="এখানে কিছু বুক হয় না">ভিজিট আপনার নিজের লেখা। প্রহর কোনো সেবাদাতাকে কিছু পাঠায় না।</RailSoft></>;
  })();

  const recordsBody = records ? <>
              <ViewSwitch label="ইতিহাসের কোন অংশ দেখবেন" value={recordsTab} onChange={setRecordsTab} options={[
                { value: "measures", label: `মাপ (${bengaliNumber(activeObservations.length)})` },
                { value: "notes", label: `নোট (${bengaliNumber(notesCount)})` },
                { value: "visits", label: `ভিজিট (${bengaliNumber(records.visits.length)})` },
                { value: "profiles", label: "গর্ভকাল ও শিশু" },
              ]} />

              {recordsTab === "measures" && <section className="grid gap-4" aria-label="মাপের ইতিহাস">
                <div className="grid gap-3 rounded-card bg-pro-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <label className={ui.field}>খুঁজুন<input type="search" value={historyQuery} onChange={(event) => { setHistoryQuery(event.target.value); setHistoryLimit(pageSize); }} placeholder="যেমন: ওজন" className={ui.input} /></label>
                  <label className={ui.field}>কার তথ্য
                    <select value={historySubject} onChange={(event) => { setHistorySubject(event.target.value as typeof historySubject); setHistoryLimit(pageSize); }} className={ui.input}><option value="both">মা ও শিশু</option><option value="mother">শুধু মা</option><option value="baby">শুধু শিশু</option></select>
                  </label>
                  <label className={ui.field}>ধরন
                    <select value={historyKind} onChange={(event) => { setHistoryKind(event.target.value); setHistoryLimit(pageSize); }} className={ui.input}><option value="all">সব ধরন</option>{[...new Set(activeObservations.map((item) => item.kind))].map((value) => <option key={value} value={value}>{recordKindLabel(value, L.bn)}</option>)}</select>
                  </label>
                  <label className={ui.field}>গর্ভকাল
                    <select value={pregnancyId} onChange={(event) => { setPregnancyId(event.target.value); setHistoryLimit(pageSize); }} className={ui.input}><option value="">সব গর্ভকাল</option>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
                  </label>
                  {historySubject === "baby" && <label className={ui.field}>কোন শিশু
                    <select value={selectedBabyId} onChange={(event) => setBabyId(event.target.value)} className={ui.input}><option value="">শিশুর নথি বেছে নিন</option>{visibleBabies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
                  </label>}
                </div>
                <p role="status" className="font-semibold">{visible.length ? `${bengaliNumber(visible.length)}টির মধ্যে ${bengaliNumber(shown.length)}টি দেখানো হচ্ছে · নতুন আগে` : "এই বাছাইয়ে কোনো তথ্য নেই।"}</p>
                {visible.length === 0 && <div className="grid justify-items-start gap-3 rounded-card border border-dashed border-pro-control-border bg-pro-elevated p-5">
                  <p className="text-pro-muted">অন্য গর্ভকাল, ধরন বা লেখা দিয়ে খুঁজে দেখুন।</p>
                  <button type="button" onClick={() => { setHistoryQuery(""); setHistoryKind("all"); setHistorySubject("both"); setPregnancyId(""); }} className={`${ui.secondary} ${ui.small}`}>বাছাই মুছুন</button>
                </div>}
                <ul className="grid gap-2">
                  {shown.map((item, index) => {
                    const day = formatBnDay(item.observed_at);
                    const newDay = index === 0 || formatBnDay(shown[index - 1].observed_at) !== day;
                    const previous = historyFor(item.id);
                    return <Fragment key={item.id}>
                      {newDay && <li className="mt-3 text-sm font-semibold text-pro-muted first:mt-0" aria-hidden="true">{day}</li>}
                      <li className="grid gap-2 border-b border-pro-border py-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          {subjectMark(item.subject)}
                          <p className="min-w-[10rem] flex-1"><strong>{recordKindLabel(item.kind, L.bn)}</strong><span className="sr-only"> · {item.subject === "mother" ? "মা" : "শিশু"}</span><span className="sr-only"> · {day}</span></p>
                          <p className="text-xl font-semibold [overflow-wrap:anywhere]">{item.value}{item.unit && <span className="text-sm font-normal"> {item.unit}</span>}</p>
                          <p className={provenanceClass(item)}>{accountSourceLabel(item, L.bn)}{previous.length > 0 && ` · ${L("corrected", "সংশোধিত")}`}</p>
                          <ReadAloudButton language={L.bn ? "bn" : "en"} label={L("Read aloud", "পড়ে শোনান")} text={`${formatBnDate(item.observed_at)}। ${recordKindLabel(item.kind, L.bn)}: ${item.value} ${item.unit ?? ""}। ${accountSourceLabel(item, L.bn)}`} />
                          <button type="button" aria-expanded={item.id === correctingId} onClick={() => setCorrectingId(item.id === correctingId ? null : item.id)} className={`${ui.secondary} ${ui.small}`}>
                            {item.id === correctingId ? "সংশোধন বন্ধ করুন" : "সংশোধন"}
                          </button>
                        </div>
                        {item.id === correctingId && <form
                          className="grid gap-4 border-t border-pro-border pt-4 sm:grid-cols-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const data = new FormData(form);
                            void save({ type: "correction", record: { subject: item.subject, observationId: item.id, value: data.get("value"), unit: item.kind === "note" ? null : data.get("unit"), reason: data.get("reason") } }, form, "সংশোধন", "measures");
                          }}
                        >
                          <label className={ui.field}>নতুন মান<input name="value" defaultValue={item.value} required maxLength={2000} className={ui.input} /></label>
                          {item.kind !== "note" && <label className={ui.field}>একক<select name="unit" defaultValue={item.unit ?? ""} className={ui.input}>{(unitOptions[item.kind] ?? [item.unit ?? ""]).map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
                          <label className={`${ui.field} sm:col-span-2`}>সংশোধনের কারণ<span className={ui.hint}>যেমন: ভুল সংখ্যা লিখেছিলাম</span><input name="reason" required maxLength={500} className={ui.input} /></label>
                          <p className="text-sm text-pro-muted sm:col-span-2">আগের মান ইতিহাসে থাকবে, মুছে যাবে না। রিপোর্টের মান সংশোধন করলে নতুন মান আপনার নিজের লেখা হিসেবে থাকবে।</p>
                          <button type="submit" disabled={busy} className={`${ui.primary} w-fit max-sm:w-full`}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংশোধন সংরক্ষণ করুন"}</button>
                        </form>}
                        {previous.length > 0 && <details className="text-sm">
                          <summary className="min-h-11 cursor-pointer content-center font-semibold text-pro-primary">আগের {bengaliNumber(previous.length)}টি মান দেখুন</summary>
                          <ul className="grid gap-2 pb-1">
                            {previous.map((entry) => <li key={entry.record.id} className="border-t border-pro-border pt-2">
                              আগের মান: {entry.record.value}{entry.record.unit ? ` ${entry.record.unit}` : ""} · {formatBnDate(entry.record.observed_at)}<br />কারণ: {entry.reason}
                            </li>)}
                          </ul>
                        </details>}
                      </li>
                    </Fragment>;
                  })}
                </ul>
                <div className="flex flex-wrap justify-center gap-3">
                  {visible.length > shown.length && <button type="button" onClick={() => setHistoryLimit((value) => value + pageSize)} className={ui.secondary}>আরও {bengaliNumber(Math.min(pageSize, visible.length - shown.length))}টি দেখুন</button>}
                  <Link href="/app/bujhi" className={ui.secondary}>বুঝিতে রিপোর্ট যাচাই করুন</Link>
                </div>
              </section>}

              {recordsTab === "notes" && <section className="grid gap-5" aria-label="নোটের ইতিহাস">
                {composer ? <form className="grid gap-4 rounded-card border-[1.5px] border-pro-accent bg-pro-surface p-4" aria-label="নতুন নোট"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const text = String(new FormData(form).get("text") ?? "").trim();
                    if (!text) return;
                    const when = `${today()}T00:00:00+06:00`;
                    const pregnancy = selectedPregnancy?.id ?? null;
                    void (composer === "cond"
                      ? save({ type: "condition", record: { pregnancyId: pregnancy, label: text.slice(0, 300), documentedAt: when, sourceNote: null } }, form, "আপনার লেখা অবস্থা", "notes")
                      : save({ type: "symptom_note", record: { pregnancyId: pregnancy, note: composer === "feel" ? `মনের অবস্থা: ${text}` : text, occurredAt: when } }, form, "নোট", "notes")).then((saved) => { if (saved) setComposer(null); });
                  }}>
                  <b>নতুন নোট</b>
                  <div className="grid gap-1.5"><span className="font-semibold">কী নিয়ে লিখছেন?</span>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="নোটের ধরন">{([["sym", "শরীরে কেমন লাগছে"], ["feel", "মনের অবস্থা"], ["cond", "আগের বা চলমান অসুখ"]] as const).map(([kind, text]) => <button key={kind} type="button" aria-pressed={composer === kind} onClick={() => setComposer(kind)}
                      className={`min-h-11 rounded-pill border-[1.5px] px-4 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${composer === kind ? "border-pro-accent bg-pro-accent text-pro-on-accent" : "border-pro-border bg-pro-elevated"}`}>{text}</button>)}</div>
                  </div>
                  <label className={ui.field}>{composer === "cond" ? "অসুখের নাম ও কবে থেকে" : "নিজের ভাষায় লিখুন"}
                    <span className={ui.hint}>{composer === "sym" ? "যেমন: সন্ধ্যায় কোমরে ব্যথা, বাঁ কাতে শুলে কমে" : composer === "feel" ? "শুধু আপনি দেখবেন। চাইলে সুস্থতার ডায়েরিতেও লেখা যায়।" : "যেমন: থাইরয়েড, ২০২৪ থেকে ওষুধ খাচ্ছি — এটা রোগনির্ণয় নয়, আপনার নোট"}</span>
                    <textarea name="text" required maxLength={composer === "cond" ? 300 : 2000} className={`${ui.input} min-h-24`} />
                  </label>
                  <div className="flex flex-wrap items-center gap-3"><button type="submit" disabled={busy} className={`${ui.primary} ${ui.small}`}>{busy ? "সংরক্ষণ হচ্ছে…" : "নোট রাখুন"}</button><button type="button" onClick={() => setComposer(null)} className={ui.link}>বাতিল</button>
                    <button type="button" onClick={() => openNote()} className={`${ui.link} text-sm`}>তারিখ বা গর্ভকাল বদলে লিখুন</button></div>
                </form> : <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => setComposer("sym")} className={`${ui.primary} ${ui.small}`}><PenLine className="size-4" aria-hidden="true" />নতুন নোট লিখুন</button><span className="text-sm text-pro-muted">শরীরে কী হচ্ছে, মন কেমন, আগের অসুখ — ডাক্তারকে বলার সময় কাজে লাগবে।</span></div>}
                <div className="grid gap-5 lg:grid-cols-2">
                  <section className="grid content-start gap-2" aria-labelledby="symptom-list-title">
                    <h2 id="symptom-list-title" className="text-lg font-semibold">উপসর্গের নোট</h2>
                    {records.symptomNotes.length ? <ul className="grid gap-2">{[...records.symptomNotes].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map((item) => <li key={item.id} className="grid gap-1 rounded-card border border-pro-border bg-pro-elevated px-4 py-3">
                      <p className="[overflow-wrap:anywhere]">{item.note}</p>
                      <p className="text-sm text-pro-muted">{formatBnDate(item.occurred_at)} · আপনার লেখা</p>
                    </li>)}</ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">এখনও উপসর্গের নোট নেই।</p>}
                  </section>
                  <section className="grid content-start gap-2" aria-labelledby="condition-list-title">
                    <h2 id="condition-list-title" className="text-lg font-semibold">নিজের লেখা অবস্থা</h2>
                    {records.conditions.length ? <ul className="grid gap-2">{[...records.conditions].sort((a, b) => b.documented_at.localeCompare(a.documented_at)).map((item) => <li key={item.id} className="grid gap-1 rounded-card border border-pro-border bg-pro-elevated px-4 py-3">
                      <p className="font-semibold [overflow-wrap:anywhere]">{item.label}</p>
                      <p className="text-sm text-pro-muted">{formatBnDate(item.documented_at)} · আপনার লেখা · নিশ্চিত রোগনির্ণয় নয়</p>
                      {item.source_note && <p className="text-sm [overflow-wrap:anywhere]">উৎসের নোট: {item.source_note}</p>}
                    </li>)}</ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">এখনও কিছু লেখা নেই।</p>}
                  </section>
                </div>
              </section>}

              {recordsTab === "visits" && <section className="grid gap-4" aria-label="ভিজিটের ইতিহাস">
                <div className="flex flex-wrap gap-3"><button type="button" onClick={() => openTask("visit")} className={`${ui.secondary} ${ui.small}`}><CalendarPlus className="size-4" aria-hidden="true" />নতুন ভিজিট লিখুন</button></div>
                {sortedVisits.length ? <ul className="grid gap-2">{sortedVisits.map((item) => <li key={item.id} className="grid gap-1 rounded-card border border-pro-border bg-pro-elevated px-4 py-3">
                  <p className="flex flex-wrap items-center gap-2"><strong>{formatBnDate(item.occurred_at)}</strong> · {item.subject === "baby" ? "শিশু" : "মা"}{item.place_note && <> · <span className="[overflow-wrap:anywhere]">{item.place_note}</span></>}</p>
                  {item.note && <p className="[overflow-wrap:anywhere]">{item.note}</p>}
                  <p className={ui.tag}>আপনার লেখা · বুকিং বা সেবাদাতার উত্তর নিশ্চিত নয়</p>
                </li>)}</ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">এই অ্যাকাউন্টে এখনও ভিজিট লেখা নেই।</p>}
              </section>}

              {recordsTab === "profiles" && <section className="grid gap-5 sm:grid-cols-2" aria-label="গর্ভকাল ও শিশুর নথি">
                <div className="grid content-start gap-2">
                  <h2 className="text-lg font-semibold">গর্ভকাল</h2>
                  {records.pregnancies.length ? <ul className="grid gap-2">{records.pregnancies.map((item) => <li key={item.id} className="grid gap-2 rounded-card border border-pro-border bg-pro-elevated px-4 py-3"><p className="font-semibold [overflow-wrap:anywhere]">{item.label}</p>{item.estimated_due_date && <p className="text-sm text-pro-muted">লেখা সম্ভাব্য তারিখ: {formatBnDate(item.estimated_due_date)}</p>}<button type="button" onClick={() => editRecord("pregnancy", item.id)} className={`${ui.link} w-fit`}>বদলান<span className="sr-only"> · {item.label}</span></button></li>)}</ul> : <p className="text-pro-muted">এখনও কোনো গর্ভকালের নথি নেই।</p>}
                  <button type="button" onClick={() => openTask("pregnancy")} className={`${ui.secondary} ${ui.small} w-fit`}><Plus className="size-4" aria-hidden="true" />গর্ভকাল যোগ করুন</button>
                </div>
                <div className="grid content-start gap-2">
                  <h2 className="text-lg font-semibold">শিশু</h2>
                  {records.babies.length ? <ul className="grid gap-2">{records.babies.map((item) => <li key={item.id} className="grid gap-2 rounded-card border border-pro-border bg-pro-elevated px-4 py-3"><p className="font-semibold [overflow-wrap:anywhere]">{item.label}</p>{item.birth_date && <p className="text-sm text-pro-muted">জন্ম: {formatBnDate(item.birth_date)}</p>}<div className="flex flex-wrap gap-x-4"><button type="button" onClick={() => editRecord("baby", item.id)} className={`${ui.link} w-fit`}>বদলান<span className="sr-only"> · {item.label}</span></button><button type="button" onClick={() => addForBaby(item.id)} className={`${ui.link} w-fit`}><Plus className="size-4" aria-hidden="true" />মাপ যোগ করুন<span className="sr-only"> · {item.label}</span></button></div></li>)}</ul> : <p className="text-pro-muted">এখনও কোনো শিশুর নথি নেই।</p>}
                  <button type="button" onClick={() => openTask("baby")} className={`${ui.secondary} ${ui.small} w-fit`}><Plus className="size-4" aria-hidden="true" />শিশুর নথি যোগ করুন</button>
                </div>
              </section>}
  </> : null;

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)] gap-8 px-4 py-6 text-pro-text sm:px-6" lang="bn">
      {task === "home" ? <div>
        <ModuleHeader headingRef={homeHeading} title={L("Jibonrekha", "জীবনরেখা")} lede={headerLede} meta={headerMeta} notice={headerNotice} />
        {records && <LifelineBar stage={shellStage} weeks={journey?.weeks ?? 0} days={journey?.days ?? 0} />}
        {records && records.babies.length > 0 && <div role="group" aria-label="কার তথ্য দেখছেন" className="mt-4 flex flex-wrap items-center gap-x-6">
          <span className="text-sm tracking-wide text-pro-muted">দেখছেন</span>
          {([["recovery", "মা", "আমার তথ্য"], ["baby", "শি", records.babies.length === 1 ? records.babies[0].label : `শিশুর তথ্য (${bengaliNumber(records.babies.length)})`]] as const).map(([value, mark, label]) => <button key={value} type="button" aria-pressed={afterBirthView === value} onClick={() => { setAfterBirthView(value); changeArea("today"); }}
            className={`flex min-h-11 items-center gap-2 border-b-2 py-1.5 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus ${afterBirthView === value ? "border-pro-accent text-pro-text" : "border-transparent text-pro-muted"}`}>
            <span aria-hidden="true" className={`grid size-[26px] place-items-center rounded-full text-[0.72rem] ${afterBirthView === value ? "bg-pro-accent text-pro-on-accent" : "bg-pro-surface text-pro-primary"}`}>{mark}</span>{label}</button>)}
        </div>}
      </div>
        : task !== "guide" && task !== "share" && <SubviewHeader title={editCopy?.title ?? L(taskCopy[task].titleEn, taskCopy[task].title)} description={editCopy?.description ?? L(taskCopy[task].descriptionEn, taskCopy[task].description)} onBack={() => openTask("home")} headingRef={taskHeading} />}
      {message && <p ref={statusFocus} tabIndex={-1} role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-4 focus-visible:outline-3 focus-visible:outline-pro-focus">{message}</p>}
      {error && (
        <div ref={errorFocus} tabIndex={-1} className="grid gap-3 rounded-field border border-pro-danger bg-pro-danger-soft p-4 focus-visible:outline-3 focus-visible:outline-pro-focus">
          <p role="alert" className="font-semibold text-pro-danger">{error}</p>
          {!records && !loading && (

            <button type="button" onClick={() => void load()} className={`${ui.primary} w-fit`}>
              আবার চেষ্টা করুন

            </button>
          )}
        </div>
      )}
      {loading ? (

        <p role="status" className="text-pro-muted">নথি আনা হচ্ছে…</p>
      ) : (
        records && (
          <>
            {task === "home" && <>
              <AreaNav area={area} onChange={changeArea} />
              <AreaGrid rail={rail}>
              {area === "today" && <div className="grid gap-8 sm:gap-10">
                {shellStage === "pregnancy" && journey && daysToDue !== null && <p className="sr-only" role="note">{L(`Screen reader summary: pregnancy week ${journey.weeks} and ${journey.days} days, worked out from today's date. ${daysToDue >= 0 ? `${daysToDue} days to go.` : "The written due date has passed."}`, `স্ক্রিন রিডারের সারাংশ: গর্ভাবস্থা, সপ্তাহ ${bengaliNumber(journey.weeks)} এবং ${bengaliNumber(journey.days)} দিন, ${trimesterName}। আজকের তারিখ থেকে নিজে হিসাব হয়েছে। ${daysToDue >= 0 ? `আর ${bengaliNumber(daysToDue)} দিন।` : "সম্ভাব্য তারিখ পেরিয়েছে।"}`)}</p>}
                <p className="text-lg text-pro-muted">{L("Hello. Here is your day at a glance.", "শুভেচ্ছা। আজকের দিনটি এক নজরে।")}</p>
              <GettingStarted hasDates={records.pregnancies.some((item) => item.estimated_due_date || item.last_menstrual_period_date)} hasEntries={records.observations.length > 0} hasBaby={records.babies.length > 0} onAddPregnancy={() => openTask("pregnancy")} onAddEntry={addForMother} onAddBaby={() => openTask("baby")} />
                {afterBirthView === "baby" && records.babies.length > 0 ? <BabyPanel babies={records.babies} observations={records.observations} visits={records.visits} now={Date.now()} onSaved={() => void load()} onRecordVisit={() => { selectSubject("baby"); openTask("visit"); }} /> : <>
                {stageNow?.stage === "after_birth" && latestBaby
                  ? <PostpartumHero babyLabel={latestBaby.label} birthDate={latestBaby.birth_date} weeksSinceBirth={stageNow.weeksSinceBirth ?? null} now={Date.parse(`${today()}T12:00:00+06:00`)} onOpenCare={() => changeArea("care")} />
                  : !records.pregnancies.length
                    ? <PreparationHero onAddDates={() => openTask("pregnancy")} onNote={() => openNote()} onAddMedicine={addMedicine} onCondition={() => { changeArea("history"); setRecordsTab("notes"); setComposer("cond"); }} onVisit={() => openTask("visit")} />
                    : <>
                {journey && !(previewing && guideSelection)
                  ? <>{records.pregnancies.length > 1 && <label className="grid max-w-sm gap-1 text-sm font-semibold">কোন গর্ভকাল দেখছেন<select value={selectedPregnancy?.id ?? ""} onChange={(event) => setPregnancyId(event.target.value)} className={ui.input}>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}<TodayHero weeks={journey.weeks} days={journey.days} trimester={trimesterName} daysLeft={daysToDue} lastVisit={sortedVisits[0] ? formatBnDay(sortedVisits[0].occurred_at) : null} topic={heroCare?.title ?? null} onExplore={() => changeArea("journey")} onAddReading={addForMother} onAddNote={() => openNote()} /></>
                  : <PregnancyHero pregnancy={selectedPregnancy ?? null} preview={previewing && guideSelection ? { week: guideSelection.week, day: guideSelection.day } : null} onAddDates={() => openTask("pregnancy")} onExplore={() => changeArea("journey")} message={heroMessage}
                  selector={records.pregnancies.length > 1
                      ? <label className="grid min-w-0 gap-1 text-sm font-semibold">কোন গর্ভকাল দেখছেন
                        <select value={selectedPregnancy?.id ?? ""} onChange={(event) => setPregnancyId(event.target.value)} className="min-h-11 w-full min-w-0 max-w-full rounded-field border-0 bg-pro-elevated px-3 text-base font-semibold text-pro-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary">{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
                      </label>
                      : <p className="font-semibold [overflow-wrap:anywhere]">{selectedPregnancy?.label ?? "আমার গর্ভকাল"}</p>} />}
                    </>}
              <DailyTracker compact onMore={() => changeArea("wellbeing")} bloodPressure={latestBp} onAddReading={addForMother} googleConfigured={Boolean(connectedWellbeing)} onAddWeight={addForMother}
                records={{ pregnancies: records.pregnancies, babies: records.babies }} selectedPregnancyId={selectedPregnancy?.id ?? null}
                onOpen={(place) => place.type === "measurement" ? addForMother() : place.type === "note" ? openNote() : place.type === "visit" ? openTask("visit") : place.type === "baby" ? openTask(records.babies.length ? "records" : "baby", records.babies.length ? "profiles" : undefined) : openTask("records")}
                weights={records.observations.filter((item) => item.kind === "weight").map((item) => ({ value: item.value, unit: item.unit, observed_at: item.observed_at }))} />
                {afterBirth && <RecoveryPanel notes={records.symptomNotes} now={Date.now()} onWriteNote={writeRecoveryNote} onAddMedicine={addMedicine} onOpenCare={() => changeArea("care")} />}
                <FeelingRow />
                <section aria-labelledby="together-title" className="grid gap-3">
                  <h2 id="together-title" className="text-xl font-semibold">{L("This week, together", "এই সপ্তাহে, একসাথে")}</h2>
                  <div className="grid overflow-hidden rounded-hero border border-pro-border bg-pro-elevated">
                    {journey && !afterBirth && <button type="button" onClick={() => changeArea("journey")} className="group flex min-h-20 items-center gap-4 p-3 text-left hover:bg-pro-surface focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-pro-focus">
                      <span className="grid size-16 shrink-0 place-items-center rounded-field bg-pro-accent text-xl font-semibold text-pro-on-accent" aria-hidden="true">{bengaliNumber(journey.weeks)}</span>
                      <span className="grid min-w-0 flex-1"><span className="font-semibold">{L("This week's care and development", "এই সপ্তাহের যত্ন ও বিকাশ")}</span><span className="text-sm text-pro-muted">{L("Checks usually discussed · with sources", "সাধারণত যা নিয়ে কথা হয় · উৎসসহ")}</span></span>
                      <ChevronRight className="size-5 shrink-0 text-pro-primary" aria-hidden="true" />
                    </button>}
                    <button type="button" onClick={() => changeArea("care")} className={`group flex min-h-20 items-center gap-4 p-3 text-left hover:bg-pro-surface focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-pro-focus ${journey ? "border-t border-pro-border" : ""}`}>
                      <span className="grid size-16 shrink-0 place-items-center rounded-field bg-pro-surface text-pro-primary" aria-hidden="true"><CalendarDays className="size-6" /></span>
                      <span className="grid min-w-0 flex-1"><span className="font-semibold">{L("Upcoming care", "সামনের যত্ন")}</span>
                        <span className="text-sm text-pro-muted [overflow-wrap:anywhere]">{recentVisit ? L(`Last visit you recorded: ${formatBnDate(recentVisit.occurred_at)}`, `আপনার লেখা শেষ ভিজিট: ${formatBnDate(recentVisit.occurred_at)}`) : L("Visits, visit packet and help", "ভিজিট, ভিজিটের প্যাকেট ও সাহায্য")}</span></span>
                      <ChevronRight className="size-5 shrink-0 text-pro-primary" aria-hidden="true" />
                    </button>
                  </div>
                </section>
                </>}
                <p className="flex gap-2 text-sm text-pro-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{L("This information is only in your account. Nothing has been sent to anyone.", "এই তথ্য শুধু আপনার অ্যাকাউন্টে আছে। কাউকে পাঠানো হয়নি।")}</p>
              </div>}
              {area === "journey" && <div className="grid gap-8 sm:gap-10">
                {afterBirth && <p className="rounded-field border border-pro-border bg-pro-surface p-4">{L("Your pregnancy journey is kept here as history, exactly as you recorded it. Your recovery is on Today; your baby has a separate record.",
                  "আপনার গর্ভকালের যাত্রা এখানে ইতিহাস হিসেবে রাখা আছে, ঠিক যেমন আপনি লিখেছিলেন। সেরে ওঠার কথা ‘আজ’-এ; শিশুর আলাদা নথি আছে।")}</p>}
                {records.pregnancies.length ? <BabyStudio currentWeek={journey?.weeks ?? null} explored={guideSelection?.week ?? null}
                  onExplore={(week) => setGuideSelections((previous) => ({ ...previous, [guideKey]: week === null ? null : { week, day: 0 } }))} onOpenGuide={() => openTask("guide")} onWriteNote={() => openNote()} />
                  : <PreparationHero onAddDates={() => openTask("pregnancy")} onNote={() => openNote()} onAddMedicine={addMedicine} onCondition={() => { changeArea("history"); setRecordsTab("notes"); setComposer("cond"); }} onVisit={() => openTask("visit")} />}
                {journey && <JourneyTimeline dueDate={journey.dueDate} currentWeek={journey.weeks} visits={sortedVisits} />}
                <MemoriesPanel />
              </div>}
              {area === "wellbeing" && <div className="grid gap-8 sm:gap-10">
              <DailyTracker googleConfigured={Boolean(connectedWellbeing)} onAddWeight={addForMother}
                records={{ pregnancies: records.pregnancies, babies: records.babies }} selectedPregnancyId={selectedPregnancy?.id ?? null}
                onOpen={(place) => place.type === "measurement" ? addForMother() : place.type === "note" ? openNote() : place.type === "visit" ? openTask("visit") : place.type === "baby" ? openTask(records.babies.length ? "records" : "baby", records.babies.length ? "profiles" : undefined) : openTask("records")}
                weights={records.observations.filter((item) => item.kind === "weight").map((item) => ({ value: item.value, unit: item.unit, observed_at: item.observed_at }))} />
                  <RecentMeasures readings={records.observations.filter((item) => item.subject === "mother" && (!selectedPregnancy || !item.pregnancy_id || item.pregnancy_id === selectedPregnancy.id))} onAdd={addForMother} />
              <GoogleHealthDrawer defaultOpen>{connectedWellbeing ?? <GoogleHealthNotSetUp />}</GoogleHealthDrawer>
              </div>}
              {area === "history" && <div className="grid gap-6">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="grid gap-0.5"><h2 className="font-[family-name:var(--pro-font-heading)] text-2xl font-semibold">{L("History", "ইতিহাস")}</h2>
                    <p className="text-sm text-pro-muted">{L("Mother and baby records stay separate. Each value shows its source; a correction keeps the earlier value.", "মা ও শিশুর নথি আলাদা থাকে। প্রতিটি মানের উৎস দেখা যায়; সংশোধন করলে আগের মানও থেকে যায়।")}</p></div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => openTask("observation")} className={`${ui.primary} ${ui.small}`}><Plus className="size-4" aria-hidden="true" />{L("Add a measurement", "মাপ যোগ করুন")}</button>
                    <button type="button" onClick={() => openTask("visit")} className={`${ui.secondary} ${ui.small}`}><CalendarPlus className="size-4" aria-hidden="true" />{L("Record a visit", "ভিজিট লিখুন")}</button>
                  </div>
                </div>
                {recordsBody}
              </div>}
              {area === "care" && <div className="grid gap-8 sm:gap-10">
                <div role="tablist" aria-label={L("Care plan", "যত্নের পরিকল্পনা")} className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {planTabs.map(([key, title, hint], index) => <button key={key} type="button" role="tab" id={`plan-tab-${key}`} aria-controls="plan-panel" aria-selected={planTab === key} onClick={() => setPlanTab(key)}
                    className={`flex min-h-16 items-start gap-3 rounded-card border-[1.5px] p-3 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus ${planTab === key ? "border-pro-accent bg-pro-elevated" : "border-pro-border bg-pro-surface hover:bg-pro-elevated"}`}>
                    <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${planTab === key ? "bg-pro-accent text-pro-on-accent" : "border-2 border-pro-accent text-pro-accent"}`}>{bengaliNumber(index + 1)}</span>
                    <span className="grid"><b>{title}</b><small className="text-pro-muted">{hint}</small></span>
                  </button>)}
                </div>
                <div id="plan-panel" role="tabpanel" aria-labelledby={`plan-tab-${planTab}`} className="grid gap-6">
                  {planTab === "birth" && (records.pregnancies.length > 0 && stageNow?.stage !== "after_birth" ? <BirthPlanPanel /> : <p className="rounded-card border border-dashed border-pro-border p-5 text-pro-muted">গর্ভকালের তারিখ দিলে হাসপাতালে যাওয়ার প্রস্তুতি এখানে সাজাতে পারবেন।</p>)}
                  {planTab === "visit" && <VisitPrepPanel records={records} stage={heroWeeksLabel} kindLabel={(kind) => labels[kind] ?? kind} />}
                  {planTab === "pass" && <CarePassportPanel records={records} pregnancyId={selectedPregnancy?.id ?? null} stage={heroWeeksLabel} kindLabel={(kind) => labels[kind] ?? kind} />}
                  {planTab === "pack" && <AccountVisitPack headingRef={taskHeading} rows={recent.map((item) => ({ id: item.id, subject: item.subject, label: labels[item.kind] ?? item.kind, value: item.value, unit: item.unit, observedAt: formatBnDate(item.observed_at), source: accountSourceLabel(item) }))} onBack={() => setPlanTab("birth")} />}
                </div>
                <div className="grid gap-3">
                  <h2 className="text-2xl font-semibold">{L("Visits and appointments", "ভিজিট ও সাক্ষাৎ")}</h2>
                  <section className={`${ui.card} flex flex-wrap items-center justify-between gap-3`} aria-labelledby="care-visit-title">
                    <div className="grid min-w-0 gap-0.5">
                      <h2 id="care-visit-title" className="flex items-center gap-2 font-semibold"><CalendarDays className="size-5 text-pro-primary" aria-hidden="true" />সাম্প্রতিক ভিজিট</h2>
                      <p className="text-sm text-pro-muted">{recentVisit ? <>{formatBnDate(recentVisit.occurred_at)} · {recentVisit.place_note || "স্থান লেখা নেই"} · আপনার লেখা, বুকিং নয়</> : "এখনও কোনো ভিজিট লেখা নেই"}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <button type="button" onClick={() => openTask("visit")} className={`${ui.secondary} ${ui.small}`}><CalendarPlus className="size-4" aria-hidden="true" />ভিজিট লিখুন</button>
                      {recentVisit && <button type="button" onClick={() => openTask("records", "visits")} className={ui.link}>সব ভিজিট</button>}
                    </div>
                  </section>
                  <button type="button" onClick={() => { setPlanTab("pack"); window.scrollTo({ top: 0 }); }} className={`${ui.link} w-fit`}><Printer className="size-4" aria-hidden="true" />{L("Print a list of measurements", "মাপের তালিকা প্রিন্ট")}</button>
                </div>
                {journey && !afterBirth && <button type="button" onClick={() => openTask("guide")} className={`${ui.secondary} w-fit`}>{L("Weekly care guide: checks usually discussed", "সপ্তাহভিত্তিক যত্নের পথ: সাধারণত যা নিয়ে কথা হয়")}</button>}
              <section className="grid gap-3 rounded-card bg-pro-surface p-5 sm:p-6" aria-labelledby="after-birth-title">
                <div className="flex flex-wrap items-center gap-2"><h2 id="after-birth-title" className="text-xl font-semibold">সন্তান হওয়ার পর</h2><span className={ui.limitedTag}>সীমিত</span></div>
                <p>শিশুর আলাদা নথি ও মায়ের নিজের নোট রাখতে পারেন। পূর্ণ প্রসবোত্তর, টিকা ও শিশুর বৃদ্ধির নথি এখনও তৈরি হয়নি।</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={() => openTask("baby")} className={`${ui.secondary} ${ui.small}`}>শিশুর নথি খুলুন</button>
                  <button type="button" onClick={() => openNote()} className={`${ui.secondary} ${ui.small}`}>মায়ের নোট লিখুন</button>
                  <Link href="/app/shusthota" className={`${ui.secondary} ${ui.small}`}>সুস্থতা খুলুন</Link>
                </div>
              </section>
                <nav aria-labelledby="care-links-title" className="grid gap-3">
                  <h2 id="care-links-title" className="text-2xl font-semibold">{L("Help from the rest of PROHOR", "প্রহরের অন্য অংশ থেকে সাহায্য")}</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ActionTile href="/app/safety" external icon={<ShieldCheck className="size-5" />} title={L("Warning signs (Shonket)", "বিপদচিহ্ন (সংকেত)")} hint={L("Reviewed information and urgent help", "যাচাই করা তথ্য ও জরুরি সাহায্য")} />
                    <ActionTile href="/app/poth" external icon={<MapPin className="size-5" />} title={L("Find care (Poth)", "সেবা খুঁজুন (পথ)")} hint={L("Facilities and visit preparation", "সেবাকেন্দ্র ও ভিজিটের প্রস্তুতি")} />
                    <ActionTile href="/app/ask" external icon={<MessageCircle className="size-5" />} title={L("Ask PROHOR (Barta)", "প্রহরকে জিজ্ঞাসা (বার্তা)")} hint={L("Answers from approved sources", "অনুমোদিত উৎস থেকে উত্তর")} />
                    <ActionTile href="/app/bondhon" external icon={<HeartHandshake className="size-5" />} title={L("Supporters (Bondhon)", "সহায়ক (বন্ধন)")} hint={L("Share only what you choose", "শুধু যা বেছে নেন তা শেয়ার")} />
                  </div>
                </nav>
              </div>}
              </AreaGrid>
            </>}


            {task === "guide" && <CareGuide currentWeek={journey?.weeks ?? null} currentDay={journey?.days ?? 0} selection={guideSelection} onSelectionChange={(next) => setGuideSelections((previous) => ({ ...previous, [guideKey]: next }))} headingRef={taskHeading} onBack={() => openTask("home")} onAddNote={() => openNote()} bujhiHref="/app/bujhi" />}
            {task === "share" && <AccountVisitPack headingRef={taskHeading} rows={recent.map((item) => ({ id: item.id, subject: item.subject, label: labels[item.kind] ?? item.kind, value: item.value, unit: item.unit, observedAt: formatBnDate(item.observed_at), source: accountSourceLabel(item) }))} onBack={() => openTask("home")} />}


            {task === "pregnancy" && <form
              key={editingPregnancy?.id ?? "new"}
              className={formCard}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                const record = { label: data.get("label"), estimatedDueDate: data.get("due") || null, lastMenstrualPeriodDate: data.get("period") || null };
                void save(editingPregnancy ? { type: "edit_pregnancy", record: { ...record, id: editingPregnancy.id } } : { type: "pregnancy", record }, form, "গর্ভকালের নথি", "profiles");
              }}
            >
              <label className={ui.field}>গর্ভকালটি কী নামে রাখবেন?<span className={ui.hint}>যেমন: প্রথম গর্ভকাল</span>
                <input name="label" maxLength={100} required defaultValue={editingPregnancy?.label} className={ui.input} />
              </label>
              <fieldset className="grid gap-3">
                <legend className="mb-2 font-semibold">শিশু কবে আসতে পারে?<span className={`${ui.hint} block`}>যেটা জানেন সেটাই দিন। দুটো দিলে হিসাবে সম্ভাব্য প্রসবের তারিখ আগে ধরা হয়।</span></legend>
                <div className="grid grid-cols-3 rounded-pill bg-pro-surface p-1" role="group" aria-label="কীভাবে জানাবেন">
                  {([["edd", "তারিখ জানি"], ["lmp", "শেষ মাসিক মনে আছে"], ["month", "কত মাস চলছে জানি"]] as const).map(([way, text]) => <button key={way} type="button" aria-pressed={dateWay === way} onClick={() => setDateWay(way)}
                    className={`min-h-11 rounded-pill px-2 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${dateWay === way ? "bg-pro-elevated shadow-sm" : "text-pro-muted"}`}>{text}</button>)}
                </div>
                {dateWay === "edd" && <DateField key="due" name="due" label="প্রসবের সম্ভাব্য তারিখ" hint="রিপোর্ট বা চিকিৎসকের দেওয়া" defaultValue={editingPregnancy?.estimated_due_date?.slice(0, 10) ?? ""} min={today()} />}
                {dateWay === "lmp" && <DateField key="period" name="period" label="শেষ মাসিকের প্রথম দিন" defaultValue={editingPregnancy?.last_menstrual_period_date?.slice(0, 10) ?? ""} max={today()} />}
                {dateWay === "month" && <div className="grid gap-2">
                  <p className="font-semibold">কত মাস চলছে?</p>
                  <div className="grid grid-cols-5 gap-2 sm:grid-cols-9">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((month) => <button key={month} type="button" aria-pressed={monthsAlong === month} onClick={() => setMonthsAlong(month)}
                    className={`min-h-11 rounded-field border-[1.5px] font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${monthsAlong === month ? "border-pro-accent bg-pro-accent text-pro-on-accent" : "border-pro-border bg-pro-elevated"}`}>{bengaliNumber(month)}</button>)}</div>
                  {monthsAlong && <p className="text-sm text-pro-muted">আনুমানিক সপ্তাহ {bengaliNumber(monthsAlong * 4 + 1)} ধরে সম্ভাব্য তারিখ রাখা হবে: {formatBnDate(`${monthDueDate(monthsAlong)}T12:00:00+06:00`)}। এটা আপনার বলা মাস থেকে মোটামুটি হিসাব, চিকিৎসকের তারিখ নয়; পরে বদলাতে পারবেন।</p>}
                  <input type="hidden" name="due" value={monthsAlong ? monthDueDate(monthsAlong) : ""} />
                </div>}
                {/* Keep the date that is not on screen, so switching the way of entry never erases a saved value. */}
                {dateWay !== "lmp" && <input type="hidden" name="period" value={editingPregnancy?.last_menstrual_period_date?.slice(0, 10) ?? ""} />}
                {dateWay === "lmp" && <input type="hidden" name="due" value={editingPregnancy?.estimated_due_date?.slice(0, 10) ?? ""} />}
              </fieldset>
              {formActions(editingPregnancy ? "পরিবর্তন সংরক্ষণ করুন" : "নথি সংরক্ষণ করুন")}
            </form>}

            {task === "baby" && <form
              key={editingBaby?.id ?? "new"}
              className={formCard}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                const record = { label: data.get("label"), pregnancyId: data.get("pregnancy") || null, birthDate: data.get("birth") || null };
                void save(editingBaby ? { type: "edit_baby", record: { ...record, id: editingBaby.id } } : { type: "baby", record }, form, "শিশুর নথি", "profiles");
              }}
            >
              <label className={ui.field}>শিশুর নথির নাম<span className={ui.hint}>যেমন: শিশু ক</span>
                <input name="label" maxLength={100} required defaultValue={editingBaby?.label} className={ui.input} />
              </label>
              <label className={ui.field}>কোন গর্ভকালের সঙ্গে<span className={ui.hint}>ঐচ্ছিক</span>{pregnancySelect("pregnancy", editingBaby?.pregnancy_id ?? "")}</label>
              <DateField name="birth" label="জন্মের তারিখ" hint="ঐচ্ছিক" max={today()} defaultValue={editingBaby?.birth_date?.slice(0, 10) ?? ""} />
              {formActions(editingBaby ? "পরিবর্তন সংরক্ষণ করুন" : "শিশুর নথি সংরক্ষণ করুন")}
            </form>}

            {task === "observation" && <section className={formCard} aria-label="মাপ বা নোট">
              <Segmented legend="কার নথি?" name="observation-subject" value={subject} options={subjectOptions} onChange={selectSubject} disabled={pendingObservation !== null} />
              {subject === "mother"
                ? <label className={ui.field}>গর্ভকাল<span className={ui.hint}>ঐচ্ছিক</span><select value={pregnancyId} disabled={pendingObservation !== null} onChange={(event) => setPregnancyId(event.target.value)} className={ui.input}><option value="">কোনো গর্ভকাল বেছে নেওয়া নেই</option>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                : babySelect}
              <form
                className="grid gap-5"
                hidden={pendingObservation !== null}

                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  const date = String(data.get("date"));
                  const record = (measurementKind: string, value: unknown, measurementUnit: string | null) => ({
                    type: "observation",
                    record: {
                      destination: subject === "mother" ? { subject, pregnancyId: pregnancyId || null } : { subject, babyId: selectedBabyId },
                      measurement: { kind: measurementKind, value, unit: measurementUnit },
                      observedAt: `${date}T00:00:00+06:00`,
                      sourceNote: null,
                    },
                  });
                  const isBp = kind === "blood_pressure";
                  const payload = isBp
                    ? [record("systolic_blood_pressure", data.get("systolic"), "mm[Hg]"), record("diastolic_blood_pressure", data.get("diastolic"), "mm[Hg]")]
                    : record(kind, data.get("value"), kind === "note" ? null : unit);
                  const shownValue = isBp ? `${String(data.get("systolic") ?? "")}/${String(data.get("diastolic") ?? "")}` : String(data.get("value") ?? "");
                  setPendingObservation({ payload, form, summary: `${subject === "mother" ? "মায়ের নথি" : `শিশুর নথি: ${visibleBabies.find((item) => item.id === selectedBabyId)?.label ?? ""}`} · ${labels[kind]}: ${shownValue} ${kind === "note" ? "" : unit} · ${date}` });
                  requestAnimationFrame(() => reviewHeading.current?.focus());
                }}
              >

                <label className={ui.field}>কী লিখবেন
                  <select value={kind} onChange={(event) => { const selected = choices[subject].find((choice) => choice[0] === event.target.value); setKind(selected?.[0] ?? "weight"); setUnit(selected?.[1] ?? "kg"); }} className={ui.input}>
                    {choices[subject].map(([value]) => <option key={value} value={value}>{labels[value]}</option>)}
                  </select>
                </label>
                {kind === "blood_pressure" && <div className="grid gap-5 sm:grid-cols-2">
                  <label className={ui.field}>ওপরের সংখ্যা (সিস্টোলিক)<span className={ui.hint}>যেমন ১১২ · mmHg</span><input name="systolic" required inputMode="numeric" pattern="[0-9]{2,3}" className={ui.input} /></label>
                  <label className={ui.field}>নিচের সংখ্যা (ডায়াস্টোলিক)<span className={ui.hint}>যেমন ৭২ · mmHg</span><input name="diastolic" required inputMode="numeric" pattern="[0-9]{2,3}" className={ui.input} /></label>
                </div>}
                {kind !== "blood_pressure" && <div className="grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                  <label className={ui.field}>{kind === "note" ? "নোট" : `${labels[kind]}-এর মান`}
                    {kind === "note"
                      ? <textarea name="value" required maxLength={2000} className={`${ui.input} min-h-28`} />
                      : <input name="value" required inputMode="decimal" pattern="-?[0-9]{1,9}(\.[0-9]{1,6})?" className={ui.input} />}
                  </label>
                  {kind !== "note" && (unitOptions[kind]
                    ? <label className={ui.field}>একক<select value={unit} onChange={(event) => setUnit(event.target.value)} className={ui.input}>{unitOptions[kind].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                    : <p className={ui.field}>একক<span className="flex min-h-12 items-center font-normal">{unit}</span></p>)}
                </div>}
                {dateField("কবে মাপা হয়েছে")}
                <p className="flex gap-2 text-sm text-pro-muted"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />রক্তচাপের উপরের ও নিচের সংখ্যা আলাদা করে রাখা হয়। যেমন লেখা আছে তেমনই লিখুন; কোনো রোগনির্ণয় বা ব্যাখ্যা দেওয়া হয় না।</p>
                <div className="flex flex-wrap gap-3 border-t border-pro-border pt-4">
                  <button type="submit" disabled={busy || (subject === "baby" && !selectedBabyId)} className={`${ui.primary} max-sm:w-full`}>দেখে নিন →</button>
                  <button type="button" onClick={() => openTask("home")} className={`${ui.secondary} max-sm:w-full`}>বাতিল</button>
                </div>
              </form>
              {pendingObservation && <section className="grid gap-3 rounded-field border-[1.5px] border-pro-primary bg-pro-surface p-4" aria-labelledby="observation-review-title">
                <h2 id="observation-review-title" ref={reviewHeading} tabIndex={-1} className="text-xl font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">সংরক্ষণের আগে দেখুন</h2>
                <p className="text-lg [overflow-wrap:anywhere]">{pendingObservation.summary}</p><p className={ui.tag}>উৎস: আপনার লেখা · চিকিৎসক যাচাই করেননি</p>
                <div className="flex flex-wrap gap-3"><button type="button" disabled={busy} onClick={() => { void save(pendingObservation.payload, pendingObservation.form, "তথ্যটি", "measures").then((saved) => { if (saved) setPendingObservation(null); }); }} className={`${ui.primary} max-sm:w-full`}>{busy ? "সংরক্ষণ হচ্ছে…" : "অ্যাকাউন্টে সংরক্ষণ করুন"}</button><button type="button" disabled={busy} onClick={() => setPendingObservation(null)} className={`${ui.secondary} max-sm:w-full`}>বদলাতে ফিরে যান</button></div>

              </section>}
            </section>}

            {task === "note" && <div className="grid max-w-2xl gap-5">
              <Segmented legend="কী লিখবেন?" name="note-kind" value={noteKind} options={[{ value: "symptom", label: "উপসর্গ বা অনুভূতি" }, { value: "condition", label: "নিজের লক্ষ্য করা অবস্থা" }]} onChange={setNoteKind} />
              {noteKind === "symptom" ? <form
                key="symptom"
                className={formCard}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  void save({ type: "symptom_note", record: { pregnancyId: data.get("pregnancy") || null, note: data.get("note"), occurredAt: `${data.get("date")}T00:00:00+06:00` } }, form, "উপসর্গের নোট", "notes");
                }}
              >
                <label className={ui.field}>আপনার নোট<span className={ui.hint}>চিকিৎসকের সঙ্গে পরের আলাপের জন্য নিজের ভাষায় লিখুন</span>
                  <textarea key={noteStart} name="note" maxLength={2000} required defaultValue={noteStart} className={`${ui.input} min-h-32`} />
                </label>
                <div className="grid gap-5 sm:grid-cols-2">
                  {dateField("তারিখ")}
                  <label className={ui.field}>গর্ভকাল<span className={ui.hint}>ঐচ্ছিক</span>{pregnancySelect("pregnancy")}</label>
                </div>
                {formActions("নোট সংরক্ষণ করুন")}
              </form> : <form
                key="condition"
                className={formCard}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  void save({ type: "condition", record: { pregnancyId: data.get("pregnancy") || null, label: data.get("label"), documentedAt: `${data.get("date")}T00:00:00+06:00`, sourceNote: data.get("sourceNote") || null } }, form, "আপনার লেখা অবস্থা", "notes");
                }}
              >
                <p className={ui.limitedTag}>আপনার নিজের নোট · রোগনির্ণয় নয়</p>
                <label className={ui.field}>কী লিখে রাখতে চান?<span className={ui.hint}>যেমন: আগে থেকে থাইরয়েডের সমস্যা আছে</span>
                  <input name="label" maxLength={300} required className={ui.input} />
                </label>
                <div className="grid gap-5 sm:grid-cols-2">
                  {dateField("কবে লক্ষ্য করেছেন")}
                  <label className={ui.field}>গর্ভকাল<span className={ui.hint}>ঐচ্ছিক</span>{pregnancySelect("pregnancy")}</label>
                </div>
                <label className={ui.field}>তথ্যটি কোথা থেকে জেনেছেন?<span className={ui.hint}>ঐচ্ছিক · যেমন: ২০২৫ সালের প্রেসক্রিপশন</span>
                  <input name="sourceNote" maxLength={500} className={ui.input} />
                </label>
                {formActions("নোট সংরক্ষণ করুন")}
              </form>}
            </div>}

            {task === "visit" && <form
              className={formCard}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                void save({ type: "visit", record: { subject, parentId: subject === "mother" ? pregnancyId || null : selectedBabyId || null, occurredAt: `${data.get("date")}T00:00:00+06:00`, placeNote: data.get("place") || null, note: data.get("note") || null } }, form, "ভিজিট", "visits");
              }}
            >
              <Segmented legend="কার ভিজিট?" name="visit-subject" value={subject} options={subjectOptions} onChange={selectSubject} />
              {subject === "mother"
                ? <label className={ui.field}>গর্ভকাল<span className={ui.hint}>ঐচ্ছিক</span><select value={pregnancyId} onChange={(event) => setPregnancyId(event.target.value)} className={ui.input}><option value="">কোনো গর্ভকাল বেছে নেওয়া নেই</option>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                : babySelect}
              {dateField("ভিজিটের তারিখ")}
              <label className={ui.field}>কোথায়<span className={ui.hint}>ঐচ্ছিক · যেমন: উপজেলা স্বাস্থ্য কমপ্লেক্স</span><input name="place" maxLength={300} className={ui.input} /></label>
              <label className={ui.field}>কী মনে রাখতে চান?<span className={ui.hint}>ঐচ্ছিক</span><textarea name="note" maxLength={2000} className={`${ui.input} min-h-28`} /></label>
              {formActions("ভিজিট সংরক্ষণ করুন", subject === "baby" && !selectedBabyId)}
            </form>}

            {task === "records" && <div className="grid gap-5">{recordsBody}</div>}
          </>
        )
      )}

      <p className="flex flex-wrap items-start gap-2 border-t border-pro-border pt-4 text-sm text-pro-muted"><span className={ui.limitedTag}>পরীক্ষামূলক</span><span className="min-w-0 flex-1">এই সংস্করণে শুধু নমুনা তথ্য লিখুন। এখানে লেখা তথ্য আপনার অ্যাকাউন্টে থাকে; ডেমোতে লেখা তথ্য এখানে আসে না।</span></p>

    </div>
  );
}
