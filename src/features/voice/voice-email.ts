// An email address said aloud. Recognisers often return it in Bangla script ("মর্জিনা এক জিমেই ডট কম"), so this
// reads "at"/"dot"/mail words in both scripts, spelled letters, and turns a Bangla name into English letters as a
// best guess. The guess is always spelled back for her yes before anything is created. Pure, no dependencies.
import { asciiDigits } from "./voice-numbers";

const WORDS: Record<string, string> = {
  "জিমেইল": "gmail", "জিমেল": "gmail", "জিমেই": "gmail", "জিমেইলে": "gmail", "ইয়াহু": "yahoo", "হটমেইল": "hotmail",
  "আউটলুক": "outlook", "ডট": "dot", "কম": "com", "নেট": "net", "অর্গ": "org", "আন্ডারস্কোর": "underscore",
  "ড্যাশ": "dash", "হাইফেন": "dash", "hyphen": "dash",
};
const AT = new Set(["at", "এট", "অ্যাট", "এ্যাট", "এক", "আট"]);
const LETTERS: Record<string, string> = {
  "এ": "a", "বি": "b", "সি": "c", "ডি": "d", "ই": "e", "এফ": "f", "জি": "g", "এইচ": "h", "আই": "i", "জে": "j", "কে": "k",
  "এল": "l", "এম": "m", "এন": "n", "ও": "o", "পি": "p", "কিউ": "q", "আর": "r", "এস": "s", "টি": "t", "ইউ": "u", "ভি": "v",
  "ডাবলিউ": "w", "ডাব্লিউ": "w", "এক্স": "x", "ওয়াই": "y", "জেড": "z", "জেট": "z",
};
const SYMBOL: Record<string, string> = { dot: ".", underscore: "_", dash: "-" };
const LATIN = /^[a-z0-9.@_-]+$/u;

/** One clear address, or null (then PROHOR asks again; it never guesses without a read-back). */
export function spokenEmail(reply: string): string | null {
  const text = asciiDigits(reply.normalize("NFKC")).toLowerCase()
    .replace(/জি\s+মেই?ল/gu, "gmail").replace(/(?:অ্যাট|এট)\s+দ্য\s+রেট|at the rate/gu, "at").replace(/[।,?!]+/gu, " ").trim();
  if (!text) return null;
  if (/^\S+@\S+$/u.test(text.replace(/\s+/gu, ""))) return valid(text.replace(/\s+/gu, "").replace(/\.$/u, ""));
  const tokens = text.split(/\s+/u).map((token) => WORDS[token] ?? token);
  // "at" is the last at-word followed by a mail domain word in English letters.
  let at = -1;
  tokens.forEach((token, i) => { if (AT.has(token) && i > 0 && LATIN.test(tokens[i + 1] ?? "")) at = i; });
  if (at < 0) return null;
  const local = tokens.slice(0, at);
  const spelling = local.every((token) => token in LETTERS || /^[a-z0-9]$/u.test(token) || token in SYMBOL || /^\d+$/u.test(token));
  const name = local.map((token) => SYMBOL[token] ?? (spelling ? LETTERS[token] ?? token : LATIN.test(token) ? token : transliterate(token))).join("");
  const domain = tokens.slice(at + 1).map((token) => SYMBOL[token] ?? token).join("").replace(/\.$/u, "");
  return valid(`${name}@${domain}`);
}

const valid = (email: string) =>
  /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/u.test(email) && email.length <= 254 ? email : null;

/** "morjina@gmail.com" → "m o r j i n a, at gmail dot com": read back so she can hear every letter. */
export function spelled(email: string): string {
  const [name, domain = ""] = email.split("@");
  const say = (ch: string) => ch === "." ? "dot" : ch === "_" ? "underscore" : ch === "-" ? "dash" : ch;
  return `${[...name].map(say).join(" ")}, at ${domain.split(".").join(" dot ")}`;
}

