/**
 * Unified daily read model for Jibonrekha: combines the mother's own entries with
 * Google Health imports for one local (Bangladesh) date without merging them.
 *
 * Presentation rules, per metric:
 * - Every observation keeps its source; manual and imported values are listed side by side.
 * - Incompatible observations are separate rows (a spot pulse is never shown as, or
 *   averaged with, a wearable's resting or daily-average heart rate).
 * - Nothing recorded means "not recorded", never zero and never "normal".
 * - Imported values carry the time the sync last succeeded; older than 36 hours is "stale".
 */
import type { PhoneMetric, SavedPhoneMetric, SavedPhoneStep } from "@/lib/contracts/jibonrekha-phone";
import { preferredConnected } from "./health-history.ts";

export const DAILY_TIME_ZONE_OFFSET_MS = 6 * 3600000; // Asia/Dhaka, no daylight saving

export type ManualMetric = "sleep_minutes" | "steps" | "active_minutes" | "pulse_bpm";
export const manualMetrics: readonly ManualMetric[] = ["sleep_minutes", "steps", "active_minutes", "pulse_bpm"];

export type ManualEntry = { local_date: string; metric: ManualMetric; value: number; revision: number; updated_at: string };
export type ManualWeight = { value: string; unit: string | null; observed_at: string };

export type ImportedDay = {
    sleep?: { minutes: number; start: string; end: string };
    steps?: number;
    activeMinutes?: number;
    heartAverage?: { average: number; min?: number; max?: number };
    restingBpm?: number;
    weightKg?: { kilograms: number; measuredAt: string };
    distance?: number;
    oxygen?: number;
    exercise?: number;
};

export type Connection = "never" | "connected" | "reconnect" | "not-configured" | "checking";

export type Observation =
    | { source: "manual"; value: number; unit: string; label?: string; revision?: number; updatedAt: string }
    | { source: "phone"; value: number; unit: string; label?: string; origin: string | null; savedAt: string; measuredAt?: string }
    | { source: "google"; value: number; unit: string; label?: string; measuredAt?: string; stale: boolean };

export type DailyRow = {
    key: "steps" | "active_minutes" | "weight" | "pulse" | PhoneMetric;
    manualMetric?: ManualMetric;   // the field the mother can type into on this row
    manualWeight?: true;           // manual weight goes through the existing measurement form
    observations: Observation[];
    canImport: boolean;            // Google could supply this row for the current connection
};

export function localDate(instant: number | string | Date) {
    const time = instant instanceof Date ? instant.getTime() : typeof instant === "string" ? Date.parse(instant) : instant;
    return new Date(time + DAILY_TIME_ZONE_OFFSET_MS).toISOString().slice(0, 10);
}

