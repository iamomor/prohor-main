// Poth P1 / Voice V5: "search in your words" → filter chips she can remove.
// Deterministic, no model. Words about what she needs (night delivery, caesarean, blood, newborn unit)
// are never turned into filters, because the directory does not hold verified data for them; they
// become call-ahead questions instead (Final Edition PDF 07 V1, V4). The parser never names a facility.
import { bdDistricts, type Division } from "./bdDistricts";
import { normalizeDigits } from "./poth-text";

export type PothIntentFilters = { q: string; division: string; district: string; kind: string; access: string };
export type PothNeed = "night" | "delivery" | "caesarean" | "blood" | "newborn";
export type PothIntent = { filters: PothIntentFilters; needs: PothNeed[]; matched: string[] };

const nf = (s: string) => s.normalize("NFKC").toLowerCase();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BN_CASE = "(?:য়|এ|ে|তে|র|ের|য়ের)?";

const banglaPlace: Record<string, string> = {
  Barishal: "বরিশাল", Chattogram: "চট্টগ্রাম", Dhaka: "ঢাকা", Khulna: "খুলনা", Mymensingh: "ময়মনসিংহ", Rajshahi: "রাজশাহী", Rangpur: "রংপুর", Sylhet: "সিলেট",
  Barguna: "বরগুনা", Bhola: "ভোলা", Jhalokati: "ঝালকাঠি", Patuakhali: "পটুয়াখালী", Pirojpur: "পিরোজপুর", Bandarban: "বান্দরবান", Brahmanbaria: "ব্রাহ্মণবাড়িয়া",
  Chandpur: "চাঁদপুর", "Cox's Bazar": "কক্সবাজার", Cumilla: "কুমিল্লা", Feni: "ফেনী", Khagrachhari: "খাগড়াছড়ি", Lakshmipur: "লক্ষ্মীপুর", Noakhali: "নোয়াখালী", Rangamati: "রাঙ্গামাটি",
  Faridpur: "ফরিদপুর", Gazipur: "গাজীপুর", Gopalganj: "গোপালগঞ্জ", Kishoreganj: "কিশোরগঞ্জ", Madaripur: "মাদারীপুর", Manikganj: "মানিকগঞ্জ", Munshiganj: "মুন্সিগঞ্জ",
  Narayanganj: "নারায়ণগঞ্জ", Narsingdi: "নরসিংদী", Rajbari: "রাজবাড়ী", Shariatpur: "শরীয়তপুর", Tangail: "টাঙ্গাইল", Bagerhat: "বাগেরহাট", Chuadanga: "চুয়াডাঙ্গা",
  Jashore: "যশোর", Jhenaidah: "ঝিনাইদহ", Kushtia: "কুষ্টিয়া", Magura: "মাগুরা", Meherpur: "মেহেরপুর", Narail: "নড়াইল", Satkhira: "সাতক্ষীরা", Jamalpur: "জামালপুর",
  Netrokona: "নেত্রকোনা", Sherpur: "শেরপুর", Bogura: "বগুড়া", Joypurhat: "জয়পুরহাট", Naogaon: "নওগাঁ", Natore: "নাটোর", Chapainawabganj: "চাঁপাইনবাবগঞ্জ", Pabna: "পাবনা",
  Sirajganj: "সিরাজগঞ্জ", Dinajpur: "দিনাজপুর", Gaibandha: "গাইবান্ধা", Kurigram: "কুড়িগ্রাম", Lalmonirhat: "লালমনিরহাট", Nilphamari: "নীলফামারী", Panchagarh: "পঞ্চগড়",
  Thakurgaon: "ঠাকুরগাঁও", Habiganj: "হবিগঞ্জ", Moulvibazar: "মৌলভীবাজার", Sunamganj: "সুনামগঞ্জ",
};
/** Older or common spellings people say. */
const placeAliases: Record<string, string> = {
  chittagong: "Chattogram", ctg: "Chattogram", comilla: "Cumilla", jessore: "Jashore", barisal: "Barishal", bogra: "Bogura",
  "coxs bazar": "Cox's Bazar", "cox bazar": "Cox's Bazar", mymensing: "Mymensingh", "chapai nawabganj": "Chapainawabganj", netrakona: "Netrokona",
};

