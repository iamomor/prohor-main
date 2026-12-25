"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Activity, ChevronRight, Heart, type LucideIcon } from "lucide-react";
import { DateField } from "./DateField";
import { SleepWeek } from "./SleepWeek";
import { fieldState, fieldsFor, stageOn, type FieldPlace, type StageRecords } from "./life-stage";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";
import { measurementStyle } from "./MaternalMeasurementCard";
import type { SavedPhoneMetric, SavedPhoneStep } from "@/lib/contracts/jibonrekha-phone";
import {
    buildDailyView, parseManualValue, visibleRows,
    type Connection, type DailyRow, type ImportedDay, type ManualEntry, type ManualMetric, type ManualWeight, type Observation,
} from "./daily-view";
import { BACKFILL_DAYS, DEFAULT_TIME_ZONE, dayStatus, localDateIn, nextLocalMidnight } from "./day-status";
import { MaternalHealthChart } from "./MaternalHealthChart";
import { resolveHealthDays, type HealthMetric } from "./health-history";
import { googleHealthGet } from "./google-health/fetch-cache";

const chartMetric: Record<ManualMetric, HealthMetric> = {
    sleep_minutes: "sleep", steps: "steps", active_minutes: "active_minutes", pulse_bpm: "pulse",
};

type SaveState = { status: "idle" | "pending" | "saving" | "saved" | "failed" | "invalid" | "conflict" | "closed"; text: string; stored?: number | null };
type Wellbeing = {
    days?: { date: string; minutes: number; start: string; end: string }[];
    steps?: { date: string; steps?: number; activeMinutes?: number }[];
    heart?: { date: string; average: number; min?: number; max?: number }[];
    weight?: { date: string; kilograms: number; measuredAt: string }[];
    resting?: { date: string; bpm: number }[];
    distance?: { date: string; meters: number }[];
    oxygen?: { date: string; percentage: number }[];
    exercise?: { date: string; minutes: number }[];
};
type GoogleConnectionResult = { connection?: { granted_scopes: string[]; last_sync_at: string | null } | null; reconnect?: boolean };

function importedFor(date: string, data: Wellbeing | null): ImportedDay | null {
    if (!data) return null;
    const sleep = data.days?.find(day => day.date === date);
    const move = data.steps?.find(day => day.date === date);
    const heart = data.heart?.find(day => day.date === date);
    const weight = data.weight?.find(day => day.date === date);
    const resting = data.resting?.find(day => day.date === date);
    return {
        ...(sleep && { sleep: { minutes: sleep.minutes, start: sleep.start, end: sleep.end } }),
        ...(move?.steps !== undefined && { steps: move.steps }),
        ...(move?.activeMinutes !== undefined && { activeMinutes: move.activeMinutes }),
        ...(heart && { heartAverage: { average: heart.average, min: heart.min, max: heart.max } }),
        ...(weight && { weightKg: { kilograms: weight.kilograms, measuredAt: weight.measuredAt } }),
        ...(resting && { restingBpm: resting.bpm }),
        distance: data.distance?.find(day => day.date === date)?.meters,
        oxygen: data.oxygen?.find(day => day.date === date)?.percentage,
        exercise: data.exercise?.find(day => day.date === date)?.minutes,
    };
}

const shiftDate = (date: string, days: number) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);

/**
 * Jibonrekha's daily tracker: the mother's own entries and Google Health imports for one
 * day, each labelled with its source. Personal tracking only, not a clinical check-up.
 */
const skipKey = (accountId: string, date: string) => `prohor:jibonrekha:skipped:${accountId}:${date}`;
function readSkipped(accountId: string, date: string): string[] {
    if (typeof window === "undefined") return [];
    try { const value = JSON.parse(window.localStorage.getItem(skipKey(accountId, date)) ?? "[]"); return Array.isArray(value) ? value.filter(item => typeof item === "string") : []; }
    catch { return []; }
}

export type DailyEditor = "sleep" | "steps" | "pulse" | "active_minutes";

