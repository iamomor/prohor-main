import { jsonNoStore } from "@/lib/api-response";
import { createServerSupabase } from "@/lib/supabase/server";
import { readIdentity } from "@/lib/auth/access";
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
