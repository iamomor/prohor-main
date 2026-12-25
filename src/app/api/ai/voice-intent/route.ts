import { jsonNoStore } from "@/lib/api-response";
import { isSameOriginRequest } from "@/lib/same-origin";
import { getRetryAfter, rateBuckets } from "@/features/barta/chat-rate-limit";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { parseVoiceCommand } from "@/features/voice/voice-commands";
import {
  VOICE_SYSTEM_INSTRUCTION,
  clarifyCall,
  validateVoiceToolCall,
  voiceTools,
  type VoiceToolCall,
} from "@/features/voice/voice-intent";

export const runtime = "nodejs";
export const maxDuration = 10;

/**
 * Prohor Voice fallback (PDF 09 §05). Called only when the rules parser returns "unknown".
 * Order: same-origin and size checks → safety gate (urgent never reaches a model) → kill switch →
 * one Gemini call restricted to the allowlisted tools (mode ANY) with a 6 s timeout → Zod validation.
 * Any failure answers "clarify". The transcript is not stored or logged; only metadata is logged in dev.
 * The client never sends text from Shusthota (diary) pages here.
 */
type Answer = { call: VoiceToolCall; source: "safety" | "rules" | "model" | "fallback"; reason?: string };
const answer = (body: Answer, status = 200) => jsonNoStore(body, status);

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return jsonNoStore({ code: "forbidden" }, 403);
  const body = (await request.json().catch(() => null)) as { transcript?: unknown } | null;
  const transcript = typeof body?.transcript === "string" ? body.transcript.normalize("NFKC").trim().slice(0, 300) : "";
  if (!transcript) return answer({ call: clarifyCall, source: "fallback", reason: "empty" }, 400);

  // Layer 0: danger words first. An urgent match opens help and never reaches a model.
  const safety = getBartaSafetyResponse(transcript, /[ঀ-৿]/u.test(transcript) ? "bn" : "en");
  const rules = parseVoiceCommand(transcript);
  if (rules.type === "urgent" || (safety && "reason" in safety && (safety.reason === "urgent_care" || safety.reason === "crisis_support"))) {
    return answer({ call: { name: "show_help", args: {} }, source: "safety", reason: "urgent" });
  }

  // Safety and rules answer above without counting; only the model path is limited.
  const retryAfter = await getRetryAfter(request, rateBuckets.voice);
  if (retryAfter) {
    const busy = answer({ call: clarifyCall, source: "fallback", reason: "busy" }, 429);
    busy.headers.set("Retry-After", String(retryAfter));
    return busy;
  }

  const key = process.env.GEMINI_API_KEY?.trim();
  if (process.env.PROHOR_AI_KILL_VOICE === "1" || !key) {
    return answer({ call: clarifyCall, source: "fallback", reason: "model-off" });
  }
  const configured = process.env.PROHOR_VOICE_MODEL?.trim();
  const model = configured && /^gemini-[a-z0-9.-]+$/u.test(configured) ? configured : "gemini-3.1-flash-lite";

  const controller = new AbortController();
  // Measured Dec 2026: Gemini often needs 2.5–4 s for a tool call; the panel shows "thinking" meanwhile.
  const timeout = setTimeout(() => controller.abort(), 4_000);
  const started = Date.now();
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: VOICE_SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: transcript }] }],
        tools: voiceTools,
        toolConfig: { functionCallingConfig: { mode: "ANY", allowedFunctionNames: voiceTools[0].functionDeclarations.map((tool) => tool.name) } },
        generationConfig: { temperature: 0, candidateCount: 1, maxOutputTokens: 128, thinkingConfig: { thinkingLevel: "minimal" } },
      }),
    });
    if (!response.ok) return answer({ call: clarifyCall, source: "fallback", reason: `model-${response.status}` });
    const data = (await response.json().catch(() => null)) as {
      candidates?: { content?: { parts?: { functionCall?: { name?: string; args?: unknown } }[] } }[];
    } | null;
    const functionCall = data?.candidates?.[0]?.content?.parts?.find((part) => part.functionCall)?.functionCall;
    const call = validateVoiceToolCall(functionCall ? { name: functionCall.name, args: functionCall.args } : null, transcript);
    if (process.env.NODE_ENV === "development") {
      console.info(`[voice-intent] model=${model} ms=${Date.now() - started} tool=${call.name}`); // metadata only
    }
    return answer({ call, source: "model" });
  } catch {
    return answer({ call: clarifyCall, source: "fallback", reason: controller.signal.aborted ? "timeout" : "network" });
  } finally {
    clearTimeout(timeout);
  }
}
