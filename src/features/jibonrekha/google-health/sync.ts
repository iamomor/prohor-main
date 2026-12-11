import "server-only";
import { randomUUID } from "node:crypto";
import { decryptToken, encryptToken, GoogleHealthOAuthError, refreshToken, scopes } from "./oauth";
import { dailyActiveMinutes, dailyHeartRate, dailySteps, listGoogleHealthPage } from "./provider";
import { sleepDays } from "./sleep";
import { googleHealthConfig } from "./server";

export async function syncGoogleHealthSleep(config: NonNullable<ReturnType<typeof googleHealthConfig>>, ownerId: string) {
    const syncId = randomUUID();
    const now = new Date();
    const staleLease = new Date(now.getTime() - 120000).toISOString();
    const { data, error } = await config.db.from("jibonrekha_google_health_connections")
        .update({ sync_id: syncId, sync_started_at: now.toISOString() })
        .eq("owner_id", ownerId).overlaps("granted_scopes", [scopes.sleep, scopes.activity, scopes.measurements])
        .not("identity_verified_at", "is", null)
        .or(`sync_started_at.is.null,sync_started_at.lt.${staleLease}`)
        .select("refresh_token_ciphertext,granted_scopes").maybeSingle();
    if (error) return "unavailable";
    if (!data) return "not-ready";

    try {
        const token = await refreshToken(config, decryptToken(data.refresh_token_ciphertext, config.key, ownerId));
        const granted: string[] = token.scope?.split(/\s+/u) ?? data.granted_scopes;
        const sleepAllowed = granted.includes(scopes.sleep) && data.granted_scopes.includes(scopes.sleep);
        const stepsAllowed = granted.includes(scopes.activity) && data.granted_scopes.includes(scopes.activity);
        const heartAllowed = granted.includes(scopes.measurements) && data.granted_scopes.includes(scopes.measurements);
        if (!sleepAllowed && !stepsAllowed && !heartAllowed) return "permission-required";
        // Use the provider's civil end date so overnight sleep is assigned to the wake date.
        if (token.refresh_token) {
            const rotation = await config.db.from("jibonrekha_google_health_connections")
                .update({ refresh_token_ciphertext: encryptToken(token.refresh_token, config.key, ownerId) })
                .eq("owner_id", ownerId).eq("sync_id", syncId).select("owner_id").maybeSingle();
            if (rotation.error || !rotation.data) return "unavailable";
        }
        const through = new Date(now.getTime() + 21600000).toISOString().slice(0, 10);
        const from = new Date(Date.parse(through) - 6 * 86400000).toISOString().slice(0, 10);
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
            const days = sleepDays(points);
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
        const [sleep, steps, heart] = await Promise.allSettled([
            sleepAllowed ? gatherSleep() : Promise.resolve(null),
            stepsAllowed ? gatherActivity() : Promise.resolve(null),
            heartAllowed ? dailyHeartRate(token.access_token, from, until) : Promise.resolve(null),
        ]);
        const days = sleep.status === "fulfilled" ? sleep.value : null;
        const movement = steps.status === "fulfilled" ? steps.value : null;
        const heartDays = heart.status === "fulfilled" ? heart.value : null;
        if (!days && !movement && !heartDays) return "unavailable";
        const result = await config.db.rpc("jibonrekha_commit_google_health_metrics", {
            p_owner: ownerId, p_sync: syncId, p_from: from, p_through: through,
            p_sleep: days?.map(day => ({
                local_date: day.date,
                ciphertext: encryptToken(JSON.stringify(day), config.key, `${ownerId}:sleep:${day.date}`),
            })) ?? null,
            p_steps: movement?.map(([date, values]) => ({
                local_date: date,
                ciphertext: encryptToken(JSON.stringify(values), config.key, `${ownerId}:steps:${date}`),
            })) ?? null,
            p_heart: heartDays?.map(day => ({
                local_date: day.date,
                ciphertext: encryptToken(JSON.stringify(day), config.key, `${ownerId}:heart:${day.date}`),
            })) ?? null,
        });
        if (result.error || result.data !== true) return "unavailable";
        return [sleep, steps, heart].some(result => result.status === "rejected") ? "partial" : "synced";
    } catch (error) {
        if (error instanceof GoogleHealthOAuthError && error.reason === "invalid_grant") {
            const result = await config.db.from("jibonrekha_google_health_connections")
                .update({ identity_verified_at: null }).eq("owner_id", ownerId).eq("sync_id", syncId);
            return result.error ? "unavailable" : "authorization-required";
        }
        return "unavailable";
    } finally {
        // Keep the start timestamp for the cooldown, and release only our own lease.
        await config.db.from("jibonrekha_google_health_connections").update({ sync_id: null })
            .eq("owner_id", ownerId).eq("sync_id", syncId);
    }
}
