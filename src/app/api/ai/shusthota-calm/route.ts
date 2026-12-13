import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { calmMatchReasons, calmSearchRequest, parseCalmSelection } from "@/lib/contracts/shusthota-calm";
import { isSameOriginRequest } from "@/lib/same-origin";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { getPublishedReviewedResources } from "@/features/shusthota/reviewed-content";
import { getGeminiJson } from "@/features/shusthota/gemini-json";
import { calmOption, eligibleCalmOptions, syntheticCalmOptions } from "@/features/shusthota/calm-catalog";

export const runtime = "nodejs";
export const maxDuration = 5;

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return jsonNoStore({ mode: "forbidden" }, 403);
  const input = calmSearchRequest.safeParse(await boundedJson(request, 256).catch(() => null));
  if (!input.success) return jsonNoStore({ mode: "invalid" }, 400);
  const { language, preference, category, demo } = input.data;
  const options = eligibleCalmOptions(
    demo ? syntheticCalmOptions : getPublishedReviewedResources(language).map(calmOption), language, preference, category,
  );
  if (options.length === 0) return jsonNoStore({ mode: "no_match" }, 200);

  const generate = getGeminiJson(process.env.PROHOR_SHUSTHOTA_CALM_AI, process.env.PROHOR_SHUSTHOTA_CALM_MODEL);
  if (!generate) return jsonNoStore({ mode: "off" }, 200);
  const retryAfter = await getRetryAfter(request, { name: "shusthota-calm", max: 12 })
    || await getRetryAfter(request, { name: "shusthota-calm-total", max: 60, shared: true });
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
