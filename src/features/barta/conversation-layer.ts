import { bartaAnswerSchema, type BartaAnswer } from "@/lib/contracts/barta";
import { educationTopics, type EducationTopic } from "./education-topics";
import { findBartaConcepts } from "./barta-understanding";

/**
 * Conversation layer: understands the *kind* of message she sent — a greeting
 * with her stage, thanks, fear, a correction, a follow-up, or something
 * outside the maternal sector — and answers in fixed, reviewed sentences.
 * It never writes medical information: information questions are handed to
 * the approved corpus (sometimes rewritten with the context she already
 * gave), and every medical claim still comes from a cited passage.
 * Bangla copy is draft until native-speaker review, like the rest of Barta.
 */

type Language = "bn" | "en";
const banglaDigits = "০১২৩৪৫৬৭৮৯";
const toAsciiDigits = (text: string) =>
  text.replace(/[০-৯]/gu, (digit) => String(banglaDigits.indexOf(digit)));
const toBanglaDigits = (value: number) =>
  String(value).replace(/\d/gu, (digit) => banglaDigits[Number(digit)]);

export type BartaSubject = "checkup" | "food" | "travel" | "birth" | "breastfeeding" | "pain" | "fever" | "movement" | "postpartum";

const subjectPatterns: { id: BartaSubject; pattern: RegExp; topic: EducationTopic; label: Record<Language, string> }[] = [
  { id: "checkup", pattern: /চেকআপ|চেক আপ|check ?up|anc visit|গর্ভকালীন (?:স্বাস্থ্য )?পরীক্ষা/iu, topic: "ancVisits", label: { bn: "চেকআপের দিন", en: "the check-up day" } },
  { id: "birth", pattern: /প্রসবের দিন|প্রসব|ডেলিভারি|delivery|labou?r/iu, topic: "birthPlan", label: { bn: "প্রসবের দিন", en: "the birth day" } },
  { id: "food", pattern: /খাবার|খাওয়া|খাব|খেতে|food|diet|khabar/iu, topic: "balancedMeals", label: { bn: "খাবার", en: "food" } },
  { id: "travel", pattern: /বেড়াতে|ঘুরতে|ভ্রমণ|যাত্রা|travel|journey|berate|ghurte/iu, topic: "pregnancyTravel", label: { bn: "ভ্রমণ", en: "travel" } },
  { id: "breastfeeding", pattern: /বুকের দুধ|দুধ খাওয়ানো|breast ?feed|buker dudh/iu, topic: "breastfeeding", label: { bn: "বুকের দুধ খাওয়ানো", en: "breastfeeding" } },
  { id: "pain", pattern: /ব্যথা|কামড়ায়|কামড়াচ্ছে|টান ধরে|হালকা টান|পেটে টান|pain|betha|cramp/iu, topic: "warningSigns", label: { bn: "ব্যথা", en: "pain" } },
  { id: "fever", pattern: /জ্বর|গা গরম|fever|jor\b/iu, topic: "warningSigns", label: { bn: "জ্বর", en: "the fever" } },
  { id: "movement", pattern: /নড়াচড়া|কম নড়ছে|চুপচাপ|movement|norachora/iu, topic: "warningSigns", label: { bn: "বাচ্চার নড়াচড়া", en: "the baby's movement" } },
  { id: "postpartum", pattern: /প্রসবের পর|সিজারের পর|সেলাই|ডেলিভারির পর|বাচ্চা হওয়ার|বাচ্চা হবার|সন্তান হওয়ার|জন্মের পর|postpartum|after birth/iu, topic: "postnatal", label: { bn: "প্রসবের পরের যত্ন", en: "care after birth" } },
];

export function subjectOf(text: string): (typeof subjectPatterns)[number] | undefined {
  const normalized = text.normalize("NFKC");
  // The last subject she mentions is the one she means ("না, প্রসবের দিন না, চেকআপ…").
  let found: (typeof subjectPatterns)[number] | undefined;
  let foundAt = -1;
  for (const subject of subjectPatterns) {
    const match = subject.pattern.exec(normalized);
    if (match && match.index >= foundAt) {
      found = subject;
      foundAt = match.index;
    }
  }
  // "বুকের দুধ খাওয়াতে ব্যথা" is about breastfeeding, not generic pain:
  // a specific subject beats the generic pain subject in the same message.
  if (found?.id === "pain" || found?.id === "food") {
    const specific = subjectPatterns.find((subject) =>
      (subject.id === "breastfeeding" || subject.id === "postpartum") && subject.pattern.test(normalized));
    if (specific) return specific;
  }
  return found;
}

export type BartaContext = {
  weeks?: number;
  aboutOther?: boolean;
  firstTimeMother: boolean;
  pregnant: boolean;
  postpartum: boolean;
  lastSubject?: BartaSubject;
  /** Personal details she shared in this tab, in her own words ("আমি মাছ কম খাই"). */
  details: string[];
};

const detailPattern = /[^।.!?,]{0,40}(?:কম খাই|খাই না|খেতে পারি না|খেতে ভালো লাগে|ভালো লাগে|পছন্দ করি|পছন্দ না|সহ্য হয় না|অ্যালার্জি|eat less|don't eat|do not eat|can't eat|like to eat|allergic)[^।.!?,]{0,20}/iu;

