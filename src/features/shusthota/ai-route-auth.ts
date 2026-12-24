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
  // Once approved memberships are known they are the truth: a stale active
  // role of "mother" without an approved mother membership does not count
  // (the database gate, mvp_private_is_mother, requires the membership too).
  // Only the pre-membership fallback profile (no roles) uses the active role.
  if (profile.roles !== undefined) return profile.roles.includes("mother");
  return profile.role === "mother";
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
export async function readAiConsentRow(
  db: SupabaseClient, userId: string,
): Promise<{ consent: AiConsent; updatedAt: string | null } | null> {
  const result = await db
    .from("shusthota_ai_consent")
    .select("user_id, reflection, finder, outdoor, stage, voice, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (result.error) return null;
  if (!result.data) return { consent: { ...AI_CONSENT_DEFAULTS }, updatedAt: null };
  if (result.data.user_id !== userId) return null;
  return {
    consent: {
      reflection: result.data.reflection === true,
      finder: result.data.finder === true,
      outdoor: result.data.outdoor === true,
      stage: result.data.stage === true,
      voice: result.data.voice === true,
    },
    updatedAt: typeof result.data.updated_at === "string" ? result.data.updated_at : null,
  };
}

export async function readAiConsent(db: SupabaseClient, userId: string): Promise<AiConsent | null> {
  const row = await readAiConsentRow(db, userId);
  return row ? row.consent : null;
}

/**
 * @param demoPayload explicit synthetic demo payload (demo: true, or the
 *   reflection demo which only ever sends fixed synthetic facts)
 * @param features consent features that authorise this route; any one ON
 *   allows it. The education route passes exactly the one purpose its
 *   required request field names, so finder consent cannot run a stage
 *   pick or the reverse.
 */
export async function aiRouteAccess(demoPayload: boolean, features: readonly AiConsentFeature[]): Promise<AiRouteAccess> {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  const signedInMother = identity.status === 200 && hasMotherRole(identity.profile);

  // Demo payloads are for signed-out callers only. A signed-in non-mother
  // (doctor/CHW/supporter) has no AI consent on file and must not be
  // admitted through the demo door; an identity read failure is not
  // "signed out" either.
  if (demoPayload && identity.status === 401) {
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

/**
 * Re-check consent after the model call, before returning or caching its
 * result: turning a feature OFF mid-flight must not still deliver (or
 * cache for the next caller) a result produced under the old consent.
 * Signed-out demo access has no consent row and passes.
 */
export async function aiConsentStillOn(
  access: Extract<AiRouteAccess, { allowed: true }>,
  features: readonly AiConsentFeature[],
): Promise<boolean> {
  if (!access.userId) return true;
  const db = await createServerSupabase();
  if (!db) return false;
  const consent = await readAiConsent(db, access.userId);
  if (!consent) return false;
  return features.some(feature => consent[feature]);
}

/** Rate-limit key: her user id when signed in; anonymous demo keyed by address. */
export function aiRateLimitKey(request: Request, access: Extract<AiRouteAccess, { allowed: true }>): string {
  if (access.userId) return `user:${access.userId}`;
  const forwarded = process.env.VERCEL === "1"
    ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    : request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return `anon-demo:${forwarded || "unknown"}`;
}

/** Header Shusthota's MicButton/SpeakButton send so shared voice routes can
 *  tell a Shusthota call (voice consent required) from a Barta/Adapt call
 *  (unchanged behaviour). */
export const SHUSTHOTA_VOICE_PURPOSE = "shusthota-voice";
export const PURPOSE_HEADER = "x-prohor-purpose";

/**
 * Strict origin for paid voice routes: an Origin or Referer header must be
 * present and name this host. Browsers always send Origin on POST fetch, so
 * real callers pass; a bare cross-site or headerless script call does not.
 */
export function hasStrictOriginOrReferer(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) return hasStrictSameOrigin(request);
  const referer = request.headers.get("referer");
  if (!referer) return false;
  let refererHost: string;
  try { refererHost = new URL(referer).host; } catch { return false; }
  const allowed = new Set<string>();
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) allowed.add(host);
  try { allowed.add(new URL(request.url).host); } catch { /* relative URL in tests */ }
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (site) { try { allowed.add(new URL(site).host); } catch { /* ignore a malformed value */ } }
  const deploymentHosts = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
    .map(value => value?.trim().replace(/^https?:\/\//u, "").split("/")[0])
    .filter((value): value is string => Boolean(value));
  for (const deploymentHost of deploymentHosts) allowed.add(deploymentHost);
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  return allowed.has(refererHost);
}

/**
 * Gate for shared voice routes (transcribe, barta-audio read-back, cartesia)
 * when the caller declares the Shusthota purpose: signed-in mother with the
 * persisted voice consent ON, or the call is refused before any provider is
 * reached. Returns null when the call may proceed (including every
 * non-Shusthota caller, whose behaviour is unchanged).
 */
export async function shusthotaVoiceGate(
  request: Request,
): Promise<{ status: number; reason: "consent_off" | "forbidden" | "unavailable" } | null> {
  if (request.headers.get(PURPOSE_HEADER) !== SHUSTHOTA_VOICE_PURPOSE) return null;
  if (!hasStrictOriginOrReferer(request)) return { status: 403, reason: "forbidden" };
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200 && identity.status !== 401) return { status: 503, reason: "unavailable" };
  // Signed out, or signed in without an approved mother membership: there is
  // no voice consent on file for this caller, so the truthful reason is
  // consent_off, exactly as when the toggle is OFF.
  if (identity.status !== 200 || !db || !hasMotherRole(identity.profile))
    return { status: 403, reason: "consent_off" };
  const consent = await readAiConsent(db, identity.profile.user_id);
  if (!consent) return { status: 503, reason: "unavailable" };
  if (!consent.voice) return { status: 403, reason: "consent_off" };
  return null;
}
