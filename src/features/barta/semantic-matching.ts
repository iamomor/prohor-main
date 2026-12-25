/**
 * Meaning-based matching over the approved corpus, without any external API.
 *
 * Pilot design: each reviewed passage becomes one document made of its
 * reviewed question wordings plus its topic label. A question and a document
 * are compared as TF-IDF vectors over (a) normalized word tokens and
 * (b) character 3/4-grams, fused into one cosine score. Normalization maps
 * Bangla digits, common Banglish spellings and everyday synonyms
 * (বেড়াতে → ভ্রমণ, পেটে গ্যাস → বুকজ্বালা) onto the words the corpus uses,
 * so matching follows meaning rather than exact keywords.
 *
 * This layer only *ranks* reviewed passages. It never writes an answer, and
 * the evidence gate in approved-knowledge.ts decides whether a rank is
 * strong enough to answer directly, clarify, or abstain.
 */

const banglaDigits = "০১২৩৪৫৬৭৮৯";

/**
 * Everyday wording → corpus wording. A fixed, reviewed dictionary of
 * synonyms and Banglish spellings; it carries no medical claims, it only
 * lets the vector see that two phrasings mean the same thing.
 */
const synonyms = new Map<string, string[]>([
  // Banglish spellings of common words.
  ["amar", ["আমার"]], ["amr", ["আমার"]], ["pete", ["পেটে"]], ["pet", ["পেট"]],
  ["hocche", ["হচ্ছে"]], ["hochhe", ["হচ্ছে"]], ["korbo", ["করব"]], ["kivabe", ["কীভাবে"]],
  ["khabar", ["খাবার"]], ["khabo", ["খাব"]], ["khete", ["খেতে"]], ["checkup", ["চেকআপ"]],
  ["roja", ["রোজা"]], ["roza", ["রোজা"]], ["dudh", ["দুধ"]], ["baccha", ["বাচ্চা"]],
  ["bachcha", ["বাচ্চা"]], ["betha", ["ব্যথা"]], ["byatha", ["ব্যথা"]], ["gas", ["গ্যাস", "বুক", "জ্বালা", "অম্বল"]],
  ["gastric", ["heartburn", "reflux", "বুক", "জ্বালা", "অম্বল"]],
  ["acidity", ["heartburn", "reflux", "বুক", "জ্বালা"]],
  ["berate", ["বেড়াতে", "ভ্রমণ"]], ["ghurte", ["ঘুরতে", "ভ্রমণ"]],
  ["soptaho", ["সপ্তাহ"]], ["saptaho", ["সপ্তাহ"]], ["week", ["সপ্তাহ"]], ["weeks", ["সপ্তাহ"]],
  ["pregnancy", ["গর্ভাবস্থায়"]], ["pregnant", ["গর্ভবতী"]], ["baby", ["বাচ্চা", "শিশু"]],
  ["travel", ["ভ্রমণ"]], ["journey", ["ভ্রমণ", "যাত্রা"]], ["trip", ["ভ্রমণ"]],
  ["food", ["খাবার"]], ["eat", ["খাওয়া"]], ["diet", ["খাবার", "পুষ্টি"]],
  ["pain", ["ব্যথা"]], ["ache", ["ব্যথা"]], ["milk", ["দুধ"]], ["store", ["রেখে"]],
  ["stored", ["রেখে"]], ["fasting", ["রোজা"]], ["fast", ["রোজা"]],
  // Everyday Bangla synonyms for corpus words.
  ["বেড়াতে", ["ভ্রমণ", "যাত্রা"]], ["ঘুরতে", ["ভ্রমণ", "যাত্রা"]], ["বেড়ানো", ["ভ্রমণ"]],
  ["কামড়ায়", ["ব্যথা"]], ["কামড়াচ্ছে", ["ব্যথা"]], ["মোচড়", ["ব্যথা"]],
  ["গ্যাস", ["বুক", "জ্বালা", "অম্বল"]], ["গ্যাস্ট্রিক", ["বুক", "জ্বালা", "অম্বল"]],
  ["বুকজ্বালা", ["বুক", "জ্বালা"]], ["জ্বালাপোড়া", ["জ্বালা"]], ["জ্বালাপোড়া", ["জ্বালা"]],
  ["চুপচাপ", ["নড়াচড়া", "কম"]], ["সুস্থ", ["ভালো"]],
  ["মেয়াদ", ["কতক্ষণ", "রেখে"]], ["রাখলে", ["রেখে"]], ["রাখা", ["রেখে"]],
  ["খেলে", ["খাওয়া"]], ["খাবার", ["খাওয়া"]], ["খাব", ["খাওয়া"]],
  ["যেতে", ["যাওয়া", "যাত্রা"]], ["যাব", ["যাওয়া"]], ["কালকে", ["কাল"]],
  // Everyday names for the same reviewed subjects. These are meaning
  // bridges, not answer content: সনোগ্রাম is the scan mothers name, while
  // the corpus wording says আল্ট্রাসাউন্ড; ডিম/মাছ are food-safety subjects.
  ["সনোগ্রাম", ["আল্ট্রাসাউন্ড", "স্ক্যান"]], ["আলট্রাসনোগ্রাম", ["আল্ট্রাসাউন্ড", "স্ক্যান"]],
  ["আলট্রাসনো", ["আল্ট্রাসাউন্ড"]], ["sonogram", ["আল্ট্রাসাউন্ড", "স্ক্যান"]],
  ["ultrasonogram", ["আল্ট্রাসাউন্ড", "স্ক্যান"]], ["anomaly", ["আল্ট্রাসাউন্ড", "স্ক্যান"]],
  ["ডিম", ["ডিম", "খাবার", "কাঁচা"]], ["dim", ["ডিম", "খাবার"]],
  ["স্রাব", ["স্রাব", "চেকআপ"]], ["srab", ["স্রাব"]], ["discharge", ["স্রাব"]],
  ["টিটি", ["টিকা"]], ["tt", ["টিকা"]], ["tika", ["টিকা"]], ["vaccine", ["টিকা"]], ["tetanus", ["টিকা"]], ["bcg", ["টিকা"]],
  ["উদ্বেগ", ["দুশ্চিন্তা", "মানসিক"]], ["টেনশন", ["দুশ্চিন্তা", "মানসিক"]], ["anxiety", ["দুশ্চিন্তা", "মানসিক"]], ["tension", ["দুশ্চিন্তা"]],
  ["prosrab", ["প্রস্রাব"]], ["urination", ["প্রস্রাব"]], ["placenta", ["গর্ভফুল"]], ["afi", ["আল্ট্রাসাউন্ড"]],
  ["sushi", ["raw", "fish", "কাঁচা", "মাছ"]], ["sashimi", ["raw", "fish", "কাঁচা", "মাছ"]],
  ["weaning", ["solid", "food", "বাড়তি", "খাবার"]],
  // Lab/report shorthand and everyday symptom names mothers actually use.
  ["hb", ["iron", "আয়রন", "রক্ত"]], ["hemoglobin", ["iron", "আয়রন"]],
  ["haemoglobin", ["iron", "আয়রন"]], ["usg", ["ultrasound", "আল্ট্রাসাউন্ড", "স্ক্যান"]],
  ["migraine", ["headache", "মাথা", "ব্যথা"]], ["vomiting", ["nausea", "বমি"]],
  ["throwing", ["vomiting", "nausea", "বমি"]], ["toys", ["play", "খেলব"]],
  ["toy", ["play", "খেলব"]], ["dekhabo", ["চেকআপ", "check"]],
  ["chokhe", ["vision", "দৃষ্টি", "চোখে"]], ["dekhi", ["দেখি", "vision"]],
  // Banglish everyday words the corpus writes in Bangla script: when /
  // more / less / sleeps, and the loanwords mothers use for sugar and
  // train travel. Meaning bridges only, like hb/usg above.
  ["kobe", ["কখন"]], ["kokhon", ["কখন"]],
  ["beshi", ["বেশি"]], ["kom", ["কম"]], ["ghumay", ["ঘুম"]], ["ghumae", ["ঘুম"]],
  ["sugar", ["সুগার", "গ্লুকোজ"]], ["train", ["ভ্রমণ", "যাত্রা"]],
]);


