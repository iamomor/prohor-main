/** Shared text helpers for Poth: Bangla digits, phone numbers, safe truncation. */

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Convert Bangla digits (০-৯) to Latin digits; other characters unchanged. */
export function normalizeDigits(value: string): string {
  return value.replace(/[০-৯]/g, digit => String(BANGLA_DIGITS.indexOf(digit)));
}

/** Digits only, after normalizing Bangla digits. Keeps a leading + if present. */
export function phoneDigits(value: string): string {
  const normalized = normalizeDigits(value).trim();
  const plus = normalized.startsWith("+") ? "+" : "";
  return plus + normalized.replace(/\D/g, "");
}

/**
 * A plausible Bangladesh phone number: mobile 01XXXXXXXXX (11 digits),
 * +8801XXXXXXXXX, 8801XXXXXXXXX, landline 0XXXXXXXXX (9-11 digits),
 * or emergency/short codes 999 / 16XXX style (3-6 digits starting 1 or 9).
 * Rejects trivial fakes like "123456" only when they cannot be a short code:
 * short codes must start with 1 or 9 and be 3-6 digits.
 */
export function isPlausibleBdPhone(value: string): boolean {
  const digits = phoneDigits(value);
  if (!digits) return false;
  if (digits.startsWith("+")) return /^\+8801[3-9]\d{8}$/.test(digits) || /^\+880\d{8,10}$/.test(digits);
  if (/^01[3-9]\d{8}$/.test(digits)) return true;
  if (/^8801[3-9]\d{8}$/.test(digits)) return true;
  if (/^0\d{8,10}$/.test(digits)) return true;
  if (/^[19]\d{2,5}$/.test(digits)) return true;
  return false;
}

/** Parse a coordinate typed with Bangla digits or a comma decimal separator. */
export function parseCoordinate(value: string): number | null {
  const normalized = normalizeDigits(value).trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Truncate without splitting a grapheme cluster (Bangla conjuncts stay whole). */
export function truncateGraphemes(value: string, max: number): string {
  if (value.length <= max) return value;
  try {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    let out = "";
    for (const { segment } of segmenter.segment(value)) {
      if (out.length + segment.length > max) break;
      out += segment;
    }
    return out;
  } catch {
    return value.slice(0, max);
  }
}
