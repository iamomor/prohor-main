import { NextResponse } from "next/server";
import { jsonNoStore } from "@/lib/api-response";
import { decryptToken, encryptToken, exchangeCode, GoogleHealthOAuthError, hashState, scopes } from "@/features/jibonrekha/google-health/oauth";
import { verifyGoogleHealthIdentity } from "@/features/jibonrekha/google-health/provider";
import { googleHealthConfig, googleHealthSession } from "@/features/jibonrekha/google-health/server";
import { syncGoogleHealthSleep } from "@/features/jibonrekha/google-health/sync";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function GET(request: Request) {
    const config = googleHealthConfig();
    if (!config) return jsonNoStore({ code: "unavailable" }, 503);
    const redirect = (status: string) => {
        const target = new URL("/app/jibonrekha", config.origin);
        target.searchParams.set("googleHealth", status);
        return NextResponse.redirect(target, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    };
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

    try {
        const token = await exchangeCode(config, code, decryptToken(data.verifier_ciphertext, config.key, session.ownerId));
        const granted = Object.values(scopes).filter(scope =>
            data.requested_scopes.includes(scope) && token.scope?.split(/\s+/u).includes(scope));
        if (!granted.length) return redirect("permission-required");
        const identity = await verifyGoogleHealthIdentity(token.access_token);
        if (identity !== "verified") return redirect(identity);
        if (!token.refresh_token) return redirect("refresh-required");
        const result = await config.db.rpc("jibonrekha_finish_verified_google_health_oauth", {
            p_state: stateHash, p_owner: session.ownerId, p_session: session.sessionId,
            p_ciphertext: encryptToken(token.refresh_token, config.key, session.ownerId), p_scopes: granted,
        });
        if (!result.error && result.data === true) {
            const status = await syncGoogleHealthSleep(config, session.ownerId);
            if (status === "authorization-required") return redirect(status);
            if (status === "partial") return redirect("connected-import-partial");
            const partialConsent = granted.length < data.requested_scopes.length;
            if (status === "synced") return redirect(partialConsent ? "connected-partial-consent" : "connected");
            return redirect(partialConsent ? "connected-partial-consent-pending" : "connected-import-pending");
        }
    } catch (error) {
        if (error instanceof GoogleHealthOAuthError) {
            if (error.reason === "invalid_grant") return redirect("expired");
            if (error.reason === "invalid_client" || error.reason === "redirect_uri_mismatch") return redirect("configuration");
        }
        return redirect("unavailable");
    }
    return redirect("unavailable");
}
