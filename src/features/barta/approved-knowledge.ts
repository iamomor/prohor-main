import { z } from "zod";
import {
  bartaAnswerSchema,
  citationSchema,
  knowledgeSourceSchema,
  type BartaAnswer,
} from "@/lib/contracts/barta";
import { isMinorBartaTypo } from "./question-matching";
import {
  bartaEvidenceCoversIntent, bartaQuestionIntent, buildSemanticIndex,
  isSpecificBartaIntent, rankSemanticMatches, type BartaQuestionIntent, type SemanticIndex,
} from "./semantic-matching";
import type { BartaShadowSample } from "./shadow-ranking";
import { collectBartaReviewGap } from "./review-queue";
import { findBartaConcepts } from "./barta-understanding";
import { educationTopicIds, educationTopics, starterTopicLabels, type EducationTopic } from "./education-topics";
import { dateSchema, idSchema, languageSchema, nonEmptyText, timestampSchema } from "@/lib/contracts/common";

// The account-backed source contract remains unchanged. A public terminology
// reference instead records project selection and the time we checked it.
const selectedReferenceSchema = z.strictObject({
  ...knowledgeSourceSchema.shape,
  selection: z.enum(["project_terminology_reference", "project_education_reference"]),
  publicationYear: z.number().int().min(1900).max(2100).optional(),
  applicability: nonEmptyText(160).optional(),
  reviewDue: dateSchema.optional(),
  reviewedByUserId: z.null(),
  reviewedAt: timestampSchema,
  reviewStatus: z.literal("approved"),
});

const reviewedPassageSchema = z.strictObject({
  chunkId: idSchema,
  sourceId: idSchema,
  sourceVersion: nonEmptyText(100),
  locator: nonEmptyText(200),
  page: z.number().int().positive().optional(),
  topic: z.enum(educationTopicIds).optional(),
  stage: z.enum(["pregnancy", "after_birth"]).optional(),
  audience: z.enum(["mother", "newborn", "mother_and_newborn"]).optional(),
  reviewDue: dateSchema.optional(),
  translationGroup: idSchema.optional(),
  language: languageSchema,
  questions: z.array(nonEmptyText(1200)).min(1),
  text: nonEmptyText(12000),
  reviewStatus: z.enum(["pending", "approved", "withdrawn"]),
  reviewBasis: z.enum(["account_review", "project_reference_check"]).default("account_review"),
  reviewedByUserId: idSchema.nullable(),
  reviewedAt: timestampSchema.nullable(),
  reuseBasis: nonEmptyText(500).nullable(),
}).refine((passage) => passage.reviewStatus !== "approved"
  || Boolean(passage.reviewedAt && passage.reuseBasis && (
    passage.reviewBasis === "account_review" ? passage.reviewedByUserId : passage.reviewedByUserId === null
  )), {
  message: "Passage approval requires its review record, check time and reuse basis.",
});

export const corpusSchema = z.strictObject({
  sources: z.array(z.union([knowledgeSourceSchema, selectedReferenceSchema])),
  passages: z.array(reviewedPassageSchema),
});

export type BartaCorpus = z.input<typeof corpusSchema>;
type Language = z.output<typeof languageSchema>;
type Citation = z.output<typeof citationSchema>;
type Passage = Pick<BartaCorpus["passages"][number], "audience" | "stage"> & { text: string; citation: Citation; topic?: EducationTopic };
type IndexedPassage = Passage & { language: Language; questions: string[] };
export type BartaKnowledge = {
  available: boolean;
  index: Map<string, IndexedPassage | null>;
  topicsByChunk: Map<string, EducationTopic>;
  /** Meaning-based (TF-IDF + character n-gram) index over reviewed wordings, per language. */
  semantic: Record<Language, { index: SemanticIndex; byChunk: Map<string, IndexedPassage> }>;
};

/**
 * Review-queue logging for coverage gaps: category and topic only, never the
 * raw question, so the dataset team can see what to review next without any
 * private chat text leaving the request.
 */
export function logBartaReviewGap(category: "near_match" | "missing_concept" | "no_match" | "intent_mismatch", topic?: EducationTopic): void {
  collectBartaReviewGap({ category, topic });
  console.info(JSON.stringify({ event: "barta_review_gap", category, ...(topic && { topic }) }));
}

export type BartaIntentOption = {
  id: string; example: string; evidence?: string;
  topic?: EducationTopic; intent?: BartaQuestionIntent;
  stage?: string; audience?: string;
};
export type BartaIntentSelector = (
  question: string,
  options: BartaIntentOption[],
) => Promise<string | null>;

const limitations = {
  en: "General information from the cited passage. For advice about your own care, speak with a qualified health professional.",
  bn: "উল্লিখিত সূত্র থেকে সাধারণ তথ্য দেওয়া হয়েছে। নিজের সেবা নিয়ে পরামর্শের জন্য যোগ্য স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন।",
};

const abstentions = {
  en: {
    insufficient_evidence: "The sources I have don’t cover this question. You can try a more specific question or ask a doctor or midwife about your care.",
    conflicting_evidence: "I found conflicting material for this question. A doctor or midwife can help you work out what applies to your care.",
    sources_unavailable: "The reviewed sources are temporarily unavailable. Please try again later.",
  },
  bn: {
    insufficient_evidence: "আমার সূত্রগুলোতে এই প্রশ্নের উত্তর নেই। আরও নির্দিষ্ট করে জিজ্ঞেস করতে পারেন। নিজের সেবা নিয়ে জানতে চিকিৎসক বা ধাত্রীর সঙ্গে কথা বলুন।",
    conflicting_evidence: "এই প্রশ্নে সূত্রগুলোর তথ্য এক নয়। আপনার ক্ষেত্রে কী প্রযোজ্য, তা জানতে চিকিৎসক বা ধাত্রীর সঙ্গে কথা বলুন।",
    sources_unavailable: "যাচাই করা সূত্রগুলো আপাতত পাওয়া যাচ্ছে না। একটু পরে আবার চেষ্টা করতে পারেন।",
  },
};

export function questionKey(language: Language, question: string): string {
  const normalized = question.normalize("NFKC").toLowerCase().trim()
    .replace(/[‘’]/gu, "'")
    // Bangla digits and the common বেথা typo must not split one question into two keys.
    .replace(/[০-৯]/gu, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)))
    .replace(/বেথা/gu, "ব্যথা")
    .replace(/\s+/gu, " ")
    .replace(/[?.!।]+$/u, "").trim();
  return `${language}:${normalized}`;
}

const publishedHosts = new Map([
  ["World Health Organization", { host: "www.who.int", path: "/" }],
  ["NHS", { host: "www.nhs.uk", path: "/pregnancy/" }],
  ["UNICEF Bangladesh", { host: "www.unicef.org", path: "/bangladesh/" }],
  ["Directorate General of Health Services, Bangladesh", { host: "hospitaldghs.gov.bd", path: "/wp-content/uploads/" }],
]);

