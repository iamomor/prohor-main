// "What can I get from PROHOR?": answered from the feature catalog, never from a model, so voice never
// claims something PROHOR cannot do. Pure: no fetch, no React.
import { featureCatalog, moduleSummaries, type ModuleId } from "../product/feature-catalog";
import { digits } from "../bondhon/bondhon-view";
import { parseSpokenNumber } from "./voice-numbers";

type Words = { en: string; bn: string };
const nf = (s: string) => s.normalize("NFKC").toLowerCase();

/** Spoken order: learn, safety, her records, then sharing and settings. */
const ORDER: ModuleId[] = ["barta", "shonket", "jibonrekha", "bujhi", "shusthota", "poth", "bondhon", "adapt"];

// Proper names only: "report" or "hospital" in a question is a health question, not a question about a module.
const NAMES: Record<ModuleId, string[]> = {
  barta: ["barta", "বার্তা"], shonket: ["shonket", "sanket", "সংকেত"], jibonrekha: ["jibonrekha", "jibon rekha", "জীবনরেখা", "জীবন রেখা"],
  bujhi: ["bujhi", "বুঝি"], shusthota: ["shusthota", "susthota", "সুস্থতা"], poth: ["poth", "পথ"],
  bondhon: ["bondhon", "bandhan", "বন্ধন"], adapt: ["adapt", "অ্যাডাপ্ট", "এডাপ্ট"],
};
// What she may call a module when choosing from the list.
const CHOICE_WORDS: Partial<Record<ModuleId, string[]>> = {
  bujhi: ["রিপোর্ট", "report"], poth: ["হাসপাতাল", "hospital", "clinic", "ক্লিনিক"], shusthota: ["ডায়েরি", "diary"],
  shonket: ["লক্ষণ", "warning", "safety"], bondhon: ["শেয়ার", "share", "family", "পরিবার"], jibonrekha: ["রেকর্ড", "record"],
  barta: ["প্রশ্ন", "question"], adapt: ["সেটিংস", "settings"],
};
const named = (text: string, words: string[]) => words.some((word) => new RegExp(`(?:^|\\s)${nf(word)}\\S{0,3}(?=\\s|$)`, "u").test(text));

