import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { readIdentity } from "@/lib/auth/access";
import { createServerSupabase } from "@/lib/supabase/server";
import { bartaRequestSchema, bartaAnswerSchema } from "@/lib/contracts/barta";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { getBankSafety } from "@/features/barta/question-bank-routing";

export async function withSavedBartaHistory(request: Request, answer: (request: Request) => Promise<Response>) {
  let input: unknown;
  try { input = await boundedJson(request.clone()); } catch { return answer(request); }
  const parsed = bartaRequestSchema.safeParse(input);
  if (!parsed.success || parsed.data.retention.mode !== "saved") return answer(request);
  const savedInput = parsed.data;
  function historyFailure(message: string, status: number) {
    const safety = getBankSafety(savedInput.question, savedInput.language) ?? getBartaSafetyResponse(savedInput.question, savedInput.language);
    if (safety?.status === "abstained" && (safety.reason === "urgent_care" || safety.reason === "crisis_support")) {
      const response = jsonNoStore(safety, 200);
      response.headers.set("X-Prohor-History-Saved", "no");
      return response;
    }
    return jsonNoStore({ message }, status);
  }
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const key = z.uuid().safeParse(request.headers.get("Idempotency-Key"));
  if (!key.success) return jsonNoStore({ message: "A retry key is required for saved messages." }, 400);
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return historyFailure("Sign in to save this conversation.", identity.status === 200 ? 503 : identity.status);
  if (request.headers.get("X-Prohor-Account") !== identity.profile.user_id) return jsonNoStore({ message: "Account changed. Reload before saving." }, 409);
  const prior = await db.from("barta_history").select("question,language,result,conversation_id").eq("user_id", identity.profile.user_id).eq("id", key.data).maybeSingle();
  if (prior.error) return historyFailure("History is unavailable. Your message was not sent.", 503);
  const conversationId = parsed.data.retention.conversationId ?? key.data;
  if (prior.data) {
    if (prior.data.question !== parsed.data.question || prior.data.language !== parsed.data.language || prior.data.conversation_id !== conversationId) {
      return jsonNoStore({ message: "Retry contents changed. Start a new message." }, 409);
    }
    const stored = bartaAnswerSchema.safeParse(prior.data.result);
    return stored.success ? jsonNoStore(stored.data, 200) : jsonNoStore({ message: "Saved response could not be loaded." }, 503);
  }
  const response = await answer(new Request(request.url, { method: request.method, headers: request.headers,
    body: JSON.stringify({ ...parsed.data, retention: { mode: "ephemeral" } }) }));
  if (!response.ok) return response;
  const generated = bartaAnswerSchema.safeParse(await response.clone().json());
  if (!generated.success || generated.data.status === "not_connected") return response;
  // Audio authorization expires independently of a saved conversation.
  const result = { ...generated.data };
  delete result.audioTicket;
  const saved = await db.from("barta_history").insert({ user_id: identity.profile.user_id, id: key.data,
    conversation_id: conversationId, question: parsed.data.question, language: parsed.data.language, result });
  if (saved.error?.code === "23505") {
    const winner = await db.from("barta_history").select("question,language,result,conversation_id").eq("user_id", identity.profile.user_id).eq("id", key.data).single();
    if (winner.data && (winner.data.question !== parsed.data.question || winner.data.language !== parsed.data.language || winner.data.conversation_id !== conversationId)) {
      return jsonNoStore({ message: "Retry contents changed. Start a new message." }, 409);
    }
    const existing = bartaAnswerSchema.safeParse(winner.data?.result);
    if (existing.success) return jsonNoStore(existing.data, 200);
  }
  if (saved.error) {
    if (generated.data.status === "abstained" && (generated.data.reason === "urgent_care" || generated.data.reason === "crisis_support")) {
      response.headers.set("X-Prohor-History-Saved", "no");
      return response;
    }
    return historyFailure("The answer could not be saved. Retry the same message.", 503);
  }
  return response;
}