/**
 * Question intent is a retrieval dimension of its own. Why / when /
 * duration / frequency / amount / dose questions on one topic must not
 * collapse into one vector merely because the topic words match. The
 * classifier is deliberately small and language-wide: it labels the ask,
 * never the medical answer.
 */
export type BartaQuestionIntent =
  | "why" | "when" | "duration" | "frequency" | "amount" | "dose"
  | "safety" | "how" | "where" | "what" | "none";

const intentPatterns: [Exclude<BartaQuestionIntent, "none">, RegExp][] = [
  ["dose", /(?:\b(?:dose|dosage|mg|milligram\w*|tablet\w*)\b|ডোজ|মাত্রা|মিলিগ্রাম|কয়টি বড়ি|কয়টা বড়ি)/iu],
  ["duration", /(?:\bhow long\b|\bfor how long\b|(?<![\p{L}\p{M}])(?:কতদিন|কয়দিন)(?![\p{L}\p{M}])|কত দিন|কতক্ষণ ধরে|\bkotodin\b|\bkoydin\b|koto din)/iu],
  ["frequency", /(?:\bhow often\b|\bhow frequently\b|(?<![\p{L}\p{M}])(?:কতবার|কয়বার)(?![\p{L}\p{M}])|\bkotobar\b|\bkoybar\b|কত ঘণ্টা পরপর)/iu],
  ["amount", /(?:\bhow (?:many|much)\b|কতটা|কতটুকু|কয়টা|কয়টি|koyta|koyti|koto tuku)/iu],
  ["when", /(?:\bwhen\b|(?<![\p{L}\p{M}])(?:কখন|কবে)(?![\p{L}\p{M}])|কোন সময়|কোন মাসে|কত সপ্তাহে|\bkokhon\b|\bkobe\b|kon somoy)/iu],
  ["why", /(?:\bwhy\b|(?<![\p{L}\p{M}])কেন(?![\p{L}\p{M}])|কী কারণে|\bkeno\b|ki karone)/iu],
  ["safety", /(?:\b(?:safe|safety|harm\w*|hurt\w*|can i (?:eat|take|use|do)|is it (?:okay|ok))\b|নিরাপদ|ক্ষতি|খাওয়া যাবে|খেতে পারব|নেওয়া যাবে|করা যাবে|nirapod|khoti|khawa jabe|khete parbo)/iu],
  ["how", /(?:\bhow\b|কীভাবে|কিভাবে|কেমন করে|kivabe|kemne)/iu],
  ["where", /(?:\bwhere\b|কোথায়|কোথায়|kothay|kothai)/iu],
  ["what", /(?:\bwhat\b|কী|কি\b|ki\b)/iu],
];

