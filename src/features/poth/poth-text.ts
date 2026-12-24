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
 * A plausible Bangladesh phone number, one number only:
 * mobile 01[3-9]XXXXXXXX / +8801[3-9]XXXXXXXX / 8801[3-9]XXXXXXXX,
 * landline 02XXXXXXX(X) (Dhaka) or 0[3-9]X… area-code numbers,
 * or a known short code (999, 109, 106, 16263).
 * Trivial fakes are rejected: "123456", "111111", "999999" and "012…" are
 * not numbers anyone can dial. An extension ("ext 12") is not part of the
 * number and never merges into it. Use normalizeBdPhones() for text that
 * may hold two numbers separated by "/" or ";".
 */
const SHORT_CODES = new Set(["999", "109", "106", "16263"]);
const EXTENSION = /\b(?:ext|extension|x)\.?\s*(\d{1,6})\s*$/i;

export function isPlausibleBdPhone(value: string): boolean {
  const cleaned = normalizeDigits(value).trim().replace(EXTENSION, "").trim();
  // Letters (other than an extension marker) or a second number mean this
  // is not one dialable number; digits must not be fished out of prose.
  if (!cleaned || /[a-z]/i.test(cleaned) || /[/;,|]/.test(cleaned)) return false;
  const digits = phoneDigits(cleaned);
  if (SHORT_CODES.has(digits)) return true;
  if (/^01[3-9]\d{8}$/.test(digits)) return true;
  if (/^(?:\+?880)1[3-9]\d{8}$/.test(digits)) return true;
  // Landlines: Dhaka 02 + 7-8 digits (subscriber part never starts 0/1),
  // other districts 0 + 2-3 digit area code + 6-7 digit subscriber part.
  if (/^02[2-9]\d{6,7}$/.test(digits)) return true;
  if (/^0[3-9]\d{1,2}[2-9]\d{4,6}$/.test(digits) && digits.length >= 8 && digits.length <= 11) return true;
  if (/^\+8802[2-9]\d{6,7}$/.test(digits)) return true;
  if (/^\+880[3-9]\d{1,2}[2-9]\d{4,6}$/.test(digits)) return true;
  return false;
}

/**
 * Normalize phone text that may hold one or two numbers ("017… / 018…",
 * Bangla digits, "ext 12") to a storable form: digits per number, numbers
 * joined with " / ", an extension kept separate as " ext N" — never merged
 * into the main number. Returns null when any part is not a plausible
 * Bangladesh number, so a fake is never silently kept or half-kept.
 */
export function normalizeBdPhones(value: string): string | null {
  const parts = normalizeDigits(value).split(/[/;|]/).map(part => part.trim()).filter(Boolean);
  if (!parts.length || parts.length > 2) return null;
  const normalized: string[] = [];
  for (const part of parts) {
    const extension = part.match(EXTENSION)?.[1];
    const main = part.replace(EXTENSION, "").trim();
    if (!isPlausibleBdPhone(main)) return null;
    normalized.push(phoneDigits(main) + (extension ? ` ext ${extension}` : ""));
  }
  return normalized.join(" / ");
}

/** The first dialable number in phone text (for a tel: link), or null. */
export function firstBdPhone(value: string | null | undefined): string | null {
  if (!value) return null;
  for (const part of normalizeDigits(value).split(/[/;,|]/)) {
    const main = part.replace(EXTENSION, "").trim();
    if (isPlausibleBdPhone(main)) return phoneDigits(main);
  }
  return null;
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
