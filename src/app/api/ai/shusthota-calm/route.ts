import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { calmMatchReasons, calmSearchRequest, parseCalmSelection } from "@/lib/contracts/shusthota-calm";
import { aiConsentStillOn, aiRateLimitKey, aiRouteAccess, hasStrictSameOrigin } from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit, DEMO_AI_SHARED_PER_MINUTE, demoAiDailyBudgetRetry, FINDER_RATE_LIMIT, RATE_LIMIT_DAY_MS, singleFlight } from "@/features/shusthota/server-limits";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { getPublishedReviewedResources } from "@/features/shusthota/reviewed-content";
import { geminiServiceState, getGeminiJson } from "@/features/shusthota/gemini-json";
import { calmOption, eligibleCalmOptions, syntheticCalmOptions } from "@/features/shusthota/calm-catalog";

export const runtime = "nodejs";
export const maxDuration = 5;

// Same cache reasoning as the education pick: the selection depends only
// on language + preference + category (her words never leave the device),
// so a validated pick is reused for a few hours instead of burning the
// shared Gemini free quota on every chip tap. Consent, the server AI
// switch, and current catalog eligibility are re-checked before reuse.
const pickCache = new Map<string, { resourceId: string; expires: number }>();
const PICK_CACHE_MS = 6 * 60 * 60 * 1000;

export async function POST(request: Request) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ mode: "forbidden", reason: "forbidden" }, 403);
  const input = calmSearchRequest.safeParse(await boundedJson(request, 256).catch(() => null));
  if (!input.success) return jsonNoStore({ mode: "invalid" }, 400);
  const { language, preference, category, demo } = input.data;
  const access = await aiRouteAccess(demo === true, ["finder"]);
  if (!access.allowed) return jsonNoStore({ mode: "forbidden", reason: access.reason }, access.status);
  const options = eligibleCalmOptions(
    demo ? syntheticCalmOptions : getPublishedReviewedResources(language).map(calmOption), language, preference, category,
  );
  if (options.length === 0) return jsonNoStore({ mode: "no_match" }, 200);

  const generate = getGeminiJson(process.env.PROHOR_SHUSTHOTA_CALM_AI, process.env.PROHOR_SHUSTHOTA_CALM_MODEL);
  if (!generate) { const state = geminiServiceState(process.env.PROHOR_SHUSTHOTA_CALM_AI, process.env.PROHOR_SHUSTHOTA_CALM_MODEL); return jsonNoStore({ mode: "off", reason: state === "ready" ? "unavailable" : state }, 200); }
  const cacheKey = `${demo ? "demo" : "real"}:${language}:${preference}:${category ?? "any"}`;
  const cached = pickCache.get(cacheKey);
  if (cached && cached.expires > Date.now() && options.some(option => option.id === cached.resourceId)) {
    return jsonNoStore({ mode: demo ? "demo" : "model", resourceId: cached.resourceId, reason: calmMatchReasons[preference] }, 200);
  }
  const demoBucket = access.bucket === "demo";
  // Per-user bucket (not IP): mothers on shared Wi-Fi do not block each other.
  // Finder limits (see server-limits.ts): chip exploration must not hit
  // "busy"; the daily window + shared total guard the Gemini free quota.
  const bucketName = demoBucket ? "shusthota-calm-demo" : "shusthota-calm";
  const retryAfter = checkUserRateLimit(aiRateLimitKey(request, access), { name: bucketName, max: demoBucket ? FINDER_RATE_LIMIT.demoPerMinute : FINDER_RATE_LIMIT.motherPerMinute })
    || checkUserRateLimit(aiRateLimitKey(request, access), { name: `${bucketName}-day`, max: demoBucket ? FINDER_RATE_LIMIT.demoPerDay : FINDER_RATE_LIMIT.motherPerDay, windowMs: RATE_LIMIT_DAY_MS })
    || await getRetryAfter(request, { name: demoBucket ? "shusthota-calm-demo-total" : "shusthota-calm-total", max: demoBucket ? DEMO_AI_SHARED_PER_MINUTE : 300, shared: true })
    || (demoBucket ? demoAiDailyBudgetRetry() : 0);
  if (retryAfter) {
    const response = jsonNoStore({ mode: "busy" }, 429);
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }
  if (request.signal.aborted) return jsonNoStore({ mode: "unavailable" }, 200);
  const ids = options.map(option => option.id);
  const text = await singleFlight(`calm:${cacheKey}`, () => generate(
    "Select one allowed resourceId based on the preference, category and available formats, or no_match. Return no prose or instructions.",
    { language, preference, category, options },
    { type: "object", additionalProperties: false, required: ["resourceId"],
      properties: { resourceId: { type: "string", enum: ["no_match", ...ids] } } },
    request.signal,
  ));
  if (!(await aiConsentStillOn(access, ["finder"])))
    return jsonNoStore({ mode: "forbidden", reason: "consent_off" }, 403);
  if (request.signal.aborted) return jsonNoStore({ mode: "unavailable" }, 200);
  const selection = parseCalmSelection(text ?? "", ids);
  if (selection.mode !== "model") return jsonNoStore(selection, 200);
  if (!demo) {
    const current = eligibleCalmOptions(getPublishedReviewedResources(language).map(calmOption), language, preference, category);
    if (!current.some(option => option.id === selection.resourceId)) return jsonNoStore({ mode: "no_match" }, 200);
  }
  pickCache.set(cacheKey, { resourceId: selection.resourceId, expires: Date.now() + PICK_CACHE_MS });
  return jsonNoStore({ mode: demo ? "demo" : "model", resourceId: selection.resourceId, reason: calmMatchReasons[preference] }, 200);
}
