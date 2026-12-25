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

/**
 * Encryption key ring for rotation (see KEY-ROTATION.md beside this file).
 * New writes use `current` and carry its id in a v2 envelope
 * (`v2.<keyId>.<iv>.<tag>.<ciphertext>`, AAD binds version+keyId+owner).
 * Reads accept v2 with any ring key, and legacy v1 envelopes (no key id)
 * with any ring key, so rows written before rotation keep decrypting
 * while the old key stays in `previous`. A bare Buffer keeps the exact
 * legacy v1 behaviour for existing callers/tests.
 */
export type EncryptionKeyRing = {
    current: { id: string; key: Buffer };
    previous?: readonly { id: string; key: Buffer }[];
};
export type EncryptionKey = Buffer | EncryptionKeyRing;

const isRing = (key: EncryptionKey): key is EncryptionKeyRing => !Buffer.isBuffer(key);

function seal(token: string, key: Buffer, aad: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(aad));
    const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
    return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"),
        ciphertext.toString("base64url")];
}

function open(parts: string[], key: Buffer, aad: string) {
    const [iv, tag, ciphertext] = parts;
    const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
    cipher.setAAD(Buffer.from(aad));
    cipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([cipher.update(Buffer.from(ciphertext, "base64url")), cipher.final()]).toString("utf8");
}

export function encryptToken(token: string, key: EncryptionKey, ownerId: string) {
    if (!isRing(key)) return ["v1", ...seal(token, key, `google-health:v1:${ownerId}`)].join(".");
    const { id, key: current } = key.current;
    return ["v2", id, ...seal(token, current, `google-health:v2:${id}:${ownerId}`)].join(".");
}

export function decryptToken(encrypted: string, key: EncryptionKey, ownerId: string) {
    const parts = encrypted.split(".");
    if (parts[0] === "v2") {
        const [, keyId, iv, tag, ciphertext, extra] = parts;
        if (!keyId || !iv || !tag || !ciphertext || extra !== undefined)
            throw new Error("Invalid token envelope");
        const candidates = isRing(key) ? [key.current, ...(key.previous ?? [])] : [];
        const match = candidates.find(entry => entry.id === keyId);
        if (!match) throw new Error("Unknown encryption key id");
        return open([iv, tag, ciphertext], match.key, `google-health:v2:${keyId}:${ownerId}`);
    }
    const [version, iv, tag, ciphertext, extra] = parts;
    if (version !== "v1" || !iv || !tag || !ciphertext || extra !== undefined)
        throw new Error("Invalid token envelope");
    // Legacy rows carry no key id: try current first, then previous keys.
    const candidates = isRing(key) ? [key.current.key, ...(key.previous ?? []).map(entry => entry.key)] : [key];
    let lastError: unknown;
    for (const candidate of candidates) {
        try { return open([iv, tag, ciphertext], candidate, `google-health:v1:${ownerId}`); }
        catch (error) { lastError = error; }
    }
    throw lastError instanceof Error ? lastError : new Error("Invalid token envelope");
}

/** Key id an envelope was sealed with, or null for legacy v1. Never the key. */
export function envelopeKeyId(encrypted: string): string | null {
    const [version, keyId] = encrypted.split(".");
    return version === "v2" && keyId ? keyId : null;
}

/** Keyed hash of the Google Health user id, so the raw provider id is never stored. */
export function identityHash(healthUserId: string, key: Buffer) {
    return createHmac("sha256", key).update(`google-health-user:v1:${healthUserId}`).digest("base64url");
}
