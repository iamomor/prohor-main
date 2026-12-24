// Adapt A1 "Set up by talking": her own sentence becomes a proposed settings patch, rules only.
// Nothing is applied here; each change is previewed and she accepts it. A request that is negated
// ("no read aloud") proposes nothing for that setting. Conditions are never inferred or stored.
import type { ProhorAccessPreferences } from "@/lib/access-preferences";

export type Words = { en: string; bn: string };
export type AccessChange = { [K in keyof ProhorAccessPreferences]-?: { key: K; value: Exclude<ProhorAccessPreferences[K], undefined>; label: Words } }[keyof ProhorAccessPreferences];

type Rule = { match: RegExp; change: (current: ProhorAccessPreferences) => AccessChange | null };
const larger = (scale: ProhorAccessPreferences["textScale"]) => (scale === "default" ? "large" : scale === "large" ? "extra-large" : "huge") as ProhorAccessPreferences["textScale"];
const rules: Rule[] = [
  { match: /(bigger|larger|big) (text|letters|font)|text (bigger|larger)|can'?t read small|small (text|letters)|লেখা বড়|বড় লেখা|বড় করে|ছোট লেখা|অক্ষর বড়|lekha boro/iu,
    change: (c) => c.textScale === "huge" ? null : { key: "textScale", value: larger(c.textScale), label: { en: "Larger text", bn: "বড় লেখা" } } },
  { match: /read (it |them |things )?(aloud|out|to me)|listen|পড়ে শোনা|শুনতে চাই|শোনালে|শুনে বুঝি|pore shona/iu,
    change: (c) => c.readAloud === true ? null : { key: "readAloud", value: true, label: { en: "Show Listen buttons", bn: "শুনুন বোতাম দেখান" } } },
  { match: /less (motion|movement|animation)|no animation|reduce motion|stop moving|motion sick|নড়াচড়া কম|নড়াচড়া বন্ধ|অ্যানিমেশন|মাথা ঘোরে/iu,
    change: (c) => c.reducedMotion ? null : { key: "reducedMotion", value: true, label: { en: "Less motion", bn: "নড়াচড়া কম" } } },
  { match: /(more|high|higher) contrast|hard to see|can'?t see (it )?(well|clearly)|darker colou?rs|স্পষ্ট রং|গাঢ় রং|কন্ট্রাস্ট|দেখতে কষ্ট|ঝাপসা/iu,
    change: (c) => c.highContrast === true ? null : { key: "highContrast", value: true, label: { en: "Higher contrast", bn: "বেশি কন্ট্রাস্ট" } } },
  { match: /quiet|no sound|silent|don'?t speak|শান্ত মোড|চুপচাপ|শব্দ ছাড়া|আওয়াজ বন্ধ/iu,
    change: (c) => c.quietMode ? null : { key: "quietMode", value: true, label: { en: "Quiet mode", bn: "শান্ত মোড" } } },
  { match: /pictures?|symbols?|icons?|can'?t (read|write) (much|well)|read little|ছবি|প্রতীক|(?<!লেখা )পড়তে পারি না|লিখতে পারি না/iu,
    change: (c) => c.communication === "aac" ? null : { key: "communication", value: "aac", label: { en: "Talking board", bn: "কথা বলার বোর্ড" } } },
  { match: /simple (words|language|text)|easy (words|read|reading)|plain language|সহজ ভাষা|সহজ কথা|সহজ করে/iu,
    change: (c) => c.simplifiedContent ? null : { key: "simplifiedContent", value: true, label: { en: "Simpler wording", bn: "সহজ ভাষা" } } },
  { match: /more space|spacious|less crowded|too crowded|ফাঁকা|জায়গা বেশি|ভিড় কম/iu,
    change: (c) => c.layoutDensity === "spacious" ? null : { key: "layoutDensity", value: "spacious", label: { en: "More space between items", bn: "জিনিসের মাঝে বেশি জায়গা" } } },
  { match: /fewer distractions|less clutter|focus(ed)? view|মনোযোগ|কম জিনিস/iu,
    change: (c) => c.focusedView ? null : { key: "focusedView", value: true, label: { en: "Focused view", bn: "মনোযোগী দৃশ্য" } } },
  { match: /in bangla|bangla please|বাংলায়|বাংলা ভাষায়/iu,
    change: (c) => c.language === "bn" ? null : { key: "language", value: "bn", label: { en: "Bangla", bn: "বাংলা" } } },
  { match: /in english|english please|ইংরেজিতে|ইংলিশে/iu,
    change: (c) => c.language === "en" ? null : { key: "language", value: "en", label: { en: "English", bn: "ইংরেজি" } } },
];
const NEGATED = /(?:^|\s)(?:no|not|don'?t|never|without)\s+$|(?:না|নয়)\s*$/iu;

/** Split into clauses so "bigger text and no read aloud" keeps the negation with its own clause. */
export function proposeAccessPatch(raw: string, current: ProhorAccessPreferences): AccessChange[] {
  const text = raw.normalize("NFKC").slice(0, 400);
  const clauses = text.split(/[,;।.!?]|\s(?:and|but|also|আর|এবং|কিন্তু|ও)\s/iu);
  const out = new Map<string, AccessChange>();
  for (const clause of clauses) {
    for (const rule of rules) {
      const found = rule.match.exec(clause);
      if (!found) continue;
      const before = clause.slice(0, found.index);
      const after = clause.slice(found.index + found[0].length);
      // "no read aloud", "read aloud না", "don't want pictures": not a request.
      if (NEGATED.test(before) || /^\s*(?:না|নয়|চাই না)(?:\s|$)/u.test(after) || /don'?t want|do not want|চাই না/iu.test(clause)) continue;
      const change = rule.change(current);
      if (change && !out.has(change.key)) out.set(change.key, change);
    }
  }
  return [...out.values()];
}