function isApprovedPublisher(publisher: string, address: string): boolean {
  // These accessibility references are allowed by exact, public URL.
  if (publisher === "NHS England" || publisher === "Birthrights") {
    return (publisher === "NHS England" ? [
      "https://www.england.nhs.uk/learning-disabilities/improving-health/reasonable-adjustments/",
      "https://www.england.nhs.uk/long-read/accessible-information-standard-requirements-dapb1605/",
      "https://www.england.nhs.uk/accessible-information-standard/why-its-important/",
    ] : ["https://birthrights.org.uk/factsheets/disability-and-long-term-health-conditions-and-maternity-care/"]).includes(address);
  }
  const rule = publishedHosts.get(publisher);
  if (!rule) return false;
  try {
    const url = new URL(address);
    const approvedPath = url.pathname.startsWith(rule.path)
      || (publisher === "NHS" && [
        "/symptoms/period-pain/", "/symptoms/diarrhoea-and-vomiting/", "/conditions/gestational-diabetes/",
        "/baby/caring-for-a-newborn/sudden-infant-death-syndrome-sids/",
        "/baby/caring-for-a-newborn/how-to-change-your-babys-nappy/",
        "/baby/caring-for-a-newborn/soothing-a-crying-baby/",
      ].includes(url.pathname));
    return url.origin === `https://${rule.host}` && !url.username && !url.password && approvedPath;
  } catch {
    return false;
  }
}

export function prepareBartaKnowledge(input: unknown, now = new Date()): BartaKnowledge | null {
  const parsed = corpusSchema.safeParse(input);
  if (!parsed.success) return null;

  const { sources, passages } = parsed.data;
  const today = now.toISOString().slice(0, 10);
  const currentSources = new Map(sources.map((source) => [source.id, source]));
  if (currentSources.size !== sources.length) return null;
  if (new Set(passages.map((passage) => passage.chunkId)).size !== passages.length) return null;

  const groups = new Map<string, IndexedPassage[]>();
  for (const passage of passages) {
    const source = currentSources.get(passage.sourceId);
    if (passage.reviewStatus !== "approved" || !passage.reviewedAt
      || source?.reviewStatus !== "approved" || source.version !== passage.sourceVersion) {
      continue;
    }

    if (("selection" in source) !== (passage.reviewBasis === "project_reference_check")
      || (passage.reviewDue && passage.reviewDue <= today)) {
      continue;
    }

    if ("selection" in source && source.selection === "project_education_reference"
      && (!source.reviewDue || source.reviewDue <= today || !isApprovedPublisher(source.publisher, source.url))) {
      continue;
    }

    const publicationYear = source.publishedOn ? Number(source.publishedOn.slice(0, 4))
      : "publicationYear" in source ? source.publicationYear : undefined;
    const entry: IndexedPassage = {
      topic: passage.topic,
      audience: passage.audience,
      stage: passage.stage,
      language: passage.language,
      questions: passage.questions,
      text: passage.text,
      citation: citationSchema.parse({
        sourceId: source.id,
        chunkId: passage.chunkId,
        sourceVersion: source.version,
        title: source.title,
        publisher: source.publisher,
        url: source.url,
        locator: passage.locator,
        reviewedAt: passage.reviewedAt,
        ...(publicationYear && { publicationYear }),
        ...(passage.page && { page: passage.page }),
      }),
    };

    // Connect only reviewed translations of the same precisely located evidence.
    const groupKey = passage.translationGroup
      ? JSON.stringify([passage.translationGroup, source.id, source.version, passage.locator, passage.page, passage.topic, passage.stage, passage.audience])
      : passage.chunkId;
    const group = groups.get(groupKey);
    if (group) group.push(entry);
    else groups.set(groupKey, [entry]);
  }

  const index: BartaKnowledge["index"] = new Map();
  for (const group of groups.values()) {
    const paired = group.length === 2 && group[0].language !== group[1].language;
    for (const entry of group) {
      const questions = paired ? [...group[0].questions, ...group[1].questions] : entry.questions;
      for (const question of questions) {
        const key = questionKey(entry.language, question);
        if (key === `${entry.language}:`) continue;
        const previous = index.get(key);
        if (previous === undefined) index.set(key, entry);
        else if (previous?.citation.chunkId !== entry.citation.chunkId) index.set(key, null);
      }
    }
  }

  // Chip-label parity: the welcome chips show short labels that differ from the
  // canonical questions. Register each label as an alias of its topic's passage
  // so typing the label she sees reaches the same answer as tapping the chip.
  for (const [topic, label] of Object.entries(starterTopicLabels)) {
    for (const language of ["bn", "en"] as const) {
      const passage = index.get(questionKey(language, educationTopics[topic as EducationTopic][language]));
      if (!passage) continue;
      const key = questionKey(language, label[language]);
      const previous = index.get(key);
      if (previous === undefined) index.set(key, passage);
      else if (previous?.citation.chunkId !== passage.citation.chunkId) index.set(key, null);
    }
  }

  const topicsByChunk = new Map<string, EducationTopic>();
  for (const passage of index.values()) {
    if (passage?.topic) topicsByChunk.set(passage.citation.chunkId, passage.topic);
  }
  const semantic = { bn: { index: buildSemanticIndex([]), byChunk: new Map<string, IndexedPassage>() },
    en: { index: buildSemanticIndex([]), byChunk: new Map<string, IndexedPassage>() } } as BartaKnowledge["semantic"];
  for (const language of ["bn", "en"] as const) {
    const documents: { id: string; text: string }[] = [];
    for (const group of groups.values()) {
      for (const entry of group) {
        if (entry.language !== language) continue;
        semantic[language].byChunk.set(entry.citation.chunkId, entry);
        for (const wording of [...entry.questions,
          ...(entry.topic ? [educationTopics[entry.topic].bn, educationTopics[entry.topic].en] : [])]) {
          if (index.get(questionKey(language, wording)) === null) continue;
          documents.push({ id: entry.citation.chunkId, text: wording });
        }
      }
    }
    semantic[language].index = buildSemanticIndex(documents);
  }
  return { available: [...index.values()].some((passage) => passage !== null), index, topicsByChunk, semantic };
}

export function getBartaKnowledgeAnswer(
  knowledge: BartaKnowledge | null,
  question: string,
  language: Language,
): BartaAnswer {
  const passage = knowledge?.index.get(questionKey(language, question));
  if (!passage) {
    const reason = knowledge ? "insufficient_evidence" : "sources_unavailable";
    return bartaAnswerSchema.parse({
      status: "abstained",
      reason,
      answer: null,
      citations: [],
      message: abstentions[language][passage === null ? "conflicting_evidence" : reason],
    });
  }

  return groundedAnswer(knowledge, passage, language);
}

/** The exact reviewed passage she was just shown, by chunk — for source /
 * why / repeat follow-ups, which must cite that passage, never a guess. */
export function getBartaPreviousAnswer(
  knowledge: BartaKnowledge | null,
  chunkId: string | undefined,
  language: Language,
  opener?: string,
): BartaAnswer | undefined {
  if (!knowledge || !chunkId) return undefined;
  const passage = knowledge.semantic[language].byChunk.get(chunkId)
    ?? knowledge.semantic[language === "bn" ? "en" : "bn"].byChunk.get(chunkId);
  return passage ? groundedAnswer(knowledge, passage, language, opener) : undefined;
}

const relatedTopic: Partial<Record<EducationTopic, EducationTopic>> = {
  anc: "ancVisits",
  ancVisits: "nutrition",
  postnatal: "postnatalVisits",
  newborn: "babyHygiene",
  breastfeeding: "solidFood",
  babyHygiene: "babyBath",
  babyBath: "cordCare",
  cordCare: "diaper",
  diaper: "babySleep",
  feedingAtWork: "breastfeedingPosition",
  babyWater: "breastfeeding",
  babySleep: "homeSafety",
  babyCrying: "babySleep",
  nutrition: "balancedMeals",
  balancedMeals: "foodSafety",
  firstCheckup: "ultrasound",
  pregnancyBasics: "anc",
  maternalHealth: "warningSigns",
  birthPlan: "postnatal",
};

