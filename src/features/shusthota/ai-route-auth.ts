import "server-only";
import { readIdentity, type OwnProfile } from "@/lib/auth/access";
import { isDemoAccount } from "@/lib/demo-accounts";
import { isSameOriginRequest } from "@/lib/same-origin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Gate for the Shusthota AI routes.
 *
 * - Strict same-origin: a missing Origin header does not pass (browsers always
 *   send Origin on POST). This deployment's own Vercel preview/production
 *   hosts are allowed explicitly so a preview domain change does not 403
 *   every AI call while reads keep working.
 * - Mother role means an *approved* mother membership, not only the currently
 *   active workspace role: a multi-role mother whose active role is provider
 *   or supporter is still a mother here.
 * - Persisted AI consent (public.shusthota_ai_consent, migration
 *   20261224020000) is checked server-side for every signed-in mother,
 *   including explicit synthetic demo payloads: toggle OFF => 403 and no
 *   Gemini call, even for a direct request that bypasses the UI. A missing
 *   consent row means OFF. If the consent store cannot be read (e.g.
 *   migration not yet applied) the gate fails closed with 503.
 * - Signed-out callers may only use explicit synthetic demo payloads (fixed
 *   example facts, no personal data) from the small demo bucket.
 */

export type AiConsentFeature = "reflection" | "finder" | "outdoor" | "stage" | "voice";
export type AiConsent = Record<AiConsentFeature, boolean>;
export const AI_CONSENT_FEATURES: readonly AiConsentFeature[] = ["reflection", "finder", "outdoor", "stage", "voice"];
export const AI_CONSENT_DEFAULTS: AiConsent = { reflection: false, finder: false, outdoor: false, stage: false, voice: false };

export type AiRouteAccess =
  | { allowed: true; bucket: "mother" | "demo"; userId: string | null }
  | { allowed: false; status: number; reason: "consent_off" | "forbidden" | "unavailable" };

export function hasMotherRole(profile: OwnProfile): boolean {
  return profile.role === "mother" || (profile.roles?.includes("mother") ?? false);
}

export function hasStrictSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (isSameOriginRequest(request)) return true;
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  let originHost: string;
  try { originHost = new URL(origin).host; } catch { return false; }
  const deploymentHosts = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
    .map(value => value?.trim().replace(/^https?:\/\//u, "").split("/")[0])
    .filter((value): value is string => Boolean(value));
  return deploymentHosts.includes(originHost);
}

/**
 * Read only this user's own consent row (explicit ownership filter on top of
 * RLS) and verify the returned row belongs to her before trusting it.
 * Returns null when the store cannot be read at all.
 */
export async function readAiConsent(db: SupabaseClient, userId: string): Promise<AiConsent | null> {
  const result = await db
    .from("shusthota_ai_consent")
    .select("user_id, reflection, finder, outdoor, stage, voice")
    .eq("user_id", userId)
    .maybeSingle();
  if (result.error) return null;
  if (!result.data) return { ...AI_CONSENT_DEFAULTS };
  if (result.data.user_id !== userId) return null;
  return {
    reflection: result.data.reflection === true,
    finder: result.data.finder === true,
    outdoor: result.data.outdoor === true,
    stage: result.data.stage === true,
    voice: result.data.voice === true,
  };
}

/**
 * @param demoPayload explicit synthetic demo payload (demo: true, or the
 *   reflection demo which only ever sends fixed synthetic facts)
 * @param features consent features that authorise this route; any one ON
 *   allows it. The education route is shared by the calm finder and the
 *   food/movement stage pick, and its request contract carries no purpose
 *   field, so it passes both until the contract gains one.
 */
export async function aiRouteAccess(demoPayload: boolean, features: readonly AiConsentFeature[]): Promise<AiRouteAccess> {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  const signedInMother = identity.status === 200 && hasMotherRole(identity.profile);

  if (demoPayload && !signedInMother) {
    return { allowed: true, bucket: "demo", userId: null };
  }
  if (identity.status !== 200) return { allowed: false, status: identity.status, reason: "forbidden" };
  if (!signedInMother || !db) return { allowed: false, status: 403, reason: "forbidden" };

  const consent = await readAiConsent(db, identity.profile.user_id);
  if (!consent) return { allowed: false, status: 503, reason: "unavailable" };
  if (!features.some(feature => consent[feature])) {
    return { allowed: false, status: 403, reason: "consent_off" };
  }
  return {
    allowed: true,
    bucket: isDemoAccount(identity.profile.user_id) ? "demo" : "mother",
    userId: identity.profile.user_id,
  };
}

/** Rate-limit key: her user id when signed in; anonymous demo keyed by address. */
export function aiRateLimitKey(request: Request, access: Extract<AiRouteAccess, { allowed: true }>): string {
  if (access.userId) return `user:${access.userId}`;
  const forwarded = process.env.VERCEL === "1"
    ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    : request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return `anon-demo:${forwarded || "unknown"}`;
}
