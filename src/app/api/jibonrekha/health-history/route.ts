import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";
import { DEFAULT_TIME_ZONE, localDateIn } from "@/features/jibonrekha/day-status";
import { healthRangeDays, maternalRecordMetric, maternalRecordMetrics, priorHealthRange, resolveHealthDays, shiftHealthDate, type ConnectedSession, type HealthMetric, type HealthPoint } from "@/features/jibonrekha/health-history";
import { healthHistoryQuerySchema } from "@/lib/contracts/jibonrekha-current";
import { readMaternalObservations, type MaternalObservationRow } from "@/features/jibonrekha/read-maternal-observations";
import { googleHealthConfig } from "@/features/jibonrekha/google-health/server";
import { readGoogleWellbeing } from "@/features/jibonrekha/google-health/read-wellbeing";
import { measureSeries } from "@/features/jibonrekha/measure-series";
import { syntheticHealthHistory } from "@/features/jibonrekha/health-demo";
import { accountDueDate } from "@/features/jibonrekha/account-journey";

export const runtime = "nodejs";
const manualMetrics = { steps: "steps", sleep_minutes: "sleep", pulse_bpm: "pulse", active_minutes: "active_minutes" } as const;
const syntheticWriter = (writer: string | null) => writer === "test.prohor_sync" || writer === "test.wifi_acceptance";
const pageSize = 800;
const maxPages = 5;

async function readHistoryPages<Row>(read: (from: number, to: number) => PromiseLike<{
    data: Row[] | null; error: unknown;
}>, pages = maxPages) {
    const data: Row[] = [];
    for (let page = 0; page < pages; page++) {
        const result = await read(page * pageSize, (page + 1) * pageSize - 1);
        if (result.error || !result.data) return { data, error: true, truncated: false };
        data.push(...result.data);
        if (result.data.length < pageSize) return { data, error: false, truncated: false };
    }
    return { data, error: false, truncated: true };
}