export function bartaFollowUpQuestion(
  knowledge: BartaKnowledge | null,
  question: string,
  language: Language,
  previousChunkId?: string,
): string {
  if (!previousChunkId || !knowledge) return question;
  const context = knowledge.topicsByChunk.get(previousChunkId);
  const normalized = questionKey(language, question).slice(3);
  const repeat = /^(?:explain it in simple language|explain it simply|say that again|সহজ ভাষায় বুঝিয়ে বলুন|আবার বলুন|easy kore bujhiye bolen)$/u;
  if (context && repeat.test(normalized)) {
    const prompt = educationTopics[context][language];
    if (knowledge.index.get(questionKey(language, prompt))) return prompt;
  }
  const followUps = {
    anc: { topic: "ancVisits", phrases: ["what happens there", "what happens at those visits", "সেখানে কী হয়", "sekhane ki hoy"] },
    ancVisits: { topic: "nutrition", phrases: ["what about nutrition", "what about food", "খাবার নিয়ে কী", "khabar niye ki"] },
    postnatal: { topic: "newborn", phrases: ["what about the newborn", "what about the baby", "নবজাতকের যত্ন কী", "bacchar jotno ki"] },
  } satisfies Partial<Record<EducationTopic, { topic: EducationTopic; phrases: string[] }>>;
  const followUp = context && context in followUps ? followUps[context as keyof typeof followUps] : undefined;
  const topic = followUp?.phrases.some((phrase) => normalized === phrase || isMinorBartaTypo(normalized, phrase))
    ? followUp.topic : undefined;
  if (!topic) return question;
  const prompt = educationTopics[topic][language];
  return knowledge.index.get(questionKey(language, prompt)) ? prompt : question;
}

const vagueQuestions = /^(?:pregnent|pregnancy|prégnency|gorvo|garbho|গর্ব|গর্ভ|ব্যথা|ami bhoy pachchi|what should i do|is it safe|is it normal|is that normal|what about (?:it|that|this)|what do you mean|what do i do|how (?:often|long|much|many)|when|help me|এটা কি স্বাভাবিক|কী করব|এ বিষয়ে বলুন|কতবার|কখন|ki korbo|koto bar|kokhon)$/u;
const topicFragments: Partial<Record<EducationTopic, readonly string[]>> = {
  anc: ["anc", "antenatal care", "prenatal care", "গর্ভকালীন সেবা", "gorbhokalin sheba"],
  ancVisits: ["anc visits", "prenatal visits", "antenatal visits", "prenatal visit", "antenatal visit", "checkup", "checkups", "pregnancy checkup", "চেকআপ", "গর্ভকালীন চেকআপ"],
  nutrition: ["nutrition", "food", "pregnancy food", "pregnancy diet", "খাবার", "khabar", "পুষ্টি", "গর্ভাবস্থায় খাবার"],
  breastfeeding: ["breastfeeding", "breast feeding", "বুকের দুধ", "buker dudh"],
  postnatal: ["postnatal", "postnatal care", "postpartum care", "care after birth", "প্রসবের পরের সেবা", "deliveryr porer care"],
  newborn: ["newborn", "newborn care", "baby care", "নবজাতক", "শিশুর যত্ন", "baccha", "bacchar jotno"],
  pregnancyBasics: ["trimester", "trimesters", "ট্রাইমেস্টার"],
  balancedMeals: ["pregnancy meals", "গর্ভাবস্থার খাবার"],
  warningSigns: ["warning signs", "বিপদের লক্ষণ"],
  maternalHealth: ["pre-eclampsia", "preeclampsia", "প্রি-এক্ল্যাম্পসিয়া"],
  mentalWellbeing: ["mental health", "মানসিক স্বাস্থ্য"],
  birthPlan: ["birth plan", "প্রসব পরিকল্পনা"],
};

const infantWords = /(?:\b(?:baby|infant|newborn|baccha|bacha|bacca|bachcha|bacchar|bachchar|nobojatok)\b|বাচ্চা|শিশু|নবজাতক)/u;
const pregnancyWords = /(?:\b(?:pregnant|pregnancy|gorboboti|gorbhoboti|gorbhobosthay)\b|গর্ভাবস্থা|গর্ভবতী)/u;
const dailyCareWords = /(?:\b(?:care|manage|look after|handle|jotno|samla\p{L}*)\b|যত্ন|সামলা|দেখাশোনা)/u;
const specificConcerns = /(?:\b(?:fever|rash|bleed\p{L}*|vomit\p{L}*|dehydrat\p{L}*|pain|injur\p{L}*|fit|fits|seizure|breath\p{L}*|faint\p{L}*|medicin\p{L}*|dose|swelling|jaundice|jor|bomi|betha|byatha|oshudh|rokto)\b|জ্বর|রক্ত|বমি|ব্যথা|শ্বাস|ওষুধ|আঘাত|খিঁচুনি|জন্ডিস)/u;

const genericMatchWords = new Set([
  "baby", "pregnancy", "pregnant", "newborn", "mother", "child", "infant",
  "for", "with", "when", "about", "should", "during", "my", "your", "help", "safe", "care",
  "korbo", "kivabe", "kemon", "amar", "baccha", "nobojatok", "শিশু", "নবজাতক", "বাচ্চা",
]);

function similarQuestionTopics(knowledge: BartaKnowledge, question: string, language: Language): EducationTopic[] {
  const informativeTerms = (text: string) => new Set(searchTerms(text)
    .filter((term) => Array.from(term).length >= 3 && !genericMatchWords.has(term)));
  const query = informativeTerms(question);
  if (query.size < 2) return [];
  const scores = new Map<EducationTopic, number>();
  for (const [key, passage] of knowledge.index) {
    if (!key.startsWith(`${language}:`) || !passage?.topic) continue;
    const terms = informativeTerms(key.slice(3));
    const overlap = [...query].filter((term) => terms.has(term)).length;
    const score = overlap / Math.max(query.size, terms.size);
    if (overlap >= 2 && score >= 0.5) {
      scores.set(passage.topic, Math.max(score, scores.get(passage.topic) ?? 0));
    }
  }
  return [...scores.entries()].sort((first, second) => second[1] - first[1]).slice(0, 3).map(([topic]) => topic);
}

