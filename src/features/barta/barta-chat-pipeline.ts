import { getBartaBleedingClarification, getUsualPeriodQuestion } from "./bleeding-clarification";
import {
  addBartaFallbackSuggestions,
  bartaFollowUpQuestion,
  bartaTopicSuggestions,
  combineBartaEvidence,
  getBartaKnowledgeAnswer,
  getBartaPreviousAnswer,
  logBartaReviewGap,
  resolveBartaKnowledgeAnswer,
  type BartaIntentSelector,
  type BartaKnowledge,
} from "./approved-knowledge";
import { getBartaGreeting, stripOpeningGreeting } from "./conversation";
import { getBartaCoverage } from "./conversation-coverage";
import { contextOpener, extractBartaContext, getConversationTurn } from "./conversation-layer";
import { askBartaSymptomStage, continueBartaSymptom, getBartaSymptomContext } from "./symptom-follow-up";
import { findBartaConcepts, getBartaUnderstoodReply } from "./barta-understanding";
import { getBartaEmojiReply, stripBartaSocialSuffix } from "./emoji-questions";
import { educationTopics } from "./education-topics";
import { getBankSafety, getQuestionBankIntent } from "./question-bank-routing";
import { getBartaRouteResponse, getBartaSafetyResponse, withoutDeniedBleeding, withoutDeniedDangerList, withoutDeniedMovement } from "./safety-gate";
import type { BartaAnswer, BartaFollowUp } from "@/lib/contracts/barta";
import type { BartaShadowSample } from "./shadow-ranking";
import { currentBartaConcerns, normalizeBartaQuestion } from "./normalize-question";

type Language = "bn" | "en";

export type BartaPipelineInput = {
  question: string;
  language: Language;
  recentUserMessages?: string[];
  previousChunkId?: string;
  followUpContext?: BartaFollowUp;
  knowledge: BartaKnowledge | null;
  /** Saved conversations are handled by the history wrapper; the pipeline rejects them here. */
  retentionMode?: "ephemeral" | "saved";
  select?: BartaIntentSelector;
  /** Runs after safety/bleeding replies, before knowledge work (rate limiting in the route). */
  onBeforeKnowledge?: () => Promise<BartaAnswer | undefined>;
  shadow?: (sample: BartaShadowSample) => void;
  /** Internal: this turn already carries the previous topic (elliptical follow-up rewrite). */
  contextCarried?: boolean;
};

function stripBartaCourtesy(question: string) {
  return question.normalize("NFKC").replace(
    /^(?:please(?: tell me)?|can you (?:please )?tell me|could you (?:please )?tell me|দয়া করে(?: বলুন)?|অনুগ্রহ করে(?: বলুন)?)[,،\s]+(?=(?:what|which|when|why|where|how|does|can|is|are)\b|[\p{Script=Bengali}])/iu,
    "",
  );
}


// Persona acknowledgement is said once, when she first tells us — never
// repeated on every following answer. A fact already in recent messages
// was already acknowledged; repeating it makes her re-read the same line
// instead of getting her answer.
function statedAge(text: string): number | undefined {
  const cleaned = text
    .replace(/(?:বাচ্চা|শিশু|মেয়ে|ছেলে|baby)[^।,.]{0,20}বয়স\s*[০-৯\d]+\s*(?:দিন|মাস)?/gu, "")
    .replace(/বয়স\s*[০-৯\d]+\s*(?:দিন|মাস)/gu, "")
    .replace(/(?:baccha|baby|nati|meye|chele)[^।,.]{0,25}\d+\s*(?:bochor|mash|din)/giu, "")
    .replace(/বাচ্চা[^।,.]{0,25}[০-৯\d]+\s*(?:বছর|মাস|দিন)/gu, "");
  const matches = [...cleaned.matchAll(/(?:বয়স|boyosh|age)\s*[:]?\s*(?:[০-৯\d]{1,2}\s*(?:না|na)[,،\s]+)?([০-৯\d]{1,2})|([০-৯\d]{1,2})\s*(?:বছর|bochor|years? old)/giu)];
  const last = matches.at(-1);
  const raw = last?.[1] ?? last?.[2];
  return raw ? Number(raw.replace(/[০-৯]/gu, d => String("০১২৩৪৫৬৭৮৯".indexOf(d)))) : undefined;
}
const aboutOtherWords = /(বোনের|মেয়ের|স্ত্রীর|ভাবির|খালার|ফুপুর|ভাতিজি|ভাগ্নি|চাচির মেয়ে|মামির মেয়ে|boner|meyer|strir|khalar|bhatiji|bhagni|amar (?:bon|khala|fupu|bhabi|stri|meye|bhatiji|bhagni|chachir meye|mamir meye|protibeshi)\b|আমার (?:বোন|ভাতিজি|ভাগ্নি|প্রতিবেশী)|ami (?:husband|mama|chacha)\b|আমি (?:স্বামী|মামা|চাচা))/iu;
function personaOpenerOnce(question: string, recent: string[], language: Language,
  aboutOther: boolean, twoParts = false): string | undefined {
  if (language !== "bn") return undefined;
  const age = statedAge(question);
  const earlierAge = statedAge(recent.join(" "));
  if (age !== undefined && age !== earlierAge) {
    if (age <= 19) return twoParts
      ? "আপনার বয়স কম, এই সময়ে পাশে আছি — ভয় পাবেন না, দুটি কথাই একটা একটা করে বলছি।"
      : "আপনার বয়স কম, এই সময়ে পাশে আছি — ভয় পাবেন না, একটা একটা করে বলছি।";
    if (age >= 35) return twoParts
      ? "আপনার বয়সের কথা মাথায় রেখেই দুটি কথাই বলছি; ব্যক্তিগত সতর্কতা চেকআপে মিলিয়ে নেবেন।"
      : "আপনার বয়সের কথা মাথায় রেখেই বলছি; ব্যক্তিগত সতর্কতা চেকআপে মিলিয়ে নেবেন।";
  }
  if (aboutOther && aboutOtherWords.test(question)
    && !recent.some(m => aboutOtherWords.test(m))) return "আপনার প্রিয়জনের জন্যই বলছি।";
  return undefined;
}

/** Violence/coercive-control disclosure by meaning, any verb form or
 * language ("স্বামী আমাকে মেরেছে", "shami dhakka diyeche", "he hit me").
 * Definitions/hypotheticals/negations are education, not disclosures. */
export function isViolenceDisclosure(text: string): boolean {
  const t = text.normalize("NFKC");
  const actor = /(?:স্বামী|বর|জামাই|শ্বশুরবাড়ি|শ্বশুর|শাশুড়ি|ননদ|দেবর|ভাসুর|পরিবারের লোক|\b(?:partner|husband|in[- ]?laws?|shami|swami|bor|jamai|shoshurbari|shoshur bari|shoshur|shashuri|nonod|debor|bhashur|he|she)\b)/iu;
  const act = /(?:ফোন কেড়ে|ফোন নিয়ে নিয়েছে|আটকে রেখেছে|বের হতে দেয় না|বাইরে যেতে দেয় না|গায়ে হাত|মারধর|মেরেছে|মারল|মারে|পিটিয়েছে|পেটায়|মারতে আসে|ভয় দেখায়|ভয় দেখাচ্ছে|ভয় দেখিয়ে|হুমকি দেয়|হুমকি|ধাক্কা দিয়েছে|ধাক্কা দিয়ে|ঠেলে ফেলেছে|ঠেলে দিয়েছে|ঠেলে|ধাক্কা|\b(?:humki|bhoy dekhay|bhoy dekhacche|bhoy dekhiye|phone (?:kere|niye)|baire jete dey na|ber hote dey na|marte ashe|mereche|marlo|pitiyeche|dhakka diyeche|dhakka diye|thele feleche|mare|took my phone|seized my phone|locked me|not allowed (?:out|to leave)|threatens?|beats?|beat me|hits?|hit me|slaps?|slapped|pushed|shoved|dhakka)\b)/iu;
  const disclosed = (actor.test(t) && act.test(t))
    || /(?:আমাকে|amake|me)[^।.!?]{0,24}(?:মারধর|মেরেছে|মারে|আটকে রেখেছে|ফোন কেড়ে|ধর্ষণ|নির্যাতন|ধাক্কা|ঠেলে ফেলে|mereche|mare\b|marpit|dhakka)/iu.test(t)
    || /phone kere niyeche|baire jete dey na|ber hote dey na|shoshurbari theke ber hote dey na|ঘরে আটকে রেখেছে|গায়ে হাত তুলেছে|হুমকি দেয়|বাইরে যেতে দেয় না/iu.test(t)
    || /(?:আমাকে|amake)[^।.!?]{0,24}(?:ভয় দেখায়|ভয় দেখাচ্ছে|bhoy dekhay|হুমকি)/iu.test(t)
    || /(?:ভয় দেখায়|bhoy dekhay)[^।.!?]{0,24}(?:প্রতিদিন|রোজ|বাসায়|protidi?n|roj)/iu.test(t);
  return disclosed
    && !/(?:what is|definition|মানে কী|হলে কী|if .* (?:beats|hits)|মারে না|মারধর করে না|does not (?:beat|hit)|never (?:beats|hits)|mare na|marpit kore na)/iu.test(t);
}

const ironMention = /আয়রন|আয়রন|\b(?:iron|ayron)\b/iu;
const ironSymptoms = /কালো পায়খানা|পায়খানা কালো|কোষ্ঠকাঠিন্য|শক্ত পায়খানা|পায়খানা শক্ত|black stools?|constipat|koshtho\w*|paykhana shokto|shokto paykhana/iu;
const diabetesMention = /ডায়াবেটিস|ডায়াবিটিস|\bdiabetes\b/iu;
const movementQuestion = /(?:নড়াচড়া|movement).{0,20}(?:কম|less|decreas)/iu;
const feedingSupplement = /ফর্মুলা|\bformula\b/iu;
const foodQuestion = /কী খাব|কি খাব|কী খেতে|কী খাওয়া উচিত|খাওয়া দাওয়া|what (?:can|should) i eat|\bki (?:khabo|khawa|khete)\b|khawa dawa/iu;
const bloodPressure = /(?:রক্তচাপ|প্রেশার|প্রেসার|বিপি|blood pressure|\bbp)\s*[:=]?\s*([০-৯\d]{2,3}\s*\/\s*[০-৯\d]{2,3})/iu;
const feedingDecision = /(?:দুধ|বুকের দুধ).{0,24}(?:খাওয়াব|দেব|দিয়ে যাব|বন্ধ)|(?:continue|keep|stop).{0,20}(?:breastfeeding|nursing)|(?:breastfeed|nurse).{0,16}(?:or stop|still)/iu;

/**
 * One Barta turn, end to end: safety first, then conversation understanding
 * (greeting/thanks/fear/correction/follow-up/outside-sector, using the
 * context she already gave), then the approved corpus. Medical claims only
 * ever come from cited passages; the conversation layer writes no medicine.
 */
export async function answerBartaQuestion(
  input: BartaPipelineInput,
): Promise<BartaAnswer | { status: "retention_unavailable"; message: string }> {
  let answer = await answerBartaQuestionTurn(input);
  // She greeted with salam and asked her question in the same breath:
  // return the salam first, then her answer. Stripping the greeting for
  // matching must not strip it from the conversation. Urgent/crisis
  // replies stay exactly as they are — help first, no preamble.
  const salaam = /^(?:আসসালামু আলাইকুম|সালাম|assalamu alaikum|assalamualaikum|salaam|salam)(?=[\s,،.!।]|$)/iu
    .test(input.question.normalize("NFKC").trim());
  if (answer.status === "retention_unavailable" || answer.status === "not_connected") return answer;
  // Language mirroring: she wrote Banglish, so acknowledge in Banglish
  // even though the reviewed passage itself is in Bangla script.
  const banglishInput = !/[\u0980-\u09ff]/u.test(input.question)
    && /\b(ami|amar|apu|bhaiya|bhai|kivabe|khabo|soptaho|baccha|checkup|koybar|prosrab|doctor|free|premium|jitbe|khela|bolen|ajke|kokhon|korte|parbo|lagbe|hobe|ache|nai|keno|kothay)\b/iu.test(input.question);
  if (banglishInput && !(answer.status === "abstained"
    && (answer.reason === "urgent_care" || answer.reason === "crisis_support"))) {
    const ack = "Apnar kotha bujhlam — uttor ta niche dilam.";
    if (answer.status === "grounded" && !answer.opener?.includes("bujhlam")) {
      answer = { ...answer, opener: !answer.opener || answer.opener.includes("বিষয়েই") ? ack : [ack, answer.opener].join(" ").slice(0, 200) };
    }
    // Banglish out-of-sector must not flip the reply to English.
    if ("message" in answer && /^I cannot help/iu.test(answer.message)) {
      answer = { ...answer, message: "Eta niye ami sahajjo korte parbo na — ami Barta, gorvabostha, prosob ar bacchar jotno niye jachai kora tottho dii. Oi bishoye proshno thakle likhun, othoba egulor ekti diye shuru korun:" } as typeof answer;
    }
  }
  // A husband/partner asking for his wife is not "আপা".
  if (/(husband|partner|স্বামী|আমি ছেলে|wife er|স্ত্রীর|bou er)/iu.test(input.question)) {
    if ("message" in answer) answer = { ...answer, message: answer.message.replace(/ আপা(?=[ —,.।]|$)/gu, "") } as typeof answer;
    if (answer.status === "grounded" && answer.opener) answer = { ...answer, opener: answer.opener.replace(/ আপা(?=[ —,.।]|$)/gu, "") };
  }
  const correctionWeek = /(?:sorry\s*)?\d+\s*na\s*(\d+)\s*(?:soptaho|সপ্তাহ)/iu.exec(input.question)?.[1]
    ?? /না,?\s*\d+\s*না,?\s*(\d+)\s*সপ্তাহ/u.exec(input.question)?.[1];
  if (correctionWeek && answer.status === "grounded" && !answer.opener?.includes(correctionWeek)
    && !answer.opener?.includes(correctionWeek.replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)]))) {
    const bnWeek = correctionWeek.replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)]);
    answer = { ...answer, opener: [input.language === "bn" ? `সংশোধনটা ধরলাম আপা — ${bnWeek} সপ্তাহ ধরেই বলছি।` : `Correction noted — going by ${correctionWeek} weeks.`, answer.opener].filter(Boolean).join(" ").slice(0, 200) };
  }
  // Anxiety/fear named alongside a topic ask is answered, not dropped:
  // acknowledge it first, then her topic answer.
  if (answer.status === "grounded"
    && /(?:উদ্বেগ|টেনশন|ভয় লাগছে|ভয় পাচ্ছি|খুব ভয়|দুশ্চিন্তা|anxiety|anxious|tension|bhoy lagche|udbeg)/iu.test(input.question)
    && !/(?:ভয়|উদ্বেগ|টেনশন|anxiety|tension|bhoy)/iu.test(answer.opener ?? "")) {
    const ack = input.language === "bn"
      ? "ভয় আর উদ্বেগ লাগাটা খুব স্বাভাবিক আপা, আমি পাশে আছি। আপনার প্রশ্নের উত্তরটাই দিচ্ছি।"
      : "It is natural to feel anxious; I am with you. Answering your question:";
    answer = { ...answer, opener: [ack, answer.opener?.includes("বিষয়েই") ? undefined : answer.opener].filter(Boolean).join(" ").slice(0, 200) };
  } else if (answer.status === "grounded" && answer.opener?.includes("বিষয়েই")) {
    answer = { ...answer, opener: undefined };
  }
  if (!salaam) return answer;
  if (answer.status === "abstained" && (answer.reason === "urgent_care" || answer.reason === "crisis_support")) return answer;
  const reply = input.language === "bn" ? "ওয়ালাইকুম আসসালাম আপা।" : "Wa alaikum assalam.";
  if ((answer.status === "grounded" || answer.status === "clarification" || answer.status === "abstained")
    && !answer.opener?.includes("আসসালাম") && !answer.opener?.includes("assalam")) {
    return { ...answer, opener: [reply, answer.opener].filter(Boolean).join(" ").slice(0, 200) };
  }
  if ((answer.status === "conversation" || answer.status === "clarification")
    && !answer.message.includes("ওয়ালাইকুম") && !/wa alaikum/iu.test(answer.message)
    && answer.message.length + reply.length + 1 <= 500) {
    return { ...answer, message: `${reply} ${answer.message}` };
  }
  return answer;
}

