import { getRetryAfter, rateBuckets } from "@/features/barta/chat-rate-limit";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { boundedResponseBytes } from "@/lib/bounded-response";
import { hasStrictOriginOrReferer, shusthotaVoiceGate } from "@/features/shusthota/ai-route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 2,500 Bangla characters are about 7.5 KB of UTF-8 JSON; ~3 minutes of 44.1 kHz 16-bit mono WAV is about 16 MB.
const maxRequestBytes = 12_000;
const maxAudioBytes = 20_000_000;

export async function POST(request: Request) {
  // Strict origin: Origin/Referer must be present and name this host.
  if (!hasStrictOriginOrReferer(request)) return jsonNoStore({ error: "forbidden" }, 403);
  // Shusthota-purpose calls require her persisted voice consent; Adapt/Barta
  // callers (no purpose header) are unchanged.
  const voiceGate = await shusthotaVoiceGate(request);
  if (voiceGate) return jsonNoStore({ error: "forbidden", reason: voiceGate.reason }, voiceGate.status);
  const apiKey = process.env.CARTESIA_API_KEY;
  if (!apiKey) return jsonNoStore({ error: "voice_unavailable" }, 503);
  const retryAfter = await getRetryAfter(request, rateBuckets.tts);
  if (retryAfter) {
    const limited = jsonNoStore({ error: "rate_limited" }, 429);
    limited.headers.set("Retry-After", String(retryAfter));
    return limited;
  }
  let payload: unknown;
  try { payload = await boundedJson(request, maxRequestBytes); } catch { return jsonNoStore({ error: "invalid_request" }, 400); }
  const body = payload as { text?: unknown; language?: unknown } | null;
  if (typeof body?.text !== "string" || !body.text.trim() || body.text.length > 2500 || (body.language !== "en" && body.language !== "bn")) {
    return jsonNoStore({ error: "invalid_request" }, 400);
  }
  const language = body.language;
  const voiceId = language === "en" ? (process.env.CARTESIA_VOICE_ID_EN || "db6b0ed5-d5d3-463d-ae85-518a07d3c2b4") : process.env.CARTESIA_VOICE_ID_BN;
  if (!voiceId) return jsonNoStore({ error: "voice_unavailable" }, 422);
  try {
    const response = await fetch("https://api.cartesia.ai/tts/bytes", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${apiKey}`, "Cartesia-Version": "2026-08-14", "Content-Type": "application/json" },
      body: JSON.stringify({ model_id: "sonic-3.6", transcript: body.text, voice: { mode: "id", id: voiceId }, output_format: { container: "wav", encoding: "pcm_s16le", sample_rate: 44100 } }),
      cache: "no-store",
    });
    if (!response.ok) return jsonNoStore({ error: response.status === 401 || response.status === 403 ? "voice_unavailable" : "provider_failed" }, 502);
    return new Response(await boundedResponseBytes(response, maxAudioBytes), { status: 200, headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return jsonNoStore({ error: "provider_failed" }, 502);
  }
}
