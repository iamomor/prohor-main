import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { outdoorExplanationRequest, outdoorExplanationSelection, outdoorHighlightSelection, publishedOutdoorTemplates } from "@/lib/contracts/shusthota-outdoor";
import { aiRateLimitKey, aiRouteAccess, hasStrictSameOrigin } from "@/features/shusthota/ai-route-auth";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { geminiServiceState, getGeminiJson } from "@/features/shusthota/gemini-json";

export const runtime = "nodejs";
export const maxDuration = 5;

export async function POST(request: Request) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ mode: "forbidden", reason: "forbidden" }, 403);
  const input = outdoorExplanationRequest.safeParse(await boundedJson(request, 256).catch(() => null));
  if (!input.success) return jsonNoStore({ mode: "invalid" }, 400);
  const { demo, facts, language } = input.data;
  const access = await aiRouteAccess(demo === true, ["outdoor"]);
  if (!access.allowed) return jsonNoStore({ mode: "forbidden", reason: access.reason }, access.status);
  const options = publishedOutdoorTemplates(input.data).map(({ id, fact }) => ({ id, fact }));
  if (!demo && !options.length) return jsonNoStore({ mode: "no_match" }, 200);
  const generate = getGeminiJson(process.env.PROHOR_SHUSTHOTA_OUTDOOR_AI, process.env.PROHOR_SHUSTHOTA_OUTDOOR_MODEL);
  if (!generate) { const state = geminiServiceState(process.env.PROHOR_SHUSTHOTA_OUTDOOR_AI, process.env.PROHOR_SHUSTHOTA_OUTDOOR_MODEL); return jsonNoStore({ mode: "off", reason: state === "ready" ? "unavailable" : state }, 200); }
  const demoBucket = access.bucket === "demo";
  const retry = checkUserRateLimit(aiRateLimitKey(request, access), { name: demoBucket ? "shusthota-outdoor-demo" : "shusthota-outdoor", max: demoBucket ? 3 : 6 })
    || await getRetryAfter(request, { name: demoBucket ? "shusthota-outdoor-demo-total" : "shusthota-outdoor-total", max: demoBucket ? 60 : 300, shared: true });
  if (retry) {
    const response = jsonNoStore({ mode: "busy" }, 429);
    response.headers.set("Retry-After", String(retry));
    return response;
  }
  if (demo) {
    const text = await generate(
      "Select one available public measurement to define first. Current temperature explains apparent vs air temperature, today_peak is a modeled maximum, us_aqi is an index, and pm25 is a concentration. Choose an index or unfamiliar unit before a familiar measurement when applicable. Never assess exposure, safety, or health.",
      { facts },
      { type: "object", additionalProperties: false, required: ["fact"],
        properties: { fact: { type: "string", enum: ["no_match", ...facts] } } },
      request.signal,
    );
    if (text && !request.signal.aborted) {
      try {
        const result = outdoorHighlightSelection.safeParse(JSON.parse(text));
        if (result.success) {
          const { fact } = result.data;
          if (fact === "no_match") return jsonNoStore({ mode: "no_match" }, 200);
          if (facts.includes(fact)) return jsonNoStore({ mode: "highlight", fact }, 200);
        }
      } catch { /* Source measurements still work. */ }
    }
    return jsonNoStore({ mode: "unavailable" }, 200);
  }
  const text = await generate("Choose one eligible public explainer ID or no_match. Return no text or measurements.",
    { language, facts, options }, {
      type: "object", additionalProperties: false, required: ["templateId"],
      properties: { templateId: { type: "string", enum: ["no_match", ...options.map(option => option.id)] } },
    }, request.signal);
  if (text && !request.signal.aborted) {
    try {
      const result = outdoorExplanationSelection.safeParse(JSON.parse(text));
      if (result.success) {
        const { templateId } = result.data;
        if (templateId === "no_match") return jsonNoStore({ mode: "no_match" }, 200);
        if (options.some(option => option.id === templateId) && publishedOutdoorTemplates(input.data).some(template => template.id === templateId)) {
          return jsonNoStore({ mode: "selected", templateId }, 200);
        }
      }
    } catch { /* Keep the source data and omit the explanation. */ }
  }
  return jsonNoStore({ mode: "unavailable" }, 200);
}
