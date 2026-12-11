import { jsonNoStore } from "@/lib/api-response";
import { z } from "zod";
import { sameOriginRequest } from "@/lib/auth/validation";
import { decryptToken } from "@/features/jibonrekha/google-health/oauth";
import { googleHealthConfig, googleHealthSession } from "@/features/jibonrekha/google-health/server";
import { sleepDaySchema } from "@/features/jibonrekha/google-health/sleep";
import { syncGoogleHealthSleep } from "@/features/jibonrekha/google-health/sync";

export const runtime = "nodejs";
const activitySchema = z.object({
    steps: z.number().int().nonnegative().optional(),
    activeMinutes: z.number().int().nonnegative().optional(),
});
const heartSchema = z.object({ date: z.iso.date(), average: z.number().min(1).max(300),
    min: z.number().min(1).max(300).optional(), max: z.number().min(1).max(300).optional() });
const restingSchema = z.object({ date: z.iso.date(), bpm: z.number().min(20).max(250) });
const hrvSchema = z.object({ date: z.iso.date(), averageMs: z.number().positive().optional(), deepSleepRmssdMs: z.number().positive().optional() });
const exerciseSchema = z.object({ date: z.iso.date(), minutes: z.number().int().nonnegative(),
    sessions: z.array(z.object({ type: z.string(), minutes: z.number().int().nonnegative(), start: z.iso.datetime(), end: z.iso.datetime() })).max(20) });
const energySchema = z.object({ date: z.iso.date(), activeKcal: z.number().nonnegative() });
const latestHeartSchema = z.object({ date: z.iso.date(), bpm: z.number().min(1).max(300), measuredAt: z.iso.datetime() });
const weightSchema = z.object({ date: z.iso.date(), kilograms: z.number().positive().max(1000), measuredAt: z.iso.datetime() });

async function context(request?: Request) {
    const session = await googleHealthSession();
    if (!session) return { response: jsonNoStore({ code: "session-required" }, 401) } as const;
    const config = googleHealthConfig();
    if (!config) return { response: jsonNoStore({ code: "unavailable" }, 503) } as const;
    if (request && !sameOriginRequest(request, config.origin))
        return { response: jsonNoStore({ code: "request-denied" }, 403) } as const;
    return { session, config } as const;
}

export async function GET(request: Request) {
    const ctx = await context();
    if (ctx.response) return ctx.response;
    const range = new URL(request.url).searchParams.get("days") ?? "7";
    if (!["1", "7", "30"].includes(range)) return jsonNoStore({ code: "invalid-range" }, 400);
    const today = new Date(Date.now() + 21600000).toISOString().slice(0, 10);
    const from = new Date(Date.parse(today) - (Number(range) - 1) * 86400000).toISOString().slice(0, 10);
    const { data, error } = await ctx.config.db.from("jibonrekha_google_health_sleep_days")
        .select("local_date,ciphertext,steps_ciphertext,heart_ciphertext,weight_ciphertext,resting_ciphertext,hrv_ciphertext,exercise_ciphertext,energy_ciphertext,latest_heart_ciphertext").eq("owner_id", ctx.session.ownerId).gte("local_date", from).lte("local_date", today)
        .order("local_date", { ascending: false }).limit(30);
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    try {
        const days = data.filter(row => row.ciphertext !== null).map(row => sleepDaySchema.parse(JSON.parse(decryptToken(
            row.ciphertext, ctx.config.key, `${ctx.session.ownerId}:sleep:${row.local_date}`,
        ))));
        const steps = data.filter(row => row.steps_ciphertext !== null).map(row => {
            const payload: unknown = JSON.parse(decryptToken(row.steps_ciphertext, ctx.config.key, `${ctx.session.ownerId}:steps:${row.local_date}`));
            return { date: row.local_date, ...activitySchema.parse(typeof payload === "number" ? { steps: payload } : payload) };
        });
        const heart = data.filter(row => row.heart_ciphertext !== null).map(row => heartSchema.parse(JSON.parse(
            decryptToken(row.heart_ciphertext, ctx.config.key, `${ctx.session.ownerId}:heart:${row.local_date}`),
        )));
        const weight = data.filter(row => row.weight_ciphertext !== null).map(row => weightSchema.parse(JSON.parse(
            decryptToken(row.weight_ciphertext, ctx.config.key, `${ctx.session.ownerId}:weight:${row.local_date}`),
        )));
        const read = <T,>(column: "resting_ciphertext" | "hrv_ciphertext" | "exercise_ciphertext" | "energy_ciphertext" | "latest_heart_ciphertext",
            label: string, schema: z.ZodType<T>) => data.flatMap(row => row[column] === null ? [] : [schema.parse(JSON.parse(
                decryptToken(row[column], ctx.config.key, `${ctx.session.ownerId}:${label}:${row.local_date}`)))]);
        const latestHeart = read("latest_heart_ciphertext", "latest-heart", latestHeartSchema)
            .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0] ?? null;
        return jsonNoStore({
            days, steps, heart, weight,
            resting: read("resting_ciphertext", "resting", restingSchema),
            hrv: read("hrv_ciphertext", "hrv", hrvSchema),
            exercise: read("exercise_ciphertext", "exercise", exerciseSchema),
            energy: read("energy_ciphertext", "energy", energySchema),
            latestHeart,
        }, 200);
    } catch {
        return jsonNoStore({ code: "unavailable" }, 503);
    }
}

export async function POST(request: Request) {
    const ctx = await context(request);
    if (ctx.response) return ctx.response;
    const status = await syncGoogleHealthSleep(ctx.config, ctx.session.ownerId);
    return jsonNoStore({ status }, status === "synced" || status === "partial" || status === "authorization-required" ? 200 : status === "not-ready" ? 409 : status === "rate-limited" ? 429 : 503);
}

export async function DELETE(request: Request) {
    const ctx = await context(request);
    if (ctx.response) return ctx.response;
    const { error } = await ctx.config.db.rpc("jibonrekha_delete_google_health_sleep", { p_owner: ctx.session.ownerId });
    return error ? jsonNoStore({ code: "unavailable" }, 503) : jsonNoStore({ deleted: true }, 200);
}
