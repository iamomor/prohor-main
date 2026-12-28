// Spoken numbers and measurements, Bangla and English. Pure, so it is tested in Node.
// Speech engines usually write digits ("১২০/৮০"); number words are the fallback when they do not.

export type MeasurementKind = "hemoglobin" | "blood_pressure" | "weight";
export type ParsedMeasurement = { kind: MeasurementKind; values: string[]; unit: "g/dL" | "mm[Hg]" | "kg" };

const nf = (s: string) => s.normalize("NFKC");
/** Bangla digits to ASCII, so "৯৯৯" and "999" are the same number. */
export const asciiDigits = (s: string) => s.replace(/[০-৯]/gu, (d) => String(d.charCodeAt(0) - 0x09e6));

// Bangla has a separate word for every number from 0 to 99.
const BN_0_99 = ("শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোল সতেরো আঠারো উনিশ বিশ " +
  "একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ উনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ " +
  "উনচল্লিশ চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ উনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন " +
  "তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন উনষাট ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি " +
  "উনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর উনআশি আশি একাশি বিরাশি তিরাশি চুরাশি " +
  "পঁচাশি ছিয়াশি সাতাশি আটাশি উননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই").split(" ");
const EN_0_19 = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

const WORDS = new Map<string, number>();
BN_0_99.forEach((word, value) => WORDS.set(nf(word), value));
for (const [word, value] of [["দু", 2], ["দুটো", 2], ["কুড়ি", 20], ["নয়", 9], ["ষোলো", 16]] as const) WORDS.set(nf(word), value);
EN_0_19.forEach((word, value) => WORDS.set(word, value));
EN_TENS.forEach((word, tens) => { if (word) WORDS.set(word, tens * 10); });

const HUNDRED = new Set(["শো", "শ", "শত", "hundred"].map(nf));
const POINT = new Set(["দশমিক", "point", "পয়েন্ট", "dot"].map(nf));
const AND = new Set(["and"]);

/** "একশো", "দুইশো", "তিনশত": a number word glued to "hundred". */
function hundredsWord(token: string): number | null {
  for (const suffix of ["শত", "শো", "শ"].map(nf)) {
    if (!token.endsWith(suffix) || token.length === suffix.length) continue;
    const head = WORDS.get(token.slice(0, -suffix.length));
    if (head !== undefined && head > 0 && head < 10) return head * 100;
  }
  return null;
}

function tokens(text: string): string[] {
  return asciiDigits(nf(text)).toLowerCase().replace(/(\d)\s*[/\\]\s*(\d)/gu, "$1 / $2")
    .replace(/(\d)(?=\p{L})/gu, "$1 ").split(/[\s,!?।:;]+/u).filter(Boolean);
}

/** Every number in the sentence, in order, as plain decimal strings. */
export function findNumbers(text: string): string[] {
  const found: string[] = [];
  const t = tokens(text);
  for (let i = 0; i < t.length;) {
    const digit = /^\d+(?:\.\d+)?$/u.exec(t[i]);
    if (digit) { found.push(t[i]); i += 1; continue; }
    let value: number | null = null, j = i;
    while (j < t.length) {
      const word = WORDS.get(t[j]), hundreds = hundredsWord(t[j]);
      if (hundreds !== null) value = (value ?? 0) + hundreds;
      else if (HUNDRED.has(t[j]) && value !== null) value *= 100;
      else if (AND.has(t[j]) && value !== null && j + 1 < t.length && WORDS.has(t[j + 1])) { j += 1; continue; }
      else if (word !== undefined) value = (value ?? 0) + word;
      else break;
      j += 1;
    }
    if (value === null) { i += 1; continue; }
    let decimals = "";
    if (j < t.length && POINT.has(t[j])) {
      let k = j + 1;
      while (k < t.length && (/^\d$/u.test(t[k]) || ((WORDS.get(t[k]) ?? 10) < 10))) { decimals += /^\d$/u.test(t[k]) ? t[k] : String(WORDS.get(t[k])); k += 1; }
      if (decimals) j = k;
    }
    found.push(decimals ? `${value}.${decimals}` : String(value));
    i = j;
  }
  return found;
}

/** The first number in what she said, or null. */
export function parseSpokenNumber(text: string): string | null {
  return findNumbers(text)[0] ?? null;
}

