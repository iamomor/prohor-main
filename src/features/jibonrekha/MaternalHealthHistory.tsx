"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Activity, ArrowUpRight, Watch, CalendarDays, Check, ChevronLeft, ChevronRight, Footprints, ListFilter, Moon, Plus, Search, X } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { filterHistory, type HistoryFilter } from "./history-source";
import { useL } from "./use-l";
import { ui } from "./jibonrekha-ui";
import { DailyBars } from "./google-health/TrendBars";
import { DateField } from "./DateField";
import { MaternalHealthChart } from "./MaternalHealthChart";
import { measurementStyle } from "./MaternalMeasurementCard";
import "./maternal-health-history.css";
import { type PregnancyDateRecord } from "./account-journey";
import { additiveMetrics, healthRangeDays, pregnancyHealthRange, priorHealthRange, rollingHealthRange, shiftHealthDate, summarizeHealth, type ConnectedSession, type HealthDay, type HealthMetric, type HealthPoint, type HealthRange } from "./health-history";

const metrics: Record<HealthMetric, [string, string, string]> = {
    hemoglobin: ["Hemoglobin", "হিমোগ্লোবিন", "g/dL"],
    glucose_mmol: ["Glucose (mmol/L)", "গ্লুকোজ (mmol/L)", "mmol/L"],
    glucose_mg: ["Glucose (mg/dL)", "গ্লুকোজ (mg/dL)", "mg/dL"],
    temperature: ["Temperature", "তাপমাত্রা", "°C"],
    fetal_heart_rate: ["Fetal heart rate", "গর্ভস্থ শিশুর হৃদ্‌স্পন্দন", "BPM"],
    steps: ["Steps", "পদক্ষেপ", ""], sleep: ["Sleep", "ঘুম", "min"], heart_average: ["Average maternal heart rate", "মায়ের গড় হৃদ্‌স্পন্দন", "BPM"],
    blood_pressure: ["Blood pressure", "রক্তচাপ", "mmHg"], oxygen_saturation: ["Oxygen saturation", "অক্সিজেন স্যাচুরেশন", "%"],
    exercise: ["Exercise duration", "ব্যায়ামের সময়", "min"], distance: ["Distance", "দূরত্ব", "m"], weight: ["Weight", "ওজন", "kg"],
    resting_heart: ["Resting heart rate", "বিশ্রামের হৃদ্‌স্পন্দন", "BPM"], pulse: ["Spot pulse", "একবারের নাড়ির মাপ", "BPM"],
    active_minutes: ["Active minutes", "সক্রিয় মিনিট", "min"], energy: ["Active energy", "সক্রিয় শক্তি", "kcal"],
    heart_latest: ["Latest maternal heart rate", "মায়ের সর্বশেষ হৃদ্‌স্পন্দন", "BPM"], heart_min: ["Minimum maternal heart rate", "মায়ের সর্বনিম্ন হৃদ্‌স্পন্দন", "BPM"],
    heart_max: ["Maximum maternal heart rate", "মায়ের সর্বোচ্চ হৃদ্‌স্পন্দন", "BPM"], hrv: ["Heart rate variability", "হৃদ্‌স্পন্দনের তারতম্য", "ms"],
    hrv_deep: ["Deep-sleep RMSSD", "গভীর ঘুমের RMSSD", "ms"],
};
const measurementGroups = [
    { label: ["Activity", "চলাফেরা"], items: ["steps", "distance", "exercise", "active_minutes", "energy"] },
    { label: ["Heart and circulation", "হৃদ্‌স্পন্দন ও রক্তসঞ্চালন"], items: ["heart_average", "resting_heart", "pulse", "blood_pressure", "heart_latest", "heart_min", "heart_max", "hrv"] },
    { label: ["Sleep and oxygen", "ঘুম ও অক্সিজেন"], items: ["sleep", "oxygen_saturation", "hrv_deep"] },
    { label: ["Body and pregnancy", "শরীর ও গর্ভকাল"], items: ["weight", "temperature", "hemoglobin", "glucose_mmol", "glucose_mg", "fetal_heart_rate"] },
] as const satisfies readonly { label: readonly [string, string]; items: readonly HealthMetric[] }[];
const metricOptions = measurementGroups.flatMap(group => [...group.items]);

function MeasurementChooser({ open, trigger, selected, onSelect, onClose }: {
    open: boolean;
    trigger: HTMLButtonElement | null;
    selected: HealthMetric;
    onSelect: (metric: HealthMetric) => void;
    onClose: () => void;
}) {
    const t = useL();
    const id = useId();
    const [search, setSearch] = useState("");
    const results = useRef<HTMLDivElement>(null);
    const query = search.normalize("NFKC").toLowerCase().trim();
    const groups = measurementGroups.map(({ label, items }, index) => ({
        label: t(label[0], label[1]),
        id: `${id}-group-${index}`,
        items: [...items].filter(item => {
            const [english, bangla, unit] = metrics[item];
            return [english, bangla, unit].some(value => value.normalize("NFKC").toLowerCase().includes(query));
        }),
    })).filter(group => group.items.length);
    function close() {
        setSearch("");
        onClose();
    }
    return <AppDialog bare open={open} onClose={close} labelledBy={`${id}-title`} returnFocusTo={trigger} className="jr-measurement-dialog">
        <div className="jr-measurement-dialog-layout">
            <header className="jr-measurement-dialog-heading">
                <h2 id={`${id}-title`}>{t("Choose a measurement", "মাপ বেছে নিন")}</h2>
                <button type="button" className="jr-measurement-close" aria-label={t("Close measurements", "মাপের তালিকা বন্ধ করুন")} onClick={close}><X size={20} aria-hidden="true" /></button>
            </header>
            <label className="jr-measurement-search">
                <span>{t("Search measurements", "মাপ খুঁজুন")}</span>
                <input type="search" value={search} onChange={event => {
                    setSearch(event.target.value);
                    if (results.current) results.current.scrollTop = 0;
                }} />
            </label>
            <div ref={results} className="jr-measurement-results">
                {groups.length === 0 && <p role="status">{t("No measurements match your search.", "এই নামে কোনো মাপ পাওয়া যায়নি।")}</p>}
                {groups.map(group => <section key={group.id} aria-labelledby={group.id}>
                    <h3 id={group.id} tabIndex={-1}>{group.label}</h3>
                    <ul>{group.items.map(item => { const Icon = measurementStyle[item]?.icon ?? Activity; return <li key={item}>
                        <button type="button" aria-pressed={selected === item} onClick={() => { onSelect(item); close(); }}>
                            <Icon size={20} aria-hidden="true" /><span>{t(metrics[item][0], metrics[item][1])}<small>{metrics[item][2]}</small></span>{selected === item && <Check size={18} aria-hidden="true" />}
                        </button>
                    </li>; })}</ul>
                </section>)}
            </div>
        </div>
    </AppDialog>;
}
const overview: HealthMetric[] = ["steps", "heart_average", "sleep", "blood_pressure", "oxygen_saturation", "exercise", "distance", "resting_heart", "weight"];
const sleepStageLabels: Record<string, [string, string]> = {
    AWAKE: ["Awake", "জেগে থাকা"], LIGHT: ["Light sleep", "হালকা ঘুম"], DEEP: ["Deep sleep", "গভীর ঘুম"],
    REM: ["REM sleep", "আরইএম ঘুম"], ASLEEP: ["Asleep", "ঘুম"], RESTLESS: ["Restless", "অস্থির ঘুম"],
};
type HistoryResult = { days: HealthDay[]; sessions?: ConnectedSession[]; today: string; unavailable: string[]; synthetic?: boolean };

