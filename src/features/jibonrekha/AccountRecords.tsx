"use client";

import { ReadAloudButton, VoiceDictationButton } from "@/features/adapt";
import { AppDialog } from "@/components/ui/AppDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import Link from "next/link";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { adoptLegacyVisitQuestions, parseVisitQuestions, readVisitQuestionSnapshot, removeVisitQuestion, saveVisitQuestion, subscribeToVisitQuestions } from "@/features/shared/visit-questions";
import { deleteDiaryEntry, loadDiaryEntriesPage } from "@/features/shusthota/api";
import { Accessibility, Activity, ArrowLeft, Baby, CalendarPlus, ChevronRight, FileText, Heart, HeartHandshake, Info, LockKeyhole, MapPin, MessageCircle, PenLine, Plus, Printer, ShieldCheck, Smartphone, ShoppingBag, Stethoscope, Watch, X } from "lucide-react";
import { Gauge as WriteGauge, Scale as WriteScale, Moon as WriteMoon, Footprints as WriteWalk, Note as WriteNote, Stethoscope as WriteVisit, Pill as WritePill, Thermometer as WriteOther, Mic as WriteMic, Baby as WriteBaby, FileText as RecordFile, Note as RecordNote, Search as RecordSearch, Edit as RecordEdit, Smile as RecordSmile } from "./studio/PrototypeIcons";
import { AreaNav, areas, type Area } from "./studio/AreaNav";
import { Watch as HealthWatch, Activity as HealthPulse, Phone as HealthPhone, Edit as HealthEdit, Heart as HealthHeart, Baby as HealthBaby, Syringe as HealthSyringe } from "./studio/PrototypeIcons";
import { AccountSetup } from "./studio/AccountSetup";
import { BabyStudio } from "./studio/BabyStudio";
import { PregnancyDatesInline, PregnancySetup } from "./studio/PregnancySetup";
import { JourneyTimeline } from "./studio/JourneyTimeline";
import { MemoriesPanel } from "./studio/MemoriesPanel";
import { BirthPlanPanel, type PreparationProgress } from "./care-plan/BirthPlanPanel";
import { VisitPrepPanel } from "./care-plan/VisitPrepPanel";
import { CarePassportPanel } from "./care-plan/CarePassportPanel";
import { PostpartumHero, PreparationHero } from "./studio/StageHeroes";
import { RecoveryPanel } from "./RecoveryPanel";
import { DocumentPanel, KickCounterPanel, SymptomPanel, WeeklyLetterCard } from "./EntryExtras";
import { BabyPanel, type BabyTab, type LogKind } from "./BabyPanel";
import { babyDay, rowsFor } from "./newborn";
import { localDateIn } from "./day-status";
import { recoveryNoteStart, type RecoveryTopicId } from "./postpartum";
import { stageOn } from "./life-stage";
import { deriveStageOn, type StageSensitivity } from "./motherhood-stage";
import { useWallet } from "@/features/adapt/hooks/useWallet";
import { careForWeek, careGuideItems } from "./care-guide-data";

import { PregnancyHero } from "./PregnancyHero";
import { DateField } from "./DateField";
import { FeelingRow, TodayHero } from "./studio/TodayParts";
import { AreaGrid, LifelineBar, ModuleHeader, RailBlock, RailRow, RailSoft, RailSteps, useDeviceDay, type LifeStage } from "./studio/ModuleShell";
import { babyArrivesLine, headerListenText, headerNumber, listenLabel, trimesterName as localizedTrimesterName, weeksDaysHeading, type HeaderLanguage } from "./studio/pregnancy-header-labels";
import { GoogleHealthSection, GoogleHealthNotSetUp } from "./google-health/GoogleHealthDrawer";
import { ConnectedWellbeing } from "./google-health/ConnectedWellbeing";
import { SmartwatchCard } from "./SmartwatchCard";
import { smartwatchEnabledFrom } from "./feature-gates";
import { demoTagText, isDemoBaby, isDemoPregnancy, isDemoSourceNote, pregnancyDisplayLabel, pregnancyEndedByBirth, withDemoMark } from "./demo-identity";
import { PhoneSync } from "./PhoneSync";

// Test/preview feature: OFF everywhere (production included) unless explicitly enabled with
// NEXT_PUBLIC_JIBONREKHA_WATCH_TEST=true. Unset or any other value keeps it off.
const smartwatchEnabled = smartwatchEnabledFrom(process.env.NEXT_PUBLIC_JIBONREKHA_WATCH_TEST);
import { RecentMeasures, series } from "./RecentMeasures";
import { DailyTracker, type DailyEditor } from "./DailyTracker";
import { HealthHistory } from "./MaternalHealthHistory";
import { CareGuide } from "./CareGuide";
import { AccountVisitPack } from "./AccountVisitPack";
import "./studio/prototype-layout.css";
import "./wellbeing.css";
import { maternalRecordMetric, shiftHealthDate, type HealthMetric } from "./health-history";
import { accountDueDate, accountJourney } from "./account-journey";
import { filterAccountHistory } from "./account-history";
import type { GuideSelection } from "./account-records-model";

import { accountSourceLabel } from "./account-provenance";
import { glucoseContexts, glucoseContextLabel, glucoseContextNote, glucoseContextOf, glucoseContextSuffix } from "./glucose-context";
import { deleteObservation, observationDeleteError } from "./observation-delete";
import { recordKindLabel, unitLabel, useL } from "./use-l";
import { ActionTile, Segmented, SubviewHeader, ViewSwitch, ui } from "./jibonrekha-ui";


import { currentAccountPregnancy, selectAccountPregnancy as selectAccountPregnancyFn } from "./account-records-model";




type Pregnancy = {
  id: string;
  label: string;
  estimated_due_date: string | null;
  last_menstrual_period_date: string | null;
  source_note?: string | null;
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
  bp_pair_id?: string | null;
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
  hemoglobin: ["g/dL"],
  fetal_heart_rate: ["/min"],
  systolic_blood_pressure: ["mm[Hg]"],
  diastolic_blood_pressure: ["mm[Hg]"],
};