export function bartaQuestionIntent(text: string): BartaQuestionIntent {
  const normalized = text.normalize("NFKC").toLowerCase();
  return intentPatterns.find(([, pattern]) => pattern.test(normalized))?.[0] ?? "none";
}

/** Specific intents where a passage must actually cover that dimension. */
export function isSpecificBartaIntent(intent: BartaQuestionIntent): boolean {
  return ["when", "duration", "frequency", "amount", "dose"].includes(intent);
}

/**
 * Does reviewed wording/evidence itself speak to this intent dimension?
 * Used as a verification gate after retrieval/selection: topic agreement
 * alone is not evidence that a when/duration/dose ask was answered.
 */
export function bartaEvidenceCoversIntent(intent: BartaQuestionIntent, texts: string[]): boolean {
  if (!isSpecificBartaIntent(intent)) return true;
  const joined = texts.join(" ").normalize("NFKC").toLowerCase();
  const cues: Record<string, RegExp> = {
    when: /(?:\b(?:when|before|after|week|weeks|month|months|trimester|schedule|date|visit|check-?up|first|second|third)\b|কখন|কবে|আগে|পরে|সপ্তাহ|মাস|ত্রৈমাসিক|সময়সূচি|তারিখ|চেকআপ|প্রথম|দ্বিতীয়|তৃতীয়)/iu,
    duration: /(?:\b(?:how long|for \d|days?|weeks?|months?|until|throughout|duration|continue)\b|কতদিন|দিন|সপ্তাহ|মাস|পর্যন্ত|চালিয়ে|মেয়াদ)/iu,
    frequency: /(?:\b(?:how often|every|times?|daily|nightly|on demand|hunger cues?|whenever)\b|কতবার|প্রতিদিন|রাতে|ক্ষুধার ইঙ্গিত|যখন|বারবার)/iu,
    amount: /(?:\b(?:how many|how much|number|times?|amount|enough|at least|more than|less than)\b|কতটা|কয়টা|সংখ্যা|পর্যাপ্ত|কমপক্ষে|বেশি|কম)/iu,
    dose: /(?:\b(?:dose|dosage|mg|milligram|tablet|prescrib\w*|instructions?)\b|ডোজ|মাত্রা|মিলিগ্রাম|বড়ি|নির্দেশনা)/iu,
  };
  return cues[intent]?.test(joined) ?? true;
}

