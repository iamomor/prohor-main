import { jsonNoStore } from "@/lib/api-response";
import { scopes } from "@/features/jibonrekha/google-health/oauth";
import { schedulerAuthorized } from "@/features/jibonrekha/google-health/scheduler-auth";
import { googleHealthConfig } from "@/features/jibonrekha/google-health/server";
import { syncGoogleHealthSleep } from "@/features/jibonrekha/google-health/sync";

export const runtime = "nodejs";
// 300 s is the documented maximum on every Vercel plan with fluid compute (the default).
export const maxDuration = 300;

// Stop starting new syncs well before maxDuration so an in-flight one can finish.
const budgetMs = 240000;
const batchSize = 25;
const maxBatches = 40; // hard ceiling of 1,000 connections per run

/**
 * Idempotent and safe to repeat or overlap: each connection is claimed with its own lease,
 * a run only picks connections whose last sync is older than 6 hours, and backoff is
 * respected. A replayed or overlapping call therefore finds nothing left to do.
 * Logs and responses contain counts only: never ids, health values or tokens.
 */
async function run(request: Request, secret: string | undefined) {
    if (!schedulerAuthorized(request.headers.get("authorization"), secret)) {
        return jsonNoStore({ code: "request-denied" }, 403);
    }
    const config = googleHealthConfig();
    if (!config) return jsonNoStore({ code: "unavailable" }, 503);
    const started = Date.now();
    const outcomes: string[] = [];
    let due = 0;
    const tried = new Set<string>();
    for (let batch = 0; batch < maxBatches && Date.now() - started < budgetMs; batch++) {
        const now = Date.now();
        const { data, error } = await config.db.from("jibonrekha_google_health_connections")
            .select("owner_id").overlaps("granted_scopes", [scopes.sleep, scopes.activity, scopes.measurements])
            .not("identity_verified_at", "is", null)
            .or(`last_sync_at.is.null,last_sync_at.lt.${new Date(now - 6 * 3600000).toISOString()}`)
            .or(`sync_started_at.is.null,sync_started_at.lt.${new Date(now - 30 * 60000).toISOString()}`)
            .or(`retry_not_before.is.null,retry_not_before.lt.${new Date(now).toISOString()}`)
            // Oldest first, so a run cut short by the budget continues where it stopped next time.
            .order("last_sync_at", { ascending: true, nullsFirst: true }).limit(batchSize);
        if (error) return jsonNoStore({ code: "unavailable", attempted: outcomes.length }, 503);
        const fresh = data.filter(row => !tried.has(row.owner_id));
        if (!fresh.length) break;
        due += fresh.length;
        for (const row of fresh) {
            if (Date.now() - started > budgetMs) break;
            tried.add(row.owner_id);
            outcomes.push(await syncGoogleHealthSleep(config, row.owner_id, "scheduled"));
        }
    }
    const count = (status: string) => outcomes.filter(item => item === status).length;
    const summary = {
        due, attempted: outcomes.length, synced: count("synced"), empty: count("empty"), partial: count("partial"),
        rateLimited: count("rate-limited"), reconnectRequired: count("authorization-required"), failed: count("unavailable"),
    };
    console.info("google-health scheduler", JSON.stringify(summary));
    return jsonNoStore(summary, 200);
}

// Vercel Cron calls GET with `Authorization: Bearer $CRON_SECRET`.
export function GET(request: Request) {
    return run(request, process.env.CRON_SECRET);
}

// Any other scheduler calls POST with `Authorization: Bearer $GOOGLE_HEALTH_SCHEDULER_SECRET`.
export function POST(request: Request) {
    return run(request, process.env.GOOGLE_HEALTH_SCHEDULER_SECRET);
}
