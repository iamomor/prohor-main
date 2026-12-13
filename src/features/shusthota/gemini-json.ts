import "server-only";
import { boundedResponseBytes } from "@/lib/bounded-response";

export function getGeminiJson(enabled: string | undefined, configuredModel: string | undefined) {
  const key = process.env.GEMINI_API_KEY?.trim();
  const model = configuredModel?.trim() || "gemini-3.1-flash-lite";
  if (enabled !== "1" || !key || !/^gemini-[a-z0-9.-]+$/u.test(model)) return null;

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
