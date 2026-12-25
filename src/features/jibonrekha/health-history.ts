import { accountDueDate, type PregnancyDateRecord } from "./account-journey.ts";

export const dayMs = 86400000;
export const shiftHealthDate = (date: string, days: number) =>
    new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);

export type HealthRange = { from: string; to: string };
export type HealthMetric = "steps" | "distance" | "exercise" | "active_minutes" | "energy" |
    "sleep" | "oxygen_saturation" | "heart_average" | "heart_latest" | "heart_min" | "heart_max" |
    "resting_heart" | "hrv" | "hrv_deep" | "pulse" | "weight" | "blood_pressure" |
    "hemoglobin" | "glucose_mmol" | "glucose_mg" | "temperature" | "fetal_heart_rate";
export type HealthSource = "google" | "phone" | "manual" | "clinical" | "bluetooth";
export type ConnectedSession = {
    date: string; source: "phone" | "google"; metric: "sleep" | "exercise"; start: string; end: string; writer?: string;
    exerciseType?: number; stages?: { stage: number; start: string; end: string }[]; stageMinutes?: Record<string, number>;
};
export type HealthPoint = {
    date: string; metric: HealthMetric; value: number; second?: number; source: HealthSource;
    writer?: string | null; measuredAt?: string; updatedAt?: string; start?: string; end?: string; synthetic?: boolean;
    stages?: Record<string, number>; sessions?: { type: string; minutes: number; start: string; end: string }[];
    oxygenMethod?: "sleep-average" | "spot";
    provenance?: "reviewed-report";
};
export type HealthDay = { date: string; metric: HealthMetric; primary: HealthPoint[]; alternatives: HealthPoint[] };
export const additiveMetrics: readonly HealthMetric[] = ["steps", "distance", "exercise", "active_minutes", "energy", "sleep"];
export const maternalRecordMetrics = ["blood_pressure", "weight", "hemoglobin", "glucose_mmol", "glucose_mg", "temperature", "fetal_heart_rate"] as const;
const independent = new Set<HealthMetric>(["pulse", ...maternalRecordMetrics]);

export function maternalRecordMetric(kind: string, unit: string | null): HealthMetric | undefined {
    if (kind === "bp" || kind === "systolic_blood_pressure" || kind === "diastolic_blood_pressure") return "blood_pressure";
    if (kind === "weight" && (unit === "kg" || unit === "g")) return "weight";
    if (kind === "hemoglobin" && unit === "g/dL") return "hemoglobin";
    if (kind === "glucose" && unit === "mmol/L") return "glucose_mmol";
    if (kind === "glucose" && unit === "mg/dL") return "glucose_mg";
    if (kind === "temperature" && (unit === "Cel" || unit === "[degF]")) return "temperature";
    if (kind === "fetal_heart_rate" && unit === "/min") return "fetal_heart_rate";
}
type Timed = { updatedAt?: string; measuredAt?: string; savedAt?: string };
const newestAt = (rows: readonly Timed[]) => Math.max(...rows.map(row =>
    Date.parse(row.updatedAt ?? row.savedAt ?? row.measuredAt ?? "")).filter(Number.isFinite), Number.NEGATIVE_INFINITY);

/**
 * Phone-code sync is the mother's primary connected path (watch -> phone ->
 * PROHOR Sync app -> account), so a fresher phone import must never be masked
 * by an older Google value for the same day/metric. The fresher source wins;
 * phone wins ties and when neither side carries a time.
 */
export function preferredConnected<T extends Timed>(google: readonly T[], phone: readonly T[],
    times?: { googleAt?: string | null; phoneAt?: string | null }) {
    if (!google.length) return phone;
    if (!phone.length) return google;
    const googleAt = Math.max(newestAt(google), Date.parse(times?.googleAt ?? "") || Number.NEGATIVE_INFINITY);
    const phoneAt = Math.max(newestAt(phone), Date.parse(times?.phoneAt ?? "") || Number.NEGATIVE_INFINITY);
    return phoneAt >= googleAt ? phone : google;
}

export function resolveHealthDays(points: HealthPoint[]): HealthDay[] {
    const groups = new Map<string, HealthPoint[]>();
    for (const point of points) {
        if (!Number.isFinite(point.value) || point.value < 0 ||
            (point.metric === "blood_pressure" && (!Number.isFinite(point.second) || point.second! <= 0))) continue;
        const key = `${point.date}/${point.metric}`;
        const group = groups.get(key);
        if (group) group.push(point);
        else groups.set(key, [point]);
    }
    return Array.from(groups.values(), group => {
        group.sort((a, b) => (b.measuredAt ?? b.updatedAt ?? "").localeCompare(a.measuredAt ?? a.updatedAt ?? ""));
        const [first] = group;
        const [preferred = first] = preferredConnected(group.filter(row => row.source === "google"), group.filter(row => row.source === "phone"));
        const primary = independent.has(first.metric) ? group : [preferred];
        return { date: first.date, metric: first.metric, primary, alternatives: group.filter(point => !primary.includes(point)) };
    }).sort((a, b) => a.date.localeCompare(b.date) || a.metric.localeCompare(b.metric));
}

