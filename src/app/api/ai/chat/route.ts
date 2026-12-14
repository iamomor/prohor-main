import { getBartaChatRetryAfter } from "@/features/barta/chat-rate-limit";
import { buildBartaSpeechText, maxSpeechText } from "@/features/barta/barta-spoken-text";
import { issueAudioTicket } from "@/features/barta/audio-ticket";
import { getBundledSpeechUrl } from "@/features/barta/bundled-speech";
import { getBartaBleedingClarification, getUsualPeriodQuestion } from "@/features/barta/bleeding-clarification";
import { approvedBartaCorpus } from "@/features/barta/approved-corpus";
import { addBartaFallbackSuggestions, bartaFollowUpQuestion, bartaTopicSuggestions, getBartaKnowledgeAnswer, prepareBartaKnowledge, resolveBartaKnowledgeAnswer } from "@/features/barta/approved-knowledge";
import { getBartaOpenRouterSelector } from "@/features/barta/openrouter-intent";
import { getBartaGreeting, stripOpeningGreeting } from "@/features/barta/conversation";
import { getBartaCoverage } from "@/features/barta/conversation-coverage";
import { askBartaSymptomStage, continueBartaSymptom, getBartaSymptomContext } from "@/features/barta/symptom-follow-up";
import { getBartaUnderstoodReply } from "@/features/barta/barta-understanding";
import { getBartaEmojiReply, stripBartaSocialSuffix } from "@/features/barta/emoji-questions";
import { educationTopics } from "@/features/barta/education-topics";
import { getBankSafety, getQuestionBankIntent } from "@/features/barta/question-bank-routing";
import { getBartaRouteResponse, getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { getBartaDemoLanguage } from "@/features/barta/demo-questions";
import { getSyntheticBartaAnswer } from "@/features/barta/synthetic-demo";
import { expandCareGraph } from "@/features/barta/care-graph";
import { pickWarmOpener } from "@/features/barta/warm-opener";
import { matchBartaActions } from "@/features/barta/barta-actions";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { bartaAnswerSchema, bartaRequestSchema, type BartaAnswer, type BartaRequest } from "@/lib/contracts/barta";
import { withSavedBartaHistory } from "@/features/barta/save-chat-response";

// The sample form still sends only a question.
const starterRequestSchema = bartaRequestSchema.pick({ question: true });
let preparedKnowledge: ReturnType<typeof prepareBartaKnowledge> = null;
let preparedOn = "";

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
  const opener = plain ? undefined : pickWarmOpener(question, language);
  const careLinks = plain ? undefined : expandCareGraph(question, language);
  const audio = { audioText, audioTicket, audioClipUrl };
  // Fixed-rule links to her own PROHOR pages. Urgent and crisis replies keep only their emergency steps.
  const urgentReply = answer.status === "abstained" && (answer.reason === "urgent_care" || answer.reason === "crisis_support");
  const actions = question && !urgentReply ? matchBartaActions(question) : [];
  const extras = { ...(opener && { opener }), ...(careLinks && { careLinks }), ...(actions.length > 0 && { actions }) };
  if (answer.status === "grounded") {
    return jsonNoStore(bartaAnswerSchema.parse({
      ...answer,
      ...audio,
      ...extras,
      action_level: "info",
      abstained: false,
      confidence: "high",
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
      action_level: urgent ? "urgent" : seeProvider ? "see_provider" : "info",
      abstained: true, confidence: "low",
    }), status);
  }
  if (answer.status === "clarification") {
    return jsonNoStore(bartaAnswerSchema.parse({
      ...answer,
      ...audio,
      ...extras,
      action_level: "info", abstained: true, confidence: "low",
    }), status);
  }
  return jsonNoStore({ ...answer, ...audio, ...(answer.status === "conversation" && actions.length > 0 && { actions }) }, status);
}