export async function GET(request: Request) {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status !== 200 || !db) return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 503 : identity.status);
    if (identity.profile.role !== "mother") return jsonNoStore({ code: "mother-required" }, 403);
    const params = new URL(request.url).searchParams;
    const parsed = healthHistoryQuerySchema.safeParse({ from: params.get("from"), to: params.get("to"), pregnancy: params.get("pregnancy") });
    if (!parsed.success) return jsonNoStore({ code: "invalid-range" }, 400);
    const { from, to, pregnancy } = parsed.data;
    const today = localDateIn(Date.now(), DEFAULT_TIME_ZONE);
    let episode: HealthPoint["date"] | undefined;
    let birth: string | null | undefined;
    const otherEpisodes: { from: string; to: string }[] = [];
    if (pregnancy) {
        // The selected pregnancy (and its birth) is fetched by id directly, so
        // an account with many records never 404s its own older pregnancy.
        const [selectedResult, records, selectedBirths, births] = await Promise.all([
            db.from("pregnancy_records").select("id,estimated_due_date,last_menstrual_period_date")
                .eq("id", pregnancy).maybeSingle(),
            db.from("pregnancy_records").select("id,estimated_due_date,last_menstrual_period_date")
                .neq("id", pregnancy).order("created_at", { ascending: false }).limit(51),
            db.from("baby_records").select("pregnancy_id,birth_date")
                .eq("pregnancy_id", pregnancy).order("birth_date").limit(10),
            db.from("baby_records").select("pregnancy_id,birth_date").order("birth_date").limit(101),
        ]);
        if (selectedResult.error || records.error || selectedBirths.error || births.error)
            return jsonNoStore({ code: "unavailable" }, 503);
        const selected = selectedResult.data;
        if (!selected) return jsonNoStore({ code: "missing-pregnancy" }, 404);
        const due = accountDueDate(selected);
        if (due) episode = shiftHealthDate(due, -280);
        birth = selectedBirths.data.find(item => item.birth_date)?.birth_date;
        for (const record of records.data) {
            const other = accountDueDate(record);
            if (!other) continue;
            otherEpisodes.push({ from: shiftHealthDate(other, -280),
                to: births.data.find(item => item.pregnancy_id === record.id && item.birth_date)?.birth_date ?? shiftHealthDate(other, 6) });
        }
    }
    const synthetic = process.env.PROHOR_REVIEW_SYNTHETIC_ONLY === "true";
    const real = !synthetic && process.env.PROHOR_WEARABLE_REAL_DATA_ENABLED === "true";
    if (from > today) return jsonNoStore({ days: [], sessions: [], today, unavailable: [], synthetic }, 200);
    const through = to > today ? today : to;
    const comparison = healthRangeDays(parsed.data) <= 31 ? priorHealthRange(parsed.data) : null;
    const first = comparison?.from ?? from;
    const boundaries = [`${first}T00:00:00+06:00`, `${shiftHealthDate(through, 1)}T00:00:00+06:00`];
    const google = googleHealthConfig();
    const enabled = process.env.PROHOR_WEARABLE_ENABLED === "true";
    // One gate for every connected source (phone, bluetooth, Google): the
    // wearable switch on, not synthetic review, and real data allowed.
    const wearable = enabled && real;
    let googleScopes: string[] | null = null;
    let googleConnectionError = false;
    if (google && wearable) {
        const connection = await google.db.from("jibonrekha_google_health_connections")
            .select("granted_scopes").eq("owner_id", identity.profile.user_id).maybeSingle();
        if (connection.error) googleConnectionError = true;
        else googleScopes = connection.data?.granted_scopes ?? null;
    }
    const observationsResult = readHistoryPages((start, end) => readMaternalObservations(fields => {
        const readings = db.from("health_observations").select(fields)
            .in("kind", ["weight", "systolic_blood_pressure", "diastolic_blood_pressure", "hemoglobin", "glucose", "temperature", "fetal_heart_rate"])
            .gte("observed_at", boundaries[0]).lt("observed_at", boundaries[1]).order("observed_at").order("id");
        return (pregnancy ? readings.eq("pregnancy_id", pregnancy) : readings)
            .range(start, end).overrideTypes<MaternalObservationRow[], { merge: false }>();
    }));
    const [manual, steps, phone, savedGoogle, observations, connected, corrections] = await Promise.all([
        readHistoryPages((start, end) => db.from("jibonrekha_daily_entries").select("local_date,metric,value,updated_at")
            .gte("local_date", first).lte("local_date", through).order("local_date").order("metric").range(start, end)),
        wearable ? db.from("jibonrekha_phone_steps").select("local_date,steps,origin_package,received_at")
            .gte("local_date", first).lte("local_date", through).order("local_date") : null,
        wearable ? readHistoryPages((start, end) => db.from("jibonrekha_phone_metrics").select("local_date,metric,value,origin_package,measured_at,received_at")
            .gte("local_date", first).lte("local_date", through).order("local_date").order("metric").range(start, end)) : null,
        google && wearable && !googleConnectionError
            ? readGoogleWellbeing(google, identity.profile.user_id, first, through, googleScopes) : null,
        observationsResult,
        wearable ? readHistoryPages((start, end) => db.from("jibonrekha_connected_observations").select("kind,transport,local_date,observed_at,saved_at,writer,detail")
            .gte("local_date", first).lte("local_date", through).order("observed_at").order("record_key").range(start, end)) : null,
        // Corrections page far beyond the other caps: a truncated superseded
        // set must never blank the clinical history (see active below).
        readHistoryPages((start, end) => db.from("jr_observation_corrections").select("old_observation_id").eq("subject", "mother")
            .order("corrected_at", { ascending: false }).order("old_observation_id").range(start, end), 100),
    ]);
    if (manual.error || observations.error || corrections.error) return jsonNoStore({ code: "unavailable" }, 503);

    const points: HealthPoint[] = [];
    const sessions: ConnectedSession[] = [];
    // Stored detail is validated before use; one malformed row is skipped and
    // flagged, never trusted into the response or allowed to break the read.
    const sessionDetail = z.object({
        started_at: z.iso.datetime({ offset: true }), ended_at: z.iso.datetime({ offset: true }),
        stages: z.array(z.object({ stage: z.number(), start: z.string(), end: z.string() })).optional(),
        exercise_type: z.number().optional(),
    });
    const pulseDetail = z.object({ value: z.number().finite(), secondary: z.number().finite().optional() });
    let connectedDetailInvalid = false;
    for (const row of connected?.data ?? []) {
        if (row.kind === "sleep_session" || row.kind === "exercise_session") {
            const detail = sessionDetail.safeParse(row.detail);
            if (!detail.success) { connectedDetailInvalid = true; continue; }
            sessions.push({ date: row.local_date, source: "phone", metric: row.kind === "sleep_session" ? "sleep" : "exercise",
                start: detail.data.started_at, end: detail.data.ended_at, writer: row.writer ?? undefined,
                stages: detail.data.stages, exerciseType: detail.data.exercise_type });
        } else {
            const detail = pulseDetail.safeParse(row.detail);
            if (!detail.success) { connectedDetailInvalid = true; continue; }
            points.push({ date: row.local_date, metric: row.kind === "blood_pressure" ? "blood_pressure" : "pulse",
                value: detail.data.value, second: detail.data.secondary, source: row.transport === "bluetooth" ? "bluetooth" : "phone",
                writer: row.writer, measuredAt: row.observed_at, updatedAt: row.saved_at });
        }
    }
    for (const row of manual.data) {
        const metric = manualMetrics[row.metric as keyof typeof manualMetrics];
        if (metric) points.push({ date: row.local_date, metric, value: Number(row.value), source: "manual", updatedAt: row.updated_at });
    }
    for (const row of steps?.data ?? []) points.push({ date: row.local_date, metric: "steps", value: Number(row.steps),
        source: "phone", writer: row.origin_package, updatedAt: row.received_at, synthetic: syntheticWriter(row.origin_package) });
    for (const row of phone?.data ?? []) points.push({ date: row.local_date, metric: row.metric as HealthMetric,
        value: Number(row.value), source: "phone", writer: row.origin_package, measuredAt: row.measured_at ?? undefined,
        updatedAt: row.received_at, synthetic: syntheticWriter(row.origin_package),
        ...(row.metric === "oxygen_saturation" && { oxygenMethod: "spot" as const }) });
    if (savedGoogle) {
        function add(date: string, metric: HealthMetric, value: number | undefined, details: Partial<HealthPoint> = {}) {
            if (value !== undefined) points.push({ date, metric, value, source: "google", ...details });
        }
        for (const row of savedGoogle.steps) { add(row.date, "steps", row.steps); add(row.date, "active_minutes", row.activeMinutes); }
        for (const row of savedGoogle.days) {
            add(row.date, "sleep", row.minutes, { measuredAt: row.end, start: row.start, end: row.end, stages: row.stages });
            for (const session of row.sessions ?? []) sessions.push({
                date: row.date, source: "google", metric: "sleep", start: session.start, end: session.end, stageMinutes: session.stages,
            });
        }
        for (const row of savedGoogle.heart) { add(row.date, "heart_average", row.average); add(row.date, "heart_min", row.min); add(row.date, "heart_max", row.max); }
        for (const row of savedGoogle.latestHeartByDay) add(row.date, "heart_latest", row.bpm, { measuredAt: row.measuredAt });
        for (const row of savedGoogle.resting) add(row.date, "resting_heart", row.bpm);
        for (const row of savedGoogle.hrv) { add(row.date, "hrv", row.averageMs); add(row.date, "hrv_deep", row.deepSleepRmssdMs); }
        for (const row of savedGoogle.exercise) add(row.date, "exercise", row.minutes, { sessions: row.sessions });
        for (const row of savedGoogle.energy) add(row.date, "energy", row.activeKcal);
        for (const row of savedGoogle.distance) add(row.date, "distance", row.meters);
        for (const row of savedGoogle.oxygen) add(row.date, "oxygen_saturation", row.percentage, { oxygenMethod: "sleep-average" });
        for (const row of savedGoogle.weight) add(row.date, "weight", row.kilograms, { measuredAt: row.measuredAt });
    }
    const clinical = (row: { verification: string }) => row.verification === "clinician_confirmed" ? "clinical" : "manual";
    const superseded = new Set(corrections.data.map(row => row.old_observation_id));
    // Filter with whatever superseded set was read; truncation is flagged in
    // unavailable below instead of dropping every clinical reading.
    const active = observations.data.filter(row => !superseded.has(row.id));
    for (const row of active) {
        const metric = maternalRecordMetric(row.kind, row.unit);
        if (!metric || metric === "blood_pressure") continue;
        const original = Number(row.value);
        if (!row.value.trim() || !Number.isFinite(original)) continue;
        const value = row.unit === "g" ? original / 1000 : row.unit === "[degF]" ? (original - 32) * 5 / 9 : original;
        points.push({ date: localDateIn(Date.parse(row.observed_at)), metric, value, source: clinical(row), measuredAt: row.observed_at,
            ...(row.source === "document_extracted" && row.verification === "user_verified" && { provenance: "reviewed-report" as const }) });
    }
    const readingsByPregnancy = Map.groupBy(active, row => row.pregnancy_id);
    for (const readings of readingsByPregnancy.values()) {
        for (const pair of measureSeries(readings, "bp", clinical)) {
            points.push({ date: localDateIn(Date.parse(pair.at)), metric: "blood_pressure", value: pair.values[0], second: pair.values[1],
                source: pair.source === "clinical" ? "clinical" : "manual", measuredAt: pair.at });
        }
    }
    function withinEpisode(date: string) {
        return Boolean(episode && date >= episode && (!birth || date <= birth));
    }
    function unambiguous(date: string) {
        return !otherEpisodes.some(other => other.from <= date && other.to >= date);
    }
    const scoped = pregnancy ? points.filter(point => {
        if (!withinEpisode(point.date)) return false;
        if ((point.source === "manual" || point.source === "clinical") && maternalRecordMetrics.some(metric => metric === point.metric)) return true;
        return unambiguous(point.date);
    }) : points;
    if (synthetic && identity.profile.email === "test.mother@prohor.demo") {
        const { data: demo } = await db.from("pregnancy_records").select("id,estimated_due_date,last_menstrual_period_date")
            .eq("label", "Synthetic review pregnancy").maybeSingle();
        const due = demo && (!pregnancy || pregnancy === demo.id) ? accountDueDate(demo) : null;
        if (due) {
            const existing = new Set(scoped.map(point => `${point.date}/${point.metric}/${point.source}`));
            const fixture = syntheticHealthHistory(shiftHealthDate(due, -280), today, { from: first, to: through });
            scoped.push(...fixture.filter(point => !existing.has(`${point.date}/${point.metric}/${point.source}`) && (!birth || point.date <= birth)));
        }
    }
    // Say why a pregnancy-scoped history is empty or partial instead of
    // presenting it as "no data": no dating basis, or connected points that
    // fall in two pregnancies and cannot be attributed to either.
    const overlapExcluded = Boolean(pregnancy && episode) && (
        points.some(point => withinEpisode(point.date) && !unambiguous(point.date) &&
            !((point.source === "manual" || point.source === "clinical") &&
                maternalRecordMetrics.some(metric => metric === point.metric))) ||
        sessions.some(row => withinEpisode(row.date) && !unambiguous(row.date)));
    return jsonNoStore({ days: resolveHealthDays(scoped), sessions: pregnancy ? sessions.filter(row => withinEpisode(row.date) && unambiguous(row.date)) : sessions,
        today, synthetic, unavailable: [
        ...(steps?.error || phone?.error || phone?.truncated ? ["phone"] : []),
        ...(google && wearable && (!savedGoogle || savedGoogle.partial) ? ["google"] : []),
        ...(manual.truncated || observations.truncated || corrections.truncated ? ["records"] : []),
        ...(connected?.error || connected?.truncated || connectedDetailInvalid ? ["connected-history"] : []),
        ...(pregnancy && !episode ? ["pregnancy-dates"] : []),
        ...(overlapExcluded ? ["overlap"] : []),
    ] }, 200);
}
