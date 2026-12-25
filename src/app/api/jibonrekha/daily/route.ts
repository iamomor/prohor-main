import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { dailyEntrySchema, dailyRangeSchema, dailySaveSchema } from "@/lib/contracts/jibonrekha-current";
import { savedPhoneMetric, savedPhoneStep } from "@/lib/contracts/jibonrekha-phone";
import { createServerSupabase } from "@/lib/supabase/server";
import { DEFAULT_TIME_ZONE, localDateIn, saveAllowed } from "@/features/jibonrekha/day-status";
import { checkRateLimit } from "@/features/jibonrekha/server-guards";

const entrySchema = dailyEntrySchema.extend({ value: z.coerce.number() });
const phoneEntrySchema = z.preprocess(row => {
    if (row && typeof row === "object" && "value" in row &&
        typeof row.value === "string" && /^\d+(?:\.\d+)?$/u.test(row.value)) {
        return { ...row, value: Number(row.value) };
    }
    return row;
}, savedPhoneMetric);

async function motherDb() {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status !== 200) return { status: identity.status, db: null } as const;
    if (identity.profile.role !== "mother" || !db) return { status: 403, db: null } as const;
    return { status: 200, db } as const;
}

/** The mother's own daily entries between two local dates (inclusive), at most 63 days. */
export async function GET(request: Request) {
    const auth = await motherDb();
    if (!auth.db) return jsonNoStore({ code: "session-required" }, auth.status);
    const params = new URL(request.url).searchParams;
    const range = dailyRangeSchema.safeParse({ from: params.get("from"), to: params.get("to") });
    if (!range.success) return jsonNoStore({ code: "invalid-range" }, 400);
    const { data, error } = await auth.db.from("jibonrekha_daily_entries").select("local_date,metric,value,revision,updated_at")
        .gte("local_date", range.data.from).lte("local_date", range.data.to).order("local_date").limit(500);
    if (error) return jsonNoStore({ code: "unavailable" }, 503);
    const parsedEntries = z.array(entrySchema).safeParse(data);
    if (!parsedEntries.success) return jsonNoStore({ code: "unavailable" }, 503);
    const entries = parsedEntries.data;
    if (process.env.PROHOR_WEARABLE_ENABLED !== "true") return jsonNoStore({ entries }, 200);
    const [phone, metricResult] = await Promise.all([
        auth.db.from("jibonrekha_phone_steps").select("local_date,steps,origin_package,read_at,received_at")
            .gte("local_date", range.data.from).lte("local_date", range.data.to).order("local_date").limit(63),
        auth.db.from("jibonrekha_phone_metrics").select("local_date,metric,value,origin_package,measured_at,read_at,received_at")
            .gte("local_date", range.data.from).lte("local_date", range.data.to).order("local_date").limit(378),
    ]);
    const parsed = z.array(savedPhoneStep).safeParse(phone.data);
    const metrics = z.array(phoneEntrySchema).safeParse(metricResult.data);
    return jsonNoStore({
        entries,
        phoneStatus: phone.error || !parsed.success || metricResult.error || !metrics.success ? "error" : "ready",
        ...(!phone.error && parsed.success && { phoneSteps: parsed.data }),
        ...(!metricResult.error && metrics.success && { phoneMetrics: metrics.data }),
    }, 200);
}

/** Saves or clears one field. A stale revision returns 409 with the stored value. */
export async function PUT(request: Request) {
    if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ code: "request-denied" }, 403);
    const auth = await motherDb();
    if (!auth.db) return jsonNoStore({ code: "session-required" }, auth.status);
    let body: unknown;
    try { body = await boundedJson(request, 512); } catch { return jsonNoStore({ code: "invalid-input" }, 400); }
    const parsed = dailySaveSchema.safeParse(body);
    if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
    const { date, metric: field, value, revision, correction } = parsed.data;
    // The day boundary is checked here, not only in the browser. No timezone setting exists
    // yet, so every mother uses Asia/Dhaka (see day-status.ts).
    const allowed = saveAllowed(date, localDateIn(Date.now(), DEFAULT_TIME_ZONE), correction === true);
    if (allowed === "day-closed") return jsonNoStore({ code: "day-closed" }, 409);
    if (allowed !== "ok") return jsonNoStore({ code: "invalid-input" }, 400);
    const limited = await checkRateLimit(auth.db, "jr-daily-save");
    if (limited === "limited") return jsonNoStore({ code: "rate-limited" }, 429);
    if (limited === "error") return jsonNoStore({ code: "unavailable" }, 503);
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
