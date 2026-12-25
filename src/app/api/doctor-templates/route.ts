import { z } from "zod";
import { templateAction, templateListing, templateRow } from "@/features/provider/doctor-templates";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { membershipSnapshot, resolveMembership } from "@/lib/membership/entitlements";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function handle(request: Request) {
  const write = request.method === "POST";
  if (write && !sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ code: "forbidden" }, 403);
  try {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status === 401) return jsonNoStore({ code: "session_required" }, 401);
    if (identity.status !== 200 || !db) return jsonNoStore({ code: "unavailable" }, 503);
    const { profile } = identity;
    if (request.headers.get("X-Prohor-Account") !== profile.user_id)
      return jsonNoStore({ code: "account_changed" }, 409);
    if (profile.role !== "provider" || !profile.providerKinds?.includes("doctor"))
      return jsonNoStore({ code: "forbidden" }, 403);

    let args: Record<string, string | number> = { p_action: "list" };
    if (write) {
      let body: unknown;
      try { body = await boundedJson(request, 16384); } catch { return jsonNoStore({ code: "invalid" }, 400); }
      const parsed = templateAction.safeParse(body);
      if (!parsed.success) return jsonNoStore({ code: "invalid" }, 400);
      if (checkUserRateLimit(`user:${profile.user_id}`, { name: "doctor-templates", max: 30 }))
        return jsonNoStore({ code: "rate_limited" }, 429);
      const action = parsed.data;
      args = { p_action: action.action, p_id: action.id,
        ...("revision" in action ? { p_revision: action.revision } : {}),
        ...("title" in action ? { p_title: action.title, p_category: action.category, p_content: action.content } : {}),
      };
    }

    const { data, error } = await db.rpc("prohor_doctor_templates", args);
    if (error) {
      if (error.code === "42501") return jsonNoStore({ code: "forbidden" }, 403);
      if (error.code === "PT403") return jsonNoStore({ code: "premium_required" }, 403);
      if (error.code === "P0002") return jsonNoStore({ code: "missing" }, 404);
      if (error.code === "22023") return jsonNoStore({ code: "invalid" }, 400);
      if (error.code === "PT409" || error.code === "23505") return jsonNoStore({ code: "conflict" }, 409);
      if (error.code === "PT429") return jsonNoStore({ code: "library_full" }, 429);
    } else if (!write) {
      const result = z.object({ membership: membershipSnapshot, rows: z.array(templateRow) }).safeParse(data);
      if (result.success) {
        const membership = resolveMembership("doctor", result.data.membership);
        return jsonNoStore(templateListing.parse({ rows: result.data.rows, access: membership.status,
          expiresInMs: membership.expiresInMs }), 200);
      }
    } else if (args.p_action === "delete") return jsonNoStore({ row: null }, 200);
    else return jsonNoStore({ row: templateRow.parse(data) }, 200);
  } catch { /* Template text is private. */ }
  return jsonNoStore({ code: "unavailable" }, 503);
}

export const GET = handle;
export const POST = handle;