function storedSelection(key: string, day: string) {
    const fallback = { period: "7", metric: null as HealthMetric | null, range: { from: shiftHealthDate(day, -6), to: day } };
    if (typeof window === "undefined") return fallback;
    try {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as typeof fallback | null;
        if (!saved || (saved.metric !== null && !metricOptions.includes(saved.metric)) || !/^\d{4}-\d{2}-\d{2}$/u.test(saved.range?.from) ||
            !/^\d{4}-\d{2}-\d{2}$/u.test(saved.range?.to) || !(healthRangeDays(saved.range) >= 1 && healthRangeDays(saved.range) <= 366)) return fallback;
        return { ...saved, range: rollingHealthRange(saved.period, day, saved.range) };
    } catch { return fallback; }
}

export function HealthHistory({ accountId, pregnancy, birth, revision, day, phoneEnabled, onConnections, onAddReading, latest }: {
    accountId: string; pregnancy?: PregnancyDateRecord & { id: string }; birth?: string | null; revision: number; day: string;
    phoneEnabled: boolean; onConnections: () => void; onAddReading: (metric: HealthMetric) => void; latest: ReactNode;
}) {
    const t = useL();
    const id = useId();
    const detail = useRef<HTMLHeadingElement>(null);
    const [detailOpen, setDetailOpen] = useState(false);
    const [detailTrigger, setDetailTrigger] = useState<HTMLButtonElement | null>(null);
    function openDetail(item: HealthMetric, trigger: HTMLButtonElement | null) {
        setDetailTrigger(trigger);
        setMetric(item);
        setDetailOpen(true);
    }
    const [filterTrigger, setFilterTrigger] = useState<HTMLButtonElement | null>(null);
    const closeCalendar = () => setFilterTrigger(null);
    const selectionKey = `prohor-health-range/${accountId}/${pregnancy?.id ?? "none"}`;
    const [initial] = useState(() => storedSelection(selectionKey, day));
    const [period, setPeriod] = useState(initial.period);
    const [range, setRange] = useState<HealthRange>(initial.range);
    const [draft, setDraft] = useState(range);
    const [metricChoice, setMetric] = useState(initial.metric);
    const [chooserTrigger, setChooserTrigger] = useState<HTMLButtonElement | null>(null);
    const [refresh, setRefresh] = useState(0);
    const [response, setResponse] = useState<{ key: string; data?: HistoryResult } | null>(null);
    const [rangeError, setRangeError] = useState(false);
    const [sync, setSync] = useState<{ state?: string; lastSavedAt?: string | null } | null>();
    const pregnancyId = period.startsWith("pregnancy") ? pregnancy?.id : undefined;
    const key = `${range.from}/${range.to}/${pregnancyId ?? ""}`;
    const data = response?.key === key ? response.data : undefined;
    const [sourceFilter, setSourceFilter] = useState<HistoryFilter>("all");
    const [savedReading, setSavedReading] = useState<{ metric: HealthMetric; date: string }>();
    const [pulseSave, setPulseSave] = useState<"idle" | "saving" | "saved" | "failed">("idle");
    const [trendDate, setTrendDate] = useState("");
    const days = filterHistory(data?.days ?? [], sourceFilter);
    const inRange = days.filter(row => row.date >= range.from && row.date <= range.to);
    const recorded = new Set(inRange.filter(row => row.primary.length > 0).map(row => row.metric));
    const ordered = [...overview, ...metricOptions.filter(item => !overview.includes(item))];
    const phoneMetrics = new Set(inRange.filter(row => row.primary.some(point => point.source === "phone" || point.source === "bluetooth")).map(row => row.metric));
    const metric = metricChoice ?? "sleep";
    const sessions = (data?.sessions ?? []).filter(row => sourceFilter === "all" || row.source === sourceFilter);
    useEffect(() => {
        try { sessionStorage.setItem(selectionKey, JSON.stringify({ period, metric: metricChoice, range })); } catch { /* range stays available during this visit */ }
    }, [selectionKey, period, metricChoice, range]);

    useEffect(() => {
        const refreshSaved = () => setRefresh(value => value + 1);
        const dailySaved = (event: Event) => {
            refreshSaved();
            setSavedReading((event as CustomEvent<typeof savedReading>).detail);
        };
        window.addEventListener("prohor:phone-sync-change", refreshSaved);
        window.addEventListener("prohor:daily-entry-saved", dailySaved);
        return () => {
            window.removeEventListener("prohor:phone-sync-change", refreshSaved);
            window.removeEventListener("prohor:daily-entry-saved", dailySaved);
        };
    }, []);
    useEffect(() => {
        const showTrend = (event: Event) => {
            const { metric, date, source } = (event as CustomEvent<{ metric: HealthMetric; date: string; source?: HistoryFilter }>).detail;
            setMetric(metric);
            setTrendDate(date);
            setDetailTrigger(document.activeElement instanceof HTMLButtonElement ? document.activeElement : null);
            setDetailOpen(true);
            setSourceFilter(source ?? "manual");
            if (date < range.from || date > range.to || pregnancyId) {
                const next = { from: shiftHealthDate(date, -6), to: date };
                setRange(next);
                setDraft(next);
                setPeriod("custom");
            }

        };
        window.addEventListener("prohor:manual-trend", showTrend);
        return () => window.removeEventListener("prohor:manual-trend", showTrend);
    }, [range, pregnancyId, id]);
    useEffect(() => {
        const controller = new AbortController();
        const params = new URLSearchParams({ from: range.from, to: range.to });
        if (pregnancyId) params.set("pregnancy", pregnancyId);
        void fetch(`/api/jibonrekha/health-history?${params}`, { cache: "no-store", signal: controller.signal })
            .then(async result => { if (!result.ok) throw Error("history"); return await result.json() as HistoryResult; })
            .then(result => { if (!controller.signal.aborted) setResponse({ key, data: result }); })
            .catch(() => { if (!controller.signal.aborted) setResponse({ key }); });
        return () => controller.abort();
    }, [key, pregnancyId, range.from, range.to, refresh, revision]);
    useEffect(() => {
        if (!phoneEnabled) return;
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let pending = false;
        let lastSaved: string | null | undefined;
        const check = async () => {
            clearTimeout(timer);
            if (pending || document.hidden || controller.signal.aborted) return;
            pending = true;
            try {
                const result = await fetch("/api/jibonrekha/phone-sync", {
                    cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
                });
                if (!result.ok) throw Error("phone status");
                const payload = await result.json() as { connection?: { state?: string; lastSavedAt?: string | null } };
                if (controller.signal.aborted) return;
                setSync(payload.connection ?? null);
                if (payload.connection) {
                    const saved = payload.connection.lastSavedAt ?? null;
                    if (lastSaved !== saved && (saved !== null || lastSaved !== undefined)) {
                        setRefresh(value => value + 1);
                        window.dispatchEvent(new Event("prohor:phone-records-updated"));
                    }
                    lastSaved = saved;
                }
            } catch {
                if (!controller.signal.aborted) setSync(previous => previous?.lastSavedAt ? { lastSavedAt: previous.lastSavedAt } : null);
            } finally {
                pending = false;
                if (!document.hidden && !controller.signal.aborted) timer = setTimeout(check, 20_000);
            }
        };
        const onVisibility = () => {
            if (document.hidden) clearTimeout(timer);
            else void check();
        };
        void check();
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("online", onVisibility);
        window.addEventListener("focus", onVisibility);
        return () => {
            controller.abort();
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("online", onVisibility);
            window.removeEventListener("focus", onVisibility);
        };
    }, [accountId, phoneEnabled]);

    function select(next: string, selected: HealthRange | null) {
        if (!selected || selected.from > selected.to || healthRangeDays(selected) > 366) { setRangeError(true); return false; }
        setRangeError(false);
        setPeriod(next);
        setRange(selected);
        setDraft(selected);
        return true;
    }
    const name = (item: HealthMetric) => t(metrics[item][0], metrics[item][1]);
    const number = (value: number) => new Intl.NumberFormat(t("en", "bn-BD"), { maximumFractionDigits: 1 }).format(value);
    const date = (value: string) => new Intl.DateTimeFormat(t("en", "bn-BD"), {
        month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    }).format(new Date(value));
    const compactDate = (value: string) => new Intl.DateTimeFormat(t("en", "bn-BD"), {
        month: "short", day: "numeric", timeZone: "UTC",
    }).format(new Date(value));
    const instant = (value: string) => new Intl.DateTimeFormat(t("en", "bn-BD"), {
        dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka",
    }).format(new Date(value));
    const displayUnit = (item: HealthMetric) => item === "distance" ? t("km", "কিমি")
        : item === "sleep" ? t("min", "মিনিট") : t(metrics[item][2], metrics[item][2] === "min" ? "মিনিট" : metrics[item][2]);
    const displayNumber = (value: number, item: HealthMetric) => item === "glucose_mmol"
        ? new Intl.NumberFormat(t("en", "bn-BD"), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
        : number(item === "distance" ? value / 1000 : value);
    const reading = (value: number, item: HealthMetric, second?: number): [string, string] => {
        if (item === "sleep" && Math.abs(value) >= 60) {
            const minutes = Math.round(Math.abs(value));
            return [`${value < 0 ? "−" : ""}${number(Math.floor(minutes / 60))} ${t("h", "ঘণ্টা")} ${number(minutes % 60)}`, displayUnit(item)];
        }
        return [displayNumber(value, item) + (second === undefined ? "" : ` / ${number(second)}`), displayUnit(item)];
    };
    const measure = (value: number, item: HealthMetric, second?: number) => reading(value, item, second).filter(Boolean).join(" ");
    const statistic = (value: number, second?: number) => (metric === "glucose_mmol" ? displayNumber(value, metric) : number(metric === "sleep" ? value / 60 : metric === "distance" ? value / 1000 : value)) + (second === undefined ? "" : ` / ${number(second)}`) + ` ${metric === "sleep" ? t("h", "ঘণ্টা") : displayUnit(metric)}`;
    const provider = (point: HealthPoint) => point.provenance === "reviewed-report" ? t("Reviewed report", "যাচাই করা রিপোর্ট") : ({ google: "Google Health", phone: t("Smartwatch (Health Connect)", "ঘড়ি (Health Connect)"), manual: t("Manual entry", "নিজের লেখা"),
        clinical: t("Clinical record", "চিকিৎসকের নথি"), bluetooth: t("Direct Bluetooth", "সরাসরি ব্লুটুথ") })[point.source];
    const source = (point: HealthPoint) => point.synthetic || data?.synthetic
        ? t("Synthetic demo", "নমুনা তথ্য") + " · " + provider(point)
        : provider(point);
    const summary = summarizeHealth(days, metric, range);
    const compare = healthRangeDays(range) <= 31 ? summarizeHealth(days, metric, priorHealthRange(range)) : null;
    const compareNow = additiveMetrics.includes(metric) ? summary.total : summary.average;
    const compareBefore = compare && (additiveMetrics.includes(metric) ? compare.total : compare.average);
    const overlappingToday = range.from <= day && range.to >= day;
    const comparableCoverage = compare && compare.recorded === summary.recorded && summary.recorded > 0 &&
        (additiveMetrics.includes(metric) || compare.count === summary.count);
    const change = compareNow !== null && compareBefore !== null && !overlappingToday && comparableCoverage ? compareNow - compareBefore : null;
    const unavailable = t("No measurement recorded", "এই সময়ের মাপ নেই");
    const fixed: [string, string, number][] = [["today", t("Today", "আজ"), 1], ["3", t("3 days", "৩ দিন"), 3], ["7", t("7 days", "৭ দিন"), 7], ["30", t("30 days", "৩০ দিন"), 30]];
    const displayedDates = Array.from({ length: healthRangeDays(range) }, (_, index) => shiftHealthDate(range.to, -index));
    const visibleDays = new Map(days.filter(row => row.metric === metric).map(row => [row.date, row]));
    function movePeriod(direction: -1 | 1) {
        if (pregnancy && period.startsWith("pregnancyWeek-")) {
            const next = Number(period.split("-")[1]) + direction;
            if (next >= 1 && next <= 41) select(`pregnancyWeek-${next}`, pregnancyHealthRange(pregnancy, { week: next }, day, birth));
            return;
        }
        if (pregnancy && period.startsWith("pregnancyTrimester-")) {
            const next = Number(period.split("-")[1]) + direction;
            if (next >= 1 && next <= 3) select(`pregnancyTrimester-${next}`, pregnancyHealthRange(pregnancy, { trimester: next }, day, birth));
            return;
        }
        if (period === "pregnancy") return;
        select("custom", direction === -1 ? priorHealthRange(range) : {
            from: shiftHealthDate(range.to, 1), to: [shiftHealthDate(range.to, healthRangeDays(range)), day].sort()[0],
        });
    }
    const weekNumber = period.startsWith("pregnancyWeek-") ? Number(period.split("-")[1]) : 0;
    const trimesterNumber = period.startsWith("pregnancyTrimester-") ? Number(period.split("-")[1]) : 0;
    const otherReadings = ordered.filter(item => item !== metric && recorded.has(item));
    const highlights = [...otherReadings.filter(item => phoneMetrics.has(item)), ...otherReadings.filter(item => !phoneMetrics.has(item))].slice(0, 3);
    const googleReadings = new Set(inRange.filter(row => [...row.primary, ...row.alternatives].some(point => point.source === "google")).map(row => row.metric));
    const noReading = (item: HealthMetric) => {
        if (["blood_pressure", "weight", "hemoglobin", "glucose_mmol", "glucose_mg", "temperature", "fetal_heart_rate", "pulse"].includes(item))
            return t("No saved reading for this date range and source.", "এই সময় ও উৎসে কোনো মাপ সংরক্ষিত নেই।");
        return t("No reading received for this date range and source.", "এই সময় ও উৎস থেকে কোনো মাপ পাওয়া যায়নি।");
    };
    const readingRow = (item: HealthMetric) => {
        const summary = summarizeHealth(days, item, range);
        const latest = summary.latest;
        const total = summary.total;
        const contributing = total === null ? [] : inRange.filter(row => row.metric === item).flatMap(row => row.primary);
        const providers = [...new Set(contributing.map(provider))];
        const context = total !== null ? t("Period total", "সময়ের মোট")
            : item === "heart_average" ? t("Daily average", "দিনের গড়") : t("Latest", "সর্বশেষ");
        const [value, unit] = latest ? reading(total ?? latest.value, item, latest.second) : [t("No reading", "মাপ নেই"), ""];
        return <button key={item} type="button" className="jr-reading-link"
            onClick={() => { setMetric(item); requestAnimationFrame(() => detail.current?.focus()); }}>
            <span><b>{name(item)}</b><small>{context} · {providers.join(" · ") || (latest && provider(latest))}</small></span>
            <span className="jr-reading-number">{value} <small>{unit}</small></span>
            <ArrowUpRight size={16} aria-hidden="true" />
        </button>;
    };


    const bpmLatest = summarizeHealth(days, "heart_average", range).latest
        ?? summarizeHealth(days, "resting_heart", range).latest
        ?? summarizeHealth(days, "pulse", range).latest;
    const savePulse = async () => {
        if (!bpmLatest || pulseSave === "saving" || pulseSave === "saved") return;
        setPulseSave("saving");
        try {
            const response = await fetch("/api/jibonrekha/daily", {
                method: "PUT", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ date: day, metric: "pulse_bpm", value: Math.round(bpmLatest.value), revision: null }),
            });
            if (!response.ok && response.status !== 409) throw Error("save pulse");
            setPulseSave("saved");
            window.dispatchEvent(new CustomEvent("prohor:daily-entry-saved", { detail: { metric: "pulse", date: day } }));
        } catch { setPulseSave("failed"); }
    };
    const bpmCard = <section className="jr-bpm-watch" aria-label={t("Your watch", "আপনার ঘড়ি")}>
        <div className="jr-bpm-head">
            <span><b><Watch size={18} aria-hidden="true" /> {t("Your watch", "আপনার ঘড়ি")}</b>
                {" · "}{sync?.lastSavedAt
                    ? <>{t("Synced from smartwatch", "ঘড়ি থেকে sync")} · {t("Last sync", "শেষ sync")} <time dateTime={sync.lastSavedAt}>{instant(sync.lastSavedAt)}</time></>
                    : sync?.state === "linked" ? t("Smartwatch linked", "ঘড়ি সংযুক্ত") : t("Connect your smartwatch in Connections", "Connections থেকে ঘড়ি যুক্ত করুন")}</span>
            <span className="jr-bpm-chip">{t("Experimental", "পরীক্ষামূলক")}</span>
        </div>
        {bpmLatest ? <>
            <small className="jr-bpm-label">{t("Latest heart rate", "শেষ হৃদস্পন্দন")} · {provider(bpmLatest)} · {compactDate(bpmLatest.date)}</small>
            <div className="jr-bpm-live">
                <strong>{number(Math.round(bpmLatest.value))}<em> bpm</em></strong>
                <svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><path pathLength="100" d="M0 32H40l8-6 8 6h16l7-24 9 44 8-20h30l10-8 10 8h38l7-24 9 44 8-20h30l10-8 10 8h44" /></svg>
            </div>
            <div className="jr-bpm-foot">
                <small>{t("From your smartwatch through your phone", "আপনার স্মার্টওয়াচ থেকে ফোন হয়ে এসেছে")}</small>
                <button type="button" onClick={() => void savePulse()} disabled={pulseSave === "saving" || pulseSave === "saved"}>
                    {pulseSave === "saved" ? t("Saved", "সেভ হয়েছে") : pulseSave === "saving" ? t("Saving…", "সেভ হচ্ছে…")
                        : pulseSave === "failed" ? t("Try again", "আবার চেষ্টা করুন") : t("Save this pulse", "এই নাড়ি সেভ করুন")}
                </button>
            </div>
        </> : <p className="jr-bpm-empty">{t("No heart-rate reading yet. Sync your watch through the PROHOR Sync app and it will show here.", "এখনো হৃদস্পন্দনের মাপ আসেনি। PROHOR Sync অ্যাপ দিয়ে ঘড়ি sync করলে এখানে দেখাবে।")}</p>}
    </section>;

    return <section className="jr-history-dashboard" aria-labelledby={id} id="maternal-health-history" lang={t("en", "bn")}>
        {bpmCard}
        {latest}
        <header className="jr-health-trends-header">
            <h2 id={id} tabIndex={-1}>{t("Over time", "সময়ের সঙ্গে")}</h2>
            <button type="button" className={`${ui.secondary} ${ui.small}`} aria-haspopup="dialog" onClick={event => setChooserTrigger(event.currentTarget)}>
                <Search size={17} aria-hidden="true" />{t(`All ${metricOptions.length} measurements`, `সব ${number(metricOptions.length)}টি মাপ`)}
            </button>
        </header>
        {savedReading && <div className="jr-history-sync" role="status">
            <span>{t("Reading saved", "মাপ সংরক্ষিত")} · {name(savedReading.metric)} · {date(savedReading.date)}</span>
            <button type="button" className={ui.link} onClick={() => {
                window.dispatchEvent(new CustomEvent("prohor:manual-trend", { detail: savedReading }));
                setSavedReading(undefined);
            }}>{savedReading.date < range.from || savedReading.date > range.to ? t("Show saved day", "সংরক্ষিত দিন দেখুন") : t("View saved reading", "সংরক্ষিত মাপ দেখুন")}</button>
        </div>}
        <div className="jr-history-toolbar">
        <div className="jr-health-quick-range" role="group" aria-label={t("Period", "সময়সীমা")}>
            {fixed.filter(([, , count]) => count >= 7).map(([value, label, count]) =>
                <button key={value} type="button" aria-pressed={period === value} onClick={() => select(value, { from: shiftHealthDate(day, 1 - count), to: day })}>{label}</button>)}
        </div>
        <button type="button" className={`${ui.secondary} ${ui.small}`} aria-haspopup="dialog" onClick={event => setFilterTrigger(event.currentTarget)}>
            <CalendarDays size={16} aria-hidden="true" />{t("Dates and sources", "সময় ও উৎস")}
        </button>
        <AppDialog open={filterTrigger !== null} onClose={closeCalendar} labelledBy={`${id}-filters`} returnFocusTo={filterTrigger} className="jr-health-filter-dialog">
          <div className="grid gap-3 p-4">
            <header className="jr-health-trends-header"><h2 id={`${id}-filters`}>{t("Dates and sources", "সময় ও উৎস")}</h2>
              <button type="button" className={ui.secondary} aria-label={t("Close", "বন্ধ করুন")} onClick={closeCalendar}><X size={18} aria-hidden="true" /></button>
            </header>
            <fieldset className="jr-health-filter-options"><legend>{t("Period", "কত দিনের")}</legend>
                {[...fixed.map(([value, title]) => [value, title]), ...(pregnancy ? [["pregnancy", t("Pregnancy", "গর্ভকাল")]] : []), ["all", t("All history", "সব (১ বছর পর্যন্ত)")], ["custom", t("Custom dates", "পছন্দের তারিখ")]].map(([choice, title]) =>
                    <button type="button" key={choice} aria-pressed={(period.startsWith("pregnancy") ? "pregnancy" : period) === choice} onClick={() => {
                        const preset = fixed.find(([value]) => value === choice);
                        if (preset) select(choice, { from: shiftHealthDate(day, 1 - preset[2]), to: day });
                        else if (choice === "all") select(choice, { from: shiftHealthDate(day, -365), to: day });
                        else if (choice === "pregnancy" && pregnancy) select(choice, pregnancyHealthRange(pregnancy, "all", day, birth));
                        else setPeriod("custom");
                    }}>{title}</button>)}
            </fieldset>

            <form hidden={period !== "custom"} className="jr-health-custom-dates mt-3 flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); if (select("custom", draft)) closeCalendar(); }}>
                <button type="button" className={ui.secondary} onClick={() => {
                    const yesterday = shiftHealthDate(day, -1);
                    if (select("custom", { from: yesterday, to: yesterday })) closeCalendar();
                }}>{t("Yesterday", "গতকাল")}</button>
                <DateField native name="from" label={t("From", "শুরু")} required value={draft.from} max={day} onChange={value => setDraft({ ...draft, from: value })} />
                <DateField native name="to" label={t("To", "শেষ")} required value={draft.to} max={day} onChange={value => setDraft({ ...draft, to: value })} />
                <button type="submit" className={ui.secondary}>{t("Apply dates", "তারিখ দেখুন")}</button>
            </form>
        {period !== "custom" && <button type="button" className={`${ui.secondary} w-fit`} onClick={() => {
            const yesterday = shiftHealthDate(day, -1);
            if (select("custom", { from: yesterday, to: yesterday })) closeCalendar();
        }}>{t("Yesterday", "গতকাল")}</button>}
        <fieldset className="jr-health-filter-options"><legend>{t("Source", "উৎস")}</legend>
            {([["all", t("All sources", "সব উৎস")], ["manual", t("Manual entries", "নিজের লেখা")], ["phone", t("Smartwatch (Health Connect)", "ঘড়ি (Health Connect)")], ["google", "Google Health"], ["clinical", t("Clinical", "চিকিৎসকের মাপ")]] as const).map(([value, label]) =>
                <button key={value} type="button" aria-pressed={sourceFilter === value} onClick={() => setSourceFilter(value)}>{label}</button>)}
        </fieldset>

            {period !== "pregnancy" && <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={ui.secondary} disabled={weekNumber === 1 || trimesterNumber === 1} onClick={() => movePeriod(-1)}>{t("Previous period", "আগের সময়")}</button>
            <button type="button" className={ui.secondary}
                disabled={weekNumber ? weekNumber === 41 : trimesterNumber ? trimesterNumber === 3 : range.to >= day}
                onClick={() => movePeriod(1)}>{t("Next period", "পরের সময়")}</button>
        </div>}
        <div className="jr-history-days" role="group" aria-label={t("Recent dates", "সাম্প্রতিক তারিখ")}>
            {Array.from({ length: 7 }, (_, index) => shiftHealthDate(day, index - 6)).map(value => <button key={value} type="button"
                data-in-range={value >= range.from && value <= range.to}
                aria-pressed={range.from === value && range.to === value}
                aria-label={date(value)} onClick={() => select(value === day ? "today" : "custom", { from: value, to: value })}>
                <span>{value === day ? t("Today", "আজ") : new Intl.DateTimeFormat(t("en", "bn-BD"), { weekday: "short", timeZone: "UTC" }).format(new Date(value))}</span>
                <time dateTime={value}>{number(Number(value.slice(-2)))}</time>
            </button>)}
        </div>

        {period === "all" && <p className={ui.hint}>{t("Showing up to one year at a time. Use Previous to see older records.", "একবারে এক বছরের হিসাব। পুরোনো নথির জন্য আগের সময় দেখুন।")}</p>}
        {pregnancy && period.startsWith("pregnancy") && <label className="grid w-fit max-w-full gap-1">{t("Pregnancy period", "গর্ভকালের সময়")}
            <select value={period} onChange={event => {
                const choice = event.target.value;
                const [mode, raw] = choice.split("-");
                select(choice, pregnancyHealthRange(pregnancy, mode === "pregnancy" ? "all" : mode === "pregnancyWeek" ? { week: Number(raw) } : { trimester: Number(raw) }, day, birth));
            }}>
                <option value="pregnancy">{t("Entire pregnancy", "পুরো গর্ভকাল")}</option>
                {[1, 2, 3].map(value => <option key={value} value={`pregnancyTrimester-${value}`}>{t("Trimester", "ত্রৈমাসিক")} {number(value)}</option>)}
                {Array.from({ length: 41 }, (_, i) => <option key={i} value={`pregnancyWeek-${i + 1}`}>{t("Pregnancy week", "গর্ভকাল সপ্তাহ")} {number(i + 1)}</option>)}
            </select>
        </label>}
        {rangeError && <p role="alert">{t("Choose an ordered date range of up to 366 days.", "সঠিক ক্রমে সর্বোচ্চ ৩৬৬ দিনের সময় বাছুন।")}</p>}
            <button type="button" className={ui.primary} onClick={closeCalendar}>{t("Done", "ঠিক আছে")}</button>
          </div>
        </AppDialog>
        </div>
        <div className="jr-health-period">
            <button type="button" aria-label={t("Previous period", "আগের সময়")} onClick={() => movePeriod(-1)} disabled={period === "pregnancy" || weekNumber === 1 || trimesterNumber === 1}><ChevronLeft size={18} aria-hidden="true" /></button>
            <span>{compactDate(range.from)}{range.from !== range.to && <> – {compactDate(range.to)}</>} · {sourceFilter === "all" ? t("All sources", "সব উৎস") : sourceFilter === "google" ? "Google Health" : sourceFilter === "phone" ? t("Smartwatch (Health Connect)", "ঘড়ি (Health Connect)") : sourceFilter === "bluetooth" ? "Bluetooth" : sourceFilter === "clinical" ? t("Clinical", "চিকিৎসকের মাপ") : t("Manual entries", "নিজের লেখা")}{sourceFilter !== "all" && <> · {t("by chosen source", "উৎস বাছাই অনুযায়ী")}</>}</span>
            <button type="button" aria-label={t("Next period", "পরের সময়")} onClick={() => movePeriod(1)} disabled={period === "pregnancy" || (weekNumber ? weekNumber === 41 : trimesterNumber ? trimesterNumber === 3 : range.to >= day)}><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        {response?.key !== key ? <p role="status">{t("Loading history…", "ইতিহাস দেখা হচ্ছে…")}</p> : !data
            ? <div role="status">{t("History is unavailable.", "এখন ইতিহাস দেখা যাচ্ছে না।")} <button type="button" className={ui.link} onClick={() => setRefresh(value => value + 1)}>{t("Try again", "আবার চেষ্টা করুন")}</button></div>
            : <>
                {data.unavailable.length > 0 && <p role="status">{t("Some sources could not be loaded. The available records are shown.", "কিছু উৎস দেখা যায়নি। যে নথি পাওয়া গেছে তা দেখানো হচ্ছে।")}</p>}
                <div className="jr-health-chart-pair">
                    {([metric, metric === "steps" ? "sleep" : "steps"] as const).map(item => {
                        const result = summarizeHealth(days, item, range);
                        const dates = [...displayedDates].reverse();
                        const points = new Map(inRange.filter(row => row.metric === item && row.primary.length).map(row => [row.date, row.primary[0].value]));
                        const grouped = Math.ceil(dates.length / 30);
                        const barDates = dates.filter((_, index) => index % grouped === 0);
                        const values = new Map(barDates.flatMap((start, index) => {
                            const samples = dates.slice(index * grouped, (index + 1) * grouped).flatMap(day => points.get(day) ?? []);
                            return samples.length ? [[start, samples.reduce((sum, value) => sum + value, 0) / samples.length] as const] : [];
                        }));
                        const Icon = item === "steps" ? Footprints : item === "sleep" ? Moon : ListFilter;
                        const value = result.average ?? result.latest?.value;
                        return <article key={item} className="jr-health-chart-card">
                            <h3><Icon size={17} aria-hidden="true" />{name(item)}</h3>
                            <p>{value !== undefined ? <><strong>{item === "sleep" ? number(value / 60) : item === "blood_pressure"
                                ? reading(value, item, result.secondAverage ?? result.latest?.second)[0] : displayNumber(value, item)}</strong> {item === "sleep" ? t("hours", "ঘণ্টা") : displayUnit(item)} · {result.average === null ? t("latest", "সর্বশেষ") : t("average", "গড়")}</> : unavailable}</p>
                            {values.size > 0 ? <DailyBars today={grouped === 1 ? day : ""} dates={barDates} values={values} format={value => item === "sleep" ? number(value / 60) : item === "steps" ? number(value) : displayNumber(value, item)} /> : <button type="button" className={`${ui.link} jr-health-empty-entry`} onClick={() => onAddReading(item)}><Plus size={16} aria-hidden="true" />{t("Write", "লিখুন")}</button>}
                            {grouped > 1 && values.size > 0 && <small>{t("Bars show period averages", "বারে কয়েক দিনের গড়")}</small>}
                            {result.latest && <small>{result.latest.date === day ? t("Today", "আজ") : t("Latest", "সর্বশেষ")} · {measure(result.latest.value, item, result.latest.second)} · {compactDate(result.latest.date)} · {provider(result.latest)}</small>}
                            <footer><small>{[...new Set(inRange.filter(row => row.metric === item).flatMap(row => row.primary.map(provider)))].join(" · ")}</small>
                                <button type="button" className={ui.link} aria-label={`${name(item)} · ${t("Details", "বিস্তারিত")}`} onClick={event => openDetail(item, event.currentTarget)}>{t("Details", "বিস্তারিত")}</button></footer>
                        </article>;
                    })}
                </div>
                <div className="jr-health-metric-strip" role="group" aria-label={t("Your measurements", "আপনার মাপ")}>
                    {(["steps", "heart_average", "sleep", "blood_pressure", "oxygen_saturation", "exercise", "distance", "resting_heart", "weight"] as const).map(item => {
                        const summary = summarizeHealth(days, item, range);
                        const latest = summary.latest;
                        return <button type="button" key={item} onClick={event => openDetail(item, event.currentTarget)}>
                            <small>{name(item)}</small><b>{latest ? measure(latest.value, item, latest.second) : t("No reading", "মাপ নেই")}</b>
                            {latest && <small>{latest.date === day ? t("Today", "আজ") : compactDate(latest.date)} · {provider(latest)}</small>}
                        </button>;
                    })}
                </div>
        {<div className="jr-history-sync jr-sync-meta">
            <span>{t("Smartwatch connect", "স্মার্টওয়াচ সংযোগ")} · {!phoneEnabled ? t("Unavailable", "চালু নেই") : sync?.state === "linked" ? t("Connected", "সংযুক্ত") :
                sync?.state === "expired" ? t("Link expired", "সংযোগের মেয়াদ শেষ") :
                sync?.state === "unlinked" ? t("Unlinked", "সংযোগ নেই") :
                sync === undefined ? t("Checking", "যাচাই হচ্ছে") : t("Status unavailable", "সংযোগের অবস্থা পাওয়া যায়নি")}</span>
            {sync?.lastSavedAt && <span>{t("Last successful sync", "শেষ সফল সিঙ্ক")} <time dateTime={sync.lastSavedAt}>{instant(sync.lastSavedAt)}</time></span>}
            {sync?.state === "linked" && !sync.lastSavedAt && <span>{t("Awaiting first sync", "প্রথম সিঙ্কের অপেক্ষায়")}</span>}
            {googleReadings.size > 0 && <span>· Google Health</span>}
            {data.synthetic && <small className="text-pro-muted">{t("Synthetic demonstration", "প্রদর্শনের নমুনা")}</small>}
            <button type="button" className={ui.link} onClick={() => setRefresh(value => value + 1)}>{t("Refresh history", "হালনাগাদ")}</button>
            <button type="button" className={ui.link} onClick={onConnections}>{t("Connections", "সংযোগ")}</button>
        </div>}

                <AppDialog open={detailOpen} labelledBy={`${id}-detail`} onClose={() => setDetailOpen(false)} returnFocusTo={detailTrigger} className="jr-health-trend-dialog">
                <div className="jr-history-workspace">
                <section className="jr-health-detail" data-tone={measurementStyle[metric]?.tone ?? "maternal"} aria-labelledby={`${id}-detail`}>
                    <div className="jr-history-detail-heading">
                        <button type="button" className="jr-health-trend-close" aria-label={t("Close details", "বিস্তারিত বন্ধ করুন")} onClick={() => setDetailOpen(false)}><X size={20} aria-hidden="true" /></button>
                        <div>
                            <h3 id={`${id}-detail`} ref={detail} tabIndex={-1} aria-live="polite">{name(metric)}</h3>
                        </div>
                    </div>
                    <p className="jr-health-detail-period">{compactDate(range.from)}{range.from !== range.to && <> – {compactDate(range.to)}</>} · {[...new Set(inRange.filter(row => row.metric === metric).flatMap(row => row.primary.map(provider)))].join(" · ") || unavailable}</p>
                    <section className="jr-health-sheet-statistics"><h4 className="sr-only">{t("Range statistics", "সময়সীমার পরিসংখ্যান")}</h4><dl className="jr-history-stats">
                        <div><dt>{t("Average", "গড়")}</dt><dd>{summary.average === null ? "—" : statistic(summary.average, summary.secondAverage ?? undefined)}</dd></div>
                        <div><dt>{t("Latest", "সর্বশেষ")}</dt><dd>{summary.latest ? statistic(summary.latest.value, summary.latest.second) : "—"}</dd></div>
                        <div><dt>{t("Minimum", "সর্বনিম্ন")}</dt><dd>{summary.min === null || metric === "blood_pressure" ? "—" : statistic(summary.min)}</dd></div>
                        <div><dt>{t("Maximum", "সর্বোচ্চ")}</dt><dd>{summary.max === null || metric === "blood_pressure" ? "—" : statistic(summary.max)}</dd></div>
                        <div><dt>{t("Total", "মোট")}</dt><dd>{summary.total === null ? "—" : statistic(summary.total)}</dd></div>
                        <div><dt>{t("Recorded days", "মাপ আছে (দিন)")}</dt><dd>{number(summary.recorded)}</dd></div>
                    </dl></section>
                    <p className="text-sm text-pro-muted">{compareBefore === null ? t("There is not enough previous-period data to compare.", "আগের সময়ের যথেষ্ট তথ্য নেই, তাই তুলনা দেখানো হচ্ছে না।") : <>{t("Previous period", "আগের সময়")} · {measure(compareBefore, metric, compare?.secondAverage ?? undefined)}{change !== null && metric !== "blood_pressure" && <> · {t("Change", "পরিবর্তন")} {measure(change, metric)}</>}</>}</p>
                    {summary.count === 0 && <p className={ui.hint}>
                        {noReading(metric)} {t("Try another range or source.", "অন্য সময় বা উৎস বেছে দেখুন।")}
                    </p>}
                    <details className="jr-history-detail-disclosure"><summary>{t("Daily values and sources", "প্রতিদিনের মান ও উৎস")}</summary>
                        <div className="jr-health-table-region" role="region" aria-label={t("Dated measurements", "তারিখ অনুযায়ী মাপ")} tabIndex={0}>
                        <table className="mt-2 w-full table-fixed break-words text-start text-sm">
                            <caption className="sr-only">{name(metric)} · {t("Daily values", "প্রতিদিনের মান")}</caption>
                            <thead><tr><th scope="col" className="w-1/4 text-start">{t("Date", "দিন")}</th><th scope="col" className="w-1/4 text-start">{t("Value", "মান")}</th><th scope="col" className="text-start">{t("Source · time", "উৎস · সময়")}</th></tr></thead>
                            <tbody>{displayedDates.map(value => {
                                const entry = visibleDays.get(value);
                                return <tr key={value} className="border-t border-pro-control-border align-top">
                                    <th scope="row" className="py-2 pe-2 text-start font-normal"><time dateTime={value}>{date(value)}</time></th>
                                    <td className="py-2">{entry ? <ul className="grid gap-1">{[...entry.primary, ...entry.alternatives].map((point, index) => <li key={index}>{measure(point.value, metric, point.second)}</li>)}</ul> : "—"}</td>
                                    <td className="py-2">{entry ? <ul className="grid gap-1">
                                        {[...entry.primary, ...entry.alternatives].map((point, index) => <li key={index}>
                                            {source(point)}
                                            {point.oxygenMethod === "sleep-average" && <> · {t("Sleep average", "ঘুমের গড়")}</>}
                                            {point.oxygenMethod === "spot" && <> · {t("Individual reading", "একবারের মাপ")}</>}
                                            {index >= entry.primary.length && point.source !== "phone" && <> · {t("Other saved source", "অন্য সংরক্ষিত উৎস")}</>}
                                            {point.writer && !point.synthetic && <details><summary>{t("Source app", "উৎস অ্যাপ")}</summary><span className="break-all">{point.writer}</span></details>}
                                            {point.measuredAt && <div className="text-pro-muted">{t("Measured", "মাপ নেওয়া হয়েছে")} <time dateTime={point.measuredAt}>{instant(point.measuredAt)}</time></div>}
                                            {point.updatedAt && <div className="text-pro-muted">{t("Saved", "সংরক্ষিত")} <time dateTime={point.updatedAt}>{instant(point.updatedAt)}</time></div>}
                                            {point.start && point.end && <div>{t("Sleep started", "ঘুম শুরু")} {instant(point.start)} · {t("Woke", "ঘুম থেকে ওঠা")} {instant(point.end)}</div>}
                                            {point.stages && <ul className="ps-3">
                                                {Object.entries(point.stages).map(([stage, minutes]) => sleepStageLabels[stage] &&
                                                    <li key={stage}>{t(...sleepStageLabels[stage])} · {measure(minutes, "sleep")}</li>)}
                                            </ul>}
                                            {point.sessions && point.sessions.length > 0 && <ul className="ps-3">
                                                {point.sessions.map(session => <li key={`${session.start}/${session.end}/${session.type}`}>
                                                    {session.type} · {measure(session.minutes, "exercise")} · {instant(session.start)} – {instant(session.end)}
                                                </li>)}
                                            </ul>}
                                        </li>)}
                                    </ul> : unavailable}</td></tr>;
                            })}</tbody>
                        </table></div>
                    </details>
                    <details className="jr-health-additional-chart"><summary>{t("View chart", "চার্ট দেখুন")}</summary>
                    <MaternalHealthChart key={`${metric}/${key}/${sourceFilter}/${trendDate}`} days={days} metric={metric} range={range} unit={displayUnit(metric)} initialDate={trendDate} describeSource={source}
                        format={value => displayNumber(value, metric)} formatReading={(value, second) => measure(value, metric, second)} date={compactDate} />
                    </details>
                    {sessions.some(row => row.metric === metric && row.date >= range.from && row.date <= range.to) && <details>
                        <summary className={ui.link}>{t("Source sessions", "উৎসের সেশন")}</summary>
                        <ul className="mt-2 grid gap-2">
                            {sessions.filter(row => row.metric === metric && row.date >= range.from && row.date <= range.to)
                                .map((row, index) => <li key={index} className="jr-history-session">
                                    {row.source === "phone" ? t("Smartwatch (Health Connect)", "ঘড়ি (Health Connect)") : "Google Health"}{row.writer && <> · {row.writer}</>}
                                    <div>{instant(row.start)} – {instant(row.end)}</div>
                                    {row.exerciseType !== undefined && <div>{t("Health Connect exercise type", "হেলথ কানেক্ট ব্যায়ামের ধরন")} {number(row.exerciseType)}</div>}
                                    {row.stageMinutes && <ul>{Object.entries(row.stageMinutes).map(([stage, minutes]) => sleepStageLabels[stage] &&
                                        <li key={stage}>{t(...sleepStageLabels[stage])} · {measure(minutes, "sleep")}</li>)}</ul>}
                                    {row.stages && row.stages.length > 0 && <details><summary>{t("Sleep stages", "ঘুমের স্তর")}</summary>
                                        <div className="jr-history-stage-plot" aria-hidden="true">{row.stages.map((stage, index) => {
                                            const start = Date.parse(row.start);
                                            const duration = Date.parse(row.end) - start;
                                            const left = Math.max(0, (Date.parse(stage.start) - start) / duration * 100);
                                            const right = Math.min(100, (Date.parse(stage.end) - start) / duration * 100);
                                            return right > left && <span key={index} data-stage={stage.stage}
                                                style={{ insetInlineStart: `${left}%`, inlineSize: `${right - left}%` }} />;
                                        })}</div>
                                        <ul>{row.stages.map((stage, index) => {
                                            const label = sleepStageLabels[["", "AWAKE", "ASLEEP", "", "LIGHT", "DEEP", "REM", "AWAKE"][stage.stage]];
                                            return <li key={index}>{label ? t(...label) : t("Other or unspecified stage", "অন্য বা অনির্দিষ্ট স্তর")}: {instant(stage.start)} – {instant(stage.end)}</li>;
                                        })}</ul>
                                    </details>}
                                </li>)}
                        </ul>
                    </details>}
                {(highlights.length > 0 || googleReadings.size > 0) && <details className="jr-history-snapshot">
                    <summary>{t("Other readings", "অন্যান্য মাপ")}</summary>
                    {highlights.length > 0 && <><h3>{t("Other readings", "অন্যান্য মাপ")}</h3>{highlights.map(readingRow)}</>}
                    {googleReadings.size > 0 && <div className="jr-contributed">
                        <div><b>Google Health</b><p>{t("Readings in this period", "এই সময়ে পাওয়া মাপ")} · {number(googleReadings.size)}</p></div>
                        <button type="button" className={ui.link} onClick={onConnections}>{t("Connections", "সংযোগ")}</button>
                    </div>}
                </details>}
                    <button type="button" className={`${ui.primary} jr-health-detail-add`} onClick={() => { setDetailOpen(false); onAddReading(metric); }}><Plus size={18} aria-hidden="true" />{t("Add a reading", "মাপ লিখুন")}</button>
                </section>
                </div>
                </AppDialog>
            </>}
        <MeasurementChooser open={chooserTrigger !== null} trigger={chooserTrigger} selected={metric} onSelect={setMetric}
            onClose={() => setChooserTrigger(null)} />
    </section>;
}