const districtToDivision = new Map<string, Division>();
for (const [division, districts] of Object.entries(bdDistricts) as [Division, readonly string[]][]) {
  for (const district of districts) districtToDivision.set(district, division);
}

const kindWords: [string, string[]][] = [
  ["maternity", ["maternity", "women's care", "womens care", "মাতৃসেবা", "মাতৃসদন", "প্রসূতি"]],
  ["pharmacy", ["pharmacy", "chemist", "ফার্মেসি", "ওষুধের দোকান"]],
  ["midwife", ["midwife", "ধাত্রী"]],
  ["clinic", ["clinic", "ক্লিনিক"]],
  ["doctor", ["doctor", "ডাক্তার", "চিকিৎসক"]],
  ["hospital", ["hospital", "হাসপাতাল", "hashpatal", "haspatal"]],
];
const accessWords: [string, string[]][] = [
  ["wheelchair", ["wheelchair", "ramp", "step-free", "step free", "হুইলচেয়ার", "র‍্যাম্প", "সিঁড়ি ছাড়া"]],
  ["accessibleToilet", ["accessible toilet", "প্রবেশগম্য টয়লেট"]],
  ["hearingLoop", ["hearing loop", "হিয়ারিং লুপ"]],
];
const needWords: [PothNeed, string[]][] = [
  ["night", ["night", "at night", "all night", "24 hour", "24 hours", "24/7", "24x7", "round the clock", "রাতে", "রাত", "সারারাত", "সারা রাত", "24 ঘণ্টা", "সবসময় খোলা"]],
  ["delivery", ["delivery", "deliver", "birth", "give birth", "ডেলিভারি", "প্রসব", "নরমাল ডেলিভারি"]],
  ["caesarean", ["caesarean", "cesarean", "c-section", "c section", "সিজার", "সিজারিয়ান"]],
  ["blood", ["blood", "blood bank", "রক্ত", "ব্লাড"]],
  ["newborn", ["newborn unit", "newborn", "nicu", "scanu", "নবজাতক"]],
];
const stopWords = new Set(["find", "search", "look", "for", "a", "an", "the", "in", "at", "near", "around", "me", "care", "place", "please", "show",
  "where", "is", "are", "there", "can", "i", "go", "to", "nearby", "near me", "with", "and", "or", "that", "does", "do", "which", "has", "have", "possible", "available",
  "my", "mine", "our", "your", "his", "her", "their", "this", "what", "when", "how", "far", "any", "some", "all", "open", "now", "today", "tomorrow",
  "good", "best", "nearest", "closest", "want", "wants", "need", "needs", "needed", "looking", "pregnant",
  "not", "no", "never", "without", "don't", "dont", "but", "only", "also", "very", "really", "get", "getting", "take", "see", "know", "tell", "give", "list", "names", "name",
  "খুঁজুন", "খোঁজো", "খুঁজে", "খুঁজছি", "দাও", "দিন", "কোথায়", "আছে", "এমন", "হয়", "যেখানে", "কাছে", "কাছের", "কাছাকাছি", "সেবা", "একটা", "একটি", "দেখাও", "দেখান", "জন্য", "ও", "আর", "করা", "যায়", "যাবে",
  "আমার", "আমি", "আমাকে", "আমাদের", "তার", "তাঁর", "এই", "সেই", "কোন", "কোনো", "কি", "কী", "কেন", "কবে", "কত", "দূরে", "এলাকায়", "এলাকার", "জেলায়", "জেলার", "বিভাগে", "শহরে", "গ্রামে",
  "বাড়ির", "বাসার", "পাশে", "সামনে", "মধ্যে", "ভিতরে", "বাইরে", "থেকে", "পর্যন্ত", "হবে", "হলে", "চাই", "লাগবে", "দরকার", "প্রয়োজন", "ভালো", "সেরা",
  "না", "নয়", "নেই", "কিন্তু", "শুধু", "খোলা", "বন্ধ", "আজ", "এখন", "কাল", "সকালে", "বিকালে", "দুপুরে", "সন্ধ্যায়", "পাওয়া", "মিলবে", "দেখতে", "যেতে", "আসতে", "নিয়ে", "দিয়ে", "করে", "করতে",
  "মায়ের", "বাচ্চার", "শিশুর", "গর্ভবতী", "থাকে", "থাকবে", "বলুন", "বলো", "জানতে", "জানি", "নাম", "তালিকা", "সব", "সবচেয়ে", "অথবা", "বা", "এবং", "তবে", "যদি", "তাহলে"]);
