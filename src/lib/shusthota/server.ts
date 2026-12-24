import "server-only";
import { readIdentity, type OwnProfile } from "@/lib/auth/access";
import { jsonNoStore } from "@/lib/api-response";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkUserRateLimit, RATE_LIMIT_MESSAGE } from "@/features/shusthota/server-limits";

/**
 * A mother is an *approved* mother membership, not only the currently active
 * workspace role: a multi-role mother whose active role is provider or
 * supporter is still a mother for her own Shusthota records. `roles` only
 * ever carries approved memberships (see readIdentity), and the pre-membership
 * fallback profile has no `roles`, where the active role is the only signal.
 * Row-level security enforces the same rule in the database
 * (public.mvp_private_is_mother, migration 20261224030000).
 */
export function hasApprovedMotherRole(profile: OwnProfile): boolean {
  // Approved memberships, once known, are the truth: a stale active role of
  // "mother" without an approved mother membership is refused (403), never
  // served a false-empty list the database would have emptied anyway. Only
  // the pre-membership fallback profile (no roles) uses the active role.
  if (profile.roles !== undefined) return profile.roles.includes("mother");
  return profile.role === "mother";
}

export async function shusthotaMotherDb() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return { status: identity.status, db: null, userId: null } as const;
  if (!hasApprovedMotherRole(identity.profile) || !db) return { status: 403, db: null, userId: null } as const;
  return { status: 200, db, userId: identity.profile.user_id } as const;
}

export function futureTimestamp(value: string): boolean {
  return Date.parse(value) > Date.now() + 60_000;
}

/**
 * Per-user write limit for Shusthota routes. Returns the 429 response to send
 * (plain Bangla message + Retry-After) or null when the write may proceed.
 * Keyed by user id, never IP-only, so mothers sharing one connection do not
 * block each other. Checked after authentication and input validation, before
 * the write, so a rejected-by-validation request never spends her allowance
 * and a rate-limited request never reaches the database.
 */
export function shusthotaRateLimited(userId: string, name: string, maxPerMinute: number) {
  const retryAfter = checkUserRateLimit(`user:${userId}`, { name, max: maxPerMinute });
  if (!retryAfter) return null;
  const response = jsonNoStore({ message: RATE_LIMIT_MESSAGE.bn }, 429);
  response.headers.set("Retry-After", String(retryAfter));
  return response;
}
