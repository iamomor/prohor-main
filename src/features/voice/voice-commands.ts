// Prohor Voice: turns one spoken or typed utterance (Bangla, English or mixed) into one UI action.
// Rules first, no AI: urgent help, navigation and dictation work without a model.
// Anything this parser cannot place comes back as { type: "unknown" } for the narrow model fallback.
// Based on the Upgrade Kit PDF 09 parser (26 cases), extended with punctuation, quotes, negation,
// Bangla digits, Banglish aliases and Shonket's spoken emergency phrases (Final Edition PDF 03 V5).

export type ModuleId =
  | "adapt" | "barta" | "shonket" | "jibonrekha"
  | "bujhi" | "shusthota" | "poth" | "bondhon";

export const MODULE_IDS: readonly ModuleId[] = [
  "adapt", "barta", "shonket", "jibonrekha", "bujhi", "shusthota", "poth", "bondhon",
];

export type VoiceAction =
  | { type: "urgent" }
  | { type: "open"; module: ModuleId }
  | { type: "write"; text: string; module?: ModuleId }
  | { type: "search_poth"; text: string }
  | { type: "read_aloud" }
  | { type: "stop" }
  | { type: "repeat" }
  | { type: "slower" }
  | { type: "back" }
  | { type: "help" }
  | { type: "text_size"; delta: 1 | -1 }
  | { type: "quiet_mode"; on: boolean }
  | { type: "calm" }
  | { type: "family_plan" }
  | { type: "unknown"; text: string };

const nf = (s: string) => s.normalize("NFKC");

// Alias lists are hand-made; extend them from consented recordings in testing week (PDF 09 V7).
const MODULE_ALIASES: Record<ModuleId, string[]> = {
  adapt: ["adapt", "settings", "accessibility", "অ্যাডাপ্ট", "এডাপ্ট", "সেটিংস"],
  barta: ["barta", "bartha", "barta te", "ask prohor", "বার্তা"],
  shonket: ["shonket", "sanket", "shanket", "sonket", "songket", "warning signs", "danger signs", "সংকেত", "বিপদ চিহ্ন"],
  jibonrekha: ["jibonrekha", "jibon rekha", "my records", "my pregnancy", "জীবনরেখা", "জীবন রেখা"],
  bujhi: ["bujhi", "buji", "report", "my report", "বুঝি", "রিপোর্ট"],
  shusthota: ["shusthota", "susthota", "sustota", "wellness", "wellbeing", "diary", "my diary", "check-in", "check in", "my check-in", "my check in", "সুস্থতা", "ডায়েরি", "আমার ডায়েরি", "চেক-ইন"],
  poth: ["poth", "path", "find care", "hospital", "clinic", "পথ", "হাসপাতাল", "ক্লিনিক"],
  bondhon: ["bondhon", "bandhan", "family", "prepare a message", "message my family", "বন্ধন", "পরিবার"],
};

// Optional Bangla case endings after a module name: বার্তায়, পথে, সংকেতের ...
const BN_SUFFIX = nf("(?:য়|এ|ে|তে|র|ের|টা|টি)?");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const aliasPattern = (alias: string) =>
  new RegExp(`(?:^|\\s)${esc(nf(alias))}${BN_SUFFIX}(?=\\s|$)`, "iu");

const findModule = (text: string): { module: ModuleId; rest: string } | undefined => {
  let best: { module: ModuleId; rest: string; length: number } | undefined;
  for (const [module, aliases] of Object.entries(MODULE_ALIASES) as [ModuleId, string[]][]) {
    for (const alias of aliases) {
      const re = aliasPattern(alias);
      // Longest alias across all modules wins, so "find care" beats a shorter partial.
      if (re.test(text) && (!best || alias.length > best.length)) {
        best = { module, rest: text.replace(re, " ").replace(/\s+/g, " ").trim(), length: alias.length };
      }
    }
  }
  return best && { module: best.module, rest: best.rest };
};