/** Slots she already told us in this tab: weeks (Bangla digits too), first baby, last topic. */
export function extractBartaContext(messages: string[]): BartaContext {
  let weeks: number | undefined;
  let aboutOther = false;
  let firstTimeMother = false;
  let pregnant = false;
  let postpartum = false;
  let lastSubject: BartaSubject | undefined;
  const details: string[] = [];
  for (const message of messages) {
    const text = toAsciiDigits(message.normalize("NFKC"));
    if (/আমার (?:বোন|স্ত্রী|ভাবি|খালা|ফুপু|মামি|চাচি|রোগী|মেয়ে|ভাতিজি|ভাগ্নি|চাচাতো বোন|মামাতো বোন|খালাতো বোন|ফুপাতো বোন|প্রতিবেশী)|(?:বোনের|মেয়ের|স্ত্রীর|ভাবির|খালার|ফুপুর|ভাতিজির|ভাগ্নির|চাচির মেয়ের|মামির মেয়ের) (?:বাচ্চা|গর্ভ|সন্তান)?|আমি (?:মামা|চাচা|স্বামী|খালা|ফুপু|দাদি|নানি)|(?:নানি|দাদি|মা|শাশুড়ি) বলছেন?|my (?:sister|wife|patient|niece|nephew|daughter|aunt|cousin|neighbour|neighbor)|i am (?:the )?(?:husband|uncle|aunt|grandmother)|boner baccha|meyer baccha|amar (?:bon|khala|fupu|mami|chachi|bhabi|stri|meye|bhatiji|bhagni|chachir meye|mamir meye|nani|dadi)\b|(?:boner|meyer|strir|khalar|fupur|bhatijir|bhagnir)\b|(?:nani|dadi|shashuri) bolche|ami (?:husband|mama|chacha|khala|fupu|dadi|nani)\b|wife(?:'s| er)? \d|amar protibeshi|আমার প্রতিবেশী|স্ত্রী \d/iu.test(text)) aboutOther = true;
    if (/এবার আমার নিজের|আমি নিজে|now about me|my own pregnancy/iu.test(text)) aboutOther = false;
    const weekMatch = /(\d{1,2})\s*(?:সপ্তাহ|soptaho|saptaho|weeks?)/iu.exec(text)
      ?? /(?:সপ্তাহ|week)\s*(\d{1,2})/iu.exec(text);
    const infantAge = /\d+\s*সপ্তাহের\s*(?:বাচ্চা|শিশু)|\d+[- ]weeks?[- ]old\s*(?:baby|infant)|\d+\s*সপ্তাহে জন্ম|born at \d+ weeks|বাচ্চার বয়স|baby(?:'s)? age/iu.test(text);
    if (infantAge) { weeks = undefined; pregnant = false; }
    if (weekMatch && !infantAge) {
      const value = Number(weekMatch[1]);
      if (value >= 1 && value <= 45) weeks = value;
    }
    if (/প্রথমবার মা|প্রথম মা|প্রথম সন্তান|first (?:time )?(?:mother|baby|pregnancy)|prothombar ma/iu.test(text)) firstTimeMother = true;
    if (weeks !== undefined || /গর্ভবতী|গর্ভাবস্থা|pregnant|pregnancy|gorbhoboti|মা হব/iu.test(text)) pregnant = true;
    // "বাচ্চার বয়স ১০ দিন" / "প্রসবের পর" — she has given birth; pregnancy
    // wording and pregnancy topics must not be used for her afterwards.
    if (/প্রসবের (?:পর|\d+ দিন)|সিজারের (?:পর|\d+ দিন হলো)|ডেলিভারির পর|বাচ্চা হয়েছে|বাচ্চা হওয়ার|বাচ্চা হবার|সন্তান হয়েছে|সন্তান হওয়ার|প্রসব হয়েছে|ডেলিভারি হয়েছে|মা হয়েছি|জন্মের \d+ দিন|বাচ্চার বয়স|শিশুর বয়স|নবজাতক|postpartum|after birth|baby is \d+ days|\d+ days old|gave birth|delivered \d+ days/iu.test(text)) {
      postpartum = true; pregnant = false; weeks = undefined;
    }
    const subject = subjectOf(text);
    if (subject) lastSubject = subject.id;
    for (const clause of text.split(/[,،]/u)) {
      const detail = detailPattern.exec(clause)?.[0]?.trim();
      if (detail && detail.length >= 4 && !details.includes(detail)) details.push(detail);
    }
  }
  return { weeks, aboutOther, firstTimeMother, pregnant, postpartum, lastSubject, details };
}

/** One fixed context line used as the opener of a grounded/clarifying reply. */
export function contextOpener(context: BartaContext, language: Language): string | undefined {
  if (context.weeks === undefined) return undefined;
  if (context.aboutOther) return language === "bn"
    ? toBanglaDigits(context.weeks) + " সপ্তাহের কথা বলেছেন — সেই প্রসঙ্গে বলছি।"
    : "You mentioned " + context.weeks + " weeks — I will keep that context in mind.";
  return language === "bn"
    ? `আপনার ${toBanglaDigits(context.weeks)} সপ্তাহ চলছে — সেই সময়ের কথা মাথায় রেখে বলছি।`
    : `You are ${context.weeks} weeks along, so I will keep that stage in mind.`;
}

export type ConversationTurn =
  | { kind: "reply"; answer: BartaAnswer; topics?: EducationTopic[] }
  | { kind: "rewrite"; query: string; acknowledgement: string };

const conversation = (message: string): BartaAnswer =>
  bartaAnswerSchema.parse({ status: "conversation", answer: null, citations: [], message });
const clarifyWith = (message: string, topics: EducationTopic[], language: Language): ConversationTurn => ({
  kind: "reply",
  topics,
  answer: bartaAnswerSchema.parse({
    status: "clarification", answer: null, citations: [], message,
    suggestions: topics.map((topic) => educationTopics[topic][language]),
  }),
});

const questionWords = /\?|কী|কি |কেন|কীভাবে|কিভাবে|কখন|কোথায়|কত|ব্যথা|জ্বর|রক্ত|how|what|when|why|where|pain|fever|bleed/iu;
// No \b here: Bangla letters are not ASCII word characters, so \b never
// matches after a Bangla greeting.
const greetingStart = /^(?:আসসালামু আলাইকুম|ওয়ালাইকুম আসসালাম|সালাম|নমস্কার|আদাব|হ্যালো|হাই|assalamu alaikum|assalamualaikum|salaam|salam|hello|hi|hey|good (?:morning|afternoon|evening))(?=[\s,،.!।]|$)/iu;
const thanksWords = /ধন্যবাদ|শুকরিয়া|কৃতজ্ঞ|উপকার হলো|সাহস পাই|সাহস পেলাম|পাশে থাকলে|পাশে আছেন|ভালো লাগল|মন ভালো হলো|আপনি অনেক ভালো|thank|grateful|dhonnobad|dhonyobad|shahosh pai/iu;
const goodbyeWords = /আল্লাহ হাফেজ|খোদা হাফেজ|বিদায়|ভালো থাকবেন|allah hafez|goodbye|bye/iu;
const identityWords = /আপনি কে|তুমি কে|আপনার নাম|তোমার নাম|আপনি কি (?:ডাক্তার|মানুষ)|তুমি কি (?:ডাক্তার|মানুষ)|who are you|are you (?:a )?(?:doctor|human|real)|apni ke|tumi ke/iu;
const fearWords = /ভয় লাগছে|ভয় পাচ্ছি|খুব ভয়|ভয় হচ্ছে|চিন্তা হচ্ছে|দুশ্চিন্তা|উদ্বেগ|টেনশন|মন খারাপ|কান্না পায়|একা লাগছে|scared|afraid|worried|anxious|anxiety|tension|bhoy lagche|bhoy pacchi|chinta hocche|udbeg/iu;

/** Completely outside pregnancy/maternal care: sports, politics, entertainment, weather, shopping. */
const outsideSector = /real madrid|barcelona|football|ফুটবল|cricket|ক্রিকেট|world cup|বিশ্বকাপ|খেলতে যাব|খেলা কবে|খেলায় কে জিত|ম্যাচ|match (?:today|tomorrow|schedule)|নির্বাচন|রাজনীতি|প্রধানমন্ত্রী|সরকার|election|politics|সিনেমা|movie|film|আবহাওয়া|weather|বৃষ্টি হবে কি|শেয়ার বাজার|stock market|লটারি|lottery|জুয়া|betting|who (?:painted|wrote|invented|won)|mona lisa|capital of|রাজধানী|কে লিখেছেন|কবিতা লিখে|write (?:me )?a (?:poem|story|song)|best (?:phone|laptop)|সেরা ফোন/iu;
const maternalWords = /গর্ভ|বাচ্চা|শিশু|মা |মায়ের|প্রসব|দুধ|চেকআপ|pregnan|baby|newborn|mother|birth|breast|checkup/iu;

/** Completely outside the maternal sector — the UI hides the save-a-question
 * button for these; a football question is not a question for her doctor. */
export function isOutsideSectorQuestion(question: string): boolean {
  const text = question.normalize("NFKC").trim();
  return outsideSector.test(text) && !maternalWords.test(text) && !findBartaConcepts(text);
}

/**
 * Classify one message. Returns undefined for ordinary information
 * questions, which the corpus pipeline then answers.
 */
export function getConversationTurn(
  question: string,
  recentUserMessages: string[],
  language: Language,
): ConversationTurn | undefined {
  const text = question.normalize("NFKC").trim();
  const context = extractBartaContext([...recentUserMessages, question]);
  const words = text.split(/\s+/u).filter(Boolean);

  // Memory check, often wrapped in thanks: "ধন্যবাদ আপা। আমি কি আগে
  // বলেছিলাম আমি মাছ কম খাই?" She is testing whether Barta listened.
  // Answer from what she actually said in this tab, in her own words —
  // never out-of-scope, never a topic menu. Nothing stored beyond the tab.
  const memoryAsk = /মনে রেখেছ|মনে আছে|আগে বলেছিলাম|আমি কি বলেছিলাম|বলেছিলাম তো|do you remember|did i tell you|remember what i said/iu.test(text);
  if (memoryAsk) {
    const prior = extractBartaContext(recentUserMessages);
    const remembered = [
      ...prior.details,
      ...(prior.weeks !== undefined
        ? [language === "bn" ? `আপনার ${toBanglaDigits(prior.weeks)} সপ্তাহ চলছে` : `you are ${prior.weeks} weeks along`]
        : []),
      ...(prior.firstTimeMother
        ? [language === "bn" ? "আপনি প্রথমবার মা হচ্ছেন" : "this is your first baby"]
        : []),
      ...(prior.postpartum && prior.weeks === undefined
        ? [language === "bn" ? "আপনার বাচ্চা হয়েছে, এখন প্রসবের পরের সময়" : "your baby is born and you are in the time after birth"]
        : []),
    ];
    const thanks = thanksWords.test(text);
    const message = remembered.length
      ? language === "bn"
        ? `${thanks ? "আপনাকেও ধন্যবাদ আপা। " : ""}হ্যাঁ, মনে আছে — আপনি বলেছিলেন: ${remembered.join("; ")}। এই কথোপকথনেই মনে রেখেছি, যাতে উত্তরগুলো আপনার অবস্থা অনুযায়ী হয়। আর কিছু জানতে চাইলে বলুন।`
        : `${thanks ? "You are welcome. " : ""}Yes, I remember — you told me: ${remembered.join("; ")}. I keep it only within this conversation so my answers fit your situation. What else would you like to know?`
      : language === "bn"
        ? `${thanks ? "আপনাকেও ধন্যবাদ আপা। " : ""}এই কথোপকথনে এখনো তেমন কিছু বলেননি — আপনার সপ্তাহ, খাবারের পছন্দ বা অস্বস্তির কথা বললে আমি এই কথোপকথনে মনে রেখে সেই অনুযায়ী উত্তর দেব।`
        : `${thanks ? "You are welcome. " : ""}You have not told me much yet in this conversation — if you share your week, food preferences or any discomfort, I will remember it here and answer accordingly.`;
    return { kind: "reply", answer: conversation(message.slice(0, 500)) };
  }

  // Keep infant feeding separate from the mother's diet, including short follow-ups.
  const infant = /বাচ্চা|শিশু|বুকের দুধ|breast ?milk|breastfeed|baby|infant|buker dudh/iu.test(text);
  const feeding = infant || (!/গর্ভ|আমি কী খাব|pregnan/iu.test(text)
    && extractBartaContext(recentUserMessages).lastSubject === "breastfeeding");
  if (feeding && /(?:ছয়|(?<![০-৯\d])[৬6]|\bsix)\s*(?:মাস|months?)|বাড়তি খাবার|complementary food/iu.test(text)
    && /কী দেব|কি দেব|খাবার|খাওয়াব|feed|foods?|give/iu.test(text)) {
    return { kind: "rewrite", query: educationTopics.solidFood[language], acknowledgement: "" };
  }
  if (infant && /শুধু বুকের দুধ|exclusive(?:ly)? breast|shudhu buker dudh/iu.test(text)
    && /কত মাস|কতদিন|কত দিন|how long|how many months|koto/iu.test(text)) {
    return { kind: "rewrite", query: educationTopics.breastfeeding[language], acknowledgement: "" };
  }
  if (/মাছ|fish/iu.test(text) && detailPattern.test(text) && /কী কী খাব|কী খাব|what (?:can|should) i eat/iu.test(text) && context.pregnant) {
    return { kind: "rewrite", query: educationTopics.balancedMeals[language], acknowledgement: "" };
  }

  // She shares a personal detail with no question attached ("আমি মাছ কম
  // খাই, ডিম খেতে ভালো লাগে"): acknowledge it, keep it for this tab, and
  // offer the matching topic instead of treating it as a failed search.
  if (!questionWords.test(text) && detailPattern.test(text) && words.length <= 16) {
    return clarifyWith(
      language === "bn"
        ? "বুঝেছি আপা, এই কথোপকথনে মনে রাখলাম। আপনার পছন্দ মাথায় রেখেই খাবারের কথা বলব। এই সময়ের খাবার নিয়ে জানতে চাইলে নিচেরটি দেখতে পারেন, অথবা নিজের ভাষায় জিজ্ঞেস করুন।"
        : "Understood — I will remember that in this conversation and keep your preference in mind when we talk about food. You can open the food topic below, or ask in your own words.",
      ["balancedMeals", "ancVisits"],
      language,
    );
  }

  if (/free|premium|ফ্রি|প্রিমিয়াম/iu.test(text) && /পার্থক্য|parthokko|difference|safety|জরুরি/iu.test(text)) {
    return clarifyWith(language === "bn"
      ? "জরুরি সাহায্য, সতর্কতার তথ্য আর accessibility সবসময় ফ্রি — নিরাপত্তা কখনো টাকার পেছনে নয়। প্রিমিয়াম শুধু সুবিধার জন্য, যেমন বেশি সাজানো কথোপকথন বা রিপোর্ট। ফ্রি-তেও বার্তার যাচাই করা তথ্য ও জরুরি পথ পাবেন।"
      : "Urgent help, warning information and accessibility are always free — safety is never paywalled. Premium only adds convenience, such as more organised conversations or reports.",
      ["warningSigns", "ancVisits"], language);
  }
  if (/নিজের ডাক্তার|own doctor|invite.*doctor|ডাক্তারকে.*invite/iu.test(text)) {
    return clarifyWith(language === "bn"
      ? "আপনার নিজের ডাক্তারকে বন্ধন থেকে আমন্ত্রণ জানাতে পারবেন — ডাক্তার নিজে সম্মতি দিয়ে যোগ দিলে ও যাচাই হলে তবেই তিনি আপনার প্রশ্ন পাবেন। আপনার রেকর্ড আপনার অনুমতি ছাড়া যাবে না। বন্ধনে গিয়ে ডাক্তার যোগ করার পথটি দেখুন।"
      : "You can invite your own doctor through Bondhon — they only receive your questions after they accept and are verified. Your records are never shared without your consent.",
      ["ancVisits", "warningSigns"], language);
  }
  if (/গর্ভবতী না|not pregnant/iu.test(text) && /বাচ্চার বয়স|baby.*(?:age|months|days)/iu.test(text)) {
    return clarifyWith(language === "bn"
      ? "বুঝেছি আপা, দুঃখিত — আপনি গর্ভবতী নন, আপনার বাচ্চা আছে, এই কথোপকথনে সেটাই মনে রাখলাম। বাচ্চার যত্ন নিয়ে কী জানতে চান?"
      : "Understood, sorry — you are not pregnant; you have a baby. I will keep that in this conversation. What would you like to know about baby care?",
      ["breastfeeding", "postnatal", "warningSigns"], language);
  }

  // Week correction: "না আপু, ৩২ না, আমার ২২ সপ্তাহ চলছে" — acknowledge
  // the corrected stage, never abstain as if she asked something foreign.
  const asciiText = toAsciiDigits(text);
  // "না আপু ২০ না, ১২ সপ্তাহ" / "na apu 20 na, 12 soptaho": the corrected
  // week is the second number, in either script.
  const twoNumberCorrection = /(\d{1,2})\s*(?:না|na)\b[,،\s]+(\d{1,2})\s*(?:সপ্তাহ|soptaho|saptaho|weeks?)/iu.exec(asciiText)
    ?? /(\d{1,2})\s*(?:সপ্তাহ|soptaho|saptaho|weeks?)[^।.!?]{0,16}?(\d{1,2})\s*(?:না|na)\b/iu.exec(asciiText);
  const weekCorrection = /(?:না|not|na)[^।.!?]{0,24}?(\d{1,2})\s*(?:সপ্তাহ|soptaho|saptaho|weeks?)/iu.exec(asciiText);
  if ((twoNumberCorrection || weekCorrection) && /না|\bna\b|not/iu.test(text) && recentUserMessages.length > 0) {
    const weeks = Number(twoNumberCorrection ? twoNumberCorrection[2] === twoNumberCorrection[1] ? twoNumberCorrection[1] : (/(?:সপ্তাহ|soptaho|saptaho|weeks?)/iu.test(asciiText.slice(asciiText.indexOf(twoNumberCorrection[2]))) && asciiText.indexOf(twoNumberCorrection[2]) > asciiText.indexOf(twoNumberCorrection[1]) ? twoNumberCorrection[2] : twoNumberCorrection[1]) : weekCorrection![1]);
    const ageCorrection = /(?:বয়স|boyosh|age)\s*(\d{1,2})\s*(?:না|na|not)[,،\s]+(\d{1,2})/iu.exec(asciiText)
      ?? /(\d{1,2})\s*(?:না|na)[,،\s]+(\d{1,2})\s*(?:বছর|bochor|years?)/iu.exec(asciiText);
    const ageNote = ageCorrection
      ? language === "bn" ? ` বয়স ${toBanglaDigits(Number(ageCorrection[2]))} বছর — সেটাও সংশোধন করে মনে রাখলাম।`
        : ` I have also corrected your age to ${ageCorrection[2]}.`
      : "";
    return clarifyWith(
      language === "bn"
        ? `বুঝেছি আপা, দুঃখিত — আপনার ${toBanglaDigits(weeks)} সপ্তাহ চলছে, এই কথোপকথনে সেটাই মনে রাখলাম।${ageNote} এই সময়ে কী জানতে চান?`
        : `Understood, sorry — you are ${weeks} weeks along, and I will keep that in this conversation.${ageNote} What would you like to know?`,
      ["balancedMeals", "ancVisits", "warningSigns"], language);
  }
  // Any mother, any age, asking for a relative: route to the reviewed
  // topic with her context acknowledged instead of a chip menu.
  if (/চেকআপ|check ?up/iu.test(text) && /কী কী|কি কি|লাগবে|কতবার|কখন|কোথায়|কী হবে|porikkha|ki ki|kothay|lagbe/iu.test(text)
    || (/checkup/iu.test(text) && /(kobe|kokhon|koybar)/iu.test(text) && /(khabo|khawa|food|খাব)/iu.test(text))) {
    return { kind: "rewrite", query: educationTopics.ancVisits[language],
      acknowledgement: language === "bn" ? "চেকআপের কথাই বলছি আপা।" : "About check-ups:" };
  }
  if (/বয়স\s*(?:৪০|40)|৪০ বছর|40 years/iu.test(toAsciiDigits(text)) && /সতর্কতা|গর্ভাবস্থা/iu.test(text)) {
    return clarifyWith(
      language === "bn"
        ? "৪০ বছর বয়সে গর্ভাবস্থায় বাড়তি যত্নের বিষয়ে আমার যাচাই করা তথ্যে বয়সভিত্তিক আলাদা নির্দেশনা নেই, তাই অনুমান করে বলব না। নিয়মিত গর্ভকালীন চেকআপে আপনার বয়স ও আগের স্বাস্থ্যের কথা জানিয়ে ব্যক্তিগত পরামর্শ নিন। সাধারণ সতর্কতার লক্ষণ নিচে দেখতে পারেন।"
        : "My reviewed sources do not give separate age-based guidance for pregnancy at 40, so I will not guess. Tell your antenatal care team your age and health history for personal advice.",
      ["ancVisits", "warningSigns"], language);
  }
  if (/(জন্মেছে|jonmeche|born at|সপ্তাহে জন্ম)/iu.test(text) && /(যত্ন|jotno|care|বাসায়|bashay|home)/iu.test(text)) {
    return { kind: "rewrite", query: educationTopics.newborn[language],
      acknowledgement: language === "bn" ? "আপনার প্রিয়জনের বাচ্চার জন্যই বলছি।" : "For your loved one's baby:" };
  }
  if (/বোন|স্ত্রী|ভাবি|মেয়ে|sister|wife|daughter|boner|meyer/iu.test(text) && /খাবার|খেতে|food|diet|khabar/iu.test(text)) {
    return { kind: "rewrite", query: educationTopics.balancedMeals[language],
      acknowledgement: language === "bn" ? "আপনার প্রিয়জনের জন্যই বলছি আপা।" : "For your loved one:" };
  }

  if (/(সতর্কতা|সাবধানতা|precaution|sotorkota|sotorko)/iu.test(text) && /(নেব|নিতে|লাগবে|কী|কি|what|nibo|lagbe)/iu.test(text)
    && /(গর্ভ|সপ্তাহ|বয়স|pregnan|weeks|soptaho|boyosh)/iu.test(text)) {
    return { kind: "rewrite", query: educationTopics.warningSigns[language],
      acknowledgement: language === "bn" ? "সতর্কতার লক্ষণগুলোই বলছি; ব্যক্তিগত সতর্কতা চেকআপে মিলিয়ে নেবেন।" : "Here are the warning signs; confirm personal precautions at your check-up." };
  }
  // Correction: "না, প্রসবের দিন না, চেকআপের দিনের কথা বলছি" — acknowledge
  // what she ruled out and answer about what she actually meant.
  const correction = /(?:^|[,،\s])না[,،]?\s*(.+?)\s*না[,،]?\s*(.+?)(?:কথা বলছি|বলছি|জানতে চাই|mean)/iu.exec(text)
    ?? /\bnot (.+?)[,،]?\s*(?:i mean|but) (.+)/iu.exec(text);
  if (correction) {
    const ruledOut = subjectOf(correction[1]);
    const meant = subjectOf(correction[2]);
    if (meant) {
      const acknowledgement = language === "bn"
        ? `বুঝেছি, দুঃখিত — ${ruledOut ? `${ruledOut.label.bn} নয়, ` : ""}${meant.label.bn}ের কথা বলছেন।`
        : `Understood, sorry — you mean ${meant.label.en}${ruledOut ? `, not ${ruledOut.label.en}` : ""}.`;
      return { kind: "rewrite", query: educationTopics[meant.topic][language], acknowledgement };
    }
  }

  // Follow-up that only makes sense with the previous topic: "ওই দিন কী কী হবে?"
  // "তাহলে আজ কী কী করব?", "তাহলে কি আজই ডাক্তারকে জানাব?", "আজ রাতে
  // কী করলে আরাম পাব?" — a follow-up that only means something with what
  // she just said. It must never fall through to an out-of-scope refusal.
  const followUpStart = /^(?:তাহলে|তাই|এখন তাহলে|আজ তাহলে|then|so)(?=[\s,،.!।?]|$)/iu.test(text);
  const followUpAction = /(?:করলে আরাম|জানাব|যাব নাকি|বাসায় দেখব|আজ রাতে কী|should i (?:go|tell|wait))/iu.test(text);
  const anaphoric = (/^(?:ওই দিন|সেদিন|সেই দিন|ওখানে|সেখানে|তখন|এরপর|তারপর|that day|then|there|after that)(?=[\s,،.!।?]|$)/iu.test(text)
    && words.length <= 8)
    || (recentUserMessages.length > 0 && words.length <= 12 && (followUpStart || followUpAction));
  if (anaphoric) {
    // A specific follow-up ("তাহলে ডিম কি প্রতিদিন খেতে পারি?", "তাহলে
    // নরম বালিশ ব্যবহার করব?", "তাহলে পানি কতটুকু খাব?") must not be
    // rewritten to the previous topic's generic answer. Exact quantities
    // are not in the reviewed corpus — say so honestly instead of
    // repeating the general passage as if it answered her.
    const specificFood = /(ডিম|পানি|দুধ|মাছ|egg|water|milk|fish)/iu.exec(text)?.[1];
    if (specificFood && /প্রতিদিন|কতটুকু|কতটা|কয়টা|কতবার|every day|how much|how many/iu.test(text)) {
      const item = language === "bn" ? specificFood : specificFood.toLowerCase();
      return clarifyWith(
        language === "bn"
          ? `আমার যাচাই করা তথ্যে আপনার জন্য প্রতিদিন ${item} নেওয়া ঠিক হবে কি না বা এর নির্দিষ্ট পরিমাণ বলা নেই। আপনার পছন্দ ও প্রয়োজন অনুযায়ী পরিমাণ জানতে চিকিৎসককে জিজ্ঞেস করুন। সাধারণ তথ্য ও সূত্র দেখতে নিচের খাবারের প্রশ্নটি বেছে নিতে পারেন।`
          : `My reviewed sources do not say whether ${item} is right for you every day or specify an amount for you. Ask your clinician about your needs and preferences. Select the food question below for general information and sources.`,
        ["balancedMeals"],
        language,
      );
    }
    if (/বালিশ|pillow/iu.test(text)) {
      const stitchContext = recentUserMessages.some(message => /সেলাই|কাটা জায়গা|stitch/iu.test(message.normalize("NFKC")));
      if (stitchContext) {
        return clarifyWith(
          language === "bn"
            ? "হ্যাঁ আপা, সেলাইয়ের জায়গায় চাপ কমাতে নরম বালিশে হেলান দিয়ে বসতে পারেন, অথবা পাশ ফিরে শুয়ে দুধ খাওয়াতে পারেন — যেভাবে অস্বস্তি কম লাগে। জায়গাটা পরিষ্কার ও শুকনো রাখুন। জ্বর, লাল বা ফুলে যাওয়া, পুঁজ বা সেলাই খুলে গেলে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
            : "Yes — lean on a soft pillow so the stitch takes less pressure, or feed lying on your side, whichever feels easier. Keep the area clean and dry. With fever, redness or swelling, pus, or the stitch opening, go to hospital or call 999.",
          ["postnatal", "warningSigns"],
          language,
        );
      }
      return clarifyWith(
        language === "bn"
          ? "হ্যাঁ আপা, পিঠে বা পাশে নরম বালিশ দিয়ে আরাম করে বসতে বা শুতে পারেন — দুধ খাওয়ানোর সময়ও পিঠে ঠেকনা থাকলে আরাম হয়। বাচ্চা ঘুমালে আপনিও বিশ্রাম নিন। তবে জ্বর, বেশি রক্তপাত বা তীব্র ব্যথা হলে আরামের চেষ্টা না করে হাসপাতালে যান বা ৯৯৯-এ কল করুন।"
          : "Yes — a soft pillow behind your back or at your side can make sitting or lying down more comfortable, including while feeding. Rest when your baby sleeps. But with fever, heavy bleeding or severe pain, do not just try to get comfortable — go to hospital or call 999.",
        ["postnatal", "warningSigns"],
        language,
      );
    }
    // Any other specific noun: search her actual words, not the old topic.
    if (/ওষুধ|হাঁটা|ঘুম|ব্যায়াম|medicine|walk|sleep|exercise/iu.test(text)) {
      return {
        kind: "rewrite",
        query: text.replace(/^(?:তাহলে|তাই|এখন তাহলে|then|so)[\s,،]+/iu, ""),
        acknowledgement: language === "bn" ? "আপনার এই প্রশ্নটাই ধরে বলছি।" : "Answering this question directly:",
      };
    }
    const previous = extractBartaContext(recentUserMessages).lastSubject;
    const subject = subjectPatterns.find((entry) => entry.id === previous);
    if (subject) {
      return {
        kind: "rewrite",
        query: educationTopics[subject.topic][language],
        acknowledgement: language === "bn"
          ? `${subject.label.bn}ের কথা ধরে বলছি।`
          : `Going by what you asked about ${subject.label.en}:`,
      };
    }
    if (recentUserMessages.length > 0) {
      return clarifyWith(
        language === "bn"
          ? "আপনার আগের কথাটা ধরেই বলছি — ঠিক কোনটা নিয়ে জানতে চান, কয়েকটি শব্দে বলুন, অথবা নিচের একটি বেছে নিন। চাইলে বন্ধনে ডাক্তারকেও জিজ্ঞেস করতে পারেন।"
          : "Going by what you just told me — tell me in a few words which part you mean, or choose one below. You can also ask your doctor in Bondhon.",
        ["warningSigns", "ancVisits", "postnatal"],
        language,
      );
    }
    return clarifyWith(
      language === "bn"
        ? "কোন দিনের কথা বলছেন — চেকআপের দিন, নাকি প্রসবের দিন? নিচের একটি বেছে নিতে পারেন, অথবা কয়েকটি শব্দে লিখুন।"
        : "Which day do you mean — the check-up day or the birth day? Choose one below, or tell me in a few words.",
      ["ancVisits", "birthPlan"],
      language,
    );
  }

  // Greeting that also tells us where she is: answer the greeting, use the
  // stage she shared, say who Barta is, and offer a way in. A greeting
  // followed by a real question falls through to the corpus instead.
  if (greetingStart.test(text)) {
    const rest = text.replace(greetingStart, "").replace(/^[\s,،.!।]+/u, "");
    if (!questionWords.test(rest) && !findBartaConcepts(rest)?.topics.length) {
      const salaam = /সালাম|আলাইকুম|salaam|salam|assalamu/iu.test(text);
      const stage = context.weeks !== undefined
        ? language === "bn"
          ? ` আপনি ${toBanglaDigits(context.weeks)} সপ্তাহে আছেন${context.firstTimeMother ? ", প্রথমবার মা হচ্ছেন" : ""} — জানানোর জন্য ধন্যবাদ।`
          : ` Thank you for telling me you are ${context.weeks} weeks along${context.firstTimeMother ? " and becoming a mother for the first time" : ""}.`
        : context.firstTimeMother
          ? language === "bn" ? " প্রথমবার মা হচ্ছেন — জানানোর জন্য ধন্যবাদ।" : " Thank you for telling me this is your first baby."
          : "";
      const message = language === "bn"
        ? `${salaam ? "ওয়ালাইকুম আসসালাম।" : "স্বাগতম।"}${stage} আমি বার্তা — যাচাই করা সূত্র থেকে মাতৃস্বাস্থ্যের তথ্য দিই, আমি ডাক্তার নই। আজ কী জানতে চান?`
        : `${salaam ? "Wa alaikum assalam." : "Hello."}${stage} I’m Barta — I share maternal-health information from reviewed sources; I am not a doctor. What would you like to know today?`;
      // With her stage shared, offer a way in; a bare greeting stays a
      // plain conversational reply.
      return context.weeks !== undefined || context.firstTimeMother
        ? clarifyWith(message, ["balancedMeals", "ancVisits", "warningSigns"], language)
        : { kind: "reply", answer: conversation(message) };
    }
    return undefined;
  }

  // Thanks / goodbye, including "ধন্যবাদ আপা" — social messages with no
  // real question attached, even when she writes a longer warm sentence.
  if (words.length <= 25 && !/\?|কীভাবে|কখন|কোথায়|how|when|where/iu.test(text) && (thanksWords.test(text) || goodbyeWords.test(text))) {
    const stage = context.weeks !== undefined && language === "bn"
      ? ` ${toBanglaDigits(context.weeks)} সপ্তাহে নিজের যত্ন নেবেন।`
      : "";
    return {
      kind: "reply",
      answer: conversation(language === "bn"
        ? `আপনাকেও অনেক ধন্যবাদ। ভালো থাকবেন।${stage} আর কিছু জানতে চাইলে যেকোনো সময় লিখুন।`
        : "You are very welcome. Take care, and write any time you have another question."),
    };
  }

  if (words.length <= 8 && identityWords.test(text)) {
    return {
      kind: "reply",
      answer: conversation(language === "bn"
        ? "আমি বার্তা, প্রহরের একটি ডিজিটাল সহকারী। যাচাই করা সূত্র থেকে গর্ভাবস্থা, প্রসব, প্রসবের পরের যত্ন ও শিশুর যত্ন নিয়ে তথ্য দিই। আমি ডাক্তার নই — নিজের চিকিৎসার জন্য স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন।"
        : "I am Barta, PROHOR's digital assistant. I share information about pregnancy, birth, recovery and baby care from reviewed sources. I am not a doctor — for your own care, speak with a health professional."),
    };
  }

  // Fear or low mood without a specific symptom question: acknowledge first,
  // then offer the reviewed well-being and warning-sign topics. (Safety
  // routing for crisis/postpartum support runs before this layer.)
  if (fearWords.test(text) && /(কী খাব|কী খেতে|খাবার|চেকআপ|কী করব|what (?:can|should) i eat|check ?up)/iu.test(text)) {
    const topic: EducationTopic = /চেকআপ|check ?up/iu.test(text) ? "ancVisits" : "balancedMeals";
    return { kind: "rewrite", query: educationTopics[topic][language],
      acknowledgement: language === "bn" ? "ভয় লাগাটা খুব স্বাভাবিক, আমি পাশে আছি। আপনার প্রশ্নের উত্তরটাই দিচ্ছি।" : "It is natural to feel afraid; I am with you. Answering your question:" };
  }
  if (fearWords.test(text)) {
    const conceptTopics = (findBartaConcepts(text)?.topics ?? [])
      .filter((topic) => topic !== "mentalWellbeing" && topic !== "everydayWellbeing")
      .slice(0, 2);
    const stage = context.weeks !== undefined && language === "bn"
      ? ` ${toBanglaDigits(context.weeks)} সপ্তাহে এমন অনুভূতি অনেকেরই হয়।`
      : "";
    return clarifyWith(
      language === "bn"
        ? `আমাকে বলার জন্য ধন্যবাদ।${stage} কী নিয়ে সবচেয়ে বেশি চিন্তা হচ্ছে, কয়েকটি শব্দে বলতে পারেন। চাইলে এই বিষয়গুলো দিয়েও শুরু করতে পারেন:`
        : "Thank you for telling me. What worries you most? A few words are enough, or you can start with one of these:",
      [...new Set<EducationTopic>(["mentalWellbeing", ...conceptTopics, "warningSigns"])].slice(0, 4),
      language,
    );
  }

  // Completely outside the sector: warmly decline and bridge back. Anything
  // touching pregnancy, the baby or her body is never turned away here.
  if (outsideSector.test(text) && !maternalWords.test(text) && !findBartaConcepts(text)) {
    return clarifyWith(
      language === "bn"
        ? "এটা নিয়ে আমি সাহায্য করতে পারব না — আমি বার্তা, গর্ভাবস্থা, প্রসব আর শিশুর যত্ন নিয়ে যাচাই করা তথ্য দিই। ওই বিষয়ে কিছু জানতে চাইলে লিখুন, অথবা এগুলোর একটি দিয়ে শুরু করুন:"
        : "I cannot help with that one — I am Barta, and I share reviewed information about pregnancy, birth and baby care. Ask me about those, or start with one of these:",
      ["balancedMeals", "ancVisits", "warningSigns"],
      language,
    );
  }

  return undefined;
}