/**
 * Words that are generic in a sentence but part of real facility names
 * ("Mother and Child Hospital", "Government Hospital", "সরকারি হাসপাতাল").
 * They stay in the name search only when they chain into the type word she
 * named, or beside another name word — never as a lone generic query.
 */
const nameWeakWords = new Set(["government", "govt", "private", "public", "mother", "baby", "child", "সরকারি", "বেসরকারি", "মা", "শিশু", "বাচ্চা"]);

type Hit = { start: number; end: number; negated: boolean };
const BOUNDARY = "[\\s,.;!?।()\\[\\]/\\\\|\"“”]";

/** Find every occurrence of a word/phrase (with an optional Bangla case ending)
 *  and whether she said she does NOT want it. Repeats matter: "hospital
 *  hospital" or "delivery প্রসব" must not leak the second copy into the
 *  name search. */
function findWords(text: string, word: string): Hit[] {
  const re = new RegExp(`(?:^|${BOUNDARY})(${esc(nf(word))}${BN_CASE})(?=$|${BOUNDARY})`, "gu");
  const hits: Hit[] = [];
  for (const match of text.matchAll(re)) {
    const start = match.index + match[0].length - match[1].length;
    const end = start + match[1].length;
    hits.push({ start, end, negated: isNegated(text, start, end) });
  }
  return hits;
}

const BEFORE_NEG = new Set(["not", "no", "never", "without", "don't", "dont"]);
const BEFORE_FILLER = new Set(["a", "an", "the", "in", "at", "to", "for", "want", "wants", "need", "needs", "go", "going", "any", "of"]);
function isNegated(text: string, start: number, end: number): boolean {
  // Bangla negation follows the word: "সিজার চাই না", "ঢাকা না, গাজীপুর", "রক্ত দরকার নেই".
  const after = text.slice(end, end + 40).trimStart();
  if (/^(চাই না|লাগবে না|দরকার নেই|প্রয়োজন নেই|না(?=$|[\s,.;!?।])|নয়(?=$|[\s,.;!?।])|নেই(?=$|[\s,.;!?।]))/u.test(after)) return true;
  if (/^(is\s+|are\s+)?not\s+(needed|wanted|required|necessary)\b/u.test(after)) return true;
  // English negation precedes it: "no caesarean", "not in Dhaka", "don't want a clinic".
  // Only filler words may sit between the negator and the word, so "no ramp in Dhaka"
  // does not negate Dhaka.
  const before = text.slice(0, start).split(/[,.;!?।]/u).pop() ?? "";
  const tokens = before.trim().split(/\s+/u).filter(Boolean);
  for (let i = tokens.length - 1, steps = 0; i >= 0 && steps < 4; i--, steps++) {
    const token = tokens[i].replace(/[()[\]/]/gu, "");
    if (BEFORE_NEG.has(token)) return true;
    if (!BEFORE_FILLER.has(token)) break;
  }
  return false;
}

