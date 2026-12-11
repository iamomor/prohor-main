import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";

const scopePrefix = "https://www.googleapis.com/auth/googlehealth.";
export const scopes = {
    sleep: scopePrefix + "sleep.readonly",
    activity: scopePrefix + "activity_and_fitness.readonly",
    measurements: scopePrefix + "health_metrics_and_measurements.readonly",
} as const;

type OAuthConfig = { clientId: string; clientSecret: string; callbackUrl: string };

export function createTransaction() {
    return {
        state: randomBytes(32).toString("base64url"),
        verifier: randomBytes(32).toString("base64url"),
    };
}

export function hashState(state: string) {
    return createHash("sha256").update(state).digest("base64url");
}

export function authorizationUrl(config: OAuthConfig, transaction: ReturnType<typeof createTransaction>, requested: readonly (keyof typeof scopes)[]) {
    if (!requested.length) throw new Error("At least one scope is required");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.callbackUrl,
        response_type: "code",
        access_type: "offline",
        include_granted_scopes: "true",
        prompt: "consent",
        scope: [...new Set(requested.map(scope => scopes[scope]))].join(" "),
        state: transaction.state,
        code_challenge: hashState(transaction.verifier),
        code_challenge_method: "S256",
    }).toString();
    return url;
}

const tokenResponse = z.object({
    access_token: z.string().min(1).max(8192),
    refresh_token: z.string().min(1).max(8192).optional(),
    expires_in: z.number().int().positive(),
    token_type: z.string().regex(/^Bearer$/i),
    scope: z.string().max(8192).optional(),
});

export class GoogleHealthOAuthError extends Error {
    readonly reason: string;

    constructor(reason: string) {
        super("Google Health rejected the token request");
        this.reason = reason;
    }
}

async function requestToken(config: OAuthConfig, grant: Record<string, string>, request = fetch) {
    const response = await request("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...grant }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
        const result = z.object({ error: z.enum(["invalid_grant", "invalid_client", "redirect_uri_mismatch"]) })
            .safeParse(await response.json().catch(() => null));
        throw new GoogleHealthOAuthError(result.success ? result.data.error : "unavailable");
    }
    return tokenResponse.parse(await response.json());
}

export function exchangeCode(config: OAuthConfig, code: string, verifier: string, request = fetch) {
    return requestToken(config, {
        grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: config.callbackUrl,
    }, request);
}

export function refreshToken(config: OAuthConfig, token: string, request = fetch) {
    return requestToken(config, { grant_type: "refresh_token", refresh_token: token }, request);
}

export async function revokeToken(token: string, request = fetch) {
    const response = await request("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        body: new URLSearchParams({ token }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Google Health revocation failed (${response.status})`);
}

export function encryptToken(token: string, key: Buffer, ownerId: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(`google-health:v1:${ownerId}`));
    const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptToken(encrypted: string, key: Buffer, ownerId: string) {
    const [version, iv, tag, ciphertext, extra] = encrypted.split(".");
    if (version !== "v1" || !iv || !tag || !ciphertext || extra !== undefined) throw new Error("Invalid token envelope");
    const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
    cipher.setAAD(Buffer.from(`google-health:v1:${ownerId}`));
    cipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([cipher.update(Buffer.from(ciphertext, "base64url")), cipher.final()]).toString("utf8");
}

/** Keyed hash of the Google Health user id, so the raw provider id is never stored. */
export function identityHash(healthUserId: string, key: Buffer) {
    return createHmac("sha256", key).update(`google-health-user:v1:${healthUserId}`).digest("base64url");
}
