// Prohor Voice: turns one spoken or typed utterance (Bangla, English or mixed) into one UI action.
// Rules first, no AI: urgent help, navigation and dictation work without a model.
// Anything this parser cannot place comes back as { type: "unknown" } for the narrow model fallback.
// Based on the Upgrade Kit PDF 09 parser (26 cases), extended with punctuation, quotes, negation,
// Bangla digits, Banglish aliases and Shonket's spoken emergency phrases (Final Edition PDF 03 V5).

export type ModuleId =
  | "home" | "adapt" | "barta" | "shonket" | "jibonrekha"
  | "bujhi" | "shusthota" | "poth" | "bondhon";

export const MODULE_IDS: readonly ModuleId[] = [
  "home", "adapt", "barta", "shonket", "jibonrekha", "bujhi", "shusthota", "poth", "bondhon",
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
  // Phase 1 tasks: each is read back and waits for her "yes" (voice-tasks.ts) before anything is saved or sent.
  | { type: "ask_barta"; text: string } // from the model or an unknown question; the rules leave questions "unknown"
  | { type: "save_measurement"; measurement: ParsedMeasurement }
  | { type: "book_visit"; when: string | null }
  | { type: "share_record"; record: "hemoglobin" | null }
  | { type: "request_status" }
  | { type: "stop_sharing" }
  /** Voice sign-up: name, email, password (said or typed), read-back, her yes. */
  | { type: "create_account"; name?: string; email?: string }
  /** "লগইন করো": opens the sign-in page; her password is never heard or typed by voice. */
  | { type: "sign_in" }
  /** "আমার ওজন কত": her latest saved value, read from Jibonrekha. */
  | { type: "read_record"; kind: ParsedMeasurement["kind"] }
  /** Keep listening for "Hey Prohor": the panel reads what that means and waits for her yes. */
  | { type: "hands_free" }
  | { type: "call_place"; index: number | null }
  /** "আজকে দশ হাজার স্টেপ হেঁটেছি": her activity words saved as a well-being activity note, after her yes. */
  | { type: "note_activity"; text: string }
  /** "মন ভালো না, অ্যাড করে রাখো": a mood check-in in Shusthota, after her yes. */
  | { type: "save_mood"; mood: "comfortable" | "mixed" | "difficult"; text: string }
  /** Diary words she dictated: saved to her private diary only after read-back and her yes; never a model. */
  | { type: "save_diary"; text: string }
  /** "ডাক্তারকে জিজ্ঞেস করতে চাই …": her own words to her provider via Bondhon; asks what to say if missing. */
  | { type: "message_doctor"; text: string | null }
  /** "৫০০ মিলি পানি খেলাম": one water entry in Shusthota, after her yes. */
  | { type: "log_water"; ml: number }
  /** "আমার সাত মাস চলছে, প্রোফাইলে যোগ করো": an estimated due date in Jibonrekha, after her yes. */
  | ({ type: "set_pregnancy" } & PregnancyAge)
  | { type: "unknown"; text: string };

import { asciiDigits, parseMeasurement, parsePregnancyAge, type ParsedMeasurement, type PregnancyAge } from "./voice-numbers";
import { parsePothIntent } from "../poth/poth-intent";
import { inScope } from "./voice-scope";
import { introduce } from "./voice-email";

const nf = (s: string) => s.normalize("NFKC");

// Alias lists are hand-made; extend them from consented recordings in testing week (PDF 09 V7).
const MODULE_ALIASES: Record<ModuleId, string[]> = {
  home: ["home", "overview", "dashboard", "হোম", "সংক্ষিপ্ত বিবরণ", "ড্যাশবোর্ড", "মূল পেজ", "প্রথম পেজ"],
  adapt: ["adapt", "settings", "accessibility", "অ্যাডাপ্ট", "এডাপ্ট", "সেটিংস", "অ্যাক্সেসিবিলিটি", "সহজে ব্যবহার"],
  barta: ["barta", "bartha", "barta te", "ask prohor", "বার্তা", "প্রহরকে জিজ্ঞাসা"],
  shonket: ["shonket", "sanket", "shanket", "sonket", "songket", "warning signs", "danger signs", "danger sign", "সংকেত", "বিপদ চিহ্ন", "লক্ষণ", "বিপদের লক্ষণ", "সতর্কতার লক্ষণ", "সেবা ও সহায়তা"],
  jibonrekha: ["jibonrekha", "jibon rekha", "my records", "my pregnancy", "pregnancy records", "my journey", "baby records", "my baby records", "জীবনরেখা", "জীবন রেখা", "রেকর্ড", "গর্ভাবস্থার রেকর্ড", "আমার যাত্রা", "শিশুর রেকর্ড", "বাচ্চার রেকর্ড", "আমার গর্ভাবস্থা"],
  bujhi: ["bujhi", "buji", "report", "my report", "বুঝি", "রিপোর্ট"],
  shusthota: ["shusthota", "susthota", "sustota", "wellness", "wellbeing", "diary", "my diary", "check-in", "check in", "my check-in", "my check in", "সুস্থতা", "ডায়েরি", "আমার ডায়েরি", "চেক-ইন", "সুস্থতা ও ডায়েরি"],
  poth: ["poth", "path", "find care", "hospital", "clinic", "health centre", "health center", "community clinic", "পথ", "হাসপাতাল", "ক্লিনিক", "স্বাস্থ্য কেন্দ্র", "স্বাস্থ্যকেন্দ্র", "মাতৃসেবা কেন্দ্র", "কমিউনিটি ক্লিনিক", "সেবা খুঁজুন"],
  bondhon: ["bondhon", "bandhan", "family", "prepare a message", "message my family", "বন্ধন", "পরিবার", "শেয়ার ও সহায়ক", "সহায়ক"],
};

// Optional Bangla case endings after a module name: বার্তায়, পথে, সংকেতের ...
const BN_SUFFIX = nf("(?:য়|এ|ে|তে|র|ের|টা|টি|কে|গুলো|গুলি|গুলোর|দের)?");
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

const WAKE = new RegExp(nf("^(?:(?:hey|hay|hi|hello|helo|ok|okay|হে|হেই|এই|হাই|হ্যালো|হেলো|ওকে)[,\\s]*)?(?:pro\\s?h[oa]r|pra\\s?h[oa]r|proho|porhor|প্রহর|প্রোহর)[,!।.\\s]*(?:(?:কথা বলো|কথা বলুন|শোনো|শুনছো|শুনছেন|শুনুন|listen)(?![\\p{L}\\p{M}])[,!।.\\s]*)?"), "iu");
/** A plain greeting gets the page's help, never a clarification or a model call. */
const GREETING = /^(?:hello|hi|hey|good (?:morning|afternoon|evening)|assalamu ?alaikum|salam|হ্যালো|হাই|নমস্কার|আসসালামু আলাইকুম|সালাম|শুভ সকাল)$/iu;
const has = (text: string, words: string[]) =>
  words.some((w) => new RegExp(`(?:^|\\s)${esc(nf(w))}(?=\\s|$)`, "iu").test(text));

export { asciiDigits };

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
// "Open" by meaning: show, take me, upload, add, want or need, with a part's name ("রিপোর্ট আপলোড করতে চাই").
const OPEN = ["open", "go to", "show", "show me", "take me to", "খোলো", "খুলুন", "খোল", "যাও", "দেখাও", "দেখান", "kholo", "dekhao",
  "নিয়ে যাও", "আপলোড", "upload", "যুক্ত", "যোগ", "add", "চাই", "want", "need", "দরকার", "লাগবে", "chai", "lagbe"];
const SEARCH = ["find", "search", "search for", "look for", "খুঁজুন", "খোঁজো", "খুঁজে দাও", "khujo"];
const WRITE_BN = ["লিখে দাও", "লিখে দিন", "লেখো", "লিখো", "লিখুন", "টাইপ করো", "likhe dao", "lekho"];
// "don't open Barta", "বার্তা খুলো না": a negated command is never acted on.
export const NEGATION = /(?:^|\s)(?:don'?t|do not|never|not)\s|(?:\s|^)(?:না|নাহ|করো না|কোরো না)$/iu;

const stripQuotes = (s: string) => s.replace(/^["“”'‘’«»]+|["“”'‘’«»]+$/gu, "").trim();
const FILLERS = /(?:^|\s)(?:a|an|the|me|for me|please|some|any|one|দয়া করে)(?=\s|$)/giu;
const cleanPlace = (s: string) =>
  s.replace(FILLERS, " ").replace(/\s+/g, " ").trim().replace(/^(?:in|at|near|around|for|of)\s+/iu, "").trim();

// Bangla verbs change with politeness and tense (খোলো, খুলে দাও, খোলেন, যাব), so a short command is read by what is
// left once polite and helper words are gone. Every word must be accounted for: a health sentence never matches.
const whole = (words: string) => new RegExp(nf(`^(?:${words})$`), "iu");
const POLITE = whole(String.raw`একটু|তো|প্লিজ|দয়া|এখন|এবার|আমাকে|আমি|আমার|আরও|আরো|পেজ\S*|পাতা\S*|কর|করো|করে|করেন|করুন|করতে|দাও|দেন|দিন|চাই|হবে|please|now|just|can|could|will|would|you|i|we|me|my|a|the|to|want|like|page|section|for|koro|dao|den|te|ektu|amar|amake`);
const OPENING = whole(String.raw`খুল\S*|খোল\S*|ওপেন|চালু|যাও|যান|যাব|যাবো|যেতে|চলো|চলুন|চলেন|নিয়ে|দেখ|দেখব|দেখবো|দেখতে|দেখি|দেখা\S*|আপলোড|গো|টু|শো|open|go|show|take|switch|launch|start|bring|up|see|view|upload|jao|jabo|jete|niye|khul\S*|khol\S*|dekh\S*`);
const core = (words: string) => words.split(" ").filter((word) => word && !POLITE.test(word) && !OPENING.test(word)).join(" ");
const phrase = (words: string) => new RegExp(nf(`^(?:(?:${words})(?: |$))+$`), "iu");
const SHORT_COMMANDS: [RegExp, VoiceAction][] = [
  [phrase("পেছনে|পিছনে|আগের|ফিরে|ফেরত|ব্যাক|back|previous|pichone|pechone|ager"), { type: "back" }],
  [phrase(String.raw`থাম|থামো|থামুন|থামেন|চুপ|বন্ধ|স্টপ|stop|talking|speaking|thamo`), { type: "stop" }],
  [phrase(String.raw`আবার (?:বল|বলো|বলেন|বলুন|বলবেন|শোনাও|শোনান)|(?:আরেকবার|আর একবার)(?: বল\S*| শোনা\S*)?|(?:কী|কি) (?:বললে|বললেন|বলছিলে|বলছিলেন)|repeat(?: that| it)?|say (?:it|that) again|pardon|what did say|abar bol\S*`), { type: "repeat" }],
  [phrase(String.raw`(?:আস্তে|ধীরে)(?: (?:আস্তে|ধীরে))?(?: বল\S*| পড়\S*)?|(?:speak|talk|read|say)?(?: it)? ?(?:slower|slowly)|(?:aste|dhire)(?: aste| dhire)?(?: bol\S*)?`), { type: "slower" }],
  [phrase(String.raw`(?:(?:লেখা|ফন্ট|অক্ষর)\S*|font|text|size|letters|make|lekha\S*|সাইজ)(?: (?:font|text|size|letters|সাইজ))*(?: (?:বড়|বাড়াও|বাড়ান|bigger|larger|boro))|increase (?:font|text)(?: size)?`), { type: "text_size", delta: 1 }],
  [phrase(String.raw`(?:(?:লেখা|ফন্ট|অক্ষর)\S*|font|text|size|letters|make|lekha\S*|সাইজ)(?: (?:font|text|size|letters|সাইজ))*(?: (?:ছোট|কমাও|কমান|smaller|choto))|decrease (?:font|text)(?: size)?`), { type: "text_size", delta: -1 }],
  [phrase(String.raw`(?:(?:এটা|এই|এইটা|this|it) )?(?:পড়ে (?:শোনা\S*|শুনা\S*)|পড়ো|পড়ুন|পড়েন|read(?: (?:this|it|out|aloud))*|pore shon\S*)`), { type: "read_aloud" }],
];
/** "I want to know / understand …" is a question for Barta even when it names a part. */
const WANTS_TO_KNOW = new RegExp(nf(String.raw`জানতে|বুঝতে|jante|bujhte|know|understand`), "iu");
const SYMPTOM = new RegExp(nf(String.raw`বমি|ব্যথা|জ্বর|মাথা ঘুর|শ্বাসকষ্ট|ফোলা|নড়ছে না|নড়াচড়া কম|কাশি|ডায়েরিয়া|পাতলা পায়খানা|vomit|pain|fever|dizzy|swelling`), "iu");
const WHERE_WORDS = new RegExp(nf(String.raw`কোথায়|কোথা|কাছে|কাছাকাছি|নিকটে|where|near|nearest|kothay|kache`), "iu");

const LOW_MOOD = /(?:^|\s)(?:মন(?:টা)? (?:ভালো নেই|খারাপ)|mon(?:ta)? (?:bhalo nei|kharap)|i (?:feel|am feeling|am) (?:sad|low|down)|feeling (?:sad|low|down))(?=\s|$)/iu;
const FAMILY_PLAN = /(?:^|\s)(?:ভাই|স্বামী|মা|বাবা|husband|brother|mother|family|bhai|shami)\S*\s(?:.*\s)?(?:আমার |my |amar )?(?:পরিকল্পনা|plan|porikolpona)\s?(?:টা )?(?:দেখাও|জানাও|dekhao|janao)|(?:^|\s)(?:show|share)\s(?:my\s)?(?:husband|brother|mother|family)\S*\s(?:my\s)?plan/iu;

const ACTIVITY = new RegExp(nf(String.raw`স্টেপ|steps?|কিলোমিটার|kilomet|হেঁটেছি|হাঁটলাম|হাঁটা হয়েছে|ব্যায়াম করেছি|walked|exercise`), "iu");
const NOTE_WORD = new RegExp(nf(String.raw`নোট|লিখে রাখ|অ্যাড কর|যোগ কর|রেখে দাও|note|save|add`), "iu");
const MOOD_BAD = new RegExp(nf(String.raw`মন(?:টা)? (?:ভালো নেই|ভালো না|খারাপ)|মন খারাপ লাগছে|feeling (?:sad|low|down)|i feel (?:sad|low|down)`), "iu");
const MOOD_GOOD = new RegExp(nf(String.raw`মন(?:টা)? ভালো(?: লাগছে| আছে)?|ভালো লাগছে আজ|feeling (?:good|happy|better)`), "iu");
const DOCTOR_MESSAGE = new RegExp(nf(String.raw`(?:ডাক্তার|doctor|সেবাদাতা)\S*\s*(?:কে|এর কাছে)?\s*(?:জিজ্ঞেস|জিজ্ঞাসা|বলতে|জানাতে|message|মেসেজ)\S*\s*(?:করতে)?\s*(?:চাই|চাচ্ছি|চাইছি)?`), "iu");
/** "আমার ডাক্তারকে জানাও যে …": the order to PROHOR; what follows is the message. */
export const TELL_DOCTOR = new RegExp(nf(String.raw`^(?:(?:আমার|my|amar)\s+)?(?:ডাক্তার|doctor|daktar)\S*\s+(?:(?:ম্যাডাম\S*|আপা\S*|সাহেব\S*|স্যার\S*|একটু)\s+)*(?:বলো|বলেন|বলুন|বলে দাও|জানাও|জানান|জানিয়ে দাও|জিজ্ঞেস করো|bolo|bole dao|janao|janiye dao)(?:\s+(?:যে|je))?(?=\s|$)|^(?:tell|ask|message)\s+(?:my\s+|the\s+)?doctor\s*(?:(?:that|to say)(?=\s))?`), "iu");
const DOCTOR_TALK = new RegExp(nf(String.raw`(?:ডাক্তার|doctor)\S*\s*(?:সাথে|সঙ্গে|with)\s*(?:কথা বলতে|talk|speak)\s*(?:চাই|চাচ্ছি|চাইছি)`), "iu");

/** Activity / mood / diary / doctor-message by meaning; null when none of these is what she said. */
function noteAction(lower: string, said: string): VoiceAction | null {
  if (DOCTOR_TALK.test(lower)) return { type: "message_doctor", text: null };
  const told = said.match(TELL_DOCTOR);
  if (told) return { type: "message_doctor", text: said.slice(told[0].length).trim() || null };
  const dm = lower.match(DOCTOR_MESSAGE);
  if (dm && /(?:জিজ্ঞেস|বলতে|জানাতে|message|মেসেজ)/iu.test(lower)) {
    const rest = said.slice((dm.index ?? 0) + dm[0].length).replace(/^[\s,;:।]+/u, "").trim();
    return { type: "message_doctor", text: rest || null };
  }
  if (ACTIVITY.test(lower) && (NOTE_WORD.test(lower) || /হেঁটেছি|হাঁটলাম|walked/iu.test(lower))) return { type: "note_activity", text: said };
  if ((MOOD_BAD.test(lower) || MOOD_GOOD.test(lower)) && NOTE_WORD.test(lower))
    return { type: "save_mood", mood: MOOD_BAD.test(lower) ? "difficult" : "comfortable", text: said };
  return null;
}

/** Every spelling speech-to-text gives "diary", in either form of য়; never "ডায়রিয়া" (diarrhoea). */
const DIARY = "(?:diary|journal|(?<![a-z])da(?:y|i|ye|yi)e?ri(?![a-z]*[ay]a)|ডা(?:\\u09DF|\\u09AF\\u09BC|ই)[েোা]?র[িী](?!\\u09DF|\\u09AF))";

const CAN_YOU: [RegExp, string][] = ([
  ["দিতে", "দাও"], ["রাখতে", "রাখো"], ["জানাতে", "জানাও"], ["করতে", "করো"], ["বলতে", "বলো"], ["খুলতে", "খোলো"], ["দেখাতে", "দেখাও"], ["পাঠাতে", "পাঠাও"],
  ["dite", "dao"], ["rakhte", "rakho"], ["janate", "janao"], ["korte", "koro"], ["bolte", "bolo"], ["khulte", "kholo"], ["dekhate", "dekhao"], ["pathate", "pathao"],
] as const).map(([verb, order]) => [new RegExp(nf(`(^|\\s)${verb}\\s+(?:পারবা|পারবে|পারবেন|পারবি|পারো|পারেন|parba|parbe|parben|paro|paren)(?:\\s+(?:কি|ki))?(?:\\s+(?:যে|je))?(?=[\\s,?।]|$)`), "iu"), `$1${nf(order)}`]);
const YOU = new RegExp(nf("(^|\\s)(?:তুমি|আপনি|তুই|tumi|apni)(?:\\s+(?:কি|ki))?(?=\\s)"), "iu");
/** "তুমি কি … লিখে দিতে পারবা যে …" asks PROHOR to do it: read as "… লিখে দাও …". "আমি কি খেতে পারব" stays a question. */
export function asRequest(said: string): string {
  const english = said.replace(/^\s*(?:(?:can|could|would|will) you(?: please)?|please)\s+(?=(?:write|note|add|save|log|record|put|open|find|book|send)\s)/iu, "");
  if (english !== said) return english.replace(/[?？]\s*$/u, "");
  const order = YOU.test(said) ? CAN_YOU.find(([pattern]) => pattern.test(said)) : undefined;
  return order ? said.replace(YOU, "$1").replace(order[0], order[1]).replace(/\s+/g, " ").replace(/[?？]\s*$/u, "").trim() : said;
}

const DIARY_VERB = String.raw`(?:লিখ|লেখ|রাখ|যোগ|যুক্ত|অ্যাড|এড|অ্যাড|সেভ|নোট|তুলে|likh|lekh|rakh|jog|add|save|note|write|put)[\p{L}\p{M}]*`;
const DIARY_HELPER = String.raw`(?:দাও|দেও|দিন|দেন|দিও|রাখো|রাখুন|রাখেন|রাখ|রাখতে|করো|করেন|করুন|কর|করে|হবে|চাই|চাচ্ছি|পারো|তো|প্লিজ|যে|dao|den|din|rakho|rakhen|koro|koren|kore|hobe|chai|je|that)`;
const DIARY_ASIDE = String.raw`(?:এ|তে|টাতে|একটু|আজকে|আজ|এটা|কথাটা|te|e|ektu|eta|please)`;
/** The order itself, either way round: "ডায়েরিতে … লিখে রাখো যে", "লিখে রাখো আমার ডায়েরিতে". */
const DIARY_ORDER = new RegExp(nf(String.raw`(?:^|\s)(?:${DIARY}[\p{L}\p{M}]*(?:\s+${DIARY_ASIDE})*[\s,]+${DIARY_VERB}(?:\s+${DIARY_HELPER})*|${DIARY_VERB}(?:\s+(?:${DIARY_HELPER}|this|down))*\s+(?:(?:আমার|in|to|into|on|my|the|amar)\s+)*${DIARY}[\p{L}\p{M}]*(?:\s+(?:te|e|that|যে))*)(?=[\s,:।.]|$)`), "iu");
/** Words around the order that are not her entry. */
const BEFORE_DIARY = new RegExp(nf(String.raw`(?:(?:^|[\s,]+)(?:এটা|এইটা|এই কথাটা|এই কথা|কথাটা|আমার|আমাকে|একটু|প্লিজ|eta|amar|ektu|in|to|into|on|my|the|please))+$`), "iu");
const ONLY_ASKING = new RegExp(nf(String.raw`^(?:(?:আমি|আমার|আজকে|আজ|এখন|একটু|প্লিজ|ami|amar|ajke|aj|ektu|i|want|would|like|need|to|please)(?:[\s,]+|$))*$`), "iu");

const DIARY_REFUSED = new RegExp(nf(String.raw`${DIARY_VERB}(?:\s+(?:করো|কোরো|koro))?\s+(?:না|na)$`), "iu");
/** Diary words are found here, on her device, so they need no model: the entry, "" when she has not said it yet, or null. */
function diaryEntry(said: string): string | null {
  const text = asRequest(said).replace(/[।.!]+$/u, "").trim();
  const order = DIARY_ORDER.exec(text);
  if (!order || isQuestion(text.slice(0, order.index + order[0].length)) || /(?:don'?t|do not|never)\s/iu.test(text.slice(0, order.index + 8))) return null;
  const after = text.slice(order.index + order[0].length).replace(/^[\s,:।.]+/u, "").trim();
  const before = text.slice(0, order.index).replace(BEFORE_DIARY, "").trim();
  if (after) return ONLY_ASKING.test(before) ? after : `${before} ${after}`;
  return ONLY_ASKING.test(before) ? "" : before;
}

export const parseVoiceCommand = (raw: string): VoiceAction => {
  const spoken = nf(raw).replace(/\s+/g, " ").trim();
  const original = asRequest(spoken.replace(WAKE, "")) === spoken.replace(WAKE, "") ? spoken : asRequest(spoken.replace(WAKE, ""));
  // Dictated words keep her punctuation and digit script; commands match on a normalised copy.
  const withoutWake = original.replace(WAKE, "").replace(/[।?!.,;:]+$/u, "").trim();
  const text = asciiDigits(withoutWake).replace(/[,;:!?।]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!text) return { type: "help" };
  const lower = text.toLowerCase();

  // Urgent wins over everything, including dictation and negation: this path never waits for AI.
  if (has(lower, URGENT) || EMERGENCY_NUMBER.test(lower)) return { type: "urgent" };
  // Seen before the wake words are stripped: "হেই প্রহর চালু করো" names the feature itself.
  if (HANDS_FREE.test(original)) return { type: "hands_free" };

  if (PRIVATE_WORDS.test(lower) && DIARY_REFUSED.test(lower)) return { type: "unknown", text };
  const entry = diaryEntry(withoutWake);
  if (entry !== null) return entry ? { type: "write", text: stripQuotes(entry), module: "shusthota" } : { type: "open", module: "shusthota" };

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
  // Phase 1 tasks come after explicit English dictation; Bangla dictation into a named module ("বার্তায় লেখো …") stays dictation.
  // Question detection sees her own "?", which the command copy above drops.
  // Her own day, noted by meaning: activity, mood and diary words are saved (after her yes), never Barta drafts.
  const noted = noteAction(lower, withoutWake);
  if (noted) return noted;
  const dictatesToModule = WRITE_BN.some((w) => lower.includes(nf(w))) && findModule(lower) !== undefined;
  const phase1 = dictatesToModule ? null : phase1Action(lower, text, withoutWake, isQuestion(original.replace(WAKE, "").trim()));
  if (phase1) return phase1;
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
  const left = core(lower);
  const short = left && SHORT_COMMANDS.find(([pattern]) => pattern.test(left));
  if (short) return short[1];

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
  // A symptom with a place word is still her health question ("বমি হচ্ছে, হাসপাতালে যাবো"): Barta decides,
  // unless she asked where. The place word alone never outranks how she feels.
  if (found?.module === "poth" && SYMPTOM.test(lower) && !WHERE_WORDS.test(lower)) return { type: "unknown", text };
  // "রিপোর্ট বুঝতে চাই" is Bujhi's own job (explain my report), not a Barta question.
  if (found?.module === "bujhi" && /^(?:আমার\s+)?(?:বুঝতে|বুঝিয়ে|জানতে|ব্যাখ্যা)(?:\s+(?:চাই|দাও|দিন|করো))?$/u.test(found.rest)) return { type: "open", module: "bujhi" };
  // "What should I bring to the hospital?" is a question for Barta; "where is the hospital?" is a search.
  // "পথ খুলে দাও": the part itself, with nothing left to search for.
  if (found && core(found.module === "poth" ? removePothName(lower) : found.rest) === "") return { type: "open", module: found.module };
  if (found?.module === "poth" && (!isQuestion(withoutWake) || WHERE.test(lower))) {
    // Keep words like "hospital" or "clinic": Poth's own parser turns them into a type filter.
    const rest = cleanPlace(stripVerbs(removePothName(lower)));
    // "find care in Chattogram": the words go to Poth's own filter parser, which shows removable chips.
    if (rest) return { type: "search_poth", text: rest };
    return { type: "open", module: "poth" };
  }
  if (found && !WANTS_TO_KNOW.test(lower) && (has(lower, OPEN) || found.rest === "" || has(found.rest, ["please", "দয়া করে"]))) {
    return { type: "open", module: found.module };
  }
  if (has(lower, SEARCH)) {
    const rest = cleanPlace(stripVerbs(lower));
    // "search for iphone price" is not a care search: left unclear, so the page-aware router sends it to Barta.
    if (rest) return offTopicSearch(rest) ? { type: "unknown", text } : { type: "search_poth", text: rest };
  }
  // "What can I say" is a question that asks for help; a bare "help" inside a question is not.
  if (has(lower, HELP.filter((word) => word !== "help" && word !== "সাহায্য")) || (commandLike && has(lower, HELP)) || GREETING.test(lower)) return { type: "help" };
  return { type: "unknown", text };
};

/** Words spoken on these pages, or about the diary, never go to a model and are never sent for her. */
export const PRIVATE_PATHS = /^\/app\/(?:wellbeing|shusthota)(?:\/|$)/u;
export const PRIVATE_WORDS = new RegExp(DIARY, "iu");

/** A question is asked of Barta at once; on a private page, or about her diary, it stays a draft she sends herself. */
export const questionAction = (question: string, pathname: string): VoiceAction =>
  PRIVATE_PATHS.test(pathname) || PRIVATE_WORDS.test(question.normalize("NFKC"))
    ? { type: "write", text: question, module: "barta" }
    : { type: "ask_barta", text: question };

/** A question is Barta's to answer, unless the decision model places it elsewhere; "can you … for me" is not a question.
 * It goes to Barta's reviewed answers as a draft she sends herself, never to a model first. */
export const isQuestion = (raw: string) => {
  const text = asRequest(nf(raw)).trim().toLowerCase();
  return /[?？]$/u.test(text)
    || /^(?:what|how|why|when|where|which|who|is|are|can|could|should|do|does|will|may)\s/u.test(text)
    || /(?:^|\s)(?:কি|কী|কেন|কিভাবে|কীভাবে|কখন|কবে|কোথায়|কোন|কত|কিনা|উচিত)(?=\s|$|[?।])/u.test(text)
    // Banglish, as typed or heard: "ekhn ki korbo", "matha ghure keno".
    || /(?:^|\s)(?:ki|keno|kno|kivabe|kibhabe|kemne|kokhon|kothay|kon|koto|kototuku)(?=\s|$|[?])/u.test(text);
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

// ---------- Phase 1 tasks (rules first; the model only sees what these leave unknown)
const rx = (source: string) => new RegExp(nf(source), "iu");
// "করো না" refuses; "চাই না" (I don't want) is a wish and may mean "stop sharing".
const REFUSE = /(?:^|\s)(?:don'?t|do not|never)\s/iu;
const refuses = (lower: string) => REFUSE.test(lower) || (/\sনা[হ]?$/u.test(lower) && !/(?:চাই|পারি|পারছি)\sনা$/u.test(lower));
const REQUEST = String.raw`(?:অ্যাপয়েন্টমেন্ট\S*|এপয়েন্টমেন্ট\S*|appointment|সিরিয়াল\S*|serial|অনুরোধ\S*|request|ডাক্তার\S*|doctor|সেবাদাতা\S*|provider)`;
const STATUS = rx(String.raw`(?=.*(?:^|\s)${REQUEST}(?:\s|$))(?=.*(?:কনফার্ম|confirm|নিশ্চিত|উত্তর|reply|অবস্থা|status|গ্রহণ|accepted|খবর|দেখেছেন|check|news|update|আপডেট))`);
const STOP_SHARING = rx(String.raw`(?:শেয়ার|share|sharing|অনুমতি|permission|access|তথ্য দেখানো)\S*.*(?:বন্ধ|bondho|stop|revoke|ফিরিয়ে|take back|চাই না|বাতিল)|(?:stop|revoke|take back)\s.*(?:sharing|access|permission)|${REQUEST}.*(?:বাতিল|batil|cancel)|(?:cancel)\s.*${REQUEST}`
  // "ডাক্তার আর যেন আমার তথ্য না দেখে", "অনুমতি তুলে নাও": only with a record word, so a health question about the doctor stays a question.
  + String.raw`|(?=.*(?:তথ্য|রিপোর্ট|রেকর্ড|record|report|info|data|result))(?:.*না দেখ|.*not see|.*don'?t let .*see|.*(?:অনুমতি|access|permission)\S*.*(?:তুলে|সরা|remove|withdraw))`);
const SHARE_VERB = rx(String.raw`(?:^|\s)(?:share|শেয়ার|send|পাঠাও|pathao|পাঠান)`);
const SHOW_TO = rx(String.raw`(?:দেখাও|দেখাতে চাই|জানাও|let .*see).*|.*(?:ডাক্তার\S*|doctor|provider|সেবাদাতা\S*).*(?:দেখাও|দেখাতে চাই|জানাও)`);
const RECIPIENT = rx(String.raw`ডাক্তার\S*|doctor|provider|সেবাদাতা\S*`);
const RECORD_WORD = rx(String.raw`হিমোগ্লোবিন\S*|hemoglobin|(?:^|\s)hb(?:\s|$)|রিপোর্ট\S*|report|তথ্য|records?|ফল|result|মান`);
const HEMOGLOBIN = rx(String.raw`হিমোগ্লোবিন|hemoglobin|(?:^|\s)hb(?:\s|$)`);
const BOOK = rx(String.raw`অ্যাপয়েন্টমেন্ট|এপয়েন্টমেন্ট|appointment|সিরিয়াল|serial|ভিজিট|(?:^|\s)visit|চেকআপ|checkup|ডাক্তার দেখা|see (?:the|a|my) doctor|(?:^|\s)বুক(?:\s|$)|বুকিং|(?:^|\s)book|schedule`);
// A visit by meaning: the doctor plus any meet / see / visit / time verb ("ডাক্তারের সাথে দেখা করতে চাই", "doctor dekhate chai").
const DOCTOR = rx(String.raw`ডাক্তার\S*|doctor|daktar|চিকিৎসক\S*|provider|সেবাদাতা\S*`);
const MEET = rx(String.raw`দেখা কর|কথা বলতে (?:চাই|চাচ্ছি|চাইছি|চান)|talk to|speak (?:to|with)|দেখাত|দেখাব|সময় নি|সময় দ|কাছে যে|যেতে চাই|(?:^|\s)যাব|(?:^|\s)meet|(?:^|\s)see|(?:^|\s)visit|dekha|consult`);
const wantsVisit = (lower: string) => BOOK.test(lower) || (DOCTOR.test(lower) && MEET.test(lower));
const CAN_I = rx(String.raw`(?:^|\s)(?:can|could|may) i(?:\s|$)|(?:^|\s)পারি(?:\s|$)|পারবো`);
// "আমার রক্তের রিপোর্ট ডাক্তারকে দাও", "ডাক্তার যেন আমার রিপোর্ট দেখতে পারে": give it, or let them see it.
const GIVE_TO = rx(String.raw`(?:^|\s)(?:দাও|দিন|দিয়ে দাও|give|dao|din)(?:\s|$)`);
const LET_SEE = rx(String.raw`যেন.*দেখ|দেখতে পার|দেখুক|let .*see|can see`);
const CALL_VERB = rx(String.raw`(?:^|\s)(?:ফোন|কল|call|phone|ring)`);
const CALL_TARGET = rx(String.raw`হাসপাতাল\S*|ক্লিনিক\S*|hospital|clinic|প্রথম\S*|দ্বিতীয়\S*|তৃতীয়\S*|first|second|third|prothom\S*|এখানে|ওখানে|(?:^|\s)(?:এই|this|them|one)(?:\s|$)|nearest|কাছের\S*`);
const WHEN = rx(String.raw`^(?:আজ\S*|কাল\S*|আগামী\S*|পরশু|সকাল\S*|দুপুর\S*|বিকা?ে?ল\S*|সন্ধ্যা\S*|রাত\S*|(?:সোম|মঙ্গল|বুধ|বৃহস্পতি|শুক্র|শনি|রবি)বার\S*|today|tomorrow|morning|afternoon|evening|night|next|this|(?:mon|tues|wednes|thurs|fri|satur|sun)day|kal|sokale|bikale|\d+(?::\d+)?(?:am|pm)?|টায়)$`);

function phase1Action(lower: string, text: string, said: string, asked: boolean): VoiceAction | null {
  if (SIGN_IN.test(lower) && !SIGN_OUT.test(lower)) return { type: "sign_in" };
  // Before the refusal check: "I don't have an account" is a request, not a refusal.
  // "Add my seven months to my profile" is her pregnancy, not a new account: the decision model takes it from here.
  const aboutPregnancy = parsePregnancyAge(lower) !== null;
  if (!aboutPregnancy && wantsAccount(lower)) return { type: "create_account", ...introduce(said) };
  // Closest meaning: the account word alone ("একাউন্ট", "account please") most likely asks for one. Safe, because
  // sign-up first asks her name and nothing is created before her final yes.
  if (!asked && !aboutPregnancy && ACCOUNT.test(lower) && !NOT_SIGN_UP.test(lower) && !OWN_ACCOUNT.test(lower)) return { type: "create_account" };
  // Before the refusal check: "don't let the doctor see my records" asks to stop sharing.
  // "শেয়ার বন্ধ করো না" (don't stop sharing) is still a refusal.
  if (STOP_SHARING.test(lower) && !asked && (!refuses(lower) || /don'?t let|do not let/iu.test(lower))) return { type: "stop_sharing" };
  if (refuses(lower)) return null;
  if (STATUS.test(lower) && !BOOK_ACTION.test(lower)) return { type: "request_status" };
  // "পরের চেকআপ কবে": she asks when her visit is, not to book one.
  if (NEXT_VISIT.test(lower) && !BOOK_ACTION.test(lower)) return { type: "request_status" };
  // "Can I meet my doctor next week?" is a request; "how much does seeing a doctor cost?" stays a question.
  if (asked && CAN_I.test(lower) && wantsVisit(lower)) return { type: "book_visit", when: whenWords(said) };
  const reading = readingAsked(lower, text);
  if (reading) return reading;
  if (asked) return null;
  const measurement = parseMeasurement(text);
  if (measurement) return { type: "save_measurement", measurement };
  if (CALL_VERB.test(lower) && CALL_TARGET.test(lower)) return { type: "call_place", index: callIndex(lower) };
  if (RECORD_WORD.test(lower) && (SHARE_VERB.test(lower) || (RECIPIENT.test(lower) && (SHOW_TO.test(lower) || GIVE_TO.test(lower) || LET_SEE.test(lower)))))
    return { type: "share_record", record: HEMOGLOBIN.test(lower) ? "hemoglobin" : null };
  if (wantsVisit(lower)) return { type: "book_visit", when: whenWords(said) };
  return null;
}
const HANDS_FREE = /(?:(?:হেই|hey)\s*(?:প্রহর|prohor)|হ্যান্ডস\s?ফ্রি|hands[\s-]?free)\s*(?:চালু|on(?![a-z])|enable)|(?:turn on|enable|switch on)\s+(?:hey prohor|hands[\s-]?free)|সবসময় শুনে থাক|always listen/iu;
// An account request by meaning, not by exact words: the account word plus any form of a "make / open / want /
// need / new" verb (word roots, so every ending counts: কর, করো, করেন, করে দিন; Banglish too), or "I have no account".
const ACCOUNT = rx(String.raw`অ্যাকাউন্ট|একাউন্ট|এ্যাকাউন্ট|এক্যাউন্ট|account|প্রোফাইল|profile`);
const CREATE_ACCOUNT = rx(String.raw`(?:^|\s)(?:কর|বানা|বানি|খুল|খোল|তৈরি|চাই|নতুন|লাগ|দরকার|create|make|open|new|need|set ?up|banao|banai|khul|khol|kor|chai|lagbe|dorkar)`);
const NO_ACCOUNT = rx(String.raw`(?:^|\s)(?:নেই|নাই|nei|nai)(?:\s|$)|don'?t have|do not have|haven'?t got|no account`);
const SIGN_UP = rx(String.raw`sign ?up|সাইন ?আপ|register|রেজিস্টার|রেজিস্ট্রেশন|নিবন্ধন`);
const SIGN_IN = rx(String.raw`log ?in|sign ?in|লগ ?ইন|সাইন ?ইন|(?:অ্যাকাউন্ট|একাউন্ট|account)\S*\s+(?:ঢুক|প্রবেশ|enter)`);
const SIGN_OUT = rx(String.raw`log ?out|sign ?out|লগ ?আউট|সাইন ?আউট|(?:^|\s)(?:how|কিভাবে|কীভাবে)(?:\s|$)`);
// "আমার ওজন কত", "show my hemoglobin": her own saved value. "কত হওয়া উচিত", "how can I increase it" stay Barta's.
const OWN = rx(String.raw`(?:^|\s)(?:আমার|my|amar)(?:\s|$)`);
const READING_KINDS: [ParsedMeasurement["kind"], RegExp][] = [
  ["blood_pressure", rx(String.raw`(?:^|\s)(?:bp|blood pressure|pressure|প্রেশার|প্রেসার|রক্তচাপ|বিপি)`)],
  ["hemoglobin", rx(String.raw`(?:^|\s)(?:hb|hemoglobin|haemoglobin|হিমোগ্লোবিন)`)],
  ["weight", rx(String.raw`(?:^|\s)(?:weight|ojon|ওজন)`)],
];
const READ_VALUE = rx(String.raw`(?:^|\s)(?:কত|koto|কেমন|দেখাও|দেখো|দেখান|বলো|what|show|tell|check|how much)(?:\s|$)`);
const ADVICE = rx(String.raw`উচিত|should|normal|স্বাভাবিক|বাড়|কমা|increase|decrease|raise|lower|কেন|why|how (?:can|do|to)|কিভাবে|কীভাবে|(?:^|\s)(?:কম|বেশি|high|low)(?:\s|$)`);
function readingAsked(lower: string, text: string): VoiceAction | null {
  if (!OWN.test(lower) || !READ_VALUE.test(lower) || ADVICE.test(lower) || parseMeasurement(text)) return null;
  const kind = READING_KINDS.find(([, re]) => re.test(lower))?.[0];
  return kind ? { type: "read_record", kind } : null;
}
// Signing in or out, deleting or leaving an existing account is never sign-up.
const NOT_SIGN_UP = rx(String.raw`sign ?in|log ?in|লগ ?ইন|সাইন ?ইন|ঢুক|sign ?out|log ?out|লগ ?আউট|বের কর|ডিলিট|মুছ|delete|remove|বন্ধ|close`);
// Her existing account or its details: never read as "make me one".
const OWN_ACCOUNT = rx(String.raw`(?:^|\s)(?:আমার|my|amar)\s+(?:অ্যাকাউন্ট|একাউন্ট|account|প্রোফাইল|profile)|সেটিং|setting|তথ্য|details|info|পাসওয়ার্ড|password|ইমেইল|email`);
const wantsAccount = (lower: string) => !NOT_SIGN_UP.test(lower)
  && (SIGN_UP.test(lower) || (ACCOUNT.test(lower) && (CREATE_ACCOUNT.test(lower) || NO_ACCOUNT.test(lower))));
// "book a visit and check status" is a booking, not a status question.
const BOOK_ACTION = rx(String.raw`(?:বুক করো|book (?:me|a|an)|নাও|নিন|দিয়ে দাও|লাগবে)`);
const NEXT_VISIT = rx(String.raw`(?:চেকআপ|ভিজিট|অ্যাপয়েন্টমেন্ট|এপয়েন্টমেন্ট|checkup|visit|appointment)\S*\s+(?:কবে|কখন|when)|(?:কবে|কখন|when)\s+.*(?:চেকআপ|ভিজিট|checkup|visit)`);

function callIndex(lower: string): number | null {
  if (/(?:প্রথম|first|prothom|nearest|কাছের)/iu.test(lower)) return 1;
  if (/(?:দ্বিতীয়|second)/iu.test(nf(lower))) return 2;
  if (/(?:তৃতীয়|third)/iu.test(nf(lower))) return 3;
  return null;
}

/** "আগামী মঙ্গলবার সকালে", "tomorrow morning": her own day and time words, in her order, or null. */
export function whenWords(said: string): string | null {
  const words = nf(said).split(/\s+/u).filter((word) => WHEN.test(asciiDigits(word).toLowerCase()));
  return words.length ? words.join(" ") : null;
}

// Finding care by meaning: "where" plus a place or a care need goes to the care directory, not to Barta.
const WHERE = /কোথায়|কোথা|কাছে|কাছাকাছি|নিকটে|where|near|nearby|nearest|kothay|kache/iu;
const CARE_NEED = /ডেলিভারি|প্রসব|delivery|give birth|আল্ট্রাসাউন্ড|ultrasound|টিকা|vaccin|চেকআপ|checkup|scan|পরীক্ষা কর/iu;

/**
 * What she asked for, in the order the voice panel decides it: a command by meaning first; then a place or care
 * need with "where" (or not asked as a question) opens the care directory; any other question goes to Barta.
 */
/** "restaurant in Dhaka", "iphone price": words left after Poth's place, type and need are not about care. */
function offTopicSearch(text: string) {
  const intent = parsePothIntent(text, true);
  return !intent.filters.kind && !intent.needs.length && intent.filters.q !== "" && !inScope(intent.filters.q);
}

// The parts' own names, not words like "report" or "hospital" that also open them. বুঝি ("I understand") and
// পথ ("way") are everyday words, so they count only with a go / ask / tell word.
const MODULE_NAMES: Record<ModuleId, string[]> = {
  home: ["home", "overview", "হোম", "সংক্ষিপ্ত বিবরণ"],
  adapt: ["adapt", "অ্যাডাপ্ট", "এডাপ্ট"], barta: ["barta", "bartha", "বার্তা"],
  shonket: ["shonket", "sanket", "shanket", "sonket", "songket", "সংকেত"], jibonrekha: ["jibonrekha", "jibon rekha", "জীবনরেখা", "জীবন রেখা"],
  bujhi: ["bujhi", "buji", "বুঝি"], shusthota: ["shusthota", "susthota", "sustota", "সুস্থতা", "সুস্থ তা", "সুস্থ থা"], poth: ["poth", "পথ"], bondhon: ["bondhon", "bandhan", "বন্ধন"],
};
const EVERYDAY_NAMES = new Set(["বুঝি", "পথ"]);
const ADDRESS = ["go to", "go", "ask", "tell", "open", "jao", "bolo", "jiggesh koro", "যাও", "বলো", "বল", "বলে", "বলেন", "বলুন", "বলে দাও", "জিজ্ঞেস করো", "জিজ্ঞাসা করো", "জিজ্ঞেস", "খোলো", "খুলুন"];
const ROUTING = new Set([...ADDRESS.flatMap((word) => word.split(" ")), "and", "then", "me", "to", "in", "please", "te", "e", "ke", "giye",
  "করো", "আর", "এবং", "তারপর", "গিয়ে", "দয়া"]);

/**
 * "সুস্থতাকে বলো আমি হাঁটতে পারবো কিনা", "go to Bujhi and share my hemoglobin": the module's own feature runs; a
 * question no module can do is asked of Barta. Null when no module is addressed or nothing follows its name.
 */
export function moduleRequest(said: string): VoiceAction | null {
  const text = asciiDigits(nf(said).replace(WAKE, "")).replace(/[,;:!।]+/gu, " ").replace(/\s+/g, " ").trim();
  const lower = text.toLowerCase();
  if (!text || NEGATION.test(lower)) return null;
  const addressed = has(lower, ADDRESS);
  for (const [module, names] of Object.entries(MODULE_NAMES) as [ModuleId, string[]][]) {
    for (const name of names) {
      const re = aliasPattern(name);
      const at = lower.search(re);
      if (at < 0 || (!addressed && (at > 0 || EVERYDAY_NAMES.has(name)))) continue;
      const words = text.replace(re, " ").trim().split(/\s+/u);
      while (words.length && ROUTING.has(words[0].toLowerCase())) words.shift();
      const rest = words.join(" ").replace(/[?？]$/u, "").trim();
      if (!rest || core(rest.toLowerCase()) === "") return null; // only an open command around the name
      // "সুস্থতা ও ডায়েরি খোলো": the rest is the label's own tail plus an open verb, not a request.
      if (rest.split(/\s+/u).every((word) => /^(?:ও|খোলো|খুলুন|খোল|যাও|দেখাও|ডায়েরি|পেজে|পেজ|সহায়ক|সহায়তা)$/u.test(word))) return null;
      const action = routeSpoken(rest, "/");
      // Diary words still make a private draft (questionAction); anything else unclear is her question for Barta.
      return action.type === "unknown" || (action.type === "open" && action.module === module) ? questionAction(rest, "/") : action;
    }
  }
  return null;
}

export function routeSpoken(said: string, pathname: string): VoiceAction {
  const action = parseVoiceCommand(said);
  if (action.type !== "unknown") return action;
  const asked = isQuestion(said);
  const place = parsePothIntent(said).filters;
  // PROHOR Voice never answers or judges a question itself: anything that is not a care search goes to Barta.
  if ((place.district || place.kind) && (!asked || WHERE.test(said)) && !(SYMPTOM.test(said) && !WHERE.test(said))) return offTopicSearch(said) ? questionAction(said, pathname) : { type: "search_poth", text: said };
  if (WHERE.test(said) && CARE_NEED.test(said)) return { type: "search_poth", text: said };
  if (asked || (has(nf(said).toLowerCase(), SEARCH) && offTopicSearch(said))) return questionAction(said, pathname);
  return action;
}

/**
 * The rules only decide exact commands. A question, an untargeted "write this", a hospital named in passing or a long
 * sentence that merely mentions a page is the decision model's to place; the rules' guess is used when it cannot answer.
 */
export function needsDecision(action: VoiceAction, said: string): boolean {
  if (action.type === "unknown" || action.type === "ask_barta") return true;
  if (action.type === "write") return action.module === undefined || (action.module === "barta" && findModule(nf(said).toLowerCase())?.module !== "barta");
  if (action.type === "search_poth") return !WHERE.test(said) && !has(nf(said).toLowerCase(), SEARCH) && !LOOKING.test(nf(said));
  if (action.type === "open") return nf(said).replace(WAKE, "").trim().split(/\s+/u).length > 5;
  return false;
}
const LOOKING = new RegExp(nf(String.raw`খুঁজ|খোঁজ|দেখা|চাই|লাগবে|দরকার|find|show|need|want|khuj|dekha|chai|lagbe`), "iu");

const INSTANT = new Set<VoiceAction["type"]>(["urgent", "open", "back", "stop", "repeat", "slower", "read_aloud", "text_size", "help", "quiet_mode", "calm", "family_plan", "sign_in", "hands_free", "read_record", "request_status"]);
/** A complete command that saves and sends nothing: it runs from the live words, without waiting for Whisper. */
export const instantCommand = (said: string) => said.trim() !== "" && INSTANT.has(parseVoiceCommand(said).type) && moduleRequest(said) === null;

/**
 * "নড়াচড়া কমাও" tells PROHOR to reduce screen motion; Barta's danger rules read the same words as a baby moving less.
 * Only the order itself is dropped before those rules run, and never when she mentions the baby or her belly.
 */
export const withoutMotionCommand = (said: string) => {
  const text = nf(said);
  return new RegExp(nf("বাচ্চা|বাবু|শিশু|সন্তান|পেট|baby|bacch|bach"), "iu").test(text) ? said
    : text.replace(new RegExp(nf(String.raw`(?:^|\s)নড়াচড়া (?:কমাও|কমিয়ে দাও)(?=\s|[।,.!]|$)`), "giu"), " ");
};
