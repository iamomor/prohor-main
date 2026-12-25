import { getBartaChatRetryAfter, getRetryAfter, rateBuckets } from "@/features/barta/chat-rate-limit";
import { buildBartaSpeechText, maxSpeechText } from "@/features/barta/barta-spoken-text";
import { issueAudioTicket } from "@/features/barta/audio-ticket";
import { getBundledSpeechUrl } from "@/features/barta/bundled-speech";
import { approvedBartaCorpus } from "@/features/barta/approved-corpus";
import { prepareBartaKnowledge } from "@/features/barta/approved-knowledge";
import { answerBartaQuestion } from "@/features/barta/barta-chat-pipeline";
import { getBartaGlobalSelector } from "@/features/barta/global-selector";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { getBartaDemoLanguage } from "@/features/barta/demo-questions";
import { getSyntheticBartaAnswer } from "@/features/barta/synthetic-demo";
import { expandCareGraph } from "@/features/barta/care-graph";
import { pickWarmOpener } from "@/features/barta/warm-opener";
import { matchBartaActions } from "@/features/barta/barta-actions";
import { doctorConsultEligible } from "@/features/barta/doctor-consult";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { bartaAnswerSchema, bartaRequestSchema, type BartaAnswer, type BartaRequest } from "@/lib/contracts/barta";
import { withSavedBartaHistory } from "@/features/barta/save-chat-response";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { getBartaShadowObserver } from "@/features/barta/shadow-ranking";
import { answerFromWeb } from "@/features/barta/web-knowledge";
import { captureBartaReviewGaps, persistBartaReviewGaps } from "@/features/barta/review-queue";

// The sample form still sends only a question.
const starterRequestSchema = bartaRequestSchema.pick({ question: true });
let preparedKnowledge: ReturnType<typeof prepareBartaKnowledge> = null;
let preparedOn = "";
const corpusRevision = createHash("sha256").update(JSON.stringify(approvedBartaCorpus)).digest("hex");

function getKnowledge() {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (preparedOn !== today) {
    preparedOn = today;
    try {
      preparedKnowledge = prepareBartaKnowledge(approvedBartaCorpus, now);
    } catch {
      preparedKnowledge = null;
    }
  }
  return preparedKnowledge;
}

async function decisionReply(answer: BartaAnswer, language: BartaRequest["language"], status: number, question?: string) {
  const speech = answer.status === "not_connected" ? undefined : buildBartaSpeechText(answer, language);
  const audioText = speech && speech.length <= maxSpeechText ? speech : undefined;
  const audioTicket = audioText ? issueAudioTicket(audioText, language) : undefined;
  const audioClipUrl = audioText && !audioTicket ? await getBundledSpeechUrl(audioText, language) : undefined;
  // The urgent and crisis paths stay exactly as they were: no opener, no extra links.
  const plain = !question || answer.status === "not_connected"
    || (answer.status === "abstained" && (answer.reason === "urgent_care" || answer.reason === "crisis_support"));
  const fromWeb = answer.status === "grounded" && answer.origin === "web";
  const ownOpener = "opener" in answer ? answer.opener : undefined;
  // The warm opener says "reviewed sources", which an internet answer is not.
  const opener = plain || fromWeb ? undefined : ownOpener ?? pickWarmOpener(question, language);
  const careLinks = plain ? undefined : expandCareGraph(question, language);
  const audio = { audioText, audioTicket, audioClipUrl };
  // Fixed-rule links to her own PROHOR pages. Urgent and crisis replies keep only their emergency steps.
  const urgentReply = answer.status === "abstained" && (answer.reason === "urgent_care" || answer.reason === "crisis_support");
  // Safety concerns go to her doctor first (consult-first tier); a true
  // immediate emergency keeps 999/hospital primary with the consult
  // option beside it. Crisis keeps only its own emergency steps.
  const crisisReply = answer.status === "abstained" && answer.reason === "crisis_support";
  const consult = Boolean(question) && !crisisReply && doctorConsultEligible(question as string, answer);
  const matched = question && !urgentReply ? matchBartaActions(question) : [];
  const actions = consult
    ? ["doctorConsult" as const, ...matched.filter(id => id !== "doctorConsult")].slice(0, 2)
    : matched.filter(id => id !== "doctorConsult");
  const extras = { ...(opener && { opener }), ...(careLinks && { careLinks }), ...(actions.length > 0 && { actions }) };
  if (answer.status === "grounded") {
    return jsonNoStore(bartaAnswerSchema.parse({
      ...answer,
      ...audio,
      ...extras,
      action_level: consult ? "see_provider" : "info",
      abstained: false,
      confidence: fromWeb ? "medium" : "source_supported",
      [language === "bn" ? "answer_bn" : "answer_en"]: answer.answer,
      ...(answer.claims && { claims: answer.claims.map((claim) => ({ ...claim, chunk_ids: [claim.chunkId] })) }),
    }), status);
  }
  if (answer.status === "abstained") {
    const urgent = answer.reason === "urgent_care" || answer.reason === "crisis_support";
    const seeProvider = answer.reason === "outside_education_scope" || answer.reason === "mental_health_support";
    return jsonNoStore(bartaAnswerSchema.parse({
      ...answer,
      ...audio,
      ...extras,
      action_level: urgent ? "urgent" : seeProvider || consult ? "see_provider" : "info",
      abstained: true, confidence: "low",
    }), status);
  }
  if (answer.status === "clarification") {
    return jsonNoStore(bartaAnswerSchema.parse({
      ...answer,
      ...audio,
      ...extras,
      action_level: consult ? "see_provider" : "info", abstained: true, confidence: "low",
    }), status);
  }
  return jsonNoStore({ ...answer, ...audio, ...(answer.status === "conversation" && actions.length > 0 && { actions }) }, status);
}