export function parsePothIntent(raw: string, keepNameTerms = false): PothIntent {
  void keepNameTerms; // name terms are always kept now; parameter kept for callers
  // Bangla digits become Latin so "২৪ ঘণ্টা" is recognised; the name search also
  // matches both digit forms on the client.
  let text = ` ${normalizeDigits(nf(raw)).replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim()} `;
  const original = text;
  const filters: PothIntentFilters = { q: "", division: "", district: "", kind: "", access: "" };
  const matched: string[] = [];
  const needs: PothNeed[] = [];
  const blank = (hit: Hit) => { text = text.slice(0, hit.start) + " ".repeat(hit.end - hit.start) + text.slice(hit.end); };
  // Every occurrence of every synonym, overlaps resolved in favour of the
  // longer phrase ("blood bank" over "blood"), sorted by position.
  const allHits = (words: string[]): Hit[] => {
    const hits = words.flatMap(word => findWords(text, word))
      .sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
    const kept: Hit[] = [];
    for (const hit of hits) {
      if (!kept.some(other => hit.start < other.end && other.start < hit.end)) kept.push(hit);
    }
    return kept.sort((a, b) => a.start - b.start);
  };

  for (const [need, words] of needWords) {
    const hits = allHits(words);
    if (!hits.length) continue;
    for (const hit of [...hits].sort((a, b) => b.start - a.start)) blank(hit);
    // A wanted mention wins over a ruled-out one only if it comes last;
    // otherwise her "না" stands. Either way every copy is consumed.
    const last = hits[hits.length - 1];
    if (last.negated) matched.push(`not:need:${need}`);
    else { needs.push(need); matched.push(`need:${need}`); }
  }

  // Every district mentioned is consumed so none leaks into the name search.
  // The last one she did not rule out wins ("ঢাকা না, গাজীপুরে" → Gazipur).
  const places: [string, string][] = [];
  for (const name of districtToDivision.keys()) { places.push([name, name]); if (banglaPlace[name]) places.push([banglaPlace[name], name]); }
  for (const [alias, name] of Object.entries(placeAliases)) places.push([alias, name]);
  places.sort((a, b) => b[0].length - a[0].length);
  const placeHits: (Hit & { district: string; word: string })[] = [];
  for (const [word, district] of places) {
    for (const hit of findWords(text, word)) {
      if (placeHits.some(other => hit.start < other.end && other.start < hit.end)) continue;
      // "Dhaka division" names a division, not the district town.
      if (/^\s*(division|বিভাগ)/u.test(text.slice(hit.end, hit.end + 16))) { blank(hit); continue; }
      placeHits.push({ ...hit, district, word: text.slice(hit.start, hit.end) });
    }
  }
  for (const hit of [...placeHits].sort((a, b) => b.start - a.start)) blank(hit);
  const chosenPlace = [...placeHits].sort((a, b) => a.start - b.start).filter(hit => !hit.negated).pop();
  for (const hit of placeHits) if (hit.negated && !matched.includes(`not:district:${hit.district}`)) matched.push(`not:district:${hit.district}`);
  if (chosenPlace) {
    filters.district = chosenPlace.district;
    filters.division = districtToDivision.get(chosenPlace.district) ?? "";
    matched.push(`district:${chosenPlace.district}`);
  }

  // The type she named first is the filter; a second type is reported in
  // `matched`, never silently dropped (the caller can say so).
  const kindHits = kindWords.flatMap(([kind, words]) =>
    allHits(words).map(hit => ({ ...hit, kind }))).sort((a, b) => a.start - b.start);
  for (const hit of [...kindHits].sort((a, b) => b.start - a.start)) blank(hit);
  for (const hit of kindHits) {
    if (hit.negated) { if (!matched.includes(`not:kind:${hit.kind}`)) matched.push(`not:kind:${hit.kind}`); }
    else if (!filters.kind) { filters.kind = hit.kind; matched.push(`kind:${hit.kind}`); }
    // Repeating the chosen type is not a second type; a different one is
    // reported once, never silently dropped.
    else if (hit.kind !== filters.kind && !matched.includes(`also:kind:${hit.kind}`)) matched.push(`also:kind:${hit.kind}`);
  }
  const accessHits = accessWords.flatMap(([access, words]) =>
    allHits(words).map(hit => ({ ...hit, access }))).sort((a, b) => a.start - b.start);
  for (const hit of [...accessHits].sort((a, b) => b.start - a.start)) blank(hit);
  const accessChosen: string[] = [];
  for (const hit of accessHits) {
    if (hit.negated) { if (!matched.includes(`not:access:${hit.access}`)) matched.push(`not:access:${hit.access}`); }
    else if (!accessChosen.includes(hit.access)) { accessChosen.push(hit.access); matched.push(`access:${hit.access}`); }
  }
  filters.access = accessChosen.join(",");

  const tokens = [...text.matchAll(/[^\s,.;!?।()[\]/\\|]+/gu)]
    .map(match => ({ token: match[0].replace(/^[-–—]+|[-–—]+$/gu, ""), start: match.index }))
    .filter(entry => entry.token && !stopWords.has(entry.token));
  // A weak name word ("mother", "government", "সরকারি") is kept only when it
  // chains into the type word she named ("Mother and Child Hospital") or
  // stands beside a real name word; alone it is generic and dropped.
  const kindStarts = kindHits.filter(hit => !hit.negated).map(hit => hit.start);
  const hasNameWord = tokens.some(entry => !nameWeakWords.has(entry.token));
  const leftover = tokens.filter((entry, index) => {
    if (!nameWeakWords.has(entry.token)) return true;
    if (hasNameWord) return true;
    // Walk to the end of this run of weak words; keep the run only when the
    // type word follows it directly (allowing "and"/"ও" between).
    let cursor = index;
    while (tokens[cursor + 1] && nameWeakWords.has(tokens[cursor + 1].token)) cursor++;
    const runEnd = tokens[cursor].start + tokens[cursor].token.length;
    return kindStarts.some(start => start > entry.start &&
      /^\s*(?:and\s+|ও\s+|এবং\s+)?$/u.test(text.slice(runEnd, start)));
  });
  // Words that are not a place, type or access feature may be a facility name.
  // Keep them even beside a district/type so "Square Hospital Dhaka" still
  // searches by name; generic words are stop-words above.
  // (_keepNameTerms stays for callers; name terms are kept either way now.)
  const leftoverWords = leftover.map(entry => entry.token);
  // A district word that starts a name chain is part of the name, not just
  // an area filter: "Dhaka Medical College Hospital" / "ঢাকা মেডিকেল" must
  // keep "Dhaka"/"ঢাকা" in the search words, or the exact hospital is
  // buried under every "…Medical College…" in the district. It stays a
  // district filter too. A district named after the name ("Square Hospital
  // Dhaka") or after a preposition ("hospital in Dhaka") is area only.
  if (chosenPlace && leftover.length &&
      /^\s+$/u.test(original.slice(chosenPlace.end, leftover[0].start))) {
    leftoverWords.unshift(chosenPlace.word);
  }
  if (leftoverWords.length) filters.q = leftoverWords.join(" ").slice(0, 120);
  return { filters, needs, matched };
}

export const needQuestions: Record<PothNeed, { en: string; bn: string }> = {
  night: { en: "Is delivery possible at night?", bn: "রাতে কি ডেলিভারি করা যায়?" },
  delivery: { en: "Do you handle normal deliveries, and what should I bring?", bn: "আপনারা কি স্বাভাবিক প্রসব করান, কী নিয়ে আসতে হবে?" },
  caesarean: { en: "Can you do a caesarean if it is needed?", bn: "প্রয়োজনে কি সিজার করা যায়?" },
  blood: { en: "Is blood available, or where is the nearest blood bank?", bn: "রক্ত পাওয়া যায় কি, না হলে কাছের ব্লাড ব্যাংক কোথায়?" },
  newborn: { en: "Is there a newborn unit?", bn: "নবজাতকের জন্য আলাদা ইউনিট আছে কি?" },
};
