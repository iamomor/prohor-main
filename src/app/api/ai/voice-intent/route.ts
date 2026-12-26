import { jsonNoStore } from "@/lib/api-response";
import { isSameOriginRequest } from "@/lib/same-origin";
import { getRetryAfter, rateBuckets } from "@/features/barta/chat-rate-limit";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { parseVoiceCommand } from "@/features/voice/voice-commands";
import {
  DECISION_INSTRUCTION,
  DECISIONS,
  clarifyCall,
  decisionCall,
  type VoiceToolCall,
} from "@/features/voice/voice-intent";

export const runtime = "nodejs";
export const maxDuration = 10;

/**
 * Prohor Voice decision step: which one thing does she want? Called when the on-device rules do not already know.
 * Order: same-origin and size checks → safety gate (urgent never reaches a model) → rate limit → kill switch →
 * one fixed-choice question to OpenRouter's Decisions API. The model returns a choice, never text; decisionCall fills
 * the action from her own words and validates it. Any failure answers "clarify".
 * The transcript is not stored or logged; only metadata is logged in dev.
 * The client never sends text from Shusthota (diary) pages here.
 */
/** A second, identical question is asked if the first has not answered by now (about one in ten is slow). */
const HEDGE_MS = 1_200;
const LIMIT_MS = 4_000;
/** Danger is opened on a small chance: real emergencies scored 0.15 or more, everyday symptoms 0.03 or less (Dec 2026, 88 phrases). */
const URGENT_CHANCE = 0.1;
/** Below this the choice is a guess, so she is asked. Correct choices scored 0.44 or more. */
const SURE = 0.4;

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

  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (process.env.PROHOR_AI_KILL_VOICE === "1" || !key) {
    return answer({ call: clarifyCall, source: "fallback", reason: "model-off" });
  }
  const configured = process.env.PROHOR_VOICE_MODEL?.trim();
  const model = configured && /^~?[a-z0-9-]+\/[a-z0-9.:-]+$/u.test(configured) ? configured : "google/gemini-decision-2";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LIMIT_MS);
  const started = Date.now();
  let failure = "network";
  const decide = async () => {
    const response = await fetch("https://openrouter.ai/api/v1/decisions", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, state: transcript, questions: { intent: { type: "choice", instructions: DECISION_INSTRUCTION, criteria: DECISIONS } } }),
    });
    if (!response.ok) { failure = `model-${response.status}`; throw new Error(failure); }
    const data = (await response.json()) as { answers?: { intent?: { choice?: unknown; confidence?: number; probabilities?: Record<string, number> } } } | null;
    const intent = data?.answers?.intent;
    if (typeof intent?.choice !== "string") { failure = "model-empty"; throw new Error(failure); }
    return { choice: intent.choice, chance: intent.probabilities?.[intent.choice] ?? intent.confidence ?? 1, urgent: intent.probabilities?.urgent ?? 0 };
  };
  let hedge: ReturnType<typeof setTimeout> | undefined;
  try {
    // The second try starts when the first is slow, or at once when it fails; the first good answer wins.
    const first = decide();
    const second = new Promise<void>((resolve) => { hedge = setTimeout(resolve, HEDGE_MS); first.catch(() => resolve()); }).then(decide);
    const { choice, chance, urgent } = await Promise.any([first, second]);
    if (process.env.NODE_ENV === "development") {
      console.info(`[voice-intent] model=${model} ms=${Date.now() - started} choice=${choice} chance=${chance.toFixed(2)}`); // metadata only
    }
    if (choice === "urgent" || urgent >= URGENT_CHANCE) return answer({ call: { name: "show_help", args: {} }, source: "model", reason: "urgent" });
    return answer({ call: chance < SURE ? clarifyCall : decisionCall(choice, transcript), source: "model" });
  } catch {
    return answer({ call: clarifyCall, source: "fallback", reason: controller.signal.aborted ? "timeout" : failure });
  } finally {
    clearTimeout(timeout);
    clearTimeout(hedge);
    controller.abort(); // the slower of the two is no longer needed
  }
}
