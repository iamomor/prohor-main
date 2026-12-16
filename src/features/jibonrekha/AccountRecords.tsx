"use client";

import { ReadAloudButton } from "@/features/adapt";
import Link from "next/link";

import { useCallback, useEffect, useRef, useState } from "react";
import { Baby, CalendarPlus, HeartHandshake, Info, MapPin, MessageCircle, NotebookPen as NotebookPenIcon, PenLine, Plus, ShieldCheck } from "lucide-react";
import { AreaNav, areas, type Area } from "./studio/AreaNav";
import { BabyStudio } from "./studio/BabyStudio";
import { PregnancyDatesInline, PregnancySetup } from "./studio/PregnancySetup";
import { JourneyTimeline } from "./studio/JourneyTimeline";
import { MemoriesPanel } from "./studio/MemoriesPanel";
import { BirthPlanPanel, type PreparationProgress } from "./care-plan/BirthPlanPanel";
import { VisitPrepPanel } from "./care-plan/VisitPrepPanel";
import { CarePassportPanel } from "./care-plan/CarePassportPanel";
import { PostpartumHero, PreparationHero } from "./studio/StageHeroes";
import { RecoveryPanel } from "./RecoveryPanel";
import { BabyPanel } from "./BabyPanel";
import { babyDay } from "./newborn";
import { recoveryNoteStart, type RecoveryTopicId } from "./postpartum";
import { stageOn } from "./life-stage";
import { careForWeek } from "./care-guide-data";

import { PregnancyHero } from "./PregnancyHero";
import { DateField } from "./DateField";
import { FeelingRow } from "./studio/TodayParts";
import { AreaGrid, ModuleHeader, useDeviceDay, type LifeStage } from "./studio/ModuleShell";
import { GoogleHealthSection, GoogleHealthNotSetUp } from "./google-health/GoogleHealthDrawer";
import { ConnectedWellbeing } from "./google-health/ConnectedWellbeing";
import type { ManualEntry } from "./daily-view";
import { RecentMeasures, series } from "./RecentMeasures";
import { DailyTracker } from "./DailyTracker";
import { SleepWeek } from "./SleepWeek";
import { CareGuide } from "./CareGuide";
import { saveDiaryEntry } from "@/features/shusthota/api";
import { VoiceDictationButton } from "@/features/adapt/components/VoiceDictationButton";
import { AccountVisitPack } from "./AccountVisitPack";
import "./studio/prototype-layout.css";
import "./studio/prototype-v4.css";
import { AddSheet, GhInline, ModRow, Onboarding, RailV4, Speak, StageCard, Todo, Trimline, bnNum, type AddKind, type GhState } from "./studio/V4";
import { accountDueDate, accountJourney } from "./account-journey";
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
  created_at?: string;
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
const pageSize = 6;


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

