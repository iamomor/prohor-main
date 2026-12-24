/**
 * Shared Shusthota number formatting. One place decides how a numeral sits
 * next to its unit or count word, in Bangla and English alike, so surfaces
 * never render run-together text ("Dhaka17°C", "০/৬০অক্ষর", "7days").
 * The joiner is a non-breaking space: the numeral and its word also stay
 * on one line instead of splitting across a wrap.
 */
export const NBSP = "\u00a0";

export function shusthotaLocale(language: string): string {
  return language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
}

/** Grouped numeral in the current language's digits. */
export function shusthotaNumber(value: number, language: string): string {
  return value.toLocaleString(shusthotaLocale(language));
}

/** "২৫০ মি.লি." / "250 ml" — numeral and unit, always spaced. A plain
 * space, not NBSP: the non-breaking joiner rendered glued ("500mL",
 * "25shares") in some fonts and text extraction. */
export function numberWithUnit(value: number, unit: string, language: string): string {
  return `${shusthotaNumber(value, language)} ${unit}`;
}

/** "১৭ °C" / "17 °C" — never glued to the place or word before it. */
export function temperatureC(value: number, language: string): string {
  return `${shusthotaNumber(Math.round(value), language)}${NBSP}°C`;
}

/** "৭ দিন" / "7 days" (caller picks the singular/plural word). */
export function countWithWord(value: number, word: string, language: string): string {
  return `${shusthotaNumber(value, language)} ${word}`;
}

/** "০ / ৬০ অক্ষর" / "0 / 60 characters" for character counters. */
export function characterCount(used: number, max: number, word: string, language: string): string {
  return `${shusthotaNumber(used, language)} / ${shusthotaNumber(max, language)}${NBSP}${word}`;
}

/** Preview cut on a grapheme boundary: never split a Bangla conjunct,
 *  combining mark, emoji or surrogate pair in half. */
export function graphemePreview(text: string, maxGraphemes: number): string {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    const parts = [...segmenter.segment(text)];
    if (parts.length <= maxGraphemes) return text;
    return `${parts.slice(0, maxGraphemes).map(part => part.segment).join("")}…`;
  }
  const chars = [...text];
  return chars.length <= maxGraphemes ? text : `${chars.slice(0, maxGraphemes).join("")}…`;
}

/** Honest age of a reading, for headers that show its value. */
export function ageWords(observedAt: string, now: number): { en: string; bn: string } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(observedAt)) / 60_000));
  if (!Number.isFinite(minutes) || minutes < 1) return { en: "just now", bn: "এইমাত্র" };
  if (minutes < 60) return {
    en: `${minutes.toLocaleString("en-BD")} ${minutes === 1 ? "minute" : "minutes"} ago`,
    bn: `${minutes.toLocaleString("bn-BD-u-nu-beng")} মিনিট আগে`,
  };
  const hours = Math.floor(minutes / 60);
  return {
    en: `${hours.toLocaleString("en-BD")} ${hours === 1 ? "hour" : "hours"} ago`,
    bn: `${hours.toLocaleString("bn-BD-u-nu-beng")} ঘণ্টা আগে`,
  };
}

/** Dhaka calendar day (YYYY-MM-DD) for a timestamp. */
export function dhakaDayKey(now: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * Honest label for a device record's date: "Today"/"Yesterday" only when
 * the record really is from that Dhaka day, otherwise its actual date.
 * A stale latest record must never be called today's or last night's.
 */
export function deviceDateWords(date: string, language: string, now = Date.now()): { en: string; bn: string } {
  const today = dhakaDayKey(now);
  const yesterdayDate = new Date(`${today}T12:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);
  if (date === today) return { en: "Today", bn: "আজ" };
  if (date === yesterday) return { en: "Yesterday", bn: "গতকাল" };
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return { en: "On a recorded day", bn: "নথিভুক্ত একটি দিনে" };
  const fmt = (locale: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(parsed);
  void language;
  return { en: `On ${fmt("en-GB")}`, bn: `${fmt("bn-BD-u-nu-beng")} তারিখে` };
}

/** Actual wait from a Retry-After seconds value, never rounded up to an hour. */
export function busyWaitWords(retryAfterSeconds: number | undefined): { en: string; bn: string } {
  if (!retryAfterSeconds || !Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0)
    return { en: "Wait a little, then try again.", bn: "একটু অপেক্ষা করে আবার চেষ্টা করুন।" };
  const seconds = Math.ceil(retryAfterSeconds);
  if (seconds < 60) return {
    en: `Wait about ${seconds.toLocaleString("en-BD")} seconds, then try again.`,
    bn: `প্রায় ${seconds.toLocaleString("bn-BD-u-nu-beng")} সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।`,
  };
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return {
    en: `Wait about ${minutes.toLocaleString("en-BD")} ${minutes === 1 ? "minute" : "minutes"}, then try again.`,
    bn: `প্রায় ${minutes.toLocaleString("bn-BD-u-nu-beng")} মিনিট অপেক্ষা করে আবার চেষ্টা করুন।`,
  };
  const hours = Math.ceil(minutes / 60);
  return {
    en: `Wait about ${hours.toLocaleString("en-BD")} ${hours === 1 ? "hour" : "hours"}, then try again.`,
    bn: `প্রায় ${hours.toLocaleString("bn-BD-u-nu-beng")} ঘণ্টা অপেক্ষা করে আবার চেষ্টা করুন।`,
  };
}