export function buildDailyView(input: {
    date: string;
    manual: ManualEntry[];
    weights: ManualWeight[];
    phoneSteps?: SavedPhoneStep[];
    phoneMetrics?: SavedPhoneMetric[];
    imported: ImportedDay | null;
    connection: Connection;
    grantedScopes: string[];
    lastSyncAt: string | null;
    now: number;
}): DailyRow[] {
    const { date, imported, connection } = input;
    const phone = input.phoneSteps?.find(row => row.local_date === date);
    const stepObservations: Observation[] = phone
        ? [{ source: "phone", value: phone.steps, unit: "steps", origin: phone.origin_package, savedAt: phone.received_at }]
        : [];
    const stale = !input.lastSyncAt || input.now - Date.parse(input.lastSyncAt) > 36 * 3600000;
    const granted = (suffix: string) => connection === "connected" && input.grantedScopes.some(scope => scope.endsWith(suffix));
    const manual = (metric: ManualMetric, unit: string): Observation[] => input.manual
        .filter(entry => entry.local_date === date && entry.metric === metric)
        .map(entry => ({ source: "manual", value: entry.value, unit, revision: entry.revision, updatedAt: entry.updated_at }));
    const google = (value: number | undefined, unit: string, extra: Partial<Extract<Observation, { source: "google" }>> = {}): Observation[] =>
        value === undefined ? [] : [{ source: "google", value, unit, stale, ...extra }];
    const connected = (googleRows: Observation[], phoneRows: Observation[]): Observation[] =>
        [...preferredConnected(googleRows, phoneRows, {
            googleAt: input.lastSyncAt,
            phoneAt: phoneRows.reduce<string | null>((latest, row) =>
                row.source === "phone" && (!latest || row.savedAt > latest) ? row.savedAt : latest, null),
        })];
    const fromPhone = (metric: PhoneMetric, unit: string): Observation[] =>
        (input.phoneMetrics ?? []).filter(row => row.local_date === date && row.metric === metric)
            .map(row => ({ source: "phone", value: row.value, unit, origin: row.origin_package,
                savedAt: row.received_at, measuredAt: row.measured_at ?? undefined }));

    const weights: Observation[] = input.weights
        .filter(weight => localDate(weight.observed_at) === date && Number.isFinite(Number(weight.value)))
        .map(weight => ({ source: "manual", value: Number(weight.value), unit: weight.unit === "g" ? "g" : "kg", updatedAt: weight.observed_at }));

    return [
        { key: "sleep", manualMetric: "sleep_minutes", canImport: granted(".sleep.readonly"),
            observations: [...manual("sleep_minutes", "min"), ...connected(google(imported?.sleep?.minutes, "min", imported?.sleep && { measuredAt: imported.sleep.end }), fromPhone("sleep", "min"))] },
        { key: "steps", manualMetric: "steps", canImport: granted(".activity_and_fitness.readonly"),
            observations: [...manual("steps", "steps"), ...connected(google(imported?.steps, "steps"), stepObservations)] },
        { key: "active_minutes", manualMetric: "active_minutes", canImport: granted(".activity_and_fitness.readonly"),
            observations: [...manual("active_minutes", "min"), ...google(imported?.activeMinutes, "min")] },
        { key: "weight", manualWeight: true, canImport: granted(".health_metrics_and_measurements.readonly"),
            observations: [...weights, ...google(imported?.weightKg?.kilograms, "kg", imported?.weightKg && { measuredAt: imported.weightKg.measuredAt })] },
        // A spot pulse the mother measured. Kept apart from the wearable rows below.
        { key: "pulse", manualMetric: "pulse_bpm", canImport: false, observations: manual("pulse_bpm", "BPM") },
        { key: "resting_heart", canImport: granted(".health_metrics_and_measurements.readonly"),
            observations: [...connected(google(imported?.restingBpm, "BPM"), fromPhone("resting_heart", "BPM"))] },
        { key: "heart_average", canImport: granted(".health_metrics_and_measurements.readonly"),
            observations: [...connected(google(imported?.heartAverage?.average, "BPM", imported?.heartAverage?.min !== undefined && imported.heartAverage.max !== undefined
                ? { label: `${imported.heartAverage.min}–${imported.heartAverage.max}` } : {}), fromPhone("heart_average", "BPM"))] },
        { key: "oxygen_saturation", canImport: false, observations: [...connected(google(imported?.oxygen, "%"), fromPhone("oxygen_saturation", "%"))] },
        { key: "distance", canImport: false, observations: [...connected(google(imported?.distance, "m"), fromPhone("distance", "m"))] },
        { key: "exercise", canImport: false, observations: [...connected(google(imported?.exercise, "min"), fromPhone("exercise", "min"))] },
    ];
}

/** Rows to show: anything with a value, anything the mother can type, and importable rows. */
export function visibleRows(rows: DailyRow[]) {
    return rows.filter(row => row.observations.length || row.manualMetric || row.manualWeight || row.canImport);
}

/** Parses a typed value for one manual metric; null means "clear this field". */
export function parseManualValue(metric: ManualMetric, raw: string): { ok: true; value: number | null } | { ok: false } {
    const text = raw.trim().replace(/[০-৯]/gu, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
    if (!text) return { ok: true, value: null };
    if (metric === "sleep_minutes") {
        // Hours, optionally with a decimal (7.5) or h:mm (7:30).
        const match = /^(\d{1,2})(?:[.:](\d{1,2}))?$/u.exec(text);
        if (!match) return { ok: false };
        if (text.includes(":") && Number(match[2] ?? 0) >= 60) return { ok: false };
        const minutes = text.includes(":") ? Number(match[1]) * 60 + Number(match[2] ?? 0) : Math.round(Number(text) * 60);
        return minutes > 0 && minutes <= 1440 ? { ok: true, value: minutes } : { ok: false };
    }
    if (!/^\d{1,6}$/u.test(text)) return { ok: false };
    const value = Number(text);
    const [min, max] = metric === "steps" ? [0, 200000] : metric === "active_minutes" ? [0, 1440] : [30, 250];
    return value >= min && value <= max ? { ok: true, value } : { ok: false };
}