const PLATFORM = [
  /(?:কি|কী)\s*(?:কি|কী)?\s*(?:ধরনের\s*)?(?:সাহায্য|সেবা|সুবিধা|ফিচার)\s*(?:পেতে|পাব|পাবো|পাওয়া|আছে)/u,
  /(?:^|\s)(?:প্রহর|এই অ্যাপ|এই প্ল্যাটফর্ম)\S{0,2}\s+(?:আসলে\s+)?(?:কি|কী)(?:\s|$)/u,
  /(?:^|\s)(?:প্রহর|এখানে|এই অ্যাপে)\S{0,2}\s+(?:কি|কী)\s*(?:কি|কী)?\s*(?:আছে|করা যায়|পাওয়া যায়)/u,
  /what (?:can|could) i (?:get|find|use)/u,
  /what (?:help|services?|features?) (?:can i get|are there|do you (?:have|offer)|does (?:prohor|it) (?:have|offer))/u,
  /what (?:services?|features?) (?:are|is) (?:there|available)/u,
  /what (?:is|'s) (?:prohor|this (?:app|platform|site))/u,
  /what (?:does|can) (?:prohor|this (?:app|platform|site)) (?:do|offer)/u,
];
const ABOUT_MODULE = [/^(?:\S+\s){0,1}(?:কি|কী)(?:\s*(?:করে|কাজ করে|দিয়ে কী হয়|জিনিস))?$/u, /^(?:what (?:is|does)|tell me about)\b/u];

// By meaning: PROHOR or "you" + a question word + what it offers, in any order and phrasing.
// The offer words are about the platform, so "what can I eat for iron" stays a health question for Barta.
const SELF = /(?:^|\s)(?:প্রহর\S*|এই অ্যাপ\S*|অ্যাপ\S*|এই প্ল্যাটফর্ম\S*|প্ল্যাটফর্ম\S*|ওয়েবসাইট\S*|এখানে|তুমি|তোমরা|তোমার|আপনারা|prohor|this (?:app|website|site|platform)|app|website|you|ei app\S*|tumi|tomra)(?=\s|$)/u;
const ASK = /(?:^|\s)(?:কি|কী|কিভাবে|কীভাবে|কেমন|কোন|what|how|which|tell me|ki|kivabe|kemon)(?=\s|$)/u;
const OFFER = /সাহায্য|সেবা|সুবিধা|ফিচার|করা যায়|কী কী|কি কি|কাজ কর|help|offer|service|feature|do for|can (?:you|it|prohor) do|about|ki ki|(?:what|how) (?:is|'s)/u;
const SHORT_ASK = /^(?:prohor|প্রহর)\s+(?:ki|কি|কী)$/u;

/** A question about PROHOR itself, or about one module by name; null for anything else. */
export function aboutQuestion(said: string): { module: ModuleId | null } | null {
  const text = nf(said).replace(/[?？।!.,]+/gu, " ").replace(/\s+/gu, " ").trim();
  if (PLATFORM.some((pattern) => pattern.test(text))) return { module: null };
  if (SHORT_ASK.test(text) || (SELF.test(text) && ASK.test(text) && OFFER.test(text))) return { module: null };
  const found = ORDER.find((id) => named(text, NAMES[id]));
  if (!found) return null;
  const rest = NAMES[found].reduce((t, name) => t.replace(new RegExp(`${nf(name)}\\S{0,3}`, "u"), "").trim(), text);
  if (ABOUT_MODULE[0].test(rest) || (ABOUT_MODULE[1].test(text) && /(?:do|is|about)/u.test(text))) return { module: found };
  return null;
}

const join = (items: string[]) => items.join("; ");

/** The spoken list of modules, numbered, with what is already set up for her when signed in. */
export function aboutSummary(opts: { signedIn: boolean; mine?: { pregnancies: number; activeRequests: number } }): { say: Words; choices: Words[]; order: ModuleId[] } {
  const choices = ORDER.map((id, i) => {
    const m = moduleSummaries[id];
    return { en: `${i + 1}. ${m.name.en}: ${m.purpose.en}`, bn: `${digits(i + 1, "bn")}. ${m.name.bn}: ${m.purpose.bn}` };
  });
  const intro = { en: `PROHOR has ${ORDER.length} parts.`, bn: `প্রহরে ${digits(ORDER.length, "bn")}টি অংশ আছে।` };
  let mine: Words = { en: "", bn: "" };
  if (opts.signedIn && opts.mine) {
    const { pregnancies, activeRequests } = opts.mine;
    mine = {
      en: ` For you now: ${pregnancies} pregnancy record${pregnancies === 1 ? "" : "s"}, ${activeRequests} open request${activeRequests === 1 ? "" : "s"}.`,
      bn: ` আপনার এখন: ${digits(pregnancies, "bn")}টি গর্ভকালের রেকর্ড, ${digits(activeRequests, "bn")}টি খোলা অনুরোধ।`,
    };
  } else if (!opts.signedIn) {
    const needs = ORDER.filter((id) => moduleSummaries[id].account).map((id) => moduleSummaries[id]);
    mine = {
      en: ` ${needs.map((m) => m.name.en).join(", ")} need an account; say "create account" to make one.`,
      bn: ` ${needs.map((m) => m.name.bn).join(", ")}-এর জন্য অ্যাকাউন্ট লাগে; বানাতে বলুন "অ্যাকাউন্ট খোলো"।`,
    };
  }
  const ask = { en: " Which one should I explain? Say its number or name.", bn: " কোনটা বিস্তারিত বলব? নম্বর বা নাম বলুন।" };
  return {
    say: {
      en: `${intro.en} ${join(choices.map((c) => c.en))}.${mine.en}${ask.en}`,
      bn: `${intro.bn} ${join(choices.map((c) => c.bn))}।${mine.bn}${ask.bn}`,
    },
    choices, order: ORDER,
  };
}

/** One module's features from the catalog: what works now, what is limited, what is coming. */
export function aboutModule(id: ModuleId, signedIn: boolean): Words {
  const m = moduleSummaries[id];
  const by = (status: "available" | "limited" | "coming", lang: "en" | "bn") =>
    featureCatalog[id].features.filter((f) => f.status === status).map((f) => f[lang]);
  const part = (lang: "en" | "bn") => {
    const [now, limited, coming] = [by("available", lang), by("limited", lang), by("coming", lang)];
    const label = lang === "en" ? { now: "Works now", limited: "Limited", coming: "Coming soon" } : { now: "এখন চালু", limited: "সীমিত", coming: "শীঘ্রই আসছে" };
    const end = lang === "bn" ? "।" : ".";
    return [now.length ? `${label.now}: ${join(now)}${end}` : "", limited.length ? `${label.limited}: ${join(limited)}${end}` : "",
      coming.length ? `${label.coming}: ${join(coming)}${end}` : ""].filter(Boolean).join(" ");
  };
  const account = m.account && !signedIn ? { en: " This part needs an account.", bn: " এই অংশের জন্য অ্যাকাউন্ট লাগে।" } : { en: "", bn: "" };
  return {
    en: `${m.name.en} is for ${m.purpose.en}. ${part("en")}${account.en} Say "open ${m.name.en}" to go there.`,
    bn: `${m.name.bn}: ${m.purpose.bn}। ${part("bn")}${account.bn} যেতে বলুন "${m.name.bn} খোলো"।`,
  };
}

/** Her choice from the spoken list: a number, an ordinal or a name; null when it is not a choice. */
export function pickModule(reply: string, order: ModuleId[]): ModuleId | null {
  const text = nf(reply).replace(/[?।!.,]+/gu, " ").replace(/\s+/gu, " ").trim();
  const ordinals: [RegExp, number][] = [[/প্রথম|first/u, 1], [/দ্বিতীয়|second/u, 2], [/তৃতীয়|third/u, 3], [/চতুর্থ|fourth/u, 4],
    [/পঞ্চম|fifth/u, 5], [/ষষ্ঠ|sixth/u, 6], [/সপ্তম|seventh/u, 7], [/অষ্টম|eighth/u, 8]];
  const ordinal = ordinals.find(([pattern]) => pattern.test(text))?.[1];
  const number = ordinal ?? Number(parseSpokenNumber(text.replace(/^(?:number|নম্বর)\s*/u, "").replace(/\s*(?:নম্বর|টা|টি)$/u, "")));
  if (Number.isInteger(number) && number >= 1 && number <= order.length) return order[number - 1];
  return order.find((id) => named(text, NAMES[id])) ?? order.find((id) => named(text, CHOICE_WORDS[id] ?? [])) ?? null;
}
