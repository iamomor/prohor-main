import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { calmMatchReasons, calmSearchRequest, parseCalmSelection } from "@/lib/contracts/shusthota-calm";
import { aiRateLimitKey, aiRouteAccess, hasStrictSameOrigin } from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { getPublishedReviewedResources } from "@/features/shusthota/reviewed-content";
import { geminiServiceState, getGeminiJson } from "@/features/shusthota/gemini-json";
import { calmOption, eligibleCalmOptions, syntheticCalmOptions } from "@/features/shusthota/calm-catalog";

export const runtime = "nodejs";
export const maxDuration = 5;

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
  const demoBucket = access.bucket === "demo";
  // Per-user bucket (not IP): mothers on shared Wi-Fi do not block each other.
  // The shared total is only a generous Gemini-quota guard.
  const retryAfter = checkUserRateLimit(aiRateLimitKey(request, access), { name: demoBucket ? "shusthota-calm-demo" : "shusthota-calm", max: demoBucket ? 4 : 20 })
    || await getRetryAfter(request, { name: demoBucket ? "shusthota-calm-demo-total" : "shusthota-calm-total", max: demoBucket ? 60 : 300, shared: true });
  if (retryAfter) {
    const response = jsonNoStore({ mode: "busy" }, 429);
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }
  if (request.signal.aborted) return jsonNoStore({ mode: "unavailable" }, 200);
  const ids = options.map(option => option.id);
  const text = await generate(
    "Select one allowed resourceId based on the preference, category and available formats, or no_match. Return no prose or instructions.",
    { language, preference, category, options },
    { type: "object", additionalProperties: false, required: ["resourceId"],
      properties: { resourceId: { type: "string", enum: ["no_match", ...ids] } } },
    request.signal,
  );
  if (request.signal.aborted) return jsonNoStore({ mode: "unavailable" }, 200);
  const selection = parseCalmSelection(text ?? "", ids);
  if (selection.mode !== "model") return jsonNoStore(selection, 200);
  if (!demo) {
    const current = eligibleCalmOptions(getPublishedReviewedResources(language).map(calmOption), language, preference, category);
    if (!current.some(option => option.id === selection.resourceId)) return jsonNoStore({ mode: "no_match" }, 200);
  }
  return jsonNoStore({ mode: demo ? "demo" : "model", resourceId: selection.resourceId, reason: calmMatchReasons[preference] }, 200);
}
