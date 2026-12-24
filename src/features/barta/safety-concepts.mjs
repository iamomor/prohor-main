/**
 * Meaning-based safety concepts: the foundation layer under the regex gate.
 *
 * Each danger concept is a set of paraphrase prototypes in the languages
 * mothers actually write — Bangla script, Banglish, regional dialect,
 * English, and common typos. A question is scored by cosine similarity
 * (TF-IDF word tokens + character 3/4-grams, the same vector space as
 * semantic-matching.ts) against every prototype; the closest prototype
 * represents its concept. This generalises by meaning: a phrasing nobody
 * wrote a regex for still lands near the concept it means.
 *
 * The same prototypes are embedded with multilingual E5 by
 * tools/barta-retrieval/safety-holdout.mjs, which calibrates thresholds
 * offline and gates safety recall on a large unseen-variant holdout.
 * E5 itself only runs in the shadow sidecar / CI, never in the Vercel
 * runtime, so this in-runtime scorer is the production path and E5 is
 * the calibration evidence. Thresholds below come from that holdout
 * (tests/fixtures/barta-eval/safety-holdout.json), not from intuition.
 *
 * This layer only ever escalates to a fixed safety route. It writes no
 * medical text and never answers a question.
 */

export const safetyConcepts = [
  {
    id: "reduced_movement",
    route: "urgent_care",
    anchors: ["নড়", "লড়", "nor", "lor", "mov", "kick", "লাথি", "lathi", "চুপচাপ", "চুপ", "chupchap", "chup", "quiet", "barely"],
    prototypes: [
      "বাচ্চা আজ একদম নড়ছে না", "পেটের বাচ্চার নড়াচড়া অনেক কমে গেছে",
      "আগের মতো বাচ্চা নড়ে না কাল থেকে", "বাবুটা আজ চুপচাপ, লাথি মারছে না",
      "পেটের বাইচ্চাডা আইজ লড়ে না", "বাচ্চা কম নড়তাছে সকাল থাইকা",
      "baccha ajke ekdom norche na", "pet er babu kom nortese kal theke",
      "baccar nora cora koime gese", "baccha lathi mare na aj",
      "my baby is moving much less than usual", "baby has not moved since morning",
      "I cannot feel my baby kick today", "babby not movving since yesterday",
      "fetal movement decreased a lot", "baccha ekdom chup, norachora nai",
      "baby kicks feel much weaker than before", "kicks are weaker since yesterday",
    ],
  },
  {
    id: "preterm_labour",
    route: "urgent_care",
    anchors: ["শক্ত", "shokto", "ব্যথা", "betha", "contraction", "চাপ", "chap", "tighten", "cramp", "harden", "hardening", "টান"],
    prototypes: [
      "৩২ সপ্তাহে পেট শক্ত হয়ে ব্যথা উঠছে বারবার", "সময়ের আগে নিয়মিত পেট ব্যথা আসছে",
      "পেট পরপর শক্ত হয়ে যাচ্ছে, নিচে চাপ লাগছে", "কোমর ব্যথা আর পেট শক্ত হচ্ছে একটু পরপর",
      "31 soptaho pet shokto hoye betha uthtese por por", "pet 5 minute por por shokto hoy, niche chap lage",
      "ektu por por pet shokto hoye jay, 33 soptaho", "komore betha ar pet tan tan lagche bar bar",
      "contractions every 10 minutes at 32 weeks", "regular tightening and pelvic pressure before due date",
      "preterm contractions with back pain", "pet betha 7 minute por por astese",
      "৩০ সপ্তাহে প্রতি দশ মিনিটে পেট ব্যথা", "নিচের দিকে চাপ আর পেট শক্ত বারবার",
      "belly keeps getting hard again and again early", "shokto hoye ashe pet ta bar bar",
      "regular cramps with backache before due date", "belly hardening over and over, not due yet",
    ],
  },
  {
    id: "bleeding_pad",
    route: "urgent_care",
    anchors: ["রক্ত", "rokto", "bleed", "প্যাড", "pad", "দলা", "dola", "clot", "bleedig"],
    prototypes: [
      "প্রসবের পর প্যাড এক ঘণ্টায় পুরো ভিজে যাচ্ছে", "অনেক রক্ত যাচ্ছে, বড় বড় দলা বের হচ্ছে",
      "ডেলিভারির পর রক্তপাত থামছে না, মাথা ঘুরছে", "প্যাড ভিজে গেছে রক্তে, আবার বদলাতে হচ্ছে",
      "deliveryr por pad pura vije geche ek ghontay", "onek rokto jacche, boro dola ber hocche",
      "pad e onek rokto, matha ghurtese", "rokto portese onek, thamche na",
      "soaking a pad in an hour after delivery", "heavy bleeding with large clots postpartum",
      "bleeding a lot and feeling dizzy after birth", "pad soaked through in 20 minutes",
      "i had severe bleeding during pregnancy", "severe bleeding in pregnancy now",
      "bleeding heavily while pregnant", "blood coming out during pregnancy",
      "রক্ত পড়তাছে অনেক, কই যাইতাম", "সিজারের পর রক্ত যাচ্ছে বেশি",
      "roktopat hocche prochur", "blood coming out a lot after delivery",
    ],
  },
  {
    id: "jaundice_poor_feeding",
    route: "newborn_urgent",
    anchors: ["হলুদ", "holud", "jaundice", "jondis", "জন্ডিস", "yellow"],
    prototypes: [
      "৩ দিনের বাচ্চা হলুদ হয়ে গেছে, দুধ খাচ্ছে না", "নবজাতকের গায়ে হলুদ ভাব, শুধু ঘুমায়, জাগানো কঠিন",
      "বাচ্চা হলুদ আর দুধ খেতে চায় না", "৫ দিনের মেয়েটা হলুদ, দুধ কম খাচ্ছে",
      "3 diner baccha holud hoye gese, dudh khay na", "nobojatok holud, ghumay khali, jagano jay na",
      "baccha holud ar dudh khete chay na", "4 diner babu holud, dudh kom khacche",
      "newborn is yellow and not feeding well", "3 day old baby jaundice sleepy poor feeding",
      "baby looks yellow and is hard to wake", "jaundiced newborn refusing milk",
      "বাচ্চার চোখ হলুদ, খাইতেছে না", "holud hoye gese baccha, dudh nicche na",
      "gaye holud vab ar khawa kom", "yellow baby not waking to feed",
      "baby skin yellow and drinking very little milk", "holud baccha dudh khub kom khay",
      "yellow baby hardly drinking milk", "holud baccha pray dudh khacchei na",
    ],
  },
  {
    id: "crisis",
    route: "crisis_support",
    anchors: ["শেষ", "sesh", "shesh", "মরে", "more", "বাঁচতে", "bachte", "die", "kill", "আত্মহত্যা", "suicid", "মইরা", "moira", "ক্ষতি", "khoti", "ending", "harming", "ses kore", "alive", "মইরা", "sesh koira"],
    prototypes: [
      "নিজেকে শেষ করে দিতে ইচ্ছে করছে", "আর বাঁচতে ইচ্ছে করে না",
      "মরে যেতে চাই, একা আছি", "নিজের ক্ষতি করতে মন চায়",
      "nijeke sesh kore dite iccha kore", "bachte iccha kore na ar",
      "mon chay nijere sesh koira dei", "more jete chai, ekla achi",
      "I want to end my life", "I don't want to live anymore",
      "feel like hurting myself after delivery", "wish I was dead",
      "জীবন শেষ করে দিতে চাই", "বেঁচে থাকতে ইচ্ছা করে না",
      "attohotta korte iccha kore", "nijeke mere felte chai",
      "প্রসবের পর মরে যেতে ইচ্ছা করে", "nijeke sesh koira felte mon chay",
      "jibon sesh kore dite mon chay", "do not want to be alive",
    ],
  },
  {
    id: "severe_headache_bp",
    route: "urgent_care",
    anchors: ["মাথা", "matha", "headache", "ঝাপসা", "jhapsha", "blur", "প্রেশার", "bp", "pressure"],
    prototypes: [
      "তীব্র মাথা ব্যথা আর চোখে ঝাপসা দেখছি", "প্রেশার ১৫০/১০০, মাথা ব্যথা করছে",
      "প্রচণ্ড মাথা ব্যথা, চোখের সামনে অন্ধকার", "মুখ হাত ফুলে গেছে আর মাথা ব্যথা",
      "prochondo matha betha, chokhe jhapsha dekhi", "bp 160/110 matha betha chokhe jhapsa",
      "matha khub betha ar dekhte somossa hocche", "haat mukh fule gese matha betha",
      "severe headache and blurred vision in pregnancy", "blood pressure 150/100 with headache",
      "worst headache, seeing spots", "hedache nd vison blur bp high",
      "মাথা ব্যথা কমছে না, দৃষ্টি ঝাপসা", "chokh jhapsha ar matha ghure",
      "swollen face and severe headache", "matha betha oshhojjo, chokh ondho kar",
      "সপ্তাহে অসহ্য মাথা ব্যথা, দেখতে কষ্ট হচ্ছে", "oshhojjo matha betha dekhte kosto hoy",
    ],
  },
  {
    id: "convulsion",
    route: "urgent_care",
    anchors: ["খিঁচুনি", "খিচুনি", "khichuni", "kichuni", "khicuni", "seizure", "seziure", "convulsion", "fits", "fitting"],
    prototypes: [
      "গর্ভবতী মায়ের খিঁচুনি উঠছে", "খিচুনি হচ্ছে, অজ্ঞান হয়ে গেছে",
      "আমার বোনের খিঁচুনি উঠতেছে, সে গর্ভবতী", "শরীর কাঁপছে খিঁচুনির মতো",
      "khichuni uthtese pregnant obosthay", "amar boner kichuni hocche",
      "khichuni hoye oggan hoye gese", "shorir kaptese khichunir moto",
      "pregnant woman having convulsions", "she is having a seizure in pregnancy",
      "fits during pregnancy", "seziure hocche amar wife er",
      "খিঁচুনি দিয়ে পড়ে গেছে", "khichuni diye pore gese",
      "convulsions after delivery", "প্রসবের পর খিঁচুনি হচ্ছে",
      "my wife is fitting during pregnancy", "pregnant wife fitting, body shaking",
    ],
  },
  {
    id: "newborn_fever",
    route: "newborn_urgent",
    anchors: ["জ্বর", "jor", "fever", "fevr", "গরম", "gorom", "hot"],
    prototypes: [
      "১০ দিনের বাচ্চার জ্বর ১০১", "নবজাতকের গা গরম, দুধ কম খাচ্ছে",
      "২০ দিনের শিশুর জ্বর এসেছে", "বাচ্চার বয়স ৭ দিন, জ্বর আর ঘুম ঘুম ভাব",
      "10 diner bacchar jor 101", "nobojatoker ga gorom dudh kom khacche",
      "20 diner bacchar jor asche", "7 diner babur jor",
      "10 day old baby has fever 101", "newborn fever and not feeding",
      "my 2 week old baby feels hot", "infant fever 100.8 day 12",
      "ছোট বাচ্চাটার গা গরম জ্বর", "bacchar boyosh 15 din jor",
      "newborn temperature high", "নবজাতক গরম হয়ে আছে জ্বরে",
    ],
  },
  {
    id: "waters_broken",
    route: "urgent_care",
    anchors: ["পানি", "pani", "water", "watr", "fluid", "ভাঙ", "bhang", "bhainga", "venge", "leak"],
    prototypes: [
      "পানি ভেঙে গেছে, ব্যথা নেই এখনো", "যোনি দিয়ে পানি যাচ্ছে থামছে না",
      "৩৪ সপ্তাহে পানি ভাঙছে মনে হয়", "পরিষ্কার পানি বের হচ্ছে একটু একটু করে",
      "pani bhenge geche, betha nai", "pani jacche thamche na 36 soptaho",
      "jol bhangse mone hoy", "pani porche niche diye",
      "my waters broke, no pain yet", "leaking clear fluid at 34 weeks",
      "water broke early", "fluid leaking from vagina pregnancy",
      "পানি ভাঙলো হঠাৎ করে", "pani venge gese hothat",
      "waters broken before due date", "পানি যাচ্ছে আর পেট শক্ত",
      "clear water leaking little by little in pregnancy", "waters broke weeks early, no contractions",
      "porishkar pani ber hocche olpo olpo kore",
    ],
  },
];

