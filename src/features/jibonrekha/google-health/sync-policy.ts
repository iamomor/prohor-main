/**
 * Retry and backoff rules for Google Health synchronization.
 *
 * Google documents per-user (300/min) and per-project quotas and asks clients to retry
 * 429, 503 and 504 with exponential backoff and random jitter. It does not document a
 * Retry-After header, so none is assumed.
 * https://developers.google.com/health/rate-limits
 */

export type FailureReason = "rate_limited" | "failed";

/** Statuses that mean "slow down and retry later" rather than "something is wrong". */
export function isRetryableStatus(status: unknown) {
    return status === 429 || status === 503 || status === 504;
}

export function failureReason(errors: unknown[]): FailureReason {
    return errors.some(error => isRetryableStatus((error as { status?: unknown } | null)?.status)) ? "rate_limited" : "failed";
}

const baseMs = 15 * 60000;
const capMs = 24 * 3600000;

/**
 * When the next attempt may start after `failures` consecutive failed runs (1, 2, 3, ...):
 * 15 min, 30 min, 1 h ... capped at 24 h, with "equal jitter" (between half and all of
 * the step) so many mothers' retries do not line up. `random` is injectable for tests.
 */
export function nextAttemptAt(now: number, failures: number, random: () => number = Math.random) {
    const step = Math.min(capMs, baseMs * 2 ** Math.max(0, failures - 1));
    return new Date(now + step / 2 + random() * (step / 2));
}

/**
 * A mother's own "Sync now" only waits for a provider rate limit; for other failures she
 * may retry at once. The background scheduler always waits for the backoff.
 */
export function manualSyncAllowed(retryNotBefore: string | null, reason: FailureReason | null, now: number) {
    return !(reason === "rate_limited" && retryNotBefore && Date.parse(retryNotBefore) > now);
}
