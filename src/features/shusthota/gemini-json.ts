import "server-only";
import { boundedResponseBytes } from "@/lib/bounded-response";

/**
 * A configured GEMINI_API_KEY is the enable signal: the per-feature flag
 * is a kill switch, not a second opt-in she must discover. The feature is
 * on unless the flag explicitly turns it off ("0", "false", "no", "off").
 * Per-mother consent is still enforced server-side before any call
 * (ai-route-auth), so this never sends anything she did not agree to.
 */
export function geminiFeatureEnabled(flag: string | undefined): boolean {
  return !["0", "false", "no", "off"].includes((flag ?? "").trim().toLowerCase());
}

export function getGeminiJson(enabled: string | undefined, configuredModel: string | undefined) {
  const key = process.env.GEMINI_API_KEY?.trim();
  const model = configuredModel?.trim() || "gemini-3.1-flash-lite";
  if (!geminiFeatureEnabled(enabled) || !key || !/^gemini-[a-z0-9.-]+$/u.test(model)) return null;

  return async (instruction: string, input: unknown, schema: object, signal: AbortSignal): Promise<string | null> => {
    try {
      const callSignal = AbortSignal.any([signal, AbortSignal.timeout(4200)]);
      callSignal.throwIfAborted();
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", cache: "no-store", redirect: "error", signal: callSignal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruction }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }] }],
          generationConfig: {
            temperature: 0, candidateCount: 1, maxOutputTokens: 256,
            ...(model.startsWith("gemini-3.1-flash-lite") ? { thinkingConfig: { thinkingLevel: "MINIMAL" } } : {}),
            responseMimeType: "application/json", responseJsonSchema: schema,
          },
        }),
      });
      if (!response.ok) return null;
      const bytes = await boundedResponseBytes(response, 16_384);
      callSignal.throwIfAborted();
      const output = JSON.parse(new TextDecoder().decode(bytes)) as {
        candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      };
      const candidate = output.candidates?.[0];
      const text = candidate?.finishReason === "STOP" ? candidate.content?.parts?.find(part => !part.thought)?.text : undefined;
      return typeof text === "string" ? text : null;
    } catch {
      return null;
    }
  };
}
