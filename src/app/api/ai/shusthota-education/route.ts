import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { educationSelection, shusthotaEducationRequest } from "@/lib/contracts/shusthota-education";
import { aiRateLimitKey, aiRouteAccess, hasStrictSameOrigin } from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { geminiServiceState, getGeminiJson } from "@/features/shusthota/gemini-json";
import { publicEducationOptions } from "@/features/shusthota/public-education";

export const runtime = "nodejs";
export const maxDuration = 5;

export async function POST(request: Request) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ mode: "forbidden", reason: "forbidden" }, 403);
  const input = shusthotaEducationRequest.safeParse(await boundedJson(request, 256).catch(() => null));
  if (!input.success) return jsonNoStore({ mode: "invalid" }, 400);
  const { focus, language, purpose } = input.data;
  // Shared by the calm finder and the food/movement stage pick. The purpose
  // names the one consent that authorises this call, so stage consent alone
  // cannot run the finder (or the reverse). Purpose-less older clients fall
  // back to either consent.
  const access = await aiRouteAccess(false, purpose ? [purpose] : ["finder", "stage"]);
  if (!access.allowed) return jsonNoStore({ mode: "forbidden", reason: access.reason }, access.status);
  const options = publicEducationOptions(focus, language).map(({ topic, question }) => ({ topic, question }));
  if (!options.length) return jsonNoStore({ mode: "no_match" }, 200);
  const generate = getGeminiJson(process.env.PROHOR_SHUSTHOTA_CALM_AI, process.env.PROHOR_SHUSTHOTA_CALM_MODEL);
  if (!generate) { const state = geminiServiceState(process.env.PROHOR_SHUSTHOTA_CALM_AI, process.env.PROHOR_SHUSTHOTA_CALM_MODEL); return jsonNoStore({ mode: "off", reason: state === "ready" ? "unavailable" : state }, 200); }
  const demoBucket = access.bucket === "demo";
  const retry = checkUserRateLimit(aiRateLimitKey(request, access), { name: demoBucket ? "shusthota-education-demo" : "shusthota-education", max: demoBucket ? 3 : 20 })
    || await getRetryAfter(request, { name: demoBucket ? "shusthota-education-demo-total" : "shusthota-education-total", max: demoBucket ? 60 : 300, shared: true });
  if (retry) {
    const response = jsonNoStore({ mode: "busy" }, 429);
    response.headers.set("Retry-After", String(retry));
    return response;
  }
  const text = await generate(
    "Select one public educational topic that directly fits the named category, or no_match. These are educational links, not personal recommendations, guided routines, or care instructions. Return only the topic ID.",
    { focus, options },
    { type: "object", additionalProperties: false, required: ["topic"],
      properties: { topic: { type: "string", enum: ["no_match", ...options.map(option => option.topic)] } } },
    request.signal,
  );
  if (text && !request.signal.aborted) {
    try {
      const selection = educationSelection.safeParse(JSON.parse(text));
      if (selection.success) {
        const { topic } = selection.data;
        if (topic === "no_match") return jsonNoStore({ mode: "no_match" }, 200);
        if (publicEducationOptions(focus, language).some(option => option.topic === topic)) {
          return jsonNoStore({ mode: "model", topic }, 200);
        }
      }
    } catch { /* The published material stays accessible without AI. */ }
  }
  return jsonNoStore({ mode: "unavailable" }, 200);
}