export function DailyTracker({ accountId, weights, googleConfigured, onGoogleConnect, googleReadRevision = 0, showSleepWeek = false, onAddWeight, records, selectedPregnancyId, onOpen, compact = false, onMore, bloodPressure = [], onAddReading, onTodayProgress, onWeekProgress, initialEditor, initialDate, onEditDaily, historyOnly = false, editorOnly = false, feelingEntry, feelingEntries = [], dayNotes = [], manualHistory = [] }: {
    accountId: string;
    weights: ManualWeight[];
    googleConfigured: boolean;
    googleReadRevision?: number;
    showSleepWeek?: boolean;
    onAddWeight: (date: string) => void;
    /** The mother's own pregnancy and baby records: the only source of the day's stage. */
    records: StageRecords;
    selectedPregnancyId?: string | null;
    onOpen: (place: Exclude<FieldPlace, { type: "daily" }>) => void;
    /** Today summary: at most six tiles, no stage extras, a link to the full Wellbeing area. */
    compact?: boolean;
    /** Mother's paired readings, newest first. The tracker takes the selected day's latest entry. */
    bloodPressure?: readonly { value: string; at: string; source?: string }[];
    manualHistory?: { label: string; readings: { at: string; values: number[]; unit: string | null; source: string }[] }[];
    onAddReading?: (date: string) => void;
    onMore?: () => void;
    onGoogleConnect: () => void;
    onTodayProgress?: (progress: { written: number; total: number }) => void;
    onWeekProgress?: (progress: { written: number | null; skipped: number }) => void;

    historyOnly?: boolean;
    editorOnly?: boolean;
    dayNotes?: { id: string; occurred_at: string; note: string }[];
    feelingEntry?: { day: string; feeling: string } | null;
    feelingEntries?: readonly { day: string; feeling: string }[];
    initialEditor?: DailyEditor;
    initialDate?: string;
    onEditDaily?: (metric: DailyEditor, date: string) => void;
}) {
    const t = useL();
    const id = useId();
    const earlierDayTrigger = useRef<HTMLButtonElement>(null);
    const earlierDayInput = useRef<HTMLInputElement>(null);
    const [now, setNow] = useState(() => Date.now());
    // Asia/Dhaka until PROHOR has a timezone setting (see day-status.ts).
    const today = localDateIn(now, DEFAULT_TIME_ZONE);
    // Days the mother explicitly chose to correct after they closed.
    const [correcting, setCorrecting] = useState<Record<string, boolean>>(() => initialDate ? { [initialDate]: true } : {});
    // At local midnight the previous day closes and a new day opens, even if the page stays open.
    useEffect(() => {
        const timer = setTimeout(() => setNow(Date.now()), Math.max(1000, nextLocalMidnight(now, DEFAULT_TIME_ZONE) - Date.now() + 1000));
        return () => clearTimeout(timer);
    }, [now]);
    const [date, setDate] = useState(initialDate ?? today);
    const visibleDate = useRef(initialDate ?? today);
    const previousToday = useRef(today);
    useEffect(() => {
        // At midnight, a viewed date that was "today" advances; a deliberately chosen past day stays.
        if (previousToday.current !== today) {
            if (date === previousToday.current) setDate(today);
            previousToday.current = today;
        }
    }, [today, date]);
    useEffect(() => { visibleDate.current = date; }, [date]);
    const manualVersion = useRef(0);
    const [manual, setManual] = useState<ManualEntry[] | null>(null);
    const [phoneSteps, setPhoneSteps] = useState<SavedPhoneStep[]>([]);
    const [phoneMetrics, setPhoneMetrics] = useState<SavedPhoneMetric[]>([]);
    const [phoneError, setPhoneError] = useState(false);
    const [phoneAvailable, setPhoneAvailable] = useState(false);
    const [phoneRefresh, refreshPhone] = useState(0);
    const [loadFailed, setLoadFailed] = useState(false);
    const googleReadKey = `${accountId}:${today}`;
    const [googleRead, setGoogleRead] = useState<{ key: string; wellbeing: Wellbeing | null; authorization: GoogleConnectionResult | null | undefined } | null>(null);
    const currentGoogleRead = googleConfigured && googleRead?.key === googleReadKey ? googleRead : null;
    const wellbeing = currentGoogleRead?.wellbeing ?? null;
    const authorization = currentGoogleRead?.authorization;
    const connection: { state: Connection; scopes: string[]; lastSyncAt: string | null } = {
        state: !googleConfigured ? "not-configured" : authorization === undefined ? "checking" : authorization?.connection ? "connected" : authorization?.reconnect ? "reconnect" : "never",
        scopes: authorization?.connection?.granted_scopes ?? [],
        lastSyncAt: authorization?.connection?.last_sync_at ?? null,
    };
    const [open, setOpen] = useState<Partial<Record<DailyRow["key"], boolean>>>(() => initialEditor ? { [initialEditor]: true } : {});
    const [fields, setFields] = useState<Partial<Record<ManualMetric, SaveState>>>({});
    const timers = useRef<Partial<Record<ManualMetric, ReturnType<typeof setTimeout>>>>({});
    const locale = t.bn ? "bn-BD" : "en-BD";
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const dayName = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

    const loadManual = useCallback(async (signal?: AbortSignal) => {
        const version = manualVersion.current;
        const response = await fetch(`/api/jibonrekha/daily?from=${shiftDate(today, -BACKFILL_DAYS)}&to=${today}`, { cache: "no-store", signal });
        if (!response.ok) throw new Error("daily entries unavailable");
        const result = await response.json() as { entries: ManualEntry[]; phoneStatus?: "ready" | "error"; phoneSteps?: SavedPhoneStep[]; phoneMetrics?: SavedPhoneMetric[] };
        if (signal?.aborted) return;
        setPhoneAvailable(result.phoneStatus !== undefined);
        if (result.phoneSteps) setPhoneSteps(result.phoneSteps);
        if (result.phoneMetrics) setPhoneMetrics(result.phoneMetrics);
        setPhoneError(result.phoneStatus === "error");
        if (version !== manualVersion.current) return;
        setManual(result.entries);
        setLoadFailed(false);
    }, [today]);

    useEffect(() => {
        const controller = new AbortController();
        void Promise.resolve().then(() => {
            if (!controller.signal.aborted) return loadManual(controller.signal);
        }).catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
        return () => controller.abort();
    }, [loadManual, phoneRefresh]);

    useEffect(() => {
        const refresh = () => refreshPhone(version => version + 1);
        window.addEventListener("prohor:phone-sync-change", refresh);
        window.addEventListener("prohor:phone-records-updated", refresh);
        if (historyOnly) window.addEventListener("prohor:daily-entry-saved", refresh);
        if (phoneAvailable) window.addEventListener("focus", refresh);
        return () => {
            window.removeEventListener("prohor:phone-sync-change", refresh);
            window.removeEventListener("prohor:phone-records-updated", refresh);
            window.removeEventListener("prohor:daily-entry-saved", refresh);
            window.removeEventListener("focus", refresh);
        };
    }, [historyOnly, phoneAvailable]);

    useEffect(() => {
        if (!googleConfigured) return;
        const controller = new AbortController();
        const read = <T,>(path: string): Promise<T | null | undefined> =>
            googleHealthGet(path)
                .then(result => result.ok ? result.body as T : result.status === 401 || result.status === 403 ? null : undefined)
                .catch(() => undefined);
        void Promise.all([read<GoogleConnectionResult>("connection"), read<Wellbeing>("wellbeing?days=30")])
            .then(([authorization, wellbeing]) => {
                if (controller.signal.aborted) return;
                setGoogleRead(prior => {
                    const previous = prior?.key === googleReadKey ? prior : null;
                    return {
                        key: googleReadKey,
                        authorization: authorization === undefined ? previous?.authorization : authorization,
                        wellbeing: authorization === null ? null : wellbeing === undefined ? previous?.wellbeing ?? null : wellbeing,
                    };
                });
            });
        return () => controller.abort();
    }, [googleConfigured, googleReadKey, googleReadRevision]);

    const stage = stageOn(date, records, selectedPregnancyId);
    const stageFieldList = fieldsFor(stage);
    const dailyActive = new Set(stageFieldList.flatMap(field => field.place.type === "daily" ? [field.place.metric] : []));
    const [skipped, setSkipped] = useState<Record<string, string[]>>(() => ({ [today]: readSkipped(accountId, today) }));
    useEffect(() => {
        if (!onWeekProgress) return;
        const days = Array.from({ length: 7 }, (_, index) => shiftDate(today, -index));
        const written = manual === null ? null : days.filter(day => manual.some(entry => entry.local_date === day)).length;
        onWeekProgress({ written, skipped: days.filter(day => (skipped[day] ?? readSkipped(accountId, day)).length > 0).length });
    }, [accountId, manual, onWeekProgress, skipped, today]);
    const skippedToday = skipped[date] ?? readSkipped(accountId, date);
    function toggleSkip(fieldId: string) {
        const next = skippedToday.includes(fieldId) ? skippedToday.filter(item => item !== fieldId) : [...skippedToday, fieldId];
        try { window.localStorage.setItem(skipKey(accountId, date), JSON.stringify(next)); } catch { /* still shown for this visit */ }
        setSkipped(state => ({ ...state, [date]: next }));
    }
    const allRows = visibleRows(buildDailyView({
        date, manual: manual ?? [], weights, phoneSteps, phoneMetrics, imported: importedFor(date, wellbeing),
        connection: connection.state, grantedScopes: connection.scopes, lastSyncAt: connection.lastSyncAt, now,
    }));

    const deviceOnly = (key: DailyRow["key"]) =>
        key === "resting_heart" || key === "heart_average" || key === "oxygen_saturation" || key === "distance" || key === "exercise";
    const rows = allRows.filter(row => deviceOnly(row.key) || (row.manualMetric ? dailyActive.has(row.manualMetric) : stageFieldList.some(field => field.id === row.key)));
    // Today follows the four prototype tiles. Health retains the full daily metrics.
    const hasBpTile = stage.stage === "pregnancy" && Boolean(onAddReading);
    const pickCompact = (list: DailyRow[]) => {
        // Phone-imported heart/SpO2/distance belong on Today when they arrived today.
        const phoneToday = (["heart_average", "oxygen_saturation", "distance"] as const)
            .map(key => list.find(row => row.key === key && row.observations.some(observation => observation.source === "phone")));
        return [list.find(row => row.key === "sleep"), list.find(row => row.key === "steps"), ...phoneToday, ...(!compact ? [list.find(row => row.key === "active_minutes"), list.find(row => row.key === "pulse")] : []), ...(compact || !hasBpTile ? [list.find(row => row.key === "weight")] : [])]
            .filter((row): row is DailyRow => Boolean(row));
    };
    const compactRows = editorOnly ? allRows.filter(row => row.key === initialEditor) : pickCompact(rows);
    const tileTotal = compactRows.length + (hasBpTile ? 1 : 0);
    const dhakaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" });
    const pressureFor = (day: string) => bloodPressure.find(point => dhakaDay.format(new Date(point.at)) === day);
    const selectedPressure = pressureFor(date);
    // Written tiles for one day, for the small count under each day chip. Blood pressure counts only on the day it was entered.
    const writtenOn = (day: string) => {
        const dayRows = visibleRows(buildDailyView({
            date: day, manual: manual ?? [], weights, phoneSteps, phoneMetrics, imported: importedFor(day, wellbeing),
            connection: connection.state, grantedScopes: connection.scopes, lastSyncAt: connection.lastSyncAt, now,
        }));
        const filledTiles = pickCompact(dayRows.filter(row => row.manualMetric ? dailyActive.has(row.manualMetric) : stageFieldList.some(field => field.id === row.key)))
            .filter(row => row.observations.some(observation => observation.source === "manual")).length;
        return filledTiles + (hasBpTile && pressureFor(day) ? 1 : 0);
    };
    const otherFields = stageFieldList.filter(field => field.place.type !== "daily" && field.id !== "weight");
    const cadenceText: Record<string, [string, string]> = {
        any_day: ["Any day you like", "যেকোনো দিন, ইচ্ছে হলে"], when_measured: ["Only when you actually measured it", "শুধু যখন সত্যিই মেপেছেন"],
        as_directed: ["Only if your clinician asked you to", "শুধু চিকিৎসক বললে"], when_it_happens: ["When it happens", "যখন ঘটে"],
    };
    const recordedKeys = new Set(rows.filter(row => row.observations.length).map(row => row.key as string));
    const status = dayStatus({
        date, today, expected: ["sleep", "steps", "active_minutes"].filter(key => rows.some(row => row.key === key)),
        recorded: recordedKeys, anythingElse: rows.some(row => row.observations.length && !["sleep", "steps", "active_minutes"].includes(row.key)),
    });
    const locked = status.closed && !correcting[date];
    const statusText: Record<string, [string, string]> = {
        in_progress: ["In progress", "চলছে"], saved: ["Saved · closed for the day", "সংরক্ষিত · দিন বন্ধ"],
        partial: ["Partial · closed for the day", "আংশিক · দিন বন্ধ"], no_measurements: ["No measurements recorded", "কোনো মাপ লেখা হয়নি"],
    };
    const stored = (metric: ManualMetric) => manual?.find(entry => entry.local_date === date && entry.metric === metric);
    const display = (metric: ManualMetric, value: number) => metric === "sleep_minutes"
        ? `${number.format(Math.floor(value / 60))}:${String(Math.round(value % 60)).padStart(2, "0")}` : String(value);

    async function save(metric: ManualMetric, text: string, force = false) {
        const setSaveState = (result: SaveState) => {
            if (visibleDate.current === date) setFields(state => ({ ...state, [metric]: result }));
        };
        const parsed = parseManualValue(metric, text);
        if (!parsed.ok) { setSaveState({ status: "invalid", text }); return; }
        const current = stored(metric);
        if (!force && (current?.value ?? null) === parsed.value) { setSaveState({ status: "idle", text }); return; }
        if (parsed.value === null && current?.value != null &&
            !window.confirm(t("Clear this entry? The saved value will be deleted.", "এই লেখাটি মুছে ফেলবেন? সংরক্ষিত মানটি মুছে যাবে।"))) {
            setSaveState({ status: "idle", text: display(metric, current.value) });
            return;
        }
        setSaveState({ status: "saving", text });
        try {
            const response = await fetch("/api/jibonrekha/daily", {
                method: "PUT", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ date, metric, value: parsed.value, revision: current?.revision ?? null, ...(date !== today && correcting[date] ? { correction: true } : {}) }),
            });
            const result = await response.json();
            if (response.status === 409 && result.code === "day-closed") {
                // The day closed (for example at midnight) before this save arrived. Keep the text.
                setSaveState({ status: "closed", text });
                return;
            }
            if (response.status === 409) {
                // Someone else (another tab or device) saved first. Keep the typed text and show theirs.
                const theirs = result.entry as ManualEntry | null;
                manualVersion.current++;
                setManual(list => [...(list ?? []).filter(entry => !(entry.local_date === date && entry.metric === metric)), ...(theirs ? [theirs] : [])]);
                setSaveState({ status: "conflict", text, stored: theirs?.value ?? null });
                return;
            }
            if (!response.ok) throw new Error("save failed");
            const entry = result.entry as ManualEntry | null;
            manualVersion.current++;
            setManual(list => [...(list ?? []).filter(item => !(item.local_date === date && item.metric === metric)), ...(entry ? [entry] : [])]);
            window.dispatchEvent(new CustomEvent("prohor:daily-entry-saved", {
                detail: entry ? { metric: chartMetric[metric], date } : undefined,
            }));
            setSaveState({ status: "saved", text });
        } catch {
            setSaveState({ status: "failed", text });
        }
    }

    function edit(metric: ManualMetric, text: string) {
        setFields(state => ({ ...state, [metric]: { status: "pending", text } }));
        clearTimeout(timers.current[metric]);
        timers.current[metric] = setTimeout(() => void save(metric, text), 1200);
    }

    function flush(metric: ManualMetric) {
        const field = fields[metric];
        clearTimeout(timers.current[metric]);
        if (field?.status === "pending" || field?.status === "failed") { void save(metric, field.text); return; }
        if (field?.status === "invalid") {
            void save(metric, field.text);
            const rowKey = metric === "sleep_minutes" ? "sleep" : metric === "pulse_bpm" ? "pulse" : metric;
            document.getElementById(`${id}-${rowKey}`)?.focus();
            return;
        }
        const own = stored(metric);
        if (own || field?.text.trim()) setFields(state => ({ ...state, [metric]: { status: "saved", text: field?.text ?? display(metric, own!.value) } }));
        else setFields(state => ({ ...state, [metric]: { status: "invalid", text: field?.text ?? "" } }));
    }

    function flushAll() {
        for (const metric of Object.keys(fields) as ManualMetric[]) {
            clearTimeout(timers.current[metric]);
            const field = fields[metric];
            if (field?.status === "pending") void save(metric, field.text);
        }
    }
    const flushAllRef = useRef(flushAll);
    useEffect(() => { flushAllRef.current = flushAll; });
    useEffect(() => () => { flushAllRef.current(); }, []);

    function changeDate(next: string) {
        // Save anything still waiting before switching days, so no typed value is lost.
        flushAll();
        setFields({});
        setOpen(editorOnly && initialEditor ? { [initialEditor]: true } : {});
        visibleDate.current = next;
        setDate(next);
    }

    const label: Record<DailyRow["key"], [string, string]> = {
        sleep: ["Sleep", "ঘুম"], steps: ["Walking", "হাঁটা"], active_minutes: ["Movement", "নড়াচড়া"], weight: ["Weight", "ওজন"],
        pulse: ["Pulse", "নাড়ি"], resting_heart: ["Resting heart rate (device)", "বিশ্রামকালীন হৃদ্‌স্পন্দন (ডিভাইস)"],
        heart_average: ["Average heart rate (device)", "গড় হৃদ্‌স্পন্দন (ডিভাইস)"],
        oxygen_saturation: ["Latest blood oxygen (SpO₂)", "সর্বশেষ রক্তে অক্সিজেন (SpO₂)"],
        distance: ["Distance", "দূরত্ব"], exercise: ["Exercise duration", "ব্যায়ামের সময়"],
    };
    const hint: Partial<Record<ManualMetric, [string, string]>> = {
        sleep_minutes: ["Hours, e.g. 7.5 or 7:30", "ঘণ্টা, যেমন ৭.৫ বা ৭:৩০"], steps: ["Number of steps", "পদক্ষেপের সংখ্যা"],
        active_minutes: ["Minutes", "মিনিট"], pulse_bpm: ["Beats per minute", "প্রতি মিনিটে স্পন্দন"],
    };
    const unit = (value: number, unitName: string) => unitName === "min" && value >= 60
        ? `${number.format(Math.floor(Math.round(value) / 60))} ${t("h", "ঘণ্টা")} ${number.format(Math.round(value) % 60)} ${t("min", "মিনিট")}`
        : unitName === "min" ? `${number.format(value)} ${t("min", "মিনিট")}`
        : unitName === "steps" ? `${number.format(value)} ${t("steps", "পদক্ষেপ")}`
        : unitName === "m" ? `${number.format(value / 1000)} ${t("km", "কিমি")}`
        : `${number.format(value)} ${unitName}`;
    const minutesRow = (key: DailyRow["key"]) => key === "active_minutes";
    const stateText = (state?: SaveState) => !state ? "" : state.status === "pending" ? t("Not saved yet…", "এখনও সংরক্ষণ হয়নি…")
        : state.status === "saving" ? t("Saving…", "সংরক্ষণ হচ্ছে…") : state.status === "saved" ? t("Saved", "সংরক্ষিত")
        : state.status === "failed" ? t("Could not save. Your entry is kept here; try again.", "সংরক্ষণ হয়নি। আপনার লেখা এখানে রাখা আছে; আবার চেষ্টা করুন।")
        : state.status === "invalid" ? t("Check this value.", "মানটি আবার দেখুন।") : state.status === "conflict" ? t("This was changed somewhere else.", "এটি অন্য কোথাও বদলানো হয়েছে।")
        : state.status === "closed" ? t("This day has closed. Your text is kept; choose “Correct this day” to save it as a correction.", "এই দিনটি বন্ধ হয়ে গেছে। আপনার লেখা রাখা আছে; সংশোধন হিসেবে রাখতে “এই দিন সংশোধন করুন” বেছে নিন।") : "";

    const yesterday = shiftDate(date, -1);
    const yesterdayRows = visibleRows(buildDailyView({
        date: yesterday, manual: manual ?? [], weights, phoneSteps, phoneMetrics, imported: importedFor(yesterday, wellbeing),
        connection: connection.state, grantedScopes: connection.scopes, lastSyncAt: connection.lastSyncAt, now,
    }));
    const amount = (key: DailyRow["key"], value: number, unitName: string) => minutesRow(key) ? `${number.format(value)} ${t("min", "মিনিট")}` : unit(value, unitName);
    const sourceLabel = (point: Observation) => {
        if (point.source === "manual") return t("You entered", "আপনি লিখেছেন");
        if (point.source === "google") return "Google Health";
        const formatter = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: DEFAULT_TIME_ZONE });
        const saved = formatter.format(new Date(point.savedAt));
        const measured = point.measuredAt && formatter.format(new Date(point.measuredAt));
        const synthetic = point.origin === "test.prohor_sync" || point.origin === "test.wifi_acceptance";
        return [synthetic ? t("Synthetic smartwatch test", "ঘড়ির নমুনা পরীক্ষা") : t("Smartwatch · Health Connect", "ঘড়ি · হেলথ কানেক্ট"),
            measured && t(`Measured ${measured}`, `মাপ নেওয়া হয়েছে ${measured}`), t(`Saved ${saved}`, `সংরক্ষিত ${saved}`)].filter(Boolean).join(" · ");
    };
    function change(row: DailyRow) {
        const current = row.observations[0];
        const before = yesterdayRows.find(item => item.key === row.key)?.observations.find(item => item.unit === current?.unit && item.source === current.source);
        if (!current || !before) return null;
        const diff = current.value - before.value;
        if (diff === 0) return t("Same as yesterday", "গতকালের মতোই");
        const size = amount(row.key, Math.abs(diff), current.unit);
        return diff > 0 ? t(`${size} more than yesterday`, `গতকালের চেয়ে ${size} বেশি`) : t(`${size} less than yesterday`, `গতকালের চেয়ে ${size} কম`);
    }
    const writtenToday = onTodayProgress ? writtenOn(today) : 0;
    useEffect(() => { onTodayProgress?.({ written: writtenToday, total: tileTotal }); }, [onTodayProgress, writtenToday, tileTotal]);

    if (historyOnly) {
        const keys = ["sleep", "steps", "active_minutes", "pulse", "heart_average", "oxygen_saturation", "distance"] as const;
        const dayRows = keys.map(key => ({
            key, label: t(...label[key]), icon: measurementStyle[key]?.icon ?? Activity,
            values: allRows.find(row => row.key === key)?.observations ?? [],
        })).filter(row => row.values.length > 0 || ["sleep", "steps", "active_minutes", "pulse"].includes(row.key));
        const pressures = bloodPressure.filter(item => localDateIn(Date.parse(item.at)) === date);
        const absent = t("Not recorded", "লেখা নেই");
        const timestamp = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: DEFAULT_TIME_ZONE });
        const savedDetails = (point: Observation) => {
            const label = point.source === "phone" ? sourceLabel(point) : [
                sourceLabel(point),
                point.source === "manual" && `${t("Saved", "সংরক্ষিত")} ${timestamp.format(new Date(point.updatedAt))}`,
                point.source === "google" && point.stale && t("May be old", "পুরোনো হতে পারে"),
            ].filter(Boolean).join(" · ");
            return <details><summary>{t("Source details", "উৎসের বিবরণ")}</summary><p>{label}</p>
                {point.source === "phone" && point.origin && <p className="break-all">{point.origin}</p>}</details>;
        };
        const rowTitle = (Icon: LucideIcon, title: string) => <span className="jr-health-record-label"><Icon size={18} aria-hidden="true" />{title}</span>;
        const mood = feelingEntry?.day === date ? feelingEntry.feeling : feelingEntries.find(entry => entry.day === date)?.feeling;
        const entries = [
            ...dayRows.map(row => ({
                key: row.key, icon: row.icon, label: row.label, populated: row.values.length > 0,
                content: row.values.length ? row.values.map((point, index) => <div className="jr-health-record-value" key={index}>
                    <strong>{amount(row.key, point.value, point.unit)}</strong>
                    <span>{point.source === "phone" ? (point.origin === "test.prohor_sync" || point.origin === "test.wifi_acceptance"
                        ? t("Synthetic demo · Health Connect", "নমুনা তথ্য · Health Connect") : t("Smartwatch (Health Connect)", "ঘড়ি (Health Connect)")) : sourceLabel(point)}
                        {point.source === "phone" && point.measuredAt && <> ? <time dateTime={point.measuredAt}>{timestamp.format(new Date(point.measuredAt))}</time></>}</span>
                    {savedDetails(point)}
                </div>) : manual === null ? t("Loading…", "তথ্য আসছে…") : loadFailed ? t("Could not load entries", "লেখা আনা যায়নি") : absent,
            })),
            {
                key: "pressure", icon: Activity, label: t("Blood pressure", "রক্তচাপ"), populated: pressures.length > 0,
                content: pressures.length ? pressures.map(pressure => <div key={pressure.at + pressure.value} className="jr-health-record-value">
                    <strong>{t.bn ? pressure.value.replace(/\d/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]) : pressure.value} mmHg</strong>
                    <span>{pressure.source ?? t("Self entered", "নিজে লেখা")} · <time dateTime={pressure.at}>{timestamp.format(new Date(pressure.at))}</time></span>
                </div>) : absent,
            },
            ...manualHistory.map(({ label, readings }) => {
                const readingsOnDay = readings.filter(item => localDateIn(Date.parse(item.at)) === date);
                return { key: label, icon: Activity, label, populated: readingsOnDay.length > 0,
                    content: readingsOnDay.length ? readingsOnDay.map((item, index) => <div className="jr-health-record-value" key={index}>
                        <strong>{item.values.map(value => number.format(value)).join(" / ")} {item.unit}</strong>
                        <span>{item.source} · <time dateTime={item.at}>{timestamp.format(new Date(item.at))}</time></span>
                    </div>) : absent,
                };
            }),
            { key: "mood", icon: Heart, label: t("Mood", "মন"), populated: Boolean(mood), content: mood ?? absent },
        ];
        const shortDay = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: DEFAULT_TIME_ZONE });
        const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: DEFAULT_TIME_ZONE });
        return <section className="jr-health-panel jr-day-history jr-health-records grid gap-3" aria-labelledby={id} lang={t("en", "bn")}>
            <header className="jr-sec-h"><h2 id={id}>{t("Daily summary", "দিনের সারাংশ")}</h2>
                <time dateTime={date} className={ui.hint}>{dayName.format(new Date(date))}</time></header>
            <div className="jr-daystrip" role="group" aria-label={t('Choose a day', 'দিন বাছুন')}>
                {Array.from({ length: 7 }, (_, index) => shiftDate(today, -index)).map(day => {
                    const local = new Date(day + "T12:00:00+06:00");
                    return <button key={day} type="button" aria-pressed={date === day} aria-label={fullDate.format(local)} onClick={() => setDate(day)}>
                        <span>{day === today ? t("Today", "আজ") : shortDay.format(local)}</span>
                        <b>{number.format(Number(day.slice(-2)))}</b>
                    </button>;
                })}
            </div>
            <div className="jr-health-daily-values">
                <table className="jr-health-record-table">
                    <caption className="sr-only">{dayName.format(new Date(date))}</caption>
                    <thead><tr><th scope="col">{t("Measurement", "মাপ")}</th><th scope="col">{t("Value and source", "মান ও উৎস")}</th></tr></thead>
                    <tbody>{entries.map(entry => <tr key={entry.key}>
                        <th scope="row">{onEditDaily && (entry.key === "sleep" || entry.key === "steps" || entry.key === "active_minutes" || entry.key === "pulse") ? <button type="button" className="jr-health-day-entry" onClick={() => onEditDaily(entry.key as DailyEditor, date)}>{rowTitle(entry.icon, entry.label)}<span className="sr-only"> · {t("Write or correct", "লিখুন বা সংশোধন করুন")}</span></button> : rowTitle(entry.icon, entry.label)}</th><td>{entry.content}</td>
                    </tr>)}</tbody>
                </table>
            </div>
            {dayNotes.filter(note => localDateIn(Date.parse(note.occurred_at)) === date).map(note => <details key={note.id} className="jr-disclosure">
                <summary>{t("Note", "নোট")} · <time dateTime={note.occurred_at}>{timestamp.format(new Date(note.occurred_at))}</time></summary>
                <p className="whitespace-pre-wrap break-words">{note.note}</p>
            </details>)}
            {date !== today && onAddReading && <button type="button" className={ui.link} onClick={() => onAddReading(date)}>{t("Add a reading for this day", "এই দিনের মাপ লিখুন")}</button>}
        </section>;
    }

    const authorizedSleep = allRows.some(row => row.key === "sleep" && row.canImport) ? wellbeing?.days : undefined;
    return (<>
        <section id={compact ? undefined : "jr-daily-tracker"} tabIndex={compact ? undefined : -1} aria-labelledby={id} className={`grid min-w-0 gap-3 ${editorOnly ? "jr-tracker-editor-only" : ""} ${compact ? "jr-tracker-compact" : ""}`}>
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div className="grid min-w-0 gap-0.5">
                    <h2 id={id} className="font-semibold">{compact ? t("Today's body", "আজকের শরীর") : t("Today's wellbeing", "আজকের সুস্থতা")}</h2>
                    <p className="text-sm text-pro-muted">{dayName.format(new Date(date))} · {t("Write what you know. Every entry is optional.", "যেটা জানেন সেটা লিখুন — সবগুলো লিখতে হবে না।")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {compact && connection.state !== "not-configured" && <span className={connection.state === "connected" ? ui.tag : ui.limitedTag}>
                        {connection.state === "connected" ? t("Google Health connected", "Google Health সংযুক্ত") : connection.state === "reconnect" ? t("Google Health: reconnect", "Google Health: আবার সংযোগ") : connection.state === "checking" ? t("Checking…", "পরীক্ষা হচ্ছে…") : t("Google Health not connected", "Google Health সংযুক্ত নয়")}</span>}
                    <span role="status" className={ui.tag}>
                        {number.format(writtenOn(date))}/{number.format(tileTotal)} {t("written", "লেখা হয়েছে")}
                        <span className="sr-only"> · {t(...statusText[status.status])}</span>
                    </span>

                </div>
            </header>

            {date !== today && <p className="rounded-field bg-pro-surface p-3 text-sm">{t("You are writing or correcting an earlier day. Saved values stay on that day's date.", "আগের দিনের মান লিখছেন বা সংশোধন করছেন — সেভ হলে সেই দিনের তারিখেই থাকবে।")}</p>}
            {connection.state === "reconnect" && <p className="flex flex-wrap items-center gap-2"><span className={ui.limitedTag}>{t("Reconnect required: Google Health values below may be out of date.", "আবার সংযোগ প্রয়োজন: নিচের Google Health মান পুরোনো হতে পারে।")}</span>
                <button type="button" onClick={onGoogleConnect} className={`${ui.link} text-sm`}>{t("Reconnect Google Health", "Google Health আবার সংযুক্ত করুন")}</button></p>}
            {loadFailed && <p role="alert" className="rounded-field border border-pro-danger bg-pro-danger-soft p-3">{t("Your entries could not be loaded. Saving is paused until they load.", "আপনার লেখা আনা যায়নি। আনা না হওয়া পর্যন্ত সংরক্ষণ বন্ধ।")}
                <button type="button" className={`${ui.link} ml-2`} onClick={() => void loadManual().catch(() => setLoadFailed(true))}>{t("Try again", "আবার চেষ্টা করুন")}</button></p>}
            {editorOnly && manual === null && !loadFailed && <p role="status">{t("Loading your entry…", "আপনার মাপ আনা হচ্ছে…")}</p>}
            {status.closed && <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-pro-muted">{t("Closed for the day. Missing fields stay “Not recorded”.", "দিনটি বন্ধ। যা লেখা হয়নি তা “লেখা নেই” থাকে।")}</span>
                {locked ? <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => setCorrecting(state => ({ ...state, [date]: true }))}>{t("Correct this day", "এই দিন সংশোধন করুন")}</button>
                    : <span className="font-semibold">{t("Correcting this day", "এই দিন সংশোধন করা হচ্ছে")}</span>}
            </div>}

            <ul className="jr-track-grid">
                {compactRows.filter(row => !editorOnly || row.key === initialEditor).map(row => {
                    const field = row.manualMetric ? fields[row.manualMetric] : undefined;
                    const inputId = `${id}-${row.key}`;
                    const main = row.observations[0];
                    const delta = change(row);
                    const editing = Boolean(row.manualMetric && manual && !locked && open[row.key]);
                    const metric = row.manualMetric ? chartMetric[row.manualMetric] : undefined;
                    const week = { from: shiftDate(date, -6), to: date };
                    const weekDays = row.manualMetric && metric && !compact ? resolveHealthDays((manual ?? [])
                        .filter(entry => entry.metric === row.manualMetric && entry.local_date >= week.from && entry.local_date <= week.to)
                        .map(entry => ({ date: entry.local_date, metric, value: entry.value, source: "manual" as const }))) : [];
                    return <li key={row.key} data-metric={row.key}>
                        <button type="button" className={`jr-track-tile ${main ? "has" : ""}`} disabled={row.manualMetric ? !manual || locked : false}
                            id={!compact ? `jr-daily-edit-${row.key}` : `${inputId}-tile`} aria-expanded={row.manualMetric ? editing : undefined} aria-controls={editing ? inputId : undefined}
                            onClick={() => { if (row.manualWeight) { onAddWeight(date); return; } if (editing && row.manualMetric) flush(row.manualMetric); setOpen({ [row.key]: !editing }); }}>
                            <b>{t(...label[row.key])}</b>
                            {main ? <span className="text-xl font-semibold">{amount(row.key, main.value, main.unit)}</span> : <small className="text-pro-muted">{manual === null && !loadFailed ? t("Loading…", "তথ্য আসছে…") : t("Not recorded yet", "এখনো লেখা হয়নি")}</small>}
                            {delta && <small>{delta}</small>}
                            {main?.source === "google" && main.stale && <small>{t("May be out of date", "পুরোনো হতে পারে")}</small>}
                            {main ? <small className="text-pro-muted break-words">{sourceLabel(main)}{main.source === "manual" && ` · ${t("Press to change", "বদলাতে চাপুন")}`}</small>
                                : <span className="jr-track-add">+ {t("Write", "লিখুন")}</span>}
                            {row.observations.slice(1).map((point, index) => <small key={index} className="text-pro-muted break-words">{sourceLabel(point)}: {amount(row.key, point.value, point.unit)}</small>)}
                            {field && field.status !== "idle" && <small role="status">{stateText(field)}</small>}
                        </button>
                        {metric && weekDays.length > 0 && <div className="jr-track-trend" data-trend={row.key}>
                            <MaternalHealthChart days={weekDays} metric={metric} range={week} compact unit=""
                                format={value => number.format(value)} date={value => dayName.format(new Date(value))} />
                            <button type="button" className={ui.link} onClick={() => window.dispatchEvent(new CustomEvent("prohor:manual-trend", { detail: { metric, date } }))}>
                                {t("View trend", "পরিবর্তন দেখুন")}<span className="sr-only"> · {t(...label[row.key])}</span>
                            </button>
                        </div>}
                    </li>;
                })}
                {hasBpTile && <li><button type="button" className={`jr-track-tile ${selectedPressure ? "has" : ""}`} onClick={() => onAddReading?.(date)}>
                    <b>{t("Blood pressure", "রক্তচাপ")}</b>
                    {selectedPressure ? <><span className="text-xl font-semibold">{selectedPressure.value} <small className="font-normal">mmHg</small></span><small className="text-pro-muted">{t("You entered", "আপনি লিখেছেন")} · {t("Press to change", "বদলাতে চাপুন")}</small></>
                        : <><small className="text-pro-muted">{manual === null && !loadFailed ? t("Loading…", "তথ্য আসছে…") : t("Not recorded yet", "এখনো লেখা হয়নি")}</small><span className="jr-track-add">+ {t("Write", "লিখুন")}</span></>}
                </button></li>}
            </ul>

            {compactRows.filter(row => !editorOnly || row.key === initialEditor).map(row => {
                if (!row.manualMetric || !manual || locked || (!editorOnly && !open[row.key])) return null;
                const field = fields[row.manualMetric!];
                const own = stored(row.manualMetric!);
                const inputId = `${id}-${row.key}`;
                return <div key={row.key} className="jr-track-editor" role="group" aria-label={`${t(...label[row.key])} ${t("entry", "লিখুন")}`}>
                        <label htmlFor={inputId} className="font-semibold">{t(...label[row.key])}<span className={`${ui.hint} block font-normal`}>{t(...hint[row.manualMetric]!)}</span></label>
                        <div className="jr-track-entry flex flex-wrap items-center gap-2">
                            <input id={inputId} inputMode="decimal" autoComplete="off" autoFocus className={ui.input}
                                value={field?.text ?? (own ? display(row.manualMetric!, own.value) : "")}
                                aria-invalid={field?.status === "invalid"} aria-describedby={`${inputId}-state`}
                                onChange={event => edit(row.manualMetric!, event.target.value)} onBlur={() => flush(row.manualMetric!)} />
                            <button type="button" className={ui.primary} onClick={() => flush(row.manualMetric!)} disabled={field?.status === "saving"}>{t("Save", "রাখুন")}</button>
                            {!editorOnly && <button type="button" className={ui.link} onClick={() => { flush(row.manualMetric!); setOpen({}); document.getElementById(!compact ? `jr-daily-edit-${row.key}` : `${inputId}-tile`)?.focus(); }}>{t("Close", "বন্ধ করুন")}</button>}
                            {field?.status === "conflict" && <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => void save(row.manualMetric!, field.text, true)}>{t("Keep mine", "আমারটি রাখুন")}</button>}
                            {field?.status === "failed" && <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => void save(row.manualMetric!, field.text, true)}>{t("Try again", "আবার চেষ্টা করুন")}</button>}
                        </div>
                        <p id={`${inputId}-state`} role="status" className={`text-sm ${field?.status === "failed" || field?.status === "invalid" || field?.status === "conflict" ? "text-pro-danger" : "text-pro-muted"}`}>
                            {stateText(field)}{field?.status === "conflict" && field.stored !== undefined && <> {field.stored === null ? t("It was cleared.", "এটি মুছে ফেলা হয়েছে।")
                                : t(`Saved value: ${display(row.manualMetric!, field.stored)}.`, `সংরক্ষিত মান: ${display(row.manualMetric!, field.stored)}।`)}</>}
                        </p>
                    </div>;
            })}

            <div className="jr-tracker-earlier flex flex-wrap items-center gap-3 text-sm">
                <span className="text-pro-muted">{t("Missed an earlier day?", "আগের কোনো দিন লিখতে ভুলে গেছেন?")}</span>
                <DateField native={editorOnly} inputRef={earlierDayInput} name="selected-tracker-day" label={t("Earlier day", "আগের দিনের তথ্য")} hideLabel triggerRef={earlierDayTrigger}
                    value={date === today ? "" : date} min={shiftDate(today, -BACKFILL_DAYS)} max={shiftDate(today, -1)}
                    quickDays={[{ label: t("Yesterday", "গতকাল"), value: shiftDate(today, -1) }, { label: t("Day before", "পরশু"), value: shiftDate(today, -2) }, { label: t("A week ago", "এক সপ্তাহ আগে"), value: shiftDate(today, -7) }]}
                    rangeNote={t(`Any day in the last ${BACKFILL_DAYS} days.`, `গত ${number.format(BACKFILL_DAYS)} দিনের যেকোনো দিন লেখা যায়।`)} onChange={next => { if (!next || next < shiftDate(today, -BACKFILL_DAYS) || next >= today) return; setCorrecting(state => ({ ...state, [next]: true })); changeDate(next); }} />
                {date !== today && <button type="button" onClick={() => { changeDate(today); (earlierDayInput.current ?? earlierDayTrigger.current)?.focus(); }} className={ui.link}>{t("Back to today", "আজকে ফিরুন")}</button>}
            </div>

            {connection.state === "never" && <p className="text-sm text-pro-muted">{t("Optional:", "ঐচ্ছিক:")}{" "}
                <button type="button" onClick={onGoogleConnect} className={ui.link}>{t("Connect Google Health", "Google Health সংযুক্ত করুন")}</button>{" "}
                {t("to fill sleep and steps from your devices.", "যাতে ডিভাইস থেকে ঘুম ও পদক্ষেপ নিজে থেকে আসে।")}</p>}

            {compact && onMore && <button type="button" onClick={onMore} className={`${ui.link} w-fit`}>{t("All measurements, trends and Google Health", "সব মাপ, প্রবণতা ও Google Health")}<ChevronRight className="size-4" aria-hidden="true" /></button>}
            {!compact && !editorOnly && otherFields.length > 0 && <section className="grid gap-3">
                <h3 className="font-semibold">{t("More you can record at this stage", "এই পর্যায়ে আরও যা লেখা যায়")} ({number.format(otherFields.length)})</h3>
                <ul className="flex flex-wrap gap-2">{otherFields.map(field => <li key={field.id}>
                    {field.place.type === "wellbeing"
                        ? <a href="/app/shusthota" className={`${ui.secondary} ${ui.small}`}>{t(...field.label)}</a>
                        : <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => onOpen(field.place as Exclude<FieldPlace, { type: "daily" }>)}>{t(...field.label)}</button>}
                </li>)}</ul>
                <details className="group rounded-field border border-pro-border">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
                    <span>{t("Recording frequency and skips", "কখন লিখবেন ও দিনের জন্য বাদ দেওয়া")}</span>
                    <ChevronRight className="size-5 shrink-0 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <div className="grid gap-2 border-t border-pro-border p-3">
                    <p className="text-sm text-pro-muted">{t("All optional. Record only what applies to you, or skip it for this day.", "সবই ঐচ্ছিক। যা আপনার ক্ষেত্রে প্রযোজ্য শুধু তা লিখুন, অথবা এই দিনের জন্য বাদ দিন।")}</p>
                    <ul className="grid gap-2">
                        {otherFields.map(field => {
                            const state = fieldState(field, stage, false, skippedToday.includes(field.id));
                            return <li key={field.id} className="flex flex-wrap items-center justify-between gap-2 rounded-field bg-pro-surface p-3">
                                <div className="grid gap-0.5">
                                    <span className="font-semibold">{t(...field.label)}</span>
                                    <span className="text-sm text-pro-muted">{t(...cadenceText[field.cadence])}{state === "skipped" && <> · {t("Skipped for this day", "এই দিনের জন্য বাদ")}</>}</span>
                                    {field.warningSignsLink && <a href="/app/safety" className={`${ui.link} w-fit text-sm`}>{t("Warning signs and urgent help (Shonket)", "বিপদচিহ্ন ও জরুরি সাহায্য (সংকেত)")}</a>}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {field.cadence !== "as_directed" && <button type="button" aria-pressed={state === "skipped"} className={`${ui.secondary} ${ui.small}`} onClick={() => toggleSkip(field.id)}>
                                        {state === "skipped" ? t("Undo skip", "বাদ দেওয়া ফেরান") : t("Skip for this day", "এই দিনের জন্য বাদ দিন")}</button>}
                                </div>
                            </li>;
                        })}
                    </ul>
                    <p className="text-sm text-pro-muted">{t("Skips are remembered on this device only. These suggestions are general information, not a diagnosis.", "বাদ দেওয়ার তথ্য শুধু এই ডিভাইসে থাকে। এই পরামর্শগুলো সাধারণ তথ্য, রোগনির্ণয় নয়।")}</p>
                </div>
                </details>
            </section>}
            <p className="text-xs text-pro-muted">{t("Your own tracking, not a clinical check-up. A Google Health value never replaces one you wrote; both are kept. Blank means not recorded, not normal.",
                "এটি নিজের হিসাব, চিকিৎসকের চেকআপ নয়। Google Health-এর মান আপনার লেখা মান বদলায় না; দুটোই থাকে। ফাঁকা মানে লেখা হয়নি, স্বাভাবিক নয়।")}</p>
        </section>
        {showSleepWeek && phoneError && <p role="status" className={ui.hint}>{t("Some saved phone measurements could not be refreshed.", "ফোনের কিছু সংরক্ষিত মাপ আনা যায়নি।")}</p>}
        {showSleepWeek && <SleepWeek today={today} manual={manual ?? []} google={authorizedSleep ?? []} />}
    </>);
}
