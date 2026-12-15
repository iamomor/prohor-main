"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Activity, CalendarDays, ChevronRight, Footprints, Gauge, HeartPulse, Moon, Pencil, Plus, Scale } from "lucide-react";
import { fieldState, fieldsFor, stageOn, type FieldPlace, type StageRecords } from "./life-stage";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";
import {
    buildDailyView, parseManualValue, visibleRows,
    type Connection, type DailyRow, type ImportedDay, type ManualEntry, type ManualMetric, type ManualWeight,
} from "./daily-view";
import { SleepWeek } from "./SleepWeek";
import { DEFAULT_TIME_ZONE, dayStatus, localDateIn, nextLocalMidnight } from "./day-status";

type SaveState = { status: "idle" | "pending" | "saving" | "saved" | "failed" | "invalid" | "conflict" | "closed"; text: string; stored?: number | null };
type Wellbeing = {
    days?: { date: string; minutes: number; start: string; end: string }[];
    steps?: { date: string; steps?: number; activeMinutes?: number }[];
    heart?: { date: string; average: number; min?: number; max?: number }[];
    weight?: { date: string; kilograms: number; measuredAt: string }[];
    resting?: { date: string; bpm: number }[];
};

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
    };
}

const shiftDate = (date: string, days: number) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);

/**
 * Jibonrekha's daily tracker: the mother's own entries and Google Health imports for one
 * day, each labelled with its source. Personal tracking only, not a clinical check-up.
 */
const skipKey = (date: string) => `prohor:jibonrekha:skipped:${date}`;
function readSkipped(date: string): string[] {
    if (typeof window === "undefined") return [];
    try { const value = JSON.parse(window.localStorage.getItem(skipKey(date)) ?? "[]"); return Array.isArray(value) ? value.filter(item => typeof item === "string") : []; }
    catch { return []; }
}

