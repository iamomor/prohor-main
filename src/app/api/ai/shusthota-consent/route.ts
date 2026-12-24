import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  AI_CONSENT_FEATURES,
  hasMotherRole,
  hasStrictSameOrigin,
  readAiConsentRow,
  type AiConsent,
  type AiConsentFeature,
} from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";
import { patchAiConsentFeature, writeAiConsent } from "@/features/shusthota/consent-write";

export const runtime = "nodejs";
export const maxDuration = 5;

/**
 * Persisted Shusthota AI consent for the signed-in mother. This is the store
 * the AI routes check server-side, so a toggle turned OFF here blocks Gemini
 * even for a direct request that bypasses the UI. Only her own row is ever
 * read or written (explicit user_id filter + RLS); no other mother's consent
 * is reachable through this route.
 */

async function motherDb() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return { status: identity.status, db: null, userId: null } as const;
  if (!db || !hasMotherRole(identity.profile)) return { status: 403, db: null, userId: null } as const;
  return { status: 200, db, userId: identity.profile.user_id } as const;
}

export async function GET() {
  const auth = await motherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ code: "forbidden" }, auth.status);
  const row = await readAiConsentRow(auth.db, auth.userId);
  if (!row) return jsonNoStore({ code: "consent-unavailable" }, 503);
  return jsonNoStore({ enabled: row.consent, updatedAt: row.updatedAt }, 200);
}

function parseConsent(value: unknown): AiConsent | null {
  if (typeof value !== "object" || value === null) return null;
  const enabled = (value as { enabled?: unknown }).enabled;
  if (typeof enabled !== "object" || enabled === null) return null;
  const record = enabled as Record<string, unknown>;
  if (Object.keys(record).length !== AI_CONSENT_FEATURES.length) return null;
  const consent = {} as AiConsent;
  for (const feature of AI_CONSENT_FEATURES) {
    if (typeof record[feature] !== "boolean") return null;
    consent[feature] = record[feature];
  }
  return consent;
}

function parseExpectedUpdatedAt(value: unknown): string | null | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const expected = (value as { expectedUpdatedAt?: unknown }).expectedUpdatedAt;
  if (expected === undefined) return undefined;
  if (expected === null) return null;
  return typeof expected === "string" && Number.isFinite(Date.parse(expected)) ? expected : undefined;
}

async function writeResponse(
  request: Request,
  write: (db: NonNullable<Awaited<ReturnType<typeof motherDb>>["db"]>, userId: string) => Promise<import("@/features/shusthota/consent-write").ConsentWriteResult>,
) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ code: "forbidden" }, 403);
  const auth = await motherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ code: "forbidden" }, auth.status);
  const retryAfter = checkUserRateLimit(`user:${auth.userId}`, { name: "shusthota-ai-consent-write", max: 30 });
  if (retryAfter) {
    const response = jsonNoStore({ code: "busy" }, 429);
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }
  // Update-first, never upsert: the conflict path of an upsert also updates
  // user_id, which her column grants deliberately exclude, so every toggle
  // after the first save failed while the UI showed the new choice.
  const saved = await write(auth.db, auth.userId);
  if (!saved.ok) return jsonNoStore({ code: saved.conflict ? "conflict" : "consent-unavailable" }, saved.conflict ? 409 : 503);
  return jsonNoStore({ enabled: saved.consent, updatedAt: saved.updatedAt }, 200);
}

export async function PUT(request: Request) {
  const body = await boundedJson(request, 512).catch(() => null);
  const consent = parseConsent(body);
  const expectedUpdatedAt = parseExpectedUpdatedAt(body);
  // The precondition is required (null = "no row when I read"): an
  // unpreconditioned full-set PUT silently overwrites another device's
  // newer choices (lost update).
  if (!consent || expectedUpdatedAt === undefined)
    return jsonNoStore({ code: "invalid" }, 400);
  return writeResponse(request, (db, userId) => writeAiConsent(db, userId, consent, expectedUpdatedAt));
}

/**
 * Per-feature toggle: updates only that one consent column, so two devices
 * toggling different features cannot clobber each other. An
 * expectedUpdatedAt precondition turns a moved row into a 409; the client
 * re-pulls the server truth instead of overwriting it.
 */
export async function PATCH(request: Request) {
  const body = await boundedJson(request, 512).catch(() => null) as
    { feature?: unknown; enabled?: unknown; expectedUpdatedAt?: unknown } | null;
  const feature = AI_CONSENT_FEATURES.find(item => item === body?.feature) as AiConsentFeature | undefined;
  const expectedUpdatedAt = parseExpectedUpdatedAt(body);
  if (!feature || typeof body?.enabled !== "boolean" || expectedUpdatedAt === undefined)
    return jsonNoStore({ code: "invalid" }, 400);
  const enabled = body.enabled;
  return writeResponse(request, (db, userId) => patchAiConsentFeature(db, userId, feature, enabled, expectedUpdatedAt));
}