const stopwords = new Set([
  "আমি", "আমার", "আপনি", "আপনার", "কী", "কি", "কেন", "কখন", "কীভাবে", "কিভাবে", "কত", "কোথায়",
  "হয়", "হবে", "হচ্ছে", "আছে", "নেই", "না", "নয়", "এই", "ওই", "সেই", "একটা", "একটি", "জন্য",
  "করে", "করব", "করতে", "পারব", "পারি", "চাই", "বলুন", "বলো", "আপা", "আপু", "সময়", "সময়ে",
  "এর", "ও", "আর", "থেকে", "দিয়ে", "নিয়ে", "হয়ে", "যায়", "যাবে", "আগে", "পরে", "কাছে", "মতো", "কবে", "কেমন", "কোন", "কোনটি",
  "the", "a", "an", "i", "my", "me", "is", "are", "can", "how", "what", "when", "why", "do",
  "does", "should", "to", "of", "in", "on", "for", "and", "or", "if", "it", "this", "that",
  "ki", "kivabe", "korbo", "amar", "ami", "hocche", "hobe", "ache", "na", "apa", "apu",
]);

/** Light Bangla suffix stripping so চেকআপে/চেকআপের/খাবারের meet their stem. */
function stem(token: string): string {
  if (!/[\u0980-\u09ff]/u.test(token)) return token;
  for (const suffix of ["গুলো", "দের", "ের", "তে", "কে", "টা", "য়", "ে"]) {
    if (token.endsWith(suffix) && Array.from(token).length - Array.from(suffix).length >= 3) {
      return token.slice(0, token.length - suffix.length);
    }
  }
  return token;
}

export function normalizeSemanticTokens(text: string): string[] {
  const cleaned = text.normalize("NFKC").toLowerCase()
    .replace(/[০-৯]/gu, (digit) => String(banglaDigits.indexOf(digit)))
    .replace(/বেথা/gu, "ব্যথা")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ");
  const tokens: string[] = [];
  for (const raw of cleaned.split(/\s+/u)) {
    if (!raw || stopwords.has(raw)) continue;
    tokens.push(stem(raw));
    for (const extra of synonyms.get(raw) ?? []) tokens.push(stem(extra));
  }
  // Intent is NOT a vector token: injecting it diluted topic vectors and
  // dropped top-5 recall below the retrieval baseline. Intent agreement
  // is applied as a small ranking bonus in rankSemanticMatches instead,
  // and specific-intent evidence is verified after retrieval.
  return tokens.filter((token) => Array.from(token).length >= 2 && !stopwords.has(token));
}

function characterGrams(tokens: string[]): string[] {
  const grams: string[] = [];
  for (const token of tokens) {
    const letters = Array.from(token);
    for (const size of [3, 4]) {
      for (let i = 0; i + size <= letters.length; i++) grams.push(letters.slice(i, i + size).join(""));
    }
  }
  return grams;
}

type Vector = Map<string, number>;

