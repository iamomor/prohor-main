import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { reflectionArrangement, reflectionDemoRequest } from "@/lib/contracts/shusthota-reflection";
import { hasStrictSameOrigin } from "@/features/shusthota/ai-route-auth";
import { getRetryAfter } from "@/features/barta/chat-rate-limit";
import { getGeminiJson } from "@/features/shusthota/gemini-json";
import { reflectionTemplates, syntheticReflectionFacts } from "@/features/shusthota/wellness-reflection";

export const runtime = "nodejs";
export const maxDuration = 5;

export async function POST(request: Request) {
  if (!hasStrictSameOrigin(request)) return jsonNoStore({ mode: "forbidden" }, 403);
  if (!reflectionDemoRequest.safeParse(await boundedJson(request, 32).catch(() => null)).success) {
    return jsonNoStore({ mode: "invalid" }, 400);
  }

  const generate = getGeminiJson(process.env.PROHOR_SHUSTHOTA_REFLECTION_DEMO_AI, process.env.PROHOR_SHUSTHOTA_REFLECTION_DEMO_MODEL);
  if (!generate) return jsonNoStore({ mode: "off" }, 200);
  // Demo-only route: fixed synthetic facts, no account needed, small demo bucket.
  const retryAfter = await getRetryAfter(request, { name: "shusthota-reflection-demo", max: 3 })
    || await getRetryAfter(request, { name: "shusthota-reflection-demo-total", max: 15, shared: true });
  if (retryAfter) {
    const response = jsonNoStore({ mode: "busy" }, 429);
    response.headers.set("Retry-After", String(retryAfter));
    return response;
  }

  const text = await generate(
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
  );
  if (text && !request.signal.aborted) {
    try {
      const result = reflectionArrangement.safeParse(JSON.parse(text));
      if (result.success) return jsonNoStore({ mode: "demo", ...result.data }, 200);
    } catch { /* Malformed provider output uses the fixed example. */ }
  }
  return jsonNoStore({ mode: "unavailable" }, 200);
}
