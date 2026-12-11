import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginRequest } from "@/lib/auth/validation";
import { authorizationUrl, createTransaction, decryptToken, encryptToken, hashState, revokeToken, scopes } from "@/features/jibonrekha/google-health/oauth";
import { googleHealthConfig, googleHealthSession } from "@/features/jibonrekha/google-health/server";

export const runtime = "nodejs";
const requestSchema = z.strictObject({
    consent: z.literal(true),
    categories: z.array(z.enum(["sleep", "activity", "measurements"])).min(1).max(3),
});

export async function GET() {
    const session = await googleHealthSession();
    if (!session) return jsonNoStore({ code: "session-required" }, 401);
    const config = googleHealthConfig();
    if (!config) return jsonNoStore({ configured: false }, 200);
    const { data, error } = await config.db.from("jibonrekha_google_health_connections")
        .select("granted_scopes,connected_at,last_sync_at,identity_verified_at").eq("owner_id", session.ownerId).maybeSingle();
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    // Google withdrew access (revoked, or a 7-day Testing-mode token expired): keep the row, ask to reconnect.
    if (data && !data.identity_verified_at) return jsonNoStore({ configured: true, connection: null, reconnect: true }, 200);
    const connection = data && { granted_scopes: data.granted_scopes, connected_at: data.connected_at, last_sync_at: data.last_sync_at };
    return jsonNoStore({ configured: true, connection }, 200);
}

export async function POST(request: Request) {
    const session = await googleHealthSession();
    if (!session) return jsonNoStore({ code: "session-required" }, 401);
    const config = googleHealthConfig();
    if (!config) return jsonNoStore({ code: "unavailable" }, 503);
    if (!sameOriginRequest(request, config.origin)) return jsonNoStore({ code: "request-denied" }, 403);
    let body: unknown;
    try { body = await boundedJson(request, 512); } catch { return jsonNoStore({ code: "invalid-input" }, 400); }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
    // Remove this mother's expired attempts (a claimed one may still be finishing), and cap the rest, so repeated
    // clicks cannot pile up rows. Abandoned attempts expire after 10 minutes anyway.
    const nowIso = new Date().toISOString();
    const cleanup = await config.db.from("jibonrekha_google_health_oauth_transactions").delete()
        .eq("owner_id", session.ownerId).lte("expires_at", nowIso);
    if (cleanup.error) return jsonNoStore({ code: "unavailable" }, 503);
    const open = await config.db.from("jibonrekha_google_health_oauth_transactions")
        .select("state_hash", { count: "exact", head: true }).eq("owner_id", session.ownerId);
    if (open.error) return jsonNoStore({ code: "unavailable" }, 503);
    if ((open.count ?? 0) >= 5) return jsonNoStore({ code: "too-many-attempts" }, 429);
    const transaction = createTransaction();
    const { error } = await config.db.from("jibonrekha_google_health_oauth_transactions").insert({
        owner_id: session.ownerId,
        session_id: session.sessionId,
        state_hash: hashState(transaction.state),
        verifier_ciphertext: encryptToken(transaction.verifier, config.key, session.ownerId),
        expires_at: new Date(Date.now() + 600000).toISOString(),
        requested_scopes: [...new Set(parsed.data.categories.map(category => scopes[category]))],
    });
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    return jsonNoStore({ authorize: authorizationUrl(config, transaction, parsed.data.categories).href }, 200);
}

export async function DELETE(request: Request) {
    const session = await googleHealthSession();
    if (!session) return jsonNoStore({ code: "session-required" }, 401);
    const config = googleHealthConfig();
    if (!config) return jsonNoStore({ code: "unavailable" }, 503);
    if (!sameOriginRequest(request, config.origin)) return jsonNoStore({ code: "request-denied" }, 403);
    const pending = await config.db.from("jibonrekha_google_health_oauth_transactions").delete().eq("owner_id", session.ownerId);
    if (pending.error) return jsonNoStore({ code: "unavailable" }, 503);
    const { data, error } = await config.db.from("jibonrekha_google_health_connections").delete()
        .eq("owner_id", session.ownerId).select("refresh_token_ciphertext").maybeSingle();
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    if (!data) return jsonNoStore({ disconnected: true, providerRevoked: null }, 200);
    try {
        await revokeToken(decryptToken(data.refresh_token_ciphertext, config.key, session.ownerId));
        return jsonNoStore({ disconnected: true, providerRevoked: true }, 200);
    } catch {
        return jsonNoStore({ disconnected: true, providerRevoked: false }, 200);
    }
}