export function AccountRecords({ accountId, connectedWellbeing, userName }: { accountId: string; connectedWellbeing?: { automatic: boolean; initialResult?: string }; userName?: string }) {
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
  const [historyPregnancyId, setHistoryPregnancyId] = useState("");
  const [historyBabyId, setHistoryBabyId] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyKind, setHistoryKind] = useState("all");
  const [historyLimit, setHistoryLimit] = useState(pageSize);
  const [historyOrder, setHistoryOrder] = useState<"new" | "old">("new");
  const [recordsTab, setRecordsTab] = useState<RecordsTab>("measures");
  const [noteKind, setNoteKind] = useState<"symptom" | "condition">("symptom");
  const [noteText, setNoteText] = useState("");
  const [afterBirthView, setAfterBirthView] = useState<"recovery" | "baby">("recovery");
  const [babyViewId, setBabyViewId] = useState("");
  const [task, setTask] = useState<Task>("home");
  const [observationDate, setObservationDate] = useState("");
  const [manualWellbeing, setManualWellbeing] = useState<ManualEntry[] | null>(null);
  const [weekProgress, setWeekProgress] = useState<{ written: number | null; skipped: number } | null>(null);
  const [googleConnectionLabel, setGoogleConnectionLabel] = useState("");
  const [todayProgress, setTodayProgress] = useState<{ written: number; total: number } | null>(null);
  const [feelingEntry, setFeelingEntry] = useState<{ feeling: string; date: string; day: string } | null>(null);
  const [planTab, setPlanTab] = useState<"birth" | "bag" | "visit" | "pass" | "pack">("birth");
  const [ghState, setGhState] = useState<GhState>(connectedWellbeing ? "checking" : "unconfigured");
  const [onbStage, setOnbStage] = useState<0 | 3 | 4>(0);
  const [babyPreset, setBabyPreset] = useState<{ tab: "today" | "growth" | "vax" | "mile"; log: "feeding-min" | "sleep" | "diaper_wet" | null }>({ tab: "today", log: null });
  const [preparationProgress, setPreparationProgress] = useState<PreparationProgress | null>(null);
  const [visitQuestions, setVisitQuestions] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const [onbDone, setOnbDone] = useState(() => typeof window !== "undefined" && window.localStorage.getItem(`prohor:jibonrekha:onboarded:${accountId}`) === "1");
  const finishOnboarding = () => { window.localStorage.setItem(`prohor:jibonrekha:onboarded:${accountId}`, "1"); setOnbDone(true); setOnbStage(0); };
  // Real Google Health connection state (connectedWellbeing only means the server is configured).
  useEffect(() => {
    if (!connectedWellbeing) return;
    const controller = new AbortController();
    void fetch("/api/google-health/connection", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("gh");
        const result = await response.json() as { connection?: { granted_scopes: string[] } | null; reconnect?: boolean };
        if (!result.connection) { setGhState(result.reconnect ? "error" : "off"); return; }
        const scopes = result.connection.granted_scopes;
        const groups = [".sleep.readonly", ".activity_and_fitness.readonly", ".health_metrics_and_measurements.readonly"]
          .filter(suffix => scopes.some(scope => scope.endsWith(suffix))).length;
        setGhState(groups >= 3 ? "on" : "partial");
      })
      .catch(() => { if (!controller.signal.aborted) setGhState("error"); });
    return () => controller.abort();
  }, [connectedWellbeing, area]);
  const openGoogleHealth = useCallback(() => {
    setArea("wellbeing");
    const url = new URL(window.location.href);
    url.searchParams.set("area", "wellbeing"); url.hash = "#google-health";
    window.history.replaceState(null, "", url);
    requestAnimationFrame(() => document.getElementById("google-health")?.scrollIntoView({ block: "start" }));
  }, []);
  const [composer, setComposer] = useState<null | "sym" | "feel" | "cond">(null);
  const [composerText, setComposerText] = useState("");
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const composerButton = useRef<HTMLButtonElement>(null);
  const taskHeading = useRef<HTMLHeadingElement>(null);
  const homeHeading = useRef<HTMLHeadingElement>(null);
  const statusFocus = useRef<HTMLParagraphElement>(null);
  const errorFocus = useRef<HTMLDivElement>(null);
  const pendingRequests = useRef(new Map<string, string>());
  const savingRequest = useRef(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [correctionReview, setCorrectionReview] = useState<{ form: HTMLFormElement; value: string; unit: string | null; reason: string } | null>(null);
  const correctionHeading = useRef<HTMLHeadingElement>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const [pendingObservation, setPendingObservation] = useState<{
    payload: unknown;
    form: HTMLFormElement;
    details: { label: string; value: string }[];
  } | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const [savedObservation, setSavedObservation] = useState<{ label: string; value: string }[] | null>(null);
  // Set only when the pregnancy/baby form is editing an existing record.
  const [editingId, setEditingId] = useState<string | null>(null);
  function openTask(next: Task, tab?: RecordsTab, date?: string) {
    setPendingObservation(null);
    setSavedObservation(null);
    setTask(next);
    if (next === "observation") {
      setObservationDate(date ?? deviceDay);
      changeArea("wellbeing");
    }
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

  async function save(payload: unknown, form: HTMLFormElement, label: string, afterTab: RecordsTab, keepViewOrOnSaved: boolean | (() => void) = false) {    if (savingRequest.current) return false;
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
      historyDialog.current?.close();
      await load();
      if (typeof keepViewOrOnSaved === "function") keepViewOrOnSaved();
      else if (!keepViewOrOnSaved) { if (afterTab === "profiles" || afterTab === "notes" || afterTab === "visits") openTask("home"); else openTask("records", afterTab); }      requestAnimationFrame(() => statusFocus.current?.focus());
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
  const visible = filterAccountHistory(activeObservations, records?.babies ?? [], {
    subject: historySubject, pregnancyId: historyPregnancyId, babyId: historyBabyId, kind: historyKind, query: historyQuery,
  }, labels);
  const hasHistoryFilters = Boolean(historyQuery || historyPregnancyId || historySubject !== "both" || historyKind !== "all" || historyOrder !== "new");
  function clearHistoryFilters() {
    setHistoryQuery("");
    setHistoryKind("all");
    setHistorySubject("both");
    setHistoryPregnancyId("");
    setHistoryBabyId("");
    setHistoryOrder("new");
    setHistoryLimit(pageSize);
  }
  if (historyOrder === "old") visible.reverse();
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
  const currentPregnancyId = records && !pregnancyId ? stageOn(deviceDay, { pregnancies: records.pregnancies, babies: records.babies }).pregnancyId : null;
  const selectedPregnancy = records ? selectAccountPregnancyFn(records.pregnancies, pregnancyId, currentPregnancyId) : undefined;
  const journey = selectedPregnancy ? accountJourney(selectedPregnancy, deviceDay) : null;
  const recordCreatedAt = selectedPregnancy?.created_at ? Date.parse(selectedPregnancy.created_at) : Number.NaN;
  const joinedJourney = selectedPregnancy && Number.isFinite(recordCreatedAt)
    ? accountJourney(selectedPregnancy, new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(recordCreatedAt))
    : null;

  const guideKey = selectedPregnancy?.id ?? "none";
  const guideSelection = guideSelections[guideKey] ?? null;
  const previewing = Boolean(journey && guideSelection && (guideSelection.week !== journey.weeks || guideSelection.day !== journey.days));


  const recent = [...activeObservations].sort((a, b) => b.observed_at.localeCompare(a.observed_at));
  const printChildren = new Map(records?.babies.map((baby, index) => [baby.id, { number: index + 1, label: baby.label }]));
  const printRows = recent.filter((item) => item.unit && Number.isFinite(Number(item.value)) && item.value.trim()).map((item) => ({
    id: item.id, subject: item.subject, child: item.subject === "baby" ? printChildren.get(item.baby_id ?? "") : undefined,
    label: labels[item.kind] ?? item.kind, value: item.value,
    unit: item.unit, observedAt: formatBnDate(item.observed_at), source: accountSourceLabel(item),
  }));

  function addForMother() { selectSubject("mother"); openTask("observation"); }
  function addBloodPressure(date: string) {
    selectSubject("mother");
    setKind("blood_pressure");
    setUnit("mm[Hg]");
    openTask("observation", undefined, date);
  }
  function addWeightOn(date: string) { selectSubject("mother"); setKind("weight"); setUnit("kg"); openTask("observation", undefined, date); }
  function openMaternalVisit() { selectSubject("mother"); openTask("visit"); }
  function writeRecoveryNote(topic: RecoveryTopicId) { setNoteKind("symptom"); const start = recoveryNoteStart(topic, L.bn); setNoteText(start); openTask("note"); }
  function openNote() { setNoteText(""); openTask("note"); }
  function addMedicine() { setNoteKind("symptom"); const start = L("Medicine: ", "ওষুধ: "); setNoteText(start); openTask("note"); }
  function openDatedNote() {
    setNoteKind(composer === "cond" ? "condition" : "symptom");
    setNoteText(composer === "feel" && composerText.trim() ? `মনের অবস্থা: ${composerText}` : composerText);
    openTask("note");
  }
  function closeComposer() {
    setComposer(null);
    setComposerText("");
  }  function editRecord(next: "pregnancy" | "baby", id: string) {
    openTask(next);
    setEditingId(id);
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

  function openBabyVisit(id: string) {
    selectSubject("baby");
    setPregnancyId(records?.babies.find((baby) => baby.id === id)?.pregnancy_id ?? "");
    setBabyId(id);
    openTask("visit");
  }
  const sortedVisits = [...(records?.visits ?? [])].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const maternalMeasures = activeObservations.filter((item) => item.subject === "mother" && (!selectedPregnancy || !item.pregnancy_id || item.pregnancy_id === selectedPregnancy.id));
  const maternalVisits = sortedVisits.filter((visit) => visit.subject === "mother" && (!selectedPregnancy || visit.pregnancy_id === selectedPregnancy.id));
  const recentVisit = maternalVisits[0] ?? null;
  const pressurePoints = series(maternalMeasures, "bp");
  const bpPoint = pressurePoints[0];
  const latestBp = bpPoint ? { value: bpPoint.values.join("/"), at: bpPoint.at } : null;
  const stageNow = records ? stageOn(deviceDay, { pregnancies: records.pregnancies, babies: records.babies }, selectedPregnancy?.id ?? null) : null;
  const afterBirth = stageNow?.stage === "after_birth";
  const latestBaby = records ? [...records.babies].filter((item) => item.birth_date).sort((a, b) => (b.birth_date ?? "").localeCompare(a.birth_date ?? ""))[0] ?? null : null;
  const recoveryBabyDay = afterBirth && latestBaby ? babyDay(activeObservations, latestBaby.id, deviceDay) : null;
  const journeyBirthDate = afterBirth && selectedPregnancy && records
    ? records.babies.flatMap((baby) => baby.pregnancy_id === selectedPregnancy.id && baby.birth_date && baby.birth_date <= deviceDay ? [baby.birth_date] : []).sort()[0]
    : undefined;
  const timelineJourney = journeyBirthDate && selectedPregnancy
    ? accountJourney(selectedPregnancy, journeyBirthDate, { recordedBirth: true })
    : journey;
  const heroWeeksLabel = journey && stageNow?.stage === "pregnancy" ? L(`Pregnancy week ${journey.weeks} + ${journey.days} days`, `গর্ভকাল ${new Intl.NumberFormat("bn-BD").format(journey.weeks)} সপ্তাহ ${new Intl.NumberFormat("bn-BD").format(journey.days)} দিন`) : null;
  const heroCare = journey && journey.weeks >= 1 ? careForWeek(Math.min(journey.weeks, 41))[0] : undefined;
  const heroMessage = heroCare ? L(`Around this week people often discuss: ${heroCare.title}`, `এই সময়ে সাধারণত যা নিয়ে কথা হয়: ${heroCare.title}`) : L("Take each day gently. Write down any questions for your next visit.", "প্রতিটি দিন ধীরে নিন। পরের ভিজিটের প্রশ্নগুলো লিখে রাখুন।");
  const areaSummary = {
    today: afterBirth ? "জন্মের পর। মায়ের সেরে ওঠার নোট ও শিশুর তথ্য আলাদা থাকে।" : "প্রস্তুতির আজ। নিজের স্বাস্থ্য লিখুন, অথবা গর্ভকালের তারিখ যোগ করুন।",
    journey: "আমার যাত্রা। নিজের দেওয়া তারিখ ধরে শিশুর বিকাশের শিক্ষামূলক চিত্র ও নথিভুক্ত ভিজিট দেখা যায়।",
    wellbeing: "সুস্থতা ও মাপ। নিজের লেখা, সাম্প্রতিক মাপ এবং ঐচ্ছিক Google Health সংযোগ।",
    history: "ইতিহাস। মা ও শিশুর নথি আলাদা চিহ্নিত। মাপের সারি খুললে উৎস ও সংশোধন দেখা যায়।",
    care: "যত্নের পরিকল্পনা। হাসপাতালে যাওয়া, ডাক্তার দেখানো, স্বাস্থ্যের এক পাতা ও মাপের তালিকা প্রিন্ট করার চারটি কাজ।",
  }[area];
  const planTabs = ([
    ["birth", L("Preparing to go to hospital", "হাসপাতালে যাওয়ার প্রস্তুতি"), L("Where, who with you", "কোথায় যাবেন, কে সঙ্গে যাবে")],
    ["bag", L("Packing the bag", "ব্যাগ গোছানো"), L("What to take with you", "কী কী সঙ্গে নেবেন")],
    ["visit", L("Before seeing the doctor", "ডাক্তার দেখানোর আগে"), L("What to ask, what to take", "কী জিজ্ঞেস করবেন, কী নেবেন")],
    ["pass", L("My health on one page", "আমার স্বাস্থ্যের এক পাতা"), L("To show any doctor", "যে কোনো ডাক্তারকে দেখানোর জন্য")],
    ["pack", L("Print measurements", "মাপের তালিকা প্রিন্ট"), L("Chosen measurements on paper", "বাছাই করা মাপ কাগজে নিন")],
  ] as const).filter(([key]) => !afterBirth || (key !== "birth" && key !== "bag"));
  const effectivePlanTab = afterBirth && (planTab === "birth" || planTab === "bag") ? "visit" : planTab;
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
  const shellStage: LifeStage = stageNow?.stage === "after_birth" ? "after_birth" : stageNow?.stage === "pregnancy" ? "pregnancy" : "pre";
  const daysSinceBirth = latestBaby?.birth_date ? Math.max(0, Math.round((Date.parse(`${deviceDay}T12:00:00+06:00`) - Date.parse(`${latestBaby.birth_date.slice(0, 10)}T12:00:00+06:00`)) / 86_400_000)) : null;
  const dueDate = selectedPregnancy ? accountDueDate(selectedPregnancy) : null;
  const daysToDue = dueDate ? Math.round((Date.parse(dueDate) - Date.parse(deviceDay)) / 86_400_000) : null;
  const journeyReferenceWeek = afterBirth
    ? Math.min(41, Math.max(1, timelineJourney?.weeks ?? 40))
    : daysToDue !== null && daysToDue < 0 ? Math.min(41, 40 + Math.floor(-daysToDue / 7)) : null;
  const viewingBaby = afterBirthView === "baby" && Boolean(records?.babies.length);
  const inWorkspace = task === "home" || task === "observation";
  const onBabyPage = viewingBaby && task === "home";
  const shownBabyId = records?.babies.some(item => item.id === babyViewId) ? babyViewId : records?.babies[0]?.id ?? "";
  function switchRecord(nextBabyId: string | null) {
    if (savingRequest.current) return;
    if (task === "observation") openTask("home");
    setAfterBirthView(nextBabyId ? "baby" : "recovery");
    if (nextBabyId) setBabyViewId(nextBabyId);
    changeArea("today");
  }
  const trimesterName = journey ? (journey.weeks < 14 ? "প্রথম ত্রৈমাসিক" : journey.weeks < 28 ? "দ্বিতীয় ত্রৈমাসিক" : "তৃতীয় ত্রৈমাসিক") : "";
  const headerLede = shellStage === "pre"
    ? L("The time before pregnancy. Keep your own health here; once you add pregnancy dates this page changes by itself.", "গর্ভধারণের আগের সময়। নিজের স্বাস্থ্য রাখুন — গর্ভকালের তারিখ দিলে এই পাতা নিজে বদলে যাবে।")
    : shellStage === "after_birth"
      ? L(`${daysSinceBirth ?? 0} days since birth. Your recovery and your baby's day are kept on two separate lines.`, `শিশুর জন্মের পর ${bengaliNumber(daysSinceBirth ?? 0)} দিন। আপনার সেরে ওঠা আর শিশুর দিন — দুটো আলাদা রেখায়।`)
      : L("Your day at a glance. Your week is worked out every day from the date you wrote.", "আজকের দিনটা এক নজরে। সপ্তাহ আপনার লেখা তারিখ থেকে প্রতিদিন নিজে হিসাব হয়।");
  const headerMeta = !records ? null : shellStage === "pregnancy" && journey && daysToDue !== null ? <>
    <span><b className="font-semibold">সপ্তাহ {bengaliNumber(journey.weeks)} + {bengaliNumber(journey.days)} দিন · {trimesterName}</b> <span className="text-pro-muted">· জীবনরেখা</span></span>
    <span><b className="font-semibold">{daysToDue >= 0 ? `আর ${bengaliNumber(daysToDue)} দিন` : `তারিখ ${bengaliNumber(-daysToDue)} দিন পেরিয়েছে`}</b> <span className="text-pro-muted">· সম্ভাব্য তারিখ {formatBnDate(journey.dueDate)} (আপনার লেখা)</span></span>
  </> : shellStage === "pregnancy" && dueDate && daysToDue !== null && daysToDue < 0 ? <>
    <span><b className="font-semibold">সম্ভাব্য তারিখ পেরিয়েছে</b> · {formatBnDate(dueDate)}</span>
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
      ? <div className="grid justify-items-start">
        <p>{L("Has your baby arrived earlier than planned?", "শিশু কি নির্ধারিত সময়ের আগেই এসে গেছে?")}</p>
        <button type="button" onClick={() => openTask("baby")} className={ui.link}>{L("Yes, add birth details", "হ্যাঁ, জন্মের তথ্য লিখুন")}</button>
      </div>
      : shellStage === "pre" && records ? <div className="grid justify-items-start">
        <p>{L("Pregnant? Enter your estimated due date or the first day of your last period.", "গর্ভবতী হয়েছেন? সম্ভাব্য প্রসবের তারিখ বা শেষ মাসিকের প্রথম দিন দিন — যে সপ্তাহেই যোগ দিন, বাকিটা জীবনরেখা নিজে হিসাব করবে।")}</p>
        <button type="button" onClick={() => openTask("pregnancy")} className={ui.link}>{L("Add pregnancy dates", "গর্ভকালের তারিখ যোগ করুন")}</button>
      </div> : null;
  const rail = <RailV4 ghState={ghState} ghLabel={googleConnectionLabel} onHealth={openGoogleHealth} />;

  const recordsBody = records ? <>
              <ViewSwitch label="ইতিহাসের ধরন" value={recordsTab} onChange={setRecordsTab} options={[
                { value: "measures", label: `মাপ ${bengaliNumber(activeObservations.length)}` },
                { value: "notes", label: `নোট ${bengaliNumber(notesCount)}` },
                { value: "visits", label: `ভিজিট ${bengaliNumber(records.visits.length)}` },
                { value: "profiles", label: "গর্ভকাল ও শিশু" },
              ]} />

              {recordsTab === "measures" && <section className="grid gap-4" aria-label="মাপের ইতিহাস">
                <div className="jr-history-filters">
                  <label className={ui.field}><span className="sr-only">খুঁজুন</span><input type="search" value={historyQuery} onChange={(event) => { setHistoryQuery(event.target.value); setHistoryLimit(pageSize); }} placeholder="খুঁজুন, যেমন: ওজন" className={ui.input} /></label>
                  <label className={ui.field}><span className="sr-only">কার তথ্য</span>
                    <select value={historyBabyId ? `baby:${historyBabyId}` : historySubject} onChange={(event) => {
                      const value = event.target.value;
                      setHistorySubject(value.startsWith("baby:") || value === "baby" ? "baby" : value === "mother" ? "mother" : "both");
                      setHistoryBabyId(value.startsWith("baby:") ? value.slice(5) : "");
                      setHistoryLimit(pageSize);
                    }} className={ui.input}>
                      <option value="both">মা ও শিশু</option><option value="mother">শুধু মা</option><option value="baby">সব শিশু</option>
                      {records.babies.map((baby) => <option key={baby.id} value={`baby:${baby.id}`}>{baby.label}</option>)}
                    </select>
                  </label>
                  <label className={ui.field}><span className="sr-only">মাপের ধরন</span>
                    <select value={historyKind} onChange={(event) => { setHistoryKind(event.target.value); setHistoryLimit(pageSize); }} className={ui.input}><option value="all">সব ধরন</option>{[...new Set(activeObservations.map((item) => item.kind))].map((value) => <option key={value} value={value}>{recordKindLabel(value, L.bn)}</option>)}</select>
                  </label>
                  <label className={ui.field}><span className="sr-only">গর্ভকাল</span>
                    <select value={historyPregnancyId} onChange={(event) => { setHistoryPregnancyId(event.target.value); setHistoryLimit(pageSize); }} className={ui.input}><option value="">সব গর্ভকাল</option>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
                  </label>
                  <label className={ui.field}><span className="sr-only">সাজানো</span>
                    <select value={historyOrder} onChange={event => { setHistoryOrder(event.target.value === "old" ? "old" : "new"); setHistoryLimit(pageSize); }} className={ui.input}>
                      <option value="new">নতুন আগে</option><option value="old">পুরোনো আগে</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <p role="status"><b>{bengaliNumber(visible.length)}টির মধ্যে {bengaliNumber(shown.length)}টি</b> দেখানো হচ্ছে</p>
                  {hasHistoryFilters && visible.length > 0 && <button type="button" onClick={clearHistoryFilters} className={ui.link}>বাছাই মুছুন</button>}
                </div>
                {visible.length === 0 && <div className="grid justify-items-center gap-3 rounded-card border border-dashed border-pro-control-border px-4 py-9 text-center">
                  <div><b>এই বাছাইয়ে কোনো মাপ মেলেনি।</b><p className="text-pro-muted">অন্য শব্দে খুঁজুন বা বাছাই মুছে দিন।</p></div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={clearHistoryFilters} className={`${ui.secondary} ${ui.small}`}>বাছাই মুছুন</button>
                    <button type="button" onClick={addForMother} className={`${ui.primary} ${ui.small}`}>মাপ যোগ করুন</button>
                  </div>
                </div>}
                <ul>
                  {shown.map((item) => {
                    const day = formatBnDay(item.observed_at);
                    const previous = historyFor(item.id);
                    const title = recordKindLabel(item.kind, L.bn);
                    const child = item.subject === "baby" ? records.babies.find(baby => baby.id === item.baby_id) : undefined;
                    const pregnancy = records.pregnancies.find(record => record.id === (child?.pregnancy_id ?? item.pregnancy_id));
                    const source = accountSourceLabel(item, L.bn);
                    return <li key={item.id}>
                        <button type="button" aria-haspopup="dialog" className="jr-history-row w-full text-left focus-visible:outline-3 focus-visible:outline-pro-focus" onClick={event => {
                          detailTrigger.current = event.currentTarget;
                          setError("");
                          setDetailId(item.id);
                          setCorrectingId(item.id);
                          requestAnimationFrame(() => historyDialog.current?.showModal());
                        }}>
                          <span className="text-sm text-pro-muted">{formatBnDate(item.observed_at)}</span>
                          <span className="flex min-w-0 flex-wrap items-center gap-2 [overflow-wrap:anywhere]">{child ? <span className={ui.tag}>{child.label}</span> : subjectMark(item.subject)} <strong>{title}</strong>{!historyPregnancyId && pregnancy && <small className="text-pro-muted">· {pregnancy.label}</small>}</span>
                          <strong className="[overflow-wrap:anywhere]">{item.value} {item.unit}</strong>
                          <span className={provenanceClass(item)}>{accountSourceLabel(item, L.bn)}</span>
                        </button>
                        {detailId === item.id && <dialog ref={historyDialog} aria-labelledby="jr-history-detail"
                          className="jr-history-dialog" onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => { setDetailId(null); setCorrectingId(null); setCorrectionReview(null); detailTrigger.current?.focus(); }}>
                        <div className="grid gap-4">
                          <button type="button" disabled={busy} className={`${ui.link} w-fit`} onClick={() => historyDialog.current?.close()}>✕ বন্ধ</button>
                          <h2 id="jr-history-detail">{title}</h2>
                          <div className="flex flex-wrap items-center gap-2">{subjectMark(item.subject)} <span className="[overflow-wrap:anywhere]">{child?.label ?? pregnancy?.label}</span></div>
                          <dl className="jr-history-detail">
                            <div><dt>মান</dt><dd className="font-semibold">{item.value} {item.unit}</dd></div>
                            <div><dt>পর্যবেক্ষণের তারিখ</dt><dd>{day}</dd></div>
                            <div><dt>উৎস ও যাচাই</dt><dd>{source}</dd></div>
                          </dl>
                          <section aria-labelledby="jr-history-versions">
                            <h3 id="jr-history-versions" className="mb-2 font-semibold">সংস্করণ</h3>
                            <ol className="jr-history-visits">
                              <li>
                                <p className="text-sm text-pro-muted">বর্তমান · {formatBnDate(item.observed_at)}</p>
                                <strong>{item.value} {item.unit}</strong>
                                {previous[0] && <p className="text-sm text-pro-muted">কারণ: {previous[0].reason}</p>}
                              </li>
                              {previous.map(({ record }, index) => <li key={record.id}>
                                <p className="text-sm text-pro-muted">আগের · {formatBnDate(record.observed_at)}</p>
                                <strong>{record.value} {record.unit}</strong>
                                {previous[index + 1] && <p className="text-sm text-pro-muted">কারণ: {previous[index + 1].reason}</p>}
                              </li>)}
                            </ol>
                          </section>
                          {error && <div ref={errorFocus} tabIndex={-1} role="alert" className="rounded-field bg-pro-danger-soft p-3 text-pro-danger">{error}</div>}
                          <div className="flex flex-wrap items-center gap-3">
                          <ReadAloudButton language={L.bn ? "bn" : "en"} label={L("Read aloud", "পড়ে শোনান")} text={`${formatBnDate(item.observed_at)}। ${recordKindLabel(item.kind, L.bn)}: ${item.value} ${item.unit ?? ""}। ${accountSourceLabel(item, L.bn)}`} />
                          </div>
                        {item.id === correctingId && <form
                          hidden={Boolean(correctionReview)}
                          className="grid gap-4 border-t border-pro-border pt-4 sm:grid-cols-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const data = new FormData(form);
                            setError("");
                            setCorrectionReview({ form, value: String(data.get("value")), unit: item.kind === "note" ? null : String(data.get("unit")), reason: String(data.get("reason")) });
                            requestAnimationFrame(() => correctionHeading.current?.focus());
                          }}
                        >
                          <h3 className="sm:col-span-2">সংশোধন করুন</h3>
                          <label className={ui.field}>নতুন মান<input name="value" defaultValue={item.value} required maxLength={2000} className={ui.input} /></label>
                          {item.kind !== "note" && <label className={ui.field}>একক<select name="unit" defaultValue={item.unit ?? ""} className={ui.input}>{(unitOptions[item.kind] ?? [item.unit ?? ""]).map((value) => <option key={value} value={value}>{value}</option>)}</select></label>}
                          <label className={`${ui.field} sm:col-span-2`}>সংশোধনের কারণ<span className={ui.hint}>যেমন: ভুল সংখ্যা লিখেছিলাম</span><textarea name="reason" required rows={2} maxLength={500} className={ui.input} /></label>
                          <p className="text-sm text-pro-muted sm:col-span-2">আগের মান ইতিহাসে থাকবে, মুছে যাবে না। রিপোর্টের মান সংশোধন করলে নতুন মান আপনার নিজের লেখা হিসেবে থাকবে।</p>
                          <button type="submit" className={`${ui.primary} w-fit max-sm:w-full`}>দেখে নিন →</button>
                        </form>}
                        {correctionReview && <section className="grid gap-3 rounded-card bg-pro-surface p-4" aria-labelledby="jr-correction-review">
                          <h3 id="jr-correction-review" ref={correctionHeading} tabIndex={-1}>সংরক্ষণের আগে দেখুন</h3>
                          <p className="[overflow-wrap:anywhere]">নতুন মান: <strong>{correctionReview.value} {correctionReview.unit}</strong></p>
                          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">কারণ: {correctionReview.reason}</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busy} className={ui.primary} onClick={() => {
                              const { form, value, unit, reason } = correctionReview;
                              void save({ type: "correction", record: { subject: item.subject, observationId: item.id, value, unit, reason } }, form, "সংশোধন", "measures");
                            }}>{busy ? "সংরক্ষণ হচ্ছে…" : "সংশোধন সংরক্ষণ করুন"}</button>
                            <button type="button" disabled={busy} className={ui.secondary} onClick={() => {
                              const form = correctionReview.form;
                              setCorrectionReview(null);
                              setError("");
                              requestAnimationFrame(() => form.querySelector("input")?.focus());
                            }}>বদলাতে ফিরে যান</button>
                          </div>
                        </section>}
                        </div></dialog>}
                      </li>
                  })}
                </ul>
                <div className="flex flex-wrap justify-center gap-3">
                  {visible.length > shown.length && <button type="button" onClick={() => setHistoryLimit((value) => value + pageSize)} className={ui.secondary}>আরও {bengaliNumber(Math.min(pageSize, visible.length - shown.length))}টি দেখুন</button>}
                </div>
              </section>}

              {recordsTab === "notes" && <section className="grid gap-5" aria-label="নোটের ইতিহাস">
                {composer ? <form className="jr-note-composer grid gap-4 rounded-card bg-pro-surface p-4" aria-label="নতুন নোট"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const text = String(new FormData(form).get("text") ?? "").trim();
                    if (!text) return;
                    const when = `${today()}T00:00:00+06:00`;
                    const pregnancy = selectedPregnancy?.id ?? null;
                    void (composer === "feel"
                      ? saveDiaryEntry(`মনের অবস্থা: ${text}`, when).then(() => true).catch(() => false)
                      : composer === "cond"
                      ? save({ type: "condition", record: { pregnancyId: pregnancy, label: text, documentedAt: when, sourceNote: null } }, form, "আপনার লেখা অবস্থা", "notes", true)
                      : save({ type: "symptom_note", record: { pregnancyId: pregnancy, note: text, occurredAt: when } }, form, "নোট", "notes", true)).then((saved) => { if (saved) { closeComposer(); if (composer === "feel") setMessage(L("Saved in your private Shusthota diary. Nothing is sent to anyone.", "সুস্থতার ব্যক্তিগত ডায়েরিতে রাখা হয়েছে। কাউকে পাঠানো হয়নি।")); } });                  }}>
                  <b>নতুন নোট</b>
                  <div className="grid gap-1.5"><span className="font-semibold">কী নিয়ে লিখছেন?</span>
                    <div className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-pill bg-pro-surface-2 p-1" role="group" aria-label="নোটের ধরন">{([["sym", "শরীরে কেমন লাগছে"], ["feel", "মনের অবস্থা"], ["cond", "আগের বা চলমান অসুখ"]] as const).map(([kind, text]) => <button key={kind} type="button" aria-pressed={composer === kind} onClick={() => setComposer(kind)}
                      className={`min-h-11 rounded-pill px-4 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${composer === kind ? "bg-pro-elevated text-pro-text shadow-sm" : "text-pro-muted"}`}>{text}</button>)}</div>
                  </div>
                  <label className={ui.field}>{composer === "cond" ? "অসুখের নাম ও কবে থেকে" : "নিজের ভাষায় লিখুন"}
                    <span className={ui.hint}>{composer === "sym" ? "যেমন: সন্ধ্যায় কোমরে ব্যথা, বাঁ কাতে শুলে কমে" : composer === "feel" ? "শুধু আপনি দেখবেন। চাইলে সুস্থতার ডায়েরিতেও লেখা যায়।" : "যেমন: থাইরয়েড, ২০২৪ থেকে ওষুধ খাচ্ছি — এটা রোগনির্ণয় নয়, আপনার নোট"}</span>
                    <textarea ref={composerInput} name="text" required maxLength={composer === "cond" ? 300 : 2000} value={composerText} onChange={event => setComposerText(event.target.value)} className={`${ui.input} min-h-24`} />
                  </label>
                  <div className="flex flex-wrap items-center gap-3"><button type="submit" disabled={busy} className={`${ui.primary} ${ui.small}`}>{busy ? "সংরক্ষণ হচ্ছে…" : "নোট রাখুন"}</button><button type="button" disabled={busy} onClick={() => { closeComposer(); requestAnimationFrame(() => composerButton.current?.focus()); }} className={ui.link}>বাতিল</button>
                    <button type="button" disabled={busy} onClick={openDatedNote} className={`${ui.link} text-sm`}>তারিখ বা গর্ভকাল বদলে লিখুন</button></div>
                </form> : <div className="flex flex-wrap items-center gap-3"><button ref={composerButton} type="button" onClick={() => { setComposer("sym"); requestAnimationFrame(() => composerInput.current?.focus()); }} className={`${ui.primary} ${ui.small}`}><PenLine className="size-4" aria-hidden="true" />নতুন নোট লিখুন</button><span className="text-sm text-pro-muted">শরীরে কী হচ্ছে, মন কেমন, আগের অসুখ — ডাক্তারকে বলার সময় কাজে লাগবে।</span></div>}
                <div className="grid gap-5 lg:grid-cols-2">
                  <section className="grid content-start gap-2" aria-labelledby="symptom-list-title">
                    <h2 id="symptom-list-title" className="text-lg font-semibold">উপসর্গ ও অনুভূতি</h2>
                    {records.symptomNotes.length ? <ul>{[...records.symptomNotes].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map((item) => <li key={item.id} className="jr-history-list-item">
                      <p className="[overflow-wrap:anywhere]">{item.note}</p>
                      <p className="text-sm text-pro-muted">{formatBnDate(item.occurred_at)} · আপনার লেখা</p>
                    </li>)}</ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">এখনও উপসর্গের নোট নেই।</p>}
                  </section>
                  <section className="grid content-start gap-2" aria-labelledby="condition-list-title">
                    <h2 id="condition-list-title" className="text-lg font-semibold">নিজের লক্ষ্য করা অবস্থা</h2>
                    {records.conditions.length ? <ul>{[...records.conditions].sort((a, b) => b.documented_at.localeCompare(a.documented_at)).map((item) => <li key={item.id} className="jr-history-list-item">
                      <p className="font-semibold [overflow-wrap:anywhere]">{item.label}</p>
                      <p className="text-sm text-pro-muted">{formatBnDate(item.documented_at)} · আপনার লেখা · নিশ্চিত রোগনির্ণয় নয়</p>
                      {item.source_note && <p className="text-sm [overflow-wrap:anywhere]">উৎসের নোট: {item.source_note}</p>}
                    </li>)}</ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">এখনও কিছু লেখা নেই।</p>}
                  </section>
                </div>
              </section>}

              {recordsTab === "visits" && <section className="grid gap-4" aria-label="ভিজিটের ইতিহাস">
                <div className="flex flex-wrap gap-3"><button type="button" onClick={() => openTask("visit")} className={`${ui.secondary} ${ui.small}`}><CalendarPlus className="size-4" aria-hidden="true" />নতুন ভিজিট লিখুন</button></div>
                {sortedVisits.length ? <ol className="jr-history-visits">{sortedVisits.map((item) => <li key={item.id}>
                  <p className="text-sm text-pro-muted">{formatBnDate(item.occurred_at)} · {item.subject === "baby" ? records.babies.find(baby => baby.id === item.baby_id)?.label ?? "শিশু" : "মা"}</p>
                  <strong className="[overflow-wrap:anywhere]">{item.place_note || "স্থান লেখা নেই"}</strong>
                  {item.note && <p className="[overflow-wrap:anywhere]">{item.note}</p>}
                  <p className={ui.tag}>আপনার লেখা · বুকিং বা সেবাদাতার উত্তর নিশ্চিত নয়</p>
                </li>)}</ol> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">এই অ্যাকাউন্টে এখনও ভিজিট লেখা নেই।</p>}
              </section>}

              {recordsTab === "profiles" && <section className="grid gap-5 sm:grid-cols-2" aria-label="গর্ভকাল ও শিশুর নথি">
                <div className="grid content-start gap-2">
                  <h2 className="text-lg font-semibold">গর্ভকাল</h2>
                  {records.pregnancies.length ? <ul className="grid gap-2">{records.pregnancies.map((item) => <li key={item.id} className="jr-history-list-item"><p className="font-semibold [overflow-wrap:anywhere]">{item.label}</p>{item.estimated_due_date && <p className="text-sm text-pro-muted">লেখা সম্ভাব্য তারিখ: {formatBnDate(item.estimated_due_date)}</p>}<button type="button" onClick={() => editRecord("pregnancy", item.id)} className={`${ui.link} w-fit`}>বদলান<span className="sr-only"> · {item.label}</span></button></li>)}</ul> : <p className="text-pro-muted">এখনও কোনো গর্ভকালের নথি নেই।</p>}
                  <button type="button" onClick={() => openTask("pregnancy")} className={`${ui.secondary} ${ui.small} w-fit`}><Plus className="size-4" aria-hidden="true" />গর্ভকাল যোগ করুন</button>
                </div>
                <div className="grid content-start gap-2">
                  <h2 className="text-lg font-semibold">শিশু</h2>
                  {records.babies.length ? <ul className="grid gap-2">{records.babies.map((item) => <li key={item.id} className="jr-history-list-item"><p className="font-semibold [overflow-wrap:anywhere]">{item.label}</p>{item.birth_date && <p className="text-sm text-pro-muted">জন্ম: {formatBnDate(item.birth_date)}</p>}<div className="flex flex-wrap gap-x-4"><button type="button" onClick={() => editRecord("baby", item.id)} className={`${ui.link} w-fit`}>বদলান<span className="sr-only"> · {item.label}</span></button><button type="button" onClick={() => addForBaby(item.id)} className={`${ui.link} w-fit`}><Plus className="size-4" aria-hidden="true" />মাপ যোগ করুন<span className="sr-only"> · {item.label}</span></button></div></li>)}</ul> : <p className="text-pro-muted">এখনও কোনো শিশুর নথি নেই।</p>}
                  <button type="button" onClick={() => openTask("baby")} className={`${ui.secondary} ${ui.small} w-fit`}><Plus className="size-4" aria-hidden="true" />শিশুর নথি যোগ করুন</button>
                </div>
              </section>}
    <div className="flex flex-wrap gap-2">
      <Link href="/app/bujhi" className={`${ui.secondary} ${ui.small}`}>বুঝিতে রিপোর্ট যাচাই করুন ↗</Link>
    </div>
  </> : null;

  const todayTracker = records && <DailyTracker accountId={accountId} compact onMore={() => changeArea("wellbeing")} onTodayProgress={setTodayProgress}
    bloodPressure={pressurePoints.map(point => ({ value: point.values.join("/"), at: point.at }))}
    onAddReading={addBloodPressure}
    googleConfigured={Boolean(connectedWellbeing)} onAddWeight={addWeightOn}
    records={{ pregnancies: records.pregnancies, babies: records.babies }} selectedPregnancyId={selectedPregnancy?.id ?? null}
    onOpen={(place) => place.type === "measurement" ? addForMother() : place.type === "note" ? openNote() : place.type === "visit" ? openMaternalVisit() : place.type === "baby" ? openTask(records.babies.length ? "records" : "baby", records.babies.length ? "profiles" : undefined) : openTask("records")}
    weights={maternalMeasures.filter((item) => item.kind === "weight")} />;

  const recordFeedback = <>
      {message && <p ref={statusFocus} tabIndex={-1} role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-4 focus-visible:outline-3 focus-visible:outline-pro-focus">{message}</p>}
      {error && !detailId && (
        <div ref={errorFocus} tabIndex={-1} className="grid gap-3 rounded-field border border-pro-danger bg-pro-danger-soft p-4 focus-visible:outline-3 focus-visible:outline-pro-focus">
          <p role="alert" className="font-semibold text-pro-danger">{error}</p>
          {!records && !loading && (

            <button type="button" onClick={() => void load()} className={`${ui.primary} w-fit`}>
              আবার চেষ্টা করুন

            </button>
          )}
        </div>
      )}
  </>;

  return (
    <div className="jr-prototype jr4" lang={L.bn ? "bn" : "en"}>
      {inWorkspace ? <div>
        <ModRow />{userName && <p className="sr">{L(`Hello, ${userName}`, `শুভ সকাল, ${userName}`)}</p>}
        <header className="hero">
          <p className="eyebrow">{L("My pregnancy", "আমার গর্ভাবস্থা")} · <span lang="en">Jibonrekha</span></p>
          <section className="hello">
            <p className="date">{L("Today", "আজ")} {new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(`${deviceDay}T12:00:00+06:00`))}</p>
            {onBabyPage
              ? <><h1 ref={homeHeading} tabIndex={-1}>{L("My baby", "আমার শিশু")}</h1>
                <p className="lede">{L("Each baby has a separate record. See and add information for the baby you choose.", "প্রতিটি শিশুর নথি আলাদা। যে শিশুকে বেছে নিয়েছেন, শুধু তার তথ্য লেখা ও দেখা হয়।")}</p></>
              : shellStage === "pregnancy" && journey
                ? <><h1 ref={homeHeading} tabIndex={-1}><span className="wk">{bnNum(journey.weeks, L.bn)} {L("weeks", "সপ্তাহ")}</span> <span>{bnNum(journey.days, L.bn)} {L("days", "দিন")}</span></h1>
                  <p className="lede">{trimesterName}{daysToDue !== null && <> · {L("baby may arrive in about", "শিশু আসতে আনুমানিক")} <b>{bnNum(Math.max(0, daysToDue), L.bn)} {L("days", "দিন")}</b></>} <Speak text={L(`Today you are ${journey.weeks} weeks and ${journey.days} days. ${trimesterName}.`, `আজ আপনি ${journey.weeks} সপ্তাহ ${journey.days} দিনে। ${trimesterName}।`)} /></p>
                  <Trimline weeks={journey.weeks} days={journey.days} /></>
                : shellStage === "after_birth"
                  ? <><h1 ref={homeHeading} tabIndex={-1}>{L("Baby's age", "শিশুর বয়স")} <span className="wk">{bnNum(daysSinceBirth ?? 0, L.bn)} {L("days", "দিন")}</span></h1>
                    <p className="lede">{L("Your recovery and your baby's care, both here.", "নিজের সেরে ওঠা আর শিশুর যত্ন, দুটোই এখানে।")}</p></>
                  : <><h1 ref={homeHeading} tabIndex={-1}>{L("Preparing for a baby", "শিশুর জন্য প্রস্তুতি")}</h1>
                    <p className="lede">{L("Take care of your own body. When you add pregnancy dates, your baby's growth will show here.", "নিজের শরীরের খেয়াল রাখুন। গর্ভধারণ হলে তারিখ দিন, তখন শিশুর বৃদ্ধি দেখাবে।")}</p></>}
          </section>
          {headerMeta && <div className="row small muted" style={{ marginTop: ".6rem" }}>{headerMeta}</div>}
          <p className="sr">{headerLede}{joinedJourney ? ` ${L("Record started at week", "নথি শুরু সপ্তাহ")} ${bnNum(joinedJourney.weeks, L.bn)}` : ""}</p>
          {headerNotice && <div className="warnmsg" style={{ marginTop: ".8rem" }}>{headerNotice}</div>}
        </header>        {records && <div role="group" aria-label="কার তথ্য দেখছেন" className="jr-subject flex flex-wrap items-center">
          <span className="text-sm tracking-wide text-pro-muted">দেখছেন</span>
          {[{ id: null, label: "আমার তথ্য" }, ...records.babies].map(({ id, label }) => {
            const active = id === null ? !onBabyPage : onBabyPage && shownBabyId === id;
            return <button key={id ?? "mother"} type="button" aria-pressed={active} onClick={() => switchRecord(id)}
              className={`flex min-h-11 min-w-0 items-center gap-2 border-b-2 border-transparent py-1.5 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus ${active ? "text-pro-text" : "text-pro-muted"}`}>
              <span aria-hidden="true" className="jr-avatar grid size-[26px] shrink-0 place-items-center rounded-full bg-pro-surface text-[0.72rem] text-pro-primary">{id ? "শি" : "মা"}</span>
              <span className="[overflow-wrap:anywhere]">{label}</span>
            </button>;
          })}
          {!records.babies.length && <button type="button" onClick={() => openTask("baby")} className={ui.link}>+ শিশুর নথি</button>}
        </div>}
        {records && onBabyPage && <div className="jr-baby-picker" role="group" aria-label="শিশু বাছুন">
          {records.babies.map(baby => <button key={baby.id} type="button" aria-pressed={shownBabyId === baby.id} onClick={() => switchRecord(baby.id)}>
            <span aria-hidden="true" className="jr-baby-picker-icon">শি</span>
            <span className="[overflow-wrap:anywhere]"><b>{baby.label}</b><small>{baby.birth_date ? `জন্ম ${formatBnDate(baby.birth_date)}` : "জন্মের তারিখ লেখা নেই"}</small></span>
          </button>)}
          <button type="button" onClick={() => openTask("baby")}>
            <span aria-hidden="true" className="jr-baby-picker-icon">+</span>
            <span><b>শিশুর নথি যোগ</b><small>জন্মের পর বা যমজ</small></span>
          </button>
        </div>}
      </div>
        : task === "pregnancy" && !editingPregnancy
          ? <ModuleHeader headingRef={taskHeading} title={L("Welcome", "আপনাকে স্বাগতম")} eyebrow="My pregnancy"
              lede={L("Start with one date. Your pregnancy week updates each day.", "শুরু করতে শুধু একটা তথ্য লাগবে। তারপর প্রতিদিন আপনার সপ্তাহ নিজে হিসাব হবে — আর কিছু করতে হবে না।")}
              meta={<><b>গর্ভকালের নথি</b><span className="text-pro-muted">আজ {formatBnDate(deviceDay)}</span><span className="text-pro-muted">আপনার তথ্য শুধু আপনার অ্যাকাউন্টে থাকে</span></>} />
          : task !== "guide" && task !== "share" && <SubviewHeader title={editCopy?.title ?? L(taskCopy[task].titleEn, taskCopy[task].title)} description={editCopy?.description ?? L(taskCopy[task].descriptionEn, taskCopy[task].description)} onBack={() => openTask("home")} headingRef={taskHeading} />}
      {task !== "observation" && recordFeedback}
      {loading ? (

        <p role="status" className="text-pro-muted">নথি আনা হচ্ছে…</p>
      ) : (
        records && (
          <>
            {inWorkspace && (onBabyPage
              ? <><AreaNav area={area === "today" || area === "journey" ? "journey" : area} afterBirth={afterBirth} onAdd={() => setAddOpen(true)}
                  onChange={(next) => { if (next === "today") { switchRecord(null); changeArea("today"); } else if (next === "journey") changeArea("journey"); else { switchRecord(null); changeArea(next); } }} />
                <BabyPanel key={`${shownBabyId}-${babyPreset.tab}-${babyPreset.log ?? ""}`} babyId={shownBabyId} babies={records.babies} observations={activeObservations} visits={records.visits} now={Date.now()} onSaved={() => void load()} onRecordVisit={openBabyVisit} initialTab={babyPreset.tab} initialLog={babyPreset.log} /></>
              : <>
              <AreaNav area={area} afterBirth={afterBirth} onAdd={() => setAddOpen(true)} onChange={(next) => { if (savingRequest.current) return; if (task === "observation") { setAfterBirthView("recovery"); openTask("home"); } changeArea(next); }} />              <AreaGrid rail={rail}>
              {!(area === "today" && shellStage === "pregnancy") && <p className="jr-screen-summary sr-only" role="note">{areaSummary}</p>}
              {area === "today" && !onbDone && onbStage === 4
                ? <div className="onb"><div className="steps-dots" aria-hidden="true"><i className="on" /><i className="on" /><i className="on" /><i className="on" /></div>
                    <p className="small muted">{L("Step 4/4", "ধাপ ৪/৪")}</p>
                    <h2>{L("All ready", "সব তৈরি")}</h2>
                    {journey && <StageCard week={Math.min(41, Math.max(1, journey.weeks))} title={L("Your baby, this week", "আপনার শিশু, এই সপ্তাহে")} description={heroCare ? `${heroCare.title} — ${heroCare.why}` : heroMessage} />}
                    <p className="lede">{L("Your record is saved in your account. Nothing is sent to anyone.", "আপনার নথি আপনার অ্যাকাউন্টে রাখা হয়েছে। কাউকে পাঠানো হয় না।")}</p>
                    <button type="button" className="btn clay" onClick={finishOnboarding}>{L("Start", "শুরু করুন")}</button></div>
                : area === "today" && !onbDone && onbStage === 3
                ? <Onboarding startStep={3} onPregnancy={() => openTask("pregnancy")} onBaby={() => openTask("baby")}
                    onPre={() => setOnbStage(4)} onHealth={() => { setOnbStage(4); openGoogleHealth(); }} />
                : area === "today" && !onbDone && records.pregnancies.length === 0 && records.babies.length === 0 && activeObservations.length === 0 && records.symptomNotes.length === 0 && records.visits.length === 0 && records.conditions.length === 0
                ? <Onboarding onPregnancy={() => openTask("pregnancy")} onBaby={() => openTask("baby")}
                    onPre={finishOnboarding} onHealth={() => { finishOnboarding(); openGoogleHealth(); }} />
                : area === "today" && <div className="jr-area-stack">
                {shellStage === "pregnancy" && journey && daysToDue !== null && <p className="jr-screen-summary sr-only" role="note">{L(`Screen reader summary: pregnancy week ${journey.weeks} and ${journey.days} days, worked out from today's date. ${daysToDue >= 0 ? `${daysToDue} days to go.` : "The written due date has passed."}`, `স্ক্রিন রিডারের সারাংশ: গর্ভাবস্থা, সপ্তাহ ${bengaliNumber(journey.weeks)} এবং ${bengaliNumber(journey.days)} দিন, ${trimesterName}। আজকের তারিখ থেকে নিজে হিসাব হয়েছে। ${daysToDue >= 0 ? `আর ${bengaliNumber(daysToDue)} দিন।` : "সম্ভাব্য তারিখ পেরিয়েছে।"}`)}</p>}
                {afterBirth
                  ? null
                  : !records.pregnancies.length
                    ? <>{todayTracker}<PreparationHero onNote={openNote} onAddMedicine={addMedicine}
                      onCondition={() => { changeArea("history"); setRecordsTab("notes"); setComposer("cond"); }} onVisit={openMaternalVisit}
                      dates={<PregnancyDatesInline today={deviceDay} busy={busy} onMore={() => openTask("pregnancy")}
                        onSave={(form, record) => { void save({ type: "pregnancy", record }, form, "গর্ভকালের নথি", "profiles"); }} />} /></>
                    : <>
                {journey && !(previewing && guideSelection)
                  ? <>{records.pregnancies.length > 1 && <label className="grid max-w-sm gap-1 text-sm font-semibold">কোন গর্ভকাল দেখছেন<select value={selectedPregnancy?.id ?? ""} onChange={(event) => setPregnancyId(event.target.value)} className={ui.input}>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}<><StageCard week={Math.min(41, Math.max(1, journey.weeks))} title={journey.weeks < 10 ? L("The beginning", "শুরুর সময়") : L("Your baby, this week", "আপনার শিশু, এই সপ্তাহে")}
                      description={heroCare ? `${heroCare.title} — ${heroCare.why}` : heroMessage} onBig={() => changeArea("journey")} />
                    <Todo bpDone={Boolean(latestBp && latestBp.at.slice(0, 10) === deviceDay)} bpValue={latestBp?.value ?? null}
                      mood={feelingEntry?.day === deviceDay ? feelingEntry.feeling : null} onBp={() => addBloodPressure(deviceDay)}
                      topic={heroCare?.title ?? null}
                      moodNode={<FeelingRow compact today={deviceDay} entry={feelingEntry} onSaved={setFeelingEntry} />} /></></>
                  : <PregnancyHero pregnancy={selectedPregnancy ?? null} preview={previewing && guideSelection ? { week: guideSelection.week, day: guideSelection.day } : null} onAddDates={() => openTask("pregnancy")} onExplore={() => changeArea("journey")} message={heroMessage}
                  selector={records.pregnancies.length > 1
                      ? <label className="grid min-w-0 gap-1 text-sm font-semibold">কোন গর্ভকাল দেখছেন
                        <select value={selectedPregnancy?.id ?? ""} onChange={(event) => setPregnancyId(event.target.value)} className="min-h-11 w-full min-w-0 max-w-full rounded-field border-0 bg-pro-elevated px-3 text-base font-semibold text-pro-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary">{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
                      </label>
                      : <p className="font-semibold [overflow-wrap:anywhere]">{selectedPregnancy?.label ?? "আমার গর্ভকাল"}</p>} />}
                    </>}
                <GhInline ghState={ghState} onHealth={openGoogleHealth} />
                {afterBirth ? <RecoveryPanel notes={records.symptomNotes} now={Date.now()} onWriteNote={writeRecoveryNote} onAddMedicine={addMedicine} onOpenCare={() => { setPlanTab("visit"); changeArea("care"); }}>{todayTracker}</RecoveryPanel> : records.pregnancies.length ? todayTracker : null}
                {recoveryBabyDay && latestBaby && <section className="flex flex-wrap items-center justify-between gap-3 rounded-hero bg-pro-surface p-[1.4rem]">
                  <div className="min-w-0">
                    <h3 className="font-semibold [overflow-wrap:anywhere]">শিশুর আজ — {latestBaby.label}</h3>
                    <p className="text-sm text-pro-muted">খাওয়ানো {recoveryBabyDay.feedings ? `${bengaliNumber(recoveryBabyDay.feedings.entries)} বার` : "লেখা হয়নি"} · ঘুম {recoveryBabyDay.sleepMinutes === null ? "লেখা হয়নি" : `${bengaliNumber(recoveryBabyDay.sleepMinutes)} মিনিট`} · ভেজা {recoveryBabyDay.wet === null ? "লেখা হয়নি" : bengaliNumber(recoveryBabyDay.wet)} · ময়লা {recoveryBabyDay.dirty === null ? "লেখা হয়নি" : bengaliNumber(recoveryBabyDay.dirty)}</p>
                  </div>
                  <button type="button" onClick={() => { switchRecord(latestBaby.id); requestAnimationFrame(() => homeHeading.current?.focus()); }} className={ui.secondary}>শিশুর তথ্যে যান →</button>
                </section>}
                                {shellStage === "pregnancy" && <section aria-labelledby="together-title" className="grid gap-3">
                  <h2 id="together-title" className="text-xl font-semibold">{L("This week, together", "এই সপ্তাহ, একসাথে")}</h2>
                  <ul className="jr-plain-list">
                    {journey && <li className="jr-plain-row">
                      <small className="text-pro-muted">সপ্তাহ {bengaliNumber(journey.weeks)}</small>
                      <span><b>এই সপ্তাহের যত্ন ও বিকাশ</b><small className="block text-pro-muted">সাধারণত যে পরীক্ষা ও আলোচনা হয় · উৎসসহ</small></span>
                      <button type="button" onClick={() => changeArea("journey")} className={`${ui.secondary} ${ui.small}`} aria-label="এই সপ্তাহের যত্ন ও বিকাশ দেখুন">দেখুন</button>
                    </li>}
                    <li className="jr-plain-row">
                      <small className="text-pro-muted">সামনের যত্ন</small>
                      <span><b className="[overflow-wrap:anywhere]">{recentVisit ? `সর্বশেষ নিজের লেখা ভিজিট: ${formatBnDate(recentVisit.occurred_at)}` : "এখনও ভিজিট লেখা নেই"}</b><small className="block text-pro-muted">পরের ভিজিটের আগে প্রশ্ন ও মাপ সাজিয়ে নিন</small></span>
                      <button type="button" onClick={() => changeArea("care")} className={`${ui.secondary} ${ui.small}`} aria-label="পরের ভিজিটের জন্য প্রস্তুত হন">প্রস্তুত হন</button>
                    </li>
                  </ul>
                </section>}
                <p className="flex gap-2 text-sm text-pro-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{L("This information is only in your account. Nothing has been sent to anyone.", "এই তথ্য শুধু আপনার অ্যাকাউন্টে আছে। কাউকে পাঠানো হয়নি।")}</p>
              </div>}
              {area === "journey" && <div className="jr-area-stack">
                {afterBirth && <p className="rounded-field border border-pro-border bg-pro-surface p-4">{L("Your pregnancy journey is kept here as history, exactly as you recorded it. Your recovery is on Today; your baby has a separate record.",
                  "আপনার গর্ভকালের যাত্রা এখানে ইতিহাস হিসেবে রাখা আছে, ঠিক যেমন আপনি লিখেছিলেন। সেরে ওঠার কথা ‘আজ’-এ; শিশুর আলাদা নথি আছে।")}</p>}
                {shellStage !== "pre" ? <BabyStudio
                  currentWeek={afterBirth ? null : journey?.weeks ?? null}
                  explored={guideSelection?.week ?? journeyReferenceWeek}
                  onExplore={(week) => setGuideSelections((previous) => ({ ...previous, [guideKey]: week === null ? null : { week, day: 0 } }))}
                  onOpenGuide={() => {
                    if (!guideSelection && journeyReferenceWeek !== null) {
                      setGuideSelections(previous => ({ ...previous, [guideKey]: { week: journeyReferenceWeek, day: 0 } }));
                    }
                    openTask("guide");
                  }} onWriteNote={() => openNote()} />
                  : <><BabyStudio currentWeek={null} explored={guideSelection?.week ?? 12}
                      onExplore={(week) => setGuideSelections((previous) => ({ ...previous, [guideKey]: week === null ? null : { week, day: 0 } }))}
                      onOpenGuide={() => openTask("guide")} onWriteNote={() => openNote()} />
                    <section aria-labelledby="journey-empty-title" className="grid justify-items-start gap-3 rounded-card border border-dashed border-pro-control-border bg-pro-surface p-5">
                      <h2 id="journey-empty-title" className="text-xl font-semibold">{L("See how your baby develops each week", "প্রতি সপ্তাহে শিশুর বেড়ে ওঠা দেখুন")}</h2>
                      <p className="text-pro-muted">{L("Browse any week now. Add your pregnancy dates to see your own week.", "এখন যেকোনো সপ্তাহ ঘুরে দেখুন। গর্ভকালের তারিখ দিলে নিজের সপ্তাহ দেখবেন।")}</p>
                      <button type="button" onClick={() => openTask("pregnancy")} className={ui.primary}>{L("Add pregnancy dates", "গর্ভকালের তারিখ দিন")}</button>
                    </section></>}
                {timelineJourney && <JourneyTimeline dueDate={timelineJourney.dueDate} currentWeek={timelineJourney.weeks} afterBirth={afterBirth} visits={sortedVisits.filter(visit => visit.subject === "mother" && visit.pregnancy_id === selectedPregnancy?.id)} />}
                <button type="button" onClick={openMaternalVisit} className={`${ui.secondary} ${ui.small} w-fit`}>+ {L("Write a doctor visit", "ডাক্তার দেখানো লিখুন")}</button>
                <div className="jr-secondary-content"><MemoriesPanel /></div>
              </div>}
              {area === "wellbeing" && (task === "observation" ? <div className="jr-observation">
                  {recordFeedback}
                  {!pendingObservation && !savedObservation && <header className="grid max-w-[65ch] justify-items-start gap-1">
                    <button type="button" disabled={busy} onClick={() => openTask("home")} className={ui.link}>‹ {L("Wellbeing", "সুস্থতা ও মাপ")}</button>
                    <h2 ref={taskHeading} tabIndex={-1}>{L(taskCopy.observation.titleEn, taskCopy.observation.title)}</h2>
                    <p className="text-pro-muted">{L(taskCopy.observation.descriptionEn, taskCopy.observation.description)}</p>
                  </header>}
                {savedObservation && <section className="grid gap-4" aria-label="সংরক্ষিত মাপ">
                  <dl className="jr-history-detail">{savedObservation.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" onClick={() => { setMessage(""); openTask("observation"); }} className={ui.primary}>আরেকটি মাপ</button>
                    <button type="button" onClick={() => { setMessage(""); setAfterBirthView("recovery"); openTask("home", "measures"); changeArea("history"); }} className={ui.secondary}>ইতিহাসে দেখুন</button>
                    <button type="button" onClick={() => { setMessage(""); setAfterBirthView("recovery"); openTask("home"); }} className={ui.link}>সুস্থতা ও মাপে ফিরুন</button>
                  </div>
                </section>}
                {!savedObservation && <section className="grid gap-4" aria-label="মাপ বা নোট">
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
                      const destination = subject === "mother"
                        ? ["মায়ের নথি", records.pregnancies.find((item) => item.id === pregnancyId)?.label].filter(Boolean).join(" · ")
                        : `শিশুর নথি · ${visibleBabies.find((item) => item.id === selectedBabyId)?.label ?? ""}`;
                      setPendingObservation({
                        payload, form, details: [
                          { label: "কার নথি", value: destination },
                          { label: "তথ্য", value: labels[kind] },
                          { label: "মান", value: kind === "note" ? shownValue : `${shownValue} ${isBp ? "mmHg" : unit}` },
                          { label: "তারিখ", value: formatBnDate(date) },
                        ],
                      });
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
                    <DateField name="date" label="কবে মাপা হয়েছে" defaultValue={observationDate || deviceDay} max={deviceDay} required />
                    <p className="flex gap-2 text-sm text-pro-muted"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />রক্তচাপের উপরের ও নিচের সংখ্যা আলাদা করে রাখা হয়। যেমন লেখা আছে তেমনই লিখুন; কোনো রোগনির্ণয় বা ব্যাখ্যা দেওয়া হয় না।</p>
                    <div className="flex flex-wrap gap-3">
                      <button type="submit" disabled={busy || (subject === "baby" && !selectedBabyId)} className={ui.primary}>দেখে নিন →</button>
                      <button type="button" onClick={() => openTask("home")} className={ui.link}>বাতিল</button>
                    </div>
                  </form>
                  {pendingObservation && <section className="grid gap-3 rounded-field border-[1.5px] border-pro-primary bg-pro-surface p-4" aria-labelledby="observation-review-title">
                    <h2 id="observation-review-title" ref={reviewHeading} tabIndex={-1} className="text-xl font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">সংরক্ষণের আগে দেখুন</h2>
                    <dl className="divide-y divide-pro-border border-y border-pro-border">
                      {pendingObservation.details.map(({ label, value }) => <div key={label} className="grid gap-x-4 py-2 sm:grid-cols-[8rem_minmax(0,1fr)]">
                        <dt className="text-pro-muted">{label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd>
                      </div>)}
                    </dl>
                    <p className={ui.tag}>উৎস: আপনার লেখা · চিকিৎসক যাচাই করেননি</p>
                    <div className="flex flex-wrap gap-3">
                      <button type="button" disabled={busy} onClick={() => { void save(pendingObservation.payload, pendingObservation.form, "তথ্যটি", "measures", true).then((saved) => {
                        if (!saved) return;
                        setSavedObservation(pendingObservation.details);
                        setPendingObservation(null);
                      }); }} className={`${ui.primary} max-sm:w-full`}>{busy ? "সংরক্ষণ হচ্ছে…" : "অ্যাকাউন্টে সংরক্ষণ করুন"}</button>
                      <button type="button" disabled={busy} onClick={() => {
                        const form = pendingObservation.form;
                        setPendingObservation(null);
                        requestAnimationFrame(() => form.querySelector<HTMLElement>("select")?.focus());
                      }} className={`${ui.secondary} max-sm:w-full`}>বদলাতে ফিরে যান</button>
                      <button type="button" disabled={busy} onClick={() => openTask("home")} className={ui.link}>বাতিল</button>
                    </div>

                  </section>}
                </section>}
                </div> : <div className="jr-area-stack">
              <section><h2>{L("My health", "আমার স্বাস্থ্য")}</h2><p className="small muted">{weekProgress?.written != null ? `${L("Written days in last 7", "শেষ ৭ দিনে লেখা দিন")} ${bnNum(weekProgress.written, L.bn)}/৭ · ` : ""}{todayProgress ? `${L("Today", "আজ")} ${bnNum(todayProgress.written, L.bn)}/${bnNum(todayProgress.total, L.bn)}` : ""}</p><p className="lede">{L("Phone and watch accounts and your own written measurements, in one place.", "ফোন-ঘড়ির হিসাব আর নিজের লেখা মাপ, এক জায়গায়।")}</p>
              <div className="seg" role="group" aria-label={L("What to see", "কী দেখবেন")} style={{ marginTop: ".6rem" }}>
                <button type="button" aria-pressed="true" onClick={() => changeArea("wellbeing")}>{L("Summary", "সারাংশ")}</button>
                <button type="button" aria-pressed="false" onClick={() => changeArea("history")}>{L("All records", "সব রেকর্ড")}</button>
              </div></section>              <DailyTracker accountId={accountId} googleConfigured={Boolean(connectedWellbeing)} onAddWeight={addWeightOn} onManualEntries={setManualWellbeing} onWeekProgress={setWeekProgress}
                bloodPressure={pressurePoints.map(point => ({ value: point.values.join("/"), at: point.at }))}
                onAddReading={addBloodPressure}
                records={{ pregnancies: records.pregnancies, babies: records.babies }} selectedPregnancyId={selectedPregnancy?.id ?? null}
                onOpen={(place) => place.type === "measurement" ? addForMother() : place.type === "note" ? openNote() : place.type === "visit" ? openTask("visit") : place.type === "baby" ? openTask(records.babies.length ? "records" : "baby", records.babies.length ? "profiles" : undefined) : openTask("records")}
                weights={maternalMeasures.filter((item) => item.kind === "weight")} />
                  <RecentMeasures readings={maternalMeasures} onAdd={addForMother} onHistory={() => { setRecordsTab("measures"); changeArea("history"); }} />
              <section aria-labelledby="jr4-notes"><div className="sec-h"><h2 id="jr4-notes">{L("Notes", "নোট")}</h2>
                <button type="button" className="btn ghost sm" onClick={openNote}>+ {L("Write a note", "নোট লিখুন")}</button></div>
                {records.symptomNotes.length || records.conditions.length ? <div className="rows">
                  {[...records.symptomNotes].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, 5).map(item =>
                    <div key={item.id} className="rowc"><span className="ic"><NotebookPenIcon /></span><span><b>{item.note}</b><small>{formatBnDate(item.occurred_at)} · {L("Your writing", "আপনার লেখা")}</small></span></div>)}
                  {records.conditions.slice(0, 5).map(item =>
                    <div key={item.id} className="rowc"><span className="ic"><NotebookPenIcon /></span><span><b>{item.label}</b><small>{formatBnDate(item.documented_at)} · {L("Your writing · not a diagnosis", "আপনার লেখা · রোগনির্ণয় নয়")}</small></span></div>)}
                </div> : <p className="muted">{L("No notes yet.", "এখনো কোনো নোট নেই।")}</p>}
                {(records.symptomNotes.length > 5 || records.conditions.length > 5) && <button type="button" className="link" onClick={() => { setRecordsTab("notes"); changeArea("history"); }}>{L("All notes", "সব নোট")} ›</button>}
              </section>
              {!connectedWellbeing && <SleepWeek today={deviceDay} manual={manualWellbeing ?? []} google={[]} />}              <GoogleHealthSection>{connectedWellbeing ? <ConnectedWellbeing {...connectedWellbeing} manual={manualWellbeing ?? []} onConnectionLabel={setGoogleConnectionLabel} /> : <GoogleHealthNotSetUp />}</GoogleHealthSection>
              </div>)}
              {area === "history" && <div className="grid gap-4">
                <section><h2>{L("My health", "আমার স্বাস্থ্য")}</h2><p className="lede">{L("Mother and baby records stay separate. Each value shows its source; a correction keeps the earlier value.", "মা ও শিশুর নথি আলাদা থাকে। প্রতিটি মানের উৎস দেখা যায়; সংশোধন করলে আগের মানও থেকে যায়।")}</p>
                <div className="seg" role="group" aria-label={L("What to see", "কী দেখবেন")} style={{ marginTop: ".6rem" }}>
                  <button type="button" aria-pressed="false" onClick={() => changeArea("wellbeing")}>{L("Summary", "সারাংশ")}</button>
                  <button type="button" aria-pressed="true" onClick={() => changeArea("history")}>{L("All records", "সব রেকর্ড")}</button>
                </div></section>
                {recordsBody}
                <div className="flex flex-wrap gap-3">
                  <button type="button" className="btn ghost sm" onClick={() => { setPlanTab("pack"); changeArea("care"); }}>{L("Choose and print", "বাছাই করে প্রিন্ট")} ›</button>
                  <button type="button" className="btn ghost sm" onClick={() => setRecordsTab("profiles")}>{L("Pregnancy and baby profiles", "গর্ভকাল ও শিশুর প্রোফাইল")} ›</button>
                </div>
              </div>}
              <div hidden={area !== "care"}><div className="jr-area-stack jr-care-area">
                <section><h2>{L("Preparation", "প্রস্তুতি")}</h2><p className="small muted">{preparationProgress ? `${L("Hospital", "হাসপাতালে যাওয়া")} ${bnNum(preparationProgress.settled, L.bn)}/${bnNum(preparationProgress.total, L.bn)} · ${L("Bag", "ব্যাগ")} ${bnNum(preparationProgress.bag, L.bn)}/${bnNum(preparationProgress.bagTotal, L.bn)} · ` : ""}{bnNum(visitQuestions, L.bn)} {L("questions", "টি প্রশ্ন")}</p><p className="lede">{afterBirth ? L("Follow-up visits and papers.", "ফলো-আপ ভিজিট আর কাগজপত্র।") : L("What you need before going to hospital and seeing the doctor.", "হাসপাতালে যাওয়া আর ডাক্তার দেখানোর আগে যা লাগবে।")}</p></section>
                <div role="tablist" aria-label={L("Care plan", "যত্নের পরিকল্পনা")} className="jr-care-tabs">
                  {planTabs.map(([key, title, hint], index) => <button key={key} type="button" role="tab" id={`plan-tab-${key}`} aria-controls="plan-panel" aria-selected={effectivePlanTab === key} tabIndex={effectivePlanTab === key ? 0 : -1} onClick={() => setPlanTab(key)}
                    onKeyDown={(event) => {
                      const last = planTabs.length - 1;
                      const next = event.key === "Home" ? 0 : event.key === "End" ? last : event.key === "ArrowLeft" ? (index + last) % planTabs.length : event.key === "ArrowRight" ? (index + 1) % planTabs.length : null;
                      if (next === null) return;
                      event.preventDefault();
                      const id = planTabs[next][0];
                      setPlanTab(id);
                      document.getElementById(`plan-tab-${id}`)?.focus();
                    }}
                    className="flex min-h-16 items-start gap-[.7rem] text-start focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
                    <span className="jr-care-tab-number" aria-hidden="true">{bengaliNumber(index + 1)}</span>
                    <span className="grid"><b>{title}</b><small className="text-pro-muted">{hint}</small></span>
                  </button>)}
                </div>
                <div id="plan-panel" role="tabpanel" aria-labelledby={`plan-tab-${effectivePlanTab}`} className="grid gap-6">
                  {effectivePlanTab === "birth" && <BirthPlanPanel section="plan" onProgress={setPreparationProgress} />}
                  {effectivePlanTab === "bag" && <BirthPlanPanel section="bag" onProgress={setPreparationProgress} />}
                  <div hidden={effectivePlanTab !== "visit"}><VisitPrepPanel records={records} stage={heroWeeksLabel} kindLabel={(kind) => labels[kind] ?? kind} onQuestionCount={setVisitQuestions} /></div>
                  <div hidden={effectivePlanTab !== "pass"}><CarePassportPanel records={records} pregnancyId={selectedPregnancy?.id ?? null} stage={heroWeeksLabel} kindLabel={(kind) => labels[kind] ?? kind} /></div>
                  <div hidden={effectivePlanTab !== "pack"} className="jr-plan-panel rounded-[20px] border border-pro-border bg-pro-elevated"><AccountVisitPack inline headingRef={taskHeading} rows={printRows} onBack={() => setPlanTab("birth")} /></div>                </div>
                {afterBirth && latestBaby && <PostpartumHero babyLabel={latestBaby.label} birthDate={latestBaby.birth_date}
                  weeksSinceBirth={stageNow?.weeksSinceBirth ?? null} now={Date.parse(`${deviceDay}T12:00:00+06:00`)}
                  onOpenCare={() => { setPlanTab("visit"); requestAnimationFrame(() => document.getElementById("plan-tab-visit")?.focus()); }} />}
                <nav aria-labelledby="care-links-title" className="grid gap-3">
                  <h2 id="care-links-title" className="text-2xl font-semibold">{L("More help from PROHOR", "প্রহরের অন্য সাহায্য")}</h2>
                  <div className="jr-tiles jr-care-links">
                    <ActionTile href="/app/safety" external icon={<ShieldCheck className="size-5" />} title={L("Warning signs (Shonket)", "বিপদচিহ্ন (সংকেত)")} hint={L("Reviewed information and urgent help", "যাচাই করা তথ্য ও জরুরি সাহায্য")} />
                    <ActionTile href="/app/poth" external icon={<MapPin className="size-5" />} title={L("Find care (Poth)", "সেবা খুঁজুন (পথ)")} hint={L("Facilities and visit preparation", "সেবাকেন্দ্র ও ভিজিটের প্রস্তুতি")} />
                    <ActionTile href="/app/ask" external icon={<MessageCircle className="size-5" />} title={L("Ask PROHOR (Barta)", "প্রহরকে জিজ্ঞাসা (বার্তা)")} hint={L("Answers from approved sources", "অনুমোদিত উৎস থেকে উত্তর")} />
                    <ActionTile href="/app/bondhon" external icon={<HeartHandshake className="size-5" />} title={L("Supporters (Bondhon)", "সহায়ক (বন্ধন)")} hint={L("Share only what you choose", "শুধু যা বেছে নেন তা শেয়ার")} />
                  </div>
                </nav>
              </div></div>
              </AreaGrid>
            </>)}


            {task === "guide" && <CareGuide currentWeek={journey?.weeks ?? null} currentDay={journey?.days ?? 0} selection={guideSelection} onSelectionChange={(next) => setGuideSelections((previous) => ({ ...previous, [guideKey]: next }))} headingRef={taskHeading} onBack={() => openTask("home")} onAddNote={() => openNote()} bujhiHref="/app/bujhi" />}
            {task === "share" && <AccountVisitPack headingRef={taskHeading} rows={printRows} onBack={() => openTask("home")} />}


            {task === "pregnancy" && <PregnancySetup
              key={editingPregnancy?.id ?? "new"} previous={editingPregnancy ?? undefined} today={deviceDay} busy={busy}
              onBack={() => openTask("home")} onBirth={() => openTask("baby")}
              onSave={(form, record) => {
                void save(editingPregnancy ? { type: "edit_pregnancy", record: { ...record, id: editingPregnancy.id } } : { type: "pregnancy", record }, form, "গর্ভকালের নথি", "profiles",
                  !editingPregnancy && !onbDone ? () => { openTask("home"); changeArea("today"); setOnbStage(3); } : undefined);
              }}
            />}

            {task === "baby" && <form
              key={editingBaby?.id ?? "new"}
              className={formCard}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                const record = { label: data.get("label"), pregnancyId: data.get("pregnancy") || null, birthDate: data.get("birth") || null };
                void save(editingBaby ? { type: "edit_baby", record: { ...record, id: editingBaby.id } } : { type: "baby", record }, form, "শিশুর নথি", "profiles",
                  !editingBaby && !onbDone ? () => { openTask("home"); changeArea("today"); setOnbStage(3); } : undefined);
              }}
            >
              <label className={ui.field}>শিশুর নথির নাম<span className={ui.hint}>যেমন: শিশু ক</span>
                <input name="label" maxLength={100} required defaultValue={editingBaby?.label} className={ui.input} />
              </label>
              <label className={ui.field}>কোন গর্ভকালের সঙ্গে<span className={ui.hint}>ঐচ্ছিক</span>{pregnancySelect("pregnancy", editingBaby?.pregnancy_id ?? "")}</label>
              <DateField name="birth" label="জন্মের তারিখ" hint="ঐচ্ছিক" max={today()} defaultValue={editingBaby?.birth_date?.slice(0, 10) ?? ""} />
              {formActions(editingBaby ? "পরিবর্তন সংরক্ষণ করুন" : "শিশুর নথি সংরক্ষণ করুন")}
            </form>}

            {task === "note" && <div className="grid max-w-2xl gap-5">
              <Segmented legend="কী লিখবেন?" name="note-kind" value={noteKind} options={[{ value: "symptom", label: "উপসর্গ বা অনুভূতি" }, { value: "condition", label: "নিজের লক্ষ্য করা অবস্থা" }]} onChange={setNoteKind} />
              {noteKind === "symptom" ? <form
                key="symptom"
                className={formCard}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  void save({ type: "symptom_note", record: { pregnancyId: data.get("pregnancy") || null, note: data.get("note"), occurredAt: `${data.get("date")}T00:00:00+06:00` } }, form, "উপসর্গের নোট", "notes").then(saved => { if (saved && area === "history") closeComposer(); });
                }}
              >
                <label className={ui.field}>আপনার নোট<span className={ui.hint}>চিকিৎসকের সঙ্গে পরের আলাপের জন্য নিজের ভাষায় লিখুন</span>
                  <textarea name="note" maxLength={2000} required value={noteText} onChange={(event) => setNoteText(event.target.value)} className={`${ui.input} min-h-32`} />
                </label>
                <VoiceDictationButton value={noteText} maxLength={2000} onChange={setNoteText} language={L.bn ? "bn" : "en"} uiLanguage={L.bn ? "bn" : "en"} compact />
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
                  void save({ type: "condition", record: { pregnancyId: data.get("pregnancy") || null, label: data.get("label"), documentedAt: `${data.get("date")}T00:00:00+06:00`, sourceNote: data.get("sourceNote") || null } }, form, "আপনার লেখা অবস্থা", "notes").then(saved => { if (saved && area === "history") closeComposer(); });
                }}
              >
                <p className={ui.limitedTag}>আপনার নিজের নোট · রোগনির্ণয় নয়</p>
                <label className={ui.field}>কী লিখে রাখতে চান?<span className={ui.hint}>যেমন: আগে থেকে থাইরয়েডের সমস্যা আছে</span>
                  <input name="label" maxLength={300} required defaultValue={noteText} className={ui.input} />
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
      <button type="button" className="fab" aria-label={L("Write something new: measurement, note or visit", "নতুন কিছু লিখুন: মাপ, নোট বা ভিজিট")} onClick={() => setAddOpen(true)}>+ {L("Write", "লিখুন")}</button>
      <AddSheet open={addOpen} afterBirth={afterBirth} onClose={() => setAddOpen(false)} onPick={(kind: AddKind) => {
        if (kind === "bp") addBloodPressure(deviceDay);
        else if (kind === "weight") addWeightOn(deviceDay);
        else if (kind === "medicine") addMedicine();
        else if (kind === "note") openNote();
        else if (kind === "visit") openMaternalVisit();
        else if (kind === "sleep" || kind === "steps") { switchRecord(null); changeArea("wellbeing"); requestAnimationFrame(() => document.getElementById("jr-daily-tracker")?.scrollIntoView({ block: "start" })); }
        else if (kind.startsWith("baby-")) {
          const target = viewingBaby && shownBabyId ? shownBabyId : latestBaby?.id ?? records?.babies[0]?.id;
          if (!target) { openTask("baby"); return; }
          setBabyPreset(kind === "baby-feed" ? { tab: "today", log: "feeding-min" }
            : kind === "baby-sleep" ? { tab: "today", log: "sleep" }
            : kind === "baby-diaper" ? { tab: "today", log: "diaper_wet" }
            : kind === "baby-growth" ? { tab: "growth", log: null }
            : kind === "baby-vaccine" ? { tab: "vax", log: null }
            : { tab: "mile", log: null });
          switchRecord(target); changeArea("journey");
        }
        else addForMother();
      }} />
      <nav className="jr-large-controls-dock" aria-label="বড় বোতামে দ্রুত কাজ">
        <button type="button" disabled={busy} onClick={() => viewingBaby && shownBabyId ? addForBaby(shownBabyId) : addForMother()} className={ui.primary}>+ মাপ</button>
        <button type="button" disabled={busy} onClick={() => {
          if (viewingBaby && shownBabyId) {
            addForBaby(shownBabyId);
            setKind("note");
          } else openNote();
        }} className={ui.secondary}>+ নোট</button>
        <Link href="/app/safety" className={`${ui.primary} jr-clay-button`}>সাহায্য</Link>
      </nav>

    </div>
  );
}