const VOWEL_SIGN: Record<string, string> = { "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri", "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ou" };
const VOWEL: Record<string, string> = { "অ": "o", "আ": "a", "ই": "i", "ঈ": "i", "উ": "u", "ঊ": "u", "ঋ": "ri", "এ": "e", "ঐ": "oi", "ও": "o", "ঔ": "ou" };
const CONSONANT: Record<string, string> = {
  "ক": "k", "খ": "kh", "গ": "g", "ঘ": "gh", "ঙ": "ng", "চ": "ch", "ছ": "chh", "জ": "j", "ঝ": "jh", "ঞ": "n", "ট": "t", "ঠ": "th",
  "ড": "d", "ঢ": "dh", "ণ": "n", "ত": "t", "থ": "th", "দ": "d", "ধ": "dh", "ন": "n", "প": "p", "ফ": "f", "ব": "b", "ভ": "bh",
  "ম": "m", "য": "j", "র": "r", "ল": "l", "শ": "sh", "ষ": "sh", "স": "s", "হ": "h", "ড়": "r", "ঢ়": "rh", "য়": "y", "ৎ": "t",
};

/**
 * "মর্জিনা" → "morjina": a phonetic best guess. shortcut: only the first consonant gets the inherent "o" before
 * another consonant; good for most names, and the spelled read-back catches the rest.
 */
export function transliterate(word: string): string {
  const chars = [...word.normalize("NFC")];
  let out = "";
  let seenConsonant = false;
  chars.forEach((ch, i) => {
    if (ch in VOWEL) { out += VOWEL[ch]; return; }
    if (ch in VOWEL_SIGN) { out += VOWEL_SIGN[ch]; return; }
    if (ch === "ং") { out += "ng"; return; }
    if (ch === "ঃ") { out += "h"; return; }
    if (!(ch in CONSONANT)) return; // hasanta, chandrabindu and anything else add no letter
    out += CONSONANT[ch];
    const next = chars[i + 1];
    if (!seenConsonant && next && next in CONSONANT) out += "o";
    seenConsonant = true;
  });
  return out;
}

// Words that end her name or start the next part of the sentence.
const BREAK = /(?:^|\s)(?:আমার|ইমেইল|ইমেল|ই-মেইল|জিমেইল|email|e-mail|gmail|and|আর|এবং|my|amar|is|হলো|হল|হচ্ছে)(?=\s|$)/iu;
const NAME_LEAD = /(?:^|\s)(?:আমার নাম|নাম|my name is|my name's|i am|i'm|amar nam|nam)\s+/iu;
const EMAIL_LIKE = /\S+@\S+|(?:^|\s)(?:at|@|অ্যাট|এট)\s+\S*(?:gmail|yahoo|outlook|hotmail|জিমেইল|\.)/iu;

/** "আমার নাম মর্জিনা, আমার mordina@gmail.com": her name and email from one sentence; either may be missing. */
export function introduce(said: string): { name?: string; email?: string } {
  const text = said.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const out: { name?: string; email?: string } = {};
  for (const part of text.split(/[,،;।]|\s(?=(?:আমার|ইমেইল|ইমেল|email|my|and|আর|এবং)\s)/iu)) {
    if (out.email) break;
    const words = part.trim().split(" ");
    // The email is the longest tail of a part that reads as one ("আমার ইমেইল rina at gmail dot com" → its tail).
    for (let i = 0; i < words.length && !out.email; i += 1) {
      if (BREAK.test(` ${words[i]} `)) continue; // "ইমেইল", "my", "is" are not part of the address
      const tail = words.slice(i).join(" ");
      if (EMAIL_LIKE.test(tail)) out.email = spokenEmail(tail) ?? undefined;
    }
  }
  const lead = text.match(NAME_LEAD);
  if (lead && lead.index !== undefined) {
    const after = text.slice(lead.index + lead[0].length).split(/[,،;।]/u)[0];
    const stop = after.search(BREAK);
    const name = (stop >= 0 ? after.slice(0, stop) : after).replace(/\S+@\S+/u, "").trim().split(" ").slice(0, 4).join(" ").replace(/[.?!]+$/u, "");
    if (name && !EMAIL_LIKE.test(name)) out.name = name;
  }
  return out;
}
