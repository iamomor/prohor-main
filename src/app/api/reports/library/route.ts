import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";

const deleteSchema = z.strictObject({
  reviewId: z.uuid(),
  fieldId: z.uuid(),
});

/** Delete one own saved Bujhi measurement (field decision + linked health
 * observation, atomically in the RPC). Ownership and mother role are
 * re-checked in the database; a non-owner gets 404, never another row. */
export async function DELETE(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ message: "Request rejected." }, 403);
  let raw: unknown;
  try { raw = await boundedJson(request, 4096); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = deleteSchema.safeParse(raw);
  if (!parsed.success) return jsonNoStore({ message: "Check the measurement and try again." }, 400);
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return jsonNoStore({ message: "Sign in as a mother to delete a measurement." }, identity.status);
  if (identity.profile.role !== "mother" || !db)
    return jsonNoStore({ message: "Sign in as a mother to delete a measurement." }, 403);
  const result = await db.rpc("prohor_delete_bujhi_measurement", {
    p_review_id: parsed.data.reviewId, p_field_id: parsed.data.fieldId,
  });
  if (result.error) {
    const code = result.error.code;
    console.error("measurement delete failed", code ?? "unknown");
    if (code === "PGRST202" || code === "42883")
      return jsonNoStore({ code: "migration_pending", message: "Deleting measurements is not switched on yet. The owner still needs to run its database migration." }, 503);
    if (code === "42501") return jsonNoStore({ message: "That measurement is not available in your account." }, 403);
    return jsonNoStore({ code: result.error.code, message: "The measurement could not be deleted. Try again." }, 503);
  }
  if (result.data !== true)
    return jsonNoStore({ message: "That measurement is not available in your account." }, 404);
  return jsonNoStore({ deleted: true }, 200);
}