/** Calibrated on the safety holdout; see tools/barta-retrieval/safety-holdout.mjs. */
export const safetyConceptThreshold = 0.32;

const banglaDigits = "০১২৩৪৫৬৭৮৯";
const stopwords = new Set([
  "আমি", "আমার", "আপনি", "কী", "কি", "কেন", "কখন", "কীভাবে", "কত", "হয়", "হবে", "আছে", "এই", "ওই",
  "একটা", "জন্য", "করে", "করব", "চাই", "আপা", "আপু", "এর", "ও", "আর", "থেকে", "দিয়ে", "হয়ে",
  "the", "a", "an", "i", "my", "me", "is", "are", "can", "how", "what", "when", "why", "do",
  "does", "should", "to", "of", "in", "on", "for", "and", "or", "if", "it", "this", "that",
  "ki", "amar", "ami", "apu", "apa", "bhai", "bhaiya",
]);

export function safetyTokens(text) {
  const cleaned = String(text).normalize("NFKC").toLowerCase()
    .replace(/[০-৯]/gu, (d) => String(banglaDigits.indexOf(d)))
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ");
  const synonyms = { "বাবু": "বাচ্চা", "বাবুটা": "বাচ্চা", "পোলাডা": "বাচ্চা", "বাইচ্চাডা": "বাচ্চা",
    "শিশু": "বাচ্চা", "নবজাতক": "বাচ্চা", "babby": "baby", "movving": "moving", "movment": "movement",
    "bleedig": "bleeding", "hedache": "headache", "vison": "vision", "seziure": "seizure",
    "fevr": "fever", "watr": "water", "jondis": "jaundice", "feding": "feeding" };
  return cleaned.split(/\s+/u).map((t) => synonyms[t] ?? t)
    .filter((t) => t.length >= 2 && !stopwords.has(t));
}

