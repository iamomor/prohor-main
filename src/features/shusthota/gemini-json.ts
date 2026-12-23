import "server-only";
import { boundedResponseBytes } from "@/lib/bounded-response";

/**
 * A configured GEMINI_API_KEY is the enable signal: the per-feature flag
 * is a kill switch, not a second opt-in she must discover. The feature is
 * on unless the flag explicitly turns it off ("0", "false", "no", "off").
 * Per-mother consent is still enforced server-side before any call
 * (ai-route-auth), so this never sends anything she did not agree to.
 *
 * OpenRouter is a FALLBACK only, for when Gemini fails or is out of quota:
 * it runs only when OPENROUTER_API_KEY is configured, only with a model id
 * ending in ":free" (enforced here, so a paid model can never be selected
 * and the owner's voice-agent credit can never be spent by this website),
 * and it receives exactly the same approved payload Gemini would have.
 * Mother-facing copy therefore says "AI", and AiSettings names both
 * providers, so disclosure always matches who may actually answer.
 */
/** GEMINI_API_KEY preferred; AI_API_KEY accepted as the same key under the
 *  other name the owner already has configured. */
export function geminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim() || undefined;
}

export function geminiFeatureEnabled(flag: string | undefined): boolean {
  return !["0", "false", "no", "off"].includes((flag ?? "").trim().toLowerCase());
}

export type GeminiServiceState = "ready" | "flag_off" | "key_missing" | "model_invalid";

const DEFAULT_OPENROUTER_FREE_MODEL = "google/gemma-3-27b-it:free";

/** The configured OpenRouter fallback model, or null when fallback is off.
 *  A model id without the ":free" suffix is refused outright. */
export function openRouterFreeModel(): string | null {
  if (!process.env.OPENROUTER_API_KEY?.trim()) return null;
  const model = process.env.OPENROUTER_FREE_MODEL?.trim() || DEFAULT_OPENROUTER_FREE_MODEL;
  return /^[a-z0-9][a-z0-9._/-]*:free$/iu.test(model) ? model : null;
}

/**
 * Why AI cannot run, kept distinct so the UI never blames her consent
 * for a server-side switch: flag_off = the PROHOR_SHUSTHOTA_*_AI env flag is
 * explicitly 0/false/no/off; key_missing = neither GEMINI_API_KEY nor a
 * free OpenRouter fallback is configured; model_invalid = the configured
 * Gemini model name is malformed (and no fallback can cover it).
 */
export function geminiServiceState(enabled: string | undefined, configuredModel: string | undefined): GeminiServiceState {
  if (!geminiFeatureEnabled(enabled)) return "flag_off";
  const model = configuredModel?.trim() || "gemini-3.1-flash-lite";
  const geminiReady = Boolean(geminiApiKey()) && /^gemini-[a-z0-9.-]+$/u.test(model);
  if (geminiReady || openRouterFreeModel()) return "ready";
  if (!geminiApiKey()) return "key_missing";
  return "model_invalid";
}

async function callGemini(
  key: string, model: string, instruction: string, input: unknown, schema: object, signal: AbortSignal,
): Promise<string | null> {
  try {
    const callSignal = AbortSignal.any([signal, AbortSignal.timeout(2800)]);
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
}

async function callOpenRouterFree(
  model: string, instruction: string, input: unknown, schema: object, signal: AbortSignal,
): Promise<string | null> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key || !model.endsWith(":free")) return null;
  try {
    const callSignal = AbortSignal.any([signal, AbortSignal.timeout(1800)]);
    callSignal.throwIfAborted();
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", cache: "no-store", redirect: "error", signal: callSignal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 256,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${instruction} Reply with one JSON object only, matching this schema: ${JSON.stringify(schema)}` },
          { role: "user", content: JSON.stringify(input) },
        ],
      }),
    });
    if (!response.ok) return null;
    const bytes = await boundedResponseBytes(response, 16_384);
    callSignal.throwIfAborted();
    const output = JSON.parse(new TextDecoder().decode(bytes)) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = output.choices?.[0]?.message?.content;
    return typeof text === "string" && text.trim() ? text : null;
  } catch {
    return null;
  }
}

export function getGeminiJson(enabled: string | undefined, configuredModel: string | undefined) {
  if (geminiServiceState(enabled, configuredModel) !== "ready") return null;
  const key = geminiApiKey();
  const model = configuredModel?.trim() || "gemini-3.1-flash-lite";
  const geminiUsable = Boolean(key) && /^gemini-[a-z0-9.-]+$/u.test(model);
  const fallbackModel = openRouterFreeModel();

  return async (instruction: string, input: unknown, schema: object, signal: AbortSignal): Promise<string | null> => {
    if (geminiUsable && key) {
      const text = await callGemini(key, model, instruction, input, schema, signal);
      if (text) return text;
      if (signal.aborted) return null;
    }
    // Gemini failed, is out of quota, or is not configured: free fallback
    // with the identical approved payload. Never a paid model.
    return fallbackModel ? callOpenRouterFree(fallbackModel, instruction, input, schema, signal) : null;
  };
}