function nearbyCare(knowledge: BartaKnowledge, question: string, language: Language, includeLexical: boolean, stageHint?: "pregnancy" | "baby"): BartaAnswer | undefined {
  if (specificConcerns.test(question) || /[?।!]/u.test(question.replace(/[?।!]+$/u, ""))) return undefined;
  const baby = infantWords.test(question);
  const pregnant = pregnancyWords.test(question);
  const topics: EducationTopic[] = [];
  if (baby) {
    if (/(?:\b(?:sleep\p{L}*|ghum|cot|pillow)\b|ঘুম|বালিশ)/u.test(question)) topics.push("babySleep");
    if (/(?:\b(?:bath\p{L}*|gosol|gosh?ol)\b|গোসল|স্নান)/u.test(question)) topics.push("babyBath");
    if (/(?:\b(?:cord|nabhi\p{L}*)\b|নাভি)/u.test(question)) topics.push("cordCare");
    if (/(?:\b(?:diaper|diapers|nappy|nappies|dayapar)\b|ডায়াপার|ডায়াপার)/u.test(question)) topics.push("diaper");
    if (/(?:\b(?:food|solids?|khabar|complementary)\b|বাড়তি খাবার|শক্ত খাবার)/u.test(question)) topics.push("solidFood");
    if (/(?:\b(?:cry\p{L}*|kande|kandle|kanna)\b|কাঁদ|কান্না)/u.test(question)) topics.push("babyCrying");
    if (/(?:\b(?:smoke|smoking|dhoya|dhua)\b|ধোঁয়া|ধূমপান)/u.test(question)) topics.push("homeSafety");
    if (/(?:\b(?:play|khela|khelbo)\b|খেলাধুলা|খেলব)/u.test(question)) topics.push("babyPlay");
  }
  if (pregnant && /(?:\b(?:travel\p{L}*|journey|seat ?belt|bhromon)\b|ভ্রমণ|সিটবেল্ট)/u.test(question)) topics.push("pregnancyTravel");
  if (pregnant && /(?:\b(?:sleep\p{L}*|ghum|kaj|chores)\b|ঘুম|বিশ্রাম|দৈনন্দিন কাজ)/u.test(question)) topics.push("pregnancySleep", "everydayWellbeing");

  // A recognised subject ("belly button", "bath") beats the generic baby-care menu, but never pre-empts the model selector.
  const concept = !topics.length && includeLexical ? findBartaConcepts(question, stageHint) : undefined;
  // Uncovered subjects (vaccines, jaundice) fall through to the fallback that says so plainly.
  if (concept?.missing) return undefined;
  if (concept && !concept.missing) topics.push(...concept.topics);
  const broadCare = baby && !topics.length && dailyCareWords.test(question);
  if (broadCare) topics.push("newborn", "babySleep", "solidFood");
  if (!topics.length && includeLexical) topics.push(...similarQuestionTopics(knowledge, question, language));
  if (!topics.length) return undefined;

  const reply = clarify(knowledge, language, topics);
  if (reply.status !== "clarification" || !reply.suggestions.length) return undefined;
  return {
    ...reply,
    message: broadCare
      ? language === "bn"
        ? "বাচ্চার বয়স কত? খাওয়ানো, ঘুম নাকি প্রতিদিনের যত্ন নিয়ে জানতে চান? নিচের যেকোনো প্রশ্ন বেছে নিতে পারেন।"
        : "How old is your baby? Are you asking about feeding, sleep, or everyday care? You can choose a question below."
      : language === "bn"
        ? "আপনার প্রশ্নের কাছাকাছি এই বিষয়গুলো নিয়ে আমার যাচাই করা তথ্য আছে। কোনটি জানতে চান?"
        : "I have reviewed information on these related questions. Which one fits what you meant?",
  };
}

function approvedSuggestions(knowledge: BartaKnowledge, language: Language, topics: EducationTopic[]): string[] {
  return [...new Set(topics)].map((topic) => educationTopics[topic][language])
    .filter((prompt) => knowledge.index.get(questionKey(language, prompt))).slice(0, 3);
}

export function bartaTopicSuggestions(knowledge: BartaKnowledge | null, language: Language, topics: EducationTopic[]): string[] {
  return knowledge ? approvedSuggestions(knowledge, language, topics) : [];
}

/** Topics whose reviewed question wordings share rare words with the question (word-overlap, not semantic). */
function lexicalTopics(knowledge: BartaKnowledge, question: string, language: Language): EducationTopic[] {
  const terms = (text: string) => new Set(searchTerms(text).filter((term) => Array.from(term).length >= 3 && !genericMatchWords.has(term)));
  const query = terms(question);
  if (!query.size) return [];
  const aliases: { topic: EducationTopic; terms: Set<string> }[] = [];
  for (const [key, passage] of knowledge.index) {
    if (passage?.topic && key.startsWith(`${language}:`)) aliases.push({ topic: passage.topic, terms: terms(key.slice(3)) });
  }
  const scores = new Map<EducationTopic, number>();
  let matched = 0;
  for (const term of query) {
    const holders = new Set(aliases.filter((alias) => alias.terms.has(term)).map((alias) => alias.topic));
    // A word found under many topics says little about which one is meant.
    if (!holders.size || holders.size > 4) continue;
    matched++;
    for (const topic of holders) scores.set(topic, (scores.get(topic) ?? 0) + 1 / holders.size);
  }
  // One shared word is enough only when it is the whole question ("weather today" must not match "hot weather").
  if (matched < Math.min(2, query.size)) return [];
  return [...scores.entries()].filter(([, score]) => score >= 0.5)
    .sort((first, second) => second[1] - first[1]).slice(0, 3).map(([topic]) => topic);
}

const fallbackCopy = {
  related: {
    en: "I have reviewed information close to your question. Which of these do you mean? Choose one to put it in the question box.",
    bn: "আপনার প্রশ্নের কাছাকাছি যাচাই করা তথ্য আছে। এর কোনটি জানতে চান? প্রশ্নের ঘরে নিতে একটি বেছে নিন।",
  },
  missing: {
    en: (subject: string) => `I don’t have reviewed information about ${subject} yet, so I will not guess. Please ask a doctor, midwife or health worker about your own situation — you can note the question down for your next check-up. These related topics may still help:`,
    bn: (subject: string) => `${subject} নিয়ে আমার কাছে এখনো যাচাই করা তথ্য নেই, তাই অনুমান করে বলব না। নিজের ক্ষেত্রে ডাক্তার, মিডওয়াইফ বা স্বাস্থ্যকর্মীকে জিজ্ঞেস করুন — প্রশ্নটি পরের চেকআপের জন্য লিখে রাখতে পারেন। এর কাছাকাছি এই বিষয়গুলো কাজে আসতে পারে:`,
  },
  general: {
    en: "I can only answer from reviewed sources about pregnancy, birth, recovery and baby care, and I don’t have an answer for this one. Try a few different words, or start with one of these:",
    bn: "আমি শুধু গর্ভাবস্থা, প্রসব, প্রসবের পর সুস্থ হওয়া ও শিশুর যত্ন নিয়ে যাচাই করা সূত্র থেকে উত্তর দিই, এই প্রশ্নের উত্তর আমার কাছে নেই। অন্য কয়েকটি শব্দে লিখুন, অথবা এগুলোর একটি দিয়ে শুরু করুন:",
  },
};

export function addBartaFallbackSuggestions(
  knowledge: BartaKnowledge | null, answer: BartaAnswer, language: Language, question = "",
  stageHint?: "pregnancy" | "baby",
): BartaAnswer {
  if (!knowledge?.available || answer.status !== "abstained" || answer.reason !== "insufficient_evidence") return answer;

  const shopping = /^(?:(?:best|cheap) (?:phone|mobile|laptop)|(?:buy|price of) (?:a |an )?(?:phone|mobile|laptop))(?:\b|$)/iu.test(question);
  const concept = shopping ? undefined : findBartaConcepts(question, stageHint);
  const inferred = shopping ? [] : concept?.topics ?? lexicalTopics(knowledge, question, language);
  const related = approvedSuggestions(knowledge, language, inferred);
  if (related.length) {
    const subject = concept?.missing?.[language];
    return bartaAnswerSchema.parse({
      status: "clarification", answer: null, citations: [], suggestions: related,
      message: subject ? fallbackCopy.missing[language](subject) : fallbackCopy.related[language],
    });
  }
  const suggestions = approvedSuggestions(knowledge, language, ["anc", "postnatal", "newborn"]);
  return suggestions.length ? { ...answer, message: fallbackCopy.general[language], suggestions } : answer;
}

function clarify(knowledge: BartaKnowledge, language: Language, topics: EducationTopic[]): BartaAnswer {
  const suggestions = approvedSuggestions(knowledge, language, topics);
  return bartaAnswerSchema.parse({
    status: "clarification",
    answer: null,
    citations: [],
    suggestions,
    message: language === "bn"
      ? (suggestions.length ? "কোন বিষয়ে জানতে চান, একটু বলবেন? নিচের একটি প্রশ্নও বেছে নিতে পারেন।" : "কোন বিষয়ে জানতে চান, একটু বলবেন?")
      : (suggestions.length ? "What would you like to know? Add a detail or choose a question below." : "What would you like to know? Could you add a little more detail?"),
  });
}