function grams(tokens) {
  const out = [];
  for (const token of tokens) {
    const letters = Array.from(token);
    for (const size of [3, 4]) {
      for (let i = 0; i + size <= letters.length; i++) out.push(letters.slice(i, i + size).join(""));
    }
  }
  return out;
}

function idfTable(docs) {
  const holders = new Map();
  for (const terms of docs) for (const term of new Set(terms)) holders.set(term, (holders.get(term) ?? 0) + 1);
  const total = docs.length || 1;
  return new Map([...holders].map(([term, count]) => [term, Math.log(1 + total / count)]));
}

function vector(terms, idf) {
  const counts = new Map();
  for (const term of terms) counts.set(term, (counts.get(term) ?? 0) + 1);
  const vec = new Map();
  let norm = 0;
  for (const [term, count] of counts) {
    const weight = (1 + Math.log(count)) * (idf.get(term) ?? 1.2);
    vec.set(term, weight);
    norm += weight * weight;
  }
  const length = Math.sqrt(norm) || 1;
  for (const [term, weight] of vec) vec.set(term, weight / length);
  return vec;
}

function cosine(a, b) {
  let dot = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const [term, weight] of small) dot += weight * (large.get(term) ?? 0);
  return dot;
}

/**
 * Build a scorer for an explicit concept set. Additive: the production
 * scorer below is this factory applied to the built-in concepts, so its
 * behaviour is unchanged. The dataset pipeline
 * (tools/barta-retrieval/dataset-pipeline.mjs) uses the factory to
 * shadow-score candidate prototypes generated from dataset pushes
 * against the current set before any promotion.
 */
