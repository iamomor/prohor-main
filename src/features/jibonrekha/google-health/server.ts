import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readIdentity } from "@/lib/auth/access";
import { siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import type { EncryptionKey, EncryptionKeyRing } from "./oauth";

function decodeKey(encoded: string | undefined): Buffer | null {
    if (!encoded || !/^[\w-]{43}$/u.test(encoded)) return null;
    const key = Buffer.from(encoded, "base64url");
    return key.length === 32 && key.toString("base64url") === encoded ? key : null;
}

const keyId = (value: string | undefined, fallback: string) =>
    value && /^[A-Za-z0-9_-]{1,32}$/u.test(value) ? value : fallback;

export function googleHealthConfig() {
    if (process.env.PROHOR_REVIEW_SYNTHETIC_ONLY === "true" || process.env.GOOGLE_HEALTH_ENABLED !== "true") return null;
    const origin = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
    const { GOOGLE_HEALTH_CLIENT_ID: clientId, GOOGLE_HEALTH_CLIENT_SECRET: clientSecret,
        GOOGLE_HEALTH_ENCRYPTION_KEY: encodedKey, GOOGLE_HEALTH_SUPABASE_SERVICE_KEY: serviceKey,
        NEXT_PUBLIC_SUPABASE_URL: supabaseUrl } = process.env;
    const currentKey = decodeKey(encodedKey);
    if (!origin || !clientId || !clientSecret || !serviceKey || !supabaseUrl || !currentKey) return null;
    // Rotation (KEY-ROTATION.md): optional previous key decrypts rows sealed
    // before rotation; new writes always use the current key. A malformed
    // previous key fails closed (config null) instead of silently dropping it.
    const encodedPrevious = process.env.GOOGLE_HEALTH_ENCRYPTION_KEY_PREVIOUS;
    const previousKey = encodedPrevious ? decodeKey(encodedPrevious) : null;
    if (encodedPrevious && !previousKey) return null;
    const currentId = keyId(process.env.GOOGLE_HEALTH_ENCRYPTION_KEY_ID, "k1");
    const previousId = keyId(process.env.GOOGLE_HEALTH_ENCRYPTION_KEY_PREVIOUS_ID, "k0");
    if (previousKey && previousId === currentId) return null;
    const keyRing: EncryptionKeyRing = {
        current: { id: currentId, key: currentKey },
        ...(previousKey ? { previous: [{ id: previousId, key: previousKey }] } : {}),
    };
    // Until rotation actually starts (previous key or explicit key id set),
    // keep sealing legacy v1 envelopes so a code rollback still decrypts.
    const key: EncryptionKey = previousKey || process.env.GOOGLE_HEALTH_ENCRYPTION_KEY_ID
        ? keyRing : currentKey;
    return {
        origin, clientId, clientSecret, key, identityKey: currentKey,
        ...(previousKey ? { previousIdentityKey: previousKey } : {}),
        callbackUrl: new URL("/api/google-health/callback", origin).href,
        db: createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }),
    };
}

export async function googleHealthSession() {
    const db = await createServerSupabase();
    if (!db) return null;
    const identity = await readIdentity(db);
    if (identity.status !== 200 || identity.profile.role !== "mother") return null;
    const { data, error } = await db.auth.getClaims();
    if (error || data?.claims?.sub !== identity.profile.user_id) return null;
    const session = z.uuid().safeParse(data.claims.session_id);
    if (!session.success) return null;
    return { ownerId: identity.profile.user_id, sessionId: session.data };
}
