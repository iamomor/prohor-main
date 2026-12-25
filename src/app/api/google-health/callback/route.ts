import { NextResponse } from "next/server";
import { siteOrigin } from "@/lib/auth/validation";
import { jsonNoStore } from "@/lib/api-response";
import { decryptToken, encryptToken, exchangeCode, GoogleHealthOAuthError, hashState, identityHash, revokeToken, scopes } from "@/features/jibonrekha/google-health/oauth";
import { readGoogleHealthIdentity } from "@/features/jibonrekha/google-health/provider";
import { googleHealthConfig, googleHealthSession } from "@/features/jibonrekha/google-health/server";
import { syncGoogleHealthSleep } from "@/features/jibonrekha/google-health/sync";
import { isMissingRpc, recordConsentFor } from "@/features/jibonrekha/server-guards";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function GET(request: Request) {
    const config = googleHealthConfig();
    const origin = config?.origin ?? siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
    if (!origin) return jsonNoStore({ code: "unavailable" }, 503);
    const redirect = (status: string) => {
        const target = new URL("/app/jibonrekha", origin);
        target.searchParams.set("googleHealth", status);
        target.hash = "google-health";
        return NextResponse.redirect(target, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    };
    if (!config) return redirect("configuration");
    const session = await googleHealthSession();
    if (!session) return redirect("session-expired");
    const params = new URL(request.url).searchParams;
    const state = params.get("state");
    const code = params.get("code");
    if (!state || !/^[\w-]{43}$/u.test(state) || params.getAll("state").length !== 1) return redirect("expired");

    const stateHash = hashState(state);
    const now = new Date().toISOString();
    const { data, error } = await config.db.from("jibonrekha_google_health_oauth_transactions")
        .update({ claimed_at: now }).eq("state_hash", stateHash).eq("owner_id", session.ownerId)
        .eq("session_id", session.sessionId).is("claimed_at", null).gt("expires_at", now)
        .select("verifier_ciphertext,requested_scopes").maybeSingle();
    if (error) return redirect("unavailable");
    if (!data) return redirect("expired");
    const providerError = params.get("error");
    if (providerError === "access_denied") return redirect("cancelled");
    if (providerError === "redirect_uri_mismatch" || providerError === "invalid_client") return redirect("configuration");
    if (providerError || !code || code.length > 4096 || params.getAll("code").length !== 1) return redirect("unavailable");

    // A just-issued grant that never becomes a stored connection is revoked,
    // so a failed attempt leaves no live token behind at Google.
    let issuedToken: string | null = null;
    let stored = false;
    const fail = async (status: string) => {
        if (issuedToken && !stored) await revokeToken(issuedToken).catch(() => undefined);
        return redirect(status);
    };
    try {
        const token = await exchangeCode(config, code, decryptToken(data.verifier_ciphertext, config.key, session.ownerId));
        issuedToken = token.refresh_token ?? token.access_token;
        const granted = Object.values(scopes).filter(scope =>
            data.requested_scopes.includes(scope) && token.scope?.split(/\s+/u).includes(scope));
        if (!granted.length) return fail("permission-required");
        const identity = await readGoogleHealthIdentity(token.access_token);
        if (identity.status !== "verified") return fail(identity.status);
        if (!token.refresh_token) return fail("refresh-required");
        const previous = await config.db.from("jibonrekha_google_health_connections")
            .select("granted_scopes,health_user_hash").eq("owner_id", session.ownerId).maybeSingle();
        if (previous.error) return fail("unavailable");
        const shrunk = (previous.data?.granted_scopes ?? []).some((scope: string) => !granted.includes(scope as typeof granted[number]));
        // Binds the connection to this Google Health user; a different account clears the old imports.
        const result = await config.db.rpc("jibonrekha_finish_bound_google_health_oauth", {
            p_state: stateHash, p_owner: session.ownerId, p_session: session.sessionId,
            p_ciphertext: encryptToken(token.refresh_token, config.key, session.ownerId), p_scopes: granted,
            // Key rotation must not look like a different Google account:
            // if the stored hash was made with the previous key, keep it.
            p_identity: (() => {
                const current = identityHash(identity.healthUserId, config.identityKey);
                if (!config.previousIdentityKey || !previous.data?.health_user_hash) return current;
                const legacy = identityHash(identity.healthUserId, config.previousIdentityKey);
                return previous.data.health_user_hash === legacy ? legacy : current;
            })(),
        });
        if (!result.error && result.data === true) {
            stored = true;
            await recordConsentFor(config.db, session.ownerId, "google_health_connected", true,
                { scopes: granted });
            // Consent shrank: imported days from the wider grant go before the
            // re-sync, which then re-imports only the granted categories. Read
            // gating hides anything left if this delete fails.
            if (shrunk) {
                const removed = await config.db.rpc("jibonrekha_delete_google_health_sleep", { p_owner: session.ownerId });
                if (removed.error) return redirect("connected-import-pending");
                // That delete tombstones the range (M34); this reconnect is
                // fresh consent, so clear it before the granted-only re-sync.
                const cleared = await config.db.rpc("jr_clear_import_tombstones",
                    { p_owner: session.ownerId, p_source: "google" });
                if (cleared.error && !isMissingRpc(cleared.error))
                    return redirect("connected-import-pending");
            }
            const status = await syncGoogleHealthSleep(config, session.ownerId, "initial");
            if (status === "authorization-required") return redirect(status);
            if (status === "empty") return redirect("connected-empty");
            if (status === "permission-required") return redirect(status);
            if (status === "partial") return redirect("connected-import-partial");
            const partialConsent = granted.length < data.requested_scopes.length;
            if (status === "synced") return redirect(partialConsent ? "connected-partial-consent" : "connected");
            return redirect(partialConsent ? "connected-partial-consent-pending" : "connected-import-pending");
        }
    } catch (error) {
        if (error instanceof GoogleHealthOAuthError) {
            if (error.reason === "invalid_grant") return fail("expired");
            if (error.reason === "invalid_client" || error.reason === "redirect_uri_mismatch") return fail("configuration");
        }
        return fail("unavailable");
    }
    return fail("unavailable");
}
