"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronRight, Plus } from "lucide-react";
import { fieldState, fieldsFor, stageOn, type FieldPlace, type StageRecords } from "./life-stage";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";
import {
    buildDailyView, parseManualValue, visibleRows,
    type Connection, type DailyRow, type ImportedDay, type ManualEntry, type ManualMetric, type ManualWeight,
} from "./daily-view";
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

export function DailyTracker({ weights, googleConfigured, onAddWeight, records, selectedPregnancyId, onOpen }: {
    weights: ManualWeight[];
    googleConfigured: boolean;
    onAddWeight: () => void;
    /** The mother's own pregnancy and baby records: the only source of the day's stage. */
    records: StageRecords;
    selectedPregnancyId?: string | null;
    onOpen: (place: Exclude<FieldPlace, { type: "daily" }>) => void;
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

    return (
        <section aria-labelledby={id} className={`${ui.card} grid min-w-0 gap-4`}>
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div className="grid gap-1">
                    <h2 id={id} className="flex items-center gap-2 text-xl font-semibold"><CalendarDays className="size-5 text-pro-primary" aria-hidden="true" />{t("Daily tracker", "দৈনিক হিসাব")}</h2>
                    <p className="text-sm text-pro-muted">{t("Your own tracking for the day. Fill in only what you want; each field saves by itself. This is not a clinical check-up.",
                        "দিনের নিজের হিসাব। যা চান শুধু তা-ই লিখুন; প্রতিটি ঘর আলাদাভাবে সংরক্ষিত হয়। এটি চিকিৎসকের চেকআপ নয়।")}</p>
                </div>
                <label className="flex items-center gap-2 text-sm font-semibold">{t("Day", "দিন")}
                    <select className={`${ui.input} min-h-11 w-auto`} value={date} onChange={event => changeDate(event.target.value)}>
                        {Array.from({ length: 7 }, (_, index) => shiftDate(today, -index)).map(day => <option key={day} value={day}>
                            {day === today ? t("Today", "আজ") : dayName.format(new Date(day))}
                        </option>)}
                    </select>
                </label>
            </header>

            {connection.state === "reconnect" && <p className="flex flex-wrap items-center gap-2"><span className={ui.limitedTag}>{t("Reconnect required: Google Health values below may be out of date.", "আবার সংযোগ প্রয়োজন: নিচের Google Health মান পুরোনো হতে পারে।")}</span>
                <a href="#google-health" className={`${ui.link} text-sm`}>{t("Reconnect Google Health", "Google Health আবার সংযুক্ত করুন")}</a></p>}
            {connection.state === "never" && <p className="text-sm text-pro-muted">{t("Optional:", "ঐচ্ছিক:")}{" "}
                <a href="#google-health" className={ui.link}>{t("Connect Google Health", "Google Health সংযুক্ত করুন")}</a>{" "}
                {t("to fill sleep, steps and some measurements from your devices. You can always write them yourself instead.", "যাতে ডিভাইস থেকে ঘুম, পদক্ষেপ ও কিছু মাপ নিজে থেকে আসে। চাইলে সবসময় নিজেও লিখতে পারেন।")}</p>}
            {loadFailed && <p role="alert" className="rounded-field border border-pro-danger bg-pro-danger-soft p-3">{t("Your entries could not be loaded. Saving is paused until they load.", "আপনার লেখা আনা যায়নি। আনা না হওয়া পর্যন্ত সংরক্ষণ বন্ধ।")}
                <button type="button" className={`${ui.link} ml-2`} onClick={() => void loadManual().catch(() => setLoadFailed(true))}>{t("Try again", "আবার চেষ্টা করুন")}</button></p>}

            <p className="text-sm font-semibold">{stageText}</p>
            <div className="flex flex-wrap items-center gap-2" role="status">
                <span className={status.status === "in_progress" ? ui.tag : status.status === "no_measurements" ? ui.limitedTag : ui.tag}>{t(...statusText[status.status])}</span>
                {status.closed && <span className="text-sm text-pro-muted">{t("Closed for the day. Missing fields stay “Not recorded”. This is not a clinical check-up.", "দিনটি বন্ধ। যা লেখা হয়নি তা “লেখা নেই” থাকে। এটি চিকিৎসকের চেকআপ নয়।")}</span>}
                {status.closed && !locked && <span className="text-sm font-semibold">{t("Correcting this day", "এই দিন সংশোধন করা হচ্ছে")}</span>}
                {locked && <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => setCorrecting(state => ({ ...state, [date]: true }))}>{t("Correct this day", "এই দিন সংশোধন করুন")}</button>}
            </div>
            <ul className="grid gap-3">
                {rows.map(row => {
                    const field = row.manualMetric ? fields[row.manualMetric] : undefined;
                    const own = row.manualMetric ? stored(row.manualMetric) : undefined;
                    const inputId = `${id}-${row.key}`;
                    return <li key={row.key} className="grid gap-2 rounded-field border border-pro-border p-3 sm:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)] sm:items-start">
                        <p className="font-semibold">{t(...label[row.key])}</p>
                        <div className="grid min-w-0 gap-2">
                            {row.observations.length ? <ul className="grid gap-1">
                                {row.observations.map((observation, index) => <li key={index} className="flex flex-wrap items-center gap-2">
                                    <span className="text-lg font-semibold">{minutesRow(row.key) ? `${number.format(observation.value)} ${t("min", "মিনিট")}` : unit(observation.value, observation.unit)}</span>
                                    {observation.label && <span className="text-sm text-pro-muted">({observation.label})</span>}
                                    <span className={observation.source === "google" ? ui.tag : ui.tag}>{observation.source === "google" ? "Google Health" : t("Manual entry", "আপনি লিখেছেন")}</span>
                                    {observation.source === "google" && observation.stale && <span className={ui.limitedTag}>{t("May be out of date", "পুরোনো হতে পারে")}</span>}
                                    <span className="text-sm text-pro-muted">{t("Last updated", "সর্বশেষ হালনাগাদ")} {time.format(new Date(observation.source === "google"
                                        ? observation.measuredAt ?? connection.lastSyncAt ?? now : observation.updatedAt))}</span>
                                </li>)}
                            </ul> : <p className="text-pro-muted">{t("Not recorded", "লেখা নেই")}</p>}

                            {row.manualMetric && manual && <div className="grid gap-1">
                                <label htmlFor={inputId} className="text-sm font-semibold">{own ? t("Your value", "আপনার মান") : t("Add your own", "নিজে লিখুন")}
                                    <span className={`${ui.hint} ml-2`}>{t(...hint[row.manualMetric]!)}</span></label>
                                <div className="flex flex-wrap items-center gap-2">
                                    <input id={inputId} inputMode="decimal" autoComplete="off" className={`${ui.input} w-40`}
                                        value={field?.text ?? (own ? display(row.manualMetric, own.value) : "")}
                                        aria-invalid={field?.status === "invalid"} aria-describedby={`${inputId}-state`}
                                        readOnly={locked}
                                        onChange={event => edit(row.manualMetric!, event.target.value)}
                                        onBlur={() => flush(row.manualMetric!)} />
                                    {field?.status === "conflict" && <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => void save(row.manualMetric!, field.text, true)}>
                                        {t("Keep mine", "আমারটি রাখুন")}</button>}
                                    {(field?.status === "failed") && <button type="button" className={`${ui.secondary} ${ui.small}`} onClick={() => void save(row.manualMetric!, field.text, true)}>
                                        {t("Try again", "আবার চেষ্টা করুন")}</button>}
                                </div>
                                <p id={`${inputId}-state`} role="status" className={`text-sm ${field?.status === "failed" || field?.status === "invalid" || field?.status === "conflict" ? "text-pro-danger" : "text-pro-muted"}`}>
                                    {stateText(field)}{field?.status === "conflict" && field.stored !== undefined && <> {field.stored === null ? t("It was cleared.", "এটি মুছে ফেলা হয়েছে।")
                                        : t(`Saved value: ${display(row.manualMetric, field.stored)}.`, `সংরক্ষিত মান: ${display(row.manualMetric, field.stored)}।`)}</>}
                                </p>
                            </div>}
                            {row.manualWeight && <button type="button" onClick={onAddWeight} className={`${ui.link} w-fit text-sm`}><Plus className="size-4" aria-hidden="true" />{t("Add weight", "ওজন যোগ করুন")}</button>}
                        </div>
                    </li>;
                })}
            </ul>
            {otherFields.length > 0 && <section aria-labelledby={`${id}-stage`} className="grid gap-2">
                <h3 id={`${id}-stage`} className="font-semibold">{t("Other things you can record at this stage", "এই সময়ে আর যা লিখে রাখতে পারেন")}</h3>
                <p className="text-sm text-pro-muted">{t("All optional. Record only what applies to you, or skip it for this day.", "সবই ঐচ্ছিক। যা আপনার ক্ষেত্রে প্রযোজ্য শুধু তা লিখুন, অথবা এই দিনের জন্য বাদ দিন।")}</p>
                <ul className="grid gap-2">
                    {otherFields.map(field => {
                        const state = fieldState(field, stage, false, skippedToday.includes(field.id));
                        return <li key={field.id} className="flex flex-wrap items-center justify-between gap-2 rounded-field border border-pro-border p-3">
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
            </section>}
            <p className="text-sm text-pro-muted">{t("A value from Google Health never replaces one you wrote; both are kept. A blank field means not recorded, not normal.",
                "Google Health-এর মান কখনো আপনার লেখা মান বদলায় না; দুটোই থাকে। ফাঁকা ঘর মানে লেখা হয়নি, স্বাভাবিক নয়।")}</p>
        </section>
    );
}