export function DailyTracker({ weights, googleConfigured, onAddWeight, records, selectedPregnancyId, onOpen, compact = false, onMore, bloodPressure = null, onAddReading }: {
    weights: ManualWeight[];
    googleConfigured: boolean;
    onAddWeight: () => void;
    /** The mother's own pregnancy and baby records: the only source of the day's stage. */
    records: StageRecords;
    selectedPregnancyId?: string | null;
    onOpen: (place: Exclude<FieldPlace, { type: "daily" }>) => void;
    /** Today summary: at most six tiles, no stage extras, a link to the full Wellbeing area. */
    compact?: boolean;
    /** Latest blood pressure the mother entered (Today tile only). */
    bloodPressure?: { value: string; at: string } | null;
    onAddReading?: () => void;
    onMore?: () => void;
}) {
    const t = useL();
    const id = useId();
    const [now, setNow] = useState(() => Date.now());
    // Asia/Dhaka until PROHOR has a timezone setting (see day-status.ts).
    const today = localDateIn(now, DEFAULT_TIME_ZONE);
    // Days the mother explicitly chose to correct after they closed.
    const [correcting, setCorrecting] = useState<Record<string, boolean>>({});
    // At local midnight the previous day closes and a new day opens, even if the page stays open.
    useEffect(() => {
        const timer = setTimeout(() => setNow(Date.now()), Math.max(1000, nextLocalMidnight(now, DEFAULT_TIME_ZONE) - Date.now() + 1000));
        return () => clearTimeout(timer);
    }, [now]);
    const [date, setDate] = useState(today);
    const [manual, setManual] = useState<ManualEntry[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [wellbeing, setWellbeing] = useState<Wellbeing | null>(null);
    const [connection, setConnection] = useState<{ state: Connection; scopes: string[]; lastSyncAt: string | null }>({ state: googleConfigured ? "never" : "not-configured", scopes: [], lastSyncAt: null });
    const [open, setOpen] = useState<Partial<Record<DailyRow["key"], boolean>>>({});
    const [fields, setFields] = useState<Partial<Record<ManualMetric, SaveState>>>({});
    const timers = useRef<Partial<Record<ManualMetric, ReturnType<typeof setTimeout>>>>({});
    const locale = t.bn ? "bn-BD" : "en-BD";
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
    const dayName = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

    const loadManual = useCallback(async (signal?: AbortSignal) => {
        const response = await fetch(`/api/jibonrekha/daily?from=${shiftDate(today, -29)}&to=${today}`, { cache: "no-store", signal });
        if (!response.ok) throw new Error("daily entries unavailable");
        setManual((await response.json()).entries);
        setLoadFailed(false);
    }, [today]);

    useEffect(() => {
        const controller = new AbortController();
        void fetch(`/api/jibonrekha/daily?from=${shiftDate(today, -29)}&to=${today}`, { cache: "no-store", signal: controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error("daily entries unavailable");
                setManual((await response.json()).entries);
                setLoadFailed(false);
            })
            .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); });
        if (googleConfigured) {
            void fetch("/api/google-health/connection", { cache: "no-store", signal: controller.signal }).then(response => response.ok ? response.json() : null).then(result => {
                if (!result) return;
                if (result.connection) setConnection({ state: "connected", scopes: result.connection.granted_scopes, lastSyncAt: result.connection.last_sync_at });
                else setConnection({ state: result.reconnect ? "reconnect" : "never", scopes: [], lastSyncAt: null });
            }).catch(() => undefined);
            // A failed import read leaves the imported column empty; manual tracking is unaffected.
            void fetch("/api/google-health/wellbeing?days=30", { cache: "no-store", signal: controller.signal })
                .then(response => response.ok ? response.json() : null).then(setWellbeing).catch(() => undefined);
        }
        return () => controller.abort();
    }, [googleConfigured, today]);

    const stage = stageOn(date, records, selectedPregnancyId);
    const stageFieldList = fieldsFor(stage);
    const dailyActive = new Set(stageFieldList.flatMap(field => field.place.type === "daily" ? [field.place.metric] : []));
    const [skipped, setSkipped] = useState<Record<string, string[]>>(() => ({ [today]: readSkipped(today) }));
    const skippedToday = skipped[date] ?? readSkipped(date);
    function toggleSkip(fieldId: string) {
        const next = skippedToday.includes(fieldId) ? skippedToday.filter(item => item !== fieldId) : [...skippedToday, fieldId];
        try { window.localStorage.setItem(skipKey(date), JSON.stringify(next)); } catch { /* still shown for this visit */ }
        setSkipped(state => ({ ...state, [date]: next }));
    }
    const allRows = visibleRows(buildDailyView({
        date, manual: manual ?? [], weights, imported: importedFor(date, wellbeing),
        connection: connection.state, grantedScopes: connection.scopes, lastSyncAt: connection.lastSyncAt, now,
    }));

    const deviceOnly = (key: DailyRow["key"]) => key === "resting_heart" || key === "heart_average";
    const rows = allRows.filter(row => deviceOnly(row.key) || (row.manualMetric ? dailyActive.has(row.manualMetric) : stageFieldList.some(field => field.id === row.key)));
    // Today shows five tiles, as in the redesign: sleep, steps, active minutes, pulse, then blood pressure.
    const pickCompact = (list: DailyRow[]) => {
        const heart = ["heart_average", "resting_heart", "pulse"].map(key => list.find(row => row.key === key)).find(row => row?.observations.length)
            ?? list.find(row => row.key === "pulse" || row.key === "heart_average" || row.key === "resting_heart");
        return [list.find(row => row.key === "sleep"), list.find(row => row.key === "steps"), list.find(row => row.key === "active_minutes"), heart]
            .filter((row): row is DailyRow => Boolean(row));
    };
    const compactRows = pickCompact(rows);
    const hasBpTile = bloodPressure !== null || Boolean(onAddReading);
    const tileTotal = compactRows.length + (hasBpTile ? 1 : 0);
    const dhakaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" });
    // Written tiles for one day, for the small count under each day chip. Blood pressure counts only on the day it was entered.
    const writtenOn = (day: string) => {
        const dayRows = visibleRows(buildDailyView({
            date: day, manual: manual ?? [], weights, imported: importedFor(day, wellbeing),
            connection: connection.state, grantedScopes: connection.scopes, lastSyncAt: connection.lastSyncAt, now,
        }));
        const filledTiles = pickCompact(dayRows.filter(row => deviceOnly(row.key) || (row.manualMetric ? dailyActive.has(row.manualMetric) : stageFieldList.some(field => field.id === row.key)))).filter(row => row.observations.length).length;
        return filledTiles + (bloodPressure && dhakaDay.format(new Date(bloodPressure.at)) === day ? 1 : 0);
    };
    const icon: Record<DailyRow["key"], typeof Moon> = { sleep: Moon, steps: Footprints, active_minutes: Activity, weight: Scale, pulse: HeartPulse, resting_heart: HeartPulse, heart_average: HeartPulse };
    const otherFields = stageFieldList.filter(field => field.place.type !== "daily" && field.id !== "weight");
    const cadenceText: Record<string, [string, string]> = {
        any_day: ["Any day you like", "যেকোনো দিন, ইচ্ছে হলে"], when_measured: ["Only when you actually measured it", "শুধু যখন সত্যিই মেপেছেন"],
        as_directed: ["Only if your clinician asked you to", "শুধু চিকিৎসক বললে"], when_it_happens: ["When it happens", "যখন ঘটে"],
    };
    const placeText: Record<string, [string, string]> = {
        measurement: ["Add measurement", "মাপ যোগ করুন"], note: ["Write a note", "নোট লিখুন"], visit: ["Record a visit", "ভিজিট লিখুন"],
        records: ["Open records", "নথি খুলুন"], baby: ["Open baby record", "শিশুর নথি খুলুন"], wellbeing: ["Open Shusthota", "সুস্থতা খুলুন"],
    };
    const stageText = stage.stage === "pregnancy"
        ? stage.dueDatePassedWithoutBirthRecord
            ? t("Stage: pregnancy record (the entered due date has passed; if your baby has been born, add the baby's record to update this)", "পর্যায়: গর্ভকালের নথি (লেখা সম্ভাব্য তারিখ পেরিয়েছে; শিশুর জন্ম হয়ে থাকলে শিশুর নথি যোগ করে এটি হালনাগাদ করুন)")
            : t(`Stage: pregnancy, week ${stage.week} (from your own dates)`, `পর্যায়: গর্ভকাল, ${number.format(stage.week ?? 0)} সপ্তাহ (আপনার দেওয়া তারিখ থেকে)`)
        : stage.stage === "after_birth"
            ? t(`Stage: after birth, ${stage.weeksSinceBirth} weeks (from the baby record)`, `পর্যায়: জন্মের পরে, ${number.format(stage.weeksSinceBirth ?? 0)} সপ্তাহ (শিশুর নথি থেকে)`)
            : t("Stage: no pregnancy recorded for this day", "পর্যায়: এই দিনের জন্য কোনো গর্ভকাল লেখা নেই");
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
        const parsed = parseManualValue(metric, text);
        if (!parsed.ok) { setFields(state => ({ ...state, [metric]: { status: "invalid", text } })); return; }
        const current = stored(metric);
        if (!force && (current?.value ?? null) === parsed.value) { setFields(state => ({ ...state, [metric]: { status: "idle", text } })); return; }
        setFields(state => ({ ...state, [metric]: { status: "saving", text } }));
        try {
            const response = await fetch("/api/jibonrekha/daily", {
                method: "PUT", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ date, metric, value: parsed.value, revision: current?.revision ?? null, ...(date !== today && correcting[date] ? { correction: true } : {}) }),
            });
            const result = await response.json();
            if (response.status === 409 && result.code === "day-closed") {
                // The day closed (for example at midnight) before this save arrived. Keep the text.
                setFields(state => ({ ...state, [metric]: { status: "closed", text } }));
                return;
            }
            if (response.status === 409) {
                // Someone else (another tab or device) saved first. Keep the typed text and show theirs.
                const theirs = result.entry as ManualEntry | null;
                setManual(list => [...(list ?? []).filter(entry => !(entry.local_date === date && entry.metric === metric)), ...(theirs ? [theirs] : [])]);
                setFields(state => ({ ...state, [metric]: { status: "conflict", text, stored: theirs?.value ?? null } }));
                return;
            }
            if (!response.ok) throw new Error("save failed");
            const entry = result.entry as ManualEntry | null;
            setManual(list => [...(list ?? []).filter(item => !(item.local_date === date && item.metric === metric)), ...(entry ? [entry] : [])]);
            setFields(state => ({ ...state, [metric]: { status: "saved", text } }));
        } catch {
            setFields(state => ({ ...state, [metric]: { status: "failed", text } }));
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
        if (field?.status === "pending") void save(metric, field.text);
    }

    function changeDate(next: string) {
        // Save anything still waiting before switching days, so no typed value is lost.
        for (const metric of Object.keys(fields) as ManualMetric[]) flush(metric);
        setFields({});
        setOpen({});
        setDate(next);
    }

    const label: Record<DailyRow["key"], [string, string]> = {
        sleep: ["Sleep", "ঘুম"], steps: ["Steps", "পদক্ষেপ"], active_minutes: ["Active minutes", "সক্রিয় মিনিট"], weight: ["Weight", "ওজন"],
        pulse: ["Pulse you measured", "আপনার মাপা নাড়ি"], resting_heart: ["Resting heart rate (device)", "বিশ্রামকালীন হৃদ্‌স্পন্দন (ডিভাইস)"],
        heart_average: ["Average heart rate (device)", "গড় হৃদ্‌স্পন্দন (ডিভাইস)"],
    };
    const hint: Partial<Record<ManualMetric, [string, string]>> = {
        sleep_minutes: ["Hours, e.g. 7.5 or 7:30", "ঘণ্টা, যেমন ৭.৫ বা ৭:৩০"], steps: ["Number of steps", "পদক্ষেপের সংখ্যা"],
        active_minutes: ["Minutes", "মিনিট"], pulse_bpm: ["Beats per minute", "প্রতি মিনিটে স্পন্দন"],
    };
    const unit = (value: number, unitName: string) => unitName === "min"
        ? t(`${number.format(Math.floor(value / 60))} h ${number.format(Math.round(value % 60))} min`, `${number.format(Math.floor(value / 60))} ঘণ্টা ${number.format(Math.round(value % 60))} মিনিট`)
        : unitName === "steps" ? `${number.format(value)} ${t("steps", "পদক্ষেপ")}` : `${number.format(value)} ${unitName === "kg" ? t("kg", "কেজি") : unitName}`;
    const minutesRow = (key: DailyRow["key"]) => key === "active_minutes";
    const stateText = (state?: SaveState) => !state ? "" : state.status === "pending" ? t("Not saved yet…", "এখনও সংরক্ষণ হয়নি…")
        : state.status === "saving" ? t("Saving…", "সংরক্ষণ হচ্ছে…") : state.status === "saved" ? t("Saved", "সংরক্ষিত")
        : state.status === "failed" ? t("Could not save. Your entry is kept here; try again.", "সংরক্ষণ হয়নি। আপনার লেখা এখানে রাখা আছে; আবার চেষ্টা করুন।")
        : state.status === "invalid" ? t("Check this value.", "মানটি আবার দেখুন।") : state.status === "conflict" ? t("This was changed somewhere else.", "এটি অন্য কোথাও বদলানো হয়েছে।")
        : state.status === "closed" ? t("This day has closed. Your text is kept; choose “Correct this day” to save it as a correction.", "এই দিনটি বন্ধ হয়ে গেছে। আপনার লেখা রাখা আছে; সংশোধন হিসেবে রাখতে “এই দিন সংশোধন করুন” বেছে নিন।") : "";

    const yesterday = shiftDate(date, -1);
    const yesterdayRows = visibleRows(buildDailyView({
        date: yesterday, manual: manual ?? [], weights, imported: importedFor(yesterday, wellbeing),
        connection: connection.state, grantedScopes: connection.scopes, lastSyncAt: connection.lastSyncAt, now,
    }));
    const amount = (key: DailyRow["key"], value: number, unitName: string) => minutesRow(key) ? `${number.format(value)} ${t("min", "মিনিট")}` : unit(value, unitName);
    function change(row: DailyRow) {
        const current = row.observations[0];
        const before = yesterdayRows.find(item => item.key === row.key)?.observations.find(item => item.unit === current?.unit);
        if (!current || !before) return null;
        const diff = current.value - before.value;
        if (diff === 0) return t("Same as yesterday", "গতকালের মতোই");
        const size = amount(row.key, Math.abs(diff), current.unit);
        return diff > 0 ? t(`${size} more than yesterday`, `গতকালের চেয়ে ${size} বেশি`) : t(`${size} less than yesterday`, `গতকালের চেয়ে ${size} কম`);
    }
    const filled = rows.filter(row => row.observations.length).length;

    return (
        <section aria-labelledby={id} className={`${ui.card} grid min-w-0 gap-4`}>
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div className="grid min-w-0 gap-0.5">
                    <h2 id={id} className="flex items-center gap-2 text-xl font-semibold"><CalendarDays className="size-5 text-pro-primary" aria-hidden="true" />{compact ? t("Today's wellbeing", "আজকের সুস্থতা") : t("Today at a glance", "আজকের এক নজর")}</h2>
                    <p className="text-sm text-pro-muted">{stageText}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {compact && connection.state !== "not-configured" && <a href="#google-health" className={`${connection.state === "connected" ? ui.tag : ui.limitedTag} no-underline`}>
                        {connection.state === "connected" ? t("Google Health connected", "Google Health সংযুক্ত") : connection.state === "reconnect" ? t("Google Health: reconnect", "Google Health: আবার সংযোগ") : t("Google Health not connected", "Google Health সংযুক্ত নয়")}</a>}
                    <span role="status" className={status.status === "no_measurements" ? ui.limitedTag : ui.tag}>{t(...statusText[status.status])} · {number.format(filled)}/{number.format(rows.length)}</span>

                </div>
            </header>

            <div role="group" aria-label={t("Choose a day", "দিন বাছুন")} className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
                {Array.from({ length: 7 }, (_, index) => shiftDate(today, -index)).map(day => <button key={day} type="button" aria-pressed={day === date} onClick={() => changeDate(day)}
                    className={`grid min-h-12 min-w-16 shrink-0 place-items-center rounded-field border-[1.5px] px-2.5 py-1 text-sm font-semibold transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus motion-reduce:transition-none ${day === date ? "border-pro-accent bg-pro-accent text-pro-on-accent" : "border-pro-border bg-pro-elevated hover:bg-pro-surface"}`}>
                    {day === today ? t("Today", "আজ") : dayName.format(new Date(day))}
                    {compact && manual && <i className="block text-xs font-normal not-italic opacity-80">{writtenOn(day) ? `${number.format(writtenOn(day))}/${number.format(tileTotal)}` : "—"}</i>}
                </button>)}
            </div>
            {date !== today && <p className="rounded-field bg-pro-surface p-3 text-sm">{t("You are writing or correcting an earlier day. Saved values stay on that day's date.", "আগের দিনের মান লিখছেন বা সংশোধন করছেন — সেভ হলে সেই দিনের তারিখেই থাকবে।")}</p>}
            {connection.state === "reconnect" && <p className="flex flex-wrap items-center gap-2"><span className={ui.limitedTag}>{t("Reconnect required: Google Health values below may be out of date.", "আবার সংযোগ প্রয়োজন: নিচের Google Health মান পুরোনো হতে পারে।")}</span>
                <a href="#google-health" className={`${ui.link} text-sm`}>{t("Reconnect Google Health", "Google Health আবার সংযুক্ত করুন")}</a></p>}
            {loadFailed && <p role="alert" className="rounded-field border border-pro-danger bg-pro-danger-soft p-3">{t("Your entries could not be loaded. Saving is paused until they load.", "আপনার লেখা আনা যায়নি। আনা না হওয়া পর্যন্ত সংরক্ষণ বন্ধ।")}
                <button type="button" className={`${ui.link} ml-2`} onClick={() => void loadManual().catch(() => setLoadFailed(true))}>{t("Try again", "আবার চেষ্টা করুন")}</button></p>}
            {status.closed && <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-pro-muted">{t("Closed for the day. Missing fields stay “Not recorded”.", "দিনটি বন্ধ। যা লেখা হয়নি তা “লেখা নেই” থাকে।")}</span>
                {locked ? <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => setCorrecting(state => ({ ...state, [date]: true }))}>{t("Correct this day", "এই দিন সংশোধন করুন")}</button>
                    : <span className="font-semibold">{t("Correcting this day", "এই দিন সংশোধন করা হচ্ছে")}</span>}
            </div>}

            <ul className={compact ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5" : "grid grid-cols-[repeat(auto-fill,minmax(min(100%,10.5rem),1fr))] gap-2.5"}>
                {(compact ? compactRows : rows).map(row => {
                    const field = row.manualMetric ? fields[row.manualMetric] : undefined;
                    const own = row.manualMetric ? stored(row.manualMetric) : undefined;
                    const inputId = `${id}-${row.key}`;
                    const main = row.observations[0];
                    const others = row.observations.slice(1);
                    const delta = change(row);
                    const editing = Boolean(row.manualMetric && manual && !locked && (open[row.key] || (field && field.status !== "idle")));
                    return <li key={row.key} className={`grid min-w-0 content-start gap-1.5 rounded-card border p-3 transition-colors duration-150 motion-reduce:transition-none ${main ? "border-pro-border bg-pro-surface" : "border-dashed border-pro-border bg-pro-elevated"}`}>
                        <p className="flex items-center justify-between gap-2 text-sm font-semibold text-pro-muted"><span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">{(() => { const Icon = icon[row.key]; return <Icon className="size-4 shrink-0 text-pro-primary" aria-hidden="true" />; })()}{t(...label[row.key])}</span>
                            {main && <span className="shrink-0 text-xs font-normal">{main.source === "google" ? "Google Health" : t("You", "আপনি")}</span>}</p>
                        {main ? <p className="text-2xl font-semibold leading-tight [overflow-wrap:anywhere]">{amount(row.key, main.value, main.unit)}
                            {main.label && <span className="ml-1 text-sm font-normal text-pro-muted">({main.label})</span>}</p>
                            : <p className="text-pro-muted">{t("Not recorded", "লেখা নেই")}</p>}
                        {delta && <p className="text-sm">{delta}</p>}
                        {main?.source === "google" && main.stale && <span className={`${ui.limitedTag} w-fit`}>{t("May be out of date", "পুরোনো হতে পারে")}</span>}
                        {others.map((observation, index) => <p key={index} className="text-sm text-pro-muted">
                            {observation.source === "google" ? "Google Health" : t("You", "আপনি")}: {amount(row.key, observation.value, observation.unit)}</p>)}
                        {main && <p className="text-xs text-pro-muted">{t("Updated", "হালনাগাদ")} {time.format(new Date(main.source === "google" ? main.measuredAt ?? connection.lastSyncAt ?? now : main.updatedAt))}</p>}

                        {row.manualMetric && manual && !locked && !editing && <button type="button" aria-expanded={false} aria-controls={inputId}
                            className={`${ui.link} mt-auto w-fit text-sm`} onClick={() => setOpen(state => ({ ...state, [row.key]: true }))}>
                            {own ? <><Pencil className="size-4" aria-hidden="true" />{t("Change", "বদলান")}</> : <><Plus className="size-4" aria-hidden="true" />{t("Write it", "নিজে লিখুন")}</>}
                            <span className="sr-only"> {t(...label[row.key])}</span></button>}
                        {editing && row.manualMetric && <div className="grid gap-1">
                            <label htmlFor={inputId} className="text-sm font-semibold">{t("Your value", "আপনার মান")}<span className={`${ui.hint} block font-normal`}>{t(...hint[row.manualMetric]!)}</span></label>
                            <input id={inputId} inputMode="decimal" autoComplete="off" autoFocus={open[row.key] === true && !field} className={`${ui.input} w-full`}
                                value={field?.text ?? (own ? display(row.manualMetric, own.value) : "")}
                                aria-invalid={field?.status === "invalid"} aria-describedby={`${inputId}-state`}
                                onChange={event => edit(row.manualMetric!, event.target.value)}
                                onBlur={() => flush(row.manualMetric!)} />
                            <div className="flex flex-wrap gap-2">
                                {field?.status === "conflict" && <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => void save(row.manualMetric!, field.text, true)}>{t("Keep mine", "আমারটি রাখুন")}</button>}
                                {field?.status === "failed" && <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => void save(row.manualMetric!, field.text, true)}>{t("Try again", "আবার চেষ্টা করুন")}</button>}
                            </div>
                            <p id={`${inputId}-state`} role="status" className={`text-sm ${field?.status === "failed" || field?.status === "invalid" || field?.status === "conflict" ? "text-pro-danger" : "text-pro-muted"}`}>
                                {stateText(field)}{field?.status === "conflict" && field.stored !== undefined && <> {field.stored === null ? t("It was cleared.", "এটি মুছে ফেলা হয়েছে।")
                                    : t(`Saved value: ${display(row.manualMetric, field.stored)}.`, `সংরক্ষিত মান: ${display(row.manualMetric, field.stored)}।`)}</>}
                            </p>
                        </div>}
                        {row.manualWeight && <button type="button" onClick={onAddWeight} className={`${ui.link} mt-auto w-fit text-sm`}><Plus className="size-4" aria-hidden="true" />{t("Add weight", "ওজন যোগ করুন")}</button>}
                    </li>;
                })}
                {compact && (bloodPressure !== null || onAddReading) && <li className={`grid min-w-0 content-start gap-1.5 rounded-card border p-3 ${bloodPressure ? "border-pro-border bg-pro-surface" : "border-dashed border-pro-border bg-pro-elevated"}`}>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-pro-muted"><Gauge className="size-4 shrink-0 text-pro-primary" aria-hidden="true" />{t("Blood pressure", "রক্তচাপ")}</p>
                    {bloodPressure ? <><p className="text-2xl font-semibold leading-tight">{bloodPressure.value} <span className="text-sm font-normal text-pro-muted">mmHg</span></p>
                        <p className="text-xs text-pro-muted">{t("You entered", "আপনার লেখা")} · {time.format(new Date(bloodPressure.at))}</p></>
                        : <p className="text-pro-muted">{t("Not recorded", "লেখা নেই")}</p>}
                    {onAddReading && <button type="button" onClick={onAddReading} className={`${ui.link} mt-auto w-fit text-sm`}><Plus className="size-4" aria-hidden="true" />{t("Add a reading", "মাপ লিখুন")}</button>}
                </li>}
            </ul>

            {connection.state === "never" && <p className="text-sm text-pro-muted">{t("Optional:", "ঐচ্ছিক:")}{" "}
                <a href="#google-health" className={ui.link}>{t("Connect Google Health", "Google Health সংযুক্ত করুন")}</a>{" "}
                {t("to fill sleep and steps from your devices.", "যাতে ডিভাইস থেকে ঘুম ও পদক্ষেপ নিজে থেকে আসে।")}</p>}

            {compact && onMore && <button type="button" onClick={onMore} className={`${ui.link} w-fit`}>{t("All measurements, trends and Google Health", "সব মাপ, প্রবণতা ও Google Health")}<ChevronRight className="size-4" aria-hidden="true" /></button>}
            {!compact && <SleepWeek today={today} manual={manual ?? []} google={wellbeing?.days ?? []} />}
            {!compact && otherFields.length > 0 && <details className="group rounded-field border border-pro-border">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-3 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
                    <span>{t("More you can record at this stage", "এই সময়ে আর যা লিখতে পারেন")} ({number.format(otherFields.length)})</span>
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
                                    {field.place.type === "wellbeing"
                                        ? <a href="/app/shusthota" className={`${ui.secondary} ${ui.small}`}>{t("Open Shusthota", "সুস্থতা খুলুন")}<ChevronRight className="size-4" aria-hidden="true" /></a>
                                        : <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => onOpen(field.place as Exclude<FieldPlace, { type: "daily" }>)}>{t(...placeText[field.place.type])}<ChevronRight className="size-4" aria-hidden="true" /></button>}
                                    {field.cadence !== "as_directed" && <button type="button" aria-pressed={state === "skipped"} className={`${ui.secondary} ${ui.small}`} onClick={() => toggleSkip(field.id)}>
                                        {state === "skipped" ? t("Undo skip", "বাদ দেওয়া ফেরান") : t("Skip for this day", "এই দিনের জন্য বাদ দিন")}</button>}
                                </div>
                            </li>;
                        })}
                    </ul>
                    <p className="text-sm text-pro-muted">{t("Skips are remembered on this device only. These suggestions are general information, not a diagnosis.", "বাদ দেওয়ার তথ্য শুধু এই ডিভাইসে থাকে। এই পরামর্শগুলো সাধারণ তথ্য, রোগনির্ণয় নয়।")}</p>
                </div>
            </details>}
            <p className="text-xs text-pro-muted">{t("Your own tracking, not a clinical check-up. A Google Health value never replaces one you wrote; both are kept. Blank means not recorded, not normal.",
                "এটি নিজের হিসাব, চিকিৎসকের চেকআপ নয়। Google Health-এর মান আপনার লেখা মান বদলায় না; দুটোই থাকে। ফাঁকা মানে লেখা হয়নি, স্বাভাবিক নয়।")}</p>
        </section>
    );
}