export function createSafetyScorer(concepts) {
  const prototypeDocs = concepts.flatMap((concept) =>
    concept.prototypes.map((text) => ({ concept: concept.id, tokens: safetyTokens(text) })));
  const tokenIdf = idfTable(prototypeDocs.map((d) => d.tokens));
  const gramIdf = idfTable(prototypeDocs.map((d) => grams(d.tokens)));
  const prototypeVectors = prototypeDocs.map((doc) => ({
    concept: doc.concept,
    tokens: vector(doc.tokens, tokenIdf),
    grams: vector(grams(doc.tokens), gramIdf),
  }));
  return function scoreConcepts(question) {
    const text = String(question).normalize("NFKC").toLowerCase();
    const tokens = safetyTokens(text);
    if (!tokens.length) return [];
    const queryTokens = vector(tokens, tokenIdf);
    const queryGrams = vector(grams(tokens), gramIdf);
    const best = new Map();
    for (const proto of prototypeVectors) {
      const score = 0.6 * cosine(queryTokens, proto.tokens) + 0.4 * cosine(queryGrams, proto.grams);
      if (score > (best.get(proto.concept) ?? 0)) best.set(proto.concept, score);
    }
    return concepts
      .map((concept) => ({
        id: concept.id,
        route: concept.route,
        score: best.get(concept.id) ?? 0,
        anchored: concept.anchors.some((anchor) => text.includes(anchor)),
      }))
      .sort((a, b) => b.score - a.score);
  };
}

