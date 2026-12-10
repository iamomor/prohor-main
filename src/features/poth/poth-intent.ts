// Poth P1 / Voice V5: "search in your words" → filter chips she can remove.
// Deterministic, no model. Words about what she needs (night delivery, caesarean, blood, newborn unit)
// are never turned into filters, because the directory does not hold verified data for them; they
// become call-ahead questions instead (Final Edition PDF 07 V1, V4). The parser never names a facility.
import { bdDistricts, type Division } from "./bdDistricts";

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
  ["night", ["night", "at night", "24 hour", "24 hours", "রাতে", "রাত"]],
  ["delivery", ["delivery", "deliver", "birth", "give birth", "ডেলিভারি", "প্রসব", "নরমাল ডেলিভারি"]],
  ["caesarean", ["caesarean", "cesarean", "c-section", "c section", "সিজার", "সিজারিয়ান"]],
  ["blood", ["blood", "blood bank", "রক্ত", "ব্লাড"]],
  ["newborn", ["newborn unit", "nicu", "scanu", "নবজাতক"]],
];
const stopWords = new Set(["find", "search", "look", "for", "a", "an", "the", "in", "at", "near", "around", "me", "care", "place", "please", "show",
  "where", "is", "there", "can", "i", "go", "to", "nearby", "near me", "with", "and", "that", "does", "do", "which", "has", "have", "possible", "available",
  "খুঁজুন", "খোঁজো", "খুঁজে", "দাও", "কোথায়", "আছে", "এমন", "হয়", "যেখানে", "কাছে", "কাছের", "সেবা", "একটা", "একটি", "দেখাও", "জন্য", "ও", "আর", "করা", "যায়", "যাবে"]);

function containsWord(text: string, word: string): RegExp | null {
  const re = new RegExp(`(?:^|[\\s,.;!?।])${esc(nf(word))}${BN_CASE}(?=$|[\\s,.;!?।])`, "u");
  return re.test(text) ? re : null;
}

export function parsePothIntent(raw: string, keepNameTerms = false): PothIntent {
  let text = ` ${nf(raw).replace(/[’']/g, "'").replace(/\s+/g, " ").trim()} `;
  const filters: PothIntentFilters = { q: "", division: "", district: "", kind: "", access: "" };
  const matched: string[] = [];
  const needs: PothNeed[] = [];
  const take = (re: RegExp) => { text = text.replace(re, " "); };

  for (const [need, words] of needWords) {
    for (const word of [...words].sort((a, b) => b.length - a.length)) {
      const re = containsWord(text, word);
      if (re) { if (!needs.includes(need)) needs.push(need); take(re); }
    }
  }

  const places: [string, string][] = [];
  for (const name of districtToDivision.keys()) { places.push([name, name]); if (banglaPlace[name]) places.push([banglaPlace[name], name]); }
  for (const [alias, name] of Object.entries(placeAliases)) places.push([alias, name]);
  places.sort((a, b) => b[0].length - a[0].length);
  for (const [word, district] of places) {
    const re = containsWord(text, word.replace(/'/g, "'"));
    if (re) {
      filters.district = district;
      filters.division = districtToDivision.get(district) ?? "";
      matched.push(`district:${district}`);
      take(re);
      break;
    }
  }

  for (const [kind, words] of kindWords) {
    const hit = [...words].sort((a, b) => b.length - a.length).map((word) => containsWord(text, word)).find(Boolean);
    if (hit && !filters.kind) { filters.kind = kind; matched.push(`kind:${kind}`); take(hit); }
    else if (hit) take(hit);
  }
  for (const [access, words] of accessWords) {
    const hit = [...words].sort((a, b) => b.length - a.length).map((word) => containsWord(text, word)).find(Boolean);
    if (hit && !filters.access) { filters.access = access; matched.push(`access:${access}`); take(hit); }
  }

  const leftover = text.split(/[\s,.;!?।]+/u).filter((token) => token && !stopWords.has(token));
  // Words that are not a place, type or access feature may be a facility name: search by name only then.
  if (leftover.length && (keepNameTerms || (!filters.district && !filters.kind))) filters.q = leftover.join(" ").slice(0, 120);
  return { filters, needs, matched };
}

export const needQuestions: Record<PothNeed, { en: string; bn: string }> = {
  night: { en: "Is delivery possible at night?", bn: "রাতে কি ডেলিভারি করা যায়?" },
  delivery: { en: "Do you handle normal deliveries, and what should I bring?", bn: "আপনারা কি স্বাভাবিক প্রসব করান, কী নিয়ে আসতে হবে?" },
  caesarean: { en: "Can you do a caesarean if it is needed?", bn: "প্রয়োজনে কি সিজার করা যায়?" },
  blood: { en: "Is blood available, or where is the nearest blood bank?", bn: "রক্ত পাওয়া যায় কি, না হলে কাছের ব্লাড ব্যাংক কোথায়?" },
  newborn: { en: "Is there a newborn unit?", bn: "নবজাতকের জন্য আলাদা ইউনিট আছে কি?" },
};