function tfidfVector(terms: string[], idf: Map<string, number>): Vector {
  const counts = new Map<string, number>();
  for (const term of terms) counts.set(term, (counts.get(term) ?? 0) + 1);
  const vector: Vector = new Map();
  let norm = 0;
  for (const [term, count] of counts) {
    const weight = (1 + Math.log(count)) * (idf.get(term) ?? 0);
    if (weight > 0) {
      vector.set(term, weight);
      norm += weight * weight;
    }
  }
  const length = Math.sqrt(norm) || 1;
  for (const [term, weight] of vector) vector.set(term, weight / length);
  return vector;
}

function cosine(a: Vector, b: Vector): number {
  let dot = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const [term, weight] of small) dot += weight * (large.get(term) ?? 0);
  return dot;
}

export type SemanticDocument = { id: string; text: string };
export type SemanticIndex = {
  documents: { id: string; tokens: Vector; grams: Vector; intent: BartaQuestionIntent }[];
  tokenIdf: Map<string, number>;
  gramIdf: Map<string, number>;
};

function idfTable(documents: string[][]): Map<string, number> {
  const holders = new Map<string, number>();
  for (const terms of documents) {
    for (const term of new Set(terms)) holders.set(term, (holders.get(term) ?? 0) + 1);
  }
  const total = documents.length || 1;
  return new Map([...holders].map(([term, count]) => [term, Math.log(1 + total / count)]));
}

export function buildSemanticIndex(documents: SemanticDocument[]): SemanticIndex {
  const tokenDocs = documents.map((doc) => normalizeSemanticTokens(doc.text));
  const gramDocs = tokenDocs.map(characterGrams);
  const tokenIdf = idfTable(tokenDocs);
  const gramIdf = idfTable(gramDocs);
  return {
    tokenIdf,
    gramIdf,
    documents: documents.map((doc, index) => ({
      id: doc.id,
      tokens: tfidfVector(tokenDocs[index], tokenIdf),
      grams: tfidfVector(gramDocs[index], gramIdf),
      intent: bartaQuestionIntent(doc.text),
    })),
  };
}

export type SemanticMatch = { id: string; score: number; tokenScore: number; gramScore: number };

/** Ranked passages for a question, best first. Score is a fused cosine in [0, 1]. */
export function rankSemanticMatches(index: SemanticIndex, question: string, limit = 5): SemanticMatch[] {
  const tokens = normalizeSemanticTokens(question);
  if (!tokens.length || !index.documents.length) return [];
  const queryTokens = tfidfVector(tokens, index.tokenIdf);
  const queryGrams = tfidfVector(characterGrams(tokens), index.gramIdf);
  // A passage is as close as its closest reviewed wording, so variants are
  // scored separately and the best one represents the passage. Concatenating
  // every variant into one bag would dilute passages with many wordings.
  const contentTokens = new Set(tokens);
  const queryIntent = bartaQuestionIntent(question);
  const best = new Map<string, SemanticMatch>();
  for (const doc of index.documents) {
    const tokenScore = cosine(queryTokens, doc.tokens);
    const gramScore = cosine(queryGrams, doc.grams);
    // Intent agreement alone ("when" matching every when-question) is not
    // topic evidence. A candidate needs a shared content token, or a very
    // close character shape for typo/dialect wording.
    const sharesContent = [...contentTokens].some((token) => doc.tokens.has(token));
    // Demote, never exclude: intent-only or shape-only candidates stay in
    // the ranked list (hybrid fusion and top-5 recall need them) but can
    // never outrank a passage that shares actual content wording.
    const demotion = contentTokens.size && !sharesContent && gramScore < 0.35 ? 0.35 : 1;
    // Small intent-agreement bonus: same-topic why/when/duration wordings
    // separate without intent words polluting the topic vectors.
    const intentBonus = sharesContent && queryIntent !== "none" && doc.intent === queryIntent ? 1.04 : 1;
    const match = { id: doc.id, tokenScore, gramScore, score: (0.6 * tokenScore + 0.4 * gramScore) * demotion * intentBonus };
    if (match.score > (best.get(doc.id)?.score ?? 0)) best.set(doc.id, match);
  }
  return [...best.values()]
    .filter((match) => match.score > 0)
    .sort((first, second) => second.score - first.score)
    .slice(0, limit);
}
