import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { createServerSupabase } from "@/lib/supabase/server";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { savedBartaTurnSchema } from "@/features/barta/saved-history";

export async function GET() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 503 : identity.status);
  const result = await db.from("barta_history").select("id,conversation_id,question,language,result,created_at")
    .eq("user_id", identity.profile.user_id).order("created_at", { ascending: false }).limit(100);
  if (result.error) return jsonNoStore({ code: "history-unavailable" }, 503);
  const rows = savedBartaTurnSchema.array().safeParse(result.data);
  return rows.success ? jsonNoStore({ userId: identity.profile.user_id, turns: rows.data.reverse(), limit: 100 }, 200)
    : jsonNoStore({ code: "history-unavailable" }, 503);
}

const deleteHistorySchema = z.strictObject({ conversationId: z.uuid() });

// Delete one saved conversation: every barta_history row of the signed-in
// account with this conversation_id. The conversation id may travel as the
// ?conversationId= query parameter, as a JSON body { conversationId }, or
// both (they must agree). Owner scope is enforced twice: the explicit
// user_id filter here and the own_barta_history_delete RLS policy
// (migration 20261225010000); no service-role client is involved, so another
// account's conversation can never be deleted through this route.
//
// Idempotent: deleting a conversation that is already gone (or was never
// this account's) succeeds with count 0 instead of 404, so a double tap or
// a stale list never errors. Until the delete migration is applied the
// database refuses with 42501 and this route says honestly that nothing was
// deleted, exactly like the diary/wellness delete routes.
export async function DELETE(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ code: "request-rejected", message: "Request rejected." }, 403);
  const queryIds = new URL(request.url).searchParams.getAll("conversationId");
  if (queryIds.length > 1)
    return jsonNoStore({ code: "invalid-conversation", message: "Use a valid saved conversation." }, 400);
  let bodyId: string | undefined;
  if (request.headers.get("content-type")?.includes("application/json")) {
    let raw: unknown;
    try { raw = await boundedJson(request, 8192); }
    catch { return jsonNoStore({ code: "invalid-conversation", message: "Use a valid saved conversation." }, 400); }
    const parsed = deleteHistorySchema.safeParse(raw);
    if (!parsed.success)
      return jsonNoStore({ code: "invalid-conversation", message: "Use a valid saved conversation." }, 400);
    bodyId = parsed.data.conversationId;
  }
  const conversationId = bodyId ?? queryIds[0];
  if (!conversationId || !z.uuid().safeParse(conversationId).success || (bodyId && queryIds[0] && bodyId !== queryIds[0]))
    return jsonNoStore({ code: "invalid-conversation", message: "Use a valid saved conversation." }, 400);
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200)
    return jsonNoStore({ code: "session-required", message: "Sign in to delete saved history." },
      identity.status === 200 ? 503 : identity.status);
  const result = await db.from("barta_history").delete()
    .eq("user_id", identity.profile.user_id).eq("conversation_id", conversationId).select("id");
  if (result.error) {
    // 42501 = no DELETE grant/policy yet (migration 20261225010000 not
    // applied): deleting is not available yet and nothing was deleted.
    return result.error.code === "42501"
      ? jsonNoStore({ code: "history-delete-not-available", message: "Deleting saved history is not available yet. Your conversation was not deleted." }, 503)
      : jsonNoStore({ code: "history-unavailable", message: "Deleting is temporarily unavailable. Your conversation was not deleted." }, 503);
  }
  return jsonNoStore({ deleted: true, conversationId, count: result.data.length }, 200);
}
