import { jsonNoStore } from "@/lib/api-response";
import { scopes } from "@/features/jibonrekha/google-health/oauth";
import { schedulerAuthorized } from "@/features/jibonrekha/google-health/scheduler-auth";
import { googleHealthConfig } from "@/features/jibonrekha/google-health/server";
import { syncGoogleHealthSleep } from "@/features/jibonrekha/google-health/sync";

export const runtime = "nodejs";
export const maxDuration = 180;

// Stop picking up new connections well before maxDuration so an in-flight sync can finish.
const budgetMs = 120000;
const batchSize = 25;

async function run(request: Request, secret: string | undefined) {
    if (!schedulerAuthorized(request.headers.get("authorization"), secret)) {
        return jsonNoStore({ code: "request-denied" }, 403);
    }
    const config = googleHealthConfig();
    if (!config) return jsonNoStore({ code: "unavailable" }, 503);
    const started = Date.now();
    const due = new Date(started - 6 * 3600000).toISOString();
    const attempted = new Date(started - 30 * 60000).toISOString();
    const { data, error } = await config.db.from("jibonrekha_google_health_connections")
        .select("owner_id").overlaps("granted_scopes", [scopes.sleep, scopes.activity, scopes.measurements])
        .not("identity_verified_at", "is", null)
        .or(`last_sync_at.is.null,last_sync_at.lt.${due}`)
        .or(`sync_started_at.is.null,sync_started_at.lt.${attempted}`)
        .order("sync_started_at", { ascending: true, nullsFirst: true }).limit(batchSize);
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    const outcomes = [];
    for (const row of data) {
        if (Date.now() - started > budgetMs) break;
        outcomes.push(await syncGoogleHealthSleep(config, row.owner_id));
    }
    return jsonNoStore({
        due: data.length,
        attempted: outcomes.length,
        synced: outcomes.filter(status => status === "synced").length,
        partial: outcomes.filter(status => status === "partial").length,
    }, 200);
}

// Vercel Cron calls GET with `Authorization: Bearer $CRON_SECRET`.
export function GET(request: Request) {
    return run(request, process.env.CRON_SECRET);
}

// Any other scheduler calls POST with `Authorization: Bearer $GOOGLE_HEALTH_SCHEDULER_SECRET`.
export function POST(request: Request) {
    return run(request, process.env.GOOGLE_HEALTH_SCHEDULER_SECRET);
}
