import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { DEFAULT_TIME_ZONE, localDateIn, saveAllowed } from "@/features/jibonrekha/day-status";

const metric = z.enum(["sleep_minutes", "steps", "active_minutes", "pulse_bpm"]);
const saveSchema = z.strictObject({
    date: z.iso.date(),
    metric,
    value: z.number().finite().nonnegative().max(200000).nullable(),
    revision: z.number().int().min(1).nullable(),
    /** The mother explicitly chose to correct a day that has already closed. */
    correction: z.boolean().optional(),
});
const entrySchema = z.object({
    local_date: z.iso.date(), metric, value: z.coerce.number(), revision: z.number().int(), updated_at: z.string(),
});

async function motherDb() {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status !== 200) return { status: identity.status, db: null } as const;
    if (identity.profile.role !== "mother" || !db) return { status: 403, db: null } as const;
    return { status: 200, db } as const;
}

/** The mother's own daily entries between two local dates (inclusive), at most 62 days. */
export async function GET(request: Request) {
    const auth = await motherDb();
    if (!auth.db) return jsonNoStore({ code: "session-required" }, auth.status);
    const params = new URL(request.url).searchParams;
    const range = z.object({ from: z.iso.date(), to: z.iso.date() }).safeParse({ from: params.get("from"), to: params.get("to") });
    if (!range.success || range.data.from > range.data.to ||
        Date.parse(range.data.to) - Date.parse(range.data.from) > 62 * 86400000) return jsonNoStore({ code: "invalid-range" }, 400);
    const { data, error } = await auth.db.from("jibonrekha_daily_entries").select("local_date,metric,value,revision,updated_at")
        .gte("local_date", range.data.from).lte("local_date", range.data.to).order("local_date").limit(500);
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    return jsonNoStore({ entries: z.array(entrySchema).parse(data) }, 200);
}

/** Saves or clears one field. A stale revision returns 409 with the stored value. */
export async function PUT(request: Request) {
    if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ code: "request-denied" }, 403);
    const auth = await motherDb();
    if (!auth.db) return jsonNoStore({ code: "session-required" }, auth.status);
    let body: unknown;
    try { body = await boundedJson(request, 512); } catch { return jsonNoStore({ code: "invalid-input" }, 400); }
    const parsed = saveSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
    const { date, metric: field, value, revision, correction } = parsed.data;
    // The day boundary is checked here, not only in the browser. No timezone setting exists
    // yet, so every mother uses Asia/Dhaka (see day-status.ts).
    const allowed = saveAllowed(date, localDateIn(Date.now(), DEFAULT_TIME_ZONE), correction === true);
    if (allowed === "day-closed") return jsonNoStore({ code: "day-closed" }, 409);
    if (allowed !== "ok") return jsonNoStore({ code: "invalid-input" }, 400);
    const { data, error } = await auth.db.rpc("jibonrekha_save_daily_entry", {
        p_date: date, p_metric: field, p_value: value, p_revision: revision,
    });
    // Unique violation: another tab created the same field first.
    if (error?.code === "23505") return jsonNoStore({ code: "conflict", entry: null }, 409);
    // Check violation: the value is outside the allowed range for this field.
    if (error?.code === "23514") return jsonNoStore({ code: "invalid-input" }, 400);
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    const result = z.object({ status: z.enum(["saved", "conflict"]), entry: entrySchema.nullable() }).safeParse(data);
    if (!result.success) return jsonNoStore({ code: "unavailable" }, 503);
    return jsonNoStore(result.data.status === "saved" ? { entry: result.data.entry } : { code: "conflict", entry: result.data.entry },
        result.data.status === "saved" ? 200 : 409);
}