function typoMatches(knowledge: BartaKnowledge, question: string, language: Language) {
  const matches = new Map<string, Passage>();
  let includesConflict = false;
  for (const [key, passage] of knowledge.index) {
    if (!key.startsWith(`${language}:`) || !isMinorBartaTypo(question, key.slice(3))) continue;
    if (passage === null) includesConflict = true;
    else if (passage.topic) matches.set(passage.citation.chunkId, passage);
  }
  return { passages: [...matches.values()], includesConflict };
}

function groundedAnswer(knowledge: BartaKnowledge | null, passage: Passage, language: Language, opener?: string): BartaAnswer {
  const next = passage.topic && relatedTopic[passage.topic];
  const prompt = next ? educationTopics[next][language] : undefined;
  const followUp = prompt && knowledge?.index.get(questionKey(language, prompt)) ? prompt : undefined;
  const claims = [...new Intl.Segmenter(language, { granularity: "sentence" }).segment(passage.text)]
    .map(({ segment }) => ({ text: segment.trim(), chunkId: passage.citation.chunkId }));
  // Display only claims reconstructed from the selected passage in the requested language.
  const claimText = claims.map((claim) => claim.text).join(" ");
  const normalizeSpace = (value: string) => value.replace(/\s+/gu, " ").trim();
  if (normalizeSpace(passage.text) !== normalizeSpace(claimText)
    || claims.some((claim) => claim.chunkId !== passage.citation.chunkId)) {
    return bartaAnswerSchema.parse({
      status: "abstained", reason: "insufficient_evidence", answer: null, citations: [],
      message: abstentions[language].insufficient_evidence,
    });
  }
  return bartaAnswerSchema.parse({
    status: "grounded",
    ...(opener && { opener }),
    answer: passage.text,
    citations: [passage.citation],
    limitations: [limitations[language]],
    ...(passage.topic && { claims, confidence: "source_supported", actionLevel: "education" }),
    ...(followUp && { followUp }),
  });
}

function combineReviewedAnswers(question: string, knowledge: BartaKnowledge, language: Language): BartaAnswer | undefined {
  const parts = question.normalize("NFKC").trim().replace(/[?.!।]+$/u, "").split(/\s*\?\s*/u);
  if (parts.length !== 2) return undefined;
  const passages = parts.map((part) => knowledge.index.get(questionKey(language, part)));
  const [first, second] = passages;
  if (!first?.topic || !second?.topic || first.citation.chunkId === second.citation.chunkId) return undefined;

  return combineBartaEvidence(groundedAnswer(knowledge, first, language), groundedAnswer(knowledge, second, language), language);
}

export function combineBartaEvidence(
  left: BartaAnswer, right: BartaAnswer, language: Language,
): Extract<BartaAnswer, { status: "grounded" }> | undefined {
  if (left.status !== "grounded" || right.status !== "grounded" || !left.claims || !right.claims
    || left.citations.some(citation => right.citations.some(other => other.chunkId === citation.chunkId))) return undefined;
  // Two full passages can exceed the answer contract; trim claims from
  // both sides equally rather than dropping her second question entirely.
  for (const keep of [99, 3, 2, 1]) {
    const claims = [...left.claims.slice(0, keep), ...right.claims.slice(0, keep)];
    const parsed = bartaAnswerSchema.safeParse({
      status: "grounded",
      answer: claims.map(claim => claim.text).join(" "),
      citations: [...left.citations, ...right.citations],
      claims,
      limitations: [...new Set([...left.limitations, ...right.limitations, limitations[language]])].slice(0, 10),
      confidence: "source_supported",
      actionLevel: "education",
    });
    if (parsed.success && parsed.data.status === "grounded") return parsed.data;
  }
  return undefined;
}

// Intent words (when/why/how long/কবে/কতদিন) describe the ask, not the
// topic. Keeping them in lexical ranking made every "when ..." question
// a candidate for every other "when ..." question (TT vaccine -> baby
// movement). Topic terms rank candidates; intent is scored separately.
const searchStopwords = new Set([
  "what", "is", "are", "can", "how", "the", "a", "i", "do", "does", "at", "about",
  "when", "why", "where", "which", "who", "should", "will", "would",
  "কি", "কী", "কখন", "কবে", "কেন", "কোথায়", "কীভাবে", "কিভাবে", "কত", "কতদিন", "কতবার", "কয়টা", "কয়বার",
  "kokhon", "kobe", "keno", "kivabe", "kothay", "kotodin", "kotobar", "koyta", "koybar",
]);

function searchTerms(text: string): string[] {
  return (text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [])
    .filter((term) => !searchStopwords.has(term));
}

function characterTerms(text: string): Set<string> {
  const terms = new Set<string>();
  for (const word of searchTerms(text)) {
    const letters = Array.from(word);
    for (let i = 0; i + 2 < letters.length; i++) terms.add(letters.slice(i, i + 3).join(""));
  }
  return terms;
}

function vectorSimilarity(query: Set<string>, alias: string): number {
  const vector = characterTerms(alias);
  if (!vector.size || !query.size) return 0;
  const overlap = [...query].filter((term) => vector.has(term)).length;
  return overlap / Math.sqrt(query.size * vector.size);
}

function rankIntentCandidates<T extends { aliases: string[] }>(question: string, candidates: T[]): { candidate: T; score: number }[] {
  const queryTerms = new Set(searchTerms(question));
  const queryVector = characterTerms(question);
  const documents = candidates.map((candidate) => searchTerms(candidate.aliases.join(" ")));
  const averageLength = (documents.reduce((sum, terms) => sum + terms.length, 0) / documents.length) || 1;
  const documentCounts = new Map([...queryTerms].map((term) => [
    term, documents.filter((terms) => terms.includes(term)).length,
  ]));
  return candidates.map((candidate, index) => {
    const terms = documents[index];
    let score = 0;
    for (const [term, count] of documentCounts) {
      const frequency = terms.filter((word) => word === term).length;
      if (!frequency) continue;
      const weight = Math.log1p((documents.length - count + 0.5) / (count + 0.5));
      score += weight * (frequency * 2.2) /
        (frequency + 1.2 * (0.25 + 0.75 * terms.length / averageLength));
    }
    const similarity = Math.max(0, ...candidate.aliases.map((alias) => vectorSimilarity(queryVector, alias)));
    // Intent agreement is a ranking signal, never topic evidence by itself:
    // same-topic why/when/duration wordings separate, while a different
    // topic sharing only "when" gets no boost at all.
    const queryIntent = bartaQuestionIntent(question);
    const aliasIntents = new Set(candidate.aliases.map((alias) => bartaQuestionIntent(alias)));
    const intentScore = queryIntent === "none" ? 0
      : aliasIntents.has(queryIntent) ? 0.45
      : isSpecificBartaIntent(queryIntent) && [...aliasIntents].some((intent) => isSpecificBartaIntent(intent)) ? -0.35
      : 0;
    return { candidate, score: score + similarity + intentScore };
  }).sort((first, second) => second.score - first.score)
    .slice(0, 10);
}

/**
 * Evidence gate for a suggested match. Lexical score alone is not evidence:
 * on the eval set it confidently picked wrong topics ("is fish safe" ->
 * baby sleep). A direct answer needs three independent signals to agree —
 * the match is the clear lexical winner, and the meaning layer's first
 * concept topic is the same topic as the winning passage. Anything weaker
 * keeps the clarifying question, so a wrong passage is never served
 * confidently. Compound questions never take this path: each part must be
 * answered by the reviewed-combination path or not at all.
 */
