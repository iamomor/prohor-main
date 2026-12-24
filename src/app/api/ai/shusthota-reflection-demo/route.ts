import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { reflectionArrangement, reflectionDemoRequest } from "@/lib/contracts/shusthota-reflection";
import { aiConsentStillOn, aiRateLimitKey, aiRouteAccess, hasStrictSameOrigin } from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit, DEMO_AI_SHARED_PER_MINUTE, demoAiDailyBudgetRetry, singleFlight } from "@/features/shusthota/server-limits";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { geminiServiceState, getGeminiJson } from "@/features/shusthota/gemini-json";
import { reflectionTemplates, syntheticReflectionFacts } from "@/features/shusthota/wellness-reflection";

export const runtime = "nodejs";
export const maxDuration = 5;

// The demo arrangement is picked from fixed synthetic facts, so a validated
// arrangement is cached and reused: repeat demo taps neither burn the shared
// Gemini quota nor count against the demo budget. Consent and the server AI
// switch are still checked before the cached arrangement is returned.
let demoArrangementCache: { items: unknown; expires: number } | null = null;
const DEMO_CACHE_MS = 6 * 60 * 60 * 1000;

export async function POST(request: Request) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ mode: "forbidden", reason: "forbidden" }, 403);
  if (!reflectionDemoRequest.safeParse(await boundedJson(request, 32).catch(() => null)).success) {
    return jsonNoStore({ mode: "invalid" }, 400);
  }

  // Fixed synthetic facts. Signed-out callers may try the demo; a signed-in
  // mother with reflection consent OFF is blocked here too, direct request
  // included, before any Gemini call.
  const access = await aiRouteAccess(true, ["reflection"]);
  if (!access.allowed) return jsonNoStore({ mode: "forbidden", reason: access.reason }, access.status);
  const generate = getGeminiJson(process.env.PROHOR_SHUSTHOTA_REFLECTION_DEMO_AI, process.env.PROHOR_SHUSTHOTA_REFLECTION_DEMO_MODEL);
  if (!generate) { const state = geminiServiceState(process.env.PROHOR_SHUSTHOTA_REFLECTION_DEMO_AI, process.env.PROHOR_SHUSTHOTA_REFLECTION_DEMO_MODEL); return jsonNoStore({ mode: "off", reason: state === "ready" ? "unavailable" : state }, 200); }
  if (demoArrangementCache && demoArrangementCache.expires > Date.now()) {
    const cached = reflectionArrangement.safeParse({ items: demoArrangementCache.items });
    if (cached.success) return jsonNoStore({ mode: "demo", ...cached.data }, 200);
    demoArrangementCache = null;
  }
  const demoBucket = access.bucket === "demo";
  const retryAfter = checkUserRateLimit(aiRateLimitKey(request, access), { name: demoBucket ? "shusthota-reflection-demo" : "shusthota-reflection", max: demoBucket ? 3 : 6 })
    || await getRetryAfter(request, { name: demoBucket ? "shusthota-reflection-demo-total" : "shusthota-reflection-total", max: demoBucket ? DEMO_AI_SHARED_PER_MINUTE : 300, shared: true })
    || (demoBucket ? demoAiDailyBudgetRetry() : 0);
  if (retryAfter) {
    const response = jsonNoStore({ mode: "busy" }, 429);
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }

  const text = await singleFlight("reflection-demo", () => generate(
    "Select up to three distinct facts for a concise reflection on this synthetic dataset. Favor coverage across metrics. Return only fact IDs and their exact template IDs. Do not provide prose, advice, or resource links.",
    syntheticReflectionFacts,
    {
      type: "object", additionalProperties: false, required: ["items"],
      properties: { items: {
        type: "array", minItems: 1, maxItems: 3, items: {
          type: "object", additionalProperties: false, required: ["factId", "templateId"],
          properties: {
            factId: { type: "string", enum: syntheticReflectionFacts.map(fact => fact.id) },
            templateId: { type: "string", enum: reflectionTemplates },
          },
        },
      } },
    },
    request.signal,
  ));
  if (!(await aiConsentStillOn(access, ["reflection"])))
    return jsonNoStore({ mode: "forbidden", reason: "consent_off" }, 403);
  if (text && !request.signal.aborted) {
    try {
      const result = reflectionArrangement.safeParse(JSON.parse(text));
      if (result.success) {
        demoArrangementCache = { items: result.data.items, expires: Date.now() + DEMO_CACHE_MS };
        return jsonNoStore({ mode: "demo", ...result.data }, 200);
      }
    } catch { /* Malformed provider output uses the fixed example. */ }
  }
  return jsonNoStore({ mode: "unavailable" }, 200);
}
