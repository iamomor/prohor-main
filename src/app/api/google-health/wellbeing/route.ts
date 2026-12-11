import { jsonNoStore } from "@/lib/api-response";
import { z } from "zod";
import { sameOriginRequest } from "@/lib/auth/validation";
import { googleHealthActivitySchema, googleHealthDaysSchema, googleHealthWellbeingSchema } from "@/lib/contracts/jibonrekha-current";
import { decryptToken } from "@/features/jibonrekha/google-health/oauth";
import { googleHealthConfig, googleHealthSession } from "@/features/jibonrekha/google-health/server";
import { syncGoogleHealthSleep } from "@/features/jibonrekha/google-health/sync";

export const runtime = "nodejs";
const wellbeingFields = googleHealthWellbeingSchema.shape;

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
    if (!googleHealthDaysSchema.safeParse(range).success) return jsonNoStore({ code: "invalid-range" }, 400);
    const today = new Date(Date.now() + 21600000).toISOString().slice(0, 10);
    const from = new Date(Date.parse(today) - (Number(range) - 1) * 86400000).toISOString().slice(0, 10);
    const { data, error } = await ctx.config.db.from("jibonrekha_google_health_sleep_days")
        .select("local_date,ciphertext,steps_ciphertext,heart_ciphertext,weight_ciphertext,resting_ciphertext,hrv_ciphertext,exercise_ciphertext,energy_ciphertext,latest_heart_ciphertext").eq("owner_id", ctx.session.ownerId).gte("local_date", from).lte("local_date", today)
        .order("local_date", { ascending: false }).limit(30);
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    try {
        const days = data.filter(row => row.ciphertext !== null).map(row => wellbeingFields.days.element.parse(JSON.parse(decryptToken(
            row.ciphertext, ctx.config.key, `${ctx.session.ownerId}:sleep:${row.local_date}`,
        ))));
        const steps = data.filter(row => row.steps_ciphertext !== null).map(row => {
            const payload: unknown = JSON.parse(decryptToken(row.steps_ciphertext, ctx.config.key, `${ctx.session.ownerId}:steps:${row.local_date}`));
            return { date: row.local_date, ...googleHealthActivitySchema.parse(typeof payload === "number" ? { steps: payload } : payload) };
        });
        const heart = data.filter(row => row.heart_ciphertext !== null).map(row => wellbeingFields.heart.element.parse(JSON.parse(
            decryptToken(row.heart_ciphertext, ctx.config.key, `${ctx.session.ownerId}:heart:${row.local_date}`),
        )));
        const weight = data.filter(row => row.weight_ciphertext !== null).map(row => wellbeingFields.weight.element.parse(JSON.parse(
            decryptToken(row.weight_ciphertext, ctx.config.key, `${ctx.session.ownerId}:weight:${row.local_date}`),
        )));
        const read = <T,>(column: "resting_ciphertext" | "hrv_ciphertext" | "exercise_ciphertext" | "energy_ciphertext" | "latest_heart_ciphertext",
            label: string, schema: z.ZodType<T>) => data.flatMap(row => row[column] === null ? [] : [schema.parse(JSON.parse(
                decryptToken(row[column], ctx.config.key, `${ctx.session.ownerId}:${label}:${row.local_date}`)))]);
        const latestHeart = read("latest_heart_ciphertext", "latest-heart", wellbeingFields.latestHeart.unwrap())
            .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0] ?? null;
        return jsonNoStore({
            days, steps, heart, weight,
            resting: read("resting_ciphertext", "resting", wellbeingFields.resting.element),
            hrv: read("hrv_ciphertext", "hrv", wellbeingFields.hrv.element),
            exercise: read("exercise_ciphertext", "exercise", wellbeingFields.exercise.element),
            energy: read("energy_ciphertext", "energy", wellbeingFields.energy.element),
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