export async function POST(request: Request) {
  return withSavedBartaHistory(request, answerRequest);
}

async function answerRequest(request: Request) {
  let body: unknown;
  try {
    body = await boundedJson(request);
  } catch {
    return jsonNoStore({ message: "Invalid request.", status: "not_connected" }, 400);
  }
  const requestData = bartaRequestSchema.safeParse(body);
  if (requestData.success) {
    const { question, language, retention, previousChunkId, followUpContext, recentUserMessages, webConsent } = requestData.data;
    const knowledge = getKnowledge();
    let retryAfterSeconds = 0;
    const captured = await captureBartaReviewGaps(() => answerBartaQuestion({
      question,
      language,
      recentUserMessages,
      previousChunkId,
      followUpContext,
      knowledge,
      retentionMode: retention.mode,
      // Dataset-selection AI is behind the same consent as web answers:
      // consent off (or absent) means no question text to Gemini/OpenRouter,
      // only deterministic dataset matching. Server-side, whatever the client sent.
      select: webConsent === true ? getBartaGlobalSelector(true) : undefined,
      shadow: retention.mode === "ephemeral" ? getBartaShadowObserver(corpusRevision, after) : undefined,
      onBeforeKnowledge: async () => {
        const retryAfter = await getBartaChatRetryAfter(request);
        if (!retryAfter) return undefined;
        retryAfterSeconds = retryAfter;
        return {
          status: "not_connected" as const,
          answer: null,
          message: language === "bn"
            ? "অল্প সময়ে অনেক প্রশ্ন পাঠানো হয়েছে। একটু অপেক্ষা করে আবার পাঠান।"
            : "Too many questions in a short time. Please wait a moment and try again.",
        };
      },
    }));
    const answer = captured.result;
    const queueFile = process.env.BARTA_REVIEW_QUEUE_FILE;
    if (queueFile && captured.gaps.length) after(async () => {
      try {
        await persistBartaReviewGaps(queueFile, captured.gaps, corpusRevision);
      } catch {
        console.info(JSON.stringify({ event: "barta_review_queue_unavailable" }));
      }
    });
    if (answer.status === "retention_unavailable") {
      return jsonNoStore({ message: answer.message }, 400);
    }
    if (retryAfterSeconds) {
      const limited = jsonNoStore(answer, 429);
      limited.headers.set("Retry-After", String(retryAfterSeconds));
      return limited;
    }
    const status = answer.status === "not_connected" && knowledge?.available === false ? 501 : knowledge ? 200 : 503;
    const web = await answerFromWeb({ question, language, answer, consent: webConsent === true, allowSearch: async () => !await getRetryAfter(request, rateBuckets.web) });
    const { save } = web ?? {};
    if (save) after(() => save().catch(() => console.info(JSON.stringify({ event: "barta_web_answer_not_saved" }))));
    return decisionReply(web?.answer ?? answer, language, status, question);
  }

  const parsed = starterRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore({ message: "Please enter a valid question.", status: "not_connected" }, 400);
  }

  const { question } = parsed.data;
  const safetyResponse = getBartaSafetyResponse(question, getBartaDemoLanguage(question));
  if (safetyResponse) return jsonNoStore(safetyResponse, 200);

  if (process.env.NODE_ENV === "development" && process.env.PROHOR_BARTA_DEMO === "1") {
    return jsonNoStore(getSyntheticBartaAnswer(question), 200);
  }

  return jsonNoStore({
    message: "Barta is not connected yet. No AI answer was generated.",
    status: "not_connected",
  }, 501);
}
