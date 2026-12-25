import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { phoneBatch, phoneLinkRequest, phoneSecret } from "@/lib/contracts/jibonrekha-phone";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { phoneImportRejection } from "@/features/jibonrekha/phone-import-mode";
import { checkPhoneRateLimit, recordConsent } from "@/features/jibonrekha/server-guards";

export const runtime = "nodejs";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const reply = (code: string, status: number) => jsonNoStore({ code }, status);

function nativeDb() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.PROHOR_WEARABLE_SERVICE_KEY;
    if (process.env.PROHOR_WEARABLE_ENABLED !== "true" || !url || !key) return null;
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function browserDb(request: Request) {
    if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return null;
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    return identity.status === 200 && identity.profile.role === "mother" ? db : null;
}

export async function GET() {
    if (!nativeDb()) return jsonNoStore({ configured: false }, 200);
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status !== 200 || identity.profile.role !== "mother" || !db) {
        return jsonNoStore({ configured: true }, 200);
    }
    const { data, error } = await db.rpc("jr_phone_state");
    return jsonNoStore(error ? { configured: true, connectionError: true } : { configured: true, connection: data }, 200);
}

export async function POST(request: Request) {
    const service = nativeDb();
    if (!service) return reply("not-configured", 503);
    const parsed = phoneLinkRequest.safeParse(await boundedJson(request, 512).catch(() => null));
    if (!parsed.success) return reply("invalid-input", 400);
    const input = parsed.data;
    // Linking is gated like import (PUT): allowed for real sync or synthetic
    // review, refused when real data is disabled outside review, so a phone
    // cannot link into a mode where nothing it sends would ever be accepted.
    // Revoke stays available in every mode.
    if (input.action !== "revoke" && process.env.PROHOR_REVIEW_SYNTHETIC_ONLY !== "true" &&
        process.env.PROHOR_WEARABLE_REAL_DATA_ENABLED !== "true") return reply("real-sync-disabled", 403);
    if (input.action === "redeem") {
        const result = await service.rpc("jr_phone_redeem", { p_ticket: hash(input.code), p_token: hash(input.token) });
        if (result.error) return reply("unavailable", 503);
        return result.data === true ? jsonNoStore({ linked: true }, 200) : reply("invalid-or-expired-link", 401);
    }
    const db = await browserDb(request);
    if (!db) return reply("mother-session-required", 403);
    if (input.action === "revoke") {
        await recordConsent(db, "phone_revoke", false, { deleteImports: input.deleteImports });
        const result = await db.rpc("jr_phone_revoke", { p_delete: input.deleteImports });
        return result.error ? reply("unavailable", 503) : jsonNoStore({ revoked: true }, 200);
    }
    await recordConsent(db, "phone_link_prepare", true, {});
    const code = secret();
    const result = await db.rpc("jr_phone_prepare", { p_ticket: hash(code) });
    return result.error ? reply("unavailable", 503) : jsonNoStore({ code, expiresIn: 300 }, 201);
}

function authorization(request: Request) {
    return phoneSecret.safeParse(request.headers.get("authorization")?.match(/^Bearer ([^ ]+)$/u)?.[1]);
}

export async function PUT(request: Request) {
    const service = nativeDb();
    if (!service) return reply("not-configured", 503);
    const token = authorization(request);
    if (!token.success) return reply("phone-session-required", 401);
    const parsed = phoneBatch.safeParse(await boundedJson(request, 256000).catch(() => null));
    if (!parsed.success) return reply("invalid-input", 400);
    const rejection = phoneImportRejection(parsed.data, request.headers.get("x-prohor-data-mode"), localDateIn(Date.now()), {
        syntheticReview: process.env.PROHOR_REVIEW_SYNTHETIC_ONLY === "true",
        realEnabled: process.env.PROHOR_WEARABLE_REAL_DATA_ENABLED === "true",
    });
    if (rejection) return reply(rejection, 403);
    const limited = await checkPhoneRateLimit(service, hash(token.data));
    if (limited === "limited") return reply("rate-limited", 429);
    if (limited === "error") return reply("unavailable", 503);
    const args = { p_token: hash(token.data), p_rows: parsed.data.entries };
    const result = parsed.data.observations?.length
        ? await service.rpc("jr_phone_import_observations", { ...args, p_metrics: parsed.data.metrics ?? [], p_observations: parsed.data.observations })
        : parsed.data.metrics?.length
        ? await service.rpc("jr_phone_import_metrics", { ...args, p_metrics: parsed.data.metrics })
        : await service.rpc("jr_phone_import", args);
    if (result.error) {
        const invalid = ["22023", "23502", "23514", "21000"].includes(result.error.code);
        return reply(invalid ? "invalid-input" : "unavailable", invalid ? 400 : 503);
    }
    return result.data ? jsonNoStore(result.data, 200) : reply("phone-session-required", 401);
}

export async function DELETE(request: Request) {
    const service = nativeDb();
    if (!service) return reply("not-configured", 503);
    const token = authorization(request);
    if (!token.success) return reply("phone-session-required", 401);
    const result = await service.rpc("jr_phone_stop", { p_token: hash(token.data) });
    return result.error ? reply("unavailable", 503) : jsonNoStore({ revoked: true }, 200);
}
