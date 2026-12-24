import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { educationSelection, shusthotaEducationRequest } from "@/lib/contracts/shusthota-education";
import { aiConsentStillOn, aiRateLimitKey, aiRouteAccess, hasStrictSameOrigin } from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit, DEMO_AI_SHARED_PER_MINUTE, demoAiDailyBudgetRetry, FINDER_RATE_LIMIT, RATE_LIMIT_DAY_MS, singleFlight, STAGE_PICK_RATE_LIMIT } from "@/features/shusthota/server-limits";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { geminiServiceState, getGeminiJson } from "@/features/shusthota/gemini-json";
import { publicEducationOptions } from "@/features/shusthota/public-education";

export const runtime = "nodejs";
export const maxDuration = 5;

// The pick depends only on focus + language (her words and life stage are
// never sent), so a validated pick is cached per focus+language: repeat
// chip exploration by anyone neither burns the shared Gemini free quota
// (~500/day) nor counts against her rate limit. Consent and the server
// AI switch are still checked before a cached pick is returned, and a
// cached topic is re-validated against the current reviewed catalog.
const pickCache = new Map<string, { topic: string; expires: number }>();
const PICK_CACHE_MS = 6 * 60 * 60 * 1000;

export async function POST(request: Request) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ mode: "forbidden", reason: "forbidden" }, 403);
  const input = shusthotaEducationRequest.safeParse(await boundedJson(request, 256).catch(() => null));
  if (!input.success) return jsonNoStore({ mode: "invalid" }, 400);
  const { focus, language, purpose } = input.data;
  // Shared by the calm finder and the food/movement stage pick. The purpose
  // is required by the contract and names the one consent that authorises
  // this call, so stage consent alone cannot run the finder (or the reverse).
  const access = await aiRouteAccess(false, [purpose]);
  if (!access.allowed) return jsonNoStore({ mode: "forbidden", reason: access.reason }, access.status);
  const options = publicEducationOptions(focus, language).map(({ topic, question, tags }) => ({ topic, question, tags }));
  if (!options.length) return jsonNoStore({ mode: "no_match" }, 200);
  const generate = getGeminiJson(process.env.PROHOR_SHUSTHOTA_CALM_AI, process.env.PROHOR_SHUSTHOTA_CALM_MODEL);
  if (!generate) { const state = geminiServiceState(process.env.PROHOR_SHUSTHOTA_CALM_AI, process.env.PROHOR_SHUSTHOTA_CALM_MODEL); return jsonNoStore({ mode: "off", reason: state === "ready" ? "unavailable" : state }, 200); }
  const cacheKey = `${focus}:${language}`;
  const cached = pickCache.get(cacheKey);
  if (cached && cached.expires > Date.now() && options.some(option => option.topic === cached.topic)) {
    return jsonNoStore({ mode: "model", topic: cached.topic }, 200);
  }
  const demoBucket = access.bucket === "demo";
  const limits = purpose === "stage" ? STAGE_PICK_RATE_LIMIT : FINDER_RATE_LIMIT;
  const bucketName = demoBucket ? "shusthota-education-demo" : "shusthota-education";
  const retry = checkUserRateLimit(aiRateLimitKey(request, access), { name: bucketName, max: demoBucket ? limits.demoPerMinute : limits.motherPerMinute })
    || checkUserRateLimit(aiRateLimitKey(request, access), { name: `${bucketName}-day`, max: demoBucket ? limits.demoPerDay : limits.motherPerDay, windowMs: RATE_LIMIT_DAY_MS })
    || await getRetryAfter(request, { name: demoBucket ? "shusthota-education-demo-total" : "shusthota-education-total", max: demoBucket ? DEMO_AI_SHARED_PER_MINUTE : 300, shared: true })
    || (demoBucket ? demoAiDailyBudgetRetry() : 0);
  if (retry) {
    const response = jsonNoStore({ mode: "busy" }, 429);
    response.headers.set("Retry-After", String(retry));
    return response;
  }
  // One in-flight model call per focus+language; concurrent identical
  // picks share it instead of stampeding the shared quota.
  const text = await singleFlight(`education:${cacheKey}`, () => generate(
    "Select one public educational topic whose tags directly match the named focus, or no_match if none directly matches. Options are ordered best fit first. Never substitute a generic wellbeing or mental-health topic for a specific focus such as breathing, sleep or back pain. These are educational links, not personal recommendations, guided routines, or care instructions. Return only the topic ID.",
    { focus, options },
    { type: "object", additionalProperties: false, required: ["topic"],
      properties: { topic: { type: "string", enum: ["no_match", ...options.map(option => option.topic)] } } },
    request.signal,
  ));
  // Consent turned off mid-flight: do not deliver or cache the result.
  if (!(await aiConsentStillOn(access, [purpose])))
    return jsonNoStore({ mode: "forbidden", reason: "consent_off" }, 403);
  if (text && !request.signal.aborted) {
    try {
      const selection = educationSelection.safeParse(JSON.parse(text));
      if (selection.success) {
        const { topic } = selection.data;
        if (topic === "no_match") return jsonNoStore({ mode: "no_match" }, 200);
        if (publicEducationOptions(focus, language).some(option => option.topic === topic)) {
          pickCache.set(cacheKey, { topic, expires: Date.now() + PICK_CACHE_MS });
          return jsonNoStore({ mode: "model", topic }, 200);
        }
      }
    } catch { /* The published material stays accessible without AI. */ }
  }
  return jsonNoStore({ mode: "unavailable" }, 200);
}
