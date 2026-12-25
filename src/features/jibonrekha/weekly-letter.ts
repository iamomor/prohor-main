// Jibonrekha final edition: Weekly letter from Apa (V1), the 40-day programme (V3) and the
// visit-ready check (V5). Templates only, no model: week facts come from the sourced care guide,
// sizes from a draft table, and her saved question is shown in her own words.
import { careForWeek, whoModelContactWeeks } from "./care-guide-data";

const bnDigits = (n: number) => String(n).replace(/\d/gu, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

// shortcut: draft size table; every row needs clinician confirmation of week and length before launch.
const sizes: [number, string][] = [[12, "একটা লেবু"], [16, "একটা পেয়ারা"], [20, "একটা কলা"], [28, "একটা বেগুন"], [36, "একটা পেঁপে"]];
// Faithful English names for the same draft size table; clinician confirmation still pending (see above).
const sizesEn: [number, string][] = [[12, "a lemon"], [16, "a guava"], [20, "a banana"], [28, "an aubergine"], [36, "a papaya"]];
export const sizeForWeek = (week: number, language: "en" | "bn" = "bn") => Number.isFinite(week) && week >= 1 && week <= 42 ? [...(language === "en" ? sizesEn : sizes)].reverse().find(([from]) => week >= from)?.[1] ?? null : null;

// English lines are a faithful translation of the Bangla template (same numbers/dates);
// clinician/translator review of the English wording is still pending.
export type LetterInput = { week: number; nextVisit: { date: string; title: string } | null; savedQuestion: string | null; asOf: string; hideSize: boolean; language?: "en" | "bn" };

export function weeklyLetter({ week, nextVisit, savedQuestion, asOf, hideSize, language = "bn" }: LetterInput) {
  if (!Number.isInteger(week) || week < 4 || week > 41) return null;
  const size = hideSize ? null : sizeForWeek(week, language);
  const care = careForWeek(week).map((item) => language === "en" ? item.titleEn : item.title);
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(Date.parse(`${value}T00:00:00Z`)).toISOString().slice(0, 10) === value;
  const upcoming = nextVisit && validDate(nextVisit.date) && nextVisit.date >= asOf ? nextVisit : null;
  const modelWeek = whoModelContactWeeks.find((w) => w > week) ?? null;
  const lines = (language === "en" ? [
    `Apa is writing. You have completed ${week} weeks.`,
    ...(size ? [`This week your baby is about the size of ${size}.`] : []),
    ...(care.length ? [`What is usually talked about at this time: ${care.join("; ")}.`] : []),
    upcoming
      ? `Your next check-up is ${upcoming.date.split("-").reverse().map((p) => Number(p)).join("/")}. Take your card, reports and your questions with you.`
      : modelWeek ? `In the WHO model the next contact is usually at ${modelWeek} weeks. Talk with your health worker to set the date.` : null,
  ] : [
    `আপা লিখছি। আপনার ${bnDigits(week)} সপ্তাহ পূর্ণ হয়েছে।`,
    ...(size ? [`এই সপ্তাহে আপনার বাবু প্রায় ${size} সমান।`] : []),
    ...(care.length ? [`এই সময়ে সাধারণত যা নিয়ে কথা হয়: ${care.join("; ")}।`] : []),
    upcoming
      ? `আপনার পরের চেকআপ ${upcoming.date.split("-").reverse().map((p) => bnDigits(Number(p))).join("/")}। সাথে নেবেন কার্ড, রিপোর্ট আর আপনার প্রশ্ন।`
      : modelWeek ? `ডব্লিউএইচও-র মডেলে পরের যোগাযোগ সাধারণত ${bnDigits(modelWeek)} সপ্তাহে। তারিখ ঠিক করতে আপনার স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন।` : null,
  ]).filter((line): line is string => Boolean(line));
  return { week, lines, size, savedQuestion: savedQuestion ? [...new Intl.Segmenter("bn", { granularity: "grapheme" }).segment(savedQuestion)].slice(0, 200).map((part) => part.segment).join("") : null, nextContactSource: upcoming ? "her_plan" as const : modelWeek ? "who_model" as const : "none" as const };
}

// WHO (2022) postnatal care: at least four contacts in the first six weeks.
export const postnatalContacts = [
  { id: "first-24h", fromHour: 0, toHour: 24, label: "প্রথম ২৪ ঘণ্টা", labelEn: "First 24 hours" },
  { id: "day-3", fromHour: 48, toHour: 72, label: "৪৮–৭২ ঘণ্টা (তৃতীয় দিন)", labelEn: "48–72 hours (day 3)" },
  { id: "day-7-14", fromHour: 6 * 24, toHour: 14 * 24, label: "৭–১৪ দিন", labelEn: "Days 7–14" },
  { id: "week-6", fromHour: 35 * 24, toHour: 42 * 24, label: "ষষ্ঠ সপ্তাহ", labelEn: "Week 6" },
] as const;

export function fortyDays(birthAt: string | null, now: Date) {
  const hours = birthAt ? (now.getTime() - Date.parse(birthAt)) / 3_600_000 : Number.NaN;
  if (Number.isNaN(hours) || hours < 0 || hours >= 42 * 24) return null;
  const day = Math.floor(hours / 24) + 1;
  const contacts = postnatalContacts.map((c) => ({ ...c, state: hours > c.toHour ? "past" as const : hours >= c.fromHour ? "now" as const : "later" as const }));
  return { day, dayLabel: bnDigits(day), contacts };
}

/** Days from asOf to the visit date; the check shows only the day before or on the day. */
export function visitReadyDue(visitDate: string | undefined, asOf: string) {
  if (!visitDate) return false;
  const days = (Date.parse(`${visitDate}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86_400_000;
  return days === 0 || days === 1;
}
