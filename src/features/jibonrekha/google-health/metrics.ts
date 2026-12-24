import { z } from "zod";

/**
 * Normalization layer v1 for the Google Health measurements added after sleep, steps,
 * active minutes, daily heart rate and weight. Each reader is allowlisted to one documented
 * data type, validates every value, drops malformed points rather than guessing, and never
 * turns a missing value into zero. Field names follow the Google Health v4 reference.
 */
export const METRICS_VERSION = 1;

const instant = z.iso.datetime({ offset: true });
const offsetSeconds = z.string().regex(/^-?\d{1,5}(\.\d{1,9})?s$/u).transform(value => Number(value.slice(0, -1)))
    .refine(value => Math.abs(value) <= 50400);
const int64 = z.string().regex(/^\d{1,10}$/u).transform(Number);
const civilDate = z.object({ year: z.number().int().min(1000).max(9999), month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })
    .transform(({ year, month, day }) => [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-"))
    .pipe(z.iso.date());

const localDate = (time: string, offset: number) => new Date(Date.parse(time) + offset * 1000).toISOString().slice(0, 10);

type ListedType = "heart-rate" | "daily-resting-heart-rate" | "daily-heart-rate-variability" | "daily-oxygen-saturation" | "exercise";
const pageSchema = z.object({
    dataPoints: z.array(z.record(z.string(), z.unknown())).max(1000).default([]),
    nextPageToken: z.string().max(8192).optional(),
});

async function listAll(accessToken: string, dataType: ListedType, filter: string,
    request: typeof fetch, pageSize: 100 | 1000 = 100, maxPages = 5) {
    const points: Record<string, unknown>[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < maxPages; page++) {
        const endpoint = new URL(`https://health.googleapis.com/v4/users/me/dataTypes/${dataType}/dataPoints`);
        endpoint.searchParams.set("filter", z.string().min(1).max(1024).parse(filter));
        endpoint.searchParams.set("pageSize", String(pageSize));
        if (pageToken) endpoint.searchParams.set("pageToken", pageToken);
        const response = await request(endpoint, {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
        });
        // 429 and 5xx fail this metric only; the next sync retries it.
        if (!response.ok) throw Object.assign(new Error(`Google Health ${dataType} request failed (${response.status})`), { status: response.status });
        const result = pageSchema.parse(await response.json());
        points.push(...result.dataPoints);
        pageToken = result.nextPageToken;
        if (!pageToken) return points;
    }
    // A partial list could hide the newest or a corrected value, so the metric fails instead.
    throw new Error(`Incomplete Google Health ${dataType} result`);
}

/** Counts points a normalizer dropped as malformed, so a metric whose every
 * point was unusable fails (and backs off) instead of reporting empty success. */
export type MetricStats = { seen: number; malformed: number };
const newStats = (): MetricStats => ({ seen: 0, malformed: 0 });
function requireUsable(name: string, stats: MetricStats, usable: number) {
    if (stats.seen > 0 && usable === 0 && stats.malformed >= stats.seen)
        throw new Error(`No usable Google Health ${name} records (${stats.malformed} malformed)`);
}

/* ---------- Resting heart rate (daily-resting-heart-rate, daily record) ---------- */
const restingPoint = z.object({ dailyRestingHeartRate: z.object({
    date: civilDate,
    beatsPerMinute: int64.pipe(z.number().min(20).max(250)),
}) });
export type RestingDay = { date: string; bpm: number };

export function normalizeResting(points: unknown[], from: string, until: string, stats?: MetricStats): RestingDay[] {
    const days = new Map<string, RestingDay>();
    for (const point of points) {
        if (stats) stats.seen++;
        const parsed = restingPoint.safeParse(point);
        if (!parsed.success) { if (stats) stats.malformed++; continue; }
        const { date, beatsPerMinute } = parsed.data.dailyRestingHeartRate;
        if (date < from || date >= until) continue;
        days.set(date, { date, bpm: beatsPerMinute }); // one value per day; a later correction replaces it
    }
    return [...days.values()];
}

export async function dailyRestingHeartRate(accessToken: string, from: string, until: string, request = fetch) {
    const filter = `daily_resting_heart_rate.date >= "${z.iso.date().parse(from)}" AND daily_resting_heart_rate.date < "${z.iso.date().parse(until)}"`;
    const stats = newStats();
    const days = normalizeResting(await listAll(accessToken, "daily-resting-heart-rate", filter, request), from, until, stats);
    requireUsable("resting heart rate", stats, days.length);
    return days;
}

const dailyOxygenPoint = z.object({ dailyOxygenSaturation: z.object({
    date: civilDate, averagePercentage: z.number().min(0).max(100),
}) });

export async function dailyOxygenSaturation(accessToken: string, from: string, until: string, request = fetch) {
    const filter = `daily_oxygen_saturation.date >= "${z.iso.date().parse(from)}" AND daily_oxygen_saturation.date < "${z.iso.date().parse(until)}"`;
    const days = new Map<string, number>();
    const stats = newStats();
    for (const point of await listAll(accessToken, "daily-oxygen-saturation", filter, request)) {
        stats.seen++;
        const parsed = dailyOxygenPoint.safeParse(point);
        if (!parsed.success) { stats.malformed++; continue; }
        const { date, averagePercentage } = parsed.data.dailyOxygenSaturation;
        if (date >= from && date < until) days.set(date, averagePercentage);
    }
    requireUsable("oxygen saturation", stats, days.size);
    return [...days].map(([date, percentage]) => ({ date, percentage }));
}

/* ---------- Heart rate variability (daily-heart-rate-variability, daily record) ---------- */
const hrvPoint = z.object({ dailyHeartRateVariability: z.object({
    date: civilDate,
    averageHeartRateVariabilityMilliseconds: z.number().positive().max(500).optional(),
    deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds: z.number().positive().max(500).optional(),
}) });
export type HrvDay = { date: string; averageMs?: number; deepSleepRmssdMs?: number };

export function normalizeHrv(points: unknown[], from: string, until: string, stats?: MetricStats): HrvDay[] {
    const days = new Map<string, HrvDay>();
    for (const point of points) {
        if (stats) stats.seen++;
        const parsed = hrvPoint.safeParse(point);
        if (!parsed.success) { if (stats) stats.malformed++; continue; }
        const value = parsed.data.dailyHeartRateVariability;
        if (value.date < from || value.date >= until) continue;
        const day: HrvDay = { date: value.date };
        if (value.averageHeartRateVariabilityMilliseconds !== undefined) day.averageMs = Math.round(value.averageHeartRateVariabilityMilliseconds * 10) / 10;
        if (value.deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds !== undefined)
            day.deepSleepRmssdMs = Math.round(value.deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds * 10) / 10;
        if (day.averageMs !== undefined || day.deepSleepRmssdMs !== undefined) days.set(value.date, day);
    }
    return [...days.values()];
}

export async function dailyHeartRateVariability(accessToken: string, from: string, until: string, request = fetch) {
    const filter = `daily_heart_rate_variability.date >= "${z.iso.date().parse(from)}" AND daily_heart_rate_variability.date < "${z.iso.date().parse(until)}"`;
    const stats = newStats();
    const days = normalizeHrv(await listAll(accessToken, "daily-heart-rate-variability", filter, request), from, until, stats);
    requireUsable("heart rate variability", stats, days.length);
    return days;
}

/* ---------- Latest heart rate (heart-rate, sample) ---------- */
const heartSample = z.object({ heartRate: z.object({
    sampleTime: z.object({ physicalTime: instant, utcOffset: offsetSeconds }),
    beatsPerMinute: int64.pipe(z.number().min(1).max(300)),
}) });
export type LatestHeart = { date: string; bpm: number; measuredAt: string };

export function normalizeLatestHeart(points: unknown[], notAfter: number, stats?: MetricStats): LatestHeart | null {
    let latest: LatestHeart | null = null;
    for (const point of points) {
        if (stats) stats.seen++;
        const parsed = heartSample.safeParse(point);
        if (!parsed.success) { if (stats) stats.malformed++; continue; }
        const { sampleTime, beatsPerMinute } = parsed.data.heartRate;
        const at = Date.parse(sampleTime.physicalTime);
        if (at > notAfter) continue;
        const measuredAt = new Date(at).toISOString();
        if (!latest || measuredAt > latest.measuredAt)
            latest = { date: localDate(sampleTime.physicalTime, sampleTime.utcOffset), bpm: beatsPerMinute, measuredAt };
    }
    return latest;
}

/** Looks back 1, then 6, then 24 hours so a busy day does not require reading every sample. */
export async function latestHeartRate(accessToken: string, now: Date, request = fetch) {
    let lastStats = newStats();
    for (const hours of [1, 6, 24]) {
        const start = new Date(now.getTime() - hours * 3600000).toISOString();
        const filter = `heart_rate.sample_time.physical_time >= "${start}" AND heart_rate.sample_time.physical_time < "${now.toISOString()}"`;
        lastStats = newStats();
        const latest = normalizeLatestHeart(await listAll(accessToken, "heart-rate", filter, request, 1000, 3), now.getTime(), lastStats);
        if (latest) return latest;
    }
    requireUsable("heart rate", lastStats, 0);
    return null; // no sample in 24 hours: missing, not zero
}

/* ---------- Recorded exercise (exercise, session) ---------- */
const exercisePoint = z.object({
    name: z.string().max(512).optional(),
    exercise: z.object({
        interval: z.object({ startTime: instant, startUtcOffset: offsetSeconds, endTime: instant }),
        exerciseType: z.string().regex(/^[A-Z_]{1,64}$/u),
        activeDuration: z.string().regex(/^\d{1,6}(\.\d{1,9})?s$/u).optional(),
    }),
});
export type ExerciseSession = { type: string; minutes: number; start: string; end: string };
export type ExerciseDay = { date: string; minutes: number; sessions: ExerciseSession[] };

export function normalizeExercise(points: unknown[], from: string, until: string, stats?: MetricStats): ExerciseDay[] {
    const seen = new Set<string>();
    const sessions = points.flatMap(point => {
        if (stats) stats.seen++;
        const parsed = exercisePoint.safeParse(point);
        if (!parsed.success) { if (stats) stats.malformed++; return []; }
        const { interval, exerciseType, activeDuration } = parsed.data.exercise;
        const start = Date.parse(interval.startTime);
        const end = Date.parse(interval.endTime);
        if (!(end > start) || end - start > 86400000) { if (stats) stats.malformed++; return []; }
        // Provider identifier first; otherwise the same type and interval is the same session.
        const key = parsed.data.name || `${exerciseType}:${start}:${end}`;
        if (seen.has(key)) return [];
        seen.add(key);
        const elapsed = (end - start) / 60000;
        const active = activeDuration === undefined ? elapsed : Number(activeDuration.slice(0, -1)) / 60;
        if (active > elapsed + 1) { if (stats) stats.malformed++; return []; }
        return [{ start, end, type: exerciseType, minutes: Math.round(active), date: localDate(interval.startTime, interval.startUtcOffset) }];
    }).filter(item => item.date >= from && item.date < until);
    // Two devices recording the same workout: keep the longest of any overlapping sessions.
    sessions.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
    const accepted: typeof sessions = [];
    for (const item of sessions) if (!accepted.some(other => item.start < other.end && other.start < item.end)) accepted.push(item);
    const days = new Map<string, ExerciseDay>();
    for (const item of accepted.sort((a, b) => a.start - b.start)) {
        const day = days.get(item.date) ?? { date: item.date, minutes: 0, sessions: [] };
        if (day.sessions.length >= 20) continue;
        day.minutes += item.minutes;
        day.sessions.push({ type: item.type, minutes: item.minutes, start: new Date(item.start).toISOString(), end: new Date(item.end).toISOString() });
        days.set(item.date, day);
    }
    return [...days.values()];
}

export async function dailyExercise(accessToken: string, from: string, until: string, request = fetch) {
    const filter = `exercise.interval.civil_start_time >= "${z.iso.date().parse(from)}" AND exercise.interval.civil_start_time < "${z.iso.date().parse(until)}"`;
    const stats = newStats();
    const days = normalizeExercise(await listAll(accessToken, "exercise", filter, request), from, until, stats);
    requireUsable("exercise", stats, days.length);
    return days;
}

/* ---------- Active energy (active-energy-burned, daily rollup; informational only) ---------- */
const energyRollups = z.object({
    rollupDataPoints: z.array(z.object({
        civilStartTime: z.object({ date: civilDate }),
        activeEnergyBurned: z.object({ kcalSum: z.number().min(0).max(20000) }).optional(),
    })).max(7).default([]),
    nextPageToken: z.string().max(8192).optional(),
});
export type EnergyDay = { date: string; activeKcal: number };

export async function dailyActiveEnergy(accessToken: string, from: string, until: string, request = fetch) {
    const span = Date.parse(until) - Date.parse(from);
    if (!(span > 0 && span <= 7 * 86400000)) throw new Error("Invalid energy range");
    const midnight = (date: string) => { const [year, month, day] = date.split("-").map(Number); return { date: { year, month, day }, time: { hours: 0, minutes: 0, seconds: 0 } }; };
    const days = new Map<string, EnergyDay>();
    let pageToken: string | undefined;
    for (let page = 0; page < 7; page++) {
        const response = await request("https://health.googleapis.com/v4/users/me/dataTypes/active-energy-burned/dataPoints:dailyRollUp", {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ range: { start: midnight(from), end: midnight(until) }, windowSizeDays: 1, pageSize: 7, pageToken }),
            cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw Object.assign(new Error(`Google Health energy rollup failed (${response.status})`), { status: response.status });
        const result = energyRollups.parse(await response.json());
        for (const row of result.rollupDataPoints) {
            const date = row.civilStartTime.date;
            if (date < from || date >= until || days.has(date)) throw new Error("Invalid energy rollup date");
            // No value for a day means no record, so the day is left out rather than shown as 0.
            if (row.activeEnergyBurned) days.set(date, { date, activeKcal: Math.round(row.activeEnergyBurned.kcalSum) });
        }
        pageToken = result.nextPageToken;
        if (!pageToken) return [...days.values()];
    }
    throw new Error("Incomplete Google Health energy rollup");
}
