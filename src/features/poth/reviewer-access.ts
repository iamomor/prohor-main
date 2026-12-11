import "server-only";

import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";

export async function canReviewPothAccess() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return false;
  const row = await db.from("poth_access_reviewers").select("user_id").eq("user_id", identity.profile.user_id).maybeSingle();
  return !row.error && row.data !== null;
}
