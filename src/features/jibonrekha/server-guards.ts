/**
 * Server-side only (imported by API routes). Durable rate limiting + consent recording for Jibonrekha writes
 * (migrations 20261225050000). Both are staged safely:
 *
 * - Pre-migration the RPCs do not exist. PostgREST reports a missing
 *   function as PGRST202 (Postgres 42883); that specific failure means
 *   "not applied yet" and the write proceeds exactly as before.
 * - Post-migration a rate-limit refusal is a 429, and any other
 *   rate-limit error fails closed (503) rather than silently dropping
 *   the cap. Consent recording fails closed only where consent is the
 *   point of the action (connect/save); withdrawal and erasure paths
 *   record best-effort and are never blocked by the audit write.
 */

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
export type RpcDb = {
    rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<RpcResult>;
};

export function isMissingRpc(error: { code?: string; message?: string } | null | undefined): boolean {
    if (!error) return false;
    if (error.code === "PGRST202" || error.code === "42883" || error.code === "42P01" || error.code === "PGRST205")
        return true;
    return /could not find the function|function .* does not exist|relation .* does not exist/iu
        .test(error.message ?? "");
}

export type RateLimitOutcome = "allowed" | "limited" | "pre-migration" | "error";

/** Authenticated-session rate limit (auth.uid() inside the RPC). */
export async function checkRateLimit(db: RpcDb, action: string): Promise<RateLimitOutcome> {
    const { data, error } = await db.rpc("jr_rate_limit", { p_action: action });
    if (error) return isMissingRpc(error) ? "pre-migration" : "error";
    return data === true ? "allowed" : "limited";
}

/** Service-role rate limit for a known owner (bluetooth, Google sync). */
export async function checkRateLimitFor(db: RpcDb, ownerId: string, action: string): Promise<RateLimitOutcome> {
    const { data, error } = await db.rpc("jr_rate_limit_for", { p_owner: ownerId, p_action: action });
    if (error) return isMissingRpc(error) ? "pre-migration" : "error";
    return data === true ? "allowed" : "limited";
}

/**
 * Phone-token rate limit. The RPC resolves the owner from the token hash;
 * it returns null when the token is unknown/expired, in which case the
 * import RPC itself will answer 401, so the limiter stays out of the way.
 */
export async function checkPhoneRateLimit(db: RpcDb, tokenHash: string): Promise<RateLimitOutcome> {
    const { data, error } = await db.rpc("jr_rate_limit_phone", { p_token: tokenHash });
    if (error) return isMissingRpc(error) ? "pre-migration" : "error";
    if (data === null || data === undefined) return "allowed";
    return data === true ? "allowed" : "limited";
}

export type ConsentKind =
    | "google_health_connect" | "google_health_connected" | "google_health_disconnect"
    | "google_health_delete_imports" | "bluetooth_pulse_save" | "bluetooth_pulse_delete"
    | "phone_link_prepare" | "phone_revoke" | "print" | "share";

export type ConsentOutcome = "recorded" | "pre-migration" | "error";

/** Record a consent event for the signed-in mother. Scope must carry no health values. */
export async function recordConsent(
    db: RpcDb, kind: ConsentKind, granted: boolean, scope: Record<string, unknown> = {},
): Promise<ConsentOutcome> {
    const { error } = await db.rpc("jr_record_consent", {
        p_kind: kind, p_granted: granted, p_scope: scope,
    });
    if (error) return isMissingRpc(error) ? "pre-migration" : "error";
    return "recorded";
}

/** Service-role variant for flows that already resolved the owner server-side. */
export async function recordConsentFor(
    db: RpcDb, ownerId: string, kind: ConsentKind, granted: boolean,
    scope: Record<string, unknown> = {},
): Promise<ConsentOutcome> {
    const { error } = await db.rpc("jr_record_consent_for", {
        p_owner: ownerId, p_kind: kind, p_granted: granted, p_scope: scope,
    });
    if (error) return isMissingRpc(error) ? "pre-migration" : "error";
    return "recorded";
}