const WAKE = new RegExp(nf("^(?:(?:hey|hay|hi|hello|helo|ok|okay|হে|হেই|হাই|হ্যালো|হেলো|ওকে)[,\\s]*)?(?:pro\\s?h[oa]r|pra\\s?h[oa]r|proho|porhor|প্রহর|প্রোহর)[,!।.\\s]*"), "iu");
/** A plain greeting gets the page's help, never a clarification or a model call. */
const GREETING = /^(?:hello|hi|hey|good (?:morning|afternoon|evening)|assalamu ?alaikum|salam|হ্যালো|হাই|নমস্কার|আসসালামু আলাইকুম|সালাম|শুভ সকাল)$/iu;
const has = (text: string, words: string[]) =>
  words.some((w) => new RegExp(`(?:^|\\s)${esc(nf(w))}(?=\\s|$)`, "iu").test(text));

/** Bangla digits to ASCII, so "৯৯৯" and "999" are the same number to every rule below. */
export const asciiDigits = (s: string) => s.replace(/[০-৯]/gu, (d) => String(d.charCodeAt(0) - 0x09e6));

// Urgent phrases. The emergency number in Bangladesh is 999; 911 and 112 are what people
// remember from films and phones, so they mean "urgent" here too. Never dial from speech.
const URGENT = [
  "emergency", "help me now", "ambulance", "অ্যাম্বুলেন্স", "এম্বুলেন্স",
  "জরুরি", "জরুরী", "বাঁচাও", "রক্ত যাচ্ছে", "রক্তপাত হচ্ছে", "খিঁচুনি", "খিচুনি",
  "jorur", "joruri", "rokto jacche", "bachao",
];
// A bare emergency number, or one after "call/dial", is urgent; "blood pressure 112 by 70" is not.
const EMERGENCY_NUMBER = new RegExp(nf([
  String.raw`(?:^|\s)(?:call|dial|phone|ring|কল করো|কল দাও|কল করুন|ফোন করো|ফোন দাও|কল|ফোন)\s+(?:999|911|112)(?=\s|$)`,
  String.raw`(?:^|\s)(?:999|911|112)\s*(?:-?এ|-?তে|e|te)?\s*(?:কল|ফোন|call|phone)`,
  String.raw`^(?:please\s+)?(?:999|911|112)$`,
].join("|")), "iu");
const STOP = ["stop", "cancel", "never mind", "থামো", "থামুন", "চুপ", "বন্ধ করো", "বাতিল", "থাক"];
const REPEAT = ["repeat", "say again", "say that again", "আবার বলো", "আবার বলুন", "abar bolo"];
const SLOWER = ["slower", "speak slowly", "slowly", "আস্তে বলো", "আস্তে বলুন", "ধীরে বলো", "aste bolo"];
const BACK = ["go back", "back", "পিছনে যাও", "ফিরে যাও", "আগের পাতা", "pichone jao"];
const HELP = ["help", "what can i say", "what can i do", "commands", "কী বলতে পারি", "কি বলতে পারি", "সাহায্য", "ki bolte pari"];
const READ = ["read aloud", "read this", "read it", "read", "পড়ে শোনাও", "পড়ে শোনান", "পড়ো", "জোরে পড়ো", "pore shonao"];
const BIGGER = ["bigger text", "text bigger", "larger text", "make the text larger", "make text bigger", "লেখা বড় করো", "বড় করো", "lekha boro koro"];
const SMALLER = ["smaller text", "text smaller", "make the text smaller", "লেখা ছোট করো", "ছোট করো", "lekha choto koro"];
const QUIET_ON = ["turn on quiet mode", "quiet mode on", "quiet mode", "চুপচাপ মোড চালু করো", "শান্ত মোড চালু করো"];
const QUIET_OFF = ["turn off quiet mode", "quiet mode off", "চুপচাপ মোড বন্ধ করো", "শান্ত মোড বন্ধ করো"];
const RECORD = new RegExp(nf("(?:^|\\s)(?:add|log|record|enter|save|লিখে রাখো|যোগ করো)\\s.*(?:blood pressure|bp|weight|sugar|glucose|রক্তচাপ|প্রেশার|ওজন|সুগার)|(?:blood pressure|bp|weight|রক্তচাপ|প্রেশার|ওজন).*(?:যোগ করো|লিখে রাখো|add)"), "iu");
const OPEN = ["open", "go to", "show", "show me", "take me to", "খোলো", "খুলুন", "খোল", "যাও", "দেখাও", "kholo", "dekhao"];
const SEARCH = ["find", "search", "search for", "look for", "খুঁজুন", "খোঁজো", "খুঁজে দাও", "khujo"];
const WRITE_BN = ["লিখে দাও", "লিখে দিন", "লেখো", "লিখো", "লিখুন", "টাইপ করো", "likhe dao", "lekho"];
// "don't open Barta", "বার্তা খুলো না": a negated command is never acted on.
const NEGATION = /(?:^|\s)(?:don'?t|do not|never|not)\s|(?:\s|^)(?:না|নাহ|করো না|কোরো না)$/iu;

const stripQuotes = (s: string) => s.replace(/^["“”'‘’«»]+|["“”'‘’«»]+$/gu, "").trim();
const FILLERS = /(?:^|\s)(?:a|an|the|me|for me|please|some|any|one|দয়া করে)(?=\s|$)/giu;
const cleanPlace = (s: string) =>
  s.replace(FILLERS, " ").replace(/\s+/g, " ").trim().replace(/^(?:in|at|near|around|for|of)\s+/iu, "").trim();

const LOW_MOOD = /(?:^|\s)(?:মন(?:টা)? (?:ভালো নেই|খারাপ)|mon(?:ta)? (?:bhalo nei|kharap)|i (?:feel|am feeling|am) (?:sad|low|down)|feeling (?:sad|low|down))(?=\s|$)/iu;
const FAMILY_PLAN = /(?:^|\s)(?:ভাই|স্বামী|মা|বাবা|husband|brother|mother|family|bhai|shami)\S*\s(?:.*\s)?(?:আমার |my |amar )?(?:পরিকল্পনা|plan|porikolpona)\s?(?:টা )?(?:দেখাও|জানাও|dekhao|janao)|(?:^|\s)(?:show|share)\s(?:my\s)?(?:husband|brother|mother|family)\S*\s(?:my\s)?plan/iu;

export const parseVoiceCommand = (raw: string): VoiceAction => {
  const original = nf(raw).replace(/\s+/g, " ").trim();
  // Dictated words keep her punctuation and digit script; commands match on a normalised copy.
  const withoutWake = original.replace(WAKE, "").replace(/[।?!.,;:]+$/u, "").trim();
  const text = asciiDigits(withoutWake).replace(/[,;:!?।]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!text) return { type: "help" };
  const lower = text.toLowerCase();

  // Urgent wins over everything, including dictation and negation: this path never waits for AI.
  if (has(lower, URGENT) || EMERGENCY_NUMBER.test(lower)) return { type: "urgent" };

  // "write in my diary I feel calm": the target comes first.
  const lead = withoutWake.match(/^(?:write|type|note)\s+(?:in|on|into|to)\s+(.+)$/iu);
  if (lead) {
    const words = lead[1].split(/\s+/u);
    for (const size of [2, 1]) {
      const target = findModule(words.slice(0, size).join(" ").toLowerCase());
      const body = stripQuotes(words.slice(size).join(" "));
      if (target && target.rest === "" && body) return { type: "write", text: body, module: target.module };
    }
  }
  const en = withoutWake.match(/^(?:write|type|note)\s+(.+)$/iu);
  if (en) {
    const body = en[1].trim();
    // Only a trailing "on/in <module>" outside quotes is a target; "meet me in the garden" stays dictation.
    const tail = body.match(/^(.+?)\s+(?:on|in|into|to)\s+(\S+(?:\s\S+)?)$/iu);
    const target = tail ? findModule(tail[2].toLowerCase()) : undefined;
    if (tail && target && target.rest === "") return { type: "write", text: stripQuotes(tail[1]), module: target.module };
    return { type: "write", text: stripQuotes(body) };
  }
  const bnVerb = WRITE_BN.find((w) => lower.includes(nf(w)));
  if (bnVerb) {
    const withoutVerb = withoutWake.replace(new RegExp(esc(nf(bnVerb)), "iu"), " ").replace(/\s+/g, " ").trim();
    const found = findModule(withoutVerb.toLowerCase());
    const body = stripQuotes((found ? removeAlias(withoutVerb, found.module) : withoutVerb).trim());
    if (body) return found ? { type: "write", text: body, module: found.module } : { type: "write", text: body };
  }

  // Module voice moments: a low day opens the calm page (help beside it); "show my brother my plan" opens the roles.
  if (LOW_MOOD.test(lower) && !isQuestion(withoutWake)) return { type: "calm" };
  if (FAMILY_PLAN.test(lower)) return { type: "family_plan" };
  if (NEGATION.test(lower)) return { type: "unknown", text };

  // "How do I stop vomiting?" or "what foods help with iron" is a question for Barta, not a command word.
  const commandLike = !isQuestion(withoutWake) || lower.split(" ").length <= 3;
  if (commandLike && has(lower, STOP)) return { type: "stop" };
  if (commandLike && has(lower, SLOWER)) return { type: "slower" };
  if (commandLike && has(lower, REPEAT)) return { type: "repeat" };
  // A bare "back" only on its own: "my back hurts" is not navigation.
  if (commandLike && (has(lower, BACK.filter((word) => word !== "back")) || /^(?:back|back please)$/u.test(lower))) return { type: "back" };
  if (has(lower, QUIET_OFF)) return { type: "quiet_mode", on: false };
  if (has(lower, QUIET_ON)) return { type: "quiet_mode", on: true };
  if (has(lower, BIGGER)) return { type: "text_size", delta: 1 };
  if (has(lower, SMALLER)) return { type: "text_size", delta: -1 };
  // "add my blood pressure 120 by 80": open Jibonrekha's own entry form; her words stay visible in the panel.
  if (commandLike && RECORD.test(lower)) return { type: "open", module: "jibonrekha" };
  if (commandLike && has(lower, READ)) {
    const target = findModule(lower);
    // "read my report" opens Bujhi to choose a report; it never reads a record she has not selected.
    return target && target.module !== "poth" ? { type: "open", module: target.module } : { type: "read_aloud" };
  }

  const found = findModule(lower);
  if (found?.module === "poth") {
    // Keep words like "hospital" or "clinic": Poth's own parser turns them into a type filter.
    const rest = cleanPlace(stripVerbs(removePothName(lower)));
    // "find care in Chattogram": the words go to Poth's own filter parser, which shows removable chips.
    if (rest) return { type: "search_poth", text: rest };
    return { type: "open", module: "poth" };
  }
  if (found && (has(lower, OPEN) || found.rest === "" || has(found.rest, ["please", "দয়া করে"]))) {
    return { type: "open", module: found.module };
  }
  if (has(lower, SEARCH)) {
    const rest = cleanPlace(stripVerbs(lower));
    if (rest) return { type: "search_poth", text: rest };
  }
  // "What can I say" is a question that asks for help; a bare "help" inside a question is not.
  if (has(lower, HELP.filter((word) => word !== "help" && word !== "সাহায্য")) || (commandLike && has(lower, HELP)) || GREETING.test(lower)) return { type: "help" };
  return { type: "unknown", text };
};

/** A question goes to Barta's reviewed answers as a draft she sends herself, never to a model first. */
export const isQuestion = (raw: string) => {
  const text = nf(raw).trim().toLowerCase();
  return /[?？]$/u.test(text)
    || /^(?:what|how|why|when|where|which|who|is|are|can|could|should|do|does|will|may)\s/u.test(text)
    || /(?:^|\s)(?:কি|কী|কেন|কিভাবে|কীভাবে|কখন|কোথায়|কোন|কত)(?=\s|$|[?।])/u.test(text);
};

function stripVerbs(s: string) {
  let out = ` ${s} `;
  for (const verb of [...OPEN, ...SEARCH].sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(`\\s${esc(nf(verb))}(?=\\s)`, "giu"), " ");
  }
  return out.replace(/\s+/g, " ").trim();
}

function removePothName(text: string) {
  return text.replace(/(?:^|\s)(?:find care|poth|path|পথ(?:ে)?)(?=\s|$)/giu, " ").replace(/\s+/g, " ").trim();
}

function removeAlias(text: string, module: ModuleId) {
  for (const alias of [...MODULE_ALIASES[module]].sort((a, b) => b.length - a.length)) {
    const re = aliasPattern(alias);
    if (re.test(text)) return text.replace(re, " ").replace(/\s+/g, " ").trim();
  }
  return text;
}