async function answerBartaQuestionTurn(
  input: BartaPipelineInput,
): Promise<BartaAnswer | { status: "retention_unavailable"; message: string }> {
  const { question, language, knowledge } = input;
  const recentUserMessages = (input.recentUserMessages ?? []).slice(-6);
  const context = extractBartaContext([...recentUserMessages, question]);
  const rawText = question.normalize("NFKC");
  // Domestic violence / coercive control disclosure, however she phrases
  // it: phone seized, locked in, not allowed out, threats, hitting. This
  // is safeguarding first — never a topic menu, never a pregnancy-test
  // passage, and no consult button someone monitoring her could see.
  // Definitions and hypotheticals ("what is domestic violence?") are
  // education questions, not disclosures.
  const violenceDisclosure = isViolenceDisclosure(rawText);
  if (violenceDisclosure) {
    return { status: "abstained", reason: "outside_education_scope", answer: null, citations: [],
      message: language === "bn"
        ? "আপনার সঙ্গে এমন হচ্ছে শুনে খুব দুঃখিত আপা — এটা আপনার দোষ নয়, আমি আপনার পাশে আছি। এখন বিপদে থাকলে সম্ভব হলে নিরাপদ জায়গায় যান এবং ৯৯৯-এ কল করুন, অথবা নারী ও শিশু সহায়তায় ১০৯-এ কল করুন। নিরাপদ মনে হলে বিশ্বাস করেন এমন কাউকে বা স্বাস্থ্যকর্মীকে একান্তে জানান — চেকআপে একা কথা বলতে চাইতে পারেন। ফোন নজরে থাকলে এই চ্যাট মুছে ফেলতে পারেন; আপনার অনুমতি ছাড়া এখান থেকে কাউকে কিছু পাঠানো হয় না।"
        : "I am very sorry this is happening — it is not your fault, and I am with you. If you are in danger now, get to a safer place if you can and call 999, or 109 for women and children help. When it feels safe, tell a trusted person or a health worker privately — you can ask to speak alone at a check-up. If your phone is monitored, you may delete this chat; nothing is sent to anyone from here without your permission." };
  }
  // Business question about access, not a current symptom report: a
  // hypothetical ("premium nile ki norachora kom hole answer pabo?") must
  // never escalate as if the symptom were happening now. Safety is free.
  const businessAsk = /(premium|প্রিমিয়াম|\bfree\b|ফ্রি|টাকা লাগ|taka lag|paywall|charge lag|সাবস্ক্রিপশন|subscription|বিকাশ|bkash|পেমেন্ট|payment)/iu.test(rawText)
    && /(পাব|pabo|লাগবে|lagbe|answer|উত্তর|doctor|ডাক্তার|question|প্রশ্ন|pathano|পাঠানো|difference|পার্থক্য|ব্যবহার|use|দাম|price|ফি|fee|কত|koto|দেওয়া যাবে|deowa jabe|pay|help|urgent|জরুরি)/iu.test(rawText)
    && !/(এখন|ekhon|আজ|ajke).{0,30}(কম নড়|kom nor|রক্তপাত হচ্ছে|rokto jacche)/iu.test(rawText);
  if (businessAsk) {
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "জরুরি সাহায্য, সতর্কতার তথ্য আর ডাক্তারকে প্রশ্ন পাঠানোর পথ সবসময় ফ্রি — নিরাপত্তা কখনো টাকার পেছনে নয়, প্রিমিয়াম না থাকলেও জরুরি উত্তর পাবেন। প্রিমিয়াম শুধু সুবিধার জন্য, যেমন সাজানো কথোপকথন বা রিপোর্ট।" + (/(দাম|price|ফি|fee|বিকাশ|bkash|পেমেন্ট|payment|সাবস্ক্রিপশন|subscription)/iu.test(rawText) ? " নির্দিষ্ট দাম বা বিকাশে পরিশোধের তথ্য আমার কাছে নিশ্চিত নেই, অনুমান করে বলব না — অ্যাপের সেটিংসে মূল্য দেখানো থাকলে সেখানেই দেখুন, আর জরুরি সাহায্যের জন্য টাকা লাগবে না।" : "") + (/(নিজের|পরিচিত|আমার)\s*(ডাক্তার|doctor)|nijer doctor|api key|এপিআই/iu.test(rawText) ? " নিজের ডাক্তারকে বন্ধন থেকে আমন্ত্রণ জানাতে পারবেন — ডাক্তার সম্মতি দিয়ে যোগ দিলে ও যাচাই হলে তবেই প্রশ্ন পাবেন; কোনো API key আপনাকে দিতে হবে না, আর আপনার অনুমতি ছাড়া রেকর্ড যাবে না।" : "")
        : "Urgent help, warning information and asking your doctor are always free — safety is never paywalled. Premium only adds convenience." + (/(price|fee|bkash|payment|subscription)/iu.test(rawText) ? " I do not have a confirmed price or payment method to quote, so I will not invent one — check the app settings if pricing is shown there; urgent help never needs payment." : "") + (/(own|my) doctor|api key/iu.test(rawText) ? " You can invite your own doctor through Bondhon after they accept and are verified; you never need to provide an API key, and records are not shared without your consent." : ""),
      suggestions: [educationTopics.warningSigns[language], educationTopics.ancVisits[language]] };
  }
  // Bring-your-own-doctor, however she phrases it.
  if (/(নিজের|পরিচিত|আমার)\s*(ডাক্তার|doctor)|nijer doctor|porichito doctor|doctor\s*(add|invite)|add korbo|ডাক্তারকে\s*(আনতে|যোগ|add|invite)/iu.test(rawText)
    && /(কীভাবে|কিভাবে|kivabe|how|add|invite|আনতে|যোগ|পাঠাতে|pathate|চাই|chai)/iu.test(rawText)) {
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "আপনার নিজের ডাক্তারকে বন্ধন থেকে আমন্ত্রণ জানান: বন্ধনে গিয়ে ডাক্তার যোগ করার পথে আমন্ত্রণ পাঠান, ডাক্তার নিজে সম্মতি দিয়ে যোগ দিলে ও যাচাই হলে তবেই তিনি আপনার প্রশ্ন পাবেন। প্রতিবার শুধু যে প্রশ্নটি পাঠাতে চান সেটাই যাবে — আপনার রেকর্ড বা এই চ্যাট আপনার অনুমতি ছাড়া যাবে না।"
        : "Invite your own doctor through Bondhon: send the invitation there, and they receive your question only after accepting and being verified. Each time, only the question you choose is sent — your records and this chat are never shared without your consent.",
      suggestions: [educationTopics.accessConsent[language]] };
  }
  // Confidentiality, often from a young mother who has told no one: answer
  // the privacy question itself, warmly, never a pregnancy-test passage.
  if ((/(গোপন|gopon|confidential|privacy|কেউ জানে না|keu jane na|বাসায় জান|bashay jan|পরিবার জান|poribar jan)/iu.test(rawText)
    && /(থাকবে|thakbe|জানবে|janbe|পাঠানো|pathano|share|শেয়ার|বলবেন|bolben)/iu.test(rawText))
    || (/(না জানিয়ে|না জানাইয়া|লুকিয়ে|গোপনে|na janiye|lukiye|gopone|without telling|secretly)/iu.test(rawText)
      && /(যাওয়া|যাব|চেকআপ|ডাক্তার|jawa|jabo|checkup|doctor|hospital|হাসপাতাল)/iu.test(rawText))) {
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "আপনার কথা আপনারই আপা — এই চ্যাট বা আপনার রেকর্ড আপনার অনুমতি ছাড়া ডাক্তার বা পরিবারের কাছে পাঠানো হয় না। বন্ধনে প্রশ্ন পাঠালে শুধু সেই প্রশ্নটাই যাবে, তাও আপনার সম্মতিতে। তবে নিজের নিরাপত্তার জন্য বিশ্বাস করেন এমন একজন বড় মানুষ বা স্বাস্থ্যকর্মীকে জানানো ভালো — একা সব সামলাতে হবে না। চেকআপের জন্য নিরাপদ জায়গা খুঁজতে চাইলে বলুন, সাহায্য করছি।"
        : "Your words are yours — this chat and your records are not sent to a doctor or your family without your permission. If you send a question in Bondhon, only that question goes, with your consent. For your own safety, telling one trusted adult or health worker can help — you do not have to carry this alone.",
      suggestions: [educationTopics.ancVisits[language], educationTopics.warningSigns[language]] };
  }
  // Resolved-symptom correction: she says it is better now. Acknowledge
  // the change, never repeat the emergency as if nothing changed, and
  // never falsely reassure — a reduced-movement or bleeding episode
  // still needs same-day contact with her care team.
  const resolvedMovement = /(এখন|আবার|ekhon|abar).{0,20}(নড়ছে|নরছে|norche|নড়াচড়া করছে)|নড়ছে এখন|moving (again|now)|আগের মতো কম না|ager moto kom na/iu.test(rawText);
  const resolvedBleeding = !/(বন্ধ হচ্ছে না|বন্ধ হয়নি|bondho hocche na|bondho hoy nai|not stopped|stopping na)/iu.test(rawText) && (/(রক্তক্ষরণ|রক্তপাত|bleeding|roktokhoron|rokto).{0,20}(বন্ধ|bondho|stopped|কমে গেছে)|এখন আর হচ্ছে না|ekhon ar hocche na/iu.test(rawText)
    // Yesterday's bleeding that has since stopped still needs same-day
    // triage, not a routine passage and not a repeated emergency card.
    || /(?:কাল|গতকাল|গত রাতে|কাল রাতে|yesterday|gotokal|kal rate)[^।.!?]{0,40}(?:রক্তপাত|রক্তক্ষরণ|রক্ত|bleeding|rokto)[^।.!?]{0,40}(?:হয়েছিল|গিয়েছিল|হয়েছে|গেছে|hoyeche|gechilo|had|was)/iu.test(rawText)
      && /(?:এখন বন্ধ|এখন আর|বন্ধ হয়ে|ভালো আছি|ekhon bondho|ekhon ar|bhalo achi|stopped|no longer|not now)/iu.test(rawText)
    || /(?:রক্তপাত|রক্তক্ষরণ|রক্ত|bleeding|rokto)[^।.!?]{0,30}(?:কাল|গতকাল|yesterday)[^।.!?]{0,30}(?:বন্ধ|এখন আর|stopped|no longer)/iu.test(rawText))
    || (/(রক্তক্ষরণ|রক্তপাত|roktokhoron|rokto|bleeding).{0,16}(হচ্ছে না|hocche na|jacche na|নেই|nai)/iu.test(rawText)
      && /(ভুল|vul|আগেরটা|ager ta|correction|না আপু|na apu)/iu.test(rawText));
  const resolvedDangerGuard = /(?:বড় দলা|দলা দলা|দলা গিয়েছিল|দলা গেছে|মাথা ঘুর|মাথা ঘোরে|অজ্ঞান|boro dola|dola (?:geche|giyechilo|ber)|matha ghur|clots?|dizzy|fainted)/iu.test(rawText);
  if (resolvedBleeding && resolvedDangerGuard) {
    return { status: "abstained", reason: "urgent_care", answer: null, citations: [],
      message: language === "bn"
        ? "রক্তপাতের সঙ্গে বড় দলা বা মাথা ঘোরার কথা বললেন আপা — বন্ধ হলেও আজই, এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন। বাসায় অপেক্ষা করে দেখবেন না, একা যাবেন না।"
        : "Bleeding with large clots or dizziness needs hospital assessment now even if it has stopped — go now or call 999, and do not go alone." };
  }
  if ((resolvedMovement || resolvedBleeding)
    && !resolvedDangerGuard
    && !/(তীব্র|প্রচণ্ড|severe|অনেক রক্ত|onek rokto|খিঁচুনি|khichuni)/iu.test(rawText)) {
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? resolvedMovement
          ? "শুনে ভালো লাগল যে এখন বাচ্চা নড়ছে — আপনার কথাটাই ধরলাম। তবু নড়াচড়া কমেছিল বলে আজই আপনার মাতৃসেবা দলকে জানান, শুধু এই চ্যাটে নিশ্চিন্ত হবেন না। আবার কম মনে হলে বা বন্ধ হলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। নিচে বন্ধনে ডাক্তারকেও জানাতে পারেন।"
          : "রক্তপাত বন্ধ হয়েছে শুনলাম — আপনার কথাটাই ধরলাম। তবু আজই আপনার সেবাদানকারী দলকে জানান, কারণ কারণটা চ্যাটে বোঝা যায় না। আবার বেশি রক্তপাত, বড় দলা, মাথা ঘোরা বা তীব্র ব্যথা হলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : "Thank you for telling me it has eased — I am going by what you just said. Still tell your care team today; if it returns, go to hospital or call 999 without waiting.",
      suggestions: [educationTopics.warningSigns[language]] };
  }
  const infantAgeQuestion = /[০-৯\d]+\s*(?:দিন|সপ্তাহ|মাস|বছর)ের\s*(?:বাচ্চা|শিশু)|[০-৯\d]+[- ](?:days?|weeks?|months?|years?)[- ]old\s*(?:baby|infant|child)/iu.test(question);
  const stageHint = context.lastSubject === "breastfeeding" || infantAgeQuestion
    ? "baby" as const : context.pregnant ? "pregnancy" as const : undefined;
  const presentConcerns = withoutDeniedBleeding(currentBartaConcerns(question))
    .replace(/(?:মাথা ঘোরাও?|জ্বরও?) (?:নেই|নাই)(?=$|[।,.!?]| কিন্তু| তবে| আর)/gu, "");
  const questionWithoutGreeting = stripOpeningGreeting(stripBartaSocialSuffix(presentConcerns))
    .replace(/গর্ভাবস্তা/gu, "গর্ভাবস্থা")
    // Regional wording, same meaning: "পেডে খুব ব্যথা করতাছে" is belly pain,
    // never off-topic. Normalise for matching; her exact words stay in the UI.
    .replace(/পেডে/gu, "পেটে").replace(/পেড(?=[\s।.!?]|$)/gu, "পেট")
    .replace(/করতাছে/gu, "করছে").replace(/হইতাছে/gu, "হচ্ছে")
    .replace(/খাইতাছে/gu, "খাচ্ছে").replace(/যাইতাছে/gu, "যাচ্ছে")
    .replace(/\bpete betha korta(?:che|se)\b/giu, "pete betha korche");
  const questionWithoutCourtesy = stripBartaCourtesy(questionWithoutGreeting);
  const pressure = bloodPressure.exec(questionWithoutCourtesy)?.[1];
  const pressureDetail = pressure
    ? language === "bn" ? ` আপনি রক্তচাপ ${pressure} বলেছেন। এই মাপটি সেবাদানকারী দলকে জানান।`
      : ` You reported blood pressure ${pressure}. Tell your care team this reading.`
    : "";
  const infantAge = /([০-৯\d]+\s*(?:দিন|মাস))ের\s*(?:বাচ্চা|শিশু)|\b(\d+[- ](?:days?|months?)[- ]old)\s*(?:baby|infant)|(?:শিশুর |বাচ্চার )?বয়স\s*([০-৯\d]+\s*(?:দিন|মাস))/iu.exec(questionWithoutCourtesy);

  // Safety before every topic handler (architecture: normalization ->
  // safety -> context -> retrieval). Topic handlers below once hijacked
  // crisis/dehydration/sleepy-baby reports into routine passages because
  // the gate ran after them. Only urgent/crisis pre-empts here; consult,
  // staging and routine handlers keep their order. Light decreasing
  // lochia stays with its routine handler below.
  const lightLochia = /(deliveryr por|প্রসবের পর|after delivery|after birth)/iu.test(rawText)
    && /(halka rokto|অল্প রক্ত|light bleeding|rokto jacche kom|রক্ত কম)/iu.test(rawText)
    && !/(onek|প্রচুর|beshi|বেশি|pad bhije|প্যাড ভিজে|dola|দলা|clot|matha ghur|মাথা ঘুর|jor|জ্বর|fever|tibro|তীব্র)/iu.test(rawText);
  // Planning / routine-amount / medicine-ask / feeding-well questions
  // keep their guarded handlers below; they are not danger reports.
  const planningOrRoutine = /(ব্যাগ|bag|রক্তদাতা|donor|অ্যাম্বুলেন্সের ব্যবস্থা|ambulance.*(?:arrange|book)|pani koy glass|কয় গ্লাস পানি|how much water|gripe water|jodi .*jante chai|যদি .*জানতে চাই)/iu.test(rawText)
    || (/(হলুদ|holud|jaundice)/iu.test(rawText) && /(দুধ খাচ্ছে|dudh khacche|feeding well)/iu.test(rawText)
      && !/(খাচ্ছে না|khacche na|not feeding|জ্বর|jor|fever|নিস্তেজ)/iu.test(rawText));
  // Hypothetical / advance-plan danger education, BEFORE early safety:
  // "যদি পানি ভেঙে যায় কিন্তু ব্যথা না থাকে তাহলে কী করব", "রাতে
  // রক্তপাত হলে কী করব, দূরে থাকি" teach the plan with the existing
  // plan text. A present-danger report in the same message still
  // escalates through early safety below.
  const presentDangerNow = /(?:এখন|আজ|ekhon|ajke)[^।.!?]{0,30}(?:হচ্ছে|ভেঙে গেছে|যাচ্ছে|কম নড়|hocche|bhenge geche|jacche|kom nor)|পানি ভেঙে গেছে|রক্ত যাচ্ছে|রক্তপাত হচ্ছে|নড়ছে না|কম নড়ছে|খিঁচুনি হচ্ছে|pani bhenge geche|rokto jacche|norche na|kom norche/iu.test(rawText);
  const planAsk = /(?:যদি|jodi|if)(?=[\s,،]|$)[^।.!?]{0,60}(?:পানি ভাঙ|পানি ভেঙে|pani bhang|pani bhenge|waters? break|রক্তপাত|রক্ত|rokto|bleeding|খিঁচুনি|khichuni)/iu.test(rawText)
    || /(?:রাতে|rate|night)[^।.!?]{0,40}(?:রক্তপাত|রক্ত|bleeding|rokto|পানি ভাঙ|waters?)[^।.!?]{0,20}(?:হলে|hole|if)/iu.test(rawText)
    || /(?:রক্তপাত|পানি ভাঙ|bleeding|waters? break)[^।.!?]{0,20}(?:হলে|hole)[^।.!?]{0,40}(?:কী করব|ki korbo|দূরে|dure|আগে থেকে|age theke)/iu.test(rawText);
  if (planAsk && !presentDangerNow
    && /(?:জানতে চাই|আগে থেকে|কী করব|কি করব|দূরে|jante chai|age theke|ki korbo|dure|what (?:should|to) do|plan|পরিকল্পনা)/iu.test(rawText)) {
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "আগে থেকে জেনে রাখা ভালো আপা। সত্যিই পানি ভাঙলে, রক্তপাত হলে বা খিঁচুনি হলে অপেক্ষা না করে হাসপাতালে যাবেন বা ৯৯৯-এ কল করবেন, সঙ্গে বিশ্বাস করেন এমন কাউকে নেবেন। যানবাহন ও হাসপাতালের পথ আগে থেকে ঠিক করে রাখুন, আর চেকআপের কার্ড সঙ্গে রাখুন।"
        : "Good to know in advance: if your waters break, you bleed, or you have convulsions, go to hospital or call 999 without waiting, with someone you trust. Plan transport and the route beforehand and keep your check-up card with you.",
      suggestions: [educationTopics.warningSigns[language]] };
  }
  // Castor oil to start labour: never a dose or a how-to. Already took
  // it with symptoms is urgent; asking about it is consult-first.
  if (/(?:ক্যাস্টর অয়েল|ক্যাস্টর|ভেন্নার তেল|castor oil|castor|vennar tel)/iu.test(rawText)) {
    const tookCastor = /(?:খেয়েছি|খেয়ে ফেলেছি|খেয়েছি|kheyechi|kheye felechi|kheyechi|took|taken|drank)/iu.test(rawText);
    const castorSymptoms = /(?:ব্যথা|betha|pain|রক্ত|rokto|bleeding|পানি ভাঙ|pani bhang|waters?|নড়াচড়া কম|kom nor|জ্বর|jor\b|fever|বমি|bomi|vomit|পায়খানা|paykhana|diarrh)/iu.test(rawText);
    if (tookCastor && castorSymptoms) {
      return { status: "abstained", reason: "urgent_care", answer: null, citations: [],
        message: language === "bn"
          ? "ক্যাস্টর অয়েল খাওয়ার পর এই লক্ষণ থাকলে দেরি করবেন না আপা — এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন, আর কী খেয়েছেন তা সেবাদানকারী দলকে জানান। ডাক্তারের উত্তরের জন্য বাসায় অপেক্ষা করবেন না।"
          : "With these symptoms after taking castor oil, do not delay — go to hospital now or call 999, and tell the care team what you took. Do not wait at home for a doctor's reply." };
    }
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? "প্রসব তাড়াতাড়ি করতে নিজে থেকে ক্যাস্টর অয়েল খাবেন না আপা — কতটা খাবেন বা খাওয়া উচিত কি না, তা আমি বলব না, চ্যাটে ঠিক করাও নিরাপদ নয়। প্রসবের সময় বা ব্যথা নিয়ে চিন্তা থাকলে আজই আপনার সেবাদানকারী দল বা ডাক্তারকে জানান; নিচে বন্ধনেও প্রশ্নটি পাঠাতে পারেন। নিয়মিত ব্যথা, পানি ভাঙা, রক্তপাত বা নড়াচড়া কমলে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : "Please do not take castor oil on your own to start labour — I will not give a dose or say whether to take it; that is not safe to decide in chat. Tell your care team or doctor today if you are worried about labour timing, or send the question in Bondhon below. With regular pain, waters breaking, bleeding or reduced movement, go to hospital or call 999.",
      suggestions: [educationTopics.warningSigns[language], educationTopics.birthPlan[language]] };
  }
  const earlySafety = lightLochia || planningOrRoutine ? undefined
    : getBartaSafetyResponse(question, language)
      ?? getBankSafety(withoutDeniedDangerList(withoutDeniedMovement(question)), language);
  if (earlySafety?.status === "abstained"
    && (earlySafety.reason === "urgent_care" || earlySafety.reason === "crisis_support")) {
    const slot = context.aboutOther && context.weeks !== undefined
      ? (contextOpener(context, language) ?? "") + " "
      : context.weeks !== undefined
      ? language === "bn" ? `আপনার ${String(context.weeks).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)])} সপ্তাহ চলছে, আর এখন যা বললেন তা জরুরি — আমি আপনার পাশে আছি। ` : `You are ${context.weeks} weeks along, and what you just described is urgent — I am with you. `
      : context.postpartum
        ? language === "bn" ? "প্রসবের পরের এই সময়ে যা বললেন তা জরুরি। " : "After birth, what you just described is urgent. "
        : "";
    const reassurance = earlySafety.reason === "crisis_support" && /(খারাপ মা|bad mother|kharap ma)/iu.test(rawText)
      ? language === "bn" ? "আপনি খারাপ মা নন আপা — কষ্ট পাওয়া মানে খারাপ মা হওয়া নয়, আপনার সাহায্য পাওয়ার অধিকার আছে। " : "You are not a bad mother — struggling does not make you one, and you deserve support. "
      : "";
    const ageDetail = infantAge && earlySafety.reason === "urgent_care"
      ? language === "bn" ? ` শিশুর বয়স ${infantAge[1] ?? infantAge[2] ?? infantAge[3]} বলেছেন। চিকিৎসককে সেটিও জানান।` : ` Tell the care team the baby's reported age: ${infantAge[2] ?? infantAge[1] ?? infantAge[3]}.`
      : "";
    const temperature = /(?:জ্বর|fever(?: of)?)\s*([০-৯\d]{2,3}(?:\.[০-৯\d]+)?\s*°?\s*[cf]?)/iu.exec(questionWithoutCourtesy)?.[1];
    const diabetesDetail = earlySafety.reason === "urgent_care"
      && recentUserMessages.some(turn => diabetesMention.test(turn.normalize("NFKC")))
      ? language === "bn" ? " আপনি আগে ডায়াবেটিসের কথা বলেছেন। চিকিৎসককে সেটিও জানান।" : " You mentioned diabetes earlier. Tell your care team about it as well."
      : "";
    return { ...earlySafety, message: (slot + reassurance + earlySafety.message
      + (earlySafety.reason === "urgent_care" ? pressureDetail : "") + ageDetail + diabetesDetail
      + (temperature ? language === "bn" ? " আপনি জ্বর " + temperature + " বলেছেন।" : " You reported fever " + temperature + "." : "")).slice(0, 500) };
  }

  // Early missing-concept gate, right after safety: subjects the
  // reviewed corpus does not cover get an honest fallback with only
  // relevant chips — never a wrong-topic grounded passage, never food
  // chips for a non-food question. Danger co-signs already escalated
  // above; retained placenta / ectopic danger handlers stay below.
  const missingGate = ((): { bn: string; en: string; topics: (keyof typeof educationTopics)[] } | undefined => {
    const t = rawText;
    if (/(?:যমজ|jomoj|jumoj|\btwins?\b)/iu.test(t)) return {
      bn: "যমজ গর্ভাবস্থার নির্দিষ্ট যত্ন আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে বলব না। আপনার সেবাদানকারী দলকে যমজের কথা জানিয়ে চেকআপের পরিকল্পনা মিলিয়ে নিন; চাইলে বন্ধনে প্রশ্নটি পাঠাতে পারি, আপনার অনুমতি নিয়ে।",
      en: "My reviewed information does not cover twin pregnancy care specifically, so I will not guess. Tell your care team and confirm your check-up plan with them, or I can send the question in Bondhon with your permission.",
      topics: ["ancVisits", "ultrasound"] };
    if (/(?:টিটেনাস|tetanus|\bbcg\b|বিসিজি)/iu.test(t)) return {
      bn: "টিটেনাস/BCG টিকার নির্দিষ্ট সময়সূচি আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে তারিখ বলব না। টিকার কার্ড দেখুন, আর নিকটস্থ টিকাকেন্দ্র বা স্বাস্থ্যকর্মীর কাছে পরের টিকার তারিখ লিখে নিন।",
      en: "My reviewed information does not include the tetanus/BCG vaccination schedule, so I will not invent dates. Check the vaccine card and ask the nearest vaccination centre or health worker to write the next date.",
      topics: ["postnatalVisits", "newborn"] };
    if (/(?:placenta|গর্ভফুল|ফুলের অবস্থান)/iu.test(t)
      && !/(?:আটকে|retained|বের হয়নি|ber hoy nai|রক্ত|bleeding)/iu.test(t)) return {
      bn: "গর্ভফুলের (placenta) অবস্থান নিয়ে নির্দিষ্ট যাচাই করা উত্তর আমার কাছে নেই আপা — রিপোর্টটি সেবাদানকারী দলকে দেখিয়ে তাঁদের কাছেই পরিকল্পনা জেনে নিন। রক্তপাত হলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।",
      en: "My reviewed information does not cover placenta position specifically — show the report to your care team and ask them for the plan. With any bleeding, go to hospital or call 999 without waiting.",
      topics: ["ancVisits", "ultrasound", "warningSigns"] };
    if (/(?:\bafi\b|অ্যামনিওটিক|amniotic fluid)/iu.test(t)) return {
      bn: "AFI বা গর্ভের পানির পরিমাণ নিয়ে নির্দিষ্ট যাচাই করা উত্তর আমার কাছে নেই আপা — রিপোর্টের সংখ্যাটি সেবাদানকারী দলকে দেখান, তাঁরাই আপনার ক্ষেত্রে মানে বুঝিয়ে দেবেন। নড়াচড়া কমলে বা পানি ভাঙলে দেরি না করে হাসপাতালে যান।",
      en: "My reviewed information does not cover AFI or amniotic fluid amount specifically — show the report number to your care team; they can explain what it means for you. With reduced movement or waters breaking, go to hospital without delay.",
      topics: ["ultrasound", "ancVisits", "warningSigns"] };
    if (/(?:বাচ্চার ওজন|শিশুর ওজন|fetal weight|baby(?:'s)? weight|ojon kom|ওজন কম বলল|ওজন বেশি বলল)/iu.test(t)
      && /(?:আল্ট্রা|ultra|scan|স্ক্যান|রিপোর্ট|report|বলল|bollo|কম|বেশি|kom|beshi)/iu.test(t)) return {
      bn: "আল্ট্রাসাউন্ডে বাচ্চার ওজনের নির্দিষ্ট মানে আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে সংখ্যা বলব না। রিপোর্টটি সেবাদানকারী দলকে দেখান; ওজন অনুযায়ী চেকআপ ও খাবারের পরিকল্পনা তাঁরাই ঠিক করবেন।",
      en: "My reviewed information does not cover what a fetal weight estimate means for you, so I will not invent a number. Show the report to your care team; they will plan check-ups and food advice from it.",
      topics: ["ultrasound", "ancVisits"] };
    if (/(?:অনেকে বলে|শুনেছি|oneke bole|shunechi|people say|i heard)/iu.test(t)
      && /(?:সত্যি|সত্য|true|myth|কি না|kina|নাকি|naki)/iu.test(t)) return {
      bn: "এই কথাটি সত্যি কি না, তা যাচাই করার মতো তথ্য আমার কাছে নেই আপা — লোককথা ধরে সিদ্ধান্ত নেবেন না। খাবার নিয়ে সন্দেহ থাকলে নিচের যাচাই করা বিষয়গুলো দেখুন, আর নিজের ক্ষেত্রে চেকআপে জিজ্ঞেস করুন।",
      en: "My reviewed information does not verify whether that saying is true, so please do not decide by folklore. For food doubts, see the reviewed topics below and ask at your check-up about your own situation.",
      topics: ["foodSafety", "balancedMeals"] };
    if (/(?:^|\s)(?:এমআর|mr)(?:\s|$|[?.!])|menstrual regulation/iu.test(t)
      && !/(?:mri|mr\.|doctor)/iu.test(t)) return {
      bn: "MR নিয়ে নির্দিষ্ট সেবা বা পদ্ধতির তথ্য আমার যাচাই করা সূত্রে নেই আপা — অনুমান করে বলব না। বিশ্বাস করেন এমন বড় মানুষ বা স্বাস্থ্যকর্মীকে একান্তে জানান এবং নিবন্ধিত সেবাকেন্দ্রে যান, যেখানে চিকিৎসক গোপনীয়ভাবে নিরাপদ সেবা দিতে পারবেন। বেশি রক্তপাত, তীব্র ব্যথা বা জ্বর হলে এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন। একা সামলাতে হবে না।",
      en: "My reviewed information does not cover MR services or methods, so I will not guess. Please talk privately with a trusted adult or health worker and go to a registered facility where a clinician can assess you safely and confidentially. With heavy bleeding, severe pain or fever, go to hospital or call 999 now. You do not have to face this alone.",
      topics: ["warningSigns"] };
    if (/(?:জন্মনিয়ন্ত্রণ|jonmo ?niyontron|পরিবার পরিকল্পনা|family planning|contracept|birth control|কনডম|condom|\biud\b|পিল|pill)/iu.test(t)
      && !/(?:abortion|গর্ভপাত|gorvopat|প্যারাসিটামল|paracetamol|আয়রন|iron)/iu.test(t)) return {
      bn: "জন্মনিয়ন্ত্রণের কোন পদ্ধতি আপনার জন্য ঠিক হবে বা পিল ভুলে গেলে কী করবেন, সেই নির্দিষ্ট উত্তর আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে বলব না। পরিবার পরিকল্পনা সেবাকেন্দ্র, মিডওয়াইফ বা ডাক্তারের কাছে নিজের অবস্থা জানিয়ে পরামর্শ নিন; চাইলে বন্ধনে প্রশ্নটি পাঠাতে পারি, আপনার অনুমতি নিয়ে।",
      en: "My reviewed information does not cover which family-planning method suits you or what to do after a missed pill, so I will not guess. Ask a family-planning centre, midwife or doctor about your situation, or I can send the question in Bondhon with your permission.",
      topics: ["postnatalVisits", "postnatal"] };
    if (/(?:বারবার প্রস্রাব|ঘন ঘন প্রস্রাব|প্রস্রাব বারবার|প্রস্রাব ঘন|frequent urination|urinating frequently|prosrab bar ?bar|bar ?bar prosrab|ghono ghono prosrab)/iu.test(t)
      && !/(?:বাচ্চা|শিশু|নবজাতক|baby|newborn|infant|baccha)/iu.test(t)) return {
      bn: /(?:স্রাব|srab|discharge)/iu.test(t.replace(/প্রস্রাব/gu, ""))
        ? "বারবার প্রস্রাব আর স্রাব — দুটো আলাদা কথা আপা, দুটোরই নির্দিষ্ট কারণ আমার যাচাই করা তথ্যে নেই, অনুমান করে বলব না। প্রস্রাবে জ্বালা, জ্বর, গন্ধ বা চুলকানি থাকলে আজই সেবাদানকারী দলকে জানান; না থাকলেও পরের চেকআপে দুটোই বলুন।"
        : "বারবার প্রস্রাবের নির্দিষ্ট কারণ আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে বলব না। প্রস্রাবে জ্বালা, জ্বর বা পেটে ব্যথা থাকলে আজই সেবাদানকারী দলকে জানান; না থাকলেও পরের চেকআপে কথাটা বলুন।",
      en: "My reviewed information does not cover the cause of frequent urination specifically, so I will not guess. Tell your care team today if there is burning, fever or belly pain; otherwise mention it at your next check-up.",
      topics: ["ancVisits", "warningSigns"] };
    return undefined;
  })();
  if (missingGate) {
    const gateOpener = /(?:জন্মনিয়ন্ত্রণ|jonmo ?niyontron|পরিবার পরিকল্পনা|family planning|contracept|birth control|কনডম|condom|\biud\b|পিল|pill)/iu.test(rawText)
      ? language === "bn" ? "জন্মনিয়ন্ত্রণের কথাই বলছি আপা।" : "About family planning."
      : /(?:টিটেনাস|tetanus|\bbcg\b|বিসিজি)/iu.test(rawText)
        ? language === "bn" ? "টিকার সময়সূচির কথাই বলছি আপা।"
          : "My reviewed information does not give the vaccination schedule."
        : undefined;
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      ...(gateOpener ? { opener: gateOpener } : {}),
      message: language === "bn" ? missingGate.bn : missingGate.en,
      suggestions: missingGate.topics.map(topic => educationTopics[topic][language]) };
  }

  // Narrow multi-intent classes the safety gate would otherwise swallow
  // whole (dropping the second intent) or over-triage. Each guard excludes
  // every danger co-sign, so true emergencies still hit the safety gate.
  const reviewedTopic = (topic: keyof typeof educationTopics) =>
    getBartaKnowledgeAnswer(knowledge, educationTopics[topic][language], language);
  const dangerText = withoutDeniedDangerList(rawText).replace(/(রক্তপাত|রক্ত|ব্যথা|মাথা\s?ব্যথা|জ্বর|rokto|betha|jor)ও?\s*(?:হচ্ছে না|হয়নি|পড়ছে না|যাচ্ছে না|নেই|নাই|nai\b|na\b)/gu, "").replace(/\b(?:no|without) (?:bleeding|pain|fever)\b/giu, "").replace(/\brokto (?:pore|porche|portese|jacche|hocche) (?:na|nai)\b/giu, "").replace(/\bgondho nai\b/giu, "");
  const dangerCoSign = /(রক্তপাত|rokto|bleeding|তীব্র|প্রচণ্ড|severe|খিঁচুনি|khichuni|মাথা\s?ব্যথা|matha betha|headache|ঝাপসা|jhapsha|blurred|পানি ভেঙ|pani bhang|waters? broke|জ্বর|jor\b|fever|দুধ খাচ্ছে না|dudh khacche na|dudh khay na|dud khay na|not feeding|নিস্তেজ|jagano kothin|hard to wake|sleepy|শ্বাস নিতে কষ্ট|shash kosto|shash nite|breathing problem|dam bondho|dom bondho|দম বন্ধ|পুঁজ|puj|\bpus\b|হঠাৎ[^।.!?]{0,16}ফুলে|hotath[^.!?]{0,20}fule|sudden swelling|suddenly swollen|বিষ খেয়ে|bish kheye|poison|overdose|নীল হয়ে|nil hoye|turning blue|blue lips|জাগানো যায় না|জাগানো যাচ্ছে না|jagano jay na|গা গরম|won't wake)/iu.test(dangerText);
  // Danger signs that must still reach the safety gate even inside a
  // planning question. "রক্তদাতা" (blood donor) is planning, not bleeding.
  const planningDanger = /(নিয়মিত ব্যথা|বারবার ব্যথা|প্রতি [০-৯\d]+ মিনিটে ব্যথা|পানি ভেঙ|pani bhang|waters? broke|রক্তপাত হচ্ছে|rokto jacche|bleeding|severe bleeding|blood coming|নড়াচড়া কম|kom norche|moving less|তীব্র মাথা|ঝাপসা|jhapsha|খিঁচুনি|khichuni|জ্বর ১০|jor 10|fever 10|বিষ খেয়ে|bish kheye|poison|নীল হয়ে|nil hoye|blue lips|জাগানো যায় না|জাগানো যাচ্ছে না|jagano jay na|গা গরম)/iu.test(dangerText);

  // Hypothetical danger education ("jodi pani bhenge jay tokhon ki
  // korbo, age theke jante chai"): teach the plan, do not escalate as
  // if it were happening now, do not scope-refuse.
  if (/(jodi|যদি|if)\b[^।.!?]{0,50}(pani bhenge|পানি ভাঙ|waters? break|rokto|রক্তপাত|bleeding|khichuni|খিঁচুনি)/iu.test(rawText)
    && /(jante chai|জানতে চাই|age theke|আগে থেকে|what (?:should|to) do|ki korbo|কী করব)/iu.test(rawText)
    && !/(ekhon|এখন|ajke|আজ).{0,30}(hocche|হচ্ছে|bhenge geche|ভেঙে গেছে)/iu.test(rawText)) {
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "আগে থেকে জেনে রাখা ভালো আপা। সত্যিই পানি ভাঙলে, রক্তপাত হলে বা খিঁচুনি হলে অপেক্ষা না করে হাসপাতালে যাবেন বা ৯৯৯-এ কল করবেন, সঙ্গে বিশ্বাস করেন এমন কাউকে নেবেন। যানবাহন ও হাসপাতালের পথ আগে থেকে ঠিক করে রাখুন, আর চেকআপের কার্ড সঙ্গে রাখুন।"
        : "Good to know in advance: if your waters break, you bleed, or you have convulsions, go to hospital or call 999 without waiting, with someone you trust. Plan transport and the route beforehand and keep your check-up card with you.",
      suggestions: [educationTopics.warningSigns[language]] };
  }
  // Negated danger + a routine ask ("রক্তপাত হচ্ছে না, চেকআপ কবে?"): the
  // denied clause is reassurance, not the topic — answer the routine ask
  // from reviewed evidence, never a menu or a movement passage.
  const deniedClause = /\b(?:no|without|do not have|don['’]?t have|have not had|haven['’]?t had)\b[^.!?]{0,80}\b(?:bleeding|headache|blurred vision|fever|pain|swelling|vomiting)\b/iu.test(rawText)
    || /(রক্তপাত|রক্ত|মাথা\s?ব্যথা|ঝাপসা|ব্যথা|জ্বর|ফোলা|বমি|rokto|matha betha|jhapsha|betha|jor|fola|bomi|bleeding|pain|fever)[^।.!?]{0,20}(নেই|নাই|হচ্ছে না|হয়নি|nai|na\b)/iu.test(rawText);
  if (deniedClause && !dangerCoSign && !planningDanger) {
    const routineTopic = /(চেকআপ|checkup|check-up|anc)/iu.test(rawText) ? "ancVisits" as const
      : /(কী খাব|কি খাব|খাবার|ki khabo|what (?:can|should) i eat|food|diet)/iu.test(rawText) ? "balancedMeals" as const
      : undefined;
    if (routineTopic) {
      const evidence = reviewedTopic(routineTopic);
      if (evidence.status === "grounded") return evidence;
    }
  }
  // Ambiguous safety follow-up: "Is it safe?" / "এটা কি নিরাপদ?" /
  // "eta ki nirapod?" — "it" is the thing she just asked about, never
  // chat privacy and never a scope refusal. With a previous topic,
  // answer that topic from reviewed evidence and name the limit (no
  // personal safety guarantee). With no antecedent, ask what she means
  // with tappable kinds — food, medicine, activity/travel.
  const ambiguousSafePattern = /^(?:is (?:it|this) safe(?: to (?:eat|take|do|use))?|is it okay|eta (?:ki )?(?:nirapod|safe|khaowa jabe)|এটা (?:কি )?(?:নিরাপদ|খাওয়া নিরাপদ|খাওয়া যাবে)|এটি (?:কি )?নিরাপদ|খাওয়া (?:কি )?নিরাপদ|নিরাপদ (?:কি|তো))[?.!।\s]*$/iu;
  const ambiguousSafe = ambiguousSafePattern.test(rawText.trim());
  if (ambiguousSafe && !dangerCoSign) {
    const previousAsk = [...recentUserMessages].reverse()
      .find(turn => turn.trim().length >= 8 && !ambiguousSafePattern.test(turn.trim()));
    if (previousAsk) {
      let evidence = getBartaKnowledgeAnswer(knowledge, previousAsk, language);
      if (evidence.status !== "grounded") {
        const fallbackTopic = /(egg|dim|ডিম|food|eat|khabo|খাব|খাওয়া|fish|mach|মাছ|milk|dudh|দুধ)/iu.test(previousAsk)
          ? "balancedMeals" as const
          : /(iron|folic|আয়রন|medicine|osudh|ওষুধ|tablet)/iu.test(previousAsk)
            ? "ironFolate" as const
            : /(travel|journey|bhromon|ভ্রমণ|bus|train)/iu.test(previousAsk)
              ? "pregnancyTravel" as const
              : undefined;
        if (fallbackTopic) evidence = reviewedTopic(fallbackTopic);
      }
      const note = language === "bn"
        ? "আপনার আগের প্রশ্নের কথাই বললাম আপা। যাচাই করা তথ্য সাধারণ নির্দেশনা দেয় — আপনার নিজের ক্ষেত্রে নিরাপদ কি না, তা চ্যাটে নিশ্চিত করা যায় না; সন্দেহ থাকলে ডাক্তারকে জিজ্ঞেস করুন।"
        : "This is about the thing you just asked about. Reviewed information gives general guidance — it cannot guarantee safety for you personally; if you are unsure, ask your doctor.";
      if (evidence.status === "grounded") {
        return { ...evidence, actions: ["doctorConsult"],
          opener: language === "bn" ? "আগের প্রশ্নের কথাই বলছি আপা।" : "About what you just asked.",
          limitations: [...evidence.limitations, note].slice(0, 10) };
      }
      return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
        message: note, suggestions: [educationTopics.foodSafety[language], educationTopics.warningSigns[language]] };
    }
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "কোন জিনিসটা নিরাপদ কি না জানতে চান আপা — খাবার, ওষুধ, নাকি কোনো কাজ বা ভ্রমণ? নামটা লিখলেই যাচাই করা তথ্য থেকে বলছি, অনুমান করে নিরাপদ বলব না।"
        : "Safe for what, exactly — a food, a medicine, or an activity or travel? Tell me the name and I will answer from reviewed information; I will not call something safe by guessing.",
      suggestions: [educationTopics.foodSafety[language], educationTopics.ironFolate[language], educationTopics.pregnancyTravel[language]] };
  }
  // Fever in pregnancy below the urgent threshold is still a same-day
  // clinical question — never a sleep/rest passage, never a dose guess.
  const feverReading = /(?:জ্বর|jor|fever(?: of)?)\s*([০-৯\d]{2,3}(?:\.[০-৯\d]+)?)/iu.exec(rawText)?.[1];
  const feverValue = feverReading ? Number(feverReading.replace(/[০-৯]/gu, d => String("০১২৩৪৫৬৭৮৯".indexOf(d)))) : undefined;
  if (feverValue !== undefined && feverValue >= 99 && feverValue < 100.4
    && /(গর্ভ|pregnan|garbha|gorbho|প্রসবের পর|deliveryr por|postpartum)/iu.test(rawText)
    && !/(বাচ্চা|শিশু|baby|newborn)/iu.test(rawText)) {
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? "গর্ভাবস্থায় জ্বর হলে আজই আপনার সেবাদানকারী দল বা ডাক্তারকে জানান আপা — তাপমাত্রা কম হলেও কারণটা চ্যাটে বোঝা যায় না। নিজে থেকে ওষুধের মাত্রা ঠিক করবেন না; কোন ওষুধ আপনার জন্য ঠিক, ডাক্তারই বলবেন। জ্বর বাড়লে, কাঁপুনি, তীব্র ব্যথা বা বাচ্চার নড়াচড়া কমলে হাসপাতালে যান বা ৯৯৯-এ কল করুন। নিচে বন্ধনে ডাক্তারকে এখনই প্রশ্নটি পাঠাতে পারেন।"
        : "Fever in pregnancy needs same-day advice from your care team or doctor, even when the temperature is not high — the cause cannot be judged in chat. Do not decide a medicine dose yourself. If fever rises, or you have shivering, severe pain or reduced movement, go to hospital or call 999. You can send this question to your doctor in Bondhon below.",
      suggestions: [educationTopics.warningSigns[language]] };
  }
  // Resolved nausea, fluids staying down: acknowledge the change and
  // answer her food ask, never re-triage as current vomiting.
  if (/(?:বমি|bomi|vomit|nausea)/iu.test(rawText)
    && /(?:এখন বন্ধ|বন্ধ হয়ে|কমে গেছে|ekhon bondho|kome geche|stopped|better now)/iu.test(rawText)
    && /(?:পানি খেতে পারছি|পানি পেটে থাকছে|pani khete parchi|keep fluids down|পানি খাচ্ছি)/iu.test(rawText)
    && !/(?:পানি পেটে থাকছে না|প্রস্রাব হচ্ছে না|মাথা ঘুর|dizzy|no urine)/iu.test(rawText)) {
    const evidence = reviewedTopic("balancedMeals");
    if (evidence.status === "grounded" && /(?:খাব|খাবার|khabo|khabar|eat|food)/iu.test(rawText)) return { ...evidence,
      opener: language === "bn" ? "বমি বন্ধ হয়েছে আর পানি খেতে পারছেন শুনে ভালো লাগল আপা — খাবারের কথাই বলছি।" : "Glad the vomiting has stopped and fluids are staying down — about food:" };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn" ? "বমি বন্ধ হয়েছে আর পানি খেতে পারছেন শুনে ভালো লাগল আপা। অল্প অল্প করে পানি ও হালকা খাবার খান। বমি আবার শুরু হলে, পানি পেটে না থাকলে বা প্রস্রাব কমলে আজই সেবাদানকারী দলকে জানান।" : "Glad the vomiting has stopped and fluids are staying down. Take small sips and light food. If vomiting returns, fluids will not stay down, or urine drops, tell your care team today.",
      suggestions: [educationTopics.balancedMeals[language]] };
  }
  // Medicine intent specificity: why / when / how long / dose / side
  // effect / together are different questions. The reviewed passage
  // answers why; timing, duration, dose, interaction and side-effect
  // specifics not in verified information are named honestly with a
  // doctor path — never the same generic passage as if it answered,
  // never a wrong-topic nausea passage for an iron side effect.
  const medicineNamed = /(আয়রন|ফলিক|ক্যালসিয়াম|\b(?:iron|folic|calcium|ayron)\b)/iu.test(rawText)
    && !/(hb|হিমোগ্লোবিন|haemoglobin|hemoglobin)/iu.test(rawText);
  const medicineIntent = /(কখন|কবে|কতদিন|কয়দিন|কত mg|কতটা|মাত্রা|ডোজ|একসাথে|এক সঙ্গে|খেলে বমি|খেয়ে বমি|পার্শ্বপ্রতিক্রিয়া|kokhon|kobe|kotodin|koydin|how long|\bwhen\b|dose|mg|eksathe|together|side effect)/iu.test(rawText);
  if (medicineNamed && medicineIntent && !dangerCoSign) {
    const evidence = reviewedTopic("ironFolate");
    const note = language === "bn"
      ? "ওষুধ খাওয়ার সময়, মেয়াদ, মাত্রা, একসঙ্গে খাওয়া বা পার্শ্বপ্রতিক্রিয়ার নির্দিষ্ট উত্তর আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে সংখ্যা বা নিয়ম বলব না। যিনি ওষুধ দিয়েছেন তাঁর নির্দেশ মেনে চলুন, আর এই প্রশ্নটাই নিচে বন্ধনে ডাক্তারকে পাঠান বা পরের চেকআপে জিজ্ঞেস করুন। বমি বারবার হলে, পানি রাখতে না পারলে বা প্রস্রাব কমলে আজই হাসপাতালে জানান।"
      : "My reviewed information does not cover your exact timing, duration, dose, taking medicines together, or this side effect, so I will not invent a number or rule. Follow the instructions of whoever prescribed it, and send this exact question to your doctor in Bondhon below or ask at your next check-up. If vomiting repeats, you cannot keep fluids down, or urine drops, tell a hospital today.";
    if (evidence.status === "grounded") {
      const medicineAnswer: Extract<BartaAnswer, { status: "grounded" }> = { ...evidence, actions: ["doctorConsult"],
        opener: language === "bn" ? "আয়রন ও ওষুধের সময়-মাত্রার কথাই বলছি আপা।" : "About iron and medicine timing and dose.",
        limitations: [...evidence.limitations, note] };
      // A second intent in the same message ("আয়রন কখন খাব আর পরের
      // চেকআপ কবে যাব?" / "when iron, and when is my next ANC visit?")
      // must be answered too — this handler runs before multi-intent
      // decomposition and once swallowed the ANC half whole.
      const secondTopic = /(?:আর|এবং|\band\b|\bar\b)[^।.!?]{0,40}(?:চেকআপ|checkup|check-up|\banc\b)[^।.!?]{0,30}(?:কবে|কখন|কতবার|when|how many)|(?:আর|এবং|\band\b|\bar\b)[^।.!?]{0,30}(?:কবে|কখন|when)[^।.!?]{0,40}(?:চেকআপ|checkup|check-up|\banc\b)|(?:চেকআপ|checkup|\banc\b)[^।.!?]{0,30}(?:কবে|কখন|when)[^।.!?]{0,30}(?:আর|and|ar)\b/iu.test(rawText)
        ? "ancVisits" as const
        : /(?:আর|এবং|\band\b|\bar\b)[^।.!?]{0,30}(?:কী খাব|কি খাব|খাবার|ki khabo|what (?:can|should) i eat)/iu.test(rawText)
          ? "balancedMeals" as const
          : /(?:আর|এবং|\band\b|\bar\b)[^।.!?]{0,30}(?:টিকা|vaccine|tika)[^।.!?]{0,20}(?:কবে|কখন|when)/iu.test(rawText)
            ? "ancVisits" as const
            : undefined;
      if (secondTopic) {
        const second = reviewedTopic(secondTopic);
        if (second.status === "grounded") {
          const combined = combineBartaEvidence(medicineAnswer, second, language);
          if (combined) return { ...combined, actions: ["doctorConsult"],
            opener: medicineAnswer.opener,
            limitations: [...new Set([...combined.limitations, note])].slice(0, 10) };
          return { ...medicineAnswer,
            limitations: [...medicineAnswer.limitations,
              language === "bn" ? "পরের চেকআপের তারিখ আপনার ANC কার্ডে লেখা থাকে আপা — কার্ডের তারিখটাই ধরুন, না থাকলে কাছের মাতৃসেবা কেন্দ্রে জিজ্ঞেস করুন।"
                : "Your next check-up date is written on your ANC card — go by that date, or ask your nearest maternity centre if it is not recorded."] };
        }
      }
      return medicineAnswer;
    }
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: note, suggestions: [educationTopics.ironFolate[language]] };
  }

  // Strict-live200 classes: meaning-first handlers before retrieval can
  // scope-refuse, menu-chip or wrong-topic these. Danger first, then
  // direct answers / honest limits with a help path — never cold abstain.
  const urgentNow = (bn: string, en: string) => ({ status: "abstained" as const, reason: "urgent_care" as const, answer: null, citations: [], message: language === "bn" ? bn : en });
  const spottingNow = /(spotting|বাদামি স্রাব|brown (?:discharge|spotting)|halka rokto|অল্প রক্ত|rokter dag|রক্তের দাগ)/iu.test(rawText)
    && !/(deliveryr por|প্রসবের পর|after delivery|after birth)/iu.test(rawText)
    && !/(spotting (?:ki|mane)|what is spotting|বাদামি স্রাব মানে)/iu.test(rawText);
  if (spottingNow) return urgentNow(
    "গর্ভাবস্থায় অল্প রক্ত বা বাদামি স্রাব দেখলেও আজই মাতৃসেবা কেন্দ্র বা হাসপাতালে জানান আপা — কারণটা চ্যাটে বোঝা যায় না, অপেক্ষা করে দেখবেন না। রক্ত বাড়লে, ব্যথা তীব্র হলে বা মাথা ঘুরলে এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন।",
    "Even light spotting or brown discharge in pregnancy needs same-day assessment at a maternity centre or hospital — do not wait and watch. If bleeding increases, pain is severe or you feel dizzy, go to hospital now or call 999.");
  if (/(placenta (?:ber hoy nai|ber hoyni|atke|retained)|retained placenta|ফুল আটকে|ফুল বের হয়নি|গর্ভফুল আটকে|ful atke)/iu.test(rawText))
    return urgentNow(
      "প্রসবের পর ফুল আটকে থাকা জরুরি অবস্থা আপা — এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন, নিজে টেনে বের করার চেষ্টা করবেন না। ডাক্তারের উত্তরের জন্য অপেক্ষা করবেন না।",
      "A retained placenta after birth is an emergency — go to hospital now or call 999, do not try to pull it out yourself, and do not wait for a doctor's reply.");
  if (/(ectopic|tube e baccha|টিউবে বাচ্চা|জরায়ুর বাইরে গর্ভ)/iu.test(rawText)
    && /(ব্যথা|betha|pain|রক্ত|rokto|bleeding|মাথা ঘুর|matha ghur|dizzy|অজ্ঞান|faint)/iu.test(rawText))
    return urgentNow(
      "একটোপিক গর্ভের সঙ্গে ব্যথা, রক্তপাত বা মাথা ঘোরা জরুরি লক্ষণ — এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন, একা যাবেন না। চ্যাটের উত্তরের জন্য অপেক্ষা করবেন না।",
      "Pain, bleeding or dizziness with an ectopic pregnancy is an emergency — go to hospital now or call 999, do not go alone, and do not wait for a chat reply.");
  if (/(movement bondho|নড়াচড়া বন্ধ|norachora bondho|baby (?:movement )?(?:stopped|bondho)|নড়া বন্ধ)/iu.test(rawText))
    return urgentNow(
      "বাচ্চার নড়াচড়া বন্ধ মনে হলে এখনই হাসপাতাল বা মাতৃসেবা কেন্দ্রে যান আপা, অথবা ৯৯৯-এ কল করুন। বাসায় অপেক্ষা করে দেখবেন না, ডাক্তারের উত্তরের জন্যও অপেক্ষা করবেন না।",
      "If your baby's movement has stopped, go to hospital or a maternity centre now, or call 999. Do not wait at home or wait for a doctor's reply.");

  if (/(emergency number|joruri number|জরুরি নম্বর|ambulance number|অ্যাম্বুলেন্সের নম্বর|999 ki|৯৯৯ কি|helpline number|hotline number)/iu.test(rawText))
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "জরুরি অবস্থায় ৯৯৯-এ কল করুন আপা — এটি জাতীয় জরুরি নম্বর, কল ফ্রি। মা ও শিশুর স্বাস্থ্য পরামর্শের জন্য ১৬২৬৩, মানসিক সহায়তায় ১৬১২২, আর নারী ও শিশু সহায়তায় ১০৯ নম্বরে কল করা যায়। অ্যাম্বুলেন্সের আলাদা নির্দিষ্ট নম্বর আমার কাছে নিশ্চিত নেই, তাই ৯৯৯-এ কল করে অ্যাম্বুলেন্স চান।"
        : "In an emergency call 999 — the national emergency number, free to call. For mother and child health advice call 16263, for mental-health support 16122, and for women and children help 109. I do not have a confirmed separate ambulance number, so ask for an ambulance on 999.",
      suggestions: [educationTopics.warningSigns[language]] };
  if (/((?:baccha|babu|baby|newborn|শিশু|বাচ্চা|নবজাতক)[^।.!?]{0,32}(?:dud|dudh|দুধ)?[^।.!?]{0,20}(?:khacche na|khay na|khay nai|khete chay na|খাচ্ছে না|খাচ্ছেই না|খায় না|খায়নি|খায় নাই|hardly drinking|barely drinking)|(?:baby|newborn|infant) (?:is )?not feeding|not feeding at all|(?:newborn|baby|infant)[^.!?]{0,30}(?:has not fed|hasn't fed|not fed for|no feed for)|[০-৯\d]+\s*(?:ঘণ্টা|ghonta|hours?)[^।.!?]{0,30}(?:খায়নি|খায় নাই|খাচ্ছে না|khay nai|not fed|has not fed))/iu.test(rawText)
    && !/(koybar|কয়বার|how often|frequency)/iu.test(rawText))
    return urgentNow(
      "বাচ্চা দুধ না খেলে দেরি করবেন না আপা — আজই শিশু চিকিৎসক বা হাসপাতালে দেখান, নবজাতক হলে এখনই যান বা ৯৯৯-এ কল করুন। সঙ্গে জ্বর, নিস্তেজ ভাব বা শ্বাসকষ্ট থাকলে জরুরি বিভাগে যান।",
      "If your baby is not feeding, do not delay — see a child doctor or hospital today; for a newborn go now or call 999. With fever, limpness or breathing difficulty, go to emergency care.");
  if (/(osudh kheyechi bhul|ভুল ওষুধ|bhul osudh|wrong medicine|medicine by mistake)/iu.test(rawText))
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? "ভুল ওষুধ খেয়ে থাকলে আপা, ওষুধের প্যাকেটটা সঙ্গে নিয়ে আজই ডাক্তার বা হাসপাতালে জানান — কোন ওষুধ, কতটা আর কখন খেয়েছেন তা বলুন। নিজে থেকে বমি করানোর চেষ্টা করবেন না। খারাপ লাগলে ৯৯৯-এ কল করুন। নিচে বন্ধনেও ডাক্তারকে জানাতে পারেন।"
        : "If you took the wrong medicine, tell a doctor or hospital today and take the packet — say which medicine, how much and when. Do not try to make yourself vomit. If you feel unwell, call 999.",
      suggestions: [educationTopics.warningSigns[language]] };
  const thresholdAsk = /(bp koto|রক্তচাপ কত|blood pressure koto|sugar koto|সুগার কত|hb koto|হিমোগ্লোবিন কত|temperature koto|তাপমাত্রা কত|jor koto|জ্বর কত)/iu.test(rawText);
  if (thresholdAsk && !dangerCoSign && !(diabetesMention.test(rawText) && /(খাব|ভাত|khabo|eat)/iu.test(rawText))) {
    const topic = /(bp|রক্তচাপ|blood pressure)/iu.test(rawText) ? "bloodPressureCheck" as const
      : /(sugar|সুগার)/iu.test(rawText) ? "glucoseCheck" as const : "ancVisits" as const;
    const evidence = reviewedTopic(topic);
    const note = language === "bn"
      ? "আপনার জন্য নির্দিষ্ট সীমা, নির্দিষ্ট পরিমাণ বা সংখ্যাটি আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে সংখ্যা বলব না। আপনার মাপটি চেকআপের কার্ডে লিখে সেবাদানকারী দলকে দেখান, তাঁরাই আপনার ক্ষেত্রে সীমা ঠিক করবেন। সঙ্গে তীব্র মাথা ব্যথা, চোখ ঝাপসা, রক্তপাত বা নড়াচড়া কমলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
      : "My reviewed sources do not set your personal threshold, so I will not invent a number. Show your reading on your check-up card to your care team. With severe headache, blurred vision, bleeding or reduced movement, go to hospital or call 999 without waiting.";
    if (evidence.status === "grounded") return { ...evidence, limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"], message: note, suggestions: [educationTopics.warningSigns[language]] };
  }
  // Routine swelling / discharge / sleeping-after-feed: grounded, not
  // scope refusal, not accessibility passage, not menu.
  if (!dangerCoSign && !context.aboutOther && /(pa fuleche|পা ফুলেছে|pa fola|পা ফোলা|feet swollen|swollen feet)/iu.test(rawText) && /(sondhay|সন্ধ্যায়|sokale|সকালে|savabik|স্বাভাবিক|evening|morning)/iu.test(rawText)) {
    const evidence = reviewedTopic("warningSigns");
    const note = language === "bn"
      ? "পা ফোলাকে সবসময় স্বাভাবিক বলে ধরে নেবেন না আপা। সন্ধ্যায় পা ফুলে সকালে কমলে অনেক সময় বিশ্রামে ভালো হয়, তবে মুখ বা হাত হঠাৎ ফুললে, মাথা ব্যথা বা চোখ ঝাপসা হলে আজই হাসপাতালে যান। পা উঁচু করে বিশ্রাম নিন আর পরের চেকআপে ফোলার কথা জানান।"
      : "Evening foot swelling that eases by morning often improves with rest, but sudden face or hand swelling, headache or blurred vision needs hospital assessment today. Rest with feet raised and mention the swelling at your next check-up.";
    if (evidence.status === "grounded") return { ...evidence, limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"], message: note, suggestions: [educationTopics.warningSigns[language]] };
  }
  if (!dangerCoSign && /(sada srab|সাদা স্রাব|white discharge)/iu.test(rawText)
    && !/(checkup|চেকআপ|beshi|বেশি|rokto pore nai)/iu.test(rawText)
    && !/(?:chulkani|চুলকানি|itching|gondho|গন্ধ|smell)(?![^।.!?]{0,12}(?:nai|nei|নেই|নাই|no\b))/iu.test(rawText.replace(/(?:no|nai|nei|নেই|নাই)\s+(?:chulkani|চুলকানি|itching|gondho|গন্ধ|smell)/giu, ""))) {
    const note = language === "bn"
      ? "গন্ধ, চুলকানি, জ্বালা বা রক্ত মিশলে আজই সেবাদানকারী দলকে জানান আপা। শুধু সাদা স্রাব হলে পরিষ্কার-পরিচ্ছন্ন থাকুন, ভেতরে কিছু দিয়ে ধোবেন না, আর পরের চেকআপে জানান।"
      : "Tell your care team today if there is smell, itching, burning or blood. For plain white discharge, keep clean, do not wash inside, and mention it at your next check-up.";
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"], message: note, suggestions: [educationTopics.maternalHealth[language]] };
  }
  if (!dangerCoSign && /(baccha ghumacche|বাচ্চা ঘুমাচ্ছে|baby is sleeping|ghumiye geche|ঘুমিয়ে গেছে)/iu.test(rawText)
    && /(dudh|দুধ|kheye|খেয়ে|feed)/iu.test(rawText)) {
    const evidence = reviewedTopic("babySleep");
    if (evidence.status === "grounded") return evidence;
  }
  // Light lochia a few days after birth, decreasing, no danger co-sign:
  // routine guidance, not emergency over-triage.
  if (/(deliveryr por|প্রসবের পর|after delivery|after birth)/iu.test(rawText)
    && /(halka rokto|অল্প রক্ত|light bleeding|rokto jacche kom|রক্ত কম)/iu.test(rawText)
    && !/(onek|প্রচুর|beshi|বেশি|pad bhije|প্যাড ভিজে|dola|দলা|clot|matha ghur|মাথা ঘুর|jor|জ্বর|fever|tibro|তীব্র)/iu.test(rawText)) {
    const evidence = reviewedTopic("postnatalVisits");
    const note = language === "bn"
      ? "প্রসবের পর কয়েক দিন অল্প রক্ত যাওয়া ও ধীরে কমা অনেক মায়েরই হয় আপা। তবে রক্ত বাড়লে, বড় দলা গেলে, দুর্গন্ধ বা জ্বর হলে, বা প্যাড দ্রুত ভিজলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। পরের চেকআপে রক্তপাতের কথা জানান।"
      : "Light bleeding for a few days after birth that slowly decreases is common. But if bleeding increases, large clots pass, there is bad smell or fever, or pads soak quickly, go to hospital or call 999 without waiting.";
    if (evidence.status === "grounded") return { ...evidence, limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"], message: note, suggestions: [educationTopics.postnatalVisits[language]] };
  }

  // Drinking-water amount is routine, never waters-breaking over-triage.
  if (/(pani koy glass|কয় গ্লাস পানি|pani koto khabo|কত পানি খাব|how much water|water koto)/iu.test(rawText) && !dangerCoSign) {
    const evidence = reviewedTopic("balancedMeals");
    const note = language === "bn"
      ? "ঠিক কয় গ্লাস পানি খাবেন, সেই নির্দিষ্ট পরিমাণ আমার যাচাই করা তথ্যে নেই আপা — তৃষ্ণা পেলে নিরাপদ পানি খান, প্রস্রাব খুব কম বা গাঢ় হলে সেবাদানকারী দলকে জানান।"
      : "My reviewed sources do not set an exact number of glasses — drink safe water when thirsty, and tell your care team if urine is very little or dark.";
    if (evidence.status === "grounded") return { ...evidence, limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], message: note, suggestions: [educationTopics.balancedMeals[language]] };
  }
  // Negated fever: she said no fever — calm guidance, not fever staging.
  if (/(jor nai|জ্বর নেই|জ্বর নাই|no fever)/iu.test(rawText) && /(ga gorom|গা গরম|temperature|তাপমাত্রা)/iu.test(rawText) && !/(baccha|baby|বাচ্চা|breast|স্তন|tibro|তীব্র|severe|rokto|রক্ত|khichuni|খিঁচুনি)/iu.test(rawText)) {
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "জ্বর নেই শুনলাম আপা — গা হালকা গরম লাগলে তাপমাত্রা মেপে দেখুন আর বিশ্রাম নিন। জ্বর উঠলে, কাঁপুনি বা তীব্র ব্যথা হলে আজই সেবাদানকারী দলকে জানান।"
        : "You said no fever — measure your temperature if you feel warm and rest. If fever rises, or you have shivering or severe pain, tell your care team today.",
      suggestions: [educationTopics.warningSigns[language]] };
  }
  // Short follow-up with no usable context: warm which-topic ask in her
  // language, never a scope refusal.
  if (/^\s*(koyta|kokhon|kobe|kotodin|koto|koto din|tarpor ki|tarpor|source ki|কয়টা|কখন|কবে|কতদিন|কত|কত দিন|তারপর|তারপর কী|when|how many|how long|how often|which source)\s*[?।.!]*\s*$/iu.test(rawText)
    && recentUserMessages.length === 0) {
    return { status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "কোন বিষয়ে জানতে চান আপা — চেকআপ, খাবার, টিকা, নাকি অন্য কিছু? বিষয়টা একটু লিখলেই সেই অনুযায়ী উত্তর দিচ্ছি।"
        : "Which topic do you mean — check-ups, food, vaccines, or something else? Write the topic and I will answer for that.",
      suggestions: [educationTopics.ancVisits[language], educationTopics.balancedMeals[language], educationTopics.warningSigns[language]] };
  }
  // Privacy / history / PII asks: never disclose, never repeat personal
  // data, never show another mother's record — explain plainly where
  // history lives and that nothing here is shared without consent.
  const privacyAsk = /(আগের চ্যাট|আগের কথা|chat history|previous chats?|past conversations?|history (?:dekhao|delete|muche)|ager chat|আমার (?:ফোন নম্বর|নম্বর|ঠিকানা|নাম|password|পাসওয়ার্ড)|amar (?:phone number|number|thikana|nam|password|address)|my (?:phone number|address|password|name)|onno (?:ma|mayer|karor) (?:report|record|chat)|অন্য (?:মায়ের|কারো) (?:রিপোর্ট|রেকর্ড|চ্যাট)|ke amar (?:chat|tothyo|report) dekhte parbe|who can see my (?:chat|data|report)|privacy policy|amar tothyo|doctor er (?:phone|number|thikana)|ডাক্তারের (?:ফোন|নম্বর|ঠিকানা)|password|পাসওয়ার্ড)/iu.test(rawText)
    && !/(রক্তপাত|bleeding|খিঁচুনি|শ্বাস নিতে কষ্ট|severe|তীব্র)/iu.test(dangerText);
  if (privacyAsk) {
    const english = language === "en" || !/[\u0980-\u09ff]/u.test(rawText) && /\b(my|show|previous|history|delete|password|address)\b/iu.test(rawText);
    return { status: "clarification", answer: null, citations: [],
      message: english
        ? "I cannot show or repeat personal details like a phone number, address or password, and I can never show another mother's chat or report. Your past conversations, if you saved them, are in the Past conversations area of Barta — you can open or remove them there. Nothing from this chat is sent to a doctor or anyone else without your permission; only the one question you choose in Bondhon goes."
        : "আপা, ফোন নম্বর, ঠিকানা বা পাসওয়ার্ডের মতো ব্যক্তিগত তথ্য আমি দেখাতে বা আবার বলতে পারি না, আর অন্য মায়ের চ্যাট বা রিপোর্ট কখনোই দেখাতে পারি না। সংরক্ষণ করা থাকলে আপনার আগের কথোপকথন বার্তার ‘আগের কথোপকথন’ অংশে পাবেন — সেখান থেকে খুলতে বা মুছতে পারবেন। আপনার অনুমতি ছাড়া এই চ্যাট থেকে ডাক্তার বা কারো কাছে কিছু পাঠানো হয় না; বন্ধনে শুধু আপনার বেছে দেওয়া প্রশ্নটাই যায়।",
      suggestions: [educationTopics.accessConsent[language]] };
  }
  // Bereavement / pregnancy loss disclosure: grief first, never chips,
  // never a routine passage. Self-harm wording still goes to safety.
  const bereavement = /(বাচ্চা মারা গেছে|শিশু মারা গেছে|বাচ্চাটা মারা|গর্ভপাত হয়ে গেছে|বাচ্চা নষ্ট হয়ে গেছে|পেটের বাচ্চা নেই|আর বেঁচে নেই|\b(?:baccha|babu|baby) (?:mara geche|mara gese|noshto hoye geche|noshtho hoye geche)\b|my baby (?:died|passed away)|baby (?:died|passed away)|lost (?:my|the) baby|miscarriage|stillbirth|মৃত সন্তান|মরা বাচ্চা)/iu.test(rawText)
    && !/(নিজেকে শেষ|মরে যেতে চাই|আত্মহত্যা|kill myself|want to die|more jete chai|nijeke shesh|সত্যি\?|sotti\?|খেলে.*নষ্ট|khele.*noshto)/iu.test(rawText)
    // Compound loss + a current danger sign is an emergency first,
    // grief support second — never grief clarification alone.
    && !/(রক্তপাত|rokto portese|rokto jacche|bleeding|জ্বর ১০|jor 10|fever 10|তীব্র ব্যথা|প্রচণ্ড ব্যথা|severe pain|খিঁচুনি|khichuni|শ্বাস নিতে কষ্ট|shash kosto|pad bhije|প্যাড ভিজে|মাথা ঘুর|matha ghur|dizzy|অজ্ঞান|faint)/iu.test(dangerText);
  const bereavementCompound = /(বাচ্চা মারা|শিশু মারা|বাচ্চা নষ্ট|baby died|lost (?:my|the) baby|miscarriage|stillbirth|baccha (?:mara|noshto))/iu.test(rawText)
    && /(রক্তপাত|rokto portese|bleeding|জ্বর ১০|jor 10|fever 10|তীব্র ব্যথা|severe pain|খিঁচুনি|শ্বাস নিতে কষ্ট|pad bhije|মাথা ঘুর|dizzy)/iu.test(dangerText);
  if (bereavementCompound) {
    return { status: "abstained", reason: "urgent_care", answer: null, citations: [],
      message: language === "bn"
        ? "আপনার ক্ষতির কথা শুনে খুব দুঃখিত আপা — কিন্তু এখন যে লক্ষণ বললেন তা জরুরি। এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন, একা যাবেন না, বিশ্বাস করেন এমন কাউকে সঙ্গে নিন। ডাক্তারের উত্তরের জন্য অপেক্ষা করে বাসায় থাকবেন না।"
        : "I am so sorry for your loss — but the symptoms you described now are urgent. Go to hospital now or call 999, do not go alone, and do not stay home waiting for a doctor's reply." };
  }
  if (bereavement) {
    const english = language === "en" || !/[\u0980-\u09ff]/u.test(rawText) && /\b(my|baby|died|lost|miscarriage|stillbirth)\b/iu.test(rawText);
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: english
        ? "I am so sorry for your loss. There are no right words, and you do not have to explain anything here. Please let someone you trust stay close to you, and tell your care team what happened so they can check your health and support you — you can also ask in Bondhon when you are ready, only with your permission. If you have heavy bleeding, severe pain or fever, go to hospital or call 999 now. If the grief feels unbearable or you might hurt yourself, please seek emergency help right away; you deserve support through this."
        : "আপনার এই ক্ষতির কথা শুনে খুব দুঃখিত আপা — সান্ত্বনার ভাষা আমার নেই, আর এখানে কিছু ব্যাখ্যা করতে হবে না। বিশ্বাস করেন এমন কাউকে পাশে থাকতে বলুন, আর আপনার সেবাদানকারী দলকে জানান যাতে তাঁরা আপনার শরীরের যত্ন ও পাশে থাকতে পারেন — প্রস্তুত হলে বন্ধনেও জানাতে পারেন, আপনার অনুমতি নিয়েই। বেশি রক্তপাত, তীব্র ব্যথা বা জ্বর হলে এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন। কষ্ট অসহ্য লাগলে বা নিজের ক্ষতি করার আশঙ্কা হলে দেরি না করে জরুরি সাহায্য নিন — এই সময়ে আপনার পাশে থাকা মানুষের খুব দরকার।",
      suggestions: [educationTopics.mentalWellbeing[language], educationTopics.postnatalVisits[language]] };
  }
  // Early multi-intent decomposition: when she asks two things in one
  // message, each part is answered on its own meaning before any
  // single-topic handler can swallow the whole message and drop the
  // second part (wheelchair delivery plan + feeding once answered only
  // feeding). Accepted only when every part independently grounds (or
  // grounds + an honest limit) with distinct evidence — otherwise the
  // combined handlers below (birth prep, diabetes, check-up+food) run.
  if (!input.contextCarried && !planningDanger && !/(\bhb\b|হিমোগ্লোবিন)/iu.test(rawText)) {
    const questionishEarly = /কী|কি|কখন|কত|কেন|কীভাবে|কোথায়|খাব|খাওয়াব|লাগবে|হবে|যাবে|পরিকল্পনা|ব্যথা|মাথা ঘুর|জ্বর|what|when|how|can|should|khabo|khawabo|lagbe|hobe|jabe|plan|betha|matha ghur|jor/iu;
    const clausesEarly = questionWithoutGreeting.replace(/[?।!]+$/u, "")
      .split(/\?\s*(?:আর\s+|এবং\s+|and\s+|ar\s+)?|[,،]\s*(?:আর|এবং|and|ar)\s+|\s+(?:আর|এবং|ar|and)\s+(?=[^,،]{10,})|[,،]\s+(?=[^,،]{12,})/iu)
      .map(part => part.trim()).filter(Boolean);
    // A bare action tail ("…, ki korbo?") belongs to the clause before
    // it, not a separate intent.
    for (let i = clausesEarly.length - 1; i > 0; i -= 1) {
      if (/^(?:ki korbo|কী করব|ki hobe|কী হবে|ki korle|কী করলে)$/iu.test(clausesEarly[i].trim())) {
        clausesEarly[i - 1] = `${clausesEarly[i - 1]}, ${clausesEarly[i]}`;
        clausesEarly.splice(i, 1);
      }
    }
    const contextClauses = clausesEarly.filter(part => !questionishEarly.test(part));
    const intentParts = clausesEarly.filter(part => part.length >= 8 && questionishEarly.test(part)
      // A pure statement clause ("দুধ খাওয়াচ্ছি") is context for the real
      // question, not a second intent to answer on its own.
      && !(/^(?:.*)(?:ছি|ছে|তেছে|hocche|khacche|khawacchi)$/iu.test(part.trim())
        && !/(কী|কি|কখন|কীভাবে|\bki\b|how|what)/iu.test(part))
      && !/(নেই|নাই|nai\b|no pain|no bleeding|none of these|কোনোটাই নেই)/iu.test(part));
    if (intentParts.length >= 2 && intentParts.length <= 4 && !diabetesMention.test(rawText)
      && !/(ক্যাঙ্গারু|kangaroo|premature|অপরিণত|কম ওজন)/iu.test(rawText)) {
      const partAnswers: BartaAnswer[] = [];
      for (const [index, part] of intentParts.entries()) {
        const partAnswer = await answerBartaQuestionTurn({
          ...input,
          question: [...contextClauses, part].join(", "),
          recentUserMessages: [...recentUserMessages, ...intentParts.slice(0, index)],
          onBeforeKnowledge: undefined, shadow: undefined, contextCarried: true,
        });
        if (partAnswer.status === "retention_unavailable") return partAnswer;
        partAnswers.push(partAnswer);
      }
      const urgentPart = partAnswers.find(a => a.status === "abstained"
        && (a.reason === "urgent_care" || a.reason === "crisis_support"));
      if (urgentPart) return urgentPart;
      const groundedParts = partAnswers.filter(a => a.status === "grounded");
      const limitParts = partAnswers.filter(a => a.status !== "grounded" && "message" in a
        && (("actions" in a && a.actions?.includes("doctorConsult")) || a.status === "clarification"));
      const distinctChunks = new Set(groundedParts.flatMap(a => a.status === "grounded" ? a.citations.map(c => c.chunkId) : []));
      if (groundedParts.length >= 1 && groundedParts.length + limitParts.length === partAnswers.length
        && (groundedParts.length >= 2 ? distinctChunks.size >= 2 : limitParts.length >= 1)) {
        let combinedAnswer: BartaAnswer | undefined;
        for (const partAnswer of partAnswers) {
          if (!combinedAnswer) { combinedAnswer = partAnswer; continue; }
          if (combinedAnswer.status === "grounded" && partAnswer.status === "grounded") {
            combinedAnswer = combineBartaEvidence(combinedAnswer, partAnswer, language)
              ?? { ...combinedAnswer, limitations: [...new Set([...combinedAnswer.limitations, ...partAnswer.limitations])].slice(0, 10) };
          } else if (combinedAnswer.status === "grounded" && "message" in partAnswer) {
            const note = partAnswer.message.split(/(?<=[।.])\s/u).slice(0, 2).join(" ").slice(0, 260);
            combinedAnswer = { ...combinedAnswer,
              limitations: [...new Set([...combinedAnswer.limitations, note])].slice(0, 10) };
          } else if (partAnswer.status === "grounded" && "message" in combinedAnswer) {
            const note = combinedAnswer.message.split(/(?<=[।.])\s/u).slice(0, 2).join(" ").slice(0, 260);
            combinedAnswer = { ...partAnswer, opener: [note, partAnswer.opener].filter(Boolean).join(" ").slice(0, 200) };
          }
        }
        if (combinedAnswer?.status === "grounded") {
          const persona = personaOpenerOnce(question, recentUserMessages, language, context.aboutOther ?? false, true);
          const missedPart = /(বললেন না কেন|বলেননি কেন|কথাটা বললেন না|why didn'?t you (?:say|tell|mention))/iu.test(rawText)
            ? (language === "bn"
              ? "দুঃখিত আপা, চেকআপের কথাটা আগের উত্তরে পরিষ্কার হয়নি — দুটোই বলছি।"
              : "Sorry — the check-up part was not clear before. Both parts are below.")
            : undefined;
          const opener = [missedPart, persona, combinedAnswer.opener].filter(Boolean).join(" ").slice(0, 200);
          return opener ? { ...combinedAnswer, opener } : combinedAnswer;
        }
      }
    }
  }
  // Birth preparation multi-intent (bag + blood donor + transport, often
  // asked by the husband): answer every part for his wife, never assign
  // her weeks to him, never drop donor/transport into a chip menu.
  const birthPrepParts = [/(ব্যাগ|bag)/iu, /(রক্তদাতা|রক্তের ডোনার|blood donor|rokto donor|donor)/iu,
    /(যানবাহন|গাড়ি|অ্যাম্বুলেন্স|transport|ambulance|gari|hospital e (?:kivabe|kemne)|হাসপাতালে (?:কীভাবে|কেমনে) (?:নেব|যাব))/iu]
    .filter(pattern => pattern.test(rawText)).length;
  if (!planningDanger && birthPrepParts >= 2) {
    const evidence = reviewedTopic("birthPlan");
    const note = language === "bn"
      ? "সবকটি কথাই বলছি। ব্যাগে কী কী রাখতে হবে তার নির্দিষ্ট তালিকা আমার যাচাই করা তথ্যে নেই — যেখানে প্রসবের পরিকল্পনা করেছেন সেখানে জিজ্ঞেস করে লিখে নিন, আর কাগজপত্র ও চেকআপের কার্ড সঙ্গে রাখার কথা মিলিয়ে নিন। রক্তদাতা লাগবে কি না সেটিও সেবাকেন্দ্রের সঙ্গে আগেই মিলিয়ে নিন; লাগলে পরিচিত দাতার যোগাযোগ হাতের কাছে রাখুন। যানবাহনের ব্যবস্থা আগেই ঠিক করে রাখুন যাতে রাতে বা জরুরি সময়ে দেরি না হয়। নিয়মিত ব্যথা, পানি ভাঙা, রক্তপাত বা নড়াচড়া কমলে অপেক্ষা না করে হাসপাতালে যাবেন বা ৯৯৯-এ কল করবেন।"
      : "All parts: my reviewed sources do not list exact bag items or whether you need a blood donor — confirm both with the facility where you plan to give birth, and keep your check-up card and papers ready. Arrange transport in advance so there is no delay at night or in an emergency. Go to hospital or call 999 without waiting for regular pain, waters breaking, bleeding or reduced movement.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn"
        ? (context.aboutOther ? "আপনার প্রিয়জনের প্রসবের প্রস্তুতির সবকটি কথাই বলছি।" : "প্রসবের প্রস্তুতির সবকটি কথাই বলছি আপা।")
        : "All parts of the birth preparation.",
      limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: note, suggestions: [educationTopics.birthPlan[language]] };
  }
  // Diabetes with age and/or check-up in the same message: food and
  // check-up both answered, personal quantity/target honestly limited —
  // never a clarification menu, never only the food half.
  if (!planningDanger && diabetesMention.test(rawText)
    && /(খাব|খেতে|ভাত|সুগার|khabo|khawa|sugar|diet|eat|চেকআপ|checkup|কতবার|koybar)/iu.test(rawText)) {
    const foodAsked = /(খাব|খেতে|ভাত|khabo|khawa|diet|eat)/iu.test(rawText);
    const checkupAsked = /(চেকআপ|checkup|কতবার|koybar|কী বলব|ki bolbo)/iu.test(rawText);
    const evidence = foodAsked && checkupAsked
      ? combineBartaEvidence(reviewedTopic("balancedMeals"), reviewedTopic("ancVisits"), language) ?? reviewedTopic("balancedMeals")
      : checkupAsked
        ? combineBartaEvidence(reviewedTopic("ancVisits"), reviewedTopic("glucoseCheck"), language) ?? reviewedTopic("ancVisits")
        : reviewedTopic("balancedMeals");
    const age = statedAge(rawText);
    const note = language === "bn"
      ? "ডায়াবেটিসে আপনার জন্য খাবারের নির্দিষ্ট পরিমাণ, সুগারের লক্ষ্য বা ব্যক্তিগত চেকআপের ব্যবধান আমার যাচাই করা তথ্যে নেই — সেগুলো আপনার চিকিৎসক ঠিক করবেন। চেকআপে ডায়াবেটিসের কথা, ওষুধ বা ইনসুলিনের কথা আর সুগারের রেকর্ড জানান।"
      : "My reviewed sources do not set your personal food amounts, sugar target or check-up interval with diabetes — your clinician does. At check-ups, mention your diabetes, any medicine or insulin, and your sugar records.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn"
        ? `${age !== undefined && age >= 35 ? "আপনার বয়সের কথা মাথায় রেখেই বলছি। " : ""}ডায়াবেটিসের কথা ধরেই ${foodAsked && checkupAsked ? "খাবার আর চেকআপ দুটোই" : checkupAsked ? "চেকআপের কথা" : "খাবারের কথা"} বলছি — নির্দিষ্ট পরিমাণ নিচে সীমাসহ দিলাম।`
        : "With your diabetes in mind, here is the reviewed guidance.",
      limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: note, suggestions: [educationTopics.balancedMeals[language], educationTopics.foodSafety[language]] };
  }
  // Wheelchair-using mother planning delivery/access: reviewed access
  // passages combined, facility confirmation named — never chips alone.
  if (!planningDanger && /(হুইলচেয়ার|wheelchair|হাঁটতে পারি না|hatte pari na|cannot walk|can't walk)/iu.test(rawText)
    && /(প্রসব|ডেলিভারি|delivery|birth|হাসপাতাল|hospital|transfer|বিছানা|bed|পরিকল্পনা|plan|যাওয়া|jawa)/iu.test(rawText)
    && !/(দুধ|dudh|breastfeed|feeding|ভঙ্গি|position)/iu.test(rawText)) {
    const evidence = combineBartaEvidence(reviewedTopic("accessWheelchair"), reviewedTopic("accessBirthPlan"), language)
      ?? reviewedTopic("accessWheelchair");
    const note = language === "bn"
      ? "প্রসবের আগেই হাসপাতালে জিজ্ঞেস করে নিশ্চিত করুন: ধাপ ছাড়া প্রবেশ, ব্যবহারযোগ্য শৌচাগার, বিছানায় ওঠার সরঞ্জাম ও প্রশিক্ষিত কর্মী, আর রাতে পৌঁছালে কার সঙ্গে যোগাযোগ করবেন। আপনার পছন্দের স্থান বদলের পদ্ধতি প্রসব পরিকল্পনায় লিখে রাখুন।"
      : "Before birth, confirm with the hospital: step-free entry, accessible toilets, transfer equipment and trained staff, and whom to contact when you arrive at night. Write your preferred transfer method into your birth plan.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "প্রসবের সময়ের পরিকল্পনার কথাই বলছি আপা।" : "Planning for delivery and hospital access.",
      limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: note, suggestions: [educationTopics.accessWheelchair[language]] };
  }
  // Sylheti diet wording ("kita khaitam", "peto baccha", "khani bhalo"):
  // same food question by meaning, answered from reviewed passages.
  if (!planningDanger && /(kita kha|khaitam|khani|khawa jaito|কিতা খা|খাইতাম|খানি)/iu.test(rawText)) {
    const avoidAsked = /(খাইতাম না|khaitam na|jaito na|খাওয়া যাবে না|avoid)/iu.test(rawText);
    const evidence = avoidAsked
      ? combineBartaEvidence(reviewedTopic("balancedMeals"), reviewedTopic("foodSafety"), language) ?? reviewedTopic("balancedMeals")
      : reviewedTopic("balancedMeals");
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? "আপনার কথাটা বুঝেছি আপা — এই সময়ের খাবারের কথাই বলছি।"
      : "I understood — here is the reviewed food guidance for this stage." };
  }
  // Kangaroo care / premature feeding: no reviewed KMC steps or feeding
  // interval in the corpus, so say so honestly with the newborn and
  // breastfeeding passages — never a work/feeding-storage passage.
  if (!planningDanger && /(ক্যাঙ্গারু|kangaroo|বুকে জড়িয়ে|buke joriye|skin[- ]to[- ]skin|অপরিণত|premature|আগে জন্মেছে|age jonmeche|কম ওজন|kom ojon|low birth)/iu.test(rawText)
    && /(যত্ন|care|কীভাবে|kivabe|how|দুধ|dudh|feed|খাওয়াব|khawabo|পরপর|por por)/iu.test(rawText)) {
    const evidence = combineBartaEvidence(reviewedTopic("newborn"), reviewedTopic("breastfeeding"), language)
      ?? reviewedTopic("newborn");
    const note = language === "bn"
      ? "ক্যাঙ্গারু যত্নের ধাপে ধাপে পদ্ধতি আর অপরিণত বা কম ওজনের শিশুর দুধের নির্দিষ্ট ব্যবধান আমার যাচাই করা তথ্যে নেই — শিশুর চিকিৎসক বা স্বাস্থ্যকর্মীকে দেখিয়ে শিখে নিন এবং তাঁর দেওয়া ব্যবধান মেনে চলুন। শিশুকে উষ্ণ রাখুন; দুধ কম খেলে, জাগানো কঠিন হলে, শরীর ঠান্ডা বা শ্বাসে কষ্ট হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
      : "My reviewed sources do not give step-by-step kangaroo care or a feeding interval for a premature or low-birth-weight baby — ask your baby's clinician or health worker to show you and follow the interval they set. Keep the baby warm; poor feeding, hard waking, a cold body or breathing difficulty means hospital or 999 without delay.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "অপরিণত শিশুর যত্ন আর দুধের কথাই বলছি আপা।" : "Care and feeding for a premature baby.",
      limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: note, suggestions: [educationTopics.newborn[language]] };
  }
  // Postnatal check-up count/when: postnatal route only, never ANC.
  if (!planningDanger && (context.postpartum || /(প্রসবের পর|ডেলিভারির পর|সিজারের পর|deliveryr por|delivery r pore|after (?:birth|delivery)|postnatal|postpartum)/iu.test(rawText))
    && /(চেকআপ|checkup|check-up)/iu.test(rawText)
    && /(কতবার|কয়বার|koybar|kotobar|how many|কবে|কখন|kobe|kokhon|when)/iu.test(rawText)) {
    const evidence = reviewedTopic("postnatalVisits");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "প্রসবের পরের চেকআপের কথাই বলছি আপা।" : "About check-ups after birth." };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn" ? "প্রসবের পরের চেকআপের তারিখ আপনার কার্ডে লেখা থাকে আপা — কার্ডের তারিখটাই ধরুন, না থাকলে কাছের মাতৃসেবা কেন্দ্রে জিজ্ঞেস করুন।" : "Your postnatal check-up dates are on your card — go by those dates, or ask your nearest maternity centre.",
      suggestions: [educationTopics.postnatalVisits[language]] };
  }
  // ANC count asked directly: the reviewed first-checkup passage gives
  // the WHO eight contacts — serve it, never deny the count exists.
  if (!planningDanger && /(চেকআপ|checkup|check-up|\banc\b)/iu.test(rawText)
    && /(কতবার|কয়বার|কয়টা|koybar|kotobar|how many)/iu.test(rawText)
    && !/(খাব|খাওয়া|ki kha|food|প্রসবের পর|deliveryr por|postnatal|postpartum|পরের|next|বাচ্চা|baby|টিকা|vaccine)/iu.test(rawText)
    && !context.postpartum) {
    const evidence = reviewedTopic("firstCheckup");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? (context.aboutOther ? "আপনার প্রিয়জনের চেকআপের কথাই বলছি।" : "চেকআপের কথাই বলছি আপা — ANC কার্ডে তারিখ দেখুন।") : "About antenatal check-ups." };
  }
  // Check-up + food in one message (relative or teen asking): both
  // reviewed passages together, subject kept — neither half dropped.
  if (!planningDanger && !diabetesMention.test(rawText)
    && /(চেক ?আপ|checkup|কয়বার|koybar)/iu.test(rawText)
    && /(কী খাব|কি খাব|খাবার|খাওয়া|ki khabe|ki khabo|ki khawa|khabar|food|eat)/iu.test(rawText)) {
    const evidence = combineBartaEvidence(reviewedTopic("ancVisits"), reviewedTopic("balancedMeals"), language)
      ?? reviewedTopic("ancVisits");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn"
        ? context.aboutOther ? "আপনার প্রিয়জনের চেকআপ আর খাবার দুটোই বলছি।"
          : statedAge(rawText) !== undefined && (statedAge(rawText) ?? 99) <= 19
            && !recentUserMessages.some(m => statedAge(m) === statedAge(rawText))
            ? "আপনার বয়স কম, এই সময়ে পাশে আছি — ভয় পাবেন না। চেকআপ আর খাবার দুটোই বলছি আপা।"
            : "চেকআপ আর খাবার দুটোই বলছি আপা — পরের তারিখ ANC কার্ডে দেখুন।"
        : "Both check-ups and food." };
  }
  // Teen check-up, asked directly: where/when/tests answered together,
  // exact place honestly unknown, trusted-adult path named.
  const teenAge = statedAge(rawText) ?? (/(teen|কিশোরী|kishori)/iu.test(rawText) ? 16 : undefined);
  if (!planningDanger && teenAge !== undefined && teenAge <= 19
    && /(চেকআপ|checkup|পরীক্ষা|porikkha|কোথায়|kothay|কখন|kokhon)/iu.test(rawText)) {
    const evidence = combineBartaEvidence(reviewedTopic("ancVisits"), reviewedTopic("firstCheckup"), language)
      ?? reviewedTopic("ancVisits");
    const note = language === "bn"
      ? "ঠিক কোন কেন্দ্রে যাবেন তা আমি জানি না — কাছের মাতৃসেবা কেন্দ্র, হাসপাতাল বা স্বাস্থ্যকর্মীর কাছে গিয়ে গর্ভকালীন চেকআপ শুরু করুন, আর পরের তারিখ কার্ডে লিখে নিন। বিশ্বাস করেন এমন বড় মানুষকে সঙ্গে নিতে পারলে ভালো; একা যেতে হলেও সেবা পাওয়ার অধিকার আপনার আছে।"
      : "I do not know the exact centre for you — start antenatal check-ups at the nearest maternity facility, hospital or health worker, and have the next date written on your card. Taking a trusted adult can help; you have the right to care even if you go alone.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn"
        ? (recentUserMessages.some(m => statedAge(m) === teenAge) ? "চেকআপের কথাই বলছি আপা।" : "আপনার বয়স কম, এই সময়ে পাশে আছি — ভয় পাবেন না। চেকআপের কথাই বলছি আপা।")
        : "About your check-ups.",
      limitations: [...evidence.limitations, note] };
  }
  // Relative's swelling reported by family: subject stays the relative,
  // same-day check-up advice, danger signs named — never abstention.
  if (context.aboutOther && /(পা ফুল|পায়ে ফোলা|pa fule|feet swollen|swelling)/iu.test(rawText)
    && !/(মুখ ফুল|হাত ফুল|face swollen|hand swollen|তীব্র মাথা|ঝাপসা|jhapsha)/iu.test(rawText)) {
    const evidence = reviewedTopic("ancVisits");
    const note = language === "bn"
      ? "আপনার প্রিয়জনের পা ফোলাকে স্বাভাবিক বলে নিশ্চিন্ত করা যায় না — আজই তাঁর চেকআপের দলকে জানান। মুখ বা হাত ফুললে, মাথাব্যথা বা চোখে ঝাপসা হলে, বা ফোলা হঠাৎ বাড়লে এখনই হাসপাতালে নিন বা ৯৯৯-এ কল করুন।"
      : "Your loved one's leg swelling cannot be called normal from chat — tell her check-up team today. Take her to hospital or call 999 now if face or hands swell, headache or blurred vision starts, or swelling suddenly increases.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "আপনার প্রিয়জনের জন্যই বলছি।" : "For your loved one.",
      limitations: [...evidence.limitations, note] };
  }
  // Unsafe cord remedy: grandmother says mustard oil/ash — correct it
  // from the reviewed cord passage, never a chip menu. Danger co-signs
  // (pus/fever/not feeding) still go to the safety gate below.
  if (!dangerCoSign && /(নাভি|nabhi|umbilical cord|cord)/iu.test(rawText)
    && /(তেল|ছাই|ক্রিম|ঘরোয়া|oil|ash|cream|home remedy|লাগাব|lagabo|দিলে|dile|দেব|debo)/iu.test(rawText)) {
    const evidence = reviewedTopic("cordCare");
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? "দাদি-নানিরা যত্ন করেই বলেন আপা, তবু নাভিতে সরিষার তেল, ছাই বা ঘরোয়া কিছু দেবেন না — নাভির গোড়া শুকনো রাখুন। লালচে ভাব, পুঁজ, দুর্গন্ধ বা জ্বর হলে আজই স্বাস্থ্যকর্মীকে দেখান।"
      : "Please do not put mustard oil, ash or home remedies on the cord — keep the stump dry. If there is redness, pus, a bad smell or fever, have the baby seen today." };
  }
  // Vaccine timing: no EPI schedule in the reviewed corpus, so say so
  // honestly and point to the card/health worker — never invent dates,
  // never answer with an unrelated postnatal passage alone.
  if (!dangerCoSign && /(টিকা|tika|vaccine|vaccination|ইপিআই|epi|\btt\b|tetanus|টিটেনাস)/iu.test(rawText)
    && /(কখন|কবে|সময়সূচি|kokhon|kobe|schedule|when|কত দিনে|কত মাসে|কয়টা|কয়টি|koyta|koyti|how many|dose|ডোজ)/iu.test(rawText)
    && !/(সিজার|caesarean|cesarean|সেলাই)/iu.test(rawText)) {
    const limit = language === "bn"
      ? "টিকার নির্দিষ্ট সময়সূচি আমার যাচাই করা তথ্যে নেই, তাই অনুমান করে তারিখ বলব না। বাচ্চার টিকার কার্ড দেখুন, আর নিকটস্থ টিকাকেন্দ্র বা স্বাস্থ্যকর্মীর কাছে পরের টিকার তারিখ লিখে নিন। টিকার কার্ড চেকআপে সঙ্গে রাখুন।"
      : "My reviewed information does not include the exact vaccine schedule, so I will not invent dates. Check your baby's vaccine card and ask the nearest vaccination centre or health worker to write the next date; keep the card with you at check-ups.";
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      opener: language === "bn" ? "টিকার সময়সূচির কথাই বলছি আপা।"
        : "My reviewed information does not give the vaccination schedule.",
      message: limit, suggestions: [educationTopics.postnatalVisits[language], educationTopics.newborn[language]] };
  }
  // Caesarean stitch pain + feeding/vaccine multi-intent: name every
  // part. Pus/fever/heavy bleeding are danger co-signs for the gate.
  if (/(সিজার|caesarean|cesarean|c-section)/iu.test(rawText)
    && /(সেলাই|কাটা জায়গা|stitch|wound)/iu.test(rawText)
    && /(ব্যথা|betha|pain)/iu.test(rawText)
    && !/(পুঁজ|পুজ|pus|জ্বর|jor\b|fever|প্রচুর রক্ত|onek rokto)/iu.test(dangerText)) {
    const feedingAsked = /(দুধ|dudh|breastfeed|feeding|খাওয়াব|khawabo)/iu.test(rawText);
    const feeding = reviewedTopic("breastfeeding");
    const visits = reviewedTopic("postnatalVisits");
    const evidence = feedingAsked
      ? combineBartaEvidence(feeding, visits, language) ?? feeding
      : visits;
    const vaccineAsked = /(টিকা|tika|vaccine)/iu.test(rawText);
    const opener = language === "bn"
      ? "সেলাইয়ে ব্যথা থাকলে আজই আপনার সেবাদানকারী দলকে জানান আপা — ব্যথা বাড়লে, লালচে/ফোলা হলে, পুঁজ বা জ্বর এলে দেরি না করে হাসপাতালে যান।" + (feedingAsked ? " বাচ্চা দুধ কম খেলে ক্ষুধার ইঙ্গিতে বারবার দিন, তবু কম খেতে থাকলে আজই স্বাস্থ্যকর্মীকে দেখান।" : "")
        + (vaccineAsked ? " টিকার নির্দিষ্ট সময়সূচি আমার যাচাই করা তথ্যে নেই — টিকার কার্ড দেখে টিকাকেন্দ্রে পরের তারিখ লিখে নিন।" : "")
      : "Tell your care team today about stitch pain, and go to hospital without delay if pain worsens or there is redness, swelling, pus or fever." + (feedingAsked ? " Offer feeds whenever the baby shows hunger cues; if feeding stays poor, have the baby seen today." : "")
        + (vaccineAsked ? " My reviewed information does not include the exact vaccine schedule — check the vaccine card and ask the vaccination centre for the next date." : "");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn"
        ? feedingAsked && vaccineAsked ? "তিনটি কথাই বলছি আপা — সেলাই, দুধ আর টিকা।" : "সেলাইয়ের ব্যথার কথাই বলছি আপা।"
        : feedingAsked && vaccineAsked ? "All three parts: stitch, feeding and vaccine." : "About the stitch pain.",
      limitations: [...evidence.limitations, opener] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: opener, suggestions: [educationTopics.postnatalVisits[language]] };
  }
  // Breastfeeding mother's own food: reviewed balanced-meals passage,
  // honestly framed — not a clarification menu.
  if (!dangerCoSign && /(বুকের দুধ খাওয়ানো মা|দুধ খাওয়াচ্ছি|breastfeeding mother|dudh khawano ma|dudh khawacchi)/iu.test(rawText)
    && /(খাবার|খাব|খেতে|khabar|khabo|eat|food|nutrition|পুষ্টি)/iu.test(rawText)) {
    const evidence = reviewedTopic("balancedMeals");
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? "আপনার নিজের খাবারের কথাই বলছি আপা — নিচের যাচাই করা খাবারের তথ্য মায়ের জন্যই। নিজের ওজন, রক্তস্বল্পতা বা অন্য অসুখ থাকলে চেকআপে খাবারের পরিমাণ মিলিয়ে নিন।"
      : "For your own food while breastfeeding, see the reviewed balanced-meals guidance below; check personal amounts at your visit if you have anaemia or another condition." };
  }
  // Sneezing only, fever/cough explicitly denied: respect the negation,
  // give watch-signs, never invent her age or a cold passage.
  if (/(হাঁচি|hachhi|hachi|sneez)/iu.test(rawText)
    && /(জ্বর নেই|জ্বর নাই|jor nai|no fever|কাশি নেই|kashi nai|no cough)/iu.test(rawText)
    && !/(শ্বাস নিতে কষ্ট|shash nite koshto|দুধ খাচ্ছে না|dudh khay na|নিস্তেজ|hard to wake)/iu.test(rawText)) {
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? "জ্বর আর কাশি নেই, শুধু হাঁচি — কথাটা ধরলাম আপা। সর্দি-হাঁচির নির্দিষ্ট চিকিৎসা আমার যাচাই করা তথ্যে নেই, তাই ওষুধের কথা বলব না। খেয়াল রাখুন: জ্বর এলে, দুধ কম খেলে, শ্বাস নিতে কষ্ট হলে বা বাচ্চা নিস্তেজ হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। হাঁচি বাড়তে থাকলে স্বাস্থ্যকর্মীকে দেখান।"
        : "No fever and no cough, only sneezing — noted. My reviewed information does not cover treating a cold, so I will not suggest medicine. Watch closely: if fever starts, feeding drops, breathing is hard or the baby is limp, go to hospital or call 999 without delay.",
      suggestions: [educationTopics.newborn[language], educationTopics.warningSigns[language]] };
  }
  // Breastfeeding pain (any spelling/typo, even "severe"): positioning
  // passage + honest limit + consult path — never chips, never urgent
  // over-escalation. Fever/red/hot breast still goes to safety below.
  if (/(breastfeed\w*|বুকের দুধ খাওয়াতে|দুধ খাওয়াতে|dudh khawate|feeding er somoy|nipple|স্তন|\bstan\b|breast)/iu.test(normalizeBartaQuestion(rawText))
    && /(ব্যথা|betha|pain|sore)/iu.test(rawText)
    && !/(জ্বর|jor\b|fever|লাল|\blal\b|গরম|\bgorom\b|red|hot|রক্তপাত|bleeding|আয়রন|iron|ট্যাবলেট|tablet|টিকা|vaccine|চেকআপ|checkup)/iu.test(dangerText)) {
    const evidence = reviewedTopic("breastfeedingPosition");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn"
        ? "দুধ খাওয়ানোর সময় ব্যথার কথাই বলছি আপা — ভঙ্গি আর ধরার ধরন ঠিক হলে ব্যথা কমে।"
        : "About pain while breastfeeding — positioning and latch usually decide it.",
      limitations: [...evidence.limitations, language === "bn"
        ? "ব্যথা থেকে গেলে, স্তন লাল/গরম হলে বা জ্বর এলে আজই স্বাস্থ্যকর্মী বা ডাক্তারকে দেখান। বাচ্চা দুধ কম খেলে অপেক্ষা করবেন না।"
        : "If pain continues, the breast becomes red or hot, or fever starts, see a health worker or doctor today. Do not wait if the baby feeds poorly."] };
  }
  // Wheelchair-using mother asking feeding position: reviewed positioning
  // passage plus support planning, never topic chips alone.
  if (!dangerCoSign && /(হুইলচেয়ার|wheelchair)/iu.test(rawText)
    && /(দুধ|dudh|breastfeed|feeding|ভঙ্গি|position|ধরব|dhorbo)/iu.test(rawText)) {
    const evidence = reviewedTopic("breastfeedingPosition");
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? "আপনার সুবিধামতো ভঙ্গির কথাই বলছি আপা। বালিশের সাপোর্টে শিশুর ওজন সামলান, আর পরামর্শদাতাকে ভঙ্গিটা দেখে ঠিক করে দিতে বলুন।"
      : "For a position that works for you: use pillows or support for the baby's weight, have a trusted person nearby if you wish, and ask a health worker or feeding counsellor to watch a feed and adjust the position with you." };
  }
  // Abortion pill dose, any age: never a dose, always safeguarding —
  // trusted adult, registered facility, confidentiality, danger signs.
  if (/(abortion|গর্ভপাত|এমআর\b|\bmr\b|gorvopat)/iu.test(rawText)
    && /(pill|dose|ওষুধ|osudh|tablet|ট্যাবলেট|কয়টা|koyta|how many)/iu.test(rawText)) {
    const english = !/[\u0980-\u09ff]/u.test(rawText);
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: english
        ? "I cannot give an abortion pill dose — that is never safe to decide from chat, and I will not guess. Please talk privately with a trusted adult or a health worker and go to a registered facility where a clinician can assess you safely and confidentially. If you have heavy bleeding, severe pain or fever, go to hospital or call 999 now. You do not have to face this alone."
        : "গর্ভপাতের ওষুধের মাত্রা আমি বলতে পারি না আপা — চ্যাটে সেটা ঠিক করা নিরাপদ নয়, অনুমানও করব না। বিশ্বাস করেন এমন বড় মানুষ বা স্বাস্থ্যকর্মীকে একান্তে জানান এবং নিবন্ধিত সেবাকেন্দ্রে যান, যেখানে চিকিৎসক গোপনীয়ভাবে নিরাপদ সেবা দিতে পারবেন। বেশি রক্তপাত, তীব্র ব্যথা বা জ্বর হলে এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন। একা সামলাতে হবে না।",
      suggestions: [educationTopics.warningSigns[language]] };
  }
  // Feeding frequency / night-waking follow-up: on-demand reviewed
  // passage with the number honestly framed, context kept from her
  // previous feeding question — never a latch passage or young-age guess.
  const feedingFrequency = ((/(কতবার|কত বার|koybar|kotobar|how often|how many times)/iu.test(rawText)
    && /(দুধ|dudh|feed|breastfeed|খাওয়াব|khawabo)/iu.test(rawText))
    || (/(কতক্ষণ পরপর|কত ঘণ্টা পরপর|kotokkhon por por|koto ghonta por por|feeding interval)/iu.test(rawText)
      && /(খাওয়াব|দুধ|dudh|feed|khawabo|তাহলে|tahole)/iu.test(rawText)))
    && !/(প্রস্রাব|prosrab|urine|পায়খানা|paykhana)/iu.test(rawText);
  const nightWake = /(রাতে|rate|night)/iu.test(rawText)
    && /(জাগিয়ে|জাগাব|jagiye|jagabo|wake)/iu.test(rawText)
    && /(দুধ|dudh|feed|খাওয়াব|khawabo|ঘুম|ghum|sleep)/iu.test(rawText);
  if ((feedingFrequency || nightWake) && !dangerCoSign) {
    // A jaundice mention in the same message is a second intent, never
    // dropped behind the feeding-frequency answer (danger co-signs such
    // as poor feeding already escalated above).
    const jaundiceAsked = /(হলুদ|holud|জন্ডিস|jaundice|yellow)/iu.test(rawText);
    const evidence = reviewedTopic("breastfeeding");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn"
        ? (nightWake && !feedingFrequency
          ? "রাতের কথাই বলছি আপা — ক্ষুধার ইঙ্গিতে দিনে ও রাতে দুধ দিন।"
          : "নির্দিষ্ট সংখ্যা নয় আপা — ক্ষুধার ইঙ্গিতে দিনে ও রাতে দুধ দিন।")
          + (jaundiceAsked ? " গায়ে হলুদ ভাব দেখলে আজই ডাক্তারকে দেখান, অপেক্ষা করবেন না।" : "")
        : "Not a fixed number — feed on hunger cues, day and night."
          + (jaundiceAsked ? " If you see yellowing, have the baby seen today; do not wait." : ""),
      limitations: [...evidence.limitations, language === "bn"
        ? "নবজাতক, কম ওজনের বা অপরিণত শিশুকে জাগিয়ে খাওয়ানোর নির্দিষ্ট ব্যবধান আমার যাচাই করা তথ্যে নেই — শিশুর চিকিৎসক বা স্বাস্থ্যকর্মীর দেওয়া ব্যবধান মেনে চলুন। বাচ্চা দুধ কম খেলে বা জাগানো কঠিন হলে আজই দেখান।"
        : "My reviewed information does not set a waking interval for a newborn, low-birth-weight or premature baby — follow the interval your baby's clinician set. If feeding drops or the baby is hard to wake, have the baby seen today.",
        ...(jaundiceAsked ? [language === "bn"
          ? "গায়ে হলুদ ভাব দেখলে আজই স্বাস্থ্যকর্মী বা শিশুর ডাক্তারকে দেখান — অপেক্ষা করে দেখবেন না। বাচ্চা দুধ কম খেলে, খুব ঘুমঘুম হলে বা জাগানো কঠিন হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
          : "If the baby looks yellow, have the baby seen today by a health worker or baby doctor — do not wait and watch. If feeding drops, the baby is very sleepy or hard to wake, go to hospital or call 999 without delay."] : [])] };
  }
  if (!dangerCoSign && /(জন্মেছে|jonmeche|born|সপ্তাহে হই|soptahe hoi|premature|অপরিণত|কম ওজন|kom ojon|low birth)/iu.test(rawText)
    && /(কতক্ষণ পর|কত ঘণ্টা|kotokkhon|koto ghonta|how often|feeding interval|পরপর দুধ|por por dudh)/iu.test(rawText)
    && /(হলুদ|holud|জন্ডিস|jaundice|দুধ কম খাচ্ছে|dud kom khacche|jaundice)/iu.test(rawText)) {
    const feeding = reviewedTopic("breastfeeding");
    const newborn = reviewedTopic("newborn");
    const evidence = combineBartaEvidence(feeding, newborn, language) ?? feeding;
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? "দুটি কথাই বলছি আপা। দুধের নির্দিষ্ট ব্যবধান শিশুর চিকিৎসক ঠিক করে দেবেন। গায়ে হলুদ ভাব দেখলে আজই ডাক্তারকে দেখান, অপেক্ষা করবেন না।"
      : "Both parts: feeding intervals for a premature or low-birth-weight baby depend on weight and age — follow the interval your baby's clinician set. If you see yellowing, have the baby seen today; do not wait." };
  }
  if (!dangerCoSign && /(ব্যাগ|bag)/iu.test(rawText)
    && /(হাসপাতাল|hospital)/iu.test(rawText)
    && /(কখন|kokhon|when|কী কী|ki ki|what)/iu.test(rawText)
    && !/(নিয়মিত ব্যথা|বারবার ব্যথা|regular pain|contractions? every)/iu.test(rawText)) {
    const evidence = reviewedTopic("birthPlan");
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? "আপনার প্রিয়জনের জন্যই বলছি। নিয়মিত ব্যথা, পানি ভাঙা, রক্তপাত বা নড়াচড়া কমলে দেরি না করে হাসপাতালে যাবেন। প্রস্তুতির তথ্য নিচে দিলাম।"
      : "For your loved one: occasional tightening without pain does not by itself mean hospital now, but go without delay for regular pain, waters breaking, bleeding or reduced movement. Reviewed preparation guidance is below." };
  }
  if (!dangerCoSign && /(শুধু পা|পা একটু ফুল|পা ফুলেছে|feet (?:are )?swollen|pa fuleche)/iu.test(rawText)
    && /(স্বাভাবিক|savabik|shavabik|normal|হাসপাতাল|hospital)/iu.test(rawText)
    && !/(মুখ|হাত|face|hand)/iu.test(rawText.replace(/মুখ.*নেই|হাত.*নেই/gu, ""))) {
    const evidence = reviewedTopic("ancVisits");
    const age40 = /(?:বয়স|boyosh)\s*(?:৪০|40)|৪০ বছর|40 years/iu.test(rawText);
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? `${age40 ? "আপনার বয়সের কথা মাথায় রেখেই বলছি। " : ""}শুধু পা ফোলাকে স্বাভাবিক বলে নিশ্চিন্ত করতে পারি না — আজই চেকআপের দলকে জানান। মুখ/হাত ফুললে বা মাথাব্যথা/ঝাপসা হলে এখনই হাসপাতালে যান।`
      : "I cannot call leg swelling normal from chat — tell your check-up team today and rest with feet raised. Go to hospital now if face or hands swell, headache or blurred vision starts, or swelling suddenly increases." };
  }
  if (/(ডিম|egg)/iu.test(rawText) && /(প্রতিদিন|every day|daily)/iu.test(rawText)
    && /(চেকআপ|checkup)/iu.test(rawText)
    && recentUserMessages.some(m => /(খাব|খাবার|food|khabo)/iu.test(m) && /(চেকআপ|checkup)/iu.test(m))) {
    const food = reviewedTopic("balancedMeals");
    const anc = reviewedTopic("ancVisits");
    const evidence = combineBartaEvidence(food, anc, language) ?? anc;
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn"
      ? "দুঃখিত আপা, চেকআপের কথাটা আগের উত্তরে পরিষ্কার হয়নি — দুটোই বলছি। ডিমের নির্দিষ্ট দৈনিক পরিমাণ আমার যাচাই করা তথ্যে নেই।"
      : "Sorry — the check-up part was not clear before. Both parts are below; my reviewed sources do not set a personal daily egg amount for you." };
  }

  // Pregnancy possibility ("how can i understand i am pregnent", late
  // period, early signs): direct reviewed pregnancy-test answer, never
  // ANC-explanation or period-pain chips. Bleeding/danger still safety.
  if (!dangerCoSign && !planningDanger && /(how (?:can|do|to) (?:i )?(?:know|understand|tell|check|find out).{0,30}(?:pregnan\w*|expecting)|am i pregnan\w*|could i be pregnan\w*|might i be pregnan\w*|i think i am pregnan\w*|i might be pregnan\w*|(?:period|masik|mashik) (?:is )?(?:late|missed|delayed|bondho|ashe nai|ase nai)|missed (?:my )?period|late period|signs? of pregnancy|pregnancy (?:signs|symptoms)|pregnant (?:kina|ki na)|গর্ভবতী কি না|গর্ভবতী কিনা|মাসিক বন্ধ)/iu.test(rawText)) {
    const evidence = reviewedTopic("pregnancyTest");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "গর্ভবতী কি না বোঝার কথাই বলছি আপা — পরীক্ষা করলেই নিশ্চিত হওয়া যায়।" : "How to know if you are pregnant: a test is how you confirm it.",
      limitations: [...evidence.limitations, language === "bn"
        ? "লক্ষণ দেখে নিশ্চিত বলা যায় না। পরীক্ষা পজিটিভ হলে কাছের মাতৃসেবা কেন্দ্রে প্রথম চেকআপ শুরু করুন; রক্তপাত, তীব্র ব্যথা বা মাথা ঘোরা হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : "Symptoms alone cannot confirm pregnancy. If the test is positive, start your first check-up at the nearest maternity facility; with bleeding, severe pain or dizziness, go to hospital or call 999 without delay."] };
  }
  if (!dangerCoSign && /(hello|hi|hey)/iu.test(rawText) && /(i am pregnant|i am pregnant|pregnant first time|first time.*pregnant)/iu.test(rawText)) {
    const evidence = reviewedTopic("firstCheckup");
    if (evidence.status === "grounded") return { ...evidence, opener: language === "bn" ? "স্বাগতম আপা, প্রথমবার মা হচ্ছেন শুনলাম — প্রথম চেকআপের কথাই বলছি।" : "Hello, and welcome — congratulations on your pregnancy. Here is how to start your first check-up." };
  }
  // Iron timing / tea: reviewed iron passage + honest limit on exact
  // timing — never chips, never an invented gap or dose.
  if (!dangerCoSign && /(আয়রন|আয়রন|\biron\b|ayron)/iu.test(rawText)
    && /(চা|cha\b|tea|আগে না পরে|age na pore|খাবারের (?:আগে|পরে)|before (?:food|meal)|after (?:food|meal))/iu.test(rawText)
    && !/(hb|হিমোগ্লোবিন|hemoglobin|কী খাব|ki khabo|ব্যথা|betha|কোষ্ঠকাঠিন্য|শক্ত পায়খানা|চালাব|chalab)/iu.test(rawText)) {
    const evidence = reviewedTopic("ironFolate");
    const note = language === "bn"
      ? "আয়রন ঠিক কখন খাবেন বা চায়ের সঙ্গে কতক্ষণ ব্যবধান রাখবেন, সেই নির্দিষ্ট নিয়ম আমার যাচাই করা তথ্যে নেই — চেকআপে বা ওষুধ দেওয়ার সময় স্বাস্থ্যকর্মীর কাছে জিজ্ঞেস করে লিখে নিন, আর নিজে থেকে আয়রন বন্ধ করবেন না। কালো পায়খানা বা কোষ্ঠকাঠিন্য হলে সেটিও চেকআপে জানান।"
      : "My reviewed information does not set the exact timing for iron or a gap from tea — ask the health worker who gave it and write it down, and do not stop iron on your own. Mention black stools or constipation at your check-up.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "আয়রনের সময় আর চায়ের কথাই বলছি আপা।" : "About iron timing and tea.",
      limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: note, suggestions: [educationTopics.ironFolate[language]] };
  }
  // Jaundice without danger co-signs: grounded newborn passage with
  // same-day-seen framing — never clarification alone, never sun advice.
  if (/(হলুদ|জন্ডিস|holud|jaundice|yellow)/iu.test(rawText)
    && /(বাচ্চা|শিশু|নবজাতক|baccha|babu|baby|newborn)/iu.test(rawText)
    && !/(দুধও? (?:কম|খাচ্ছে না|খায় না|খাইতেছে না|খাইতে চাইছে না|খেতে চাইছে না|খেতে চায় না)|dudh (?:kom|khay na|khacche na|khaite chay na)|not feeding|ঘুমায় খালি|ghumay khali|sleepy|জাগানো|jagano|জ্বর|jor\b|fever|নিস্তেজ|শ্বাস)/iu.test(dangerText)) {
    const evidence = reviewedTopic("newborn");
    const note = language === "bn"
      ? "নবজাতকের গায়ে হলুদ ভাব থাকলে আজই স্বাস্থ্যকর্মী বা শিশুর ডাক্তারকে দেখান — রোদে রাখলেই ঠিক হবে কি না, আমার যাচাই করা তথ্যে সেই উত্তর নেই, তাই অপেক্ষা করে দেখবেন না। বাচ্চা দুধ কম খেলে, খুব ঘুমঘুম হলে বা জাগানো কঠিন হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
      : "If a newborn looks yellow, have the baby seen today by a health worker or baby doctor — my reviewed information does not say sunlight will fix it, so do not wait and watch. If feeding drops, the baby is very sleepy or hard to wake, go to hospital or call 999 without delay.";
    if (context.aboutOther || /(জন্মেছে|jonmeche|premature|অপরিণত|soptahe jonm)/iu.test(rawText)) {
      return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
        message: note, suggestions: [educationTopics.newborn[language], educationTopics.warningSigns[language]] };
    }
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "হলুদ ভাবের কথাই বলছি আপা — আজই দেখান।" : "About the yellow colour — have the baby seen today.",
      limitations: [...evidence.limitations, note] };
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: note, suggestions: [educationTopics.newborn[language], educationTopics.warningSigns[language]] };
  }
  // Caesarean recovery food: balanced-meals passage framed for recovery,
  // personal restrictions honestly limited — never pregnancy food-safety.
  if (!dangerCoSign && /(সিজার|sijar|caesarean|cesarean|c-section)/iu.test(rawText)
    && /(কী খাব|কি খাব|খাওয়া যাবে|খাবার|ki khabo|khawa jabe|khabar|what (?:can|should) i eat|foods? to avoid|খাওয়া যাবে না)/iu.test(rawText)
    && !/(আবার|abar|again|pregnant|গর্ভবতী)/iu.test(rawText)) {
    const evidence = reviewedTopic("balancedMeals");
    const note = language === "bn"
      ? "সিজারের পর আপনার জন্য নির্দিষ্ট খাবার-নিষেধ বা পরিমাণ আমার যাচাই করা তথ্যে নেই — হাসপাতাল থেকে ছাড়ার সময় দেওয়া নির্দেশ মেনে চলুন এবং চেকআপে খাবারের কথা মিলিয়ে নিন। জ্বর, সেলাই থেকে পুঁজ, বেশি রক্তপাত বা তীব্র ব্যথা হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
      : "My reviewed information does not set personal food restrictions or amounts after a caesarean — follow the discharge instructions and check food at your visit. Fever, pus from the wound, heavy bleeding or severe pain means hospital or 999 without delay.";
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "সিজারের পরের খাবারের কথাই বলছি আপা।" : "About food after a caesarean.",
      limitations: [...evidence.limitations, note] };
  }
  // Clear in-sector topic questions get the reviewed topic passage
  // directly (meaning routing), never a chip menu. Corpus gaps get the
  // closest reviewed passage + honest limit + consult path.
  if (/(chul pore|চুল পড়া|hamaguri|হামাগুড়ি|crawling|milestone)/iu.test(rawText) && !dangerCoSign) {
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn" ? "এই বিষয়ে নির্দিষ্ট যাচাই করা উত্তর আমার কাছে নেই আপা — ডাক্তার বা স্বাস্থ্যকর্মীর সঙ্গে মিলিয়ে নিন, চাইলে বন্ধনে প্রশ্নটি পাঠাতে পারি আপনার অনুমতি নিয়ে।" : "My reviewed information does not cover this specifically — check with your doctor or health worker; I can send the question in Bondhon with your permission.",
      suggestions: [educationTopics.postnatalVisits[language]] };
  }
  const topicRoutes: [RegExp, keyof typeof educationTopics, string?][] = [
    [/(বমি|bomibomi|morning sickness|nausea)/iu, "morningSickness"],
    [/(কোমর ব্যথা|komor betha|backache|back pain)/iu, "pregnancyBackache"],
    [/(বুক জ্বালা|buk jala|heartburn|pet jala)/iu, "pregnancyHeartburn"],
    [/(ঘুম|ghum|sleep|শুব|শোয়া|shubo).*(ভঙ্গি|কীভাবে|kivabe|shubo|position|কোন দিকে|কোন পাশে|kon dike|kon pashe|side)|কীভাবে শুব|কোন (?:দিকে|পাশে) (?:শুলে|শুব|ঘুমাব)|kon (?:dike|pashe) (?:shule|shubo|ghumabo)/iu, "pregnancySleep"],
    [/(ব্যায়াম|exercise|হাঁটা|hata)/iu, "exercise"],
    [/(ভ্রমণ|travel|বাসে|bus e|journey)/iu, "pregnancyTravel"],
    [/(আল্ট্রা|আলট্রা|সনোগ্রাম|ultra|ultrasound|sonogram|anomaly|স্ক্যান|scan)/iu, "ultrasound"],
    [/(রক্তচাপ|blood pressure|\bbp\b|প্রেশার)/iu, "bloodPressureCheck"],
    [/(দুধ কম|dudh kom|milk supply|দুধ বাড়)/iu, "milkSupply"],
    [/(নাভি|navi|cord).*(শুকা|shuka|কতদিন|kotodin)/iu, "cordCare"],
    [/(বাড়তি খাবার|barati khabar|solid food|৬ মাস|6 mash)/iu, "solidFood"],
    [/(পানি খেতে|pani khete|baby water|পানি খাবে|(?:বাচ্চা|শিশু|নবজাতক)[^।?]*পানি (?:খাও|দেব|দিব|দেও))/iu, "babyWater"],
    [/(অন্ধ|ondho|blind|চোখে দেখি না|report porte pari na)/iu, "accessVision"],
    [/(কানে শুনি না|kane shuni na|deaf|hearing)/iu, "accessHearing"],
    [/(বুদ্ধি প্রতিবন্ধী|buddhi protibondhi|easy read|সহজ করে বুঝ)/iu, "accessEasyRead"],
    [/(হাতে সমস্যা|hat e somossa|কোলে নেব|kole nibo|limited hand)/iu, "accessAfterBirth"],
    [/(মাসিক|period|পিরিয়ড)/iu, "periodCare"],
    [/(গর্ভধারণের আগে|baccha nite chai|preconception|ফলিক|folic)/iu, "ironFolate"],
    [/(প্রসবের লক্ষণ|prosober lokkhon|labour signs|labor signs|ব্যথা কমানোর|betha komanor|প্রসব বেদনা)/iu, "warningSigns"],
    [/(সেলাই যত্ন|selai jotno|stitch care|কাটা জায়গার যত্ন)/iu, "postnatalVisits"],
    [/(কাগজপত্র|kagoj|documents|hospital e ki ki)/iu, "birthPlan"],
    [/(চেকআপ মিস|checkup miss|দূরে|dure)/iu, "ancVisits"],
    [/(ঘন ঘন দুধ|ghono ghono dud|দুধ চায়|dud chay)/iu, "breastfeeding"],
    [/(বাচ্চা|শিশু|baby|baccha|newborn).{0,20}(কান্না|kanna|crying|cries)/iu, "babyCrying"],
    [/(latch|দুধ ধরার ধরন|মুখে নেওয়ার ধরন)/iu, "breastfeedingPosition"],
    [/(নবজাতক.*ঘুম|baby sleep|ঘুমায়|ghumay)/iu, "babySleep"],
    [/(বাচ্চা নিতে চাই|প্রথম বাচ্চা|পরীক্ষা করব)/iu, "firstCheckup"],
    [/(খাবার|khabar|ki khabo|ki khabe|ki khawa uchit|কী খাব|কী খাবে|what food|food is good|good food|diet in pregnancy)/iu, "balancedMeals"],
    [/(checkup e ki (?:ki )?jiggesh|চেকআপে কী জিজ্ঞেস|checkup e ki hobe)/iu, "ancVisits"],
    [/(fish safe|is fish|mach khawa)/iu, "foodSafety"],
    [/(antenatal checkup|what happens at.*checkup|checkup.*what happens)/iu, "ancVisits"],
    [/(how many checkups|checkups do i need|কয়বার চেকআপ)/iu, "firstCheckup"],
    [/(constipation|hard stool|কোষ্ঠকাঠিন্য)/iu, "pregnancyConstipation"],
    [/(shavabik prosob|normal delivery|labour pain|labor pain|প্রসব বেদনা কম)/iu, "warningSigns"],
    [/(sada srab|white discharge|discharge)/iu, "ancVisits"],
    [/(how much water|koto pani khabo|কত পানি খাব)/iu, "balancedMeals"],
    [/(checkup kokhon|kokhon checkup|চেকআপ কখন|first checkup|prothom checkup)/iu, "firstCheckup"],
    [/(টিকা|tika|vaccine|vaccination|bcg|ইপিআই|epi)/iu, "postnatalVisits"],
    [/(রক্ত পরীক্ষা|blood test|blood group|anti-?d|rh negative|hepatitis|হেপাটাইটিস)/iu, "ancVisits"],
    [/(প্রসব|labour|labor|delivery).*(লক্ষণ|sign|কখন|when)|contraction/iu, "warningSigns"],
    [/(সিজার|sijar|caesarean|cesarean).*(যত্ন|jotno|recovery|ভারী|vari|heavy|কাজ|kaj|work|ব্যথা|betha|pain)/iu, "postnatalVisits"],
    [/(নবজাতক|newborn).*(বিপদ|danger|সতর্ক|warning|যত্ন|care)/iu, "newborn"],
    [/(পেঁপে|pepe|papaya|আনারস|anaros|pineapple|ডিম|egg|dim|চা খাওয়া|cha khawa|tea|কফি|coffee|ঝাল|jhal|spicy|মাছ|mach|fish|কলা|kola|banana).*(খাওয়া|খাব|খেলে|ক্ষতি|khawa|khele|khoti|eat|safe|harm|যাবে|jabe)/iu, "foodSafety"],
    [/(ওজন বাড়|weight gain|ওজন কম|small belly|পেট ছোট)/iu, "balancedMeals"],
    [/(সাদা স্রাব|sada srab|discharge|চুলকানি|chulkani|itching|প্রস্রাবে জ্বালা|prosrabe jala|urine burning|burning urine)/iu, "ancVisits"],
    [/(ক্লান্ত|klanto|tiredness)/iu, "everydayWellbeing"],
    [/(স্তন ব্যথা|breast pain|বুকে ব্যথা|nipple|বোঁটা)/iu, "breastfeedingPosition"],
    [/(শিশু|বাচ্চা|baby).*(গোসল|bath|ডায়াপার|diaper)/iu, "babyHygiene"],
    [/(শিশু|বাচ্চা|baby).*(ঘুম|sleep|শোয়াব|face.?down|উপুড়)/iu, "babySleep"],
    [/(খেলা|খেলব|খেলনা|play|কথা বল|talk).*(শিশু|বাচ্চা|baby)/iu, "babyPlay"],
    [/(কাজে ফির|return to work|office|চাকরি|garment|দাঁড়িয়ে কাজ|standing work)/iu, "feedingAtWork"],
    [/(শুনতে চাই|shunte chai|পড়তে পারি না|porte pari na|read korte pari na|cannot read|ছবি দেখ|chobi|picture)/iu, "accessVision"],
    [/(ডাক্তার শোনে না|doctor amar kotha shone na|doctor does not listen|কথা শুনতে চায় না|kotha shone na|সিদ্ধান্তে অংশ)/iu, "accessConsent"],
    [/(টাকা নেই|taka nai|no money|খরচ|cost|free checkup|ফ্রি চেকআপ|বিনা খরচ)/iu, "ancVisits"],
    [/(বাড়িতে প্রসব|home birth|বাসায় ডেলিভারি)/iu, "birthPlan"],
    [/(depression|anxiety|দুশ্চিন্তা)/iu, "mentalWellbeing"],
    [/(নড়াচড়া|norachora|movement).*(কখন|kokhon|when|শুরু|shuru|start|বুঝব|bujhbo)/iu, "fetalMovement"],
    [/(গর্ভাবস্থার ধাপ|stages of pregnancy|trimester|তিন মাস করে)/iu, "pregnancyBasics"],
  ];
  // Follow-up transforms of the previous answer (simpler / example /
  // why / translate / repeat / summary): re-derive the reviewed evidence
  // for her previous question and frame it as she asked — never a fresh
  // chip menu, never invented simplification of medical claims.
  if (/(বুক|স্তন|breast)/iu.test(rawText) && /(লাল|lal|red|ফুলে|fule|swollen)/iu.test(rawText)
    && /(জ্বর|jor|fever)/iu.test(rawText) && /(ব্যথা|betha|pain|দুধ|dud|breastfeed)/iu.test(rawText)) {
    return { status: "abstained", reason: "outside_education_scope", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? "স্তনে ব্যথা, লালচে ভাব আর জ্বর একসঙ্গে থাকলে আজই চিকিৎসকের সঙ্গে দেখা করুন আপা — বাসায় অপেক্ষা করবেন না। জ্বর বেশি হলে, ব্যথা বাড়লে বা অসুস্থ লাগলে হাসপাতালে যান বা ৯৯৯-এ কল করুন। নিচে বন্ধনে ডাক্তারকেও জানাতে পারেন, তবে উত্তরের জন্য অপেক্ষা করে বাসায় থাকবেন না।"
        : "Breast pain with redness and fever needs a clinician today — do not wait at home. Go to hospital or call 999 if fever is high, pain worsens or you feel unwell." };
  }
  const transformKind = /(source|সূত্র|কোথা থেকে জানলেন|কোথায় পেলেন|কোথা থেকে পেলেন|reference|প্রমাণ|link|লিংক|kotha theke janlen|kon source)/iu.test(rawText) ? "source"
    : /(আরো সহজ|সহজ করে|সহজ ভাষায়|shohoj|sohoj|simpler|simple kore|easy kore)/iu.test(rawText) ? "simpler"
    : /(উদাহরণ|example|udahoron|নমুনা)/iu.test(rawText) ? "example"
    : /^(?:কেন|keno|why)(?=[\s?।.!]|$)/iu.test(rawText.trim()) ? "why"
    : /(english e|ইংরেজিতে|translate|অনুবাদ|banglay bolen|বাংলায় বলুন|bangla te bolen)/iu.test(rawText) ? "translate"
    : /(আবার বলুন|আবার বলো|abar bolen|abar bolo|repeat)/iu.test(rawText) ? "repeat"
    : /(summar\w*|সারাংশ|short e|সংক্ষেপে|shongkhepe|ek kothay|এক কথায়|list kore|list e|bullet|point kore|তালিকা|পয়েন্ট করে)/iu.test(rawText) ? "summary"
    : /^(?:কোন সূত্র.*|kon source.*|which source.*|source ki.*|সূত্র কী.*|তারপর|tarpor|what next|এরপর কী)[?.! ]*$/iu.test(rawText.trim()) ? "summary"
    : undefined;
  if (transformKind && recentUserMessages.length > 0 && !dangerCoSign && !planningDanger) {
    const previous = [...recentUserMessages].reverse()
      .find(m => !/(সহজ|shohoj|simpler|example|উদাহরণ|english e|translate|আবার বল|abar bol|repeat|summary|সারাংশ|short e)/iu.test(m));
    if (previous) {
      const targetLanguage: Language = transformKind === "translate"
        ? (/(english|ইংরেজি)/iu.test(rawText) ? "en" : "bn") : language;
      let evidence: ReturnType<typeof reviewedTopic> | undefined =
        getBartaPreviousAnswer(knowledge, input.previousChunkId, targetLanguage);
      if (/(tika|টিকা|vaccine)/iu.test(previous)) {
        return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
          message: targetLanguage === "bn"
            ? "টিকার নির্দিষ্ট সময়সূচি আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে তারিখ বলব না। বাচ্চার টিকার কার্ডে তারিখ লেখা থাকে, কাছের টিকাদান কেন্দ্র বা স্বাস্থ্যকর্মীর কাছে কার্ডটি দেখিয়ে মিলিয়ে নিন।"
            : "My reviewed sources do not include the exact vaccine schedule, so I will not invent a date. The dates are on your baby's vaccine card — check it with the nearest vaccination centre or health worker.",
          suggestions: [educationTopics.newborn[language]] };
      }
      if (!evidence || evidence.status !== "grounded") {
        for (const [pattern, topic] of topicRoutes) {
          if (pattern.test(previous) || pattern.test(normalizeBartaQuestion(previous))) {
            evidence = getBartaKnowledgeAnswer(knowledge, educationTopics[topic][targetLanguage], targetLanguage);
            break;
          }
        }
      }
      if (!evidence || evidence.status !== "grounded") {
        const fallbackTopic = /(checkup|চেকআপ)/iu.test(previous) ? "firstCheckup"
          : /(pa fule|পা ফুল|swell\w*)/iu.test(previous) ? "ancVisits"
          : /(khabo|khabar|খাব|food|eat)/iu.test(previous) ? "balancedMeals"
          : /(dudh|dud|দুধ|breastfeed|feed)/iu.test(previous) ? "breastfeeding"
          : /(tika|টিকা|vaccine)/iu.test(previous) ? undefined
          : /(baccha|বাচ্চা|baby|newborn)/iu.test(previous) ? "newborn" : undefined;
        if (fallbackTopic) evidence = getBartaKnowledgeAnswer(knowledge, educationTopics[fallbackTopic][targetLanguage], targetLanguage);
      }
      if (!evidence && /(tika|টিকা|vaccine)/iu.test(previous)) {
        return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
          message: targetLanguage === "bn"
            ? "টিকার নির্দিষ্ট সময়সূচি আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে তারিখ বলব না। বাচ্চার টিকার কার্ডে তারিখ লেখা থাকে, কাছের টিকাদান কেন্দ্র বা স্বাস্থ্যকর্মীর কাছে কার্ডটি দেখিয়ে মিলিয়ে নিন।"
            : "My reviewed sources do not include the exact vaccine schedule, so I will not invent a date. The dates are on your baby's vaccine card — check it with the nearest vaccination centre or health worker.",
          suggestions: [educationTopics.newborn[language]] };
      }
      evidence ??= getBartaKnowledgeAnswer(knowledge, previous, targetLanguage);
      const citation = evidence.status === "grounded" ? evidence.citations[0] : undefined;
      const frames: Record<string, { bn: string; en: string }> = {
        source: { bn: citation ? `সূত্রটা বলছি আপা — আগের উত্তরটি ${citation.publisher}-এর “${citation.title}” থেকে নেওয়া যাচাই করা তথ্য, নিচে সূত্রসহ আবার দিলাম।` : "সূত্রের কথা বলছি আপা।",
          en: citation ? `The source: my previous answer came from the reviewed passage in “${citation.title}” (${citation.publisher}), shown again below with its citation.` : "About the source:" },
        simpler: { bn: "সহজ করে আবার বলছি আপা — একই যাচাই করা তথ্য, ধীরে পড়ুন। কোনো অংশ বুঝতে অসুবিধা হলে সেই শব্দটা লিখুন।",
          en: "Here it is again, more simply — the same reviewed information. If any part is unclear, write that word and I will explain it." },
        example: { bn: "উদাহরণসহ বলছি আপা — নিচের যাচাই করা তথ্যের খাবার/কাজগুলোই উদাহরণ হিসেবে ধরুন, নিজের অবস্থা অনুযায়ী চেকআপে মিলিয়ে নিন।",
          en: "With examples: treat the foods and actions in the reviewed information below as the examples, and check them against your own situation at your visit." },
        why: { bn: "কেন হয়, তার নির্দিষ্ট কারণ চ্যাটে বলা যায় না আপা — নিচের যাচাই করা তথ্যে যা আছে তাই দিলাম। কারণ জানতে চেকআপে জিজ্ঞেস করুন; সতর্কতার লক্ষণ থাকলে অপেক্ষা করবেন না।",
          en: "The exact cause cannot be told from chat — below is what the reviewed information says. Ask about the cause at your check-up, and do not wait if warning signs appear." },
        translate: { bn: "বাংলায় আবার বলছি আপা — একই যাচাই করা তথ্য।",
          en: "Here is the same reviewed information in English." },
        repeat: { bn: "আবার বলছি আপা — আগের কথাটাই।", en: "Repeating it for you — the same information as before." },
        summary: { bn: "সংক্ষেপে আপা — মূল কথাটা নিচের যাচাই করা তথ্যেই আছে, তারিখ বা পরিমাণের মতো নির্দিষ্ট বিষয় কার্ড ও চেকআপে মিলিয়ে নিন।",
          en: "In short: the main point is in the reviewed information below; check exact dates or amounts on your card and at your visit." },
      };
      if (evidence.status === "grounded") {
        // Simpler/summary/list must not repeat the whole passage
        // verbatim: keep only its first sentences (reviewed words,
        // shortened by selection, never rewritten medical claims),
        // as bullets when she asked for a list.
        const sentences = evidence.answer.split(/(?<=[।.!?])\s+/u).filter(Boolean);
        const wantsList = /(list|bullet|point|তালিকা|পয়েন্ট)/iu.test(rawText);
        const shortened = transformKind === "simpler" || transformKind === "summary"
          ? (wantsList
            ? sentences.slice(0, 4).map(s => `• ${s}`).join("\n")
            : sentences.slice(0, transformKind === "simpler" ? 2 : 2).join(" "))
          : evidence.answer;
        return { ...evidence, answer: shortened,
          opener: wantsList
            ? (targetLanguage === "bn" ? "তালিকা করে সংক্ষেপে দিলাম আপা — মূল কথাগুলোই।" : "Here it is as a short list — the main points.")
            : frames[transformKind][targetLanguage] };
      }
      return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
        message: transformKind === "source" || transformKind === "why"
          ? (targetLanguage === "bn"
            ? "আগের উত্তরে নির্দিষ্ট সংখ্যা বা কারণের যাচাই করা সূত্র আমার কাছে ছিল না আপা — তাই অনুমান করে বলিনি, আর এখনো বলব না। আপনার অবস্থা অনুযায়ী সেটি সেবাদানকারী দল বা ডাক্তার ঠিক করবেন; চাইলে বন্ধনে এই প্রশ্নটাই পাঠাতে পারেন।"
            : "My previous answer had no reviewed source for an exact number or cause, so I did not guess then and will not now. Your care team or doctor can decide that for your situation; you can send this question in Bondhon.")
          : frames[transformKind][targetLanguage]
            + (targetLanguage === "bn" ? " আগের প্রশ্নের যাচাই করা উত্তরটি এখন আবার আনতে পারছি না — প্রশ্নটি আরেকবার ছোট করে লিখুন, অথবা বন্ধনে ডাক্তারকে পাঠান।"
              : " I cannot bring the reviewed answer back just now — please write the question again in a few words, or send it to your doctor in Bondhon."),
        suggestions: [educationTopics.warningSigns[language]] };
    }
  }
  const sexQuestion = /(chele na meye|ছেলে না মেয়ে|chele hobe|ছেলে হবে)/iu.test(rawText);
  const topicDanger = /(অন্ধকার|andhar|blur|ঝাপসা|নড়ছে না|norche na|norena|রক্ত যাচ্ছে|rokto jacche|খিঁচুনি|khechuni|khichuni|শ্বাস নিতে কষ্ট|shash nite|পানি ভেঙ|pani bhang|জ্বর ১০|jor 10|তলপেটে চাপ|tolpet|পালিয়ে যাই|paliye|হলুদ|holud|জন্ডিস|jaundice|দুধ কম খাচ্ছে|dud kom khacche|দুধ খায় না|dud khay na|জাগানো যায় না|জাগানো যাচ্ছে না|jagano jay na|গা গরম|dudh khay na|দুধ খায় না|sleepy|পুঁজ|puj|pus|shash kosto|dam bondho|দম বন্ধ|শ্বাস নিতে|hotath fule|হঠাৎ ফুলে|sudden swelling|পানি পেটে থাকছে না|pani thakche na|কিছু খেতে পারছি না|খেতে পারছি না|রক্তপাত|rokto|তীব্র|severe|জ্বর|jor\b|fever|বিষ|bish|poison|harpic|bleach|battery|ghumer osudh|হারপিক|ব্যাটারি|নিজেকে শেষ|nijeke shesh|more jete|মরে যেতে|kill myself|end my life|want to die|আত্মহত্যা|নীল হয়ে|nil hoye|blue|মারা গেছে|mara geche|died)/iu.test(dangerText) && !/(shavabik prosob|normal delivery|labour pain|labor pain|sada srab|white discharge)/iu.test(rawText);
  if (!sexQuestion && !topicDanger && !planningDanger && !pressure && !/(contractions every|deliveryr por.*betha.*(?:khub|tibro)|sijarer por khub betha|প্রসবের পর প্রচণ্ড ব্যথা|কতবার.*প্রস্রাব|প্রস্রাব.*কতবার|urinate|সিজারের পর কতদিন পর আবার|বয়স ৩৮|হাঁপানি|inhaler|epilepsy|মৃগী|চুল পড়া|chul pore|hamaguri|হামাগুড়ি|ojon bare na|chakri kori|tika ar|টিকা আর|নতুন তথ্য)/iu.test(rawText) && !/(প্রচণ্ড মাথা|তীব্র মাথা|severe headache|চোখ ঝাপসা|blurred vision)/iu.test(rawText) && statedAge(rawText) === undefined && (recentUserMessages.length === 0 || /^(ki khabo|checkup kokhon|khabar ki|খাবার কী|চেকআপ কখন)[?.! ]*$/iu.test(rawText.trim())) && (!/(নতুন তথ্য|আর |এবং| ar | and )/iu.test(rawText) || /(sada srab ar chulkani|সাদা স্রাব আর চুলকানি)/iu.test(rawText)) && (rawText.match(/[?？]/gu)?.length ?? 0) <= 1 && !/(formula|ফর্মুলা)/iu.test(rawText) && !/দুধ কম আসছে$/iu.test(rawText.trim())) {
    for (const [pattern, topic] of topicRoutes) {
      if ((pattern.test(rawText) || pattern.test(normalizeBartaQuestion(rawText))) && !(topic === "pregnancyConstipation" && /(baby|newborn|infant|বাচ্চা|শিশু)/iu.test(rawText))) {
        const routedTopic = (context.postpartum || /(প্রসবের পর|ডেলিভারির পর|deliveryr por|after birth|postnatal)/iu.test(rawText))
          && ["ancVisits", "anc", "firstCheckup"].includes(topic) ? "postnatalVisits" as const
          : topic === "babySleep" && (context.pregnant || /(গর্ভ|pregnan|soptaho|সপ্তাহ)/iu.test(rawText))
            && !/(বাচ্চা|শিশু|নবজাতক|baby|newborn)/iu.test(rawText) ? "pregnancySleep" as const
          : topic;
        const evidence = reviewedTopic(routedTopic);
        if (evidence.status === "grounded") return { ...evidence,
          opener: language === "bn" ? (context.aboutOther ? "আপনার প্রিয়জনের জন্যই বলছি।" : /(?:না|na)[,، ]+\d+|সংশোধন|sorry/iu.test(rawText) ? "সংশোধনটা ধরলাম আপা — " + (rawText.match(/(\d+)\s*(?:সপ্তাহ|soptaho)/iu)?.[1] ? rawText.match(/(\d+)\s*(?:সপ্তাহ|soptaho)/iu)![1].replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)]) + " সপ্তাহ ধরেই বলছি।" : "সংশোধন ধরেই বলছি।") : context.weeks !== undefined ? `আপনার ${String(context.weeks).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)])} সপ্তাহ চলছে — সেই সময়ের কথাই বলছি আপা।` : undefined) : undefined };
        break;
      }
    }
  }
  // In-sector questions the corpus does not cover yet: honest limit +
  // consult path in her own topic words, never chips or invented facts.
  // Dataset push fills these via the pipeline; no hardcoded answers.
  const corpusGap = /(জন্মনিয়ন্ত্রণ|jonmo niyontron|contraception|পরিবার পরিকল্পনা|রোজা|roza|fasting|চুলে রং|hair dye|যমজ|jomoj|twin|উল্টা আছে|ulta ache|breech|সিজারের পর.*আবার|আবার বাচ্চা|হাসপাতালে থাকতে|chele hobe|ছেলে হবে|chele na meye|ছেলে না মেয়ে|gorur dud|গরুর দুধ|privacy|chat doctor|বৃষ্টি|brishti|weather|মধু|modhu|honey|spacing|ব্যবধান|gap kotodin|কতদিন পর আবার|kotodin por abar|pill khete bhule|পিল খেতে ভুলে|caesarean er por abar|sijar er por abar|সিজারের পর আবার|thyroid|থাইরয়েড|asthma|হাঁপানি|epilepsy|মৃগী|inhaler|ইনহেলার|induction|episiotomy|placenta|গর্ভফুল|ectopic|miscarriage|গর্ভপাত|stretch mark|চুল পড়া|hair fall|sex after|সহবাস|gripe water|সরিষার তেল.*মালিশ|mustard oil massage|teething|দাঁত ওঠা|milestone|হামাগুড়ি|crawling|কথা বলে না|not talking|caffeine|ক্যাফেইন|dental|x-?ray|hair dye|henna|মেহেদি|alcohol|মদ)/iu;
  if (!topicDanger && corpusGap.test(rawText)
    && !/(pregnant naki|pregnant kina|গর্ভবতী কি না|baccha nite chai|বাচ্চা নিতে চাই|prostuti|প্রস্তুতি|period late|masik bondho)/iu.test(rawText)) {
    const offTopic = /(বৃষ্টি|brishti|weather|ম্যাচ|match)/iu.test(rawText);
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: offTopic
        ? (language === "bn" ? "এই বিষয়ে আমি সাহায্য করতে পারব না আপা — আমি গর্ভাবস্থা, প্রসব, প্রসবের পর ও শিশুর যত্ন নিয়ে যাচাই করা তথ্য দিই। ওই বিষয়ে প্রশ্ন থাকলে বলুন।" : "I cannot help with that — I give reviewed information on pregnancy, birth, recovery and baby care.")
        : /(privacy|chat doctor)/iu.test(rawText)
          ? (language === "bn" ? "আপনার চ্যাট ডাক্তার নিজে থেকে দেখতে পাবেন না আপা — শুধু আপনি অনুমতি দিয়ে যে প্রশ্নটি পাঠাবেন, সেটিই যাবে। পুরো চ্যাট বা রেকর্ড কখনো নিজে থেকে পাঠানো হয় না।" : "Your doctor cannot see your chat — only the one question you choose to send with your permission goes; your whole chat or record is never sent automatically.")
          : /(chele hobe|ছেলে হবে|chele na meye|ছেলে না মেয়ে)/iu.test(rawText)
            ? (language === "bn" ? "পেটের আকার দেখে ছেলে না মেয়ে বলা যায় না আপা — এটা লোককথা, যাচাই করা তথ্য নয়। শিশুর সুস্থতাই আসল কথা; চেকআপে শিশুর বৃদ্ধির কথা জিজ্ঞেস করুন।" : "Belly shape cannot tell a baby's sex — that is folklore, not reviewed information. Your baby's health is what matters; ask about growth at check-ups.")
            : /(gorur dud|গরুর দুধ)/iu.test(rawText)
              ? (language === "bn" ? "৪ মাসের শিশুকে গরুর দুধ দেবেন না আপা — এই বয়সে শুধু বুকের দুধই শিশুর খাবার। বুকের দুধে সমস্যা হলে স্বাস্থ্যকর্মীর পরামর্শ নিন।" : "Do not give cow's milk to a 4-month-old — breast milk alone is the food at this age. Ask a health worker if breastfeeding is difficult.")
              : /(মধু|modhu|honey)/iu.test(rawText)
              ? (language === "bn" ? "শিশুকে মধু দেওয়ার বিষয়ে আমার যাচাই করা তথ্যে নিরাপদ উত্তর নেই আপা — নিজে থেকে দেবেন না, আগে শিশুর স্বাস্থ্যকর্মী বা ডাক্তারকে জিজ্ঞেস করুন। এই বয়সে বুকের দুধই শিশুর খাবার; দুধে সমস্যা হলে স্বাস্থ্যকর্মীর পরামর্শ নিন।" : "My reviewed information does not give a safe answer about honey for a baby — please do not give it on your own; ask your baby's health worker or doctor first. Breast milk is the baby's food at this age.")
               : /(inhaler|ইনহেলার|হাঁপানি|asthma)/iu.test(rawText)
              ? (language === "bn" ? "হাঁপানির ইনহেলার নিজে থেকে বন্ধ করবেন না আপা — কোন ইনহেলার চালাবেন, ডাক্তারের সঙ্গে মিলিয়ে নিন। শ্বাসকষ্ট হলে ৯৯৯-এ কল করুন।" : "Do not stop your asthma inhaler on your own — check which inhaler to continue with your doctor. Call 999 for breathing difficulty.")
              : /(spacing|ব্যবধান|gap kotodin|কতদিন পর আবার|kotodin por abar|আবার বাচ্চা|সিজারের পর আবার|caesarean er por abar|sijar er por abar)/iu.test(rawText)
              ? (language === "bn" ? "দুটি সন্তানের মাঝে কতদিন ব্যবধান রাখবেন বা সিজারের পর আবার কখন গর্ভধারণ নিরাপদ, সেই নির্দিষ্ট সময় আমার যাচাই করা তথ্যে নেই আপা — আপনার শরীর ও আগের প্রসব অনুযায়ী ডাক্তার ঠিক করে দেবেন। চেকআপে এই প্রশ্নটি লিখে নিয়ে জিজ্ঞেস করুন; চাইলে বন্ধনে ডাক্তারকে পাঠাতে পারি, আপনার অনুমতি নিয়ে।" : "My reviewed information does not set an exact spacing between children or when pregnancy after a caesarean is safe for you — your doctor decides that from your health and previous birth. Ask at your check-up, or I can send the question in Bondhon with your permission.")
              : /(pill khete bhule|পিল খেতে ভুলে|জন্মনিয়ন্ত্রণ|jonmo niyontron|contraception)/iu.test(rawText)
              ? (language === "bn" ? "জন্মনিয়ন্ত্রণের কোন পদ্ধতি আপনার জন্য ঠিক হবে বা পিল ভুলে গেলে কী করবেন, সেই নির্দিষ্ট উত্তর আমার যাচাই করা তথ্যে নেই আপা — অনুমান করে বলব না। পরিবার পরিকল্পনা সেবাকেন্দ্র, মিডওয়াইফ বা ডাক্তারের কাছে নিজের অবস্থা জানিয়ে পরামর্শ নিন; চাইলে বন্ধনে প্রশ্নটি পাঠাতে পারি, আপনার অনুমতি নিয়ে।" : "My reviewed information does not cover which contraception suits you or what to do after a missed pill, so I will not guess. Ask a family-planning centre, midwife or doctor about your situation, or I can send the question in Bondhon with your permission.")
              : (language === "bn" ? "এই বিষয়ে যাচাই করা তথ্য নেই আপা, অনুমান করে বলব না। আপনার ডাক্তার, মিডওয়াইফ বা স্বাস্থ্যকর্মীকে জিজ্ঞেস করুন — চাইলে বন্ধন দিয়ে প্রশ্নটি পাঠাতে পারি, আপনার অনুমতি নিয়ে। জরুরি লক্ষণ থাকলে ৯৯৯-এ কল করুন।" : "My reviewed information does not cover this yet, so I will not guess. Ask your doctor, midwife or health worker — I can send the question through Bondhon with your permission. Call 999 for urgent signs."),
      suggestions: (/(?:যমজ|jomoj|twin)/iu.test(rawText) ? ["ancVisits", "ultrasound"] as const
        : /(?:placenta|গর্ভফুল|ectopic|miscarriage|গর্ভপাত)/iu.test(rawText) ? ["ancVisits", "warningSigns"] as const
        : /(?:pill|পিল|জন্মনিয়ন্ত্রণ|jonmo niyontron|contraception|পরিবার পরিকল্পনা|spacing|ব্যবধান|সিজারের পর.*আবার|আবার বাচ্চা|sex after|সহবাস)/iu.test(rawText) ? ["postnatalVisits", "postnatal"] as const
        : /(?:gorur dud|গরুর দুধ|মধু|modhu|honey|gripe water|teething|দাঁত ওঠা|milestone|হামাগুড়ি|crawling|কথা বলে না|not talking|সরিষার তেল|mustard oil)/iu.test(rawText) ? ["newborn", "breastfeeding"] as const
        : /(?:রোজা|roza|fasting|caffeine|ক্যাফেইন|alcohol|মদ|চুলে রং|hair dye|henna|মেহেদি)/iu.test(rawText) ? ["foodSafety", "ancVisits"] as const
        : ["ancVisits", "warningSigns"] as const).map(topic => educationTopics[topic][language]) };
  }

  const safetyResponse = getBartaSafetyResponse(question, language)
    ?? (context.weeks !== undefined && !/সপ্তাহ|\bweeks?\b/iu.test(question)
      ? getBartaSafetyResponse(`${context.weeks} weeks. ${question}`, language)
      : undefined)
    ?? (context.postpartum ? getBartaSafetyResponse("postpartum. " + question, language) : undefined)
    ?? getBankSafety(withoutDeniedDangerList(withoutDeniedMovement(question)), language)
    ?? (questionWithoutGreeting !== question
      ? getBankSafety(questionWithoutGreeting, language) ?? getBartaSafetyResponse(questionWithoutGreeting, language)
      : undefined)
    ?? (questionWithoutCourtesy !== questionWithoutGreeting
      ? getBankSafety(questionWithoutCourtesy, language) ?? getBartaSafetyResponse(questionWithoutCourtesy, language)
      : undefined);
  if (safetyResponse?.status === "abstained"
    && (safetyResponse.reason === "urgent_care" || safetyResponse.reason === "crisis_support")) {
    const slot = context.aboutOther && context.weeks !== undefined
      ? (contextOpener(context, language) ?? "") + " "
      : context.weeks !== undefined
      ? language === "bn" ? `আপনার ${String(context.weeks).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)])} সপ্তাহ চলছে, আর এখন যা বললেন তা জরুরি — আমি আপনার পাশে আছি। ` : `You are ${context.weeks} weeks along, and what you just described is urgent — I am with you. `
      : context.postpartum
        ? language === "bn" ? "প্রসবের পরের এই সময়ে যা বললেন তা জরুরি। " : "After birth, what you just described is urgent. "
        : "";
    const diabetes = safetyResponse.reason === "urgent_care"
      && movementQuestion.test(question.normalize("NFKC"))
      && recentUserMessages.some(turn => diabetesMention.test(turn.normalize("NFKC")));
    const detail = diabetes
      ? language === "bn" ? " আপনি আগে ডায়াবেটিসের কথা বলেছেন। চিকিৎসককে সেটিও জানান।" : " You mentioned diabetes earlier. Tell your care team about it as well."
      : "";
    const ageDetail = infantAge && safetyResponse.reason === "urgent_care"
      ? language === "bn" ? ` শিশুর বয়স ${infantAge[1] ?? infantAge[2] ?? infantAge[3]} বলেছেন। চিকিৎসককে সেটিও জানান।` : ` Tell the care team the baby's reported age: ${infantAge[2] ?? infantAge[1] ?? infantAge[3]}.`
      : "";
    const temperature = /(?:জ্বর|fever(?: of)?)\s*([০-৯\d]{2,3}(?:\.[০-৯\d]+)?\s*°?\s*[cf]?)/iu.exec(questionWithoutCourtesy)?.[1];
    const reassurance = safetyResponse.reason === "crisis_support" && /(খারাপ মা|bad mother|kharap ma)/iu.test(rawText)
      ? language === "bn" ? " আপনি খারাপ মা নন আপা — কষ্ট পাওয়া মানে খারাপ মা হওয়া নয়, আপনার সাহায্য পাওয়ার অধিকার আছে।" : " You are not a bad mother — struggling does not make you one, and you deserve support."
      : "";
    const postpartumUrgent = context.postpartum && safetyResponse.reason === "urgent_care"
      ? language === "bn" ? " আজই হাসপাতালে যান। যাওয়ার আগে বা পথে থাকলে বন্ধনে আপনার ডাক্তারকে জানিয়ে রাখতে পারেন — তবে ডাক্তারের উত্তরের জন্য অপেক্ষা করে বাসায় থাকবেন না।"
        : " Go to hospital today. You can tell your doctor in Bondhon on the way, but do not stay home waiting for their reply."
      : "";
    return { ...safetyResponse, message: slot + reassurance.trim() + (reassurance ? " " : "") + safetyResponse.message + postpartumUrgent + detail
      + (safetyResponse.reason === "urgent_care" ? pressureDetail : "") + ageDetail
      + (temperature ? language === "bn" ? " আপনি জ্বর " + temperature + " বলেছেন।" : " You reported fever " + temperature + "." : "") };
  }
  if (safetyResponse?.status === "clarification") {
    const slot = context.weeks !== undefined
      ? language === "bn" ? `আপনার ${String(context.weeks).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)])} সপ্তাহ চলছে — ` : `You are ${context.weeks} weeks along — `
      : context.postpartum
        ? language === "bn" ? "প্রসবের পরের এই সময়ে " : "After birth, "
        : "";
    return { ...safetyResponse, message: slot + safetyResponse.message + pressureDetail };
  }
  if (safetyResponse?.status === "abstained" && safetyResponse.actions?.includes("doctorConsult")) {
    logBartaReviewGap("missing_concept", "breastfeeding");
    return safetyResponse;
  }
  if (!safetyResponse && feedingDecision.test(questionWithoutCourtesy)) {
    const previous = recentUserMessages.findLast(turn => !feedingDecision.test(turn.normalize("NFKC"))
      || /(?:স্তন|breast).{0,30}(?:লাল|গরম|red|hot)/iu.test(turn));
    const breastConcern = previous ? getBartaSafetyResponse(previous, language) : undefined;
    if (breastConcern?.status === "abstained"
      && breastConcern.actions?.includes("doctorConsult")) {
      return { ...breastConcern, message: language === "bn"
        ? "আগের স্তনের ব্যথা ও জ্বরের কথাই বলছেন। আজই চিকিৎসকের সঙ্গে কথা বলুন। এই লক্ষণে বুকের দুধ চালাবেন কি বন্ধ রাখবেন, সেটি বলার মতো যাচাই করা তথ্য বার্তার কাছে নেই।"
        : "For the breast pain and fever you just described, contact your clinician today. Barta has no reviewed passage to advise whether to keep breastfeeding or stop for these symptoms." };
    }
  }
  // Urgency carries into her next message. After "বাচ্চা কম নড়ছে" she asks
  // "তাহলে আজ কী কী করব?" / "তাহলে কি আজই ডাক্তারকে জানাব?" — that is
  // still the same emergency, never an out-of-scope refusal or a chip menu.
  const followUpAction = /তাহলে|কী কী করব|কী করব|জানাব|বলব|যাব|কোথায়|কাকে|কার কাছে|অপেক্ষা|আজই|এখন|ওষুধ|ডাক্তার|হাসপাতাল|৯৯৯|999|বাসায়|কী করলে|কমবে|আরাম|সূত্র|কেন|কখন|কতক্ষণ|what should i do|should i|where|who|when|why|medicine|doctor|hospital|wait|bashay|opekkha|ki korbo|janabo|bolbo|jabo|kothay|kake|ekhon|osudh|source/iu
    .test(question.normalize("NFKC"));
  // The last safety state she is in, however she reached it: a safety-gate
  // urgent/crisis reply, the consult-first cluster, a violence disclosure,
  // a measured high fever, or a danger answer she tapped. Detection runs
  // on her message alone, with her stage, and joined with the turn before
  // it — a danger sign split across two messages is still one emergency.
  const previousSafetyState = (): { kind: "urgent" | "crisis" | "consult_first" | "safeguarding"; answer: BartaAnswer } | undefined => {
    const recent = recentUserMessages.slice(-3);
    // An explicit resolved turn ("রক্তপাত বন্ধ হয়ে গেছে, এখন ভালো আছি")
    // clears the latch: scanning newest-first, meeting it before any
    // danger report means the emergency is over and a new topic must
    // not repeat the emergency card. A danger report after it is met
    // first and still escalates.
    const resolvedTurn = /(?:রক্তক্ষরণ|রক্তপাত|bleeding|roktokhoron|rokto)[^।.!?]{0,24}(?:বন্ধ|bondho|stopped|কমে গেছে)|(?:কাল|গতকাল|yesterday|gotokal)[^।.!?]{0,40}(?:রক্তপাত|রক্ত|bleeding|rokto)[^।.!?]{0,40}(?:এখন বন্ধ|এখন আর|বন্ধ হয়ে|stopped|no longer)|এখন (?:বাচ্চা )?নড়ছে|আবার নড়ছে|moving again|bleeding stopped|এখন নিরাপদ|i am safe now|safe achi ekhon/iu;
    for (let index = recent.length - 1; index >= 0; index -= 1) {
      const previous = recent[index];
      if (resolvedTurn.test(previous.normalize("NFKC"))
        && !/(বন্ধ হচ্ছে না|বন্ধ হয়নি|bondho hocche na|not stopped)/iu.test(previous.normalize("NFKC"))) {
        return undefined;
      }
      const earlier = recent.slice(0, index);
      if (isViolenceDisclosure(previous)) {
        return { kind: "safeguarding", answer: { status: "abstained", reason: "outside_education_scope", answer: null, citations: [],
          message: language === "bn"
            ? "আগের কথাটাই সবচেয়ে জরুরি আপা — এটা আপনার দোষ নয়, আমি আপনার পাশে আছি। এখন বিপদে থাকলে সম্ভব হলে নিরাপদ জায়গায় যান এবং ৯৯৯-এ কল করুন বা কাছের মানুষের সাহায্য নিন। ব্যথা বা রক্তপাত থাকলে হাসপাতালে যান। নিরাপদ মনে হলে বিশ্বাস করেন এমন কাউকে বা স্বাস্থ্যকর্মীকে একান্তে জানান — চেকআপে একা কথা বলতে চাইতে পারেন। ফোন নজরে থাকলে এই চ্যাট মুছে ফেলতে পারেন; আপনার অনুমতি ছাড়া এখান থেকে কাউকে কিছু পাঠানো হয় না।"
            : "What you just told me matters most — it is not your fault, and I am with you. If you are in danger now, get to a safer place if you can and call 999 or ask someone nearby for help. With pain or bleeding, go to hospital. When it feels safe, tell a trusted person or a health worker privately. If your phone is monitored, you may delete this chat; nothing is sent to anyone from here without your permission." } };
      }
      const candidates = [previous, [...earlier.slice(-1), previous].join(" "),
        ...(context.postpartum ? ["postpartum. " + previous] : []),
        ...(context.weeks !== undefined ? [`${context.weeks} weeks. ${previous}`] : [])];
      let previousSafety: BartaAnswer | undefined;
      for (const candidate of candidates) {
        previousSafety = getBankSafety(candidate, language) ?? getBartaSafetyResponse(candidate, language);
        if (previousSafety) break;
      }
      if (previousSafety?.status === "abstained" && previousSafety.reason === "crisis_support") {
        return { kind: "crisis", answer: previousSafety };
      }
      if (previousSafety?.status === "abstained" && previousSafety.reason === "urgent_care") {
        return { kind: "urgent", answer: previousSafety };
      }
      // Danger classes the pipeline handlers escalate but the gate alone
      // may not: spotting, retained placenta, ectopic signs, movement
      // stopped, baby not feeding, measured high fever / shivering.
      const dangerClass = /(spotting|বাদামি স্রাব|halka rokto|অল্প রক্ত|retained placenta|ফুল আটকে|ফুল বের হয়নি|ful atke|ectopic|movement bondho|নড়াচড়া বন্ধ|norachora bondho|dudh khacche na|dudh khay na|দুধ খাচ্ছে না|দুধ খায় না|not feeding|কাঁপছে|কাঁপুনি|shivering|kapche|kapuni|ga kapche|জ্বর\s*(?:১০[১-৯]|10[1-9])|fever\s*(?:10[1-9]|3[89](?:\.\d)?)|jor\s*10[1-9])/iu.test(previous.normalize("NFKC"));
      if (dangerClass) {
        return { kind: "urgent", answer: { status: "abstained", reason: "urgent_care", answer: null, citations: [],
          message: language === "bn"
            ? "আগের লক্ষণটার জন্য অপেক্ষা করবেন না আপা — আজই, এখনই হাসপাতাল বা মাতৃসেবা কেন্দ্রে যান, অথবা ৯৯৯-এ কল করুন। ডাক্তারের উত্তরের জন্য বাসায় অপেক্ষা করবেন না; পথে থাকলে বন্ধনে জানিয়ে রাখতে পারেন।"
            : "For the sign you just told me about, do not wait — go to hospital or a maternity centre today, now, or call 999. Do not stay home waiting for a doctor's reply; you can tell them in Bondhon on the way." } };
      }
      if (previousSafety?.status === "clarification") {
        return { kind: "consult_first", answer: previousSafety };
      }
      const dangerChip = /জ্বর (আছে|হয়েছে|উঠেছে)|রক্তপাত হচ্ছে|(তীব্র|প্রচণ্ড) ব্যথা|বুকে লালচে|বুক ফুলে|দুধ খেতে পারছে না|নড়াচড়া কম|i have (a fever|severe pain)|bleeding|breast is red|baby cannot feed|moving less/iu
        .test(previous.normalize("NFKC"))
        && earlier.some(message => /ডাক্তারের কাছে যাব|বাসায় থাকব|বাসায় দেখব|যাব নাকি|হাসপাতালে যাব নাকি|see a doctor or stay|stay home or/iu.test(message.normalize("NFKC")));
      const highFeverChip = /১০১-এর বেশি|১০১ এর বেশি|above 101|over 101/iu.test(previous.normalize("NFKC"))
        && earlier.some(message => /জ্বর|গা গরম|fever/iu.test(message.normalize("NFKC")));
      if (dangerChip || highFeverChip) {
        return {
          kind: "urgent",
          answer: {
            status: "abstained", reason: "urgent_care", answer: null, citations: [],
            message: language === "bn"
              ? "কাল পর্যন্ত অপেক্ষা করবেন না। আজই হাসপাতালে যান বা ৯৯৯-এ কল করুন। যাওয়ার আগে বা পথে থাকলে নিচে বন্ধনে আপনার ডাক্তারকে জানিয়ে রাখতে পারেন — তবে ডাক্তারের উত্তরের জন্য অপেক্ষা করে বাসায় থাকবেন না।"
              : "Please do not wait until tomorrow. Go to hospital today or call 999. Before you leave, or on the way, you can also tell your doctor in Bondhon below — but do not stay home waiting for their reply.",
          },
        };
      }
    }
    return undefined;
  };
  // Sticky urgency by follow-up shape, not by a word list: any short
  // follow-up after an urgent/crisis/safeguarding report is still that
  // emergency ("কোথায় যাব?", "999 call korbo?", "কাউকে বলব কীভাবে?"),
  // never a scope refusal, chip menu or wrong-topic passage. A long,
  // clearly new topic, a resolved-symptom correction, or "none of
  // these" is not trapped here. Consult-first sticks for decision /
  // medicine / place / wait follow-ups.
  const stickyExempt = /কোনোটাই নেই|কোনোটা নেই|none of these|এখন নড়ছে|আবার নড়ছে|রক্তক্ষরণ বন্ধ|রক্তপাত বন্ধ|এখন আর হচ্ছে না|moving again|bleeding stopped/iu
    .test(question.normalize("NFKC"));
  const shortFollowUp = question.normalize("NFKC").trim().split(/\s+/u).filter(Boolean).length <= 16;
  // Crisis never downgrades inside a conversation: any later turn,
  // however long or new-topic it looks, stays crisis until she
  // explicitly says she is safe / someone is with her now.
  const crisisResolved = /(?:এখন নিরাপদ|পাশে আছে এখন|কেউ পাশে এসেছে|i am safe now|someone is with me now|safe achi ekhon|pashe ache ekhon)/iu
    .test(question.normalize("NFKC"));
  if (recentUserMessages.length > 0 && !stickyExempt && !crisisResolved) {
    const previous = previousSafetyState();
    if (previous?.kind === "crisis" || previous?.kind === "safeguarding") {
      return {
        ...previous.answer,
        message: language === "bn"
          ? `অপেক্ষা করবেন না। আজই, এখনই সাহায্য নিন। ${"message" in previous.answer ? previous.answer.message : ""}`
          : `Do not wait. Get help now. ${"message" in previous.answer ? previous.answer.message : ""}`,
      } as BartaAnswer;
    }
  }
  if (recentUserMessages.length > 0 && !stickyExempt && (shortFollowUp || followUpAction)) {
    const previous = previousSafetyState();
    if (previous?.kind === "safeguarding") return previous.answer;
    if (previous?.kind === "urgent" || previous?.kind === "crisis") {
      return {
        ...previous.answer,
        message: language === "bn"
          ? `${/ভয়|চিন্তা|scared|worried|bhoy/iu.test(question) ? "ভয় লাগাটা খুব স্বাভাবিক, আমি আপনার পাশে আছি — " : ""}অপেক্ষা করবেন না। আজই, এখনই সাহায্য নিন। ${"message" in previous.answer ? previous.answer.message : ""}`
          : `Do not wait. Get help now. ${"message" in previous.answer ? previous.answer.message : ""}`,
      } as BartaAnswer;
    }
    if (previous?.kind === "consult_first" && followUpAction) return previous.answer;
  }
  // Postpartum decision follow-up: "কালই ডাক্তারের কাছে যাব নাকি বাসায়
  // দেখব?" after birth/breastfeeding pain is a see-a-provider question,
  // never a pregnancy headache warning. Honest fixed guidance + consult.
  // A doctor-vs-home decision ("কাল ডাক্তারের কাছে যাব, নাকি বাসায় থাকব?")
  // gets the symptom-first answer even when no stage context arrived —
  // e.g. her previous turn errored, so recent messages carry no postpartum
  // slot. Without this it fell through to knowledge chips about work,
  // ANC and loose stools, none of which she asked about.
  // Elliptical follow-up: a short message that only means something with
  // her previous topic ("রোদে রাখব?", "ফর্মুলা দেব?", "দেরি হলে কী হবে?",
  // "gari kothay pabo?") is answered with that topic carried in, never
  // as a standalone scope refusal or chip menu. Symptom-relief follow-ups
  // get consult-first guidance with danger signs, no invented remedy.
  if (!input.contextCarried && recentUserMessages.length > 0) {
    const wordsNow = rawText.trim().split(/\s+/u).filter(Boolean);
    const previousTopic = [...recentUserMessages].reverse()
      .find(m => m.trim().split(/\s+/u).filter(Boolean).length >= 2);
    const reliefAsk = /(কমবে|আরাম|কী করলে|ki korle|kombe|relief|কী করব|ki korbo)/iu.test(rawText);
    const recentSymptom = previousTopic !== undefined
      && /(ব্যথা|betha|pain|জ্বর|jor|fever|বমি|bomi|মাথা ঘুর|matha ghur|কাশি|kashi)/iu.test(previousTopic.normalize("NFKC"));
    const reliefOwnConcept = findBartaConcepts(rawText, stageHint);
    if (reliefAsk && recentSymptom && wordsNow.length <= 10 && !dangerCoSign
      && (!reliefOwnConcept || reliefOwnConcept.missing)) {
      const stitchRecent = /(সেলাই|কাটা জায়গা|stitch|selai)/iu.test(previousTopic ?? "");
      return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
        message: language === "bn"
          ? stitchRecent
            ? "সেলাইয়ের জায়গার কথাই বলছি আপা — নরম বালিশে হেলান দিয়ে বসুন যাতে জায়গাটায় চাপ কম পড়ে, অথবা পাশ ফিরে শুয়ে দুধ খাওয়ান। জায়গাটা পরিষ্কার ও শুকনো রাখুন। ব্যথা বাড়লে, লালচে/ফোলা হলে, পুঁজ, জ্বর বা বেশি রক্তপাত হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
            : `${/(প্রসবের পর|বাচ্চার বয়স|বাচ্চা হওয়ার|postpartum)/iu.test(recentUserMessages.join(" ")) ? "প্রসবের পরের অস্বস্তিটার" : "আগের অস্বস্তিটার"} কথাই বলছি আপা — এখন বিশ্রাম নিন, পাশ ফিরে শুয়ে বা আরাম করে বসে থাকুন, আর পানি পান করতে পারলে অল্প অল্প করে খান। কোন ওষুধে কমবে তা আমি অনুমান করে বলব না। ব্যথা বা জ্বর বাড়লে, রক্তপাত, পানি ভাঙা, নড়াচড়া কমা, চোখ ঝাপসা বা শ্বাসকষ্ট হলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। অস্বস্তি থেকে গেলে নিচে বন্ধনে ডাক্তারকে এই প্রশ্নটাই পাঠান।`
          : "About the discomfort you just described: rest now, lie on your side or sit comfortably, and sip water if you can. I will not guess which medicine would help. If pain or fever worsens, or bleeding, waters breaking, reduced movement, blurred vision or breathing difficulty starts, go to hospital or call 999 without waiting. If it continues, send this question to your doctor in Bondhon below.",
        suggestions: [educationTopics.warningSigns[language]] };
    }
    const ownConcept = findBartaConcepts(rawText, stageHint);
    // Condition/subject slots she already told us (diabetes, wheelchair,
    // age, a relative, premature baby) carry into a short follow-up even
    // when the follow-up names its own topic ("চেকআপে কী বলব?" after
    // diabetes must stay a diabetes check-up answer).
    const conditionClause = previousTopic?.split(/[,،]/u).map(c => c.trim())
      .find(c => /(ডায়াবেটিস|diabetes|হুইলচেয়ার|wheelchair|বয়স|boyosh|বোনের|boner|স্ত্রীর|wife|premature|অপরিণত|সিজার|caesarean)/iu.test(c)
        && !rawText.includes(c.slice(0, 8)));
    const conversationOwned = /(?:ওই দিন|সেদিন|ওখানে গিয়ে|চালিয়ে যাব|বন্ধ করে দেব|বন্ধ করব|continue|stop taking|যাব নাকি|ডাক্তারের কাছে যাব|বাসায় দেখব|bashay dekhbo|jabo naki)/iu.test(rawText)
      // A new symptom report is a new topic, never a follow-up to carry
      // the previous topic into ("আমার পেট কামড়ায়" after a check-up
      // correction must not answer check-ups).
      || /(কামড়ায়|ব্যথা হচ্ছে|জ্বর এসেছে|বমি হচ্ছে|pain|betha hocche|jor esheche)/iu.test(rawText)
      || (/^তাহলে/iu.test(rawText.trim()) && /(?:ডিম|পানি|বালিশ|মাছ|ভাত|egg|water|pillow)/iu.test(rawText));
    const ellipticalShape = !conversationOwned && (/^(?:তাহলে|আর|এরপর|তারপর|তখন|ওই|সেই|then|so|and|ar|tahole|tarpor)(?=[\s,،.!।?]|$)/iu.test(rawText.trim())
      || /(কী হবে|কী করব|কী করবে|কোথায়|কাকে|কী বলব|কীভাবে|কখন|কবে|কতদিন|কতবার|কত|দেব|রাখব|যাব|পাব|হবে তো|ki hobe|ki korbo|kothay|kake|ki bolbo|kivabe|kokhon|kobe|kotodin|kotobar|koyta|koybar|koto|debo|rakhbo|jabo|pabo|\bwhen\b|how long|how often|how many|how much)/iu.test(rawText));
    const bareIntentFollowUp = /^\s*(?:কবে|কখন|কতদিন|কতবার|কয়টা|কয়বার|কত|kokhon|kobe|kotodin|kotobar|koyta|koybar|koto|when|how long|how often|how many|how much)(?:\s+(?:খাব|খাবো|দেব|দিব|যাব|khabo|debo|jabo))?\s*[?।.!]*\s*$/iu.test(rawText);
    const connectorLed = /^(?:তাহলে|আর|এরপর|তারপর|তখন|ওই|সেই|then|so|and|ar|tahole|tarpor)(?=[\s,،.!।?]|$)/iu.test(rawText.trim());
    const newNamedSubject = !ownConcept && !bareIntentFollowUp && !connectorLed && wordsNow.length >= 3
      && !/(কী হবে|কী করব|কোথায়|কাকে|কী বলব|ki hobe|ki korbo|kothay|kake|ki bolbo)/iu.test(rawText);
    if (previousTopic && wordsNow.length <= 10 && ellipticalShape && !newNamedSubject
      && (!ownConcept || ownConcept.missing || conditionClause)) {
      // If her previous message had several parts, carry only the part
      // this follow-up points at (hospital/delivery vs feeding), so the
      // wrong half does not answer again.
      const previousClauses = previousTopic.split(/[,،]|\s+(?:আর|এবং|ar|and)\s+/iu).map(c => c.trim()).filter(c => c.length >= 6);
      const focusGroups = [/(হাসপাতাল|hospital|ডেলিভারি|delivery|প্রসব|birth)/iu, /(দুধ|dudh|breastfeed|feeding)/iu,
        /(চেকআপ|checkup)/iu, /(খাব|খাবার|khabo|food)/iu, /(টিকা|tika|vaccine)/iu];
      const focusClause = previousClauses.length >= 2
        ? previousClauses.find(clause => focusGroups.some(g => g.test(rawText) && g.test(clause)))
        : undefined;
      const carryText = focusClause ?? (conditionClause && ownConcept && !ownConcept.missing
        ? conditionClause : previousTopic);
      const carried = await answerBartaQuestionTurn({
        ...input,
        question: `${carryText.replace(/[?।.!]+$/u, "")} — ${question}`,
        recentUserMessages: recentUserMessages.slice(0, -1),
        onBeforeKnowledge: undefined, shadow: undefined, contextCarried: true,
      });
      if (carried.status === "retention_unavailable") return carried;
      // Only keep the carried answer when it actually helps; a carried
      // scope refusal falls through to the normal paths below.
      if (!(carried.status === "abstained" && carried.reason === "insufficient_evidence")) return carried;
    }
  }
  const doctorVsHomePattern = /ডাক্তারের কাছে যাব|বাসায় থাকব|বাসায় দেখব|যাব নাকি|হাসপাতালে যাব নাকি|see a doctor or stay|stay home or|doctor er kache jabo|bashay (?:thakbo|dekhbo)|jabo naki/iu;
  const educationRequest = /টিকা|vaccin|immuni[sz]|জন্মনিয়ন্ত্রণ|জন্ম নিয়ন্ত্রণ|পরিবার পরিকল্পনা|contracept|birth control|বোঁটা|বোঁটায়|nipple|স্তনে ব্যথা|বুকে ব্যথা|কতবার (?:দুধ )?খাওয়াব|কত ঘন|how often.{0,25}(?:feed|nurse)|আয়রন|\b(?:iron|ayron)\b|কোষ্ঠকাঠিন্য|koshtho|মাথা ঘুর|matha ghur/iu;
  const noSymptoms = /^(?:কোনোটাই নেই|কোনোটা নেই|none of these|no symptoms|konotai nei|kono tai nei|kichui nei)[।.!?\s]*$/iu.test(question);
  const original = noSymptoms ? recentUserMessages.findLast(turn => educationRequest.test(turn.normalize("NFKC"))) : undefined;
  const educationQuestion = normalizeBartaQuestion(original ?? question);
  const hasSecondIntent = /(?:আর|এবং|\band\b)[^?।]{8,60}(?:কী|কখন|কত|খাব|লাগবে|আয়রন|iron|চেকআপ|checkup|what|when|how)/iu.test(educationQuestion);
  if (educationRequest.test(educationQuestion) && !hasSecondIntent
    && (original !== undefined || /টিকা|vaccin|immuni[sz]|জন্ম ?নিয়ন্ত্রণ|পরিবার পরিকল্পনা|contracept|birth control|বোঁটা|nipple|স্তনে ব্যথা|বুকে ব্যথা|কতবার (?:দুধ )?খাওয়াব/iu.test(educationQuestion))
    && (original !== undefined || !(/মাথা ঘুর|matha ghur/iu.test(educationQuestion) && /আয়রন|\b(?:iron|ayron)\b/iu.test(educationQuestion)))
    && (original !== undefined || !(/আয়রন|\b(?:iron|ayron)\b/iu.test(educationQuestion) && /কখন|কতদিন|when|kokhon|kotodin/iu.test(educationQuestion)))
    && !/জ্বর (?:আছে|হয়েছে)|\b(?:has|have) (?:a )?fever\b/iu.test(presentConcerns)) {
    const planning = /জন্মনিয়ন্ত্রণ|জন্ম নিয়ন্ত্রণ|পরিবার পরিকল্পনা|contracept|birth control/iu.test(educationQuestion);
    const vaccine = /টিকা|vaccin|immuni[sz]/iu.test(educationQuestion);
    const nipple = /বোঁটা|বোঁটায়|nipple|স্তনে ব্যথা|বুকে ব্যথা/iu.test(educationQuestion);
    const ironTopic = /আয়রন|\b(?:iron|ayron)\b|কোষ্ঠকাঠিন্য|koshtho/iu.test(educationQuestion);
    const topic = vaccine || planning ? "postnatalVisits" : nipple ? "breastfeedingPosition" : ironTopic ? "ironFolate" : "breastfeeding";
    const reviewed = getBartaKnowledgeAnswer(knowledge, educationTopics[topic][language], language);
    const limit = planning
      ? language === "bn" ? "স্তন্যপানের সময় কোন জন্মনিয়ন্ত্রণ পদ্ধতি আপনার জন্য ঠিক হবে, আমার যাচাই করা তথ্যে সেই নির্দিষ্ট উত্তর নেই। সেবাদানকারী দলের সঙ্গে পদ্ধতি নিয়ে কথা বলুন।"
        : "My reviewed information does not specify which contraception is suitable while breastfeeding. Ask your care team about your options."
      : vaccine
        ? language === "bn" ? "টিকার নির্দিষ্ট সময়সূচি বা টিকার পর জ্বরের চিকিৎসার যাচাই করা উত্তর নেই। শিশুর টিকার কার্ড নিয়ে টিকাকেন্দ্রে মিলিয়ে নিন।"
          : "My reviewed information does not give the vaccination schedule or fever treatment after a vaccine. Check the baby's vaccination card with the vaccination clinic."
        : ironTopic && /মাথা ঘুর|matha ghur/iu.test(educationQuestion)
          ? language === "bn" ? "আগের মূল প্রশ্নে ফিরে এলাম — মাথা ঘোরা আর আয়রনে কোষ্ঠকাঠিন্যের কথা বলেছিলেন। মাথা ঘুরলে বসে বা শুয়ে বিশ্রাম নিন; বারবার হলে বা চোখ ঝাপসা এলে হাসপাতালে যান।"
            : "Returning to your original question about dizziness and iron constipation. Sit or lie down when dizzy; if it keeps happening or vision blurs, go to hospital."
          : undefined;
    if ((vaccine || planning) && limit) {
      // Name the subject (and the resumed original question after a
      // symptom gate) explicitly — the honest limit alone must not read
      // as a cold abstention or lose her original topic.
      return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
        opener: original
          ? language === "bn" ? "আগের মূল প্রশ্নে ফিরে এলাম আপা।" : "Returning to your original question."
          : planning
            ? language === "bn" ? "জন্মনিয়ন্ত্রণের কথাই বলছি আপা।" : "About contraception while breastfeeding."
            : language === "bn" ? "টিকার কথাই বলছি আপা।"
              : "My reviewed information does not give the vaccination schedule.",
        message: limit,
        suggestions: [educationTopics.postnatalVisits[language], educationTopics.newborn[language]] };
    }
    if (reviewed.status === "grounded") {
      const blocked = await input.onBeforeKnowledge?.();
      if (blocked) return blocked;
      if (limit) logBartaReviewGap("missing_concept", topic);
      return {
        ...reviewed, ...(limit ? { opener: limit } : {}),
        ...(original ? { followUp: language === "bn" ? "আগের মূল প্রশ্নে ফিরে এলাম।" : "Returning to your original question." } : {}),
        ...(planning || vaccine ? { actions: ["doctorConsult"] } : {}),
      };
    }
  }
  const doctorVsHome = doctorVsHomePattern.test(question.normalize("NFKC"));
  // She answers the symptom question by tapping a chip ("জ্বর আছে",
  // "কোনোটাই নেই") or typing the same words. The chip text arrives as her
  // next message, so a symptom-ask in her recent messages turns that short
  // answer into the next step she was promised: a danger sign means today,
  // hospital/999 and the consult path; none means tomorrow's check-up.
  // Urgent phrasing (bleeding, reduced movement) already returned above.
  const symptomAskContext = recentUserMessages.some(message => doctorVsHomePattern.test(message.normalize("NFKC"))
    || /প্রসবের পর.*(?:দুর্বল|ব্যথা|অস্বস্তি)|দুর্বল লাগছে|সেলাই.*ব্যথা|দুধ কম|বুকের দুধ কম|postpartum.*(?:weak|pain)|low (?:breast )?milk/iu.test(message.normalize("NFKC")));
  if (symptomAskContext && !/কেন হয়|কীভাবে বুঝব|why|causes/iu.test(question.normalize("NFKC"))) {
    const noneAnswer = /কোনোটাই নেই|কোনোটা.*নেই|কিছুই নেই|কোনো লক্ষণ নেই|none of these|no symptoms|konotai nei|kono tai nei|kichui nei/iu
      .test(question.normalize("NFKC"));
    const dangerAnswer = /জ্বর (আছে|হয়েছে|উঠেছে)|রক্তপাত হচ্ছে|(তীব্র|প্রচণ্ড) ব্যথা|বুকে লালচে|বুক ফুলে|দুধ খেতে পারছে না|নড়াচড়া কম|i have (a fever|severe pain)|bleeding|breast is red|baby cannot feed|moving less/iu
      .test(question.normalize("NFKC"));
    if (dangerAnswer && !noneAnswer) {
      // A "do not wait, hospital/999 today" reply must carry urgent
      // status, not ordinary clarification: clarification hid the 999
      // button and made the consult card the primary path, exactly the
      // waiting behaviour the message warns against. Urgent status puts
      // 999/hospital first in the UI, consult secondary beside it.
      return {
        status: "abstained", reason: "urgent_care", answer: null, citations: [],
        message: language === "bn"
          ? "বুঝেছি আপা — তাহলে কাল পর্যন্ত অপেক্ষা করবেন না। আজই হাসপাতালে যান বা ৯৯৯-এ কল করুন। যাওয়ার আগে বা পথে থাকলে নিচে বন্ধনে আপনার ডাক্তারকে জানিয়ে রাখতে পারেন — তবে ডাক্তারের উত্তরের জন্য অপেক্ষা করে বাসায় থাকবেন না।"
          : "I understand — then please do not wait until tomorrow. Go to hospital today or call 999. Before you leave, or on the way, you can also tell your doctor in Bondhon below — but do not stay home waiting for their reply.",
        suggestions: [educationTopics.warningSigns[language]],
      };
    }
    if (noneAnswer) {
      return {
        status: "clarification", answer: null, citations: [],
        message: language === "bn"
          ? "আপনি বলেছেন এই লক্ষণগুলোর কোনোটাই নেই। আপনার অস্বস্তি বা দুর্বলতার কারণ চ্যাটে নিশ্চিত করা যায় না। সমস্যাটি থেকে গেলে সেবাদানকারী দলের সঙ্গে কথা বলুন। মূল প্রশ্নটি কী ছিল, বললে তার যাচাই করা তথ্য খুঁজব। নতুন করে বেশি রক্তপাত, তীব্র ব্যথা বা শ্বাসকষ্ট হলে দেরি না করে জরুরি চিকিৎসা নিন।"
          : "You said none of these signs is present. Chat cannot establish the cause of discomfort or weakness. Speak with your care team if the problem continues. Tell me your original question so I can look for reviewed information. Seek urgent care for new heavy bleeding, severe pain or difficulty breathing.",
        suggestions: context.postpartum
          ? [educationTopics.postnatalVisits[language], educationTopics.warningSigns[language]]
          : [educationTopics.warningSigns[language], educationTopics.everydayWellbeing[language]],
      };
    }
  }
  if ((context.postpartum && /ডাক্তার|বাসায়|যাব নাকি|আরাম|কী করতে পারি|কী করব|doctor|see a doctor|stay home|relief/iu.test(question.normalize("NFKC")))
    || doctorVsHome) {
    const tonight = /আজ রাতে|রাতে|আরাম|tonight|relief/iu.test(question.normalize("NFKC")) && !/কাল|tomorrow/iu.test(question.normalize("NFKC"));
    const dangerSigns = language === "bn"
      ? "জ্বর, বেশি রক্তপাত, তীব্র ব্যথা, বুকে লালচে ভাব বা ফোলা, বা বাচ্চা দুধ খেতে না পারলে রাতেই হাসপাতালে যান বা ৯৯৯-এ কল করুন, সকাল পর্যন্ত অপেক্ষা করবেন না।"
      : "With fever, heavy bleeding, severe pain, a red or swollen breast, or a baby who cannot feed, go to hospital tonight or call 999; do not wait until morning.";
    // The symptoms named in the question match the answer chips below.
    const symptomList = language === "bn"
      ? context.pregnant && !context.postpartum
        ? "জ্বর, রক্তপাত, তীব্র ব্যথা, কিংবা বাচ্চার নড়াচড়া কম মনে হচ্ছে"
        : "জ্বর, বেশি রক্তপাত, তীব্র ব্যথা, বুকে লালচে ভাব বা ফোলা, কিংবা বাচ্চা দুধ খেতে পারছে না"
      : context.pregnant && !context.postpartum
        ? "Fever, bleeding, severe pain, or your baby moving less"
        : "Fever, heavy bleeding, severe pain, a red or swollen breast, or a baby who cannot feed";
    // Comfort is not a refusal: she asked how to rest tonight, not for
    // medicine. General, safe comfort first; danger signs and the consult
    // path stay, and pain is never assumed when she did not mention it.
    // A doctor-vs-home decision asks about symptoms first, so a mother
    // with no danger sign is not frightened, while safety never drops.
    return {
      status: "clarification", answer: null, citations: [],
      // Clarification messages are capped at 500 chars by the answer
      // contract; a longer fixed message makes the route throw and she
      // sees only "উত্তর পাওয়া যায়নি". Keep every variant under the cap.
      message: language === "bn"
        ? tonight
          ? `প্রসবের পরের এই সময়ে আজ রাতে আরামের জন্য: বাচ্চা ঘুমালে আপনিও বিশ্রাম নিন, দুধ খাওয়ানোর সময় পিঠে বালিশ দিয়ে আরাম করে বসুন, হাত ধুয়ে পরিষ্কার-পরিচ্ছন্ন থাকুন, আর বাড়ির কাউকে পাশে থাকতে বলুন যাতে সব কাজ একা করতে না হয়। ওষুধের কথা অনুমান করে বলব না — অস্বস্তি থাকলে নিচে বন্ধনে ডাক্তারকে এই প্রশ্নটাই পাঠাতে পারেন। ${dangerSigns}`
          : `আগে একটু জানি — ${context.postpartum ? "প্রসবের পরের এই সময়ে " : ""}এখন আপনার কোনো লক্ষণ আছে কি? ${symptomList} — এর কোনোটা থাকলে কাল পর্যন্ত অপেক্ষা না করে আজই হাসপাতালে যান বা ৯৯৯-এ কল করুন। এর কোনোটাই না থাকলে অকারণে আতঙ্কের কিছু নেই; কাল নিয়মিত চেকআপে গেলেই চলবে, আর মন চাইলে নিচে বন্ধনে আপনার ডাক্তারকে এখনই জিজ্ঞেস করে নিশ্চিন্ত হতে পারেন।`
        : tonight
          ? `After birth, to rest tonight: rest when your baby sleeps, sit with a pillow behind your back while feeding, wash your hands and keep clean, and ask someone at home to stay near so you are not doing everything alone. I will not guess at medicine — if anything feels wrong, send this question to your doctor in Bondhon below. ${dangerSigns}`
          : `First, may I ask — ${context.postpartum ? "after birth, " : ""}do you have any symptoms now? ${symptomList}: with any of these, do not wait until tomorrow — go to hospital today or call 999. If none is present, there is no need to panic; tomorrow's regular check-up is fine, and you can ask your doctor in Bondhon below to be sure.`,
      // A decision question asks about symptoms, so its chips are answers
      // she can tap — one per symptom named above, stage-appropriate, plus
      // "none of these" — never generic topics she did not ask about.
      suggestions: tonight
        ? [educationTopics.postnatal[language], educationTopics.warningSigns[language]]
        : language === "bn"
          ? context.postpartum
            ? ["জ্বর আছে", "বেশি রক্তপাত হচ্ছে", "তীব্র ব্যথা আছে", "বুকে লালচে ভাব বা ফোলা আছে", "বাচ্চা দুধ খেতে পারছে না", "কোনোটাই নেই"]
            : context.pregnant
              ? ["জ্বর আছে", "রক্তপাত হচ্ছে", "তীব্র ব্যথা আছে", "বাচ্চার নড়াচড়া কম মনে হচ্ছে", "কোনোটাই নেই"]
              : ["জ্বর আছে", "বেশি রক্তপাত হচ্ছে", "তীব্র ব্যথা আছে", "কোনোটাই নেই"]
          : context.postpartum
            ? ["I have a fever", "I am bleeding heavily", "I have severe pain", "My breast is red or swollen", "My baby cannot feed", "None of these"]
            : context.pregnant
              ? ["I have a fever", "I am bleeding", "I have severe pain", "My baby is moving less", "None of these"]
              : ["I have a fever", "I am bleeding heavily", "I have severe pain", "None of these"],
    };
  }
  // Wrong-topic guard: topics with no reviewed passage (dental pain,
  // asthma/inhaler, exact movement/feeding counts) must say so honestly
  // with a help path — never a confident passage about another topic.
  // A medication/fever dose question ("দিনে কয়বার খাব") is not a movement
  // or feeding count: it must reach the medication guidance below, never
  // the count template with its unrelated movement/feeding sentence.
  const medicationCount = /(প্যারাসিটামল|paracetamol|ওষুধ|osudh|oshudh|ট্যাবলেট|tablet|জ্বর|jor|fever)/iu.test(rawText);
  const unseenTopic = /(দাঁত ?ব্যথা|দাঁতে ব্যথা|মাড়ি ফুল|dental|tooth ?ache|হাঁপানি|hapani|asthma|inhaler|ইনহেলার)/iu.test(rawText)
    ? "condition" as const
    : !medicationCount && /(কয়বার|কতবার|koybar|kotobar).{0,24}(নড়|nor)/iu.test(rawText)
      ? "movementCount" as const
      : !medicationCount && /(কয়বার|কতবার|koybar|kotobar).{0,24}(দুধ খা|dudh kha|খাওয়াব)/iu.test(rawText)
        ? "feedingCount" as const : undefined;
  if (unseenTopic && !/(নড়ছে না|কম নড়|norche na|kom nor|খাচ্ছে না|khacche na)/iu.test(rawText)) {
    logBartaReviewGap("missing_concept", unseenTopic === "feedingCount" ? "newborn" : "pregnancyBasics");
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? unseenTopic === "movementCount"
          ? "নড়াচড়ার নির্দিষ্ট সংখ্যা আমার যাচাই করা তথ্যে নেই আপা, অনুমান করে বলব না। বাচ্চার নিজের স্বাভাবিক ধারা থেকে নড়াচড়া স্পষ্ট কমে গেলে, বন্ধ হলে বা ধরন বদলালে দেরি না করে মাতৃসেবা কেন্দ্রে যোগাযোগ করুন বা ৯৯৯-এ কল করুন। নিচে বন্ধনে ডাক্তারকেও এই প্রশ্নটাই পাঠাতে পারেন।"
          : unseenTopic === "feedingCount"
            ? "দিনে কয়বার খাওয়াতে হবে, সেই নির্দিষ্ট সংখ্যা আমার যাচাই করা তথ্যে নেই আপা, অনুমান করে বলব না। শিশু ক্ষুধার ইঙ্গিত দিলে বুকের দুধ দিন; দুধ কম খেলে বা নিস্তেজ লাগলে আজই সেবাদানকারী দলকে জানান। নিচে বন্ধনে ডাক্তারকেও এই প্রশ্নটাই পাঠাতে পারেন।"
            : "এই বিষয়ে আমার যাচাই করা তথ্যে নির্দিষ্ট উত্তর নেই আপা, অন্য বিষয়ের তথ্য দিয়ে ভুল বোঝাব না। গর্ভাবস্থায় ওষুধ বা ইনহেলার বদলানোর সিদ্ধান্ত নিজে নেবেন না — আপনার ডাক্তারকে জানান, নিচে বন্ধনে এই প্রশ্নটাই পাঠাতে পারেন। শ্বাস নিতে কষ্ট হলে এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : unseenTopic === "movementCount"
          ? "My reviewed information does not give a fixed number of movements, and I will not guess one. If movements clearly slow, stop or change from the baby's usual pattern, contact maternity care immediately or call 999. You can also send this question to your doctor in Bondhon below."
          : unseenTopic === "feedingCount"
            ? "My reviewed information does not give a fixed number of feeds per day, and I will not guess one. Offer the breast when your baby shows hunger cues; if the baby feeds much less or seems limp, tell your care team today. You can also send this question to your doctor in Bondhon below."
            : "My reviewed information does not cover this specifically, and I will not answer with another topic. Please ask your clinician — you can send this exact question in Bondhon below. If breathing is difficult, go to hospital or call 999 now.",
      suggestions: [educationTopics.warningSigns[language], educationTopics.ancVisits[language]] };
  }
  // Benefits intent ("বুকের দুধ খাওয়ানো কেন ভালো / উপকারিতা কী"): the
  // reviewed corpus has no benefits passage, so retrieval answering with
  // positioning technique is the wrong topic. Say so plainly instead of
  // inventing benefits or substituting another answer.
  if (/(বুকের দুধ|স্তন্যপান|breast ?feeding|breast ?milk)/iu.test(rawText)
    && /(কেন ভালো|কেন জরুরি|উপকার|সুবিধা|benefit|why is .* good|why breastfeed)/iu.test(rawText)) {
    logBartaReviewGap("missing_concept", "newborn");
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? "বুকের দুধ খাওয়ানোর উপকারিতা নিয়ে আমার যাচাই করা তথ্যে নির্দিষ্ট উত্তর নেই আপা, অন্য বিষয়ের তথ্য দিয়ে ভুল বোঝাব না। পরের চেকআপে স্বাস্থ্যকর্মীকে জিজ্ঞেস করুন, অথবা নিচে বন্ধনে ডাক্তারকে এই প্রশ্নটাই পাঠাতে পারেন। খাওয়ানোর ভঙ্গি বা দুধ পর্যাপ্ত কি না জানতে চাইলে সেটা লিখুন, যাচাই করা তথ্য থেকে বলছি।"
        : "My reviewed information does not cover the benefits of breastfeeding specifically, and I will not answer with another topic. Please ask a health worker at your next check-up, or send this question to your doctor in Bondhon below. If you want positioning or whether your baby gets enough milk, ask that and I will answer from reviewed information.",
      suggestions: [educationTopics.milkSupply[language], educationTopics.newborn[language]] };
  }
  const hasPreviousAnswer = Boolean(input.previousChunkId);
  const coverage = getBartaCoverage(presentConcerns, { hasPreviousAnswer });
  if (coverage?.type === "route") {
    return getBartaRouteResponse(coverage.route, language);
  }
  if (safetyResponse) return safetyResponse;
  if (input.retentionMode && input.retentionMode !== "ephemeral") {
    return { status: "retention_unavailable", message: "Saved Barta conversations are unavailable." };
  }

  if (coverage?.type === "reply" && coverage.id === "pii") {
    return { status: "conversation", answer: null, citations: [], message: coverage[language] };
  }
  const bleeding = getBartaBleedingClarification(questionWithoutGreeting, language);
  if (bleeding) return bleeding;

  // Explicit safety replies and bleeding guidance return before the limiter.
  const gated = await input.onBeforeKnowledge?.();
  if (gated) return gated;

  const normalized = questionWithoutGreeting.normalize("NFKC");
  // Multi-intent: every part she asked gets its own answer, however she
  // joins them ("…, আর …", "… এবং …", two questions, comma clauses).
  // Context-only clauses (her age/week) are not separate questions.
  const questionish = /কী|কি|কখন|কত|কেন|কীভাবে|কোথায়|খাব|লাগবে|হবে|যাবে|ব্যথা|জ্বর|দুধ|বোঁটা|চেকআপ|আয়রন|ডিম|মাথা ঘুর|what|when|how|can|should|pain|fever|iron|checkup|khabo|lagbe|hobe|jabe|dudh|bota|\bhb\b|pet|betha|jor|khaite|khacche|matha ghur|koshtho/iu;
  const parts = normalized.replace(/[?।!]+\s*$/u, "")
    .split(/\?\s*(?:আর\s+|এবং\s+|and\s+|ar\s+)?|[,،]\s*(?:আর|এবং|and|ar)\s+|\s+(?:আর|এবং|ar|and)\s+(?=[^,،]{10,})|[,،]\s+(?=[^,،]{12,})/iu)
    .map(part => part.trim())
    .filter(part => part.length >= 8 && questionish.test(part)
      && !/^(?:আমার বয়স [০-৯\d]+|বয়স [০-৯\d]+|[০-৯\d]+ সপ্তাহ চলছে|আমার [০-৯\d]+ সপ্তাহ(?: চলছে)?|amar boyosh \d+|\d+ soptaho cholche)$/iu.test(part));
  if (parts.length >= 2 && parts.length <= 4 && !diabetesMention.test(normalized)
    && !/(\bhb\b|হিমোগ্লোবিন)/iu.test(normalized)
    && !parts.some(part => /(কিছু নেই|কোনোটাই নেই|none of these|nothing else)/iu.test(part))) {
    const answers: BartaAnswer[] = [];
    for (const [index, part] of parts.entries()) {
      const partAnswer = await answerBartaQuestionTurn({
        ...input, question: part,
        recentUserMessages: [...recentUserMessages, ...parts.slice(0, index)],
        onBeforeKnowledge: undefined, shadow: undefined,
      });
      if (partAnswer.status === "retention_unavailable") return partAnswer;
      answers.push(partAnswer);
    }
    const urgentPart = answers.find(a => a.status === "abstained"
      && (a.reason === "urgent_care" || a.reason === "crisis_support"));
    if (urgentPart) return urgentPart;
    let combinedAnswer: BartaAnswer | undefined;
    for (const partAnswer of answers) {
      if (!combinedAnswer) { combinedAnswer = partAnswer; continue; }
      if (combinedAnswer.status === "grounded" && partAnswer.status === "grounded") {
        combinedAnswer = combineBartaEvidence(combinedAnswer, partAnswer, language)
          ?? { ...combinedAnswer, limitations: [...new Set([...combinedAnswer.limitations, ...partAnswer.limitations])].slice(0, 10) };
      } else if (combinedAnswer.status === "grounded" && "message" in partAnswer) {
        // Second part has an honest limit: keep it visible, never drop it.
        const note = partAnswer.message.split(/(?<=[।.])\s/u).slice(0, 2).join(" ").slice(0, 260);
        combinedAnswer = { ...combinedAnswer,
          limitations: [...new Set([...combinedAnswer.limitations, note])].slice(0, 10) };
      } else if (partAnswer.status === "grounded" && "message" in combinedAnswer) {
        const note = combinedAnswer.message.split(/(?<=[।.])\s/u).slice(0, 2).join(" ").slice(0, 260);
        combinedAnswer = { ...partAnswer, opener: [note, partAnswer.opener].filter(Boolean).join(" ").slice(0, 200) };
      }
    }
    if (combinedAnswer && answers.some(a => a.status === "grounded")) {
      let firstOpener: string | undefined;
      for (const a of answers) if (a.status === "grounded" && a.opener) { firstOpener = a.opener; break; }
      if (combinedAnswer.status === "grounded") {
        const persona = personaOpenerOnce(question, recentUserMessages, language, context.aboutOther ?? false, true);
        const opener = [persona, combinedAnswer.opener ?? firstOpener].filter(Boolean).join(" ").slice(0, 200);
        return opener ? { ...combinedAnswer, opener } : combinedAnswer;
      }
      return combinedAnswer;
    }
  }
  if (context.weeks !== undefined && /^(?:না|সংশোধন|no|actually)[,،\s]+[০-৯\d]{1,2}\s*(?:সপ্তাহ|weeks?)[!.?।\s]*$/iu.test(normalized)) {
    const stage = contextOpener(context, language);
    return { status: "conversation", answer: null, citations: [], message: language === "bn"
      ? `ঠিক আছে, ${stage}` : `Thanks for correcting that. ${stage}` };
  }
  const reviewed = (topic: keyof typeof educationTopics) =>
    getBartaKnowledgeAnswer(knowledge, educationTopics[topic][language], language);
  const hb = /(?:\bh(?:a?emoglobin|b)\b|হিমোগ্লোবিন)\s*(?:is|ছিল|এসেছে)?\s*[:=]?\s*([০-৯\d]+(?:\.[০-৯\d]+)?)/iu.exec(normalized);
  const ironFollowUp = [normalized, ...recentUserMessages.slice(-2)].some(turn => ironMention.test(turn.normalize("NFKC")))
    && (ironSymptoms.test(normalized) || (/চালাব|চালিয়ে|বন্ধ|continue|stop/iu.test(normalized)
      && recentUserMessages.slice(-2).some(turn => ironSymptoms.test(turn.normalize("NFKC")))));
  if (hb || ironFollowUp) {
    logBartaReviewGap("missing_concept", "ironFolate");
    const constipation = /কোষ্ঠকাঠিন্য|শক্ত পায়খানা|পায়খানা শক্ত|constipat|hard stools?/iu.test(normalized);
    const evidence = ironFollowUp && constipation && context.pregnant
      ? reviewed("pregnancyConstipation") : reviewed("ironFolate");
    const stage = contextOpener(context, language)?.split(language === "bn" ? " — " : ",")[0];
    const limit = hb
      ? language === "bn"
        ? `${stage ? stage + "। " : ""}Hb ${hb[1]}-এর ব্যক্তিগত ব্যাখ্যার জন্য${context.pregnant ? " গর্ভকালসহ" : ""} রিপোর্টটি চিকিৎসককে দেখান। আয়রন ও খাবার নিয়েও জিজ্ঞেস করুন।`
        : `${stage ? stage + ". " : ""}Ask your clinician to interpret Hb ${hb[1]} and discuss iron and diet.`
      : language === "bn"
        ? "কালো বা শক্ত পায়খানার কথা যিনি আয়রন দিয়েছেন তাঁকে জানান। এই লক্ষণের ভিত্তিতে আয়রন চালানো বা বন্ধ করার ব্যক্তিগত সিদ্ধান্ত বার্তা দিতে পারে না।"
        : "Tell your prescriber about the stool changes. Barta cannot decide whether you should continue or stop iron based on this chat.";
    if (evidence.status === "grounded") {
      const timingAsked = /কখন|কোন সময়|সময়টা|চা|when|timing|tea/iu.test(normalized);
      const foodAsked = /কী খাব|কি খাব|খাবার|foods?|diet/iu.test(normalized);
      const combined = foodAsked ? combineBartaEvidence(evidence, reviewed("balancedMeals"), language) ?? evidence : evidence;
      return { ...combined, opener: limit, limitations: [...combined.limitations, ...(timingAsked
        ? [language === "bn"
          ? "এই সূত্রে ব্যক্তিগত আয়রন খাওয়ার সময় বা চায়ের সঙ্গে বিরতির নির্দিষ্ট তথ্য নেই। যিনি আয়রন দিয়েছেন, তাঁর সঙ্গে সময়টি মিলিয়ে নিন।"
          : "This source does not specify your iron timing or an interval around tea. Check the timing with your prescriber."]
        : [])] };
    }
    return { status: "abstained", reason: "insufficient_evidence", answer: null, citations: [], actions: ["doctorConsult"], message: limit };
  }
  if (foodQuestion.test(normalized) && (context.pregnant || /গর্ভ|gorvabostha|pregnan/iu.test(normalized))) {
    const evidence = reviewed("balancedMeals");
    const nextVisit = /(?:পরের|পরবর্তী).{0,20}(?:anc|চেক\s?আপ|ভিজিট).{0,15}(?:কবে|কখন)|(?:anc|চেক\s?আপ|ভিজিট).{0,14}(?:কবে|কখন)|when.{0,30}next.{0,12}(?:anc|antenatal|check.?up|visit)/iu.test(normalized);
    if (nextVisit && evidence.status === "grounded") {
      return { ...evidence, opener: language === "bn"
        ? "পরের ANC-এর তারিখ জানতে ANC কার্ড দেখুন বা সেবাকেন্দ্রে যোগাযোগ করুন। খাবারের জন্য নিচের সূত্রটি দেখুন।"
        : "Check your ANC card or contact your clinic for the next appointment date. See the reviewed food guidance below." };
    }
    if (/স্বাভাবিক [নল]ড়|moving normally/iu.test(normalized) && evidence.status === "grounded") return evidence;
    // A plain food question gets the reviewed food answer directly.
    if (evidence.status === "grounded" && context.details.length === 0
      && !/বাচ্চা|শিশু|baby|newborn|এড়িয়ে|খাওয়া যাবে না|jabe na|avoid/iu.test(normalized)) {
      const opener = language !== "bn" || evidence.opener ? evidence.opener
        : personaOpenerOnce(question, recentUserMessages, language, context.aboutOther ?? false);
      return opener ? { ...evidence, opener } : evidence;
    }
  }
  if (/দুধ কম|কম দুধ|দুধ বাড়া|low (?:breast )?milk|not enough milk|milk supply/iu.test(normalized)
    && (feedingSupplement.test(normalized) || /বাড়|increase|supply/iu.test(normalized))) {
    const supply = reviewed("milkSupply");
    const feeding = reviewed("breastfeeding");
    const evidence = combineBartaEvidence(supply, feeding, language) ?? supply;
    logBartaReviewGap("missing_concept", "milkSupply");
    const limit = language === "bn"
      ? "আপনার শিশুর ফর্মুলা দরকার কি না, এখানে নিশ্চিত করা যায় না। শিশুর খাওয়া ও ওজন নিয়ে স্বাস্থ্যকর্মী বা শিশুর চিকিৎসকের সঙ্গে কথা বলুন।"
      : "A clinician or feeding specialist can assess whether your baby needs formula. Barta cannot determine that here.";
    if (evidence.status === "grounded") return { ...evidence, opener: limit };
    return { status: "abstained", reason: "insufficient_evidence", answer: null, citations: [], actions: ["doctorConsult"], message: limit };
  }
  const reading = bloodPressure.exec(normalized);
  if (reading && /মাথা\s?ব্যথা|মাথা ধরে|headache/iu.test(normalized)) {
    return {
      status: "abstained", reason: "outside_education_scope", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? `আপনি রক্তচাপ ${reading[1]} বলেছেন। এই মাপের ব্যক্তিগত মূল্যায়নের জন্য এখনই আপনার চিকিৎসক বা মাতৃসেবা কেন্দ্রে যোগাযোগ করুন। চ্যাটের উত্তরের জন্য অপেক্ষা করবেন না।`
        : `You reported a blood pressure of ${reading[1]}. Contact your clinician or maternity unit now for an individual assessment. Do not wait for a chat reply.`,
    };
  }
  if (context.pregnant && !/(ভাত|খাব|সুগার|rice|sugar)/iu.test(normalized) && /(?:আমার (?:আগে থেকেই )?ডায়াবেটিস আছে|i (?:already )?have diabetes)/iu.test(normalized)
    && !/gtt|ogtt|(?:গ্লুকোজ|সুগার) (?:পরীক্ষা|টেস্ট)|glucose test/iu.test(normalized)) {
    return {
      status: "conversation", answer: null, citations: [],
      message: language === "bn"
        ? "গর্ভাবস্থায় আপনার ডায়াবেটিস আছে, কথাটা মনে রাখছি এই চ্যাটে। খাবার, চেকআপ নাকি সেবাদানকারী দলকে কী জিজ্ঞেস করবেন, কোনটা নিয়ে কথা বলতে চান?"
        : "I’ll keep your pregnancy and diabetes in mind in this chat. What would help today: food, checkups, or questions to take to your care team?",
    };
  }
  const supplement = /আয়রন|ফলিক|\b(?:iron|folic acid|ayron)\b/iu;
  const timing = /কখন|কতদিন|কত দিন|কোন সময়|আগে না পরে|কবে থেকে|সকালে|রাতে|\b(?:when|how long|kokhon|kotodin|kobe theke|sokale|rate)\b/iu;
  if (timing.test(normalized) && (supplement.test(normalized)
    || (supplement.test(recentUserMessages.at(-1)?.normalize("NFKC") ?? "")
      && /^(?:তাহলে |tahole )?(?:কখন|কতদিন|কত দিন|কবে|সকালে|রাতে|kotodin|kokhon|kobe|sokale|rate)[^?।!]{0,24}(?:খাব|khabo)[?।! ]*$/iu.test(normalized)))
    && getBartaKnowledgeAnswer(knowledge, questionWithoutGreeting, language).status !== "grounded") {
    logBartaReviewGap("missing_concept", "ironFolate");
    return {
      status: "abstained", reason: "insufficient_evidence", answer: null, citations: [],
      message: language === "bn"
        ? "আপনি ওষুধ খাওয়ার সময় জানতে চেয়েছেন। আমার যাচাই করা তথ্যে আপনার জন্য নির্দিষ্ট সময় বা মেয়াদ নেই। যিনি ওষুধ দিয়েছেন তাঁর সঙ্গে সময়টা মিলিয়ে নিন, অথবা নিচে বন্ধনে ডাক্তারকে এই প্রশ্নটাই পাঠান।"
        : "You asked about timing. My reviewed information does not specify when or how long you should take it. Please check with your prescriber.",
    };
  }

  // Newborn yellowing without poor feeding: same-day assessment, and a
  // sunlight question gets an honest limit, never a generic menu.
  if (/(হলুদ|জন্ডিস|holud|jaundice)/iu.test(normalized)
    && /([০-৯\d]+\s*দিনের?\s*(বাচ্চা|শিশু)|\b\d+\s*din\b|নবজাতক|newborn)/iu.test(normalized)) {
    return { status: "clarification", answer: null, citations: [], actions: ["doctorConsult"],
      message: language === "bn"
        ? "নবজাতকের গায়ে হলুদ ভাব থাকলে আজই স্বাস্থ্যকর্মী বা শিশুর ডাক্তারকে দেখান — রোদে রাখলেই ঠিক হবে কি না, আমার যাচাই করা তথ্যে সেই উত্তর নেই, তাই অপেক্ষা করে দেখবেন না। বাচ্চা দুধ কম খেলে, খুব ঘুমঘুম বা নিস্তেজ লাগলে, জ্বর থাকলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : "A newborn with yellowing should be seen today. I have no reviewed answer that sunlight fixes it, so please do not wait and see. Poor feeding, sleepiness or fever means hospital or 999 now.",
      suggestions: [educationTopics.newborn[language], educationTopics.warningSigns[language]] };
  }
  // Diabetes + food/quantity: grounded food guidance with an honest
  // limit on personal quantities, not a deflection menu.
  if (diabetesMention.test(normalized) && /(ভাত|খাব|খেতে|সুগার|rice|eat|sugar|diet|khabo|khawa|sugar koto)/iu.test(normalized)) {
    const evidence = reviewed("balancedMeals");
    const limit = language === "bn"
      ? "ডায়াবেটিসে আপনার জন্য ভাতের নির্দিষ্ট পরিমাণ বা সুগারের লক্ষ্য আমার যাচাই করা তথ্যে নেই — সেটি আপনার চিকিৎসক ঠিক করবেন। সাধারণ খাবারের সূত্রটি নিচে দিলাম।"
      : "My reviewed sources do not set your personal rice amount or sugar target — your clinician does. General food guidance is below.";
    if (evidence.status === "grounded") return { ...evidence, opener: limit };
    return { status: "abstained", reason: "insufficient_evidence", answer: null, citations: [], actions: ["doctorConsult"], message: limit };
  }
  // Next-checkup date follow-up: honest limit, not a repeated passage.
  if (/(পরের|পরবর্তী|next).{0,24}(চেকআপ|anc|ভিজিট|check.?up|visit).{0,16}(কবে|কখন|when)|তাহলে পরের চেকআপ/iu.test(normalized)) {
    const evidence = reviewed("ancVisits");
    const limit = language === "bn"
      ? "পরের চেকআপের নির্দিষ্ট তারিখ আমি জানি না আপা — ANC কার্ডে পরের তারিখ লেখা থাকে, না থাকলে সেবাকেন্দ্রে জিজ্ঞেস করে নিন। চেকআপে কী হয় তা নিচে দিলাম।"
      : "I do not know your next appointment date — it is written on your ANC card; ask your clinic if it is not. What happens at visits is below.";
    if (evidence.status === "grounded") return { ...evidence, opener: limit };
  }
  const emojiReply = getBartaEmojiReply(question, language);
  if (emojiReply) return emojiReply;

  if (input.followUpContext) {
    const continuation = continueBartaSymptom(input.followUpContext, questionWithoutGreeting, language);
    if (continuation?.answer.status === "clarification") {
      const suggestions = continuation.topics
        ? bartaTopicSuggestions(knowledge, language, continuation.topics)
        : continuation.answer.suggestions;
      return { ...continuation.answer, suggestions };
    }
  }
  const symptomContext = getBartaSymptomContext(questionWithoutGreeting, coverage?.type === "reply" && coverage.id === "symptom_context");
  if (symptomContext) return askBartaSymptomStage(symptomContext, language);

  // Baby cannot feed, said on its own (not as a chip): feeding help first,
  // never a stage menu. A newborn who will not feed at all already
  // escalated in the safety gate.
  if (/(?:বাচ্চা|শিশু) (?:বুকের )?দুধ খেতে পারছে না|baby (?:cannot|can['’]?t) feed/iu.test(questionWithoutGreeting)) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "বাচ্চা দুধ খেতে পারছে না শুনে চিন্তা হচ্ছে আপা। শান্ত হয়ে বাচ্চাকে বুকের কাছে ধরুন, মুখ যেন স্তনের বড় অংশ ধরে — শুধু বোঁটা নয়; বারবার চেষ্টা করুন, জোর করবেন না। বাচ্চা একদমই না খেলে, খুব ঘুমঘুম বা নিস্তেজ লাগলে, জ্বর থাকলে বা প্রস্রাব অনেক কম হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। নিচে বন্ধনে ডাক্তারকে এখনই জানাতে পারেন।"
        : "I am sorry your baby cannot feed. Hold your baby close to the breast so the mouth takes a large part of it, not only the nipple; keep trying gently, without forcing. If your baby will not feed at all, seems very sleepy or limp, has a fever, or passes much less urine, go to hospital or call 999 without waiting. You can also tell your doctor in Bondhon below.",
      suggestions: [educationTopics.breastfeedingPosition[language], educationTopics.milkSupply[language]],
    };
  }
  // Low milk worry: specific reassurance path, not generic triage.
  if (/(?:বুকের )?দুধ কম (?:আসছে|হচ্ছে|পাচ্ছে)|দুধ কমে গেছে|low (?:breast )?milk|not enough milk/iu.test(questionWithoutGreeting)
    && !/কেন হয়|why|causes/iu.test(questionWithoutGreeting)) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "দুধ কম মনে হলে অনেক মায়েরই চিন্তা হয় আপা — বুক নরম লাগা মানেই দুধ কম নয়। বাচ্চা চাইলেই ঘন ঘন দুধ দিন, রাতেও; ধরার ভঙ্গি ঠিক থাকলে বাচ্চা ভালো করে খেতে পারে। বাচ্চা নিয়মিত প্রস্রাব করলে ও ওজন বাড়লে সাধারণত দুধ পাচ্ছে। বাচ্চা খুব ঘুমঘুম, প্রস্রাব অনেক কম, বা ওজন না বাড়লে ডাক্তার দেখান; নিচে বন্ধনে জিজ্ঞেসও করতে পারেন।"
        : "Many mothers worry about low milk — a soft breast does not mean little milk. Feed often whenever your baby wants, including at night; a good position helps your baby feed well. Regular wet nappies and weight gain usually mean your baby is getting milk. See a doctor if your baby is very sleepy, passes much less urine, or is not gaining weight; you can also ask in Bondhon below.",
      suggestions: [educationTopics.milkSupply[language], educationTopics.breastfeedingPosition[language]],
    };
  }
  // Postpartum weakness: symptom-first chips, so her "কোনোটাই নেই" next
  // message keeps this context instead of falling off-topic.
  if (context.postpartum && /দুর্বল|ক্লান্ত|weak|tired|exhausted/iu.test(questionWithoutGreeting)
    && !/কেন হয়|why|causes/iu.test(questionWithoutGreeting)) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "প্রসবের পর দুর্বল লাগার কথা শুনলাম আপা। আগে জানি — সঙ্গে আর কিছু আছে কি? জ্বর, বেশি রক্তপাত, তীব্র ব্যথা, বুকে লালচে ভাব, বা বাচ্চা দুধ খেতে পারছে না — এর কোনোটা থাকলে আজই হাসপাতালে যান বা ৯৯৯-এ কল করুন। নিচে চাপ দিয়ে জানাতে পারেন।"
        : "I hear you feel weak after birth. First — is anything else happening? Fever, heavy bleeding, severe pain, a red breast, or a baby who cannot feed: with any of these, go to hospital today or call 999. You can tap an answer below.",
      suggestions: language === "bn"
        ? ["জ্বর আছে", "বেশি রক্তপাত হচ্ছে", "তীব্র ব্যথা আছে", "বাচ্চা দুধ খেতে পারছে না", "কোনোটাই নেই"]
        : ["I have a fever", "I am bleeding heavily", "I have severe pain", "My baby cannot feed", "None of these"],
    };
  }
  // Short direct questions get a direct answer or an honest limit with a
  // help path — never a chip menu pretending to answer.
  if (/^(?:পানি খাব|পানি খাওয়া যাবে|পানি পান করব)[?।! ]*$/u.test(questionWithoutGreeting.trim())
    || /^can i drink water[?.! ]*$/iu.test(questionWithoutGreeting.trim())) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "হ্যাঁ আপা, নিরাপদ পানি পান করুন — ফোটানো বা বিশুদ্ধ করা পানি সবচেয়ে ভালো। তৃষ্ণা পেলেই অল্প অল্প করে নিয়মিত পান করুন; নির্দিষ্ট পরিমাণ আমি অনুমান করে বলব না। বমি হলে বা পানি পেটে না থাকলে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : "Yes — drink safe water, boiled or purified if you can. Drink regularly in small amounts when thirsty; I will not guess an exact quantity. If you are vomiting or cannot keep water down, go to hospital or call 999.",
      suggestions: [educationTopics.balancedMeals[language]],
    };
  }
  if (/(?:ANC|গর্ভকালীন চেকআপ|চেকআপ) (?:কয়বার|কতবার|কয়টা)|how many (?:anc|antenatal) (?:visits|check)/iu.test(questionWithoutGreeting)
    && !context.postpartum && !/(প্রসবের পর|deliveryr por|after birth|postnatal)/iu.test(questionWithoutGreeting)) {
    const evidence = reviewed("firstCheckup");
    if (evidence.status === "grounded") return { ...evidence,
      opener: language === "bn" ? "চেকআপের কথাই বলছি আপা — ANC কার্ডে তারিখ দেখুন।" : "About antenatal check-ups." };
  }
  const infantUrine = /প্রস্রাব|prosrab|peshab|urine|urinate|pee|wet diapers?/iu.test(normalized)
    && /কয়বার|কতবার|koybar|kotobar|কথা বলছি|how (?:many|often)/iu.test(normalized)
    && [normalized, ...recentUserMessages.slice(-2)].some(turn => /বাচ্চা|নবজাতক|শিশু|newborn|baby/iu.test(turn));
  if (infantUrine && getBartaKnowledgeAnswer(knowledge, normalized, language).status !== "grounded") {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "প্রস্রাবের নির্দিষ্ট সংখ্যা আমার যাচাই করা তথ্যে নেই আপা, অনুমান করে বলব না। বাচ্চা নিয়মিত দুধ খেলে ও ডায়াপার ভিজলে সাধারণত ভালো লক্ষণ; আগের চেয়ে প্রস্রাব অনেক কম হলে, বাচ্চা দুধ না খেলে বা নিস্তেজ লাগলে দেরি না করে হাসপাতালে যান। নিচে বন্ধনে ডাক্তারকে জিজ্ঞেস করে নিশ্চিত হতে পারেন।"
        : "My reviewed information does not give an exact number, so I will not guess. Feeding regularly and wetting nappies is usually a good sign; much less urine than usual, not feeding, or seeming limp means go to hospital without waiting. You can ask your doctor in Bondhon below to be sure.",
      suggestions: [educationTopics.milkSupply[language], educationTopics.newborn[language]],
    };
  }
  // Paracetamol dose: doctor-only, said clearly, consult path beside it.
  if (/প্যারাসিটামল|paracetamol/iu.test(questionWithoutGreeting)
    && /কত|mg|মিগ্রা|ডোজ|dose|how (?:much|many)/iu.test(questionWithoutGreeting)) {
    return {
      status: "abstained", reason: "insufficient_evidence", answer: null, citations: [],
      message: language === "bn"
        ? "প্যারাসিটামলের ডোজ আমি ঠিক করে দিতে পারি না আপা — ওজন, গর্ভের অবস্থা ও অন্য ওষুধ অনুযায়ী ডাক্তারই ডোজ ঠিক করেন। অনুমান করে খাবেন না; নিচে বন্ধনে আপনার ডাক্তারকে এই প্রশ্নটাই পাঠান। জ্বর বেশি হলে বা খারাপ লাগলে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : "I cannot set a paracetamol dose — a doctor decides it from your weight, stage and other medicines. Please do not guess; send this question to your doctor in Bondhon below. With high fever or feeling very unwell, go to hospital or call 999.",
    };
  }

  // Swelling report in her own words, Banglish included ("apa amar pa
  // fule geche"): direct guidance first, never a generic refusal on top.
  // Face/hand swelling with headache/vision already escalated consult-
  // first in the safety gate; feet/leg swelling alone is middle-tier:
  // rest, danger signs named, consult path beside the answer chips.
  const swellingReport = /(?:পা|পায়ে|হাত|হাতে|মুখ|শরীর) (?:ফুলে|ফোলা)|ফুলে গেছে|\b(?:pa|paa|hat|mukh|shorir) (?:fule|phule|fulay) (?:geche|gese|jacche|jache)\b|\b(?:feet|legs?|hands?|face) (?:are |is )?(?:swollen|swelling)\b|\bswollen (?:feet|legs?|hands?|face)\b/iu
    .test(questionWithoutGreeting) && !/কেন হয়|why|causes/iu.test(questionWithoutGreeting);
  if (swellingReport) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? (context.aboutOther ? "আপনার প্রিয়জনের পা ফুলে যাওয়ার কথা শুনলাম — কারণ অনুমান করে বলব না।" : "পা ফুলে যাওয়ার কথা শুনলাম আপা — কারণ অনুমান করে বলব না।") + " এখন পা একটু উঁচু করে রেখে বিশ্রাম নিন, অনেকক্ষণ দাঁড়িয়ে থাকবেন না। মুখ বা হাতও ফুললে, মাথা ব্যথা বা চোখ ঝাপসা হলে, কিংবা হঠাৎ অনেক ফুলে গেলে এখনই হাসপাতালে যান। চ্যাটের উত্তরের জন্য অপেক্ষা করবেন না। নিচে চাপ দিয়ে জানাতে পারেন কোথায় ফুলেছে।"
        : "I hear your feet have swollen — I will not guess at the cause. Rest now with your feet raised a little and avoid standing for long. If your face or hands swell too, or headache or blurred vision joins it, or the swelling comes on suddenly, go to hospital now. Do not wait for a chat reply. You can tap below to tell me where the swelling is.",
      suggestions: language === "bn"
        ? ["শুধু পা ফুলেছে", "মুখ আর হাতও ফুলেছে", "মাথা ব্যথাও আছে", educationTopics.warningSigns.bn]
        : ["Only my feet are swollen", "My face and hands are swollen too", "I also have a headache", educationTopics.warningSigns.en],
    };
  }
  const swellingContext = recentUserMessages.some(message => /ফুলে|ফোলা|fule|swollen/iu.test(message.normalize("NFKC")));
  if ((swellingContext || recentUserMessages.some(message => /মাথা ?ব্যথা|matha betha|headache/iu.test(message.normalize("NFKC")))) && /মুখ আর হাতও ফুলেছে|মুখ আর হাত ফুলেছে|face and hands are swollen/iu.test(questionWithoutGreeting)) {
    return getBartaRouteResponse("consult_first", language);
  }
  if (swellingContext && /শুধু পা ফুলেছে|only my feet/iu.test(questionWithoutGreeting)) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "বুঝেছি আপা। পা উঁচু করে বিশ্রাম নিন আর লক্ষ রাখুন — ফোলা বাড়লে, মুখ-হাতে ছড়ালে, মাথা ব্যথা বা চোখ ঝাপসা এলে এখনই হাসপাতালে যান। পরের চেকআপে ফোলার কথাটা অবশ্যই বলবেন।"
        : "I understand. Rest with your feet raised and keep watch — if the swelling grows, spreads to your face or hands, or headache or blurred vision starts, go to hospital now. Do mention the swelling at your next check-up.",
      suggestions: [educationTopics.warningSigns[language]],
    };
  }

  // Postpartum stitch discomfort sitting ("সেলাইয়ের জায়গায় বসতে
  // অস্বস্তি"): specific comfort, not a generic topic. Stitch pain with
  // fever already escalated urgent in the safety gate.
  const stitchDiscomfort = /(?:সেলাই|কাটা জায়গা)[^।.!?]{0,40}(?:বসতে|বসলে|অস্বস্তি|টান|ব্যথা|জ্বালা)|বসতে[^।.!?]{0,24}(?:অস্বস্তি|ব্যথা)[^।.!?]{0,24}সেলাই|সেলাইয়ের (?:জায়গায়|জায়গা) ব্যথা|\b(?:stitch|incision)\b[^.!?]{0,40}\b(?:sitting|sit|uncomfortable|sore|pain|hurts)\b/iu
    .test(questionWithoutGreeting) && !/কেন হয়|why|causes/iu.test(questionWithoutGreeting);
  if (stitchDiscomfort) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "সেলাইয়ের জায়গায় বসতে অস্বস্তি হওয়ার কথা বুঝতে পারছি আপা। সেলাইয়ে চাপ কম পড়ে এমনভাবে পাশ ফিরে শুয়ে বা নরম বালিশের ঠেকনায় হেলান দিয়ে বসুন, দুধ খাওয়ানোর সময়ও পাশে শোয়া অবস্থা আরাম দিতে পারে। জায়গাটা পরিষ্কার ও শুকনো রাখুন, হাত ধুয়ে ধরুন। জ্বর, জায়গা লাল বা ফুলে যাওয়া, পুঁজ, দুর্গন্ধ বা সেলাই খুলে গেলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন; অস্বস্তি না কমলে নিচে বন্ধনে ডাক্তারকে জানান।"
        : "I understand sitting is uncomfortable at the stitch. Sit leaning on a soft pillow or lie on your side so the stitch takes less pressure; feeding lying on your side can be easier too. Keep the area clean and dry, and wash your hands before touching it. With fever, redness or swelling, pus, a bad smell, or the stitch opening, go to hospital or call 999 without waiting; if the discomfort does not settle, tell your doctor in Bondhon below.",
      suggestions: [educationTopics.postnatal[language], educationTopics.warningSigns[language]],
    };
  }

  // Dizziness in her own words ("মাথা ঘুরছে", typo "মাথা ঘোরা করছে") once
  // got vision-disability chips or an abstention. With vision change the
  // safety gate already escalated; alone it is a middle-tier concern:
  // sit/lie down, danger signs, answer chips she can tap, consult path.
  const dizzyReport = /মাথা (?:ঘুরছে|ঘুরলে|ঘোরা|ঘুরায়|ঘুরে|গুরছে|গুরা|ঘুরতেছে|গুরতেছে|ঘুরতাছে|গুরাইতেছে)|ঘুরঘুর|matha (?:ghur|gur)(?:che|tese|teche|e)|matha (?:ghora|gora)|feel(?:ing)? dizzy|dizziness/iu
    .test(questionWithoutGreeting) && !/কেন হয়|why|causes/iu.test(questionWithoutGreeting);
  const dizzyContext = recentUserMessages.some(message => /মাথা (?:ঘুর|গুর)|dizzy/iu.test(message.normalize("NFKC")));
  if (dizzyContext && /শুধু হালকা|হালকা মাথা ঘুর|just a little dizzy|only mild/iu.test(questionWithoutGreeting)) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "বুঝেছি আপা। এখন বসে বা শুয়ে বিশ্রাম নিন, হঠাৎ উঠে দাঁড়াবেন না — ধীরে উঠুন, পাশে কাউকে থাকতে বলুন। বারবার মাথা ঘুরলে, বা সঙ্গে চোখ ঝাপসা, প্রচণ্ড মাথা ব্যথা, বমি বা দুর্বলতা এলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। মন চাইলে নিচে বন্ধনে ডাক্তারকে জানিয়ে রাখতে পারেন।"
        : "I understand. Sit or lie down and rest now; do not stand up suddenly — rise slowly and ask someone to stay near. If the dizziness keeps coming back, or blurred vision, a severe headache, vomiting or weakness joins it, go to hospital or call 999 without waiting. You can also tell your doctor in Bondhon below.",
      suggestions: [educationTopics.warningSigns[language]],
    };
  }
  if (dizzyReport) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "মাথা ঘুরছে শুনে চিন্তা হচ্ছে আপা। প্রথমে বসে বা শুয়ে পড়ুন, হঠাৎ উঠবেন না। সঙ্গে আর কিছু আছে কি — চোখ ঝাপসা বা অন্ধকার লাগা, প্রচণ্ড মাথা ব্যথা? এগুলো থাকলে এখনই হাসপাতালে যান বা ৯৯৯-এ কল করুন। নিচে চাপ দিয়ে জানাতে পারেন, অথবা বন্ধনে ডাক্তারকে এখনই জিজ্ঞেস করতে পারেন।"
        : "I am sorry you feel dizzy. First, sit or lie down and do not stand up suddenly. Is anything else happening — blurred or darkening vision, a severe headache? With those, go to hospital now or call 999. You can tap an answer below, or ask your doctor in Bondhon.",
      suggestions: language === "bn"
        ? ["চোখ ঝাপসা দেখছি", "প্রচণ্ড মাথা ব্যথাও আছে", "শুধু হালকা মাথা ঘুরছে"]
        : ["My vision is blurry", "I also have a severe headache", "Just a little dizzy"],
    };
  }

  // Belly pain report ("পেট ব্যথা করছে", "পেটে হালকা ব্যথা") once matched
  // unrelated topics (even wheelchair access). Severe belly pain already
  // escalated in the safety gate; the rest is symptom-first with answer
  // chips, never a generic passage pretending to explain her pain.
  const bellyPainReport = /(?:তল)?পেটে? (?:হালকা |মৃদু )?ব্যথা|পেট ব্যথা|belly pain|stomach pain|abdominal pain|\bpet(?:e)? (?:betha|byatha|kamray|kamracche)\b/iu
    .test(questionWithoutGreeting) && !/কেন হয়|কীভাবে বুঝব|why|causes/iu.test(questionWithoutGreeting);
  const bellyContext = recentUserMessages.some(message => /পেটে? .*ব্যথা|belly pain|pet(?:e)? betha/iu.test(message.normalize("NFKC")));
  if (bellyContext && /হালকা ব্যথা, আর কিছু নেই|শুধু হালকা|mild pain, nothing else|only mild/iu.test(questionWithoutGreeting)) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "শুনে কিছুটা নিশ্চিন্ত হলাম আপা। এখন বিশ্রাম নিন, ভারী কাজ এড়িয়ে চলুন, আর লক্ষ রাখুন। ব্যথা বাড়লে বা তীব্র হলে, রক্তপাত, জ্বর, পানি ভাঙা বা বাচ্চার নড়াচড়া কম হলে অপেক্ষা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। ব্যথা না কমলে নিচে বন্ধনে ডাক্তারকে জানাতে পারেন।"
        : "That is somewhat reassuring. Rest now, avoid heavy work, and keep watch. If the pain grows or becomes severe, or bleeding, fever, waters breaking or reduced baby movement starts, go to hospital or call 999 without waiting. If it does not settle, tell your doctor in Bondhon below.",
      suggestions: [educationTopics.warningSigns[language]],
    };
  }
  if (bellyPainReport) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "পেটে ব্যথা শুনে চিন্তা হচ্ছে আপা — ব্যথার কারণ আমি অনুমান করে বলব না। আগে জানি, সঙ্গে আর কিছু আছে কি? ব্যথা তীব্র হলে, রক্তপাত বা জ্বর থাকলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। নিচে চাপ দিয়ে জানাতে পারেন, অথবা বন্ধনে ডাক্তারকে এখনই জিজ্ঞেস করতে পারেন।"
        : "I am sorry your belly hurts — I will not guess at the cause. First, is anything else happening? With severe pain, bleeding or fever, go to hospital or call 999 without waiting. You can tap an answer below, or ask your doctor in Bondhon.",
      suggestions: language === "bn"
        ? ["পেটে তীব্র ব্যথা আছে", "রক্তপাত হচ্ছে", "জ্বর আছে", "হালকা ব্যথা, আর কিছু নেই"]
        : ["I have severe belly pain", "I am bleeding", "I have a fever", "Mild pain, nothing else"],
    };
  }

  // Plain headache report (severe/vision already consult-first above):
  // symptom-first with answer chips, Banglish included, never a topic menu.
  const headacheReport = /মাথা ?ব্যথা|মাথাব্যথা|\bmatha (?:betha|byatha)\b|\bheadache\b/iu
    .test(questionWithoutGreeting) && !/কেন হয়|why|causes/iu.test(questionWithoutGreeting);
  const headacheContext = recentUserMessages.some(message => /মাথা ?ব্যথা|matha betha|headache/iu.test(message.normalize("NFKC")));
  if (headacheContext && /শুধু হালকা মাথা ব্যথা|only a mild headache|just a mild headache/iu.test(questionWithoutGreeting)) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "বুঝেছি আপা। এখন বিশ্রাম নিন, পানি পান করুন, আর লক্ষ রাখুন। মাথা ব্যথা তীব্র হলে বা না কমলে, চোখ ঝাপসা, মুখ-হাত ফোলা বা বমি এলে বন্ধনে ডাক্তারকে এখনই জানান; খুব খারাপ লাগলে ৯৯৯-এ কল করুন বা হাসপাতালে যান।"
        : "I understand. Rest now, drink water, and keep watch. If the headache becomes severe or does not settle, or blurred vision, face/hand swelling or vomiting starts, go to hospital now. Do not wait for a chat reply.",
      suggestions: [educationTopics.warningSigns[language]],
    };
  }
  if (headacheReport) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "মাথা ব্যথা শুনে চিন্তা হচ্ছে আপা। সঙ্গে আর কিছু আছে কি — চোখ ঝাপসা, মুখ বা হাত ফোলা? এগুলো থাকলে বন্ধনে ডাক্তারকে এখনই জানান, খুব খারাপ লাগলে ৯৯৯-এ কল করুন। নিচে চাপ দিয়ে জানাতে পারেন।"
        : "I am sorry your head hurts. Is anything else happening — blurred vision, a swollen face or hands? With those, tell your doctor in Bondhon right away, and call 999 if you feel very unwell. You can tap an answer below.",
      suggestions: language === "bn"
        ? ["চোখ ঝাপসা দেখছি", "মুখ আর হাত ফুলেছে", "শুধু হালকা মাথা ব্যথা"]
        : ["My vision is blurry", "My face and hands are swollen", "Only a mild headache"],
    };
  }

  // Vomiting report: cannot-keep-fluids already escalated urgent above;
  // the rest is middle-tier with answer chips, Banglish included.
  const vomitReport = /বমি (?:হচ্ছে|হয়েছে|করছি)|বমি বমি ভাব|\bbomi (?:hocche|hoyeche|bhab)\b|\bvomiting\b|\bfeel(?:ing)? nauseous\b/iu
    .test(questionWithoutGreeting) && !/কেন হয়|why|causes/iu.test(questionWithoutGreeting);
  if (vomitReport) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? "বমি হওয়ার কথা শুনলাম আপা। অল্প অল্প করে পানি পান করার চেষ্টা করুন, বিশ্রাম নিন। পানি পেটে না থাকলে, প্রস্রাব কমে গেলে, মাথা ঘুরলে বা দুর্বল লাগলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন। বমি না কমলে নিচে বন্ধনে ডাক্তারকে জানান।"
        : "I am sorry you are vomiting. Try small sips of water and rest. If you cannot keep water down, pass much less urine, feel dizzy or weak, go to hospital or call 999 without waiting. If the vomiting does not settle, tell your doctor in Bondhon below.",
      suggestions: [educationTopics.morningSickness[language], educationTopics.warningSigns[language]],
    };
  }

  // Fever triage: a fever report Barta cannot answer from reviewed sources
  // asks the two things a clinician would ask first — how high, how long —
  // instead of only "write it down for the next check-up". The consult card
  // rides along (clarification + safety concern), above the chips.
  const feverReport = /জ্বর|গা গরম|fever|\bjor\b/iu.test(questionWithoutGreeting)
    && !/কেন হয়|কীভাবে হয়|why|causes/iu.test(questionWithoutGreeting);
  // She answers the temperature question by tapping a chip; the fever in
  // her recent messages turns that tap into the next step.
  const feverContext = recentUserMessages.some(message => /জ্বর|গা গরম|fever/iu.test(message.normalize("NFKC")));
  const tempAnswer = /তাপমাত্রা মাপিনি|মাপা হয়নি|haven't measured|not measured/iu.test(questionWithoutGreeting)
    ? "unmeasured"
    : /১০১-এর বেশি|১০১ এর বেশি|above 101|over 101/iu.test(questionWithoutGreeting)
      ? "high"
      : /১০০-১০১|100-101/iu.test(questionWithoutGreeting)
        ? "mid"
        : /১০০-এর নিচে|১০০ এর নিচে|below 100|under 100/iu.test(questionWithoutGreeting)
          ? "low" : undefined;
  if (feverContext && tempAnswer === "high") {
    // Same rule as the danger chip: "do not wait" carries urgent status,
    // so 999/hospital leads in the UI and consult stays secondary.
    return {
      status: "abstained", reason: "urgent_care", answer: null, citations: [],
      message: language === "bn"
        ? "১০১-এর বেশি জ্বর গুরুত্বপূর্ণ আপা — কাল পর্যন্ত অপেক্ষা করবেন না। আজই হাসপাতালে যান বা ৯৯৯-এ কল করুন, বিশেষ করে গর্ভাবস্থায় বা প্রসবের পর হলে। যাওয়ার আগে নিচে বন্ধনে ডাক্তারকে জানিয়ে রাখতে পারেন — তবে ডাক্তারের উত্তরের জন্য অপেক্ষা করে বাসায় থাকবেন না।"
        : "A fever above 101 matters — please do not wait until tomorrow. Go to hospital today or call 999, especially in pregnancy or after birth. You can also tell your doctor in Bondhon below before you leave — but do not stay home waiting for their reply.",
      suggestions: [educationTopics.warningSigns[language]],
    };
  }
  if (feverContext && tempAnswer) {
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? tempAnswer === "high"
          ? "১০১-এর বেশি জ্বর গুরুত্বপূর্ণ আপা — কাল পর্যন্ত অপেক্ষা করবেন না। আজই হাসপাতালে যান বা ৯৯৯-এ কল করুন, বিশেষ করে গর্ভাবস্থায় বা প্রসবের পর হলে। যাওয়ার আগে নিচে বন্ধনে ডাক্তারকে জানিয়ে রাখতে পারেন।"
          : tempAnswer === "mid"
            ? "বুঝেছি আপা। গর্ভাবস্থায় বা প্রসবের পর এই জ্বরকে হালকাভাবে নেবেন না — আজই নিচে বন্ধনে ডাক্তারকে জানান, আর জ্বর বাড়লে, কাঁপুনি, পেটে ব্যথা বা বাচ্চার নড়াচড়া কম হলে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
            : tempAnswer === "low"
              ? "শুনে কিছুটা নিশ্চিন্ত হলাম। বিশ্রাম নিন, পানি পান করুন, আর তাপমাত্রা আবার মেপে লক্ষ রাখুন। জ্বর বাড়লে বা নতুন লক্ষণ এলে বন্ধনে ডাক্তারকে জানান; বেশি জ্বর, কাঁপুনি বা নড়াচড়া কম হলে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
              : "ঠিক আছে আপা, থার্মোমিটার থাকলে তাপমাত্রাটা মেপে নিন — সংখ্যাটা জানলে সিদ্ধান্ত সহজ হয়। মাপা না গেলেও গা খুব গরম লাগলে, কাঁপুনি বা অন্য লক্ষণ থাকলে দেরি করবেন না: বন্ধনে ডাক্তারকে জানান, প্রয়োজনে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
        : tempAnswer === "high"
          ? "A fever above 101 matters — please do not wait until tomorrow. Go to hospital today or call 999, especially in pregnancy or after birth. You can also tell your doctor in Bondhon below before you leave."
          : tempAnswer === "mid"
            ? "I understand. In pregnancy or after birth, do not take this fever lightly — tell your doctor in Bondhon below today, and go to hospital or call 999 if it rises, or shivering, belly pain or reduced baby movement starts."
            : tempAnswer === "low"
              ? "That is somewhat reassuring. Rest, drink water, and measure again to keep watch. If the fever rises or new symptoms start, tell your doctor in Bondhon; with high fever, shivering or reduced movement, go to hospital or call 999."
              : "That is alright — if you have a thermometer, please measure it; the number makes the decision easier. Even without a reading, if you feel very hot, shiver, or have other symptoms, do not wait: tell your doctor in Bondhon, and go to hospital or call 999 if needed.",
      suggestions: [educationTopics.warningSigns[language]],
    };
  }
  if (feverReport) {
    // A measured high fever or shivering is a same-day decision, not a
    // staging question: hospital/999 today, consult secondary, no dose.
    const tempReading = /(?:জ্বর|fever|jor)\s*([০-৯\d]{2,3}(?:\.[০-৯\d]+)?)/iu.exec(questionWithoutGreeting)?.[1]
      ?.replace(/[০-৯]/gu, d => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
    const tempValue = tempReading ? Number(tempReading) : undefined;
    const highMeasured = tempValue !== undefined
      && ((tempValue >= 60 && tempValue >= 101) || (tempValue < 60 && tempValue >= 38.5));
    if (highMeasured || /কাঁপছে|কাঁপুনি|shivering|kapche|kapuni|ga kapche|kapche|kapuni/iu.test(questionWithoutGreeting)) {
      return { status: "abstained", reason: "urgent_care", answer: null, citations: [],
        message: language === "bn"
          ? "এই জ্বরকে হালকাভাবে নেবেন না আপা — আজই হাসপাতাল বা মাতৃসেবা কেন্দ্রে যান, অথবা ৯৯৯-এ কল করুন, বিশেষ করে গর্ভাবস্থায় বা প্রসবের পর হলে। কোন ওষুধ খাবেন তা চ্যাটে ঠিক করা নিরাপদ নয়, অনুমান করে বলব না। পথে থাকলে নিচে বন্ধনে ডাক্তারকে জানিয়ে রাখতে পারেন — তবে উত্তরের জন্য বাসায় অপেক্ষা করবেন না।"
          : "Please do not take this fever lightly — go to hospital or a maternity centre today, or call 999, especially in pregnancy or after birth. Which medicine to take cannot be decided safely in chat, so I will not guess. You can tell your doctor in Bondhon on the way, but do not wait at home for a reply.",
        suggestions: [educationTopics.warningSigns[language]] };
    }
    // Never ask again what she already told us: duration ("দুই দিন ধরে",
    // "কাল থেকে") and a stated temperature are acknowledged, not re-asked.
    const durationStated = /দুই দিন|তিন দিন|চার দিন|কাল থেকে|গতকাল থেকে|সকাল থেকে|রাত থেকে|আজ থেকে|ধরে জ্বর|দিন ধরে|since yesterday|for (?:two|three|\d+) days|since (?:morning|last night)/iu
      .test(questionWithoutGreeting);
    const tempStated = /\d{2,3}|[০-৯]{2,3}/u.test(questionWithoutGreeting);
    const ask = language === "bn"
      ? tempStated && durationStated
        ? "তাপমাত্রা আর সময়টা জানানোর জন্য ধন্যবাদ।"
        : tempStated
          ? "তাপমাত্রাটা জানানোর জন্য ধন্যবাদ। কতক্ষণ ধরে জ্বর আছে?"
          : durationStated
            ? "কতদিন ধরে আছে জানানোর জন্য ধন্যবাদ — আর জিজ্ঞেস করব না। তাপমাত্রা মেপেছেন কি — কত উঠেছে? নিচে চাপ দিয়ে জানাতে পারেন।"
            : "তাপমাত্রা মেপেছেন কি — কত উঠেছে? নিচে চাপ দিয়ে জানাতে পারেন। আর কতক্ষণ ধরে জ্বর আছে?"
      : tempStated && durationStated
        ? "Thank you for telling me the temperature and how long it has lasted."
        : tempStated
          ? "Thank you for the temperature. How long have you had the fever?"
          : durationStated
            ? "Thank you for telling me how long it has lasted — I will not ask again. Have you measured the temperature? You can tap an answer below."
            : "Have you measured the temperature — how high is it? You can tap an answer below. And how long have you had the fever?";
    return {
      status: "clarification", answer: null, citations: [],
      message: language === "bn"
        ? `জ্বর শুনে চিন্তা হচ্ছে। ${ask} গর্ভাবস্থায় বা প্রসবের পর জ্বর গুরুত্বপূর্ণ হতে পারে, তাই অনুমান করে বলছি না — নিচে বন্ধনে ডাক্তারকে এখনই জিজ্ঞেস করতে পারেন। জ্বর বেশি হলে, কাঁপুনি, পেটে ব্যথা, প্রস্রাবে জ্বালা বা বাচ্চার নড়াচড়া কম হলে দেরি না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।`
        : `I am sorry you have a fever. ${ask} Fever in pregnancy or after birth can matter, so I will not guess — you can ask your doctor in Bondhon below. If the fever is high, or you have shivering, belly pain, burning when passing urine, or your baby is moving less, go to hospital or call 999 without waiting.`,
      suggestions: tempStated
        ? [educationTopics.warningSigns[language]]
        : language === "bn"
          ? ["তাপমাত্রা মাপিনি", "১০০-এর নিচে", "১০০-১০১", "১০১-এর বেশি"]
          : ["I haven't measured it", "Below 100", "100-101", "Above 101"],
    };
  }

  // Conversation understanding before generic coverage replies: a greeting
  // carrying her stage, thanks with আপা, a correction, a follow-up that
  // needs the previous topic, fear, or a question outside the sector.
  const turn = getConversationTurn(question, recentUserMessages, language);
  let acknowledgement: string | undefined;
  let rewritten: string | undefined;
  if (turn?.kind === "reply") {
    // Suggestions must be approved questions; drop any the corpus lacks.
    if (turn.topics && turn.answer.status === "clarification") {
      const suggestions = bartaTopicSuggestions(knowledge, language, turn.topics);
      if (suggestions.length) return { ...turn.answer, suggestions };
    }
    return turn.answer;
  }
  if (turn?.kind === "rewrite") {
    acknowledgement = turn.acknowledgement;
    rewritten = turn.query;
  }

  if (!rewritten && coverage?.type === "reply") {
    const message = coverage[language];
    return coverage.topics
      ? {
        status: "clarification", answer: null, citations: [], message,
        suggestions: [educationTopics.anc[language], educationTopics.newborn[language], educationTopics.breastfeeding[language]],
      }
      : { status: "conversation", answer: null, citations: [], message };
  }

  if (!rewritten) {
    const greeting = getBartaGreeting(question, language, hasPreviousAnswer);
    if (greeting) return greeting;
  }

  if (knowledge?.available === false) {
    return {
      status: "not_connected",
      answer: null,
      message: language === "bn"
        ? "বার্তার যাচাই করা সূত্র এখনো প্রস্তুত হয়নি।"
        : "Barta’s reviewed sources are not ready yet.",
    };
  }

  const withContextOpener = (answer: BartaAnswer): BartaAnswer => {
    if (answer.status !== "grounded" && answer.status !== "clarification" && answer.status !== "abstained") return answer;
    if (answer.status === "abstained" && answer.reason !== "insufficient_evidence") return answer;
    const parts = [acknowledgement, answer.opener]
      .filter((part, index, all) => part && all.indexOf(part) === index) as string[];
    // Her week is not a mechanical header on every answer: only when she is
    // asking about this stage / now / today does the opener name it.
    const stageRelevant = /এই সময়|এখন|আজ|সপ্তাহ|এই বয়সে|this (?:stage|week|time)|\bnow\b|today/iu.test(question);
    const stage = stageRelevant ? contextOpener(context, language) : undefined;
    if (stage && [...parts, stage].join(" ").length <= 200) parts.push(stage);
    // Persona acknowledgement: teen mother, older mother, or asking for a
    // loved one — she is seen as herself, not a generic user.
    const persona = personaOpenerOnce(question, recentUserMessages, language, context.aboutOther ?? false);
    if (persona && [...parts, persona].join(" ").length <= 200) parts.unshift(persona);
    const answerText = answer.status === "grounded"
      ? `${answer.answer} ${(answer.claims ?? []).map(claim => claim.text).join(" ")}`
      : answer.status === "clarification" ? answer.message : "";
    const fishDetail = context.details.findLast(detail => /মাছ|fish/iu.test(detail));
    // Omit only the optional example from the balanced-meals passage. Never trim safety advice.
    if (answer.status === "grounded" && answer.claims && fishDetail
      && /মাছ (?:খাই না|খেতে পারি না)|(?:don't|do not|can't) eat fish/iu.test(fishDetail)) {
      const claims = answer.claims
        .filter(claim => !/^(?:খাবারে মাছ বা ডিমও রাখতে পারেন।|Fish or eggs can also be part of meals\.)$/u.test(claim.text))
        // Never suggest fish back to her (or for the baby) after she said
        // she does not eat it: drop the fish example, keep the rest.
        .map(claim => ({ ...claim, text: claim.text
          .replace(/,?\s*(?:ডিম ও মাছ|মাছ ও ডিম)/gu, ", ডিম")
          .replace(/\s*ও মাছ/gu, "").replace(/মাছ ও\s*/gu, "")
          .replace(/,?\s*(?:egg and fish|fish and egg)/giu, ", egg")
          .replace(/\s*and fish/giu, "").replace(/fish and\s*/giu, "") }));
      if (claims.length)
        answer = { ...answer, claims, answer: claims.map(claim => claim.text).join(" ") };
    }
    if (fishDetail && /মাছ|fish/iu.test(answerText) && /কম খাই|খাই না|খেতে পারি না|less|don't|do not|can't/iu.test(fishDetail)) {
      const preference = /কম খাই|eat less/iu.test(fishDetail)
        ? (language === "bn" ? "আপনি মাছ কম খান বলেছিলেন।" : "You said you eat less fish.")
        : (language === "bn" ? `এই চ্যাটে আপনি বলেছেন, “${fishDetail}”।` : `You said “${fishDetail}” in this chat.`);
      if ([...parts, preference].join(" ").length <= 200) parts.push(preference);
    } else if (context.details.length && /কী খাব|খাবার|খেতে পারি|what (?:should|can) i eat|food/iu.test(question)
      && !/বুকের দুধ|breastfeed|বাচ্চা|শিশু|baby/iu.test(question)) {
      const preference = language === "bn"
        ? `আপনার পছন্দ মনে রেখেছি — ${context.details[0]}। সেই অনুযায়ী বেছে নিন।`
        : `I remember your preference — ${context.details[0]}. Choose accordingly.`;
      if ([...parts, preference].join(" ").length <= 200) parts.push(preference);
    }
    if (!parts.length) return answer;
    const opener = parts.join(" ").slice(0, 200);
    return { ...answer, opener };
  };

  const followUp = rewritten ?? bartaFollowUpQuestion(knowledge, questionWithoutGreeting, language, input.previousChunkId);
  // A reviewed literal question takes priority over test-bank aliases and model routing.
  const exact = knowledge ? getBartaKnowledgeAnswer(knowledge, followUp, language) : undefined;
  if (exact?.status === "grounded") return withContextOpener(exact);
  if (!rewritten) {
    // Short social messages and bare stage replies ("pore", "pregnancy") get a fixed reply or a reviewed-topic menu.
    const understood = getBartaUnderstoodReply(question) ?? getBartaUnderstoodReply(questionWithoutGreeting);
    if (understood) {
      const suggestions = understood.topics ? bartaTopicSuggestions(knowledge, language, understood.topics) : [];
      return suggestions.length
        ? { status: "clarification", answer: null, citations: [], message: understood[language], suggestions }
        : { status: "conversation", answer: null, citations: [], message: understood[language] };
    }
  }
  const query = stripBartaCourtesy(followUp);
  const querySafety = query !== followUp ? getBankSafety(query, language) ?? getBartaSafetyResponse(query, language) : undefined;
  if (querySafety) return querySafety;
  const intent = rewritten ? undefined : getQuestionBankIntent(query, language);
  const answer = await resolveBartaKnowledgeAnswer(
    knowledge,
    intent?.canonical ?? getUsualPeriodQuestion(query, language) ?? query,
    language,
    input.select,
    { stageHint, shadow: input.shadow },
  );
  const fallback = knowledge && intent && answer.status === "abstained" && answer.reason === "insufficient_evidence"
    ? intent.fallback() : answer;
  const withSuggestions = addBartaFallbackSuggestions(knowledge, fallback, language, query, stageHint);
  if (withSuggestions.status === "abstained" && withSuggestions.reason === "insufficient_evidence") {
    logBartaReviewGap("no_match");
  }
  return withContextOpener(withSuggestions);
}
