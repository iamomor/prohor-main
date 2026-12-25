import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkRateLimit, recordConsent } from "@/features/jibonrekha/server-guards";

/**
 * Records a print/share consent event (M36) so the server can prove when
 * the mother chose to print or share a summary, and what kind of summary
 * it was. No health values are accepted or stored. Pre-migration this is
 * a no-op success, so printing never depends on the consent table.
 */
const bodySchema = z.strictObject({
    kind: z.enum(["print", "share"]),
    document: z.string().trim().min(1).max(80),
});

export async function POST(request: Request) {
    if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
        return jsonNoStore({ code: "request-denied" }, 403);
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status !== 200 || identity.profile.role !== "mother" || !db)
        return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 403 : identity.status);
    let raw: unknown;
    try { raw = await boundedJson(request, 512); }
    catch { return jsonNoStore({ code: "invalid-input" }, 400); }
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
    const limited = await checkRateLimit(db, "jr-consent");
    if (limited === "limited") return jsonNoStore({ code: "rate-limited" }, 429);
    if (limited === "error") return jsonNoStore({ code: "unavailable" }, 503);
    const outcome = await recordConsent(db, parsed.data.kind, true, { document: parsed.data.document });
    if (outcome === "error") return jsonNoStore({ code: "unavailable" }, 503);
    return jsonNoStore({ recorded: outcome === "recorded" }, 200);
}