function stripBartaCourtesy(question: string) {
  return question.normalize("NFKC").replace(
    /^(?:please(?: tell me)?|can you (?:please )?tell me|could you (?:please )?tell me|দয়া করে(?: বলুন)?|অনুগ্রহ করে(?: বলুন)?)[,،\s]+(?=(?:what|which|when|why|where|how|does|can|is|are)\b|[\p{Script=Bengali}])/iu,
    "",
  );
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
    const { question, language, retention, previousChunkId, followUpContext } = requestData.data;
    const questionWithoutGreeting = stripOpeningGreeting(stripBartaSocialSuffix(question));
    const questionWithoutCourtesy = stripBartaCourtesy(questionWithoutGreeting);
    const safetyResponse = getBankSafety(question, language) ?? getBartaSafetyResponse(question, language)
      ?? (questionWithoutGreeting !== question
        ? getBankSafety(questionWithoutGreeting, language) ?? getBartaSafetyResponse(questionWithoutGreeting, language)
        : undefined)
      ?? (questionWithoutCourtesy !== questionWithoutGreeting
        ? getBankSafety(questionWithoutCourtesy, language) ?? getBartaSafetyResponse(questionWithoutCourtesy, language)
        : undefined);
    if (safetyResponse?.status === "abstained"
      && (safetyResponse.reason === "urgent_care" || safetyResponse.reason === "crisis_support")) {
      return decisionReply(safetyResponse, language, 200, question);
    }
    const hasPreviousAnswer = Boolean(previousChunkId);
    const coverage = getBartaCoverage(question, { hasPreviousAnswer });
    if (coverage?.type === "route") {
      return decisionReply(getBartaRouteResponse(coverage.route, language), language, 200, question);
    }
    if (safetyResponse) return decisionReply(safetyResponse, language, 200, question);
    if (retention.mode !== "ephemeral") {
      return jsonNoStore({ message: "Saved Barta conversations are unavailable." }, 400);
    }

    if (coverage?.type === "reply" && coverage.id === "pii") {
      return decisionReply({ status: "conversation", answer: null, citations: [], message: coverage[language] }, language, 200, question);
    }
    const bleeding = getBartaBleedingClarification(questionWithoutGreeting, language);
    if (bleeding) return decisionReply(bleeding, language, 200, question);

    // Explicit safety replies and bleeding guidance return before the limiter.
    const retryAfter = await getBartaChatRetryAfter(request);
    if (retryAfter) {
      const limited = jsonNoStore({
        status: "not_connected",
        answer: null,
        message: language === "bn"
          ? "অল্প সময়ে অনেক প্রশ্ন পাঠানো হয়েছে। একটু অপেক্ষা করে আবার পাঠান।"
          : "Too many questions in a short time. Please wait a moment and try again.",
      }, 429);
      limited.headers.set("Retry-After", String(retryAfter));
      return limited;
    }

    const emojiReply = getBartaEmojiReply(question, language);
    if (emojiReply) return decisionReply(emojiReply, language, 200, question);

    if (followUpContext) {
      const continuation = continueBartaSymptom(followUpContext, questionWithoutGreeting, language);
      if (continuation?.answer.status === "clarification") {
        const suggestions = continuation.topics
          ? bartaTopicSuggestions(getKnowledge(), language, continuation.topics)
          : continuation.answer.suggestions;
        return decisionReply({ ...continuation.answer, suggestions }, language, 200, question);
      }
    }
    const symptomContext = getBartaSymptomContext(questionWithoutGreeting, coverage?.type === "reply" && coverage.id === "symptom_context");
    if (symptomContext) return decisionReply(askBartaSymptomStage(symptomContext, language), language, 200, question);

    if (coverage?.type === "reply") {
      const message = coverage[language];
      const answer: BartaAnswer = coverage.topics
        ? {
          status: "clarification", answer: null, citations: [], message,
          suggestions: [educationTopics.anc[language], educationTopics.newborn[language], educationTopics.breastfeeding[language]],
        }
        : { status: "conversation", answer: null, citations: [], message };
      return decisionReply(answer, language, 200, question);
    }

    const greeting = getBartaGreeting(question, language, hasPreviousAnswer);
    if (greeting) return decisionReply(greeting, language, 200, question);

    const knowledge = getKnowledge();
    if (knowledge?.available === false) {
      return jsonNoStore({
        status: "not_connected",
        answer: null,
        message: language === "bn"
          ? "বার্তার যাচাই করা সূত্র এখনো প্রস্তুত হয়নি।"
          : "Barta’s reviewed sources are not ready yet.",
      }, 501);
    }
    const followUp = bartaFollowUpQuestion(knowledge, questionWithoutGreeting, language, previousChunkId);
    // A reviewed literal question takes priority over test-bank aliases and model routing.
    const exact = knowledge ? getBartaKnowledgeAnswer(knowledge, followUp, language) : undefined;
    if (exact?.status === "grounded") return decisionReply(exact, language, 200, question);
    // Short social messages and bare stage replies ("pore", "pregnancy") get a fixed reply or a reviewed-topic menu.
    const understood = getBartaUnderstoodReply(question) ?? getBartaUnderstoodReply(questionWithoutGreeting);
    if (understood) {
      const suggestions = understood.topics ? bartaTopicSuggestions(knowledge, language, understood.topics) : [];
      return decisionReply(suggestions.length
        ? { status: "clarification", answer: null, citations: [], message: understood[language], suggestions }
        : { status: "conversation", answer: null, citations: [], message: understood[language] }, language, 200, question);
    }
    const query = stripBartaCourtesy(followUp);
    const querySafety = query !== followUp ? getBankSafety(query, language) ?? getBartaSafetyResponse(query, language) : undefined;
    if (querySafety) return decisionReply(querySafety, language, 200, question);
    const intent = getQuestionBankIntent(query, language);
    const answer = await resolveBartaKnowledgeAnswer(
      knowledge,
      intent?.canonical ?? getUsualPeriodQuestion(query, language) ?? query,
      language,
      getBartaOpenRouterSelector(),
    );
    const fallback = knowledge && intent && answer.status === "abstained" && answer.reason === "insufficient_evidence"
      ? intent.fallback() : answer;
    return decisionReply(addBartaFallbackSuggestions(knowledge, fallback, language, query), language, knowledge ? 200 : 503, question);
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
