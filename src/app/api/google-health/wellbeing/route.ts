import { jsonNoStore } from "@/lib/api-response";
import { sameOriginRequest } from "@/lib/auth/validation";
import { googleHealthDaysSchema } from "@/lib/contracts/jibonrekha-current";
import { readGoogleWellbeing } from "@/features/jibonrekha/google-health/read-wellbeing";
import { googleHealthConfig, googleHealthSession } from "@/features/jibonrekha/google-health/server";
import { syncGoogleHealthSleep } from "@/features/jibonrekha/google-health/sync";
import { checkRateLimitFor, recordConsentFor } from "@/features/jibonrekha/server-guards";

export const runtime = "nodejs";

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
    const connection = await ctx.config.db.from("jibonrekha_google_health_connections")
        .select("granted_scopes").eq("owner_id", ctx.session.ownerId).maybeSingle();
    if (connection.error) return jsonNoStore({ code: "unavailable" }, 503);
    const saved = await readGoogleWellbeing(ctx.config, ctx.session.ownerId, from, today,
        connection.data?.granted_scopes ?? null);
    if (!saved) return jsonNoStore({ code: "unavailable" }, 503);
    const { latestHeartByDay, ...rest } = saved;
    const latestHeart = latestHeartByDay.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0] ?? null;
    return jsonNoStore({ ...rest, latestHeart }, 200);
}

export async function POST(request: Request) {
    const ctx = await context(request);
    if (ctx.response) return ctx.response;
    const limited = await checkRateLimitFor(ctx.config.db, ctx.session.ownerId, "jr-google-sync");
    if (limited === "limited") return jsonNoStore({ status: "rate-limited" }, 429);
    if (limited === "error") return jsonNoStore({ status: "unavailable" }, 503);
    const status = await syncGoogleHealthSleep(ctx.config, ctx.session.ownerId,
        new URL(request.url).searchParams.get("history") === "true" ? "history" : "manual");
    return jsonNoStore({ status }, status === "synced" || status === "empty" || status === "partial" || status === "permission-required" || status === "authorization-required" ? 200 : status === "not-ready" ? 409 : status === "rate-limited" ? 429 : 503);
}

export async function DELETE(request: Request) {
    const ctx = await context(request);
    if (ctx.response) return ctx.response;
    await recordConsentFor(ctx.config.db, ctx.session.ownerId, "google_health_delete_imports", false, {});
    const { error } = await ctx.config.db.rpc("jibonrekha_delete_google_health_sleep", { p_owner: ctx.session.ownerId });
    return error ? jsonNoStore({ code: "unavailable" }, 503) : jsonNoStore({ deleted: true }, 200);
}
