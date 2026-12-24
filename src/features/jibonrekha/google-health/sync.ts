import "server-only";
import { randomUUID } from "node:crypto";
import { decryptToken, encryptToken, GoogleHealthOAuthError, refreshToken, scopes } from "./oauth";
import { dailyActiveMinutes, dailyDistance, dailyHeartRate, dailySteps, dailyWeight, listGoogleHealthPage } from "./provider";
import { sleepDays } from "./sleep";
import { dailyActiveEnergy, dailyExercise, dailyHeartRateVariability, dailyOxygenSaturation, dailyRestingHeartRate, latestHeartRate } from "./metrics";
import { googleHealthConfig } from "./server";
import { failureReason, manualSyncAllowed, nextAttemptAt, type FailureReason } from "./sync-policy";
import { googleBackfillWindow } from "../health-history";

/** Who started the run. Only "manual" is limited by a provider rate limit; see sync-policy. */
export type SyncTrigger = "initial" | "manual" | "scheduled" | "history";

export async function syncGoogleHealthSleep(config: NonNullable<ReturnType<typeof googleHealthConfig>>, ownerId: string, trigger: SyncTrigger = "manual") {
    const syncId = randomUUID();
    const now = new Date();
    const staleLease = new Date(now.getTime() - 120000).toISOString();
    const { data, error } = await config.db.from("jibonrekha_google_health_connections")
        .update({ sync_id: syncId, sync_started_at: now.toISOString() })
        .eq("owner_id", ownerId).overlaps("granted_scopes", [scopes.sleep, scopes.activity, scopes.measurements])
        .not("identity_verified_at", "is", null)
        .or(`sync_started_at.is.null,sync_started_at.lt.${staleLease}`)
        .select("refresh_token_ciphertext,granted_scopes,failure_count,retry_not_before,last_failure_reason,history_through").maybeSingle();
    if (error) return "unavailable";
    if (!data) return "not-ready";

    // Records the outcome for the scheduler's backoff. Matched on the owner only, because a
    // successful commit has already released the lease; a deleted (disconnected) row is a no-op.
    // Match the start time so an obsolete run cannot change a replacement connection.
    async function recordOutcome(errors: unknown[] | null) {
        const update = errors === null
            ? { failure_count: 0, retry_not_before: null, last_failure_reason: null }
            : (() => {
                const failures = (data!.failure_count ?? 0) + 1;
                const reason: FailureReason = failureReason(errors);
                return { failure_count: failures, retry_not_before: nextAttemptAt(Date.now(), failures).toISOString(), last_failure_reason: reason };
            })();
        await config.db.from("jibonrekha_google_health_connections").update(update).eq("owner_id", ownerId).eq("sync_started_at", now.toISOString());
    }
    try {
        if ((trigger === "manual" || trigger === "history") && !manualSyncAllowed(data.retry_not_before, data.last_failure_reason, now.getTime())) {
            // Already backing off; a manual tap must not extend the penalty.
            return "rate-limited";
        }
        const token = await refreshToken(config, decryptToken(data.refresh_token_ciphertext, config.key, ownerId));
        const granted: string[] = token.scope?.split(/\s+/u) ?? data.granted_scopes;
        const sleepAllowed = granted.includes(scopes.sleep) && data.granted_scopes.includes(scopes.sleep);
        const stepsAllowed = granted.includes(scopes.activity) && data.granted_scopes.includes(scopes.activity);
        const heartAllowed = granted.includes(scopes.measurements) && data.granted_scopes.includes(scopes.measurements);
        if (!sleepAllowed && !stepsAllowed && !heartAllowed) {
            await recordOutcome([new Error("Google Health permission no longer granted")]);
            return "permission-required";
        }
        // Use the provider's civil end date so overnight sleep is assigned to the wake date.
        if (token.refresh_token) {
            const rotation = await config.db.from("jibonrekha_google_health_connections")
                .update({ refresh_token_ciphertext: encryptToken(token.refresh_token, config.key, ownerId) })
                .eq("owner_id", ownerId).eq("sync_id", syncId).select("owner_id").maybeSingle();
            if (rotation.error || !rotation.data) {
                if (rotation.error) await recordOutcome([rotation.error]);
                return "unavailable";
            }
        }
        const today = new Date(now.getTime() + 21600000).toISOString().slice(0, 10);
        const historical = trigger === "history" ? googleBackfillWindow(today, data.history_through) : null;
        if (trigger === "history" && !historical) { await recordOutcome(null); return "empty"; }
        const through = historical?.to ?? today;
        const from = historical?.from ?? new Date(Date.parse(through) - 6 * 86400000).toISOString().slice(0, 10);
        const until = new Date(Date.parse(through) + 86400000).toISOString().slice(0, 10);
        const filter = `sleep.interval.civil_end_time >= "${from}" AND sleep.interval.civil_end_time < "${until}"`;
        async function gatherSleep() {
            const points = [];
            let pageToken: string | undefined;
            for (let pageIndex = 0; pageIndex < 5; pageIndex++) {
                const page = await listGoogleHealthPage(token.access_token, { dataType: "sleep", filter, pageToken });
                points.push(...page.dataPoints);
                pageToken = page.nextPageToken;
                if (!pageToken) break;
            }
            if (pageToken) throw new Error("Incomplete sleep result");
            const days = sleepDays(points, true);
            if (points.length && !days.length) throw new Error("No usable sleep records");
            return days;
        }
        async function gatherActivity() {
            const [steps, minutes] = await Promise.all([
                dailySteps(token.access_token, from, until),
                dailyActiveMinutes(token.access_token, from, until),
            ]);
            const byDate = new Map<string, { steps?: number; activeMinutes?: number }>();
            for (const day of steps) byDate.set(day.date, { steps: day.steps });
            for (const day of minutes) byDate.set(day.date, { ...byDate.get(day.date), activeMinutes: day.minutes });
            return [...byDate];
        }
        const activity = stepsAllowed;
        const measurements = heartAllowed;
        // Every metric runs independently: one failure keeps that metric's stored history
        // and does not block the others.
        const tasks = {
            sleep: sleepAllowed ? gatherSleep() : null,
            steps: activity ? gatherActivity() : null,
            heart: measurements ? dailyHeartRate(token.access_token, from, until) : null,
            weight: measurements ? dailyWeight(token.access_token, from, until) : null,
            resting: measurements ? dailyRestingHeartRate(token.access_token, from, until) : null,
            hrv: measurements ? dailyHeartRateVariability(token.access_token, from, until) : null,
            latest_heart: measurements && trigger !== "history" ? latestHeartRate(token.access_token, now).then(latest => latest ? [latest] : []) : null,
            exercise: activity ? dailyExercise(token.access_token, from, until) : null,
            energy: activity ? dailyActiveEnergy(token.access_token, from, until) : null,
            distance: activity ? dailyDistance(token.access_token, from, until) : null,
            oxygen: measurements ? dailyOxygenSaturation(token.access_token, from, until) : null,
        } as const;
        const keys = Object.keys(tasks) as (keyof typeof tasks)[];
        const settled = await Promise.allSettled(keys.map(key => tasks[key] ?? Promise.resolve(null)));
        const metrics: Record<string, { local_date: string; ciphertext: string }[]> = {};
        const errors: unknown[] = [];
        settled.forEach((outcome, index) => {
            const key = keys[index];
            if (outcome.status === "rejected") { errors.push(outcome.reason); return; }
            if (outcome.value === null) return;
            const rows: [string, unknown][] = key === "steps"
                ? (outcome.value as [string, unknown][])
                : (outcome.value as { date: string }[]).map(row => [row.date, row]);
            // Existing columns keep their original associated-data labels so stored rows still decrypt.
            const label = key === "latest_heart" ? "latest-heart" : key;
            metrics[key] = rows.map(([date, value]) => ({
                local_date: date,
                ciphertext: encryptToken(JSON.stringify(value), config.key, `${ownerId}:${label}:${date}`),
            }));
        });
        if (!Object.keys(metrics).length) { await recordOutcome(errors); return errors.length && failureReason(errors) === "rate_limited" ? "rate-limited" : "unavailable"; }
        const result = await config.db.rpc("jibonrekha_commit_google_health_v2", {
            p_owner: ownerId, p_sync: syncId, p_from: from, p_through: through, p_metrics: metrics,
        });
        // A lost lease (disconnected, deleted or taken over) is not a provider failure.
        if (result.error || result.data !== true) return "unavailable";
        if (historical && !errors.length) {
            const checkpoint = await config.db.from("jibonrekha_google_health_connections").update({ history_through: historical.nextThrough })
                .eq("owner_id", ownerId).eq("sync_started_at", now.toISOString());
            if (checkpoint.error) { await recordOutcome([checkpoint.error]); return "partial"; }
        }
        await recordOutcome(errors.length ? errors : null);
        if (errors.length) return "partial";
        return Object.values(metrics).some(rows => rows.length) ? "synced" : "empty";
    } catch (error) {
        if (error instanceof GoogleHealthOAuthError && error.reason === "invalid_grant") {
            const result = await config.db.from("jibonrekha_google_health_connections")
                .update({ identity_verified_at: null }).eq("owner_id", ownerId).eq("sync_id", syncId);
            return result.error ? "unavailable" : "authorization-required";
        }
        await recordOutcome([error]);
        return "unavailable";
    } finally {
        // Keep the start timestamp for the cooldown, and release only our own lease.
        await config.db.from("jibonrekha_google_health_connections").update({ sync_id: null })
            .eq("owner_id", ownerId).eq("sync_id", syncId);
    }
}