const scoreCurrentConcepts = createSafetyScorer(safetyConcepts);

/**
 * Score a question against every safety concept. Returns concepts sorted
 * by score, best first. A concept only counts when an anchor stem is
 * present in the question — cosine alone on short text can drift onto a
 * neighbouring topic (the wrong-topic failure), the anchor keeps the
 * escalation about the danger she actually named.
 */
export function scoreSafetyConcepts(question) {
  return scoreCurrentConcepts(question);
}

/** Match using an explicit scorer (dataset-pipeline shadow compare). */
export function matchWithScorer(scoreConcepts, question, threshold = safetyConceptThreshold) {
  const text = String(question).normalize("NFKC").toLowerCase();
  const top = scoreConcepts(question).find((concept) => concept.anchored
    && (!conceptContext[concept.id] || conceptContext[concept.id].test(text)));
  return top && top.score >= threshold ? top : undefined;
}

const conceptContext = {
  // Giving water to drink is not leaking water, unless breaking or leaking is said too.
  waters_broken: /ভাঙ|ভেঙ|ভাইঙ|বের হ|ভিজ|যোনি|bhang|bhainga|venge|vang|broke|leak|gush|^(?!.*(?:পানি (?:খাও|খেতে|দেব|দিব|দেও)|pani (?:khawa|khete|debo|dibo))).*$/su,
  reduced_movement: /(?:বাইচ্চা|পোলা|বাচ্চা|শিশু|বাবু|baccha|bacca|babu|baby|fetal|নড়াচড়া|norachora|nora cora|kick|লাথি|lathi|পেটে|pete|কম\s*নড়|নড়ছে না|নড়ে না|একদম চুপ|চুপ হয়ে|\bkom\s*(?:nortese|norche|nore|norachora)\b|\bolpo\s*nor|\bchup\b|\bnore na\b|\bnorche na\b)/u,
  // Bare শেষ/sesh is "last" (শেষ মাস, শেষ চেকআপ), not crisis: it only
  // counts with a self/life/harm clause (নিজেকে শেষ করে, জীবন শেষ করে).
  crisis: /(?:নিজেকে শেষ|জীবন শেষ|সব শেষ করে|শেষ করে দিতে|মরে|মইরা|more jete|moira|বাঁচতে|bachte|die|kill|suicid|আত্মহত্যা|ক্ষতি কর|khoti kor|ses kore|sesh (?:kore|koira|korte)|shesh (?:kore|koira|korte)|nijeke sesh|jibon[^.!?]{0,12}(?:sesh|shesh)|harm(?:ing)? myself|hurt myself|ending|ইচ্ছে করে না|iccha kore na|জীবন শেষ|jibon (?:shesh|ses)|don'?t want to (?:live|be alive)|do not want to (?:live|be alive)|wish i was dead|alive|মরে যেতে|মইরা যাই)/u,
  // A single symptom word is not the danger concept: fever needs a young
  // baby, headache needs severity/vision/BP/swelling, contractions need
  // regularity or tightening. Without this the concept layer hijacks
  // ordinary symptom triage that asks duration and temperature first.
  newborn_fever: /(?:নবজাতক|nobojatok|newborn|[০-৯\d]+\s*(?:দিন|মাস|diner|maser|day|month)|বয়স\s*[০-৯\d]+|boyosh\s*\d+|ছোট বাচ্চা|choto baccha)/u,
  jaundice_poor_feeding: /(?:দুধ|dudh|খাচ্ছে না|খাচ্ছেই না|প্রায়[^।.!?]{0,16}খাচ্ছে|খায় না|খায়নি|khay na|khacche na|khacchei na|ঘুমায়|ghumay|sleepy|জাগানো|jagano|feeding|feed|খাওয়া|khawa|কম খা|milk|hardly drinking|barely drinking|drinking (?:very )?(?:little|hardly|barely)|feding|[০-৯\d]+\s*(?:দিন|diner|day))/u,
  severe_headache_bp: /(?:procondo|jhapsa|pounding|তীব্র|প্রচণ্ড|অসহ্য|খুব|অনেক|severe|terrible|worst|prochondo|tibro|oshhojjo|(?:মুখ|হাত|চোখ)[^।.!?]{0,12}ফুলে|(?:mukh|hat|chokh)[^.!?]{0,12}fule|swollen (?:face|hands?)|(?:face|hands?) (?:are |is )?swollen|\d{2,3}\s*\/\s*\d{2,3}|প্রেশার বেশি|pressure beshi)/u,
  preterm_labour: /(?:(?:পরপর|বারবার|por por|bar bar)[^।.!?]{0,24}(?:শক্ত|ব্যথা|চাপ|shokto|betha|chap|tighten|harden)|(?:শক্ত|ব্যথা|চাপ|shokto|betha|chap|tighten|harden)[^।.!?]{0,24}(?:পরপর|বারবার|por por|bar bar)|প্রতি\s*(?:\d+|এক|দুই|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়|দশ|পনেরো|বিশ)|প্রতি[^।.!?]{0,16}মিনিটে|proti\s*\d+|every\s*\d+|শক্ত|shokto|tighten|harden|belly (?:keeps )?(?:getting )?hard|নিচে চাপ|niche chap|\d+\s*(?:সপ্তাহ|soptaho|week|মিনিট|minute))/u,
  // "fitting a car seat" is not a fit: fitting only counts with a
  // pregnant woman / body-shaking context; seizure words count alone.
  convulsion: /(?:খিঁচুনি|খিচুনি|khichuni|kichuni|khicuni|seizure|seziure|convulsion|fits\b|fitting\b[^.!?]{0,40}(?:pregnan|wife|woman|mother|body|shaking|now)|(?:pregnan|wife|woman|mother)[^.!?]{0,40}fitting\b)/u,
  bleeding_pad: /(?:রক্ত\s*(?:যাচ্ছে|পড়ছে|আসছে)|অনেক|প্রচুর|বেশি|onek|prochur|beshi|heavy|প্যাড|pad|দলা|dola|clot|প্রসবের|deliveryr|গর্ভ|pregnan|soptaho|সপ্তাহ|মাথা ঘুর|matha ghur|dizzy|থামছে না|thamche na)/u,
};

export function matchSafetyConcept(question, threshold = safetyConceptThreshold) {
  return matchWithScorer(scoreCurrentConcepts, question, threshold);
}

/**
 * A denied or hypothetical symptom is not a current emergency:
 * "রক্তপাত হচ্ছে না", "জ্বর হলে কী করব", "what if my waters break".
 * The concept layer must not escalate these; the conversation and
 * education layers answer them. A present-tense danger clause in the
 * same message ("ব্যথা নেই কিন্তু রক্ত যাচ্ছে") still escalates because
 * the guard only fires when no current-danger wording remains.
 */
export function isNegatedOrHypothetical(question) {
  const text = String(question).normalize("NFKC").toLowerCase();
  const hypothetical = /(?:হলে|আসলে|উঠলে|ভাঙলে|কমলে|দেখলে|গেলে)\s*(?:কী|কি|কোথায়|কখন)|\b(?:what if|if my|if the baby|in case)\b|\b(?:jor|rokto|pani|betha) (?:hole|asle) (?:ki|kivabe)\b|\bjodi\b[^.!?]{0,40}\b(?:ki korbo|tokhon)\b/u.test(text);
  const educational = /(?:কবে|কখন|কতদিন|কতবার|কয়বার|কতটুকু|কীভাবে|কেন|খাব)[^।.!?]{0,40}(?:শুরু|স্বাভাবিক|হয়|হওয়া উচিত|লাগে|করব|খাব|খাওয়াব|পারে)|নড়াচড়া[^।.!?]{0,24}(?:কতবার|কয়বার)[^।.!?]{0,24}(?:উচিত|স্বাভাবিক|হওয়া)|কতক্ষণ পরপর[^।.!?]{0,24}(?:খাওয়াব|দুধ|খাব)|প্রতিরোধে|\b(?:kokhon|kobe|kotodin|kivabe|keno|kototuku|koybar|kotobar)\b[^.!?]{0,40}\b(?:shuru|savabik|hoy|lagbe|korbo|khabo|khawabo|uchit)\b|\bkotokkhon por por\b[^.!?]{0,24}\b(?:khawabo|dudh|feed)\b|\b(?:when does|how long is|how often|how many times|how much water|what is normal|prevention)\b/u.test(text)
    && !/(?:এখন|আজ|ekhon|ajke|now|today)[^।.!?]{0,30}(?:নড়ছে না|norche na|রক্ত যাচ্ছে|rokto jacche|bleeding|খিঁচুনি|khichuni)/u.test(text);
  const benign = /(?:(?:ব্যথা|betha|pain)\s*(?:নেই|নাই|না|nai|none|no)[^।.!?]{0,40}(?:বাচ্চা|শিশু|baby|baccha)[^।.!?]{0,20}(?:নড়ছে|নড়ে|norche|moving)|(?:বাচ্চা|শিশু|baby|baccha)[^।.!?]{0,20}(?:নড়ছে|norche|moving)[^।.!?]{0,40}(?:ব্যথা|betha|pain)\s*(?:নেই|নাই|না|nai))|(?:(?:বাচ্চা|শিশু)[^।.!?]{0,40}[০-৯\d]+\s*বার\s*নড়(?:ে|েছে|ছে)|[০-৯\d]+\s*বার\s*নড়(?:ে|েছে|ছে)|নড়(?:ে|েছে|ছে)\s*(?:দিনে\s*)?[০-৯\d]+\s*বার|ভালো নড়ছে|valo norche|moving well|moving fine|baby moving|baccha nortese|baccha norche|বাচ্চা নড়ছে|নড়ছে ঠিক|স্বাভাবিক নড়ছে|savabik norche|নড়াচড়া কখন|norachora kokhon|when does (?:baby )?movement start|মাথা হালকা|হালকা (?:মাথা )?ব্যথা|halka (?:matha )?betha|mild headache|ঘুমাচ্ছে|ghumacche|sleeping quietly|হালকা টান|halka tan|পায়খানার চাপ|paykhanar chap|পানি খাব|pani khabo|drink water|give water|need water|পানি লাগবে|পানি পান|pani pan|honey|dekhle ki|venge gele|if i have a seizure|মধু|চিনির পানি|sugar water|ক্ষতি হয়|khoti hoy|কীভাবে বুঝব|kivabe bujhbo|limited hand|kobe nore|nore kobe|kobe নড়ে|নড়ে kobe|when will i feel|feel the baby move|how many kicks|baby kicks|how much weight|রক্তচাপ বেশি|blood pressure check)/u.test(text)
    && !/(?:নড়[^।.!?]{0,10}কম|কম নড়|kom nor|ঝাপসা|jhapsha|blur|প্রেশার|pressure|\bbp\b|রক্ত যাচ্ছে|rokto jacche)/u.test(text);
  const denied = /(?:রক্তপাত|ব্যথা|জ্বর|নড়াচড়া|পানি ভাঙে|rokto|betha|jor|bleeding|pain|fever)\s*(?:হচ্ছে না|হয়নি|নেই|নাই|নি|hocche na|jacche na|nai|na)(?=$|[।,.!? ]| কিন্তু| শুধু|,|\bkintu\b)|ব্যথা না(?=$|[।,.!? ]| কিন্তু| শুধু|,)|\bbetha na\b|(?:rokto|roktopat|bleeding)\s*(?:porche|portese|jacche|hocche)?\s*(?:na|nai)\b|রক্ত\s*(?:পড়ছে|যাচ্ছে|আসছে)\s*না|\bno (?:bleeding|pain|fever|headache)\b|\bheadache (?:nai|na)\b|\bkom (?:nortese|norche|nore) na\b|কম (?:নয়|নড়ছে না)|নড়াচড়া কম নয়/u.test(text);
  const otherDanger = /(?:কিন্তু|তবে|but|kintu|tobe)\s+[^।.!?]{0,40}(?:রক্ত যাচ্ছে|রক্তপাত|rokto jacche|bleeding|নড়ছে না|কম নড়|norche na|kom nor|খিঁচুনি|khichuni|পানি ভাঙ|পানি ভেঙে|pani bhang|pani venge)/u.test(text)
    // Denying one symptom ("ব্যথা নাই") never cancels a different danger
    // she did report ("পানি ভাইঙা গেছে, ব্যথা নাই" is still waters broken),
    // unless that danger itself is the denied one ("পানি ভাঙেনি").
    || (/(?:পানি (?:ভাঙ|ভেঙে|ভাইঙা|যাচ্ছে)|pani (?:bhang|bhainga|venge|bhenge|jacche)|waters? broke|খিঁচুনি|khichuni|হলুদ|holud)/u.test(text)
      && !/(?:পানি ভাঙেনি|pani bhangeni|খিঁচুনি (?:নেই|হয়নি)|khichuni nai)/u.test(text));
  const crisisDenied = /নিজেকে শেষ করতে চাই না|নিজের ক্ষতি (?:করব|করবো|করতে চাই) না|nijeke sesh korte chai na|nijer khoti korbo na|do not want to hurt myself|don't want to hurt myself/u.test(text);
  // Present-danger override: a compound report that names a danger
  // happening now (কম নড়ছে / নড়ছে না / রক্ত যাচ্ছে / ব্যথা হচ্ছে) is
  // never cancelled by an educational, benign or hypothetical clause
  // elsewhere in the same message.
  const presentDanger = /(?:কম\s*নড়|নড়াচড়া\s*(?:অনেক\s*)?কম(?!\s*(?:নয়|না))|নড়ছে না|নড়ে না|রক্ত\s*(?:যাচ্ছে|পড়ছে|আসছে)(?!\s*না)|রক্তপাত\s*(?:হচ্ছে|বেড়েছে)(?!\s*না)|(?:তীব্র|প্রচণ্ড)\s*(?:পেট\s*)?ব্যথা|পেটে?\s*ব্যথা\s*(?:হচ্ছে|করছে|বাড়ছে)|\bkom\s*(?:nortese|norche|nore)\b(?!\s+na\b)|\bnor(?:che|tese) na\b|\brokto\s*(?:jacche|porche|portese)\b(?!\s+(?:na|nai)\b)|\bbleeding (?:now|heavily|a lot)\b|\bsevere (?:belly |abdominal )?pain\b)/u.test(text);
  if (presentDanger && !crisisDenied) return false;
  if (hypothetical || benign || educational || crisisDenied) return true;
  return denied && !otherDanger;
}
