import { createHash, timingSafeEqual } from "node:crypto";

const minSecretLength = 32;

function digest(value: string) {
    return createHash("sha256").update(value).digest();
}

/** Constant-time bearer check. A missing or short secret always denies. */
export function schedulerAuthorized(header: string | null, secret: string | undefined) {
    if (!secret || secret.length < minSecretLength) return false;
    return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${secret}`));
}

/**
 * Whether a background caller is configured in this deployment. This does not
 * prove a run happened, so the UI shows it with the last real sync time.
 */
export function backgroundSyncConfigured(env: Record<string, string | undefined>) {
    const vercelCron = env.VERCEL === "1" && (env.CRON_SECRET?.length ?? 0) >= minSecretLength;
    const external = env.GOOGLE_HEALTH_EXTERNAL_SCHEDULER === "true"
        && (env.GOOGLE_HEALTH_SCHEDULER_SECRET?.length ?? 0) >= minSecretLength;
    return vercelCron || external;
}
