import "server-only";
import { readIdentity } from "@/lib/auth/access";
import { isDemoAccount } from "@/lib/demo-accounts";
import { isSameOriginRequest } from "@/lib/same-origin";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Gate for the Shusthota AI routes.
 *
 * - Strict same-origin: unlike the shared helper, a missing Origin header does
 *   not pass here. Browsers always send Origin on POST, so only non-browser
 *   callers are affected.
 * - Non-demo use requires a signed-in mother (same identity pattern as the
 *   wellness route / shusthotaMotherDb). Signed-in demo accounts keep working
 *   and draw from the smaller demo rate-limit bucket.
 * - Explicit synthetic demo payloads (demo: true, or the reflection demo which
 *   only ever sends fixed synthetic facts) stay available without an account,
 *   as before, but only from the small demo bucket.
 */
export type AiRouteAccess =
  | { allowed: true; bucket: "mother" | "demo" }
  | { allowed: false; status: number };

export function hasStrictSameOrigin(request: Request): boolean {
  return Boolean(request.headers.get("origin")) && isSameOriginRequest(request);
}

export async function aiRouteAccess(demoPayload: boolean): Promise<AiRouteAccess> {
  if (demoPayload) return { allowed: true, bucket: "demo" };
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return { allowed: false, status: identity.status };
  if (identity.profile.role !== "mother" || !db) return { allowed: false, status: 403 };
  return { allowed: true, bucket: isDemoAccount(identity.profile.user_id) ? "demo" : "mother" };
}
