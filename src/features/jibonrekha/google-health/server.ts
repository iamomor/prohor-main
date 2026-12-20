import "server-only";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readIdentity } from "@/lib/auth/access";
import { siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";

export function googleHealthConfig() {
    if (process.env.PROHOR_REVIEW_SYNTHETIC_ONLY === "true" || process.env.GOOGLE_HEALTH_ENABLED !== "true") return null;
    const origin = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
    const { GOOGLE_HEALTH_CLIENT_ID: clientId, GOOGLE_HEALTH_CLIENT_SECRET: clientSecret,
        GOOGLE_HEALTH_ENCRYPTION_KEY: encodedKey, GOOGLE_HEALTH_SUPABASE_SERVICE_KEY: serviceKey,
        NEXT_PUBLIC_SUPABASE_URL: supabaseUrl } = process.env;
    if (!origin || !clientId || !clientSecret || !serviceKey || !supabaseUrl ||
        !encodedKey || !/^[\w-]{43}$/u.test(encodedKey)) return null;
    const key = Buffer.from(encodedKey, "base64url");
    if (key.length !== 32 || key.toString("base64url") !== encodedKey) return null;
    return {
        origin, clientId, clientSecret, key,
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