function isStrongMatch(
  ranked: { candidate: { passage: Passage }; score: number }[],
  index: number,
  question: string,
  stageHint?: "pregnancy" | "baby",
): boolean {
  if (index !== 0 || question.replace(/[?.!।]+$/u, "").match(/[?।!]/u)) return false;
  const [top, runnerUp] = ranked;
  if (top.score < 1.6 || top.score - (runnerUp?.score ?? 0) < 0.45) return false;
  const concept = findBartaConcepts(question, stageHint);
  const intent = bartaQuestionIntent(question);
  return Boolean(concept && !concept.missing && top.candidate.passage.topic
    && concept.topics[0] === top.candidate.passage.topic
    && bartaEvidenceCoversIntent(intent, [top.candidate.passage.text]));
}

export async function resolveBartaKnowledgeAnswer(
  knowledge: BartaKnowledge | null,
  question: string,
  language: Language,
  select?: BartaIntentSelector,
  options?: { stageHint?: "pregnancy" | "baby"; shadow?: (sample: BartaShadowSample) => void },
): Promise<BartaAnswer> {
  const stageHint = options?.stageHint;
  const answer = getBartaKnowledgeAnswer(knowledge, question, language);
  const key = questionKey(language, question);
  if (!knowledge || knowledge.index.has(key)) return answer;
  const combined = combineReviewedAnswers(question, knowledge, language);
  if (combined) return combined;
  const clauses = question.trim().replace(/[?।.!]+$/u, "")
    .split(/\?\s*(?:আর\s+|and\s+)?|[,،]\s*(?:আর|এবং|and)\s+(?=কী|কি|কখন|কবে|কত|how\b|when\b|what\b)/iu);
  if (clauses.length === 2 && clauses.every(clause => clause.trim().length >= 6)) {
    const [first, second] = await Promise.all(clauses.map(clause =>
      resolveBartaKnowledgeAnswer(knowledge, clause, language, undefined, { stageHint })));
    const pair = combineBartaEvidence(first, second, language);
    if (pair) return pair;
  }
  const normalized = key.slice(3);
  const concept = findBartaConcepts(normalized, stageHint);
  let missingFallback: BartaAnswer | undefined;
  if (concept?.missing) {
    logBartaReviewGap("missing_concept", concept.topics[0]);
    // Two gaps have a reviewed passage that honestly covers the adjacent
    // need, labelled as such instead of pretending to answer directly:
    // belly pain gets the warning-sign (triage) passage, and expressed-milk
    // storage gets the passage that points to local storage guidance.
    const adjacent: Partial<Record<string, { topic: EducationTopic; opener: Record<Language, string> }>> = {
      stomachPain: {
        topic: "warningSigns",
        opener: {
          bn: "পেটের ব্যথার কারণ আমি বলতে পারি না। তবে কোন লক্ষণে দ্রুত সাহায্য নিতে হয়, যাচাই করা সূত্রে তা আছে:",
          en: "I cannot say what is causing belly pain. But the reviewed sources do say which signs need help quickly:",
        },
      },
      milkStorage: {
        topic: "feedingAtWork",
        opener: {
          bn: "বের করে রাখা দুধ কতক্ষণ ভালো থাকে, সেই সময়টা আমার যাচাই করা সূত্রে নেই। দুধ বের করে রাখার পরিকল্পনা নিয়ে যা আছে:",
          en: "My reviewed sources do not state how long expressed milk keeps. Here is what they say about planning to express and store milk:",
        },
      },
    };
    if (concept.id === "medicine") {
      // A specific medicine is a clinical decision: keep the see-a-provider
      // next steps (find care, save the question) instead of a topic menu.
      missingFallback = bartaAnswerSchema.parse({
        status: "abstained", reason: "outside_education_scope", answer: null, citations: [],
        message: fallbackCopy.missing[language](concept.missing[language]),
        suggestions: approvedSuggestions(knowledge, language, concept.topics),
      });
    } else {
      const labelled = adjacent[concept.id];
      if (labelled) {
        const passage = knowledge.index.get(questionKey(language, educationTopics[labelled.topic][language]));
        if (passage) return groundedAnswer(knowledge, passage, language, labelled.opener[language]);
      }
      // Dataset-first, global second: a missing concept is exactly where
      // the 60-70% tier and the global selector must get their chance.
      // Only if they find nothing does the honest-limit fallback return.
      missingFallback = answer;
    }
  }
  const fragments = educationTopicIds.filter((topic) => topicFragments[topic]?.includes(normalized));
  if (fragments.length || vagueQuestions.test(normalized)) {
    const topics: EducationTopic[] = fragments.length ? [...fragments] : ["anc", "postnatal", "newborn"];
    if (fragments.includes("anc")) topics.push("ancVisits");
    return clarify(knowledge, language, topics);
  }

  const typo = typoMatches(knowledge, normalized, language);
  if (typo.includesConflict) return answer;
  if (typo.passages.length === 1) return groundedAnswer(knowledge, typo.passages[0], language);
  if (typo.passages.length > 1) {
    return clarify(knowledge, language, typo.passages.flatMap((passage) => passage.topic ? [passage.topic] : []));
  }

  // Meaning-based ranking over the reviewed wordings (TF-IDF + character
  // n-grams, Bangla/Banglish normalization). The evidence gate stays strict:
  // a direct answer needs the vector winner and the meaning layer's first
  // topic to agree, or a near-duplicate wording. A mid-band match becomes a
  // labelled clarification, never a confident wrong-topic answer.
  const compatible = (passage: Passage) => !(stageHint === "baby" && passage.stage === "pregnancy"
    || stageHint === "pregnancy" && passage.audience === "newborn");
  const semantic = rankSemanticMatches(knowledge.semantic[language].index, question, 8)
    .flatMap((match) => {
      const passage = knowledge.semantic[language].byChunk.get(match.id);
      return passage?.topic && compatible(passage) ? [{ ...match, passage, topic: passage.topic }] : [];
    });
  const [semanticTop, semanticRunnerUp] = semantic;
  const semanticMargin = semanticTop ? semanticTop.score - (semanticRunnerUp?.score ?? 0) : 0;
  const compound = Boolean(question.replace(/[?.!।]+$/u, "").match(/[?।!]/u));
  if (options?.shadow && !compound && !specificConcerns.test(question)) {
    const eligible = new Set([...knowledge.semantic[language].byChunk]
      .filter(([, passage]) => passage.topic && compatible(passage)).map(([id]) => id));
    try {
      options.shadow({ question, language, stage: stageHint, sparse: semantic.slice(0, 5).map(hit => hit.id), eligible });
    } catch { /* Shadow evaluation cannot affect the live decision. */ }
  }
  // The meaning layer vetoes a vector winner on a different topic: "is fish
  // safe" is lexically closest to balanced meals, but she asked about food
  // safety, so that match clarifies instead of answering the wrong question.
  // First-topic veto: later union topics are alternatives for clarification,
    // not permission to serve a different topic confidently ("sushi" ->
    // balanced meals, "weaning" -> food safety, "after birth check up" ->
    // general postnatal care).
    const conceptDisagrees = Boolean(concept && semanticTop && concept.topics[0] !== semanticTop.topic);
  const queryIntent = bartaQuestionIntent(question);
  const intentCovered = (passage: Passage, aliases: string[] = []) =>
    bartaEvidenceCoversIntent(queryIntent, [...aliases, passage.text]);
  if (semanticTop && !compound && !concept?.missing && !specificConcerns.test(question) && !conceptDisagrees && intentCovered(semanticTop.passage, semanticTop.passage.questions) && (
    (concept && ((semanticTop.score >= 0.24 && semanticMargin >= 0.06) || (semanticTop.score >= 0.3 && semanticMargin >= 0.03)))
    || (!concept && semanticTop.score >= 0.62 && semanticMargin >= 0.1)
  )) {
    return groundedAnswer(knowledge, semanticTop.passage, language);
  }
  if (semanticTop && isSpecificBartaIntent(queryIntent) && !intentCovered(semanticTop.passage, semanticTop.passage.questions)) {
    logBartaReviewGap("intent_mismatch", semanticTop.topic);
  }
  // A few specific concepts name their passage directly (check-up preparation
  // is the ANC-visits passage even though "প্রস্তুতি" also matches birth-plan
  // wordings). The vector must still see the topic, just not win outright.
  if (concept && !compound && ["checkupPrep", "checkupBring", "travel"].includes(concept.id)) {
    const conceptMatch = semantic.find((match) => match.topic === concept.topics[0]);
    if (conceptMatch && conceptMatch.score >= 0.18 && intentCovered(conceptMatch.passage, conceptMatch.passage.questions)) {
      return groundedAnswer(knowledge, conceptMatch.passage, language);
    }
  }
  // Meaning-first direct answer: the concept layer recognised her subject
  // (dialect/Banglish wording the alias index may not carry, e.g. "baccha
  // kadche") and the corpus has a reviewed passage for exactly that topic.
  // Serving that passage cited beats a near-match chip menu. Guards keep
  // symptom reports, dose/number asks and missing concepts out — those
  // keep their staging / honest-limit paths.
  if (concept && !concept.missing && !compound && !specificConcerns.test(question)
    && intentCovered(
      knowledge.index.get(questionKey(language, educationTopics[concept.topics[0]][language])) ?? { text: "" } as Passage,
      knowledge.index.get(questionKey(language, educationTopics[concept.topics[0]][language]))?.questions ?? [])
    && !/(কয়টা|কতবার|কতটুকু|কতটা|how many|how much|how often|dose|ডোজ|মাত্রা)/iu.test(question)
    // Statement/report shape only ("baccha kadche onek"): an asked question
    // keeps the selector + evidence gate, so concept recognition never
    // bypasses verified selection for questions.
    && (!/(কী|কি|কেন|কখন|কোথায়|কীভাবে|কত|what|why|when|where|how|can i|explain|checklist|\bki\b|kivabe|kokhon|kothay)/iu.test(question)
      || semantic.some((match) => match.topic === concept.topics[0] && match.score >= 0.1))
    && (/(ছে|চ্ছে|তেছে|তেসে|\w+ing\b|kadche|kadse|kadtese|nortese|ghumacche|khacche)/iu.test(question)
      || semantic.some((match) => match.topic === concept.topics[0] && match.score >= 0.1))
    && normalized.split(/\s+/u).filter(Boolean).length >= 2) {
    const topicPassage = knowledge.index.get(questionKey(language, educationTopics[concept.topics[0]][language]));
    if (topicPassage?.topic === concept.topics[0] && compatible(topicPassage)) {
      return groundedAnswer(knowledge, topicPassage, language);
    }
  }
  const relatedAnswer = (): BartaAnswer | undefined => {
    if (!semanticTop || compound || specificConcerns.test(question)) return undefined;
    // Verified-source only: a related answer needs the meaning layer to
    // agree on topic with a clear margin. No verified source = honest
    // limit is acceptable; a wrong-topic health answer never is.
    const midBand = semanticTop.score >= 0.2 && semanticTop.tokenScore >= 0.2
      && semanticMargin >= 0.03 && !concept?.missing
      && !/(jodi|যদি|hypothetical|jante chai|জানতে চাই|khele ki hoy|খেলে কী হয়)/iu.test(question);
    const conceptAgrees = Boolean(concept && (concept.topics[0] === semanticTop.topic
      || (concept.topics.includes(semanticTop.topic) && semanticTop.score >= 0.35 && semanticMargin >= 0.08)));
    if (!midBand || !conceptAgrees || !intentCovered(semanticTop.passage, semanticTop.passage.questions)) return undefined;
    logBartaReviewGap("near_match", semanticTop.topic);
    return groundedAnswer(knowledge, semanticTop.passage, language, language === "bn"
      ? "হুবহু এই প্রশ্নের উত্তর পাইনি আপা — কাছাকাছি বিষয়ে যাচাই করা সূত্রে যা আছে তা দিলাম, নিজের অবস্থার সঙ্গে মিলিয়ে নিন।"
      : "I did not find an exact answer — here is the closest reviewed information, please check it against your own situation.");
  };
  const nearMatch = (): BartaAnswer | undefined => {
    // Compound questions and symptom statements never get a near-match menu:
    // each part must be answered properly, and symptoms are not routine reading.
    if (!semanticTop || compound || specificConcerns.test(question)
      || semanticTop.score < 0.2 || (!concept && semanticTop.tokenScore < 0.25)) return undefined;
    logBartaReviewGap("near_match", semanticTop.topic);
    // Irrelevant-chunk suppression: when the meaning layer recognised a
    // subject, only its topics may be offered — semantic neighbours on
    // other topics are not presented as if they were her question.
    const topics = [...new Set(concept
      ? concept.topics
      : semantic.filter((match) => match.score >= 0.35).map((match) => match.topic))].slice(0, 3);
    const suggestions = approvedSuggestions(knowledge, language, topics);
    if (!suggestions.length) return undefined;
    return bartaAnswerSchema.parse({
      status: "clarification", answer: null, citations: [], suggestions,
      message: language === "bn"
        ? "আপনার প্রশ্নের কাছাকাছি যাচাই করা তথ্য আছে, তবে ঠিক এটাই কি না নিশ্চিত নই। এর কোনটি জানতে চান? একটিতে চাপ দিলেই উত্তর পাবেন।"
        : "I have reviewed information close to your question, but I am not sure it is exactly this. Which one do you mean? Tap one to get the answer.",
    });
  };

  const prefix = `${language}:`;
  type Candidate = { option: BartaIntentOption; passage: IndexedPassage; aliases: string[] };
  const candidates = new Map<string, Candidate>();
  for (const [key, passage] of knowledge.index) {
    if (!passage || !key.startsWith(prefix) || passage.language !== language || !compatible(passage)) continue;
    const id = passage.citation.chunkId;
    const alias = key.slice(prefix.length);
    const candidate = candidates.get(id);
    if (candidate) candidate.aliases.push(alias);
    else candidates.set(id, { option: { id, example: alias }, passage, aliases: [alias] });
  }
  // Selector options carry the best-matching reviewed wording plus topic /
  // intent / stage / audience labels, so the global model judges meaning
  // and ask-dimension, not an arbitrary first alias.
  const queryTerms = new Set(searchTerms(question));
  const decorate = (candidate: Candidate): Candidate => {
    const bestAlias = [...candidate.aliases].sort((a, b) => {
      const score = (alias: string) => searchTerms(alias).filter((term) => queryTerms.has(term)).length
        + (bartaQuestionIntent(alias) === queryIntent && queryIntent !== "none" ? 1 : 0);
      return score(b) - score(a);
    })[0] ?? candidate.option.example;
    candidate.option = {
      id: candidate.option.id, example: bestAlias, evidence: candidate.passage.text,
      topic: candidate.passage.topic, intent: bartaQuestionIntent(bestAlias),
      stage: candidate.passage.stage, audience: candidate.passage.audience,
    };
    return candidate;
  };
  for (const candidate of candidates.values()) decorate(candidate);
  const shortlist = candidates.size ? rankIntentCandidates(question, [...candidates.values()]) : [];

  // A clear lexical winner answers directly, with or without the preview
  // model. Before this gate, every such match was bounced back as a
  // clarifying question, so typed natural questions almost never answered.
  if (shortlist.length && isStrongMatch(shortlist, 0, question, stageHint)) {
    return groundedAnswer(knowledge, shortlist[0].candidate.passage, language);
  }

  // For an unseen wording, search the reviewed source text too. A model may
  // select an existing passage, never supply a clinical claim or a URL.
  if (select && concept?.topics.length && !compound) {
    const terms = new Set(searchTerms(normalized).filter(term => term.length >= 3));
    const evidence = [...candidates.values()].filter(({ passage, aliases }) => {
      if (!passage.topic || !concept.topics.includes(passage.topic)
        || !isApprovedPublisher(passage.citation.publisher, passage.citation.url)) return false;
      // Preserve clarification when a known question already matches part of the request.
      if (aliases.some(alias => searchTerms(alias).some(term => terms.has(term)))) return false;
      const body = new Set(searchTerms(passage.text));
      const overlap = [...terms].filter(term => body.has(term)).length;
      return overlap >= 2 && overlap / terms.size >= 0.4;
    });
    if (evidence.length) {
      try {
        const selected = await select(question, evidence.slice(0, 12).map(({ option }) => option));
        const match = evidence.find(item => item.option.id === selected);
        if (selected && !match) return missingFallback ?? answer;
        if (match?.passage.topic && !intentCovered(match.passage, match.aliases)) {
          logBartaReviewGap("intent_mismatch", match.passage.topic);
          return missingFallback ?? relatedAnswer() ?? nearMatch() ?? answer;
        }
        if (match?.passage.topic) {
          logBartaReviewGap("near_match", match.passage.topic);
          return groundedAnswer(knowledge, match.passage, language, language === "bn"
            ? "হুবহু এই প্রশ্নের উত্তর পাইনি। কাছাকাছি বিষয়ে যাচাই করা সূত্রে যা আছে তা দেখাচ্ছি।"
            : "I found related information in a reviewed source, but not an exact answer.");
        }
      } catch { /* Local reviewed suggestions remain available. */ }
      return missingFallback ?? relatedAnswer() ?? nearMatch() ?? answer;
    }
  }
  if (missingFallback && concept?.id === "medicine") return missingFallback;
  const nearby = nearbyCare(knowledge, normalized, language, !select, stageHint);
  if (nearby) return nearby;
  // Global tier candidates: hybrid fusion, not lexical-first concatenation.
  // Semantic (meaning) and lexical (topic terms) ranks are fused before the
  // 12-option cap, so a paraphrase candidate is never cut by keyword noise
  // and a same-intent different-topic candidate never crowds out the topic.
  const fused = new Map<string, { candidate: Candidate; score: number }>();
  const maxLexical = Math.max(0.001, ...shortlist.map(({ score }) => score));
  for (const { candidate, score } of shortlist) {
    fused.set(candidate.option.id, { candidate, score: Math.max(0, score) / maxLexical });
  }
  for (const hit of semantic) {
    const existing = fused.get(hit.passage.citation.chunkId);
    if (existing) existing.score += 1.6 * hit.score;
    else {
      const candidate = candidates.get(hit.passage.citation.chunkId)
        ?? decorate({ option: { id: hit.passage.citation.chunkId, example: hit.passage.questions[0] ?? hit.topic },
          passage: hit.passage, aliases: hit.passage.questions });
      fused.set(hit.passage.citation.chunkId, { candidate, score: 1.6 * hit.score });
    }
  }
  // Concept-topic passages are always candidates: a subject the corpus
  // names differently (TT vaccine -> postnatal visits) must reach the
  // selector even when neither lexical nor semantic ranking surfaces it.
  if (concept) {
    for (const topic of concept.topics) {
      const passage = knowledge.index.get(questionKey(language, educationTopics[topic][language]));
      if (!passage || !compatible(passage)) continue;
      const candidate = candidates.get(passage.citation.chunkId);
      if (candidate && !fused.has(candidate.option.id)) {
        fused.set(candidate.option.id, { candidate, score: 0.55 });
      }
    }
  }
  // Recognised-topic candidates first within comparable fusion scores: the
  // meaning layer already named her subject.
  const union = [...fused.values()]
    .sort((a, b) => {
      const topicBoost = (item: { candidate: Candidate }) =>
        concept && item.candidate.passage.topic && concept.topics.includes(item.candidate.passage.topic) ? 0.75 : 0;
      return (b.score + topicBoost(b)) - (a.score + topicBoost(a));
    })
    .slice(0, 12)
    .map(({ candidate }) => candidate);
  const maternalMatch = Boolean(concept) || (semanticTop?.score ?? 0) >= 0.15
    || (semanticTop?.tokenScore ?? 0) >= 0.2 || (shortlist[0]?.score ?? 0) >= 1;
  if (!select || !union.length || !maternalMatch) {
    return missingFallback ?? relatedAnswer() ?? nearMatch() ?? answer;
  }
  try {
    const options = union;
    const selected = await select(question, options.map(({ option }) => option));
    if (!selected) {
      return nearbyCare(knowledge, normalized, language, true, stageHint)
        ?? relatedAnswer() ?? nearMatch() ?? missingFallback ?? answer;
    }
    const match = options.find(({ option }) => option.id === selected);
    if (!match) return missingFallback ?? answer;
    // A selector pick on a topic the meaning layer did not recognise is
    // an irrelevant chunk, however fluent: honest limit instead.
    if (concept && match.passage.topic && !concept.topics.includes(match.passage.topic)) {
      logBartaReviewGap("intent_mismatch", match.passage.topic);
      return missingFallback ?? answer;
    }
    // Topic agreement is not intent agreement: a when/duration/frequency/
    // amount/dose ask needs evidence speaking to that dimension, otherwise
    // the honest limit + review queue, never a confident nearby passage.
    if (!intentCovered(match.passage, match.aliases)) {
      logBartaReviewGap("intent_mismatch", match.passage.topic);
      return missingFallback ?? relatedAnswer() ?? nearMatch() ?? answer;
    }
    // Support check: without a recognised concept, the pick must still be
    // among the hybrid top ranks with real semantic/lexical support.
    if (!concept) {
      const semanticHit = semantic.find((hit) => hit.passage.citation.chunkId === match.option.id);
      const lexicalHit = shortlist.find(({ candidate }) => candidate.option.id === match.option.id);
      if ((semanticHit?.score ?? 0) < 0.15 && (lexicalHit?.score ?? 0) < 1) {
        logBartaReviewGap("intent_mismatch", match.passage.topic);
        return missingFallback ?? answer;
      }
    }
    // The model selected a reviewed passage; show it cited and labelled
    // as the closest reviewed information. It never writes its own claim.
    logBartaReviewGap("near_match", match.passage.topic);
    return groundedAnswer(knowledge, match.passage, language, language === "bn"
      ? "কাছাকাছি বিষয়ে যাচাই করা সূত্রে যা আছে তা দিলাম আপা — নিজের অবস্থার সঙ্গে মিলিয়ে নিন, সন্দেহ হলে ডাক্তারকে জিজ্ঞেস করুন।"
      : "Here is the closest reviewed information — please check it against your own situation and ask your doctor if unsure.");
  } catch {
    return nearbyCare(knowledge, normalized, language, true, stageHint)
      ?? relatedAnswer() ?? nearMatch() ?? missingFallback ?? answer;
  }
}
