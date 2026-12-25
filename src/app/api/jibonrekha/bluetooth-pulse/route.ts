import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { checkRateLimitFor, recordConsentFor } from "@/features/jibonrekha/server-guards";

import { bluetoothPulseDeleteRequest, bluetoothPulseRequest } from "@/lib/contracts/jibonrekha-current";

async function access(request: Request) {
    if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return { error: jsonNoStore({ code: "denied" }, 403) } as const;
    const db = await createServerSupabase();
    const actor = await readIdentity(db);
    if (actor.status !== 200) return { error: jsonNoStore({ code: "session-required" }, actor.status) } as const;
    if (actor.profile.role !== "mother" || process.env.PROHOR_WEARABLE_ENABLED !== "true" ||
        process.env.PROHOR_REVIEW_SYNTHETIC_ONLY === "true" ||
        process.env.PROHOR_WEARABLE_REAL_DATA_ENABLED !== "true") return { error: jsonNoStore({ code: "disabled" }, 403) } as const;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.PROHOR_WEARABLE_SERVICE_KEY;
    if (!url || !key) return { error: jsonNoStore({ code: "unavailable" }, 503) } as const;
    return { owner: actor.profile.user_id, service: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

export async function POST(request: Request) {
    const context = await access(request);
    if (context.error) return context.error;
    const parsed = bluetoothPulseRequest.safeParse(await boundedJson(request, 300).catch(() => null));
    if (!parsed.success) return jsonNoStore({ code: "invalid" }, 400);
    const { bpm, at } = parsed.data;
    const instant = Date.parse(at);
    const age = Date.now() - instant;
    if (age < -5000 || age > 120000) return jsonNoStore({ code: "stale" }, 400);
    const limited = await checkRateLimitFor(context.service, context.owner, "jr-bluetooth-save");
    if (limited === "limited") return jsonNoStore({ code: "rate-limited" }, 429);
    if (limited === "error") return jsonNoStore({ code: "unavailable" }, 503);
    const consent = await recordConsentFor(context.service, context.owner, "bluetooth_pulse_save", true, {});
    if (consent === "error") return jsonNoStore({ code: "unavailable" }, 503);
    const canonical = new Date(instant).toISOString();
    const record_key = createHash("sha256").update(JSON.stringify([canonical, bpm])).digest("base64url");
    const result = await context.service.from("jibonrekha_connected_observations").upsert({
        owner_user_id: context.owner, transport: "bluetooth", kind: "pulse", record_key,
        local_date: localDateIn(instant), observed_at: canonical, revision_at: canonical, detail: { value: bpm },
    }, { onConflict: "owner_user_id,transport,kind,record_key", ignoreDuplicates: true });
    return result.error ? jsonNoStore({ code: "unavailable" }, 503) : jsonNoStore({ saved: true }, 200);
}

export async function DELETE(request: Request) {
    const context = await access(request);
    if (context.error) return context.error;
    const confirmed = bluetoothPulseDeleteRequest.safeParse(await boundedJson(request, 128).catch(() => null));
    if (!confirmed.success) return jsonNoStore({ code: "confirmation-required" }, 400);
    await recordConsentFor(context.service, context.owner, "bluetooth_pulse_delete", false, {});
    const result = await context.service.from("jibonrekha_connected_observations").delete()
        .eq("owner_user_id", context.owner).eq("transport", "bluetooth").eq("kind", "pulse");
    return result.error ? jsonNoStore({ code: "unavailable" }, 503) : jsonNoStore({ deleted: true }, 200);
}
