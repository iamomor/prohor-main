import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { readEffectiveMembership } from "@/lib/membership/server";
import { hasApprovedMotherRole, shusthotaRateLimited } from "@/lib/shusthota/server";
import { organizerAction, organizerList, organizerRow } from "@/features/poth/organizer-contract";

async function handle(request: Request, write: boolean) {
  if (write && !sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ code: "forbidden" }, 403);
  try {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status === 401) return jsonNoStore({ code: "unauthenticated" }, 401);
    if (identity.status !== 200 || !db) return jsonNoStore({ code: "unavailable" }, 503);
    const { profile } = identity;
    if (request.headers.get("X-Prohor-Account") !== profile.user_id)
      return jsonNoStore({ code: "account_changed" }, 409);
    if (!hasApprovedMotherRole(profile)) return jsonNoStore({ code: "forbidden" }, 403);
    if (!write) {
      const [rows, access] = await Promise.all([db.rpc("prohor_poth_organizer", { p_action: "list" }),
        readEffectiveMembership(db, "mother").catch(() => null)]);
      const data = organizerList.safeParse({ rows: rows.data, premium: access?.membership?.entitlement === "mother-premium" });
      return rows.error || !data.success ? jsonNoStore({ code: "unavailable" }, 503) : jsonNoStore(data.data, 200);
    }
    let input: unknown;
    try { input = await boundedJson(request, 32000); } catch { return jsonNoStore({ code: "invalid" }, 400); }
    const parsed = organizerAction.safeParse(input);
    if (!parsed.success) return jsonNoStore({ code: "invalid" }, 400);
    const limited = shusthotaRateLimited(profile.user_id, "poth-organizer", 30);
    if (limited) return limited;
    const action = parsed.data;
    // The RPC rechecks membership under the same transaction lock as downgrade.
    const { data, error } = await db.rpc("prohor_poth_organizer", {
      p_action: action.action, p_id: action.id, p_revision: action.revision,
      ...("name" in action ? { p_name: action.name } : {}),
      ...("sections" in action ? { p_sections: action.sections } : {}),
      ...("source" in action ? { p_source: action.source } : {}),
    });
    if (error) {
      const code = error.code;
      if (code === "42501") return jsonNoStore({ code: "not_allowed" }, 403);
      if (code === "PT409" || code === "23505") return jsonNoStore({ code: "conflict" }, 409);
      if (code === "P0002") return jsonNoStore({ code: "missing" }, 404);
      if (code === "22023") return jsonNoStore({ code: "invalid" }, 400);
      return jsonNoStore({ code: "unavailable" }, 503);
    }
    if (action.action === "delete") return jsonNoStore({ row: null }, 200);
    const row = organizerRow.safeParse(data);
    return row.success ? jsonNoStore({ row: row.data }, 200) : jsonNoStore({ code: "unavailable" }, 503);
  } catch {
    return jsonNoStore({ code: "unavailable" }, 503);
  }
}

export const GET = (request: Request) => handle(request, false);
export const POST = (request: Request) => handle(request, true);
