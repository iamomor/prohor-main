import { invitationAction } from "@/features/bondhon/doctor-invitation";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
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
    if (!db || identity.status !== 200) return jsonNoStore({ code: "unavailable" }, 503);
    const account = identity.profile.user_id;
    if (request.headers.get("X-Prohor-Account") !== account)
      return jsonNoStore({ code: "account_changed" }, 409);
    let args: { p_action: string; p_id?: string; p_token?: string } = { p_action: "list" };
    if (write) {
      let body: unknown;
      try { body = await boundedJson(request, 512); } catch { return jsonNoStore({ code: "invalid_request" }, 400); }
      const { success, data } = invitationAction.safeParse(body);
      if (!success) return jsonNoStore({ code: "invalid_request" }, 400);
      args = data.action === "accept" ? { p_action: data.action, p_token: data.token }
        : { p_action: data.action, p_id: data.id };
      const retryAfter = checkUserRateLimit(`user:${account}`, { name: "doctor-invitation", max: 12 });
      if (retryAfter) {
        const response = jsonNoStore({ code: "rate_limited" }, 429);
        response.headers.set("Retry-After", String(retryAfter));
        return response;
      }
    }
    const { data, error } = await db.rpc("prohor_doctor_invitation", args);
    if (!error) return jsonNoStore(data, 200);
    if (error.code === "PT403") return jsonNoStore({ code: "doctor_required" }, 403);
    if (error.code === "42501") return jsonNoStore({ code: "forbidden" }, 403);
    if (error.code === "PT404") return jsonNoStore({ code: "invitation_unavailable" }, 404);
    if (error.code === "PT409") return jsonNoStore({ code: "already_created" }, 409);
    if (error.code === "PT429") return jsonNoStore({ code: "creation_limit" }, 429);
    if (error.code === "22023") return jsonNoStore({ code: "invalid_request" }, 400);
  } catch { /* Keep token and request details out of logs. */ }
  return jsonNoStore({ code: "unavailable" }, 503);
}

export const GET = handle;
export const POST = handle;
