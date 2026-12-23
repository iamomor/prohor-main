import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  AI_CONSENT_FEATURES,
  hasMotherRole,
  hasStrictSameOrigin,
  readAiConsent,
  type AiConsent,
} from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";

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
  const consent = await readAiConsent(auth.db, auth.userId);
  if (!consent) return jsonNoStore({ code: "consent-unavailable" }, 503);
  return jsonNoStore({ enabled: consent }, 200);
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

export async function PUT(request: Request) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ code: "forbidden" }, 403);
  const consent = parseConsent(await boundedJson(request, 512).catch(() => null));
  if (!consent) return jsonNoStore({ code: "invalid" }, 400);
  const auth = await motherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ code: "forbidden" }, auth.status);
  const retryAfter = checkUserRateLimit(`user:${auth.userId}`, { name: "shusthota-ai-consent-write", max: 30 });
  if (retryAfter) {
    const response = jsonNoStore({ code: "busy" }, 429);
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }
  const result = await auth.db
    .from("shusthota_ai_consent")
    .upsert({ user_id: auth.userId, ...consent }, { onConflict: "user_id" })
    .select("user_id, reflection, finder, outdoor, stage, voice")
    .single();
  if (result.error || !result.data || result.data.user_id !== auth.userId) {
    return jsonNoStore({ code: "consent-unavailable" }, 503);
  }
  return jsonNoStore({
    enabled: {
      reflection: result.data.reflection === true,
      finder: result.data.finder === true,
      outdoor: result.data.outdoor === true,
      stage: result.data.stage === true,
      voice: result.data.voice === true,
    },
  }, 200);
}