export function healthRangeDays({ from, to }: HealthRange) {
    return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / dayMs) + 1);
}

export function healthChartPeriods(days: HealthDay[], metric: HealthMetric, range: HealthRange) {
    const count = healthRangeDays(range);
    const grouping = count <= 31 ? "day" : count <= 98 ? "week" : "month";
    const available = new Map(days.filter(day => day.metric === metric).map(day => [day.date, day.primary]));
    const periods = [];
    for (let from = range.from; from <= range.to;) {
        const next = grouping === "month"
            ? new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 1)).toISOString().slice(0, 10)
            : shiftHealthDate(from, grouping === "week" ? 7 : 1);
        const to = next > range.to ? range.to : shiftHealthDate(next, -1);
        let recorded = 0;
        let readings: HealthPoint[] = [];
        let total = 0;
        for (let date = from; date <= to; date = shiftHealthDate(date, 1)) {
            const points = available.get(date);
            if (!points?.length) continue;
            recorded++;
            readings = points;
            total += points[0].value;
        }
        if (grouping !== "day" && readings.length) {
            readings = additiveMetrics.includes(metric) ? [{ ...readings[0], value: total }] : readings.slice(0, 1);
        }
        periods.push({ from, to, recorded, readings });
        from = next;
    }
    return { grouping, periods };
}

/**
 * Rolling periods (today / 3 / 7 / 30 days / all history) must always end
 * today. A selection saved yesterday otherwise keeps showing yesterday's
 * window, so a fresh phone sync for today never appears in the charts.
 * Fixed custom/pregnancy ranges are returned unchanged.
 */
export function rollingHealthRange(period: string, day: string, saved: HealthRange): HealthRange {
    const counts: Record<string, number> = { today: 1, "3": 3, "7": 7, "30": 30, all: 366 };
    const count = counts[period];
    return count ? { from: shiftHealthDate(day, 1 - count), to: day } : saved;
}

export function priorHealthRange(range: HealthRange): HealthRange {
    return { from: shiftHealthDate(range.from, -healthRangeDays(range)), to: shiftHealthDate(range.from, -1) };
}

export function googleBackfillWindow(today: string, checkpoint: string | null) {
    const to = checkpoint ?? shiftHealthDate(today, -7);
    const oldest = shiftHealthDate(today, -365);
    if (to < oldest || to >= today) return null;
    const from = [oldest, shiftHealthDate(to, -6)].sort()[1];
    return { from, to, nextThrough: shiftHealthDate(from, -1) };
}

export function pregnancyHealthRange(record: PregnancyDateRecord, selection: { week: number } | { trimester: number } | "all", today: string, birth?: string | null): HealthRange | null {
    const due = accountDueDate(record);
    if (!due) return null;
    const start = shiftHealthDate(due, -280);
    const boundaries = [0, 98, 196, 287];
    if (selection === "all") return { from: start, to: birth && birth < today ? birth : today };
    const first = "week" in selection ? (selection.week - 1) * 7 : boundaries[selection.trimester - 1];
    const last = "week" in selection ? first + 6 : selection.trimester === 3 ? undefined : boundaries[selection.trimester] - 1;
    if (!Number.isInteger(first) || first < 0 || first > 280) return null;
    const from = shiftHealthDate(start, first);
    const nominalEnd = last === undefined ? (today < from ? from : today) : shiftHealthDate(start, last);
    return { from, to: birth && birth >= from && birth < nominalEnd ? birth : nominalEnd };
}

export function summarizeHealth(days: HealthDay[], metric: HealthMetric, range: HealthRange) {
    const included = days.filter(day => day.metric === metric && day.date >= range.from && day.date <= range.to);
    const points = included.flatMap(day => day.primary);
    const values = points.map(point => point.value);
    const count = values.length;
    const sum = values.reduce((total, value) => total + value, 0);
    const additive = additiveMetrics.includes(metric);
    const canAverage = metric !== "heart_average" && metric !== "hrv" && metric !== "hrv_deep" &&
        (metric !== "oxygen_saturation" || new Set(points.map(point => point.oxygenMethod)).size <= 1);
    return {
        recorded: included.length, missing: Math.max(0, healthRangeDays(range) - included.length), count,
        total: additive && count ? sum : null,
        average: canAverage && count ? sum / count : null,
        secondAverage: metric === "blood_pressure" && count ? points.reduce((total, point) => total + (point.second ?? 0), 0) / count : null,
        min: count ? Math.min(...values) : null, max: count ? Math.max(...values) : null,
        latest: included.at(-1)?.primary[0] ?? null,
    };
}