const QUESTION = /[?？]|(?:^|\s)(?:কি|কী|কেমন|কত|কেন|কিভাবে|কীভাবে|what|how|why|should|normal)(?=\s|$)/iu;
const KINDS: [MeasurementKind, RegExp, ParsedMeasurement["unit"], number][] = [
  ["blood_pressure", /(?:^|\s)(?:bp|b\.p\.?|blood pressure|pressure|প্রেশার|প্রেসার|রক্তচাপ|ব্লাড প্রেশার|ব্লাড প্রেসার|বিপি|বি পি)(?=\s|$)/iu, "mm[Hg]", 2],
  ["hemoglobin", /(?:^|\s)(?:hb|hemoglobin|haemoglobin|হিমোগ্লোবিন|হিমোগ্লোবিনের)(?=\s|$)/iu, "g/dL", 1],
  ["weight", /(?:^|\s)(?:weight|ojon|ওজন)(?=\s|$)/iu, "kg", 1],
];

/** "হিমোগ্লোবিন এগারো দশমিক দুই" → hemoglobin 11.2 g/dL. A question or a missing number is not a measurement. */
export function parseMeasurement(text: string): ParsedMeasurement | null {
  const said = nf(text).toLowerCase();
  if (QUESTION.test(said)) return null;
  for (const [kind, pattern, unit, count] of KINDS) {
    if (!pattern.test(said)) continue;
    const values = findNumbers(said);
    return values.length >= count ? { kind, values: values.slice(0, count), unit } : null;
  }
  return null;
}

/** Which saved value she is talking about, or null. */
export const measurementKind = (text: string): MeasurementKind | null => KINDS.find(([, pattern]) => pattern.test(nf(text)))?.[0] ?? null;

const FRACTIONS: [RegExp, number][] = [[/(?:আধা|আধ|হাফ|half|adha)\s*(?:a\s*)?$/iu, 0.5], [new RegExp(nf("(?:দেড়|der)\\s*$"), "iu"), 1.5], [new RegExp(nf("(?:আড়াই|arai)\\s*$"), "iu"), 2.5]];
/** The amount said just before a unit word: "দুই গ্লাস" → 2, "দেড় লিটার" → 1.5. */
function amountBefore(text: string, unit: RegExp): number | null {
  const at = text.search(unit);
  if (at < 0) return null;
  const before = text.slice(0, at);
  const said = FRACTIONS.find(([pattern]) => pattern.test(before))?.[1] ?? findNumbers(before).at(-1);
  return said === undefined ? null : Number(said);
}

// A glass is 250 ml, as in Shusthota's own water card. Millilitres first: "মিলিলিটার" also contains "লিটার".
const WATER_UNITS: [RegExp, number][] = [[/মিলি|মি\.?\s?লি|ml(?![a-z])|mili|milli/iu, 1], [/লিটার|লিটর|lit(?:er|re)/iu, 1000], [/গ্লাস|গেলাস|glass|gelas/iu, 250]];
/** Millilitres she said she drank, or null when no amount with a unit was said. */
export function parseWater(text: string): number | null {
  const said = asciiDigits(nf(text)).toLowerCase();
  const unit = WATER_UNITS.find(([pattern]) => pattern.test(said));
  const amount = unit && amountBefore(said, new RegExp(nf(unit[0].source), "iu"));
  const ml = unit && amount ? Math.round(amount * unit[1]) : 0;
  return ml >= 1 && ml <= 5000 ? ml : null;
}

export type PregnancyAge = { unit: "month" | "week"; value: number };
const MONTH = /মাস|(?:^|[\s\d])(?:mash?|months?)(?![a-z])/iu;
const WEEK = /সপ্তা|হপ্তা|weeks?|(?:shopta|sopta)/iu;
/** How far along she says she is, or null (nothing said, half months, months and weeks together, or out of range). */
export function parsePregnancyAge(text: string): PregnancyAge | null {
  const said = asciiDigits(nf(text)).toLowerCase();
  const month = MONTH.test(said);
  if (month === WEEK.test(said) || new RegExp(nf("সাড়ে|share|half|আধা"), "iu").test(said)) return null;
  const value = amountBefore(said, month ? MONTH : WEEK);
  return value !== null && Number.isInteger(value) && value >= 1 && value <= (month ? 9 : 42) ? { unit: month ? "month" : "week", value } : null;
}