/** Bangla keyboards type ০-৯; accept them everywhere and store Latin digits. */
const toLatinDigits = (value: unknown) => String(value ?? "").replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
/** Generous anti-typo plausibility ranges (not clinical limits), mirrored in the server contract. */
const plausibleRanges: Record<string, Record<string, [number, number]>> = {
  weight: { kg: [0.2, 500], g: [200, 500000] },
  temperature: { Cel: [25, 45], "[degF]": [77, 113] },
  hemoglobin: { "g/dL": [1, 25] },
  glucose: { "mmol/L": [0.5, 60], "mg/dL": [10, 1000] },
  fetal_heart_rate: { "/min": [30, 260] },
  systolic_blood_pressure: { "mm[Hg]": [20, 400] },
  diastolic_blood_pressure: { "mm[Hg]": [10, 300] },
};
function implausible(kind: string, value: unknown, unit: string | null) {
  const range = unit ? plausibleRanges[kind]?.[unit] : undefined;
  if (!range) return false;
  const n = Number(toLatinDigits(value));
  return !Number.isFinite(n) || n < range[0] || n > range[1];
}
/** True when a form/dialog holds typed text that differs from its defaults. */
function formDirty(root: ParentNode | null) {
  if (!root) return false;
  return [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")]
    .some((field) => field.type !== "hidden" && field.value !== field.defaultValue);
}

type Task = "home" | "guide" | "share" | "observation" | "pregnancy" | "baby" | "note" | "visit" | "records";

type RecordsTab = "measures" | "notes" | "visits" | "profiles";

const taskCopy: Record<Exclude<Task, "home" | "guide" | "share">, { title: string; description: string; titleEn: string; descriptionEn: string }> = {
  observation: { title: "মাপ বা নোট যোগ করুন", description: "কার নথি বেছে নিন, মান লিখুন, তারপর দেখে সংরক্ষণ করুন। প্রতিটি মানের তারিখ ও উৎস থাকে।", titleEn: "Add a measurement or note", descriptionEn: "Choose whose record it belongs to, enter the value, review it, then save. Each entry keeps its date and source." },
  records: { title: "ইতিহাস", description: "মা ও শিশুর নথি আলাদা থাকে। প্রতিটি মানের উৎস দেখা যায়; সংশোধন করলে আগের মানও রাখা থাকে।", titleEn: "History", descriptionEn: "Maternal and baby records stay separate. Each value shows its source; corrections preserve the earlier value." },
  pregnancy: { title: "গর্ভকালের নথি যোগ করুন", description: "আপনি যে তারিখ লিখবেন সেটাই রাখা হয়। প্রহর ক্লিনিক্যাল প্রসবের তারিখ হিসাব বা নিশ্চিত করে না।", titleEn: "Add a pregnancy record", descriptionEn: "The date you enter is kept. PROHOR does not calculate or confirm a clinical due date." },
  baby: { title: "শিশুর নথি যোগ করুন", description: "প্রতিটি শিশুর নথি আলাদা। একই গর্ভকালের সঙ্গে একাধিক শিশু যুক্ত করা যায়।", titleEn: "Add a baby record", descriptionEn: "Each baby has a separate record. More than one baby can be linked to the same pregnancy." },
  note: { title: "স্বাস্থ্য নোট লিখুন", description: "এটি আপনার নিজের লেখা। কোনো রোগনির্ণয় তৈরি হয় না।", titleEn: "Write a health note", descriptionEn: "This is your own note. It does not create a diagnosis." },
  visit: { title: "ভিজিট লিখুন", description: "হয়ে যাওয়া ভিজিট বা সামনের পরিকল্পিত ভিজিটের তারিখ রাখুন। এটি অ্যাপয়েন্টমেন্ট বুক করে না, সেবাদাতাকে কিছু পাঠায় না।", titleEn: "Record a visit", descriptionEn: "Keep a visit that happened, or the date of a planned visit ahead. This does not book an appointment or send anything to a provider." },

};
const subjectOptionsFor = (bn: boolean) => [{ value: "mother" as const, label: bn ? "মা" : "Mother" }, { value: "baby" as const, label: bn ? "শিশু" : "Baby" }];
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
const bengaliNumber = (value: number) => new Intl.NumberFormat("bn-BD").format(value);
/** Small text tag, as in the prototype: "মা" or "শিশু". Text, not colour alone, tells them apart. */
const subjectMark = (subject: "mother" | "baby", bn = true) => subject === "mother"
  ? <span className="rounded-md bg-pro-surface px-2 py-px text-[0.7rem] font-bold text-pro-primary" aria-hidden="true">{bn ? "মা" : "Mother"}</span>
  : <span className="rounded-md bg-pro-accent/20 px-2 py-px text-[0.7rem] font-bold text-pro-accent" aria-hidden="true">{bn ? "শিশু" : "Baby"}</span>;
function provenanceClass(item: Observation) {
  if (item.source === "document_extracted" && item.verification !== "user_verified") return `${ui.tag} border-[1.5px] border-dashed border-pro-warning bg-pro-warning-soft text-pro-warning`;
  if (item.source === "document_extracted") return `${ui.tag} border-[1.5px] border-dashed border-pro-control-border`;
  if (item.verification === "clinician_confirmed") return `${ui.tag} bg-pro-success-soft text-pro-success`;
  return ui.tag;
}

export function AccountRecords({ accountId, connectedWellbeing, userName, phoneSyncEnabled = false }: { accountId: string; connectedWellbeing?: { automatic: boolean; initialResult?: string }; userName?: string; phoneSyncEnabled?: boolean }) {
  const L = useL();
  const num = (value: number) => new Intl.NumberFormat(L.bn ? "bn-BD" : "en-GB").format(value);
  const fmtDate = (value: string) => new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(value));
  const fmtDay = (value: string) => new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en-GB", { dateStyle: "long", timeZone: "Asia/Dhaka" }).format(new Date(value));
  const { lifeStage: walletLifeStage } = useWallet();
  const setupKey = `prohor:jibonrekha:setup:${accountId}`;
  const [resumedSetup] = useState(() => {
    if (typeof window === "undefined" || !new URLSearchParams(window.location.search).has("googleHealth")) return false;
    try { return sessionStorage.getItem(setupKey) === "google"; } catch { return false; }
  });
  const [dismissedSetup, setDismissedSetup] = useState(() => {
    if (typeof window === "undefined") return false;
    try { return localStorage.getItem(setupKey) === "done" || sessionStorage.getItem(setupKey) === "skipped"; } catch { return false; }
  });
  const [pinnedSetup, setPinnedSetup] = useState(false);
  // Re-renders at midnight so every date-based figure (week, days left) moves on by itself.
  const deviceDay = useDeviceDay();
  // Area content renders only after records load in the browser, so reading the URL here cannot mismatch the server render.
  const [area, setArea] = useState<Area>(() => {
    if (typeof window === "undefined") return "today";
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("area");
    // Links to the Google Health card and the return from Google's sign-in land in Wellbeing.
    if (resumedSetup) return "today";
    if (["#google-health", "#smartwatch", "#phone-sync"].includes(window.location.hash) || (!wanted && params.has("googleHealth"))) return "wellbeing";
    return wanted && (areas as readonly string[]).includes(wanted) ? wanted as Area : "today";
  });
  const [dailyEntry, setDailyEntry] = useState<{ metric: DailyEditor; date: string; request: number; trigger: HTMLElement | null } | null>(null);
  const [googlePermissionRequest, setGooglePermissionRequest] = useState(0);
  const [googleFocusRequest, setGoogleFocusRequest] = useState(0);
  const [watchFocusRequest, setWatchFocusRequest] = useState(0);
  const [phoneFocusRequest, setPhoneFocusRequest] = useState(0);
  const [showConnections, setShowConnections] = useState(() => {
    if (typeof window === "undefined") return false;
    const url = new URL(window.location.href);
    return url.searchParams.get("view") === "connections" || url.searchParams.has("googleHealth") ||
      ["#google-health", "#smartwatch", "#phone-sync"].includes(url.hash);
  });
  const healthArea = area === "history" || area === "wellbeing";
  const [babyLogRequest, setBabyLogRequest] = useState(0);
  const [babyHistoryOffset, setBabyHistoryOffset] = useState(0);
  const [healthBabyTab, setHealthBabyTab] = useState<BabyTab>("today");
  const [newbornPreview, setNewbornPreview] = useState(false);
  const [healthBabyStage, setHealthBabyStage] = useState<"pregnancy" | "born" | null>(null);
  const [healthGuideTrigger, setHealthGuideTrigger] = useState<HTMLElement | null>(null);
  const [healthGuideWeek, setHealthGuideWeek] = useState(12);
  const [healthSubject, setHealthSubject] = useState<"mother" | "baby">("mother");
  const [watchStatus, setWatchStatus] = useState("");
  const [phoneStatus, setPhoneStatus] = useState("");
  const isBabyHealth = healthSubject === "baby";
  const maternalOverview = area === "wellbeing" && !showConnections && !isBabyHealth;
  const changeArea = useCallback((next: Area, connections = false) => {
    setArea(next);
    setShowConnections(connections);
    if (!connections) {
      setGooglePermissionRequest(0);
      setGoogleFocusRequest(0);
      setWatchFocusRequest(0);
    }
    if (next !== "wellbeing") setDailyEntry(null);
    const url = new URL(window.location.href);
    url.searchParams.set("area", next);
    if (connections) url.searchParams.set("view", "connections");
    else url.searchParams.delete("view");
    url.hash = "";
    window.history.pushState(null, "", url);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    function restoreArea() {
      const url = new URL(window.location.href);
      const wanted = url.searchParams.get("area");
      const google = url.hash === "#google-health";
      const watch = url.hash === "#smartwatch";
      const phone = url.hash === "#phone-sync";
      setShowConnections(google || watch || phone || url.searchParams.get("view") === "connections" || url.searchParams.has("googleHealth"));
      setArea(google || watch || phone || (!wanted && url.searchParams.has("googleHealth")) ? "wellbeing"
        : wanted && (areas as readonly string[]).includes(wanted) ? wanted as Area : "today");
      setGooglePermissionRequest(0);
      setGoogleFocusRequest(value => google ? value + 1 : 0);
      setWatchFocusRequest(value => watch ? value + 1 : 0);
      setPhoneFocusRequest(value => phone ? value + 1 : 0);
    }
    window.addEventListener("popstate", restoreArea);
    return () => window.removeEventListener("popstate", restoreArea);
  }, []);
  const labels: Record<string, string> = Object.fromEntries([
    "weight", "temperature", "systolic_blood_pressure", "diastolic_blood_pressure", "hemoglobin", "glucose", "fetal_heart_rate", "note", "blood_pressure", "movement_note", "visit", "medicine", "ultrasound",
  ].map((kind) => [kind, recordKindLabel(kind, L.bn)]));
  const [records, setRecords] = useState<Records | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingNoteDelete, setPendingNoteDelete] = useState<{ id: string; note: string } | null>(null);
  const [pendingDiscard, setPendingDiscard] = useState<{ run: () => void } | null>(null);
  const [deletingNote, setDeletingNote] = useState(false);
  const [pendingObservationDelete, setPendingObservationDelete] = useState<{ id: string; subject: "mother" | "baby"; label: string; pair: boolean } | null>(null);
  const [deletingObservation, setDeletingObservation] = useState(false);
  const [subject, setSubject] = useState<"mother" | "baby">("mother");
  const [kind, setKind] = useState("weight");
  const [unit, setUnit] = useState("kg");
  const [glucoseContext, setGlucoseContext] = useState("");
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
  const [noteStart, setNoteStart] = useState("");
  const [afterBirthView, setAfterBirthView] = useState<"recovery" | "baby" | null>(null);
  const [babyViewId, setBabyViewId] = useState("");
  const [babyLog, setBabyLog] = useState<LogKind | null>(null);
  const [task, setTask] = useState<Task>("home");
  const [observationDate, setObservationDate] = useState("");
  const [googleReadRevision, setGoogleReadRevision] = useState(0);
  const [weekProgress, setWeekProgress] = useState<{ written: number | null; skipped: number } | null>(null);
  const [googleConnectionLabel, setGoogleConnectionLabel] = useState("");
  const [watchLinked, setWatchLinked] = useState(false);
  const [phoneLinked, setPhoneLinked] = useState(false);
  const [googleLinked, setGoogleLinked] = useState(false);
  const reportWatch = useCallback((label: string, connected = false) => { setWatchStatus(label); setWatchLinked(connected); }, []);
  const reportPhone = useCallback((label: string, connected = false) => { setPhoneStatus(label); setPhoneLinked(connected); }, []);
  const reportGoogle = useCallback((label: string, connected = false) => { setGoogleConnectionLabel(label); setGoogleLinked(connected); }, []);
  const googleConfigured = Boolean(connectedWellbeing);
  const googleBangla = L.bn;
  useEffect(() => {
    if (!googleConfigured || showConnections) return;
    const controller = new AbortController();
    void fetch("/api/google-health/connection", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Connection unavailable");
        const result = await response.json();
        if (result.reconnect) return googleBangla ? "আবার সংযোগ প্রয়োজন" : "Reconnect required";
        if (!result.connection) return googleBangla ? "যুক্ত নয়" : "Not connected";
        const scopes: unknown = result.connection.granted_scopes;
        if (!Array.isArray(scopes)) throw new Error("Invalid connection");
        const groups = [[".sleep.readonly", "ঘুম", "sleep"], [".activity_and_fitness.readonly", "কার্যকলাপ", "activity"], [".health_metrics_and_measurements.readonly", "মাপ", "measurements"]] as const;
        const granted = groups.filter(([suffix]) => scopes.some(scope => typeof scope === "string" && scope.endsWith(suffix)));
        if (granted.length === groups.length) return googleBangla ? "যুক্ত" : "Connected";
        const names = granted.map(([, bn, en]) => googleBangla ? bn : en).join(", ");
        return googleBangla ? `যুক্ত · ${names}` : `Connected · ${names}`;
      })
      .then(label => { if (!controller.signal.aborted) setGoogleConnectionLabel(label); })
      .catch(() => { if (!controller.signal.aborted) setGoogleConnectionLabel(googleBangla ? "সংযোগের অবস্থা জানা যাচ্ছে না" : "Connection status unavailable"); });
    return () => controller.abort();
  }, [googleConfigured, showConnections, googleBangla]);
  const [todayProgress, setTodayProgress] = useState<{ written: number; total: number } | null>(null);
  const [feelingEntry, setFeelingEntry] = useState<{ feeling: string; date: string; day: string; id?: string } | null>(null);
  const [diaryFeelings, setDiaryFeelings] = useState<{ day: string; feeling: string }[]>([]);
  // The feeling check-in saves to the private Shusthota diary; read it back so
  // a reload still shows today's feeling instead of "not said" (and a repeat
  // tap does not write a duplicate).
  useEffect(() => {
    let cancelled = false;
    void loadDiaryEntriesPage(undefined, { limit: 100 }).then(({ entries }) => {
      if (cancelled) return;
      const feelings = entries.flatMap((entry) => {
        const match = /^(?:মনের অবস্থা|Feeling):\s*(.+)$/u.exec(entry.text.trim());
        return match ? [{ id: entry.id, feeling: match[1].trim(), day: localDateIn(Date.parse(entry.occurred_at)), at: entry.occurred_at }] : [];
      });
      setDiaryFeelings(feelings.map(({ day, feeling }) => ({ day, feeling })));
      const todayEntry = feelings.find((item) => item.day === deviceDay);
      if (todayEntry) setFeelingEntry((previous) => previous?.day === deviceDay ? previous : {
        feeling: todayEntry.feeling, day: todayEntry.day, id: todayEntry.id,
        date: new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(todayEntry.at)),
      });
    }).catch(() => { /* diary unavailable: keep the previous behaviour */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceDay]);
  const handleFeelingSaved = (entry: { feeling: string; date: string; day: string }) => {
    const previous = feelingEntry;
    setFeelingEntry(entry);
    setDiaryFeelings((list) => [...list.filter((item) => item.day !== entry.day), { day: entry.day, feeling: entry.feeling }]);
    // One auto feeling entry per day: remove yesterday's machine-written page
    // for today when she changes her answer, never her own written pages.
    if (previous?.id && previous.day === entry.day && previous.feeling !== entry.feeling) {
      void deleteDiaryEntry(previous.id).catch(() => { /* a duplicate auto entry is harmless */ });
    }
  };
  const [planTab, setPlanTab] = useState<"birth" | "bag" | "visit" | "pass" | "pack" | null>(null);
  const [preparationProgress, setPreparationProgress] = useState<PreparationProgress | null>(null);
  // Saved visit questions live in shared storage (Bujhi/Barta/Poth); read
  // them here so the count and list are never stale at zero. Local edits in
  // the preparation panel take over once she changes the list.
  // Visit questions persist in the shared, account-namespaced store so they
  // survive reload and never leak to the next account on a shared phone.
  useEffect(() => { adoptLegacyVisitQuestions(accountId); }, [accountId]);
  const sharedQuestions = parseVisitQuestions(useSyncExternalStore(subscribeToVisitQuestions, () => readVisitQuestionSnapshot(accountId), () => "[]"));
  const visitQuestions = sharedQuestions;
  const setVisitQuestions = (next: string[] | ((current: string[]) => string[])) => {
    const wanted = (typeof next === "function" ? next(visitQuestions) : next).slice(0, 15);
    for (const question of wanted) if (!visitQuestions.includes(question)) saveVisitQuestion(question, accountId);
    for (const question of visitQuestions) if (!wanted.includes(question)) removeVisitQuestion(question, accountId);
  };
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
  const [writeTrigger, setWriteTrigger] = useState<HTMLButtonElement | null>(null);
  const [entryPanel, setEntryPanel] = useState<null | "kick" | "symptom" | "document">(null);
  const [entryTrigger, setEntryTrigger] = useState<HTMLButtonElement | null>(null);
  const prepHeading = useRef<HTMLHeadingElement>(null);
  const [pendingObservation, setPendingObservation] = useState<{
    payload: unknown;
    form: HTMLFormElement;
    details: { label: string; value: string }[];
    trend?: { metric: HealthMetric; date: string };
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
      setDailyEntry(null);
      setObservationDate(date ?? deviceDay);
      changeArea("wellbeing");
    }
    setEditingId(null);
    if (tab) setRecordsTab(tab);
    const heading = next === "home" ? homeHeading : taskHeading;
    requestAnimationFrame(() => heading.current?.focus());
  }
  const loadSequence = useRef(0);
  const banglaRef = useRef(L.bn);
  banglaRef.current = L.bn;
  const load = useCallback(async (): Promise<boolean> => {
    const sequence = ++loadSequence.current;
    try {
      const response = await fetch("/api/jibonrekha", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (!response.ok)

        throw new Error("নথি আনা যায়নি। আবার চেষ্টা করুন।");
      const next = (await response.json()) as Records;
      if (sequence !== loadSequence.current) return true; // a newer load already won
      setRecords(next);
      setBabyId((previous) => next.babies.some((baby) => baby.id === previous) ? previous : "");
      setError("");
      return true;
    } catch (cause) {
      if (sequence !== loadSequence.current) return true;
      setError(
        cause instanceof Error
          ? cause.message === "নথি আনা যায়নি। আবার চেষ্টা করুন。" ? banglaRef.current ? cause.message : "Records could not be brought. Try again." : cause.message

          : banglaRef.current ? "নথি আনা যায়নি।" : "Records could not be brought.",

      );
      requestAnimationFrame(() => errorFocus.current?.focus());
      return false;
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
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
      const cleaned = new URL(window.location.href);
      cleaned.searchParams.delete("open");
      cleaned.searchParams.delete("id");
      window.history.replaceState(null, "", cleaned);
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

  async function save(payload: unknown, form: HTMLFormElement | null, label: string, afterTab: RecordsTab, options: { keepView?: boolean; focusSaved?: boolean } = {}) {
    if (savingRequest.current) return false;
    savingRequest.current = true;

    setBusy(true);
    setError("");
    setMessage("");
    try {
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
              L("Nothing was saved. Check the fields and try again.", "কিছু সংরক্ষণ হয়নি। ঘরগুলো দেখে আবার চেষ্টা করুন।"),
          );
      }
      // Idempotency keys are released only after the whole payload saved, so
      // a partial failure retries with the same keys and cannot duplicate.
      for (const item of Array.isArray(payload) ? payload : [payload]) pendingRequests.current.delete(JSON.stringify(item));
      form?.reset();
      setCorrectingId(null);
      historyDialog.current?.close();
      const reloaded = await load();
      setMessage(reloaded
        ? L(`${label} saved to your account. It was not sent to anyone.`, `${label} আপনার অ্যাকাউন্টে সংরক্ষিত হয়েছে। কাউকে পাঠানো হয়নি।`)
        : L(`${label} was saved, but the list could not be refreshed just now. It will appear when you reopen the page.`, `${label} সংরক্ষিত হয়েছে, কিন্তু তালিকা এখনই হালনাগাদ করা যায়নি। পাতা আবার খুললে দেখা যাবে।`));
      if (afterTab === "measures") window.dispatchEvent(new Event("prohor:daily-entry-saved"));
      if (!options.keepView) openTask(healthArea ? "home" : "records", afterTab);
      if (options.focusSaved !== false) requestAnimationFrame(() => statusFocus.current?.focus());
      return true;
    } catch (cause) {
      setError(
        cause instanceof TypeError
          ? L("Saving was not confirmed. Check your connection and try the same information again.", "সংরক্ষণ নিশ্চিত হয়নি। সংযোগ দেখে একই তথ্য আবার চেষ্টা করুন।")
          : cause instanceof Error
          ? cause.message

          : L("Nothing was saved. Check your connection and try again.", "কিছু সংরক্ষণ হয়নি। সংযোগ দেখে আবার চেষ্টা করুন।"),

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
  const currentPregnancyId = records && !pregnancyId ? currentAccountPregnancy(records.pregnancies, records.babies, deviceDay)?.id ?? null : null;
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
  const printChildren = new Map(records?.babies.map((baby, index) => [baby.id, { number: index + 1, label: withDemoMark(baby.label, L.bn, isDemoBaby(baby)) }]));
  const printRows = recent.filter((item) => item.unit && Number.isFinite(Number(item.value)) && item.value.trim()).map((item) => ({
    id: item.id, subject: item.subject, child: item.subject === "baby" ? printChildren.get(item.baby_id ?? "") : undefined,
    label: `${labels[item.kind] ?? recordKindLabel(item.kind, L.bn)}${glucoseContextSuffix(item, L.bn)}`, value: item.value,
    unit: unitLabel(item.unit, L.bn), observedAt: formatBnDate(item.observed_at),
    // Demo rows keep their place in the pack but are never passed off as real:
    // the source line carries the demo mark when the row or its record is seeded.
    source: isDemoSourceNote(item.source_note) ||
      records?.pregnancies.some((pregnancy) => pregnancy.id === item.pregnancy_id && isDemoPregnancy(pregnancy)) ||
      records?.babies.some((baby) => baby.id === item.baby_id && isDemoBaby(baby))
      ? `${demoTagText(L.bn)} · ${accountSourceLabel(item)}` : accountSourceLabel(item),
    pregnancyLabel: (() => { const pregnancy = records?.pregnancies.find((entry) => entry.id === item.pregnancy_id);
      return pregnancy ? withDemoMark(pregnancy.label, L.bn, isDemoPregnancy(pregnancy)) : L("Pregnancy not recorded", "গর্ভকাল লেখা নেই"); })(),
  }));

  function addForMother() { selectSubject("mother"); openTask("observation"); }
  function addMaternalReading(type: "hemoglobin" | "glucose" | "temperature") {
    const choice = choices.mother.find(([name]) => name === type);
    if (!choice) return;
    selectSubject("mother");
    setKind(type);
    setUnit(choice[1]);
    openTask("observation", undefined, deviceDay);
  }
  function addBloodPressure(date: string) {
    selectSubject("mother");
    setKind("blood_pressure");
    setUnit("mm[Hg]");
    openTask("observation", undefined, date);
  }
  function addWeightOn(date: string) { selectSubject("mother"); openTask("observation", undefined, date); }
  function openMaternalVisit() { selectSubject("mother"); openTask("visit"); }
  function writeRecoveryNote(topic: RecoveryTopicId) { setNoteKind("symptom"); setNoteStart(recoveryNoteStart(topic, L.bn)); openTask("note"); }
  function openDatedNote() {
    setNoteKind(composer === "cond" ? "condition" : "symptom");
    setNoteStart(composer === "feel" && composerText.trim() ? L(`Feeling: ${composerText}`, `মনের অবস্থা: ${composerText}`) : composerText);
    openTask("note");
  }
  function openNote() {
    openTask("home", "notes");
    changeArea("history");
    setComposer("sym");
    requestAnimationFrame(() => composerInput.current?.focus());
  }
  function closeComposer() {
    setComposer(null);
    setComposerText("");
  }
  function addMedicine() {
    setNoteKind("symptom");
    setNoteStart(L("Medication and vitamins: ", "ওষুধ ও ভিটামিন: "));
    openTask("note");
  }
  function editRecord(next: "pregnancy" | "baby", id: string) {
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
  const upcomingVisit = maternalVisits.findLast(visit => localDateIn(Date.parse(visit.occurred_at)) > deviceDay);
  const recentVisit = maternalVisits.find(visit => localDateIn(Date.parse(visit.occurred_at)) <= deviceDay);
  const pressurePoints = series(maternalMeasures, "bp");
  const bpPoint = pressurePoints[0];
  const latestBp = bpPoint ? { value: bpPoint.values.join("/"), at: bpPoint.at } : null;
  const stageNow = records ? stageOn(deviceDay, { pregnancies: records.pregnancies, babies: records.babies }, selectedPregnancy?.id ?? null) : null;
  // Five-stage derivation from the same records, with her wallet sensitivity
  // mode applied: suppressed stage framing shows no stage-based ordering or
  // early-pregnancy checklist.
  const stageSensitivity: StageSensitivity | null =
    walletLifeStage === "after_loss" || walletLifeStage === "baby_in_hospital" ? walletLifeStage : null;
  const motherhoodStage = records
    ? deriveStageOn(deviceDay, { pregnancies: records.pregnancies, babies: records.babies },
        { preferredPregnancyId: selectedPregnancy?.id ?? null, sensitivity: stageSensitivity })
    : null;
  // S4: her recovery panel comes before the baby's today section.
  // S5 (and every other state): today's existing order, baby first.
  // Five-stage truth (deriveStageOn) outranks the raw selected-record stage:
  // a demo/older pregnancy covering today must not frame the page as
  // pregnancy when a recorded birth already made her postpartum (dashboard
  // uses the same derivation, so the two can never disagree).
  const afterBirth = stageNow?.stage === "after_birth" ||
    motherhoodStage?.stage === "postpartum_recovery" || motherhoodStage?.stage === "early_motherhood";
  const recoveryFirst = motherhoodStage?.stage === "postpartum_recovery";
  // S1 checklist, or the no-record early setup. Never after birth, never
  // when stage framing is suppressed.
  const showEarlyChecklist = Boolean(records) && !afterBirth && !stageSensitivity &&
    (motherhoodStage?.stage === "early_pregnancy" || (!records?.pregnancies.length && !records?.babies.length));
  const latestBaby = records ? [...records.babies].filter((item) => item.birth_date).sort((a, b) => (b.birth_date ?? "").localeCompare(a.birth_date ?? ""))[0] ?? null : null;
  const recoveryBabyDay = afterBirth && latestBaby ? babyDay(activeObservations, latestBaby.id, deviceDay) : null;
  const journeyBirthDate = afterBirth && selectedPregnancy && records
    ? records.babies.flatMap((baby) => baby.pregnancy_id === selectedPregnancy.id && baby.birth_date && baby.birth_date <= deviceDay ? [baby.birth_date] : []).sort()[0]
    : undefined;
  const timelineJourney = journeyBirthDate && selectedPregnancy
    ? accountJourney(selectedPregnancy, journeyBirthDate, { recordedBirth: true })
    : journey;
  const showTodayStage = !afterBirth && Boolean(journey && !(previewing && guideSelection));
  const heroWeeksLabel = journey && !afterBirth && stageNow?.stage === "pregnancy" ? L(`Pregnancy week ${journey.weeks} + ${journey.days} days`, `গর্ভকাল ${new Intl.NumberFormat("bn-BD").format(journey.weeks)} সপ্তাহ ${new Intl.NumberFormat("bn-BD").format(journey.days)} দিন`) : null;
  const heroCare = journey && journey.weeks >= 1 ? careForWeek(Math.min(journey.weeks, 41))[0] : undefined;
  const heroMessage = heroCare ? L(`Around this week people often discuss: ${heroCare.titleEn}`, `এই সময়ে সাধারণত যা নিয়ে কথা হয়: ${heroCare.title}`) : L("Take each day gently. Write down any questions for your next visit.", "প্রতিটি দিন ধীরে নিন। পরের ভিজিটের প্রশ্নগুলো লিখে রাখুন।");
  const areaSummary = {
    today: afterBirth ? L("After birth. The mother's recovery notes and the baby's information stay separate.", "জন্মের পর। মায়ের সেরে ওঠার নোট ও শিশুর তথ্য আলাদা থাকে।") : L("Today of preparing. Write your own health, or add pregnancy dates.", "প্রস্তুতির আজ। নিজের স্বাস্থ্য লিখুন, অথবা গর্ভকালের তারিখ যোগ করুন।"),
    journey: L("My journey. The educational picture of your baby's development and recorded visits can be seen from the date you gave.", "আমার যাত্রা। নিজের দেওয়া তারিখ ধরে শিশুর বিকাশের শিক্ষামূলক চিত্র ও নথিভুক্ত ভিজিট দেখা যায়।"),
    wellbeing: L("Wellbeing and measurements. Your own writing, recent measurements and optional Google Health connection.", "সুস্থতা ও মাপ। নিজের লেখা, সাম্প্রতিক মাপ এবং ঐচ্ছিক Google Health সংযোগ।"),
    history: L("History. Mother and baby records are marked separately. Opening a measurement row shows its source and corrections.", "ইতিহাস। মা ও শিশুর নথি আলাদা চিহ্নিত। মাপের সারি খুললে উৎস ও সংশোধন দেখা যায়।"),
    care: afterBirth ? L("Care plan. Your preparation from before birth, seeing a doctor, one-page health summary and printing the measurements list.", "যত্নের পরিকল্পনা। জন্মের আগের আপনার প্রস্তুতি, ডাক্তার দেখানো, স্বাস্থ্যের এক পাতা ও মাপের তালিকা প্রিন্ট করা।") : L("Care plan. Four tasks: going to hospital, seeing a doctor, one-page health summary and printing the measurements list.", "যত্নের পরিকল্পনা। হাসপাতালে যাওয়া, ডাক্তার দেখানো, স্বাস্থ্যের এক পাতা ও মাপের তালিকা প্রিন্ট করার চারটি কাজ।"),
  }[area];
  const birthTab = ["birth", ShoppingBag, afterBirth ? L("Hospital preparation (before birth)", "হাসপাতালে যাওয়ার প্রস্তুতি (জন্মের আগে)") : L("Hospital preparation", "হাসপাতালে যাওয়ার প্রস্তুতি"), afterBirth ? L("Your preparation from before birth", "জন্মের আগের আপনার প্রস্তুতি") : L("Where to go, who goes with you", "কোথায় যাবেন, কে সঙ্গে যাবেন"), preparationProgress?.settled, preparationProgress?.total] as const;
  const bagTab = ["bag", ShoppingBag, afterBirth ? L("Your bag (before birth)", "আপনার ব্যাগ (জন্মের আগে)") : L("Pack your bag", "ব্যাগ গোছানো"), afterBirth ? L("What you packed to take with you", "সঙ্গে নেওয়ার জন্য যা গুছিয়েছিলেন") : L("What to take with you", "কী কী সঙ্গে নেবেন"), preparationProgress?.bag, preparationProgress?.bagTotal] as const;
  const visitTab = ["visit", Stethoscope, L("Before your visit", "ডাক্তার দেখানোর আগে"), L("Prepare questions, medicines and measurements", "প্রশ্ন, ওষুধ ও মাপ গুছিয়ে নিন"), visitQuestions.length] as const;
  const passTab = ["pass", FileText, L("My one-page health summary", "আমার স্বাস্থ্যের এক পাতা"), L("To show any doctor", "যে কোনো ডাক্তারকে দেখানোর জন্য")] as const;
  const packTab = ["pack", FileText, L("Print measurements list", "মাপের তালিকা প্রিন্ট"), L("Take selected measurements on paper", "বাছাই করা মাপ কাগজে নিন")] as const;
  // After birth the current visit/summary tasks lead; the before-birth
  // hospital/bag preparation stays reachable below them, not first.
  const planTabs = afterBirth
    ? [visitTab, passTab, packTab, birthTab, bagTab] as const
    : [birthTab, bagTab, visitTab, passTab, packTab] as const;
  function openPreparation(next: typeof planTab) {
    // The preparation panels live in the care area; opening one from the
    // health rail must switch area or the click appears to do nothing.
    if (next !== null && area !== "care") changeArea("care");
    setPlanTab(next);
    requestAnimationFrame(() => {
      if (next === null) { prepHeading.current?.focus(); return; }
      const selector = next === "birth" || next === "bag" ? "#birth-plan-title" : next === "visit" ? "#visit-prep-title" : next === "pass" ? "#passport-choose-title" : ".account-visit-pack h2";
      const heading = document.querySelector<HTMLElement>(selector);
      if (heading) { heading.tabIndex = -1; heading.focus(); }
    });
  }
  const notesCount = (records?.conditions.length ?? 0) + (records?.symptomNotes.length ?? 0);
  const demoChip = (demo: boolean) => demo ? <span className={ui.limitedTag}>{demoTagText(L.bn)}</span> : null;
  // After a recorded birth a seeded "Current pregnancy (demo)" reads as the
  // pregnancy before birth (demo mark kept); her own wording is untouched.
  const pregLabel = (item: Pregnancy, markDemo = true) => pregnancyDisplayLabel(item.label, L.bn, {
    demo: isDemoPregnancy(item),
    ended: pregnancyEndedByBirth(item, records?.babies ?? [], deviceDay),
    markDemo,
  });
  const pregnancySelect = (name: string, defaultValue = "") => <select name={name} defaultValue={defaultValue} className={ui.input}>
    <option value="">{L("No pregnancy chosen", "কোনো গর্ভকাল বেছে নেওয়া নেই")}</option>
    {records?.pregnancies.map((item) => <option key={item.id} value={item.id}>{pregLabel(item)}</option>)}
  </select>;
  const babySelect = <label className={ui.field}>{L("Which baby's record", "কোন শিশুর নথি")}
    <select value={selectedBabyId} disabled={pendingObservation !== null} onChange={(event) => setBabyId(event.target.value)} className={ui.input}>
      <option value="">{L("Choose a baby record", "শিশুর নথি বেছে নিন")}</option>
      {visibleBabies.map((item) => <option key={item.id} value={item.id}>{withDemoMark(item.label, L.bn, isDemoBaby(item))}</option>)}
    </select>
    {!visibleBabies.length && <span className={ui.hint}>{L("No baby record yet.", "এখনও শিশুর নথি নেই।")} <button type="button" onClick={() => openTask("baby")} className="font-semibold text-pro-primary underline underline-offset-4">{L("Open a baby record first", "আগে শিশুর নথি খুলুন")}</button></span>}
  </label>;
  const dateField = (label: string, allowFuture = false) => <DateField native={healthArea} name="date" label={label} defaultValue={today()}
    max={allowFuture ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(Date.now() + 365 * 86_400_000) : today()} required />;
  const formActions = (saveLabel: string, disabled = false) => <div className="flex flex-wrap items-center gap-3 border-t border-pro-border pt-4">
    <button type="submit" disabled={busy || disabled} className={`${ui.primary} max-sm:w-full`}>{busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : saveLabel}</button>
    <button type="button" onClick={() => openTask("home")} className={`${ui.secondary} max-sm:w-full`}>{L("Cancel", "বাতিল")}</button>
    <span className={ui.tag}>{L("Will stay in your account · will not be sent to anyone", "অ্যাকাউন্টে থাকবে · কাউকে পাঠানো হবে না")}</span>
  </div>;
  const formCard = `${ui.card} grid max-w-2xl gap-5`;
  const shellStage: LifeStage = afterBirth ? "after_birth" : stageNow?.stage === "pregnancy" ? "pregnancy" : "pre";
  const daysSinceBirth = latestBaby?.birth_date ? Math.max(0, Math.round((Date.parse(`${deviceDay}T12:00:00+06:00`) - Date.parse(`${latestBaby.birth_date.slice(0, 10)}T12:00:00+06:00`)) / 86_400_000)) : null;
  const dueDate = selectedPregnancy ? accountDueDate(selectedPregnancy) : null;
  const daysToDue = dueDate ? Math.round((Date.parse(dueDate) - Date.parse(deviceDay)) / 86_400_000) : null;
  const journeyReferenceWeek = afterBirth
    ? Math.min(41, Math.max(1, timelineJourney?.weeks ?? 40))
    : daysToDue !== null && daysToDue < 0 ? Math.min(41, 40 + Math.floor(-daysToDue / 7)) : null;
  const viewingBaby = Boolean(records?.babies.length) && (afterBirthView === "baby" || (afterBirthView === null && afterBirth && area === "journey"));
  const healthTaskDialog = healthArea && ["baby", "visit", "note", "pregnancy"].includes(task);
  const healthEntryCopy = task === "baby" || task === "visit" || task === "note" || task === "pregnancy" ? taskCopy[task] : null;
  const inWorkspace = task === "home" || task === "observation" || healthTaskDialog;
  const onBabyPage = task === "home" && area === "journey" && viewingBaby;
  const shownBabyId = records?.babies.some(item => item.id === babyViewId) ? babyViewId : records?.babies[0]?.id ?? "";
  const shownBaby = records?.babies.find(baby => baby.id === shownBabyId);
  const bornBabyHealth = Boolean(shownBaby?.birth_date) && (healthBabyStage === "born" || (healthBabyStage === null && afterBirth));
  const healthBabyAge = isBabyHealth && shownBaby?.birth_date
    ? Math.max(0, Math.round((Date.parse(deviceDay) - Date.parse(shownBaby.birth_date.slice(0, 10))) / 86400000)) : daysSinceBirth;
  function editDailyMetric(metric: DailyEditor, date = deviceDay) {
    if (task === "observation") openTask("home");
    setHealthSubject("mother");
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setDailyEntry(previous => ({ metric, date, request: (previous?.request ?? 0) + 1,
      trigger: trigger?.closest(".jr-health-trend-dialog") ? document.querySelector<HTMLElement>(".jr-health-trends-header button") : trigger }));
    if (area !== "history") changeArea("wellbeing");
    requestAnimationFrame(() => {
      const tracker = document.getElementById("jr-daily-tracker");
      if (tracker && !tracker.contains(document.activeElement)) tracker.focus();
    });
  }
  function openBabyHealthLog(log: LogKind) {
    if (!shownBaby?.birth_date || !shownBabyId) { openTask("baby"); return; }
    setHealthBabyStage("born");
    setHealthBabyTab("today");
    setBabyLogRequest(value => value + 1);
    setBabyLog(log);
    setHealthSubject("baby");
    changeArea("wellbeing");
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".jr-health-baby")?.focus());
  }
  function switchRecord(nextBabyId: string | null, log: LogKind | null = null) {
    if (savingRequest.current) { setMessage(L("Saving… please wait a moment.", "সংরক্ষণ হচ্ছে, একটু অপেক্ষা করুন।")); return; }
    if (task === "observation") openTask("home");
    setAfterBirthView(nextBabyId ? "baby" : "recovery");
    setBabyLog(log);
    if (nextBabyId) setBabyViewId(nextBabyId);
    changeArea(nextBabyId ? "journey" : "today");
  }
  const headerLanguage: HeaderLanguage = L.bn ? "bn" : "en";
  const headerNum = (value: number) => headerNumber(headerLanguage, value);
  const headerDate = (value: string) => new Intl.DateTimeFormat(L("en-GB", "bn-BD"), { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(value));
  const trimesterName = journey ? localizedTrimesterName(headerLanguage, journey.weeks) : "";
  const headerLede = shellStage === "pre"
    ? L("The time before pregnancy. Keep your own health here; once you add pregnancy dates this page changes by itself.", "গর্ভধারণের আগের সময়। নিজের স্বাস্থ্য রাখুন — গর্ভকালের তারিখ দিলে এই পাতা নিজে বদলে যাবে।")
    : shellStage === "after_birth"
      ? L(`${daysSinceBirth ?? 0} days since birth. Your recovery and your baby's day are kept on two separate lines.`, `শিশুর জন্মের পর ${bengaliNumber(daysSinceBirth ?? 0)} দিন। আপনার সেরে ওঠা আর শিশুর দিন — দুটো আলাদা রেখায়।`)
      : L("Your day at a glance. Your week is worked out every day from the date you wrote.", "আজকের দিনটা এক নজরে। সপ্তাহ আপনার লেখা তারিখ থেকে প্রতিদিন নিজে হিসাব হয়।");
  const headerMeta = !records ? null : shellStage === "pregnancy" && journey && daysToDue !== null ? <>
    <span><b className="font-semibold">{L(`Week ${headerNum(journey.weeks)} + ${headerNum(journey.days)} days`, `সপ্তাহ ${headerNum(journey.weeks)} + ${headerNum(journey.days)} দিন`)} · {trimesterName}</b> <span className="text-pro-muted">· {L("Jibonrekha", "জীবনরেখা")}</span></span>
    <span><b className="font-semibold">{daysToDue >= 0 ? L(`${headerNum(daysToDue)} days to go`, `আর ${headerNum(daysToDue)} দিন`) : L(`Date passed ${headerNum(-daysToDue)} days ago`, `তারিখ ${headerNum(-daysToDue)} দিন পেরিয়েছে`)}</b> <span className="text-pro-muted">· {L(`estimated date ${headerDate(journey.dueDate)} (as you wrote it)`, `সম্ভাব্য তারিখ ${headerDate(journey.dueDate)} (আপনার লেখা)`)}</span></span>
  </> : shellStage === "pregnancy" && dueDate && daysToDue !== null && daysToDue < 0 ? <>
    <span><b className="font-semibold">{L("Estimated date passed", "সম্ভাব্য তারিখ পেরিয়েছে")}</b> · {headerDate(dueDate)}</span>
  </> : shellStage === "after_birth" && latestBaby?.birth_date ? <>
    <span><b className="font-semibold">{L(`${headerNum(daysSinceBirth ?? 0)} days since birth`, `জন্মের পর ${headerNum(daysSinceBirth ?? 0)} দিন`)}</b> <span className="text-pro-muted">· {L(`born ${headerDate(latestBaby.birth_date)}`, `জন্ম ${headerDate(latestBaby.birth_date)}`)}</span></span>
    <span className="text-pro-muted">{L(`Today ${headerDate(`${deviceDay}T12:00:00+06:00`)}`, `আজ ${headerDate(`${deviceDay}T12:00:00+06:00`)}`)}</span>
  </> : <>
    <span><b className="font-semibold">{L("No date given", "তারিখ দেওয়া নেই")}</b> <span className="text-pro-muted">· {L("preparing", "প্রস্তুতির সময়")}</span></span>
    <span className="text-pro-muted">{L(`Today ${headerDate(`${deviceDay}T12:00:00+06:00`)}`, `আজ ${headerDate(`${deviceDay}T12:00:00+06:00`)}`)}</span>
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
  const rail = (() => {
    const steps = shellStage === "pre"
      ? [{ title: L("Today's information", "আজকের তথ্য"), hint: L("Sleep, steps, pulse, weight", "ঘুম, পদক্ষেপ, নাড়ি, ওজন"), state: "next" as const }, { title: L("Period or symptom note", "মাসিক বা উপসর্গ নোট"), hint: L("Stays in health notes", "স্বাস্থ্য নোটে থাকে") }, { title: L("Pregnancy dates", "গর্ভকালের তারিখ"), hint: L("If given, the page will change by itself", "দিলে পাতা নিজে বদলাবে") }]
      : shellStage === "after_birth"
        ? [{ title: L("Recovery note", "সেরে ওঠার নোট"), hint: L("Pain, bleeding, sleep", "ব্যথা, রক্তপাত, ঘুম"), state: "next" as const }, { title: L("Baby's log today", "শিশুর আজকের লগ"), hint: L("Feeding, sleep, diaper", "খাওয়ানো, ঘুম, ডায়াপার") }, { title: L("Follow-up visit", "ফলো-আপ ভিজিট"), hint: L("Arrange your questions", "প্রশ্ন সাজান") }]
        : [{ title: L("Today's blood pressure", "আজকের রক্তচাপ"), hint: latestBp ? L(`Last written · ${latestBp.value}`, `শেষ লেখা · ${latestBp.value}`) : L("Not written yet", "এখনও লেখা নেই"), state: latestBp && localDateIn(Date.parse(latestBp.at)) === deviceDay ? "done" as const : "next" as const }, { title: L("This week's topic", "এই সপ্তাহের বিষয়"), hint: (L.bn ? heroCare?.title : heroCare?.titleEn) ?? L("See in the care path", "যত্নের পথে দেখুন") }, { title: L("Sleep and steps", "ঘুম ও পদক্ষেপ"), hint: connectedWellbeing ? L("Comes from Google Health", "Google Health থেকে আসে") : L("Write it yourself", "নিজে লিখুন") }, { title: L("Preparing for birth", "প্রসবের প্রস্তুতি"), hint: L("In the care plan", "যত্নের পরিকল্পনায়") }, { title: L("Questions for the next visit", "পরের ভিজিটের প্রশ্ন"), hint: L("In the care plan", "যত্নের পরিকল্পনায়") }];
    const counts = <RailBlock title={L("Information you kept", "আপনার রাখা তথ্য")}>
      <RailRow label={L("Measurements", "মাপ")} value={L(`${num(activeObservations.length)}`, `${bengaliNumber(activeObservations.length)}টি`)} />
      <RailRow label={L("Notes", "নোট")} value={L(`${num(notesCount)}`, `${bengaliNumber(notesCount)}টি`)} />
      <RailRow label={L("Doctor visits", "ডাক্তার দেখানো")} value={L(`${num(records?.visits.length ?? 0)} times`, `${bengaliNumber(records?.visits.length ?? 0)} বার`)} />
    </RailBlock>;
    const notesToday = (records?.symptomNotes ?? []).filter((item) => localDateIn(Date.parse(item.occurred_at)) === deviceDay).length;
    if (area === "today") return <>
      <RailBlock title={L("So far today", "আজ এ পর্যন্ত")}>
        <RailRow label={L("Mood", "মন")} value={feelingEntry?.day === deviceDay ? feelingEntry.feeling
          : shellStage === "pregnancy" ? <Link href="/app/shusthota#checkin" aria-label={L("Write your feeling in Shusthota", "সুস্থতায় অনুভূতি লিখুন")} className={ui.link}>{L("Not said", "বলা হয়নি")}</Link>
          : L("Not said", "বলা হয়নি")} />
        <RailRow label={L("Wellbeing", "সুস্থতা")} value={todayProgress ? `${num(todayProgress.written)} / ${num(todayProgress.total)}` : "—"} />
        <RailRow label={L("Notes", "নোট")} value={L(`${num(notesToday)}`, `${bengaliNumber(notesToday)}টি`)} />
      </RailBlock>
      <RailBlock title={L("Your path this week", "এই সপ্তাহে আপনার পথ")}><RailSteps items={steps} /></RailBlock>
    </>;
    if (area === "journey") return <>{journey && !afterBirth && journey.weeks < 40 ? <RailBlock title={L("What is coming ahead", "সামনে কী আসছে")}>
      {([[journey.weeks + 1, L("New week begins", "নতুন সপ্তাহ শুরু")], [28, L("Third trimester begins", "তৃতীয় ত্রৈমাসিক শুরু")], [40, L("Estimated due date", "সম্ভাব্য প্রসবের তারিখ")]] as const).filter(([week]) => week > journey.weeks).map(([week, text]) => <RailRow key={text} label={<>{text}<small className="block text-pro-muted">{L(`Week ${num(week)}`, `সপ্তাহ ${bengaliNumber(week)}`)}</small></>} value={fmtDate(new Date(Date.parse(journey.dueDate) - (280 - week * 7) * 86_400_000).toISOString())} />)}
    </RailBlock> : null}{afterBirth
      ? <RailSoft title={L("Pregnancy memories", "গর্ভকালের স্মৃতি")}>{L("You can see educational pictures from previous weeks. Your record dates will not change.", "আগের সপ্তাহের শিক্ষামূলক ছবি দেখতে পারেন। আপনার নথির তারিখ বদলাবে না।")}</RailSoft>
      : <RailSoft title={L("The picture changes by itself", "চিত্র নিজে বদলায়")}>{L("Every day the week is calculated from your date, so nothing has to be written. Even if you look at another week, your date does not change.", "প্রতিদিন আপনার তারিখ থেকে সপ্তাহ হিসাব হয়, তাই কিছু লিখতে হয় না। অন্য সপ্তাহ দেখলেও আপনার তারিখ বদলায় না।")}</RailSoft>}
      <RailBlock title={L("Your journey", "আপনার যাত্রা")}>
        {joinedJourney && <RailRow label={L("Record started", "নথি শুরু")} value={L(`Week ${num(joinedJourney.weeks)}`, `সপ্তাহ ${bengaliNumber(joinedJourney.weeks)}`)} />}
        <RailRow label={L("Visits written by you", "নিজের লেখা ভিজিট")} value={num(maternalVisits.length)} />
        <RailRow label={L("Memories", "স্মৃতি")} value={<Link href="/app/shusthota" className={ui.link}>{L("Personal diary", "ব্যক্তিগত ডায়েরি")}</Link>} />
      </RailBlock>
    </>;
    if (area === "wellbeing") return <>
      <RailBlock title={L("How to read sources", "উৎস কীভাবে পড়বেন")}><RailRow label={L("Written by you", "আপনার লেখা")} value={<span className={ui.tag}>{L("Self entered", "নিজে লেখা")}</span>} /><RailRow label="Google Health" value={<span className={ui.tag}>{L("From device", "যন্ত্র থেকে")}</span>} /><RailRow label={L("Checked from Bujhi", "বুঝি থেকে যাচাই")} value={<span className={ui.tag}>{L("Report", "রিপোর্ট")}</span>} /><p className="mt-2 text-sm text-pro-muted">{L("If a value exists in two sources, both are kept — one does not erase the other.", "দুটো উৎসে মান থাকলে দুটোই রাখা হয় — একটি অন্যটিকে মোছে না।")}</p></RailBlock>
      <RailSoft title="Google Health">{connectedWellbeing ? googleConnectionLabel || L("Checking…", "পরীক্ষা হচ্ছে…") : L("Not configured", "এখন চালু নেই")}</RailSoft>
      <RailBlock title={L("Last 7 days", "শেষ ৭ দিন")}>
        <RailRow label={L("Days written in the daily log", "দৈনিক লগে লেখা দিন")} value={weekProgress?.written == null ? "—" : L(`${num(weekProgress.written)} / 7`, `${bengaliNumber(weekProgress.written)} / ৭`)} />
        <RailRow label={L("Days when something was skipped", "কিছু এড়ানো হয়েছে যে দিনগুলোতে")} value={weekProgress ? num(weekProgress.skipped) : "—"} />
      </RailBlock>
    </>;
    if (area === "history") return <>{counts}<RailSoft title={L("Wrote something wrong?", "ভুল লিখে ফেলেছেন?")}>{L("Tap the row, write the new value and reason. The previous value is not erased either — later it can be understood what changed.", "সারিতে চাপুন, নতুন মান আর কারণ লিখুন। আগের মানটাও মুছে যায় না — পরে বোঝা যায় কী বদলেছিল।")}</RailSoft></>;
    return <>
      <RailBlock title={L("How much is ready", "কতটা গোছানো হলো")}>
        <RailRow label={afterBirth ? L("Hospital preparation (before birth)", "হাসপাতালের প্রস্তুতি (জন্মের আগে)") : L("Going to hospital", "হাসপাতালে যাওয়া")} value={preparationProgress ? `${num(preparationProgress.settled)}/${num(preparationProgress.total)}` : "—"} />
        <RailRow label={afterBirth ? L("Bag (before birth)", "ব্যাগ (জন্মের আগে)") : L("Bag", "ব্যাগ")} value={preparationProgress ? `${num(preparationProgress.bag)}/${num(preparationProgress.bagTotal)}` : "—"} />
        <RailRow label={L("Questions for the doctor", "ডাক্তারকে প্রশ্ন")} value={L(`${num(visitQuestions.length)}`, `${bengaliNumber(visitQuestions.length)}টি`)} />
      </RailBlock>
      <RailSoft title={L("Printing and sending are different", "প্রিন্ট করা আর পাঠানো আলাদা")}>{L("What you print from here stays only in your hands. To show someone online, you have to go to Bondhon and give permission.", "এখান থেকে যা প্রিন্ট করেন, তা শুধু আপনার হাতে থাকে। কাউকে অনলাইনে দেখাতে চাইলে বন্ধনে গিয়ে অনুমতি দিতে হয়।")}</RailSoft>
    </>;
  })();

  const babyHistory = area === "history" && isBabyHealth;
  const babyRows = rowsFor(activeObservations, shownBabyId);
  const babyHistoryDate = shiftHealthDate(deviceDay, -babyHistoryOffset);
  const babyDayRows = babyHistory ? babyRows.filter(row => localDateIn(Date.parse(row.observed_at)) === babyHistoryDate) : [];
  const recordVisits = area !== "history" ? sortedVisits : isBabyHealth
    ? sortedVisits.filter(visit => visit.subject === "baby" && visit.baby_id === shownBabyId) : maternalVisits;
  const babyNotes = babyRows.filter(row => row.kind === "note");
  const recordsSwitch = <ViewSwitch label={L("History type", "ইতিহাসের ধরন")} value={recordsTab} onChange={setRecordsTab} options={[
                { value: "measures", label: L(`Measurements ${num(activeObservations.length)}`, `মাপ ${bengaliNumber(activeObservations.length)}`) },
                { value: "notes", label: L(`Notes ${num(notesCount)}`, `নোট ${bengaliNumber(notesCount)}`) },
                { value: "visits", label: L(`Visits ${num(recordVisits.length)}`, `ভিজিট ${bengaliNumber(recordVisits.length)}`) },
                { value: "profiles", label: L("Pregnancy and baby", "গর্ভকাল ও শিশু") },
              ]} />;
  const recordsBody = records ? <div className="jr-record-browser">
              {healthArea ? <div className="jr-health-record-tabs">{recordsSwitch}</div>
                : <details className="jr-record-tools" open={recordsTab !== "measures" ? true : undefined}>
                  <summary className="min-h-11 cursor-pointer text-pro-primary">{L("Notes, visits and profiles", "নোট, ভিজিট ও প্রোফাইল")}</summary>{recordsSwitch}
                </details>}

              {recordsTab === "measures" && <section className="grid gap-4" aria-label={L("Measurement history", "মাপের ইতিহাস")}>
                <div className="jr-history-filters">
                  <label className="jr-record-search"><RecordSearch size={20} aria-hidden="true" /><span className="sr-only">{L("Search", "খুঁজুন")}</span><input type="search" value={historyQuery} onChange={(event) => { setHistoryQuery(event.target.value); setHistoryLimit(pageSize); }} placeholder={L("Search: weight, blood pressure…", "খুঁজুন: ওজন, রক্তচাপ…")} className={ui.input} /></label></div><div className="jr-record-chips" role="group" aria-label={L("Whose record", "কার নথি")}>{([["both",L("All","সব")],["mother",L("Mother","মা")],["baby",L("Baby","শিশু")]] as const).map(([value,label]) => <button key={value} type="button" aria-pressed={historySubject === value && !historyBabyId} onClick={() => { setHistorySubject(value); setHistoryBabyId(""); setHistoryLimit(pageSize); }}>{label}</button>)}<details className="jr-record-advanced"><summary>{L("More choices", "আরও বাছাই")}</summary><div className="grid gap-3">
                  <label className={ui.field}><span className="sr-only">{L("Whose information", "কার তথ্য")}</span>
                    <select value={historyBabyId ? `baby:${historyBabyId}` : historySubject} onChange={(event) => {
                      const value = event.target.value;
                      setHistorySubject(value.startsWith("baby:") || value === "baby" ? "baby" : value === "mother" ? "mother" : "both");
                      setHistoryBabyId(value.startsWith("baby:") ? value.slice(5) : "");
                      setHistoryLimit(pageSize);
                    }} className={ui.input}>
                      <option value="both">{L("Mother and baby", "মা ও শিশু")}</option><option value="mother">{L("Mother only", "শুধু মা")}</option><option value="baby">{L("All babies", "সব শিশু")}</option>
                      {records.babies.map((baby) => <option key={baby.id} value={`baby:${baby.id}`}>{withDemoMark(baby.label, L.bn, isDemoBaby(baby))}</option>)}
                    </select>
                  </label>
                  <label className={ui.field}><span className="sr-only">{L("Measurement type", "মাপের ধরন")}</span>
                    <select value={historyKind} onChange={(event) => { setHistoryKind(event.target.value); setHistoryLimit(pageSize); }} className={ui.input}><option value="all">{L("All types", "সব ধরন")}</option>{[...new Set(activeObservations.map((item) => item.kind))].map((value) => <option key={value} value={value}>{recordKindLabel(value, L.bn)}</option>)}</select>
                  </label>
                  <label className={ui.field}><span className="sr-only">{L("Pregnancy", "গর্ভকাল")}</span>
                    <select value={historyPregnancyId} onChange={(event) => { setHistoryPregnancyId(event.target.value); setHistoryLimit(pageSize); }} className={ui.input}><option value="">{L("All pregnancies", "সব গর্ভকাল")}</option>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{pregLabel(item)}</option>)}</select>
                  </label>
                  <label className={ui.field}><span className="sr-only">{L("Sorting", "সাজানো")}</span>
                    <select value={historyOrder} onChange={event => { setHistoryOrder(event.target.value === "old" ? "old" : "new"); setHistoryLimit(pageSize); }} className={ui.input}>
                      <option value="new">{L("Newest first", "নতুন আগে")}</option><option value="old">{L("Oldest first", "পুরোনো আগে")}</option>
                    </select>
                  </label></div></details></div>
                <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                  <p role="status">{L(`${num(visible.length)} records`, `${bengaliNumber(visible.length)}টি রেকর্ড`)} · {historyOrder === "old" ? L("Oldest first", "পুরোনো আগে") : L("Newest first", "নতুন আগে")}<span className="sr-only"> · {L(`${num(shown.length)} shown`, `${bengaliNumber(shown.length)}টি দেখানো হচ্ছে`)}</span></p>
                  {hasHistoryFilters && visible.length > 0 && <button type="button" onClick={clearHistoryFilters} className={ui.link}>{L("Clear choices", "বাছাই মুছুন")}</button>}
                </div>
                {visible.length === 0 && <div className="grid justify-items-center gap-3 rounded-card border border-dashed border-pro-control-border px-4 py-9 text-center">
                  <div><b>{L("No measurement matched this choice.", "এই বাছাইয়ে কোনো মাপ মেলেনি।")}</b><p className="text-pro-muted">{L("Search with another word or clear the choices.", "অন্য শব্দে খুঁজুন বা বাছাই মুছে দিন।")}</p></div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={clearHistoryFilters} className={`${ui.secondary} ${ui.small}`}>{L("Clear choices", "বাছাই মুছুন")}</button>
                    <button type="button" onClick={addForMother} className={`${ui.primary} ${ui.small}`}>{L("Add a measurement", "মাপ যোগ করুন")}</button>
                  </div>
                </div>}
                <ul>
                  {shown.map((item) => {
                    const day = fmtDay(item.observed_at);
                    const previous = historyFor(item.id);
                    const title = item.kind === "glucose" ? L("Glucose", "গ্লুকোজ") : recordKindLabel(item.kind, L.bn);
                    const child = item.subject === "baby" ? records.babies.find(baby => baby.id === item.baby_id) : undefined;
                    const pregnancy = records.pregnancies.find(record => record.id === (child?.pregnancy_id ?? item.pregnancy_id));
                    const source = accountSourceLabel(item, L.bn);
                    const itemGlucoseContext = glucoseContextOf(item);
                    return <li key={item.id}>
                        <button type="button" aria-haspopup="dialog" className="jr-history-row w-full text-left focus-visible:outline-3 focus-visible:outline-pro-focus" onClick={event => {
                          detailTrigger.current = event.currentTarget;
                          setError("");
                          setDetailId(item.id);
                          setCorrectingId(item.id);
                          requestAnimationFrame(() => historyDialog.current?.showModal());
                        }}>
                          <span className="jr-record-person">{child ? <span className="jr-record-child">{child.label}</span> : subjectMark(item.subject, L.bn)}</span>
                          <span className="jr-record-summary"><strong>{title}</strong><small>{new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en-GB", {day:"numeric",month:"long",timeZone:"Asia/Dhaka"}).format(new Date(item.observed_at))}{glucoseContextSuffix(item, L.bn)}</small>{!historyPregnancyId && pregnancy && <span className="sr-only"> · {pregnancy.label}</span>}</span>
                          <span className="jr-record-value"><strong>{L.bn ? item.value.replace(/\d/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]) : item.value} {item.unit}</strong><span data-source={item.source} data-verification={item.verification} className={provenanceClass(item)}>{item.source === "document_extracted" ? <RecordFile size={12} aria-hidden="true" /> : <RecordEdit size={12} aria-hidden="true" />}{item.source === "self_reported" ? L("Self entered", "নিজে লেখা") : item.source === "document_extracted" && item.verification === "user_verified" ? L("From Bujhi", "বুঝি থেকে") : accountSourceLabel(item, L.bn)}<span className="sr-only"> · {accountSourceLabel(item, L.bn)}</span></span></span>
                        </button>
                        {detailId === item.id && <dialog ref={historyDialog} aria-labelledby="jr-history-detail"
                          className="jr-history-dialog" onCancel={event => {
                            if (busy) { event.preventDefault(); return; }
                            if (formDirty(event.currentTarget)) { event.preventDefault(); setPendingDiscard({ run: () => historyDialog.current?.close() }); }
                          }} onClose={() => { setDetailId(null); setCorrectingId(null); setCorrectionReview(null); detailTrigger.current?.focus(); }}>
                        <div className="grid gap-4">
                          <button type="button" disabled={busy} className={`${ui.link} w-fit`} onClick={() => historyDialog.current?.close()}>✕ {L("Close", "বন্ধ")}</button>
                          <h2 id="jr-history-detail">{title}</h2>
                          <div className="flex flex-wrap items-center gap-2">{subjectMark(item.subject, L.bn)} <span className="[overflow-wrap:anywhere]">{child?.label ?? pregnancy?.label}</span></div>
                          <dl className="jr-history-detail">
                            <div><dt>{L("Value", "মান")}</dt><dd className="font-semibold">{item.value} {unitLabel(item.unit, L.bn)}</dd></div>
                            {itemGlucoseContext && <div><dt>{L("When measured", "কখন মাপা")}</dt><dd>{glucoseContextLabel(itemGlucoseContext, L.bn)}</dd></div>}
                            <div><dt>{L("Observation date", "পর্যবেক্ষণের তারিখ")}</dt><dd>{day}</dd></div>
                            <div><dt>{L("Source and checking", "উৎস ও যাচাই")}</dt><dd>{source}</dd></div>
                          </dl>
                          <section aria-labelledby="jr-history-versions">
                            <h3 id="jr-history-versions" className="mb-2 font-semibold">{L("Versions", "সংস্করণ")}</h3>
                            <ol className="jr-history-visits">
                              <li>
                                <p className="text-sm text-pro-muted">{L("Current", "বর্তমান")} · {fmtDate(item.observed_at)}</p>
                                <strong>{item.value} {unitLabel(item.unit, L.bn)}{glucoseContextSuffix(item, L.bn)}</strong>
                                {previous[0] && <p className="text-sm text-pro-muted">{L("Reason:", "কারণ:")} {previous[0].reason}</p>}
                              </li>
                              {previous.map(({ record }, index) => <li key={record.id}>
                                <p className="text-sm text-pro-muted">{L("Previous", "আগের")} · {fmtDate(record.observed_at)}</p>
                                <strong>{record.value} {record.unit}{glucoseContextSuffix(record, L.bn)}</strong>
                                {previous[index + 1] && <p className="text-sm text-pro-muted">{L("Reason:", "কারণ:")} {previous[index + 1].reason}</p>}
                              </li>)}
                            </ol>
                          </section>
                          {error && <div ref={errorFocus} tabIndex={-1} role="alert" className="rounded-field bg-pro-danger-soft p-3 text-pro-danger">{error}</div>}
                          <div className="flex flex-wrap items-center gap-3">
                          <button type="button" disabled={busy} className={`${ui.link} w-fit`} onClick={() => setPendingObservationDelete({
                            id: item.id, subject: item.subject,
                            label: `${title} · ${item.value} ${unitLabel(item.unit, L.bn)}${glucoseContextSuffix(item, L.bn)}`,
                            pair: Boolean(item.bp_pair_id) || ((item.kind === "systolic_blood_pressure" || item.kind === "diastolic_blood_pressure") &&
                              activeObservations.some(other => other.id !== item.id && other.observed_at === item.observed_at &&
                                other.kind === (item.kind === "systolic_blood_pressure" ? "diastolic_blood_pressure" : "systolic_blood_pressure"))),
                          })}>{L("Delete", "মুছে ফেলুন")}<span className="sr-only"> · {title} {item.value} {item.unit ?? ""}</span></button>
                          <ReadAloudButton compact language={L.bn ? "bn" : "en"} label={L("Read aloud", "পড়ে শোনান")} text={L(`${fmtDate(item.observed_at)}. ${recordKindLabel(item.kind, L.bn)}${glucoseContextSuffix(item, L.bn)}: ${item.value} ${item.unit ?? ""}. ${accountSourceLabel(item, L.bn)}`, `${formatBnDate(item.observed_at)}। ${recordKindLabel(item.kind, L.bn)}${glucoseContextSuffix(item, L.bn)}: ${item.value} ${item.unit ?? ""}। ${accountSourceLabel(item, L.bn)}`)} />
                          </div>
                        {item.id === correctingId && <form
                          hidden={Boolean(correctionReview)}
                          className="grid gap-4 border-t border-pro-border pt-4 sm:grid-cols-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const data = new FormData(form);
                            setError("");
                            const correctedValue = item.kind === "note" ? String(data.get("value")) : toLatinDigits(data.get("value")).trim();
                            const correctedUnit = item.kind === "note" ? null : String(data.get("unit"));
                            if (item.kind !== "note" && implausible(item.kind, correctedValue, correctedUnit)) {
                              setError(L("That value looks mistyped. Check it and try again — nothing was saved.", "মানটি ভুল লেখা মনে হচ্ছে। দেখে আবার চেষ্টা করুন — কিছু সংরক্ষণ হয়নি।"));
                              return;
                            }
                            setCorrectionReview({ form, value: correctedValue, unit: correctedUnit, reason: String(data.get("reason")) });
                            requestAnimationFrame(() => correctionHeading.current?.focus());
                          }}
                        >
                          <h3 className="sm:col-span-2">{L("Correct it", "সংশোধন করুন")}</h3>
                          <label className={ui.field}>{L("New value", "নতুন মান")}<input name="value" defaultValue={item.value} required maxLength={2000} pattern={item.kind === "note" ? undefined : "[0-9০-৯]{1,9}([.।][0-9০-৯]{1,6})?"} title={L("Numbers only — Bangla digits are fine", "শুধু সংখ্যা — বাংলা সংখ্যাও চলবে")} className={ui.input} /></label>
                          {item.kind !== "note" && <label className={ui.field}>{L("Unit", "একক")}<select name="unit" defaultValue={item.unit ?? ""} className={ui.input}>{(unitOptions[item.kind] ?? [item.unit ?? ""]).map((value) => <option key={value} value={value}>{unitLabel(value, L.bn)}</option>)}</select></label>}
                          <label className={`${ui.field} sm:col-span-2`}>{L("Reason for correction", "সংশোধনের কারণ")}<span className={ui.hint}>{L("For example: I wrote the wrong number", "যেমন: ভুল সংখ্যা লিখেছিলাম")}</span><textarea name="reason" required rows={2} maxLength={500} className={ui.input} /></label>
                          <p className="text-sm text-pro-muted sm:col-span-2">{L("The previous value will stay in history, it will not be erased. If you correct a report value, the new value will stay as written by you.", "আগের মান ইতিহাসে থাকবে, মুছে যাবে না। রিপোর্টের মান সংশোধন করলে নতুন মান আপনার নিজের লেখা হিসেবে থাকবে।")}{itemGlucoseContext ? ` ${L("The glucose timing stays with the corrected value.", "গ্লুকোজ কখন মাপা হয়েছিল, তা সংশোধিত মানের সঙ্গেও থাকবে।")}` : ""}</p>
                          <button type="submit" className={`${ui.primary} w-fit max-sm:w-full`}>{L("Review it →", "দেখে নিন →")}</button>
                        </form>}
                        {correctionReview && <section className="grid gap-3 rounded-card bg-pro-surface p-4" aria-labelledby="jr-correction-review">
                          <h3 id="jr-correction-review" ref={correctionHeading} tabIndex={-1}>{L("Look before saving", "সংরক্ষণের আগে দেখুন")}</h3>
                          <p className="[overflow-wrap:anywhere]">{L("New value:", "নতুন মান:")} <strong>{correctionReview.value} {unitLabel(correctionReview.unit, L.bn)}</strong></p>
                          <p className="text-sm text-pro-muted">{child?.label ?? pregnancy?.label ?? (item.subject === "mother" ? L("Mother", "মা") : L("Baby", "শিশু"))} · {day} · {L("previous value:", "আগের মান:")} {item.value} {unitLabel(item.unit, L.bn)}</p>
                          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{L("Reason:", "কারণ:")} {correctionReview.reason}</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busy} className={ui.primary} onClick={() => {
                              const { form, value, unit, reason } = correctionReview;
                              void save({ type: "correction", record: { subject: item.subject, observationId: item.id, value, unit, reason } }, form, L("Correction", "সংশোধন"), "measures");
                            }}>{busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : L("Save correction", "সংশোধন সংরক্ষণ করুন")}</button>
                            <button type="button" disabled={busy} className={ui.secondary} onClick={() => {
                              const form = correctionReview.form;
                              setCorrectionReview(null);
                              setError("");
                              requestAnimationFrame(() => form.querySelector("input")?.focus());
                            }}>{L("Go back to change it", "বদলাতে ফিরে যান")}</button>
                          </div>
                        </section>}
                        </div></dialog>}
                      </li>
                  })}
                </ul>
                <div className="flex flex-wrap justify-center gap-3">
                  {visible.length > shown.length && <button type="button" onClick={() => setHistoryLimit((value) => value + pageSize)} className={ui.secondary}>{L(`See ${num(Math.min(pageSize, visible.length - shown.length))} more`, `আরও ${bengaliNumber(Math.min(pageSize, visible.length - shown.length))}টি দেখুন`)}</button>}
                </div>
              </section>}

              {recordsTab === "notes" && babyHistory && <section aria-label={L("Baby notes", "শিশুর নোট")}>
                {babyNotes.length ? <ul>{babyNotes.map(row => <li key={row.id}>{row.value} · {fmtDate(row.observed_at)}</li>)}</ul>
                  : <p>{L("No notes for this baby yet.", "এই শিশুর নথিতে এখনও নোট নেই।")}</p>}
                <button type="button" className={ui.secondary} onClick={() => {
                  if (!shownBabyId) { openTask("baby"); return; }
                  addForBaby(shownBabyId); setKind("note"); setUnit("");
                }}>{L("Write a baby note", "শিশুর নোট লিখুন")}</button>
              </section>}
              {recordsTab === "notes" && !babyHistory && <section className="grid gap-5" aria-label={L("Note history", "নোটের ইতিহাস")}>
                {composer ? <form className="jr-note-composer grid gap-4 rounded-card bg-pro-surface p-4" aria-label={L("New note", "নতুন নোট")}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const text = String(new FormData(form).get("text") ?? "").trim();
                    if (!text) return;
                    const when = new Date().toISOString();
                    const pregnancy = selectedPregnancy?.id ?? null;
                    void (composer === "cond"
                      ? save({ type: "condition", record: { pregnancyId: pregnancy, label: text, documentedAt: when, sourceNote: null } }, form, L("Condition written by you", "আপনার লেখা অবস্থা"), "notes", { keepView: true })
                      : save({ type: "symptom_note", record: { pregnancyId: pregnancy, note: composer === "feel" ? L(`Feeling: ${text}`, `মনের অবস্থা: ${text}`) : text, occurredAt: when } }, form, L("Note", "নোট"), "notes", { keepView: true })).then((saved) => { if (saved) closeComposer(); });
                  }}>
                  <b>{L("New note", "নতুন নোট")}</b>
                  <div className="grid gap-1.5"><span className="font-semibold">{L("What are you writing about?", "কী নিয়ে লিখছেন?")}</span>
                    <div className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-pill bg-pro-surface-2 p-1" role="group" aria-label={L("Note type", "নোটের ধরন")}>{([["sym", L("How your body feels", "শরীরে কেমন লাগছে")], ["feel", L("Mood", "মনের অবস্থা")], ["cond", L("Past or ongoing illness", "আগের বা চলমান অসুখ")]] as const).map(([kind, text]) => <button key={kind} type="button" aria-pressed={composer === kind} onClick={() => setComposer(kind)}
                      className={`min-h-11 rounded-pill px-4 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${composer === kind ? "bg-pro-elevated text-pro-text shadow-sm" : "text-pro-muted"}`}>{text}</button>)}</div>
                  </div>
                  <label className={ui.field}>{composer === "cond" ? L("Illness name and since when", "অসুখের নাম ও কবে থেকে") : L("Write in your own words", "নিজের ভাষায় লিখুন")}
                    <span className={ui.hint}>{composer === "sym" ? L("For example: lower back pain in the evening, less when lying on the left side", "যেমন: সন্ধ্যায় কোমরে ব্যথা, বাঁ কাতে শুলে কমে") : composer === "feel" ? L("Only you will see it. If you wish, it can also be written in the Shusthota diary.", "শুধু আপনি দেখবেন। চাইলে সুস্থতার ডায়েরিতেও লেখা যায়।") : L("For example: thyroid, taking medicine since 2024 — this is not a diagnosis, it is your note", "যেমন: থাইরয়েড, ২০২৪ থেকে ওষুধ খাচ্ছি — এটা রোগনির্ণয় নয়, আপনার নোট")}</span>
                    <textarea ref={composerInput} name="text" required maxLength={composer === "cond" ? 300 : 2000} value={composerText} onChange={event => setComposerText(event.target.value)} className={`${ui.input} min-h-24`} />
                  </label>
                  {composer !== "cond" && <VoiceDictationButton compact language={L.bn ? "bn" : "en"} value={composerText}
                    maxLength={2000} onChange={setComposerText} focusTargetRef={composerInput} disabled={busy} />}
                  <div className="flex flex-wrap items-center gap-3"><button type="submit" disabled={busy} className={`${ui.primary} ${ui.small}`}>{busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : L("Keep note", "নোট রাখুন")}</button><button type="button" disabled={busy} onClick={() => { closeComposer(); requestAnimationFrame(() => composerButton.current?.focus()); }} className={ui.link}>{L("Cancel", "বাতিল")}</button>
                    <button type="button" disabled={busy} onClick={openDatedNote} className={`${ui.link} text-sm`}>{L("Write with a different date or stage", "তারিখ বা গর্ভকাল বদলে লিখুন")}</button></div>
                </form> : <div className="flex flex-wrap items-center gap-3"><button ref={composerButton} type="button" onClick={() => { if (healthArea) { openNote(); return; } setComposer("sym"); requestAnimationFrame(() => composerInput.current?.focus()); }} className={`${ui.primary} ${ui.small}`}><PenLine className="size-4" aria-hidden="true" />{L("Write a new note", "নতুন নোট লিখুন")}</button><span className="text-sm text-pro-muted">{L("How your body feels, your mood, past illness — useful when you talk to a doctor.", "শরীরে কী হচ্ছে, মন কেমন, আগের অসুখ — ডাক্তারকে বলার সময় কাজে লাগবে।")}</span></div>}
                <div className="grid gap-5 lg:grid-cols-2">
                  <section className="grid content-start gap-2" aria-labelledby="symptom-list-title">
                    <h2 id="symptom-list-title" className="text-lg font-semibold">{L("Symptoms and feelings", "উপসর্গ ও অনুভূতি")}</h2>
                    {records.symptomNotes.length ? <ul>{[...records.symptomNotes].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).map((item) => <li key={item.id} className="jr-history-list-item">
                      <p className="[overflow-wrap:anywhere]">{item.note}</p>
                      <p className="text-sm text-pro-muted">{fmtDate(item.occurred_at)} · {L("written by you", "আপনার লেখা")}</p>
                      <button type="button" className={`${ui.link} w-fit`} onClick={() => setPendingNoteDelete({ id: item.id, note: item.note })}>{L("Delete note", "নোট মুছে ফেলুন")}<span className="sr-only"> · {item.note}</span></button>
                    </li>)}</ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">{L("No symptom notes yet.", "এখনও উপসর্গের নোট নেই।")}</p>}
                  </section>
                  <section className="grid content-start gap-2" aria-labelledby="condition-list-title">
                    <h2 id="condition-list-title" className="text-lg font-semibold">{L("Conditions you noted", "নিজের লক্ষ্য করা অবস্থা")}</h2>
                    {records.conditions.length ? <ul>{[...records.conditions].sort((a, b) => b.documented_at.localeCompare(a.documented_at)).map((item) => <li key={item.id} className="jr-history-list-item">
                      <p className="font-semibold [overflow-wrap:anywhere]">{item.label}</p>
                      <p className="text-sm text-pro-muted">{fmtDate(item.documented_at)} · {L("written by you · not a confirmed diagnosis", "আপনার লেখা · নিশ্চিত রোগনির্ণয় নয়")}</p>
                      {item.source_note && <p className="text-sm [overflow-wrap:anywhere]">{L("Source note:", "উৎসের নোট:")} {item.source_note}</p>}
                    </li>)}</ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">{L("Nothing written yet.", "এখনও কিছু লেখা নেই।")}</p>}
                  </section>
                </div>
              </section>}

              <ConfirmDialog
                open={pendingNoteDelete !== null}
                busy={deletingNote}
                title={L("Delete this note?", "এই নোটটি মুছে ফেলবেন?")}
                body={L("This cannot be undone.", "ফেরানো যাবে না।")}
                confirmLabel={deletingNote ? L("Deleting…", "মুছে ফেলা হচ্ছে…") : L("Delete note", "নোট মুছে ফেলুন")}
                cancelLabel={L("Keep it", "রেখে দিন")}
                onClose={() => setPendingNoteDelete(null)}
                onConfirm={async () => {
                  if (!pendingNoteDelete) return;
                  setDeletingNote(true);
                  try {
                    const response = await fetch("/api/jibonrekha", { method: "DELETE", credentials: "same-origin",
                      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pendingNoteDelete.id }) });
                    if (response.ok) { setPendingNoteDelete(null); await load(); }
                    else { setError(L("The note could not be deleted. Try again.", "নোটটি মোছা যায়নি। আবার চেষ্টা করুন।")); }
                  } catch { setError(L("The note could not be deleted. Try again.", "নোটটি মোছা যায়নি। আবার চেষ্টা করুন।")); }
                  finally { setDeletingNote(false); }
                }}
              />
              <ConfirmDialog
                open={pendingObservationDelete !== null}
                busy={deletingObservation}
                title={L("Delete this entry?", "এই তথ্যটি মুছে ফেলবেন?")}
                body={`${pendingObservationDelete?.label ?? ""} — ${pendingObservationDelete?.pair
                  ? L("This is one of the two blood-pressure numbers; only this number will be deleted, the other will stay. This cannot be undone.",
                      "এটি রক্তচাপের দুটি সংখ্যার একটি; শুধু এই সংখ্যাটিই মুছে যাবে, অন্যটি থেকে যাবে। ফেরানো যাবে না।")
                  : L("This cannot be undone.", "ফেরানো যাবে না।")}`}
                confirmLabel={deletingObservation ? L("Deleting…", "মুছে ফেলা হচ্ছে…") : L("Delete", "মুছে ফেলুন")}
                cancelLabel={L("Keep it", "রেখে দিন")}
                onClose={() => setPendingObservationDelete(null)}
                onConfirm={async () => {
                  if (!pendingObservationDelete) return;
                  setDeletingObservation(true);
                  const result = await deleteObservation(pendingObservationDelete.subject, pendingObservationDelete.id);
                  setDeletingObservation(false);
                  if (result.ok) {
                    setPendingObservationDelete(null);
                    historyDialog.current?.close();
                    await load();
                    setMessage(L("The entry was deleted from your account.", "তথ্যটি আপনার অ্যাকাউন্ট থেকে মুছে ফেলা হয়েছে।"));
                  } else {
                    setPendingObservationDelete(null);
                    setError(observationDeleteError(result.reason, L.bn));
                    requestAnimationFrame(() => errorFocus.current?.focus());
                  }
                }}
              />
              {recordsTab === "visits" && <section className="grid gap-4" aria-label={L("Visit history", "ভিজিটের ইতিহাস")}>
                <div className="flex flex-wrap gap-3"><button type="button" onClick={() => babyHistory ? (shownBabyId ? openBabyVisit(shownBabyId) : openTask("baby")) : openMaternalVisit()} className={`${ui.secondary} ${ui.small}`}><CalendarPlus className="size-4" aria-hidden="true" />{L("Write a new visit", "নতুন ভিজিট লিখুন")}</button></div>
                {recordVisits.length ? <ol className="jr-history-visits">{recordVisits.map((item) => <li key={item.id}>
                  <p className="text-sm text-pro-muted">{fmtDate(item.occurred_at)} · {item.subject === "baby" ? records.babies.find(baby => baby.id === item.baby_id)?.label ?? L("Baby", "শিশু") : L("Mother", "মা")}</p>
                  <strong className="[overflow-wrap:anywhere]">{item.place_note || L("Place not written", "স্থান লেখা নেই")}</strong>
                  {item.note && <p className="[overflow-wrap:anywhere]">{item.note}</p>}
                  <p className={ui.tag}>{localDateIn(Date.parse(item.occurred_at)) > deviceDay ? L("Planned visit · your note · booking or provider reply not confirmed", "পরিকল্পিত ভিজিট · আপনার লেখা · বুকিং বা সেবাদাতার উত্তর নিশ্চিত নয়") : L("Your note · booking or provider reply not confirmed", "আপনার লেখা · বুকিং বা সেবাদাতার উত্তর নিশ্চিত নয়")}</p>
                </li>)}</ol> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">{L("No visit written in this account yet.", "এই অ্যাকাউন্টে এখনও ভিজিট লেখা নেই।")}</p>}
              </section>}

              {recordsTab === "profiles" && <section className={`grid gap-5 sm:grid-cols-2 ${healthArea ? "jr-health-profiles" : ""}`} aria-label={L("Pregnancy and baby records", "গর্ভকাল ও শিশুর নথি")}>
                <div className="grid content-start gap-2">
                  <h2 className="text-lg font-semibold">{L("Pregnancy", "গর্ভকাল")}</h2>
                  {records.pregnancies.length ? <ul className="grid gap-2">{records.pregnancies.map((item) => <li key={item.id} className="jr-history-list-item"><p className="font-semibold [overflow-wrap:anywhere]">{pregLabel(item, false)} {demoChip(isDemoPregnancy(item))}</p>{item.estimated_due_date && <p className="text-sm text-pro-muted">{L("Written estimated date:", "লেখা সম্ভাব্য তারিখ:")} {fmtDate(item.estimated_due_date)}</p>}<button type="button" onClick={() => editRecord("pregnancy", item.id)} className={`${ui.link} w-fit`}>{L("Change", "বদলান")}<span className="sr-only"> · {item.label}</span></button></li>)}</ul> : <p className="text-pro-muted">{L("No pregnancy record yet.", "এখনও কোনো গর্ভকালের নথি নেই।")}</p>}
                  <button type="button" onClick={() => openTask("pregnancy")} className={`${ui.secondary} ${ui.small} w-fit`}><Plus className="size-4" aria-hidden="true" />{L("Add pregnancy", "গর্ভকাল যোগ করুন")}</button>
                </div>
                <div className="grid content-start gap-2">
                  <h2 className="text-lg font-semibold">{L("Baby", "শিশু")}</h2>
                  {records.babies.length ? <ul className="grid gap-2">{records.babies.map((item) => <li key={item.id} className="jr-history-list-item"><p className="font-semibold [overflow-wrap:anywhere]">{item.label} {demoChip(isDemoBaby(item))}</p>{item.birth_date && <p className="text-sm text-pro-muted">{L("Born:", "জন্ম:")} {fmtDate(item.birth_date)}</p>}<div className="flex flex-wrap gap-x-4"><button type="button" onClick={() => editRecord("baby", item.id)} className={`${ui.link} w-fit`}>{L("Change", "বদলান")}<span className="sr-only"> · {item.label}</span></button><button type="button" onClick={() => addForBaby(item.id)} className={`${ui.link} w-fit`}><Plus className="size-4" aria-hidden="true" />{L("Add a measurement", "মাপ যোগ করুন")}<span className="sr-only"> · {item.label}</span></button></div></li>)}</ul> : <p className="text-pro-muted">{L("No baby record yet.", "এখনও কোনো শিশুর নথি নেই।")}</p>}
                  <button type="button" onClick={() => openTask("baby")} className={`${ui.secondary} ${ui.small} w-fit`}><Plus className="size-4" aria-hidden="true" />{L("Add a baby record", "শিশুর নথি যোগ করুন")}</button>
                </div>
              </section>}
    {!healthArea && <div className="jr-record-actions flex flex-wrap gap-2"><button type="button" onClick={() => openTask("share")} className={`${ui.secondary} ${ui.small}`}>{L("Choose and print", "বাছাই করে প্রিন্ট")}</button><button type="button" onClick={() => setRecordsTab("profiles")} className={`${ui.secondary} ${ui.small}`}>{L("Pregnancy and baby profiles", "গর্ভকাল ও শিশু প্রোফাইল")}</button></div>}
  </div> : null;

  const overdueWithoutBirth = Boolean(stageNow?.dueDatePassedWithoutBirthRecord);
  const pregnancyDetails = <details className="jr-week-card jr-fold" open={overdueWithoutBirth || undefined}>
    <summary><span><h2 id="jr-pregnancy-details-title">{L("Pregnancy and birth details", "গর্ভকাল ও জন্মের তথ্য")}</h2>
      {dueDate && <small>{afterBirth ? L("Written estimated date (before birth)", "লেখা সম্ভাব্য তারিখ (জন্মের আগে)") : L("Due date", "সম্ভাব্য তারিখ")} · {new Intl.DateTimeFormat(L("en-GB", "bn-BD"), { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(`${dueDate.slice(0, 10)}T12:00:00+06:00`))}</small>}</span></summary>
    <div className="grid gap-2">{headerMeta}{headerNotice}
      <button type="button" onClick={() => openTask("baby")} className={`${ui.secondary} ${ui.small} w-fit`}>+ {L("Add a baby record", "শিশুর নথি যোগ করুন")}</button></div>
  </details>;
  const togetherDetails = <details className="jr-week-card jr-fold">
    <summary><span><h2 id="together-title">{L("This week, together", "এই সপ্তাহ, একসাথে")}</h2>
      <small>{upcomingVisit ? <>{L("Next recorded visit", "পরের লেখা ভিজিট")} · {new Intl.DateTimeFormat(L("en-BD", "bn-BD"), { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(upcomingVisit.occurred_at))}</> : L("No upcoming visit recorded", "পরের ভিজিট লেখা নেই")}</small></span></summary>
    <ul className="jr-plain-list">
      {journey && <li className="jr-plain-row">
        <small className="text-pro-muted">{L(`Week ${num(journey.weeks)}`, `সপ্তাহ ${bengaliNumber(journey.weeks)}`)}</small>
        <span><b>{L("This week's care and development", "এই সপ্তাহের যত্ন ও বিকাশ")}</b><small className="block text-pro-muted">{L("Tests and discussions that usually happen · with sources", "সাধারণত যে পরীক্ষা ও আলোচনা হয় · উৎসসহ")}</small></span>
        <button type="button" onClick={() => changeArea("journey")} className={`${ui.secondary} ${ui.small}`} aria-label={L("See this week's care and development", "এই সপ্তাহের যত্ন ও বিকাশ দেখুন")}>{L("See", "দেখুন")}</button>
      </li>}
      <li className="jr-plain-row">
        <small className="text-pro-muted">{L("Visits", "ভিজিট")}</small>
        <span>
          <b>{upcomingVisit ? L("Next recorded visit", "পরের লেখা ভিজিট") : L("No upcoming visit recorded", "পরের ভিজিট লেখা নেই")}</b>
          {upcomingVisit && <time className="block text-pro-muted" dateTime={upcomingVisit.occurred_at}>{new Intl.DateTimeFormat(L("en-BD", "bn-BD"), { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(upcomingVisit.occurred_at))}</time>}
          {!upcomingVisit && recentVisit && <small className="block text-pro-muted">{L("Last recorded visit", "সর্বশেষ লেখা ভিজিট")} · <time dateTime={recentVisit.occurred_at}>{new Intl.DateTimeFormat(L("en-BD", "bn-BD"), { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(recentVisit.occurred_at))}</time></small>}
        </span>
        <button type="button" onClick={() => openPreparation("pack")} className={`${ui.secondary} ${ui.small}`}>{L("Prepare visit summary", "ভিজিটের সারাংশ তৈরি করুন")}</button>
      </li>
    </ul>
  </details>;
  // Important information only, prominent at the top under the week header:
  // pregnancy/birth details and this week together, before the daily cards.
  const importantInfo = shellStage === "pregnancy" && <div className="jr-important-info">{pregnancyDetails}{togetherDetails}</div>;
  function revealHealthCard(card: "google-health" | "smartwatch" | "phone-sync", connect = false) {
    if (savingRequest.current) { setMessage(L("Saving… please wait a moment.", "সংরক্ষণ হচ্ছে, একটু অপেক্ষা করুন।")); return; }
    if (task === "observation") setTask("home");
    setShowConnections(true);
    setArea("wellbeing");
    const url = new URL(window.location.href);
    url.searchParams.set("area", "wellbeing");
    url.searchParams.set("view", "connections");
    url.hash = card;
    if (window.location.href !== url.href) window.history.pushState(null, "", url);
    if (card === "phone-sync") {
      setGooglePermissionRequest(0);
      setGoogleFocusRequest(0);
      setWatchFocusRequest(0);
      setPhoneFocusRequest(value => value + 1);
    } else if (card === "smartwatch") {
      setGooglePermissionRequest(0);
      setGoogleFocusRequest(0);
      setWatchFocusRequest(value => value + 1);
    } else {
      setWatchFocusRequest(0);
      if (connect && connectedWellbeing) setGooglePermissionRequest(value => value + 1);
      else {
        setGooglePermissionRequest(0);
        setGoogleFocusRequest(value => value + 1);
      }
    }
  }

  const reconnectGoogle = () => revealHealthCard("google-health", true);
  const googleDisconnected = ["যুক্ত নয়", "Not connected", "Reconnect required", "আবার সংযোগ প্রয়োজন"].includes(googleConnectionLabel);
  const todayTracker = records && <DailyTracker accountId={accountId} compact googleReadRevision={googleReadRevision} onGoogleConnect={reconnectGoogle} onMore={() => changeArea("wellbeing")} onTodayProgress={setTodayProgress}
    bloodPressure={pressurePoints.map(point => ({ value: point.values.join("/"), at: point.at }))}
    onAddReading={addBloodPressure}
    googleConfigured={Boolean(connectedWellbeing)} onAddWeight={addWeightOn}
    records={{ pregnancies: records.pregnancies, babies: records.babies }} selectedPregnancyId={selectedPregnancy?.id ?? null}
    onOpen={(place) => place.type === "measurement" ? addForMother() : place.type === "note" ? openNote() : place.type === "visit" ? openMaternalVisit() : place.type === "baby" ? openTask(records.babies.length ? "records" : "baby", records.babies.length ? "profiles" : undefined) : openTask("records")}
    weights={maternalMeasures.filter((item) => item.kind === "weight")} />;

  const babyTodaySection = recoveryBabyDay && latestBaby ? <section key="baby-today" className="grid min-w-0 gap-3">
                    <h2 className="font-semibold [overflow-wrap:anywhere]">{L("Baby today", "শিশুর আজ")} — {latestBaby.label} {demoChip(isDemoBaby(latestBaby))}</h2>
                    <div className="jr-track-grid">
                      {([
                        ["feeding-min", L("Feeding", "খাওয়ানো"), recoveryBabyDay.feedings?.entries ?? null, L("times", "বার")],
                        ["sleep", L("Sleep", "ঘুম"), recoveryBabyDay.sleepMinutes, L("minutes", "মিনিট")],
                        ["diaper_wet", L("Wet diaper", "ভেজা ডায়াপার"), recoveryBabyDay.wet, ""],
                        ["diaper_dirty", L("Dirty diaper", "ময়লা ডায়াপার"), recoveryBabyDay.dirty, ""],
                      ] as const).map(([log, label, value, unit]) => <button key={log} type="button" className={`jr-track-tile ${value === null ? "" : "has"}`} onClick={() => switchRecord(latestBaby.id, log)}>
                        <b>{label}</b><span>{value === null ? L("Not written", "লেখা হয়নি") : L(`${num(value)} ${unit}`.trim(), `${bengaliNumber(value)} ${unit || "টি"}`)}</span><span className="jr-track-add">+ {L("Write", "লিখুন")}</span>
                      </button>)}
                    </div>
                    <button type="button" onClick={() => { switchRecord(latestBaby.id); requestAnimationFrame(() => homeHeading.current?.focus()); }} className={`${ui.link} w-fit`}>{L("Go to baby information →", "শিশুর তথ্যে যান →")}</button>
                  </section> : null;
  const recoveryPanelSection = records ? <RecoveryPanel key="recovery" notes={records.symptomNotes} now={Date.now()} onWriteNote={writeRecoveryNote} onAddMedicine={addMedicine} onOpenCare={() => changeArea("care")}>{todayTracker}</RecoveryPanel> : null;

  const dailyLog = records && dailyEntry && <AppDialog open labelledBy="jr-daily-entry-title" returnFocusTo={dailyEntry.trigger} onClose={() => setDailyEntry(null)} className="jr-health-entry-dialog">
    <header><h2 id="jr-daily-entry-title">{dailyEntry.metric === "sleep" ? L("Sleep", "ঘুম") : dailyEntry.metric === "steps" ? L("Steps", "পদক্ষেপ") : dailyEntry.metric === "active_minutes" ? L("Active minutes", "সক্রিয় মিনিট") : L("Pulse", "নাড়ি")}</h2><button type="button" aria-label={L("Close", "বন্ধ করুন")} onClick={() => setDailyEntry(null)}><X size={20} aria-hidden="true" /></button></header>
                  <DailyTracker editorOnly key={dailyEntry?.request ?? 0} initialEditor={dailyEntry?.metric} initialDate={dailyEntry.date} accountId={accountId} onGoogleConnect={reconnectGoogle} googleConfigured={googleConfigured} googleReadRevision={googleReadRevision} onAddWeight={addWeightOn} onWeekProgress={setWeekProgress}
                    bloodPressure={pressurePoints.map(point => ({ value: point.values.join("/"), at: point.at }))}
                    onAddReading={addBloodPressure}
                    records={{ pregnancies: records.pregnancies, babies: records.babies }} selectedPregnancyId={selectedPregnancy?.id ?? null}
                    onOpen={(place) => place.type === "measurement" ? addForMother() : place.type === "note" ? openNote() : place.type === "visit" ? openTask("visit") : place.type === "baby" ? openTask(records.babies.length ? "records" : "baby", records.babies.length ? "profiles" : undefined) : openTask("records")}
                    weights={maternalMeasures.filter((item) => item.kind === "weight")} />
  </AppDialog>;

  const recordFeedback = <>
      {message && <p ref={statusFocus} tabIndex={-1} role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-4 focus-visible:outline-3 focus-visible:outline-pro-focus">{message}</p>}
      {error && !detailId && (
        <div ref={errorFocus} tabIndex={-1} className="grid gap-3 rounded-field border border-pro-danger bg-pro-danger-soft p-4 focus-visible:outline-3 focus-visible:outline-pro-focus">
          <p role="alert" className="font-semibold text-pro-danger">{error}</p>
          {!records && !loading && (

            <button type="button" onClick={() => void load()} className={`${ui.primary} w-fit`}>
              {L("Try again", "আবার চেষ্টা করুন")}

            </button>
          )}
        </div>
      )}
  </>;

  // Kick counts and symptom entries save through the existing symptom-note
  // path: same table, same history list, same delete, no migration needed.
  const saveEntryNote = (label: string) => (text: string) => save(
    { type: "symptom_note", record: { pregnancyId: selectedPregnancy?.id ?? null, note: text, occurredAt: new Date().toISOString() } },
    null, label, "notes", { keepView: true, focusSaved: false });
  const entryDialog = entryPanel && <AppDialog bare open labelledBy="jr-entry-title" returnFocusTo={entryTrigger}
        onClose={() => { if (!busy) setEntryPanel(null); }} className="jr-write-dialog">
        <header lang={L("en", "bn")} className="flex items-start justify-between gap-3">
          <div><h2 id="jr-entry-title">{entryPanel === "kick" ? L("Baby movements", "শিশুর নড়াচড়া") : entryPanel === "symptom" ? L("Symptom", "লক্ষণ") : L("Report or document", "রিপোর্ট/ডকুমেন্ট")}</h2>
          <p className="text-pro-muted">{L("Kept in your account. Nothing is sent to anyone.", "আপনার অ্যাকাউন্টে থাকে। কাউকে কিছু পাঠানো হয় না।")}</p></div>
          <button type="button" className={ui.secondary} aria-label={L("Close", "বন্ধ করুন")} disabled={busy} onClick={() => setEntryPanel(null)}><X size={20} aria-hidden="true" /></button>
        </header>
        {recordFeedback}
        {entryPanel === "kick" && <KickCounterPanel busy={busy} onSaveNote={saveEntryNote(L("Movement count", "নড়াচড়ার গোনা"))} onDone={() => setEntryPanel(null)} />}
        {entryPanel === "symptom" && <SymptomPanel busy={busy} onSaveNote={saveEntryNote(L("Symptom note", "লক্ষণের নোট"))} onDone={() => setEntryPanel(null)} />}
        {entryPanel === "document" && <DocumentPanel onDone={() => setEntryPanel(null)} />}
      </AppDialog>;

  const writeDialog = writeTrigger && <AppDialog bare open labelledBy="jr-write-title" returnFocusTo={writeTrigger}
        onClose={() => setWriteTrigger(null)} className="jr-write-dialog">
        <header lang={L("en", "bn")} className="flex items-start justify-between gap-3">
          <div><h2 id="jr-write-title">{L("Write something down", "কী লিখবেন?")}</h2><p className="text-pro-muted">{L("Choose what to add to your records.", "নথিতে কী যোগ করবেন, বেছে নিন।")}</p></div>
          <button type="button" className={ui.secondary} aria-label={L("Close", "বন্ধ করুন")} onClick={() => setWriteTrigger(null)}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="jr-write-options" lang={L("en", "bn")}>
          {([
            [WriteGauge, L("Blood pressure", "রক্তচাপ"), L("Two numbers from your monitor", "মেশিনের দুটি মান"), () => addBloodPressure(deviceDay)],
            [WriteScale, L("Weight", "ওজন"), L("kg", "কেজি"), () => addWeightOn(deviceDay)],
            ...(healthArea ? ([
              [WriteOther, L("Glucose", "গ্লুকোজ"), L("From your meter or report", "মিটার বা রিপোর্ট থেকে"), () => addMaternalReading("glucose")],
              [WriteOther, L("Hemoglobin", "হিমোগ্লোবিন"), L("g/dL", "গ্রাম/ডেসিলিটার"), () => addMaternalReading("hemoglobin")],
              [WriteOther, L("Temperature", "তাপমাত্রা"), L("°C", "°সে"), () => addMaternalReading("temperature")],
              [WriteGauge, L("Pulse", "নাড়ি"), L("BPM", "প্রতি মিনিটে"), () => editDailyMetric("pulse")],
            ] as const) : []),
            [WriteMoon, L("Sleep", "ঘুম"), L("Time asleep", "কতক্ষণ ঘুমিয়েছেন"), () => editDailyMetric("sleep")],
            [WriteWalk, L("Steps", "পদক্ষেপ"), L("Daily step count", "দিনে কত পা"), () => editDailyMetric("steps")],
            [WriteNote, L("Note or feeling", "নোট বা অনুভূতি"), L("Write in your own words", "নিজের ভাষায় লিখুন"), openNote],
            ...(!afterBirth ? ([
              [WriteBaby, L("Baby movements", "শিশুর নড়াচড়া"), L("Count movements, tap by tap", "চাপ দিয়ে নড়াচড়া গুনুন"), () => { setEntryTrigger(writeTrigger); setEntryPanel("kick"); }],
            ] as const) : []),
            [WriteOther, L("Symptom", "লক্ষণ"), L("What you are feeling now", "এখন যা অনুভব করছেন"), () => { setEntryTrigger(writeTrigger); setEntryPanel("symptom"); }],
            [RecordFile, L("Report or document", "রিপোর্ট/ডকুমেন্ট"), L("Keep a file in your account", "ফাইল নিজের অ্যাকাউন্টে রাখুন"), () => { setEntryTrigger(writeTrigger); setEntryPanel("document"); }],
            [WriteVisit, L("Visit", "ভিজিট"), L("Record a visit", "ভিজিট লিখুন"), openMaternalVisit],
            [WritePill, L("Medicine", "ওষুধ"), L("What you are taking", "যে ওষুধ খাচ্ছেন"), addMedicine],
            [WriteOther, L("Other measurements", "অন্য মাপ"), L("Temperature, hemoglobin, glucose, fetal heart rate", "তাপমাত্রা, হিমোগ্লোবিন, গ্লুকোজ, শিশুর হৃদস্পন্দন"), addForMother],
          ] as const).map(([Icon, title, hint, action]) => <button key={title} type="button" className="jr-action-row" onClick={() => { setWriteTrigger(null); action(); }}>
            <span className="jr-row-icon"><Icon size={20} aria-hidden="true" /></span><span><b>{title}</b><small>{hint}</small></span>
          </button>)}
        </div>
        {afterBirth && shownBabyId && <section className="grid gap-2" aria-label={L("Baby record", "শিশুর নথি")}>
          <h3 className="font-semibold [overflow-wrap:anywhere]">{L("For the baby", "শিশুর জন্য")} · {records?.babies.find(baby => baby.id === shownBabyId)?.label}</h3>
          <div className="flex flex-wrap gap-2">
            {([["feeding-min", L("Feeding", "খাওয়ানো")], ["sleep", L("Sleep", "ঘুম")], ["diaper_wet", L("Wet diaper", "ভেজা ডায়াপার")], ["diaper_dirty", L("Dirty diaper", "ময়লা ডায়াপার")]] as const).map(([log, label]) =>
              <button key={log} type="button" className={ui.secondary} onClick={() => { setWriteTrigger(null); if (healthArea) openBabyHealthLog(log); else switchRecord(shownBabyId, log); }}><Baby size={18} aria-hidden="true" />{label}</button>)}
            <button type="button" className={ui.secondary} onClick={() => { setWriteTrigger(null); openBabyVisit(shownBabyId); }}>{L("Write a baby visit", "শিশুর ভিজিট লিখুন")}</button>
          </div>
        </section>}
        <p className="jr-write-voice-hint"><WriteMic size={20} aria-hidden="true" />{L("You can also speak into the note field with the microphone.", "নোটের ঘরে মাইক্রোফোনে বলেও লেখা যায়।")}</p>
      </AppDialog>;

  const healthRail = <div className="jr-health-rail">
    <section><h2>{L("Write it down today", "আজ লিখে রাখুন")}</h2>
      {(isBabyHealth ? [
        [Baby, L("Feeding", "খাওয়ানো"), () => openBabyHealthLog("feeding-min")],
        [WriteMoon, L("Sleep", "ঘুম"), () => openBabyHealthLog("sleep")],
        [Baby, L("Diaper", "ডায়াপার"), () => openBabyHealthLog("diaper_wet")],
      ] as const : [
        [WriteGauge, L("Blood pressure", "রক্তচাপ"), () => addBloodPressure(deviceDay)],
        [WriteScale, L("Weight", "ওজন"), () => addWeightOn(deviceDay)],
        [WriteMoon, L("Sleep", "ঘুম"), () => editDailyMetric("sleep")],
      ] as const).map(([Icon, label, action]) => <button key={label} type="button" onClick={action}>
        <span className="jr-health-rail-icon"><Icon size={16} aria-hidden="true" /></span>
        <span>{label}<small>{L("Write if you want", "চাইলে লিখুন")}</small></span><ChevronRight size={16} aria-hidden="true" />
      </button>)}
    </section>
    {!isBabyHealth && journey && !afterBirth && <section>
      <h2>{L(`Discuss in week ${journey.weeks}`, `সপ্তাহ ${bengaliNumber(journey.weeks)}-এ আলোচনা`)}</h2>
      {careForWeek(Math.max(1, Math.min(41, journey.weeks))).map(item => <p key={item.id} lang="bn">{item.title}</p>)}
      <button type="button" className={ui.link} onClick={event => { setHealthGuideWeek(Math.max(1, Math.min(41, journey?.weeks ?? 12))); setHealthGuideTrigger(event.currentTarget); }}>{L("Open the care guide", "পুরো যত্নের গাইড")}</button>
    </section>}
    {isBabyHealth ? <section><h2>{L("Vaccines and visits", "টিকা ও ভিজিট")}</h2>
      <button type="button" onClick={() => {
        changeArea("wellbeing");
        setHealthBabyTab("vax");
        if (shownBaby?.birth_date) setHealthBabyStage("born"); else setNewbornPreview(true);
      }}><span className="jr-health-rail-icon"><HealthSyringe size="1.35em" aria-hidden="true" /></span><span>{L("Vaccination card", "টিকার কার্ড")}<small>{L("From your card", "কার্ড দেখে লিখুন")}</small></span><ChevronRight size={16} aria-hidden="true" /></button>
      <button type="button" onClick={() => shownBabyId ? openBabyVisit(shownBabyId) : openTask("baby")}><span className="jr-health-rail-icon"><Stethoscope size={16} aria-hidden="true" /></span><span>{L("Baby’s visit", "শিশুর ভিজিট")}<small>{records?.babies.find(baby => baby.id === shownBabyId)?.label || L("Baby record", "শিশুর নথি")}</small></span><ChevronRight size={16} aria-hidden="true" /></button>
    </section> : <section><h2>{L("Before your visit", "ডাক্তার দেখানোর আগে")}</h2>
      {visitQuestions.slice(0, 2).map(question => <p key={question}>• {question}</p>)}
      <button type="button" onClick={() => openPreparation("visit")}><span className="jr-health-rail-icon"><FileText size={16} aria-hidden="true" /></span><span>{L("Prepare your questions", "প্রশ্ন গুছিয়ে নিন")}<small>{L(`${visitQuestions.length} questions`, `${bengaliNumber(visitQuestions.length)}টি প্রশ্ন`)}</small></span><ChevronRight size={16} aria-hidden="true" /></button>
      <button type="button" onClick={() => openTask("share")}><span className="jr-health-rail-icon"><Printer size={16} aria-hidden="true" /></span><span>{L("Print records", "রেকর্ড প্রিন্ট")}<small>{L("Choose what to include", "কী যাবে আপনি বাছবেন")}</small></span><ChevronRight size={16} aria-hidden="true" /></button>
    </section>}
    <section><h2>{L("Feeling unwell?", "খারাপ লাগছে?")}</h2>
      <Link href="/app/safety"><span className="jr-health-rail-icon"><ShieldCheck size={16} aria-hidden="true" /></span><span>{L("See warning signs", "বিপদচিহ্ন দেখুন")}<small>{isBabyHealth ? L("For baby", "শিশুর জন্য") : L("For mother", "মায়ের জন্য")}</small></span><ChevronRight size={16} aria-hidden="true" /></Link>
    </section>
  </div>;

  const moduleRow = <div className="jr-module-row">
    <Link href="/app" className={ui.link}><ArrowLeft size={18} aria-hidden="true" />{L("Home", "হোম")}</Link>
    {records && healthArea && <span className="jr-health-module-name"><Activity size={15} aria-hidden="true" /><span lang="en">Jibonrekha</span><span>· {L("My pregnancy", "আমার গর্ভাবস্থা")}</span></span>}
    {records && area === "today" && <p className="jr-header-date">{L("Today", "আজ")} {new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en-GB", {
      weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka",
    }).format(new Date(`${deviceDay}T12:00:00+06:00`))}{userName && <span className="sr-only"> · {userName}</span>}</p>}
  </div>;

  const taskForms = records && <>
            {task === "guide" && <CareGuide currentWeek={journey?.weeks ?? null} currentDay={journey?.days ?? 0} selection={guideSelection} onSelectionChange={(next) => setGuideSelections((previous) => ({ ...previous, [guideKey]: next }))} headingRef={taskHeading} onBack={() => openTask("home")} onAddNote={() => openNote()} bujhiHref="/app/bujhi" />}
            {task === "share" && <AccountVisitPack headingRef={taskHeading} rows={printRows} onBack={() => openTask("home")} />}


            {task === "pregnancy" && <PregnancySetup
              key={editingPregnancy?.id ?? "new"} previous={editingPregnancy ?? undefined} today={deviceDay} busy={busy} nativeDateFields={healthArea}
              onBack={() => openTask("home")} onBirth={() => openTask("baby")}
              onSave={(form, record) => {
                void save(editingPregnancy ? { type: "edit_pregnancy", record: { ...record, id: editingPregnancy.id } } : { type: "pregnancy", record }, form, L("Pregnancy record", "গর্ভকালের নথি"), "profiles");
              }}
            />}

            {task === "baby" && <form
              key={editingBaby?.id ?? "new"}
              className={formCard}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                const record = { label: String(data.get("label") ?? "").trim() || L("My baby", "আমার শিশু"), pregnancyId: data.get("pregnancy") || null, birthDate: data.get("birth") || null };
                void save(editingBaby ? { type: "edit_baby", record: { ...record, id: editingBaby.id } } : { type: "baby", record }, form, L("Baby record", "শিশুর নথি"), "profiles");
              }}
            >
              <label className={ui.field}>{L("Name of the baby record", "শিশুর নথির নাম")}<span className={ui.hint}>{L("For example: Baby A", "যেমন: শিশু ক")}</span>
                <input name="label" maxLength={100} required pattern=".*\S.*" title={L("Write a name", "একটি নাম লিখুন")} defaultValue={editingBaby?.label} className={ui.input} />
              </label>
              {healthArea ? <details><summary>{L("With which pregnancy · optional", "কোন গর্ভকালের সঙ্গে · ঐচ্ছিক")}</summary><label className={ui.field}><span className="sr-only">{L("Pregnancy", "গর্ভকাল")}</span>{pregnancySelect("pregnancy", editingBaby?.pregnancy_id ?? "")}</label></details> : <label className={ui.field}>{L("With which pregnancy", "কোন গর্ভকালের সঙ্গে")}<span className={ui.hint}>{L("Optional", "ঐচ্ছিক")}</span>{pregnancySelect("pregnancy", editingBaby?.pregnancy_id ?? "")}</label>}
              <DateField native={healthArea} name="birth" label={L("Date of birth", "জন্মের তারিখ")} hint={L("Optional", "ঐচ্ছিক")} max={today()} defaultValue={editingBaby?.birth_date?.slice(0, 10) ?? ""} />
              {formActions(editingBaby ? L("Save changes", "পরিবর্তন সংরক্ষণ করুন") : L("Save baby record", "শিশুর নথি সংরক্ষণ করুন"))}
            </form>}

            {task === "note" && <div className="grid max-w-2xl gap-5">
              <Segmented legend={L("What will you write?", "কী লিখবেন?")} name="note-kind" value={noteKind} options={[{ value: "symptom", label: L("Symptom or feeling", "উপসর্গ বা অনুভূতি") }, { value: "condition", label: L("Condition you noticed", "নিজের লক্ষ্য করা অবস্থা") }]} onChange={setNoteKind} />
              {noteKind === "symptom" ? <form
                key="symptom"
                className={formCard}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  void save({ type: "symptom_note", record: { pregnancyId: data.get("pregnancy") || null, note: data.get("note"), occurredAt: data.get("date") === today() ? new Date().toISOString() : `${data.get("date")}T00:00:00+06:00` } }, form, L("Symptom note", "উপসর্গের নোট"), "notes").then(saved => { if (saved && area === "history") closeComposer(); });
                }}
              >
                <label className={ui.field}>{L("Your note", "আপনার নোট")}<span className={ui.hint}>{L("Write in your own language for the next discussion with your clinician", "চিকিৎসকের সঙ্গে পরের আলাপের জন্য নিজের ভাষায় লিখুন")}</span>
                  <textarea key={noteStart} name="note" maxLength={2000} required defaultValue={noteStart} className={`${ui.input} min-h-32`} />
                </label>
                <div className="grid gap-5 sm:grid-cols-2">
                  {dateField(L("Date", "তারিখ"))}
                  <label className={ui.field}>{L("Pregnancy", "গর্ভকাল")}<span className={ui.hint}>{L("Optional", "ঐচ্ছিক")}</span>{pregnancySelect("pregnancy")}</label>
                </div>
                {formActions(L("Save note", "নোট সংরক্ষণ করুন"))}
              </form> : <form
                key="condition"
                className={formCard}
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const data = new FormData(form);
                  void save({ type: "condition", record: { pregnancyId: data.get("pregnancy") || null, label: data.get("label"), documentedAt: `${data.get("date")}T00:00:00+06:00`, sourceNote: data.get("sourceNote") || null } }, form, L("Condition written by you", "আপনার লেখা অবস্থা"), "notes").then(saved => { if (saved && area === "history") closeComposer(); });
                }}
              >
                <p className={ui.limitedTag}>{L("Your own note · not a diagnosis", "আপনার নিজের নোট · রোগনির্ণয় নয়")}</p>
                <label className={ui.field}>{L("What do you want to write down?", "কী লিখে রাখতে চান?")}<span className={ui.hint}>{L("For example: I have had a thyroid problem from before", "যেমন: আগে থেকে থাইরয়েডের সমস্যা আছে")}</span>
                  <input name="label" maxLength={300} required defaultValue={noteStart} className={ui.input} />
                </label>
                <div className="grid gap-5 sm:grid-cols-2">
                  {dateField(L("When did you notice it", "কবে লক্ষ্য করেছেন"))}
                  <label className={ui.field}>{L("Pregnancy", "গর্ভকাল")}<span className={ui.hint}>{L("Optional", "ঐচ্ছিক")}</span>{pregnancySelect("pregnancy")}</label>
                </div>
                <label className={ui.field}>{L("Where did you learn this information from?", "তথ্যটি কোথা থেকে জেনেছেন?")}<span className={ui.hint}>{L("Optional · for example: a prescription from 2025", "ঐচ্ছিক · যেমন: ২০২৫ সালের প্রেসক্রিপশন")}</span>
                  <input name="sourceNote" maxLength={500} className={ui.input} />
                </label>
                {formActions(L("Save note", "নোট সংরক্ষণ করুন"))}
              </form>}
            </div>}

            {task === "visit" && <form
              className={formCard}
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                const visitDate = String(data.get("date"));
                void save({ type: "visit", record: { subject, parentId: subject === "mother" ? pregnancyId || null : selectedBabyId || null, occurredAt: `${visitDate}T00:00:00+06:00`, placeNote: data.get("place") || null, note: data.get("note") || null } }, form, L("Visit", "ভিজিট"), "visits")
                  .then(saved => {
                    // A future date can only be refused because planned visits are not
                    // switched on server-side yet; say that honestly, keep her input.
                    if (!saved && visitDate > deviceDay) setError(L("The planned visit was not saved — future visit dates are not switched on yet. Nothing was saved; your writing is still here.",
                      "পরিকল্পিত ভিজিটটি সংরক্ষণ হয়নি — ভবিষ্যতের ভিজিটের তারিখ এখনও চালু হয়নি। কিছু সংরক্ষণ হয়নি; আপনার লেখা এখানেই আছে।"));
                  });
              }}
            >
              <Segmented legend={L("Whose visit?", "কার ভিজিট?")} name="visit-subject" value={subject} options={subjectOptionsFor(L.bn)} onChange={selectSubject} />
              {subject === "mother"
                ? <label className={ui.field}>{L("Pregnancy", "গর্ভকাল")}<span className={ui.hint}>{L("Optional", "ঐচ্ছিক")}</span><select value={pregnancyId} onChange={(event) => setPregnancyId(event.target.value)} className={ui.input}><option value="">{L("No pregnancy chosen", "কোনো গর্ভকাল বেছে নেওয়া নেই")}</option>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{pregLabel(item)}</option>)}</select></label>
                : babySelect}
              {dateField(L("Visit date", "ভিজিটের তারিখ"), true)}
              <label className={ui.field}>{L("Where", "কোথায়")}<span className={ui.hint}>{L("Optional · for example: Upazila Health Complex", "ঐচ্ছিক · যেমন: উপজেলা স্বাস্থ্য কমপ্লেক্স")}</span><input name="place" maxLength={300} className={ui.input} /></label>
              <label className={ui.field}>{L("What do you want to remember?", "কী মনে রাখতে চান?")}<span className={ui.hint}>{L("Optional", "ঐচ্ছিক")}</span><textarea name="note" maxLength={2000} className={`${ui.input} min-h-28`} /></label>
              {formActions(L("Save visit", "ভিজিট সংরক্ষণ করুন"), subject === "baby" && !selectedBabyId)}
            </form>}

            {task === "records" && <div className="grid gap-5">{recordsBody}</div>}
  </>;

  const setupEligible = task === "home" && area === "today" && records && !dismissedSetup &&
    (pinnedSetup || resumedSetup || (!records.pregnancies.length && !records.babies.length && !records.observations.length &&
      !records.visits.length && !records.conditions.length && !records.symptomNotes.length));
  // Once the setup wizard is on screen it stays until she finishes or skips:
  // adding a record through Write must not unmount it and lose her draft.
  if (setupEligible && !pinnedSetup) setPinnedSetup(true);
  if (setupEligible) {
    return <div className="jr-prototype" lang={L("en", "bn")}>
      {moduleRow}
      <AreaNav area="today" afterBirth={false} busy={busy} onAdd={healthArea ? undefined : setWriteTrigger} onChange={next => { if (!savingRequest.current) changeArea(next); }} />
      {recordFeedback}
      {writeDialog}
      {entryDialog}
      <AccountSetup today={deviceDay} busy={busy} week={journey?.weeks ?? null} google={connectedWellbeing} smartwatch={smartwatchEnabled} resumed={resumedSetup}
        onSave={draft => {
          setPinnedSetup(true);
          return save(draft, null, draft.type === "pregnancy" ? L("Pregnancy record", "গর্ভকালের নথি") : L("Baby record", "শিশুর নথি"), "profiles", { keepView: true, focusSaved: false });
        }}
        onAuthorize={() => { try { sessionStorage.setItem(setupKey, "google"); } catch { /* the saved profile remains available after sign-in */ } }}
        onDone={(next = "today") => {
          setDismissedSetup(true);
          setPinnedSetup(false);
          try {
            // Skipping without saving anything only dismisses setup for this
            // session; it returns next visit instead of vanishing forever.
            const setUp = records.pregnancies.length || records.babies.length || records.observations.length;
            if (setUp) localStorage.setItem(setupKey, "done");
            else sessionStorage.setItem(setupKey, "skipped");
            sessionStorage.removeItem(`${setupKey}:draft`);
          } catch { /* the overview is still available on this visit */ }
          const url = new URL(window.location.href);
          url.searchParams.delete("googleHealth");
          window.history.replaceState(null, "", url);
          changeArea(next);
          requestAnimationFrame(() => homeHeading.current?.focus());
        }} />
    </div>;
  }

  return (
    <div className={`jr-prototype${records && healthArea ? " jr-health-destination" : ""}`} lang={L("en", "bn")}>
      {inWorkspace ? <div className="jr-workspace-header">
        {moduleRow}
        {records ? <header className={`jr-v4-header ${healthArea ? "jr-health-masthead" : ""} ${area === "care" && planTab !== null ? "jr-detail-header" : ""}`}>
          <div className="jr-header-title">
          {healthArea && <p className="jr-eyebrow">{L("My pregnancy", "আমার গর্ভাবস্থা")} <span className="text-pro-muted" lang="en">· Jibonrekha</span></p>}
          <h1 ref={homeHeading} tabIndex={-1}>
            {area === "care" ? L("Preparation", "প্রস্তুতি")
              : area === "history" || area === "wellbeing" ? (isBabyHealth ? L("Baby’s health", "শিশুর স্বাস্থ্য") : L("My health", "আমার স্বাস্থ্য"))
              : area === "journey" ? onBabyPage ? L("My baby", "আমার শিশু") : L("Baby growth", "শিশুর বৃদ্ধি")
              : journey && shellStage === "pregnancy" ? <><strong className="jr-ink-clay">{weeksDaysHeading(headerLanguage, journey.weeks, journey.days).weeks}</strong> <small>{weeksDaysHeading(headerLanguage, journey.weeks, journey.days).days}</small></>
              : afterBirth && daysSinceBirth !== null ? <>{L("Baby's age", "শিশুর বয়স")} <strong className="jr-ink-clay">{L(`${headerNum(daysSinceBirth)} ${daysSinceBirth === 1 ? "day" : "days"}`, `${headerNum(daysSinceBirth)} দিন`)}</strong></>
              : afterBirth ? L("Mother and baby today", "মা ও শিশুর আজ")
              : L("Preparing for a baby", "শিশুর জন্য প্রস্তুতি")}
          </h1>
          {area === "today" && journey && shellStage === "pregnancy" && daysToDue !== null && daysToDue >= 0 &&
            <ReadAloudButton compact language={headerLanguage} text={headerListenText(headerLanguage, heroWeeksLabel ?? "", journey.weeks, daysToDue)} label={listenLabel(headerLanguage)} sensitive />}
          </div>
          {healthArea && <div className="jr-health-context">
            <p className="text-pro-muted">{(isBabyHealth ? bornBabyHealth : afterBirth) && healthBabyAge !== null
              ? L(`Baby's age: ${healthBabyAge} days`, `শিশুর বয়স ${bengaliNumber(healthBabyAge)} দিন`)
              : journey ? L(`Pregnancy: ${journey.weeks} weeks, ${journey.days} days`, `গর্ভকাল ${bengaliNumber(journey.weeks)} সপ্তাহ ${bengaliNumber(journey.days)} দিন`)
              : L("Before pregnancy", "গর্ভধারণের আগে")} · {new Intl.DateTimeFormat(L("en-GB", "bn-BD"), { dateStyle: "long", timeZone: "Asia/Dhaka" }).format(new Date(`${deviceDay}T12:00:00+06:00`))}</p>
            <div className="jr-health-sources" role="group" aria-label={L("Measurement sources", "তথ্য কোথা থেকে আসছে")}>
              {([
                [HealthPhone, L("Phone sync", "ফোন সিঙ্ক"), phoneSyncEnabled ? phoneStatus || L("Checking…", "পরীক্ষা হচ্ছে…") : L("Unavailable", "চালু নেই"), () => phoneSyncEnabled ? revealHealthCard("phone-sync") : changeArea("wellbeing", true), phoneLinked],
                [HealthPulse, "Google Health", googleConfigured ? googleConnectionLabel || L("Checking…", "পরীক্ষা হচ্ছে…") : L("Unavailable", "চালু নেই"), () => revealHealthCard("google-health"), googleLinked],
                [HealthWatch, L("Watch", "ঘড়ি"), smartwatchEnabled ? watchStatus || L("Not connected", "যুক্ত নয়") : L("Unavailable", "চালু নেই"), () => revealHealthCard("smartwatch"), watchLinked],
                [HealthEdit, L("Manual entry", "নিজে লেখা"), L("On", "চালু"), () => {
                  changeArea("wellbeing", true);
                  requestAnimationFrame(() => document.getElementById("jr-manual-source")?.focus());
                }, true],
              ] as const).map(([Icon, label, status, action, connected]) => <button type="button" key={label} onClick={action} data-connected={connected}
                aria-label={Icon === HealthWatch ? L("Bluetooth smartwatch", "ব্লুটুথ স্মার্টওয়াচ") : undefined}>
                <Icon size="1.35em" aria-hidden="true" /><span><b>{label}</b><small>{status}</small></span>
              </button>)}
            </div>
          </div>}
          {area === "today" && <>
            <div className="flex w-full flex-wrap items-start justify-between gap-x-3 gap-y-2 text-pro-muted">
              {journey && shellStage === "pregnancy" && daysToDue !== null && daysToDue >= 0
                ? <p className="min-w-0 flex-1">{trimesterName} · {babyArrivesLine(headerLanguage, daysToDue).before}<b>{babyArrivesLine(headerLanguage, daysToDue).bold}</b></p>
                : <p className="min-w-0 flex-1">{headerLede}</p>}
            </div>
            {records && <LifelineBar stage={shellStage} weeks={journey?.weeks ?? 0} days={journey?.days ?? 0}
              joinedWeek={joinedJourney?.weeks} dueDatePassed={stageNow?.dueDatePassedWithoutBirthRecord} />}
          </>}
          {area === "care" && <p className="text-pro-muted">{afterBirth ? L("Your preparation from before birth, and getting ready for your next visit.", "জন্মের আগের আপনার প্রস্তুতি, আর পরের ভিজিটের জন্য গোছানো।") : L("Get ready for the hospital and your next visit.", "হাসপাতালে যাওয়া আর ডাক্তার দেখানোর আগে যা লাগবে।")}</p>}
          {area === "journey" && !onBabyPage && <p className="text-pro-muted">{journey && !afterBirth
            ? L(`You are in week ${journey.weeks}. You can look at other weeks too.`, `আপনি এখন ${bengaliNumber(journey.weeks)} সপ্তাহে। অন্য সপ্তাহও দেখতে পারেন।`)
            : L("Browse any week. Add a pregnancy date to see your own week here.", "গর্ভকালের তারিখ দিলে আপনার সপ্তাহ নিজে থেকে দেখাবে। এখন যেকোনো সপ্তাহ দেখুন।")}</p>}
        </header> : null}
        {records && <AreaNav area={area} afterBirth={afterBirth} busy={busy} onAdd={setWriteTrigger} onChange={(next) => {
          if (savingRequest.current) return;
          if (task === "observation") openTask("home");
          if (next === "journey" && afterBirth && shownBabyId) switchRecord(shownBabyId);
          else {
            setAfterBirthView("recovery");
            if (next === "care") setPlanTab(null);
            changeArea(next);
          }
          requestAnimationFrame(() => homeHeading.current?.focus({ preventScroll: true }));
        }} />}


        {records && (onBabyPage || (afterBirth && area === "today")) && <div role="group" aria-label={L("Whose information you are seeing", "কার তথ্য দেখছেন")} className="jr-subject flex flex-wrap items-center">
          <span className="text-sm tracking-wide text-pro-muted">{L("Viewing", "দেখছেন")}</span>
          {[{ id: null, label: L("My information", "আমার তথ্য") }, ...records.babies].map(({ id, label }) => {
            const active = id === null ? !onBabyPage : onBabyPage && shownBabyId === id;
            return <button key={id ?? "mother"} type="button" aria-pressed={active} onClick={() => switchRecord(id)}
              className={`flex min-h-11 min-w-0 items-center gap-2 border-b-2 border-transparent py-1.5 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus ${active ? "text-pro-text" : "text-pro-muted"}`}>
              <span aria-hidden="true" className="jr-avatar grid size-[26px] shrink-0 place-items-center rounded-full bg-pro-surface text-[0.72rem] text-pro-primary">{id ? L("B", "শি") : L("M", "মা")}</span>
              <span className="[overflow-wrap:anywhere]">{label}</span>
              {id ? demoChip(isDemoBaby({ label })) : null}
            </button>;
          })}
          {!records.babies.length && <button type="button" onClick={() => openTask("baby")} className={ui.link}>+ {L("Baby record", "শিশুর নথি")}</button>}
        </div>}
        {records && onBabyPage && <div className="jr-baby-picker" role="group" aria-label={L("Choose a baby", "শিশু বাছুন")}>
          {records.babies.map(baby => <button key={baby.id} type="button" aria-pressed={shownBabyId === baby.id} onClick={() => switchRecord(baby.id)}>
            <span aria-hidden="true" className="jr-baby-picker-icon">{L("B", "শি")}</span>
            <span className="[overflow-wrap:anywhere]"><b>{baby.label}</b>{demoChip(isDemoBaby(baby))}<small>{baby.birth_date ? L(`Born ${fmtDate(baby.birth_date)}`, `জন্ম ${formatBnDate(baby.birth_date)}`) : L("Date of birth not written", "জন্মের তারিখ লেখা নেই")}</small></span>
          </button>)}
          <button type="button" onClick={() => openTask("baby")}>
            <span aria-hidden="true" className="jr-baby-picker-icon">+</span>
            <span><b>{L("Add a baby record", "শিশুর নথি যোগ")}</b><small>{L("After birth or twins", "জন্মের পর বা যমজ")}</small></span>
          </button>
          <button type="button" onClick={() => { setAfterBirthView("recovery"); requestAnimationFrame(() => homeHeading.current?.focus()); }}>{L("Previous pregnancy journey", "আগের গর্ভকালের যাত্রা")}</button>
        </div>}
      </div>
        : task === "pregnancy" && !editingPregnancy
          ? <ModuleHeader headingRef={taskHeading} title={L("Welcome", "আপনাকে স্বাগতম")} eyebrow="My pregnancy"
              lede={L("Start with one date. Your pregnancy week updates each day.", "শুরু করতে শুধু একটা তথ্য লাগবে। তারপর প্রতিদিন আপনার সপ্তাহ নিজে হিসাব হবে — আর কিছু করতে হবে না।")}
              meta={<><b>{L("Pregnancy record", "গর্ভকালের নথি")}</b><span className="text-pro-muted">{L(`Today ${fmtDate(deviceDay)}`, `আজ ${formatBnDate(deviceDay)}`)}</span><span className="text-pro-muted">{L("Your information stays only in your account", "আপনার তথ্য শুধু আপনার অ্যাকাউন্টে থাকে")}</span></>} />
          : task !== "guide" && task !== "share" && <SubviewHeader title={editCopy?.title ?? L(taskCopy[task].titleEn, taskCopy[task].title)} description={editCopy?.description ?? L(taskCopy[task].descriptionEn, taskCopy[task].description)} onBack={() => openTask("home")} headingRef={taskHeading} />}
      {task !== "observation" && !healthTaskDialog && recordFeedback}
      {loading ? (

        <p role="status" className="text-pro-muted">{L("Bringing your records…", "নথি আনা হচ্ছে…")}</p>
      ) : (
        records && (
          <>
            {inWorkspace && (onBabyPage
              ? <BabyPanel key={`${shownBabyId}:${babyLog ?? ""}`} babyId={shownBabyId} babies={records.babies} observations={activeObservations} visits={records.visits} now={Date.now()} initialLogKind={babyLog} onSaved={() => void load()} onRecordVisit={openBabyVisit} />
              : <>
              <AreaGrid health={healthArea} rail={healthArea ? healthRail : <>
                <div className="jr-v4-rail-block jr-module-links">
                <section aria-label="Google Health">
                  <button type="button" className="jr-action-row" onClick={() => revealHealthCard("google-health", googleDisconnected)}>
                    <span className="jr-row-icon"><HealthPulse size="1.2em" aria-hidden="true" /></span>
                    <span><b lang="en">Google Health</b><small>{connectedWellbeing ? googleConnectionLabel || L("Checking…", "পরীক্ষা হচ্ছে…") : L("Not enabled now", "এখন চালু নেই")}</small></span>
                    {googleDisconnected ? <span className={ui.tag}>{L("Connect", "যুক্ত করুন")}</span> : <ChevronRight size={16} aria-hidden="true" />}
                  </button>
                </section>
                {/* A watch link lives only while the Health page is open, so this entry never claims a connection. */}
                {(phoneSyncEnabled || smartwatchEnabled) && <section
                  aria-label={L("Connected Health", "সংযুক্ত স্বাস্থ্য")}>
                  {phoneSyncEnabled && <button type="button" className="jr-action-row" onClick={() => revealHealthCard("phone-sync")}>
                    <span className="jr-row-icon"><Watch size={18} aria-hidden="true" /></span>
                    <span><b>{L("Sync from Android", "অ্যান্ড্রয়েড থেকে সিঙ্ক করুন")}</b></span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>}
                  {smartwatchEnabled && <button type="button" className="jr-action-row" data-smartwatch-glimpse onClick={() => revealHealthCard("smartwatch")}>
                    <span className="jr-row-icon"><Watch size={18} aria-hidden="true" /></span>
                    <span><b>{L("Bluetooth smartwatch", "ব্লুটুথ স্মার্টওয়াচ")}</b><small>{L("For compatible watches", "উপযুক্ত ঘড়ির জন্য")}</small></span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>}
                </section>}
                </div>
                <nav className="jr-v4-rail-block jr-module-links lg:hidden" aria-label={L("Related PROHOR tools", "প্রহরে যুক্ত")}><details>
                  <summary className="min-h-11 cursor-pointer content-center font-semibold">{L("Related PROHOR tools", "প্রহরে যুক্ত")}</summary>
                  {([["/app/safety", ShieldCheck, L("Shonket", "সংকেত"), L("Warning signs and urgent help", "বিপদচিহ্ন ও জরুরি")], ["/app/bujhi", FileText, L("Bujhi", "বুঝি"), L("Understand a report", "রিপোর্ট বুঝুন")], ["/app/bondhon", HeartHandshake, L("Bondhon", "বন্ধন"), L("Family and care providers", "পরিবার ও স্বাস্থ্যকর্মী")], ["/app/ask", MessageCircle, L("Barta", "বার্তা"), L("Ask a question", "প্রশ্ন জিজ্ঞাসা")]] as const).map(([href, Icon, name, hint]) =>
                    <Link key={href} href={href} className="jr-action-row"><span className="jr-row-icon"><Icon size={18} aria-hidden="true" /></span><span><b>{name}</b><small>{hint}</small></span><ChevronRight size={16} aria-hidden="true" /></Link>)}
                </details></nav>
                <details className="jr-v4-rail-block"><summary className="min-h-11 cursor-pointer content-center font-semibold">{L("More record information", "নথির আরও তথ্য")}</summary><div className="grid gap-4">{rail}</div></details>
                <p className="flex gap-2 text-sm text-pro-muted"><LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{L("Kept private: your diary, AI conversations and original files.", "এখান থেকে শেয়ার হয় না: আপনার ডায়েরি, এআই কথোপকথন ও মূল ফাইল।")}</span></p>
              </>}>
          {records && healthArea && <div className="jr-health-viewbar">
            <div className="jr-health-subject" role="group" aria-label={L("Whose health", "কার স্বাস্থ্য")}>
              <button type="button" aria-pressed={!isBabyHealth} onClick={() => {
                setHealthSubject("mother");
                if (area === "history") { setHistorySubject("mother"); setHistoryBabyId(""); setHistoryLimit(pageSize); }
              }}><HealthHeart size="1.35em" aria-hidden="true" />{L("Mother’s health", "মায়ের স্বাস্থ্য")}</button>
              <button type="button" aria-pressed={isBabyHealth} onClick={() => {
                setHealthSubject("baby");
                if (area === "history") { setHistorySubject("baby"); setHistoryBabyId(shownBabyId); setHistoryLimit(pageSize); }
              }}><HealthBaby size="1.35em" aria-hidden="true" />{L("Baby’s health", "শিশুর স্বাস্থ্য")}</button>
            </div>
            <div className="jr-health-actions">
              <nav aria-label={L("Health views", "স্বাস্থ্যের অংশ")} className="jr-health-switch">
                {([
                  ["wellbeing", false, L("Overview", "সারাংশ")],
                  ["history", false, L("History", "ইতিহাস")],
                  ["wellbeing", true, L("Connections", "সংযোগ")],
                ] as const).map(([destination, connections, label]) => <a key={label}
                  href={`?area=${destination}${connections ? "&view=connections" : ""}`}
                  aria-current={area === destination && showConnections === connections ? "page" : undefined}
                  onClick={event => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    if (savingRequest.current) return;
                    if (task === "observation") openTask("home");
                    if (destination === "history") {
                      setHistorySubject(isBabyHealth ? "baby" : "mother");
                      setHistoryBabyId(isBabyHealth ? shownBabyId : "");
                      setHistoryLimit(pageSize);
                    }
                    changeArea(destination, connections);
                  }}>{label}</a>)}
              </nav>

            </div>
          </div>}
              {!(area === "today" && shellStage === "pregnancy") && <p className="jr-screen-summary sr-only" role="note">{areaSummary}</p>}
              {area === "today" && <div className="jr-area-stack">
                {importantInfo}
                {shellStage === "pregnancy" && journey && daysToDue !== null && <p className="jr-screen-summary sr-only" role="note">{L(`Screen reader summary: pregnancy week ${journey.weeks} and ${journey.days} days, worked out from today's date. ${daysToDue >= 0 ? `${daysToDue} days to go.` : "The written due date has passed."}`, `স্ক্রিন রিডারের সারাংশ: গর্ভাবস্থা, সপ্তাহ ${bengaliNumber(journey.weeks)} এবং ${bengaliNumber(journey.days)} দিন, ${trimesterName}। আজকের তারিখ থেকে নিজে হিসাব হয়েছে। ${daysToDue >= 0 ? `আর ${bengaliNumber(daysToDue)} দিন।` : "সম্ভাব্য তারিখ পেরিয়েছে।"}`)}</p>}
                {afterBirth
                  ? null
                  : !records.pregnancies.length
                    ? <>{todayTracker}<PreparationHero onNote={openNote} onAddMedicine={addMedicine}
                      onCondition={() => { changeArea("history"); setRecordsTab("notes"); setComposer("cond"); }} onVisit={openMaternalVisit}
                      dates={<PregnancyDatesInline today={deviceDay} busy={busy} onMore={() => openTask("pregnancy")}
                        onSave={(form, record) => { void save({ type: "pregnancy", record }, form, L("Pregnancy record", "গর্ভকালের নথি"), "profiles"); }} />} /></>
                    : <>
                {journey && !(previewing && guideSelection)
                  ? <>{records.pregnancies.length > 1 && <label className="grid max-w-sm gap-1 text-sm font-semibold">{L("Which pregnancy you are seeing", "কোন গর্ভকাল দেখছেন")}<select value={selectedPregnancy?.id ?? ""} onChange={(event) => setPregnancyId(event.target.value)} className={ui.input}>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{pregLabel(item)}</option>)}</select></label>}<TodayHero weeks={journey.weeks} pressure={latestBp && localDateIn(Date.parse(latestBp.at)) === deviceDay ? latestBp.value : null} topic={(L.bn ? heroCare?.title : heroCare?.titleEn) ?? null}
                    onExplore={() => { changeArea("journey"); requestAnimationFrame(() => homeHeading.current?.focus()); }} onAddReading={() => addBloodPressure(deviceDay)} onAddNote={openNote}
                    feeling={<FeelingRow today={deviceDay} entry={feelingEntry} onSaved={handleFeelingSaved} />}>{todayTracker}</TodayHero></>
                  : <PregnancyHero pregnancy={selectedPregnancy ?? null} preview={previewing && guideSelection ? { week: guideSelection.week, day: guideSelection.day } : null} onAddDates={() => openTask("pregnancy")} onExplore={() => changeArea("journey")} message={heroMessage}
                  selector={records.pregnancies.length > 1
                      ? <label className="grid min-w-0 gap-1 text-sm font-semibold">{L("Which pregnancy you are seeing", "কোন গর্ভকাল দেখছেন")}
                        <select value={selectedPregnancy?.id ?? ""} onChange={(event) => setPregnancyId(event.target.value)} className="min-h-11 w-full min-w-0 max-w-full rounded-field border-0 bg-pro-elevated px-3 text-base font-semibold text-pro-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-on-primary">{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{pregLabel(item)}</option>)}</select>
                      </label>
                      : <p className="font-semibold [overflow-wrap:anywhere]">{selectedPregnancy ? pregLabel(selectedPregnancy, false) : L("My pregnancy", "আমার গর্ভকাল")} {selectedPregnancy ? demoChip(isDemoPregnancy(selectedPregnancy)) : null}</p>} />}
                    </>}
                {showEarlyChecklist && <section className="grid min-w-0 gap-3" aria-labelledby="jr-early-checklist">
                  <h2 id="jr-early-checklist" className="font-semibold [overflow-wrap:anywhere]">{L("Getting started", "শুরু করার ধাপ")}</h2>
                  <div className="jr-tiles">
                    <ActionTile onClick={() => openTask("pregnancy")} icon={<CalendarPlus className="size-5" />} title={L("Add or check your pregnancy dates", "গর্ভকালের তারিখ যোগ করুন বা দেখুন")} hint={L("Due date or last period — your week is worked out from it", "সম্ভাব্য তারিখ বা শেষ মাসিক — এখান থেকে সপ্তাহ হিসাব হয়")} />
                    <ActionTile onClick={() => openPreparation("visit")} icon={<Stethoscope className="size-5" />} title={L("Prepare for your first ANC visit", "প্রথম ANC সাক্ষাতের প্রস্তুতি")} hint={L("Questions and papers to take with you", "সঙ্গে নেওয়ার প্রশ্ন ও কাগজ")} />
                    <ActionTile href="/app/bujhi" external icon={<FileText className="size-5" />} title={L("Understand your first report (Bujhi)", "প্রথম রিপোর্ট বুঝুন (বুঝি)")} hint={L("Check what was read against your paper", "কাগজের সঙ্গে মিলিয়ে দেখুন")} />
                    <ActionTile href="/app/accessibility" external icon={<Accessibility className="size-5" />} title={L("Set up how you use PROHOR (Adapt)", "প্রহর ব্যবহারের ধরন ঠিক করুন (অ্যাডাপ্ট)")} hint={L("Text size, language, voice and communication", "লেখার আকার, ভাষা, কণ্ঠ ও যোগাযোগ")} />
                  </div>
                </section>}
                {afterBirth ? <div className="jr-v4-today">
                  {/* Same two panels, same classes, keyed so reordering
                      never remounts them: S4 puts her recovery first,
                      S5 keeps the baby's today section first. */}
                  {recoveryFirst ? [recoveryPanelSection, babyTodaySection] : [babyTodaySection, recoveryPanelSection]}
                </div> : !showTodayStage && records.pregnancies.length ? todayTracker : null}
                {shellStage === "pregnancy" && !showTodayStage && <FeelingRow today={deviceDay} entry={feelingEntry} onSaved={handleFeelingSaved} />}
                <div className="grid gap-3">
                {(() => {
                  const note = [...records.symptomNotes].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).find(note => (!note.pregnancy_id || note.pregnancy_id === selectedPregnancy?.id) && !/^(মনের অবস্থা:|Feeling:)/u.test(note.note));
                  return note && <section className="jr-today-journal" aria-labelledby="jr-today-note">
                    <div className="min-w-0"><h2 id="jr-today-note">{L("Latest note", "সর্বশেষ নোট")}</h2>
                    <p className="line-clamp-1 break-words">{note.note}</p></div>
                    <button type="button" className={ui.link} onClick={() => { changeArea("history"); setRecordsTab("notes"); }}>{L("Open notes", "নোট খুলুন")}</button>
                  </section>;
                })()}
                {shellStage !== "pregnancy" && pregnancyDetails}
                </div>
                <p className="flex gap-2 text-sm text-pro-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{L("This information is only in your account. Nothing has been sent to anyone.", "এই তথ্য শুধু আপনার অ্যাকাউন্টে আছে। কাউকে পাঠানো হয়নি।")}</p>
              </div>}
              {area === "journey" && <div className="jr-area-stack">
                {afterBirth && <p className="rounded-field border border-pro-border bg-pro-surface p-4">{L("Your pregnancy journey is kept here as history, exactly as you recorded it. Your recovery is on Today; your baby has a separate record.",
                  "আপনার গর্ভকালের যাত্রা এখানে ইতিহাস হিসেবে রাখা আছে, ঠিক যেমন আপনি লিখেছিলেন। সেরে ওঠার কথা ‘আজ’-এ; শিশুর আলাদা নথি আছে।")}</p>}
                <BabyStudio
                  currentWeek={afterBirth ? null : journey?.weeks ?? null}
                  explored={guideSelection?.week ?? journeyReferenceWeek}
                  onExplore={(week) => setGuideSelections((previous) => ({ ...previous, [guideKey]: week === null ? null : { week, day: 0 } }))}
                  onOpenGuide={() => {
                    if (!guideSelection && (journeyReferenceWeek !== null || !journey)) {
                      setGuideSelections(previous => ({ ...previous, [guideKey]: { week: journeyReferenceWeek ?? 12, day: 0 } }));
                    }
                    openTask("guide");
                  }} onWriteNote={() => openNote()} questions={visitQuestions} onAddQuestion={question => {
                    setVisitQuestions(list => list.includes(question) ? list : [...list, question].slice(0, 15));
                  }} />
                  {journey && !afterBirth && <WeeklyLetterCard week={journey.weeks} asOf={deviceDay}
                    nextVisit={upcomingVisit ? { date: localDateIn(Date.parse(upcomingVisit.occurred_at)), title: upcomingVisit.place_note ?? "" } : null}
                    savedQuestion={visitQuestions[0] ?? null} />}
                  {shellStage === "pre" && <section aria-labelledby="journey-empty-title" className="grid justify-items-start gap-3 rounded-card border border-dashed border-pro-control-border bg-pro-surface p-5">
                    <h2 id="journey-empty-title" className="text-xl font-semibold">{L("See how your baby develops each week", "প্রতি সপ্তাহে শিশুর বেড়ে ওঠা দেখুন")}</h2>
                    <p className="text-pro-muted">{L("Add your pregnancy dates to see your week and estimated milestones.", "গর্ভকালের তারিখ দিলে বর্তমান সপ্তাহ আর আনুমানিক ধাপগুলো এখানে দেখবেন।")}</p>
                    <button type="button" onClick={() => openTask("pregnancy")} className={ui.primary}>{L("Add pregnancy dates", "গর্ভকালের তারিখ দিন")}</button>
                  </section>}
                {timelineJourney && <JourneyTimeline onAddVisit={openMaternalVisit} dueDate={timelineJourney.dueDate} currentWeek={timelineJourney.weeks} afterBirth={afterBirth} visits={sortedVisits.filter(visit => visit.subject === "mother" && visit.pregnancy_id === selectedPregnancy?.id)} />}
                <div className="jr-secondary-content"><MemoriesPanel /></div>
              </div>}
              {area === "wellbeing" && !showConnections && task === "observation" && <AppDialog bare open labelledBy="jr-observation-dialog-title" className="jr-write-dialog"
                onClose={() => {
                  if (savingRequest.current) return;
                  const form = document.querySelector(".jr-observation form");
                  if (!pendingObservation && formDirty(form)) { setPendingDiscard({ run: () => openTask("home") }); return; }
                  openTask("home");
                }}>
                <div className="jr-observation">
                  <span id="jr-observation-dialog-title" className="sr-only">{L("Measurement entry", "মাপ লিখুন")}</span>
                  {recordFeedback}
                  {!pendingObservation && !savedObservation && <header className="grid max-w-[65ch] justify-items-start gap-1">
                    <button type="button" disabled={busy} onClick={() => openTask("home")} className={ui.link}>‹ {L("Wellbeing", "সুস্থতা ও মাপ")}</button>
                    <h2 ref={taskHeading} tabIndex={-1}>{L(taskCopy.observation.titleEn, taskCopy.observation.title)}</h2>
                    <p className="text-pro-muted">{L(taskCopy.observation.descriptionEn, taskCopy.observation.description)}</p>
                  </header>}
                {savedObservation && <section className="grid gap-4" aria-label={L("Saved reading", "সংরক্ষিত মাপ")}>
                  <dl className="jr-history-detail">{savedObservation.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" onClick={() => { setMessage(""); openTask("observation"); }} className={ui.primary}>{L("Add another reading", "আরেকটি মাপ")}</button>
                    <button type="button" onClick={() => { setMessage(""); setAfterBirthView("recovery"); openTask("home", "measures"); changeArea("history"); }} className={ui.secondary}>{L("View in history", "ইতিহাসে দেখুন")}</button>
                    <button type="button" onClick={() => { setMessage(""); setAfterBirthView("recovery"); openTask("home"); }} className={ui.link}>{L("Return to overview", "সুস্থতা ও মাপে ফিরুন")}</button>
                  </div>
                </section>}
                {!savedObservation && <section className="grid gap-4" aria-label={L("Measurement or note", "মাপ বা নোট")}>
                  <Segmented legend={L("Whose record?", "কার নথি?")} name="observation-subject" value={subject} options={subjectOptionsFor(L.bn)} onChange={selectSubject} disabled={pendingObservation !== null} />
                  {subject === "mother"
                    ? <label className={ui.field}>{L("Pregnancy", "গর্ভকাল")}<span className={ui.hint}>{L("Optional", "ঐচ্ছিক")}</span><select value={pregnancyId} disabled={pendingObservation !== null} onChange={(event) => setPregnancyId(event.target.value)} className={ui.input}><option value="">{L("No pregnancy selected", "কোনো গর্ভকাল বেছে নেওয়া নেই")}</option>{records.pregnancies.map((item) => <option key={item.id} value={item.id}>{pregLabel(item)}</option>)}</select></label>
                    : babySelect}
                  <form
                    className="grid gap-5"
                    hidden={pendingObservation !== null}

                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      const data = new FormData(form);
                      const date = String(data.get("date"));
                      // Today: the actual entry time, so two readings on one day stay separate pairs. An earlier day keeps a date-only time.
                      const observedAt = date === deviceDay ? new Date().toISOString() : `${date}T00:00:00+06:00`;
                      const record = (measurementKind: string, value: unknown, measurementUnit: string | null) => ({
                        type: "observation",
                        record: {
                          destination: subject === "mother" ? { subject, pregnancyId: pregnancyId || null } : { subject, babyId: selectedBabyId },
                          measurement: { kind: measurementKind, value, unit: measurementUnit },
                          observedAt,
                          // Glucose context rides the existing provenance column; no schema change.
                          sourceNote: measurementKind === "glucose" ? glucoseContextNote(glucoseContext) : null,
                        },
                      });
                      const isBp = kind === "blood_pressure";
                      const systolic = Number(toLatinDigits(data.get("systolic")));
                      const diastolic = Number(toLatinDigits(data.get("diastolic")));
                      const rawValue = kind === "note" ? String(data.get("value") ?? "") : toLatinDigits(data.get("value")).trim();
                      if (isBp && (!(systolic >= 20 && systolic <= 400) || !(diastolic >= 10 && diastolic <= 300) || systolic <= diastolic)) {
                        setError(L("Check the two blood-pressure numbers — the top number is normally larger than the bottom one. Nothing was saved.", "রক্তচাপের দুটি সংখ্যা দেখুন — ওপরের সংখ্যা সাধারণত নিচেরটার চেয়ে বড় হয়। কিছু সংরক্ষণ হয়নি।"));
                        return;
                      }
                      if (!isBp && kind !== "note" && implausible(kind, rawValue, unit)) {
                        setError(L("That value looks mistyped. Check it and try again — nothing was saved.", "মানটি ভুল লেখা মনে হচ্ছে। দেখে আবার চেষ্টা করুন — কিছু সংরক্ষণ হয়নি।"));
                        return;
                      }
                      setError("");
                      const payload = isBp
                        ? { type: "blood_pressure_pair", record: { pregnancyId: pregnancyId || null, observedAt, systolic, diastolic } }
                        : record(kind, rawValue, kind === "note" ? null : unit);
                      const shownValue = isBp ? `${systolic}/${diastolic}` : rawValue;
                      const destination = subject === "mother"
                        ? [L("Maternal record", "মায়ের নথি"), records.pregnancies.find((item) => item.id === pregnancyId)?.label].filter(Boolean).join(" · ")
                        : `${L("Baby record", "শিশুর নথি")} · ${visibleBabies.find((item) => item.id === selectedBabyId)?.label ?? ""}`;
                      const trendMetric = subject === "mother" ? maternalRecordMetric(isBp ? "bp" : kind, unit) : undefined;
                      setPendingObservation({
                        trend: trendMetric ? { metric: trendMetric, date } : undefined,
                        payload, form, details: [
                          { label: L("Record", "কার নথি"), value: destination },
                          { label: L("Measurement", "তথ্য"), value: labels[kind] },
                          { label: L("Value", "মান"), value: kind === "note" ? shownValue : `${shownValue} ${isBp ? "mmHg" : unitLabel(unit, L.bn)}` },
                          ...(kind === "glucose" && glucoseContextNote(glucoseContext)
                            ? [{ label: L("When measured", "কখন মাপা"), value: glucoseContextLabel(glucoseContext as typeof glucoseContexts[number], L.bn) }] : []),
                          { label: L("Date", "তারিখ"), value: L.bn ? formatBnDate(date) : date },
                        ],
                      });
                      requestAnimationFrame(() => reviewHeading.current?.focus());
                    }}
                  >

                    <label className={ui.field}> {L("Measurement type", "কী লিখবেন")}
                      <select value={kind} onChange={(event) => { const selected = choices[subject].find((choice) => choice[0] === event.target.value); setKind(selected?.[0] ?? "weight"); setUnit(selected?.[1] ?? "kg"); }} className={ui.input}>
                        {choices[subject].map(([value]) => <option key={value} value={value}>{labels[value]}</option>)}
                      </select>
                    </label>
                    {kind === "blood_pressure" && <div className="grid gap-5 sm:grid-cols-2">
                      <label className={ui.field}>{L("Top number (systolic)", "ওপরের সংখ্যা (সিস্টোলিক)")}<span className={ui.hint}>{L("Example 112 mmHg", "যেমন ১১২ · mmHg")}</span><input name="systolic" required inputMode="numeric" pattern="[0-9০-৯]{2,3}" title={L("Two or three digits — Bangla digits are fine", "দুই বা তিন অঙ্ক — বাংলা সংখ্যাও চলবে")} className={ui.input} /></label>
                      <label className={ui.field}>{L("Bottom number (diastolic)", "নিচের সংখ্যা (ডায়াস্টোলিক)")}<span className={ui.hint}>{L("Example 72 mmHg", "যেমন ৭২ · mmHg")}</span><input name="diastolic" required inputMode="numeric" pattern="[0-9০-৯]{2,3}" title={L("Two or three digits — Bangla digits are fine", "দুই বা তিন অঙ্ক — বাংলা সংখ্যাও চলবে")} className={ui.input} /></label>
                    </div>}
                    {kind !== "blood_pressure" && <div className="grid gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                      <label className={ui.field}>{kind === "note" ? L("Note", "নোট") : L(`${labels[kind]} value`, `${labels[kind]}-এর মান`)}
                        {kind === "note"
                          ? <textarea name="value" required maxLength={2000} className={`${ui.input} min-h-28`} />
                          : <input name="value" required inputMode="decimal" pattern="[0-9০-৯]{1,9}([.।][0-9০-৯]{1,6})?" title={L("Numbers only — Bangla digits are fine", "শুধু সংখ্যা — বাংলা সংখ্যাও চলবে")} className={ui.input} />}
                      </label>
                      {kind !== "note" && (unitOptions[kind]
                        ? <label className={ui.field}>{L("Unit", "একক")}<select value={unit} onChange={(event) => setUnit(event.target.value)} className={ui.input}>{unitOptions[kind].map((value) => <option key={value} value={value}>{unitLabel(value, L.bn)}</option>)}</select></label>
                        : <p className={ui.field}>{L("Unit", "একক")}<span className="flex min-h-12 items-center font-normal">{unitLabel(unit, L.bn)}</span></p>)}
                    </div>}
                    {kind === "glucose" && <label className={ui.field}>{L("When was it measured?", "কখন মাপা হয়েছে?")}<span className={ui.hint}>{L("Optional", "ঐচ্ছিক")}</span>
                      <select value={glucoseContext} onChange={(event) => setGlucoseContext(event.target.value)} className={ui.input}>
                        <option value="">{L("Not recorded", "লেখা নেই")}</option>
                        {glucoseContexts.map(context => <option key={context} value={context}>{glucoseContextLabel(context, L.bn)}</option>)}
                      </select>
                    </label>}
                    <DateField native={healthArea} name="date" label={L("Date measured", "কবে মাপা হয়েছে")} defaultValue={observationDate || deviceDay} max={deviceDay} required />
                    {kind === "blood_pressure" && <p className="flex gap-2 text-sm text-pro-muted"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{L("Enter both numbers exactly as shown on your monitor.", "মেশিনে যেমন দেখা যাচ্ছে, দুটি সংখ্যা তেমনই লিখুন।")}</p>}
                    <div className="flex flex-wrap gap-3">
                      <button type="submit" disabled={busy || (subject === "baby" && !selectedBabyId)} className={ui.primary}>{L("Review", "দেখে নিন")} →</button>
                      <button type="button" onClick={() => openTask("home")} className={ui.link}>{L("Cancel", "বাতিল")}</button>
                    </div>
                  </form>
                  {pendingObservation && <section className="grid gap-3 rounded-field border-[1.5px] border-pro-primary bg-pro-surface p-4" aria-labelledby="observation-review-title">
                    <h2 id="observation-review-title" ref={reviewHeading} tabIndex={-1} className="text-xl font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">{L("Review before saving", "সংরক্ষণের আগে দেখুন")}</h2>
                    <dl className="divide-y divide-pro-border border-y border-pro-border">
                      {pendingObservation.details.map(({ label, value }) => <div key={label} className="grid gap-x-4 py-2 sm:grid-cols-[8rem_minmax(0,1fr)]">
                        <dt className="text-pro-muted">{label}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd>
                      </div>)}
                    </dl>
                    <p className={ui.tag}>{L("Source: you entered this reading", "উৎস: আপনার লেখা · চিকিৎসক যাচাই করেননি")}</p>
                    <div className="flex flex-wrap gap-3">
                      <button type="button" disabled={busy} onClick={() => { void save(pendingObservation.payload, pendingObservation.form, L("The information", "তথ্যটি"), "measures", { keepView: true }).then((saved) => {
                        if (!saved) return;
                        if (pendingObservation.trend) window.dispatchEvent(new CustomEvent("prohor:daily-entry-saved", { detail: pendingObservation.trend }));
                        setSavedObservation(pendingObservation.details);
                        setPendingObservation(null);
                      }); }} className={`${ui.primary} max-sm:w-full`}>{busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : L("Save to my records", "অ্যাকাউন্টে সংরক্ষণ করুন")}</button>
                      <button type="button" disabled={busy} onClick={() => {
                        const form = pendingObservation.form;
                        setPendingObservation(null);
                        requestAnimationFrame(() => form.querySelector<HTMLElement>("select")?.focus());
                      }} className={`${ui.secondary} max-sm:w-full`}>{L("Back to edit", "বদলাতে ফিরে যান")}</button>
                      <button type="button" disabled={busy} onClick={() => openTask("home")} className={ui.link}>{L("Cancel", "বাতিল")}</button>
                    </div>

                  </section>}
                </section>}
                </div>
                </AppDialog>}
              {healthArea && <div className={showConnections ? "jr-health-connection-list" : undefined}>
                {area === "wellbeing" && showConnections && <GoogleHealthSection focusRequest={googleFocusRequest} focusOnArrival={!googlePermissionRequest}>
                  {connectedWellbeing ? <ConnectedWellbeing {...connectedWellbeing} managementOnly permissionRequest={googlePermissionRequest}
                    onImportsChanged={() => setGoogleReadRevision(value => value + 1)} onConnectionLabel={reportGoogle} /> : <GoogleHealthNotSetUp onLog={editDailyMetric} />}
                </GoogleHealthSection>}
                {phoneSyncEnabled && <PhoneSync hidden={area !== "wellbeing" || (!showConnections && !maternalOverview)} overview={maternalOverview} onConnectionLabel={reportPhone} focusRequest={phoneFocusRequest}
                  onRefresh={() => { window.dispatchEvent(new Event("prohor:phone-sync-change")); void load(); }} />}
                {area === "wellbeing" && showConnections && !phoneSyncEnabled && <section className="jr-health-manual-source">
                  <h2><Smartphone size={24} aria-hidden="true" />{L("Phone sync · Android", "ফোন সিঙ্ক · Android")} <small>{L("Not available", "চালু নেই")}</small></h2>
                  <p>{L("Phone sync is not enabled here. You can still enter your measurements manually.", "এই সংস্করণে ফোন সিঙ্ক চালু নেই। মাপ নিজে লিখে রাখতে পারেন।")}</p>
                </section>}
                {smartwatchEnabled && area === "wellbeing" && (showConnections || (maternalOverview && !phoneLinked)) && <SmartwatchCard key={accountId}
                    overview={maternalOverview} focusRequest={watchFocusRequest} phoneSyncEnabled={phoneSyncEnabled} onConnectionLabel={reportWatch}
                  onManage={() => revealHealthCard("smartwatch")} />}
                {!smartwatchEnabled && area === "wellbeing" && maternalOverview && !phoneLinked && <section className="jr-watch-off" aria-label={L("Your watch", "আপনার ঘড়ি")}>
                  <Watch size={20} aria-hidden="true" /><p>{L("Bluetooth smartwatch is not enabled in this version.", "এই সংস্করণে ব্লুটুথ স্মার্টওয়াচ চালু নেই।")}</p>
                  <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => revealHealthCard("smartwatch")}>{L("Details", "বিস্তারিত")}</button>
                </section>}
                {!smartwatchEnabled && area === "wellbeing" && showConnections && <section className="jr-health-manual-source">
                  <h2><Watch size={24} aria-hidden="true" />{L("Bluetooth smartwatch", "ব্লুটুথ স্মার্টওয়াচ")} <small>{L("Not available", "চালু নেই")}</small></h2>
                  <p>{L("Bluetooth smartwatch is not enabled here. You can still enter your measurements manually.", "এই সংস্করণে ব্লুটুথ স্মার্টওয়াচ চালু নেই। মাপ নিজে লিখে রাখতে পারেন।")}</p>
                </section>}
                {area === "wellbeing" && showConnections && <section className="jr-health-manual-source">
                  <h2 id="jr-manual-source" tabIndex={-1}><PenLine size={20} aria-hidden="true" />{L("Manual entry", "নিজে লেখা")} <small>{L("Always on", "সব সময় চালু")}</small></h2>
                  <p>{L("No connection needed. A correction keeps the earlier value.", "কোনো সংযোগ লাগে না। সংশোধন করলে আগের মান থাকে।")}</p>
                </section>}
              </div>}
              {maternalOverview && <div className={task === "observation" ? "hidden" : "jr-area-stack"}>

              {shellStage === "pre" && <div className="jr-health-pre">
                <button type="button" onClick={() => openTask("pregnancy")}>{L("Add pregnancy dates", "গর্ভকালের তারিখ যোগ করুন")}</button>
                <button type="button" onClick={() => { setNoteKind("symptom"); setNoteStart(L("Period: ", "মাসিক: ")); openTask("note"); }}>{L("Period note", "মাসিকের নোট")}</button>
                <button type="button" onClick={addMedicine}>{L("Medication and vitamins", "ওষুধ ও ভিটামিন")}</button>
                <button type="button" onClick={() => { setNoteKind("condition"); setNoteStart(""); openTask("note"); }}>{L("Previous health history", "আগের স্বাস্থ্য ইতিহাস")}</button>
              </div>}
              <HealthHistory latest={<RecentMeasures readings={maternalMeasures}
                onHistory={() => { setRecordsTab("measures"); changeArea("history"); }} onAdd={addMaternalReading} onPressure={() => addBloodPressure(deviceDay)} onWeight={() => addWeightOn(deviceDay)} />}
                key={selectedPregnancy?.id ?? "none"} accountId={accountId} pregnancy={selectedPregnancy ?? undefined}
                birth={records.babies.find(baby => baby.pregnancy_id === selectedPregnancy?.id)?.birth_date}
                revision={googleReadRevision} day={deviceDay} phoneEnabled={phoneSyncEnabled} onConnections={() => changeArea("wellbeing", true)}
                onAddReading={metric => {
                  if (metric === "sleep" || metric === "steps" || metric === "pulse" || metric === "active_minutes") editDailyMetric(metric);
                  else if (metric === "weight") addWeightOn(deviceDay);
                  else if (metric === "blood_pressure") addBloodPressure(deviceDay);
                  else if (metric === "hemoglobin") addMaternalReading("hemoglobin");
                  else if (metric === "glucose_mg" || metric === "glucose_mmol") addMaternalReading("glucose");
                  else addForMother();
                }} />


                <div className="jr-health-journal" lang={L("en", "bn")}>

                {(() => {
                  const notes = records.symptomNotes.filter(note => !note.pregnancy_id || note.pregnancy_id === selectedPregnancy?.id).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
                  return <section className="jr-health-notes grid gap-3" aria-labelledby="jr-health-notes-title">
                    <header className="jr-sec-h"><h2 id="jr-health-notes-title">{L("Notes", "নোট")}</h2><button type="button" className={`${ui.secondary} ${ui.small}`} onClick={openNote}><Plus size={18} aria-hidden="true" />{L("Write a note", "নোট লিখুন")}</button></header>
                    {notes.length ? <ul className="jr-health-journal-list">{notes.slice(0, 3).map(note => {
                      const mood = note.note.startsWith("মনের অবস্থা:");
                      return <li key={note.id}><details><summary className="jr-health-note">
                        <span className="jr-rowcard-icon">{mood ? <RecordSmile size={22} aria-hidden="true" /> : <RecordNote size={22} aria-hidden="true" />}</span>
                        <span className="jr-rowcard-text"><b>{mood ? L("Mood", "মনের অবস্থা") : L("How your body feels", "শরীরে কেমন লাগছে")}</b><small>{new Intl.DateTimeFormat(L("en-BD", "bn-BD"), { day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(new Date(note.occurred_at))} · {L("Mother · self entered", "মা · নিজের লেখা")}</small></span>
                        <strong className="jr-health-note-value line-clamp-2">{note.note.replace(/^মনের অবস্থা:\s*/, "")}</strong>
                        <ChevronRight className="jr-health-disclosure-icon" size={18} aria-hidden="true" />
                      </summary><p className="whitespace-pre-wrap break-words p-3">{note.note.replace(/^মনের অবস্থা:\s*/, "")}</p></details></li>;
                    })}</ul>
                      : <div className="jr-empty-measures"><b>{L("No notes yet", "এখনো কোনো নোট নেই")}</b><p>{L("Write how your body feels or how you are doing. You can refer to your notes at a visit.", "শরীরে কী হচ্ছে বা মন কেমন, নিজের ভাষায় লিখে রাখুন। ডাক্তারকে বলার সময় কাজে লাগবে।")}</p><div className="flex justify-center"><button type="button" className={ui.primary} onClick={openNote}><Plus size={18} aria-hidden="true" />{L("Write your first note", "প্রথম নোট লিখুন")}</button></div></div>}
                    {notes.length > 0 && <button type="button" className={`${ui.link} w-fit`} onClick={() => { changeArea("history"); setRecordsTab("notes"); }}>{L(`View all ${notes.length} notes`, `সব ${bengaliNumber(notes.length)}টি নোট দেখুন`)}</button>}
                  </section>;
                })()}
                </div>
                {afterBirth && <RecoveryPanel notes={records.symptomNotes} now={Date.now()} onWriteNote={writeRecoveryNote} onAddMedicine={addMedicine} onOpenCare={() => openPreparation("visit")} />}
                <button type="button" className="jr-health-guide" onClick={event => { setHealthGuideWeek(Math.max(1, Math.min(41, journey?.weeks ?? 12))); setHealthGuideTrigger(event.currentTarget); }}><CalendarPlus size={20} aria-hidden="true" /><span><b>{L("Care guide", "যত্নের গাইড")}</b><small>{L("Visits and tests", "ভিজিট ও পরীক্ষার বিষয়")}</small></span><ChevronRight size={17} aria-hidden="true" /></button>
              </div>}
              {area === "wellbeing" && !showConnections && isBabyHealth && (task === "home" || healthTaskDialog) &&
                <section className="jr-health-baby" tabIndex={-1} aria-label={L("Baby’s health", "শিশুর স্বাস্থ্য")}>
                  {!afterBirth && journey && records.babies.some(baby => baby.birth_date) && <div className="jr-health-subject" role="group" aria-label={L("Baby stage", "কোন সময়")}>
                    <button type="button" aria-pressed={!bornBabyHealth} onClick={() => { setHealthBabyStage("pregnancy"); setNewbornPreview(false); }}>{L("During pregnancy", "গর্ভে")}</button>
                    <button type="button" aria-pressed={bornBabyHealth} onClick={() => { setHealthBabyStage("born"); if (!shownBaby?.birth_date) setBabyViewId(records.babies.find(baby => baby.birth_date)!.id); }}>{L("After birth", "জন্মের পর")}</button>
                  </div>}
                  {bornBabyHealth && shownBabyId ? <>
                    <div className="jr-record-chips" role="group" aria-label={L("Choose a baby", "শিশু বাছুন")}>
                      {records.babies.map(baby => <button type="button" key={baby.id} aria-pressed={shownBabyId === baby.id} onClick={() => { setBabyViewId(baby.id); setBabyLog(null); }}>{baby.label}{demoChip(isDemoBaby(baby))}</button>)}
                    </div>
                    <BabyPanel healthTab={healthBabyTab} onHealthTab={setHealthBabyTab} key={`health:${shownBabyId}:${babyLogRequest}`} babyId={shownBabyId} babies={records.babies} observations={activeObservations} visits={records.visits} now={Date.now()} initialLogKind={babyLog} onSaved={() => void load()} onRecordVisit={openBabyVisit} onAddTemperature={id => { addForBaby(id); setKind("temperature"); setUnit("Cel"); }} />
                  </> : <>
                    {!records.babies.some(baby => baby.birth_date) && <div className="jr-health-subject" role="group" aria-label={L("Baby stage", "কোন সময়")}>
                      <button type="button" aria-pressed={!newbornPreview} onClick={() => setNewbornPreview(false)}>{journey ? L("Now: pregnancy", "এখন: গর্ভে") : L("Now", "এখন")}</button>
                      <button type="button" aria-pressed={newbornPreview} onClick={() => setNewbornPreview(true)}>{L("After birth", "জন্মের পর যা থাকবে")}</button>
                    </div>}
                    <button type="button" className={ui.link} onClick={() => openTask("baby")}>{L("Has your baby been born? Add the birth date", "শিশু জন্মেছে? জন্মতারিখ লিখুন")}</button>
                    {newbornPreview ? <div className="jr-health-pre">
                      <p>{L("Preview. Add a birth date to start keeping your baby’s records.", "নমুনা দেখছেন। জন্মের তারিখ দিলে আপনার শিশুর নথি রাখা শুরু হবে।")}</p>
                      <nav aria-label={L("Baby sections", "শিশুর অংশ")} className="jr-areas"><ul>
                        {([["today", "Today", "আজ"], ["growth", "Growth", "বৃদ্ধি"], ["vax", "Vaccines", "টিকা"], ["mile", "Milestones", "মাইলফলক"], ["visit", "Visits and learning", "ভিজিট ও জানা"]] as const).map(([tab, en, bn]) =>
                          <li key={tab}><button type="button" className="jr-baby-tab" aria-current={healthBabyTab === tab ? "page" : undefined} onClick={() => setHealthBabyTab(tab)}>{L(en, bn)}</button></li>)}
                      </ul></nav>
                      <ul className={`jr-health-preview-list ${healthBabyTab === "today" ? "jr-health-preview-tiles" : healthBabyTab === "growth" ? "jr-health-preview-growth" : ""}`}>
                        {(healthBabyTab === "today" ? [L("Feeding", "খাওয়ানো"), L("Sleep", "ঘুম"), L("Wet diapers", "ভেজা ডায়াপার"), L("Dirty diapers", "ময়লা ডায়াপার"), L("Temperature", "তাপমাত্রা")]
                          : healthBabyTab === "growth" ? [L("Weight", "ওজন"), L("Length", "দৈর্ঘ্য"), L("Head circumference", "মাথার পরিধি")]
                          : healthBabyTab === "vax" ? [L("Vaccination card", "টিকার কার্ড")]
                          : healthBabyTab === "mile" ? [L("Milestones", "মাইলফলক")] : [L("Baby visits", "শিশুর ভিজিট")]).map(label =>
                          <li key={label}><b>{label}</b><small>{L("Available after birth", "জন্মের পর লেখা যাবে")}</small></li>)}
                      </ul>
                    </div> : journey ? <div className="jr-health-pre">
                      <button type="button" onClick={() => {
                        if (!shownBabyId) { openTask("baby"); return; }
                        selectSubject("baby"); setBabyId(shownBabyId); setKind("fetal_heart_rate"); setUnit("/min"); openTask("observation", undefined, deviceDay);
                      }} className="jr-health-prenatal-row"><Heart size={22} aria-hidden="true" /><span><b>{L("Fetal heart rate", "শিশুর হৃদস্পন্দন")}</b><small>{L("Write what you were told at the visit", "ভিজিটে যা বলা হয়েছে লিখুন")}</small></span></button>
                      <button type="button" className="jr-health-prenatal-row" onClick={() => shownBabyId ? openBabyVisit(shownBabyId) : openTask("baby")}><Stethoscope size={22} aria-hidden="true" /><span><b>{L("Visit and scan notes", "ভিজিট ও স্ক্যানের নোট")}</b><small>{L("Keep a note", "লিখে রাখুন")}</small></span></button>
                      <p className="jr-health-prenatal-row"><Baby size={22} aria-hidden="true" /><span><b>{L("Baby movements", "শিশুর নড়াচড়া")}</b><small>{L("Awaiting professional review; not available yet", "পেশাগত পর্যালোচনা বাকি, এখনও চালু নেই")}</small></span></p>
                    </div> : <p>{L("Add pregnancy or birth dates to see baby records.", "গর্ভকাল বা জন্মতারিখ যোগ করলে শিশুর নথি এখানে আসবে।")}</p>}
                  </>}
                </section>}
              {area === "history" && <div className="grid gap-4">
                {babyHistory ? <section className="jr-day-history">
                  <h2>{L("Daily summary", "দিনের সারাংশ")} · {records.babies.find(baby => baby.id === shownBabyId)?.label || L("Baby", "শিশু")}</h2>
                  <div className="jr-daystrip" role="group" aria-label={L("Choose a day", "দিন বাছুন")}>
                    {Array.from({length: 7}, (_, offset) => {
                      const day = shiftHealthDate(deviceDay, -offset);
                      return <button key={day} type="button" aria-pressed={offset === babyHistoryOffset} onClick={() => setBabyHistoryOffset(offset)}>
                        {offset ? formatBnDate(day) : L("Today", "আজ")}
                      </button>;
                    })}
                  </div>
                  {babyDayRows.length ? <ul>{babyDayRows.map(row => <li key={row.id}>{recordKindLabel(row.kind, L.bn)} · {row.value} {row.unit}</li>)}</ul>
                    : <p>{L("No readings for this baby on this day.", "এই দিনে এই শিশুর মাপ নেই।")}</p>}
                </section> : <DailyTracker historyOnly onEditDaily={editDailyMetric} onGoogleConnect={reconnectGoogle} googleReadRevision={googleReadRevision} weights={maternalMeasures.filter(item => item.kind === "weight")} records={{pregnancies:records.pregnancies,babies:records.babies}} selectedPregnancyId={selectedPregnancy?.id ?? null} onOpen={() => openTask("records")} accountId={accountId} googleConfigured={Boolean(connectedWellbeing)} onAddWeight={addWeightOn} bloodPressure={series(maternalMeasures, "bp", L.bn).map(point => ({value:point.values.join("/"),at:point.at,source:point.source}))} onAddReading={addBloodPressure} feelingEntry={feelingEntry}
                  manualHistory={[
                    { label: L("Weight", "ওজন"), readings: series(maternalMeasures, "weight", L.bn) },
                    { label: L("Hemoglobin", "হিমোগ্লোবিন"), readings: series(maternalMeasures, "hemoglobin", L.bn) },
                    { label: L("Glucose", "গ্লুকোজ"), readings: series(maternalMeasures, "glucose", L.bn) },
                  ]}
                  dayNotes={records.symptomNotes.filter(note => (!note.pregnancy_id || note.pregnancy_id === selectedPregnancy?.id) && !note.note.startsWith("মনের অবস্থা:"))}
                  feelingEntries={[...records.symptomNotes.filter(note => (!note.pregnancy_id || note.pregnancy_id === selectedPregnancy?.id) && /^(মনের অবস্থা:|Feeling:)/u.test(note.note)).map(note => ({day:localDateIn(Date.parse(note.occurred_at)),feeling:note.note.replace(/^(মনের অবস্থা:|Feeling:)\s*/u, "")})), ...diaryFeelings]} />}


                <div className="grid gap-0.5">
                  <h2 className="jr-record-heading sr-only">{L("History", "ইতিহাস")}</h2>
                  <p className="text-sm text-pro-muted">{L("Mother and baby records stay separate. Each value shows its source; a correction keeps the earlier value.", "মা ও শিশুর নথি আলাদা থাকে। প্রতিটি মানের উৎস দেখা যায়; সংশোধন করলে আগের মানও থেকে যায়।")}</p>
                </div>
                {recordsBody}
                <Link href="/app/bondhon" className={`${ui.secondary} w-fit`}><HeartHandshake size={18} aria-hidden="true" />{L("Share with a care professional in Bondhon", "বন্ধনে ডাক্তার বা স্বাস্থ্যকর্মীকে দেখান")}</Link>
              </div>}
              <div hidden={area !== "care"}><div className="jr-area-stack jr-care-area">
                {planTab === null ? <>
                  <h2 ref={prepHeading} tabIndex={-1} className="sr-only focus:not-sr-only">{L("Preparation tasks", "প্রস্তুতির কাজ")}</h2>
                  <ul className="jr-prep-list">
                    {planTabs.map(([key, Icon, title, hint, count, total]) => <li key={key}><button type="button" className="jr-action-row" onClick={() => openPreparation(key)}>
                      <span className="jr-row-icon"><Icon size={20} aria-hidden="true" /></span>
                      <span><b>{title}</b><small>{hint}</small>
                        {count !== undefined && total !== undefined && <progress aria-label={title} value={count} max={total} />}
                      </span>
                      <span className="jr-row-end">{count !== undefined && <small>{num(count)}{total !== undefined ? "/" + num(total) : L(" questions", "টি প্রশ্ন")}</small>}<ChevronRight size={18} aria-hidden="true" /></span>
                    </button></li>)}
                  </ul>
                  <p className="flex items-start gap-2 text-sm text-pro-muted"><LockKeyhole size={17} className="mt-0.5 shrink-0" aria-hidden="true" />{L("Before printing, you choose what will be in it. To send it to someone, use Bondhon.", "প্রিন্ট করার আগে আপনি বাছেন কী থাকবে। কাউকে পাঠাতে চাইলে বন্ধন ব্যবহার করুন।")}</p>
                </> : <div className="grid justify-items-start gap-1">
                  <button type="button" onClick={() => openPreparation(null)} className={ui.link}><ArrowLeft size={18} aria-hidden="true" />{L("Preparation", "প্রস্তুতি")}</button>
                </div>}
                <div className="grid gap-6">
                  <div hidden={planTab !== "birth" && planTab !== "bag"}><BirthPlanPanel onProgress={setPreparationProgress} bagOnly={planTab === "bag"} accountId={accountId} active={planTab === "birth" || planTab === "bag"} /></div>
                  <div hidden={planTab !== "visit"}><VisitPrepPanel records={records} stage={heroWeeksLabel} kindLabel={(kind) => labels[kind] ?? recordKindLabel(kind, L.bn)} questions={visitQuestions} setQuestions={setVisitQuestions} /></div>
                  <div hidden={planTab !== "pass"}><CarePassportPanel records={records} pregnancyId={selectedPregnancy?.id ?? null} stage={heroWeeksLabel} kindLabel={(kind) => labels[kind] ?? recordKindLabel(kind, L.bn)} accountId={accountId} /></div>
                  <div hidden={planTab !== "pack"} className="jr-plan-panel rounded-[20px] border border-pro-border bg-pro-elevated"><AccountVisitPack inline headingRef={taskHeading} rows={printRows} onBack={() => openPreparation(null)} /></div>
                </div>
                {afterBirth && latestBaby && <PostpartumHero babyLabel={latestBaby.label} birthDate={latestBaby.birth_date}
                  weeksSinceBirth={stageNow?.weeksSinceBirth ?? null} now={Date.parse(`${deviceDay}T12:00:00+06:00`)}
                  onOpenCare={() => openPreparation("visit")} />}
                <details className="jr-care-more" open={planTab === null ? true : undefined}><summary className="min-h-11 cursor-pointer font-semibold">{L("More help from PROHOR", "প্রহরের অন্য সাহায্য")}</summary>
                <nav aria-labelledby="care-links-title" className="grid gap-3">
                  <h2 id="care-links-title" className="sr-only">{L("More help from PROHOR", "প্রহরের অন্য সাহায্য")}</h2>
                  <div className="jr-tiles jr-care-links">
                    <ActionTile href="/app/safety" external icon={<ShieldCheck className="size-5" />} title={L("Warning signs (Shonket)", "বিপদচিহ্ন (সংকেত)")} hint={L("Reviewed information and urgent help", "যাচাই করা তথ্য ও জরুরি সাহায্য")} />
                    <ActionTile href="/app/poth" external icon={<MapPin className="size-5" />} title={L("Find care (Poth)", "সেবা খুঁজুন (পথ)")} hint={L("Facilities and visit preparation", "সেবাকেন্দ্র ও ভিজিটের প্রস্তুতি")} />
                    <ActionTile href="/app/ask" external icon={<MessageCircle className="size-5" />} title={L("Ask PROHOR (Barta)", "প্রহরকে জিজ্ঞাসা (বার্তা)")} hint={L("Answers from approved sources", "অনুমোদিত উৎস থেকে উত্তর")} />
                    <ActionTile href="/app/bondhon" external icon={<HeartHandshake className="size-5" />} title={L("Supporters (Bondhon)", "সহায়ক (বন্ধন)")} hint={L("Share only what you choose", "শুধু যা বেছে নেন তা শেয়ার")} />
                  </div>
                </nav>
                </details>
              </div></div>
              </AreaGrid>
            </>)}


            {healthTaskDialog ? <AppDialog open onClose={() => {
                if (savingRequest.current) return;
                const form = document.querySelector(".jr-health-entry-dialog form");
                if (formDirty(form)) { setPendingDiscard({ run: () => openTask("home") }); return; }
                openTask("home");
              }} labelledBy="jr-health-entry-title" className="jr-health-entry-dialog">
              <header><h2 id="jr-health-entry-title" ref={taskHeading} tabIndex={-1}>{task === "baby" ? L("Baby profile", "শিশুর প্রোফাইল") : task === "visit" ? L("Visit", "ভিজিট") : editCopy?.title ?? (healthEntryCopy ? L(healthEntryCopy.titleEn, healthEntryCopy.title) : "")}</h2><button type="button" aria-label={L("Close", "বন্ধ করুন")} disabled={busy} onClick={() => openTask("home")}><X size={20} aria-hidden="true" /></button></header>
              {recordFeedback}{taskForms}
            </AppDialog> : taskForms}
          </>
        )
      )}

      {writeDialog}
      {entryDialog}
      {dailyLog}
      <ConfirmDialog
        open={pendingDiscard !== null}
        title={L("Discard what you typed?", "লেখা তথ্য বাদ দেবেন?")}
        body={L("Your typed text will be lost.", "লেখা তথ্য হারিয়ে যাবে।")}
        confirmLabel={L("Discard", "বাদ দিন")}
        cancelLabel={L("Keep writing", "লেখা চালিয়ে যান")}
        onClose={() => setPendingDiscard(null)}
        onConfirm={() => { const discard = pendingDiscard; setPendingDiscard(null); discard?.run(); }}
      />
      <AppDialog open={healthGuideTrigger !== null} onClose={() => setHealthGuideTrigger(null)} labelledBy="jr-health-guide-title" returnFocusTo={healthGuideTrigger} className="jr-health-guide-dialog">
        <header><h2 id="jr-health-guide-title">{L("Week-by-week care path", "সপ্তাহভিত্তিক যত্নের পথ")}</h2><button type="button" aria-label={L("Close", "বন্ধ করুন")} onClick={() => setHealthGuideTrigger(null)}><X size={20} aria-hidden="true" /></button></header>
        <div className="jr-health-guide-week"><button type="button" aria-label={L("Previous week", "আগের সপ্তাহ")} disabled={healthGuideWeek === 1} onClick={() => setHealthGuideWeek(value => value - 1)}><ArrowLeft size={18} aria-hidden="true" /></button><strong role="status">{L(`Week ${num(healthGuideWeek)}`, `সপ্তাহ ${bengaliNumber(healthGuideWeek)}`)}</strong><button type="button" aria-label={L("Next week", "পরের সপ্তাহ")} disabled={healthGuideWeek === 41} onClick={() => setHealthGuideWeek(value => value + 1)}><ChevronRight size={18} aria-hidden="true" /></button></div>
        {careForWeek(healthGuideWeek).length ? careForWeek(healthGuideWeek).map(item => <button type="button" className="jr-health-guide-topic" key={item.id} onClick={() => { setHealthGuideTrigger(null); setNoteStart(`${L.bn ? item.title : item.titleEn}: `); setNoteKind("symptom"); openTask("note"); }}><CalendarPlus size={18} aria-hidden="true" /><span><b>{L.bn ? item.title : item.titleEn}</b><small>{L(`Weeks ${num(item.firstWeek)}–${num(item.lastWeek)}`, `সপ্তাহ ${bengaliNumber(item.firstWeek)}–${bengaliNumber(item.lastWeek)}`)}</small></span><ChevronRight size={18} aria-hidden="true" /></button>) : <p>{L("There is no separate topic this week.", "এই সপ্তাহে আলাদা কোনো বিষয় নেই।")}</p>}
        <details><summary>{L(`All ${num(careGuideItems.length)} topics`, `সব ${bengaliNumber(careGuideItems.length)}টি বিষয়`)}</summary>{careGuideItems.map(item => <button type="button" className="jr-health-guide-topic" key={item.id} onClick={() => setHealthGuideWeek(item.firstWeek)}><CalendarPlus size={18} aria-hidden="true" /><span><b>{L.bn ? item.title : item.titleEn}</b><small>{L(`Weeks ${num(item.firstWeek)}–${num(item.lastWeek)}`, `সপ্তাহ ${bengaliNumber(item.firstWeek)}–${bengaliNumber(item.lastWeek)}`)}</small></span><ChevronRight size={18} aria-hidden="true" /></button>)}</details>
        <p className="text-sm text-pro-muted">{L("Educational. Your clinician will decide test timing and results.", "শিক্ষামূলক। পরীক্ষার সময় ও ফল চিকিৎসক ঠিক করবেন।")}</p>
      </AppDialog>
      <p className="flex flex-wrap items-start gap-2 border-t border-pro-border pt-4 text-sm text-pro-muted"><span className={ui.limitedTag}>{L("Preview", "পরীক্ষামূলক")}</span><span className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">{L("Entries here stay in your account, separate from entries in the demo. Nothing is sent to anyone.", "এখানে লেখা তথ্য আপনার অ্যাকাউন্টে থাকে; ডেমোতে লেখা তথ্য এখানে আসে না। কাউকে পাঠানো হয় না।")}</span></p>
      <nav className="jr-large-controls-dock" aria-label={L("Quick actions with large buttons", "বড় বোতামে দ্রুত কাজ")}>
        <button type="button" disabled={busy} onClick={() => viewingBaby && shownBabyId ? addForBaby(shownBabyId) : addForMother()} className={ui.primary}>+ {L("Measurement", "মাপ")}</button>
        <button type="button" disabled={busy} onClick={() => {
          if (viewingBaby && shownBabyId) {
            addForBaby(shownBabyId);
            setKind("note");
          } else openNote();
        }} className={ui.secondary}>+ {L("Note", "নোট")}</button>
        <Link href="/app/safety" className={`${ui.primary} jr-clay-button`}>{L("Help", "সাহায্য")}</Link>
      </nav>

    </div>
  );
}
