/**
 * Shared Shusthota number formatting. One place decides how a numeral sits
 * next to its unit or count word, in Bangla and English alike, so surfaces
 * never render run-together text ("Dhaka17°C", "০/৬০অক্ষর", "7days").
 * The joiner is a non-breaking space: the numeral and its word also stay
 * on one line instead of splitting across a wrap.
 */
export const NBSP = "\u00a0";

export function shusthotaLocale(language: string): string {
  return language === "bn" ? "bn-BD" : "en-BD";
}

/** Grouped numeral in the current language's digits. */
export function shusthotaNumber(value: number, language: string): string {
  return value.toLocaleString(shusthotaLocale(language));
}

/** "২৫০ মি.লি." / "250 ml" — numeral and unit, always spaced. */
export function numberWithUnit(value: number, unit: string, language: string): string {
  return `${shusthotaNumber(value, language)}${NBSP}${unit}`;
}

/** "১৭ °C" / "17 °C" — never glued to the place or word before it. */
export function temperatureC(value: number, language: string): string {
  return `${shusthotaNumber(Math.round(value), language)}${NBSP}°C`;
}

/** "৭ দিন" / "7 days" (caller picks the singular/plural word). */
export function countWithWord(value: number, word: string, language: string): string {
  return `${shusthotaNumber(value, language)}${NBSP}${word}`;
}

/** "০ / ৬০ অক্ষর" / "0 / 60 characters" for character counters. */
export function characterCount(used: number, max: number, word: string, language: string): string {
  return `${shusthotaNumber(used, language)} / ${shusthotaNumber(max, language)}${NBSP}${word}`;
}
