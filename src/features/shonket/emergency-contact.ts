// Reads the emergency contact the mother saved in her own account (owner-only /auth/account).
// Pure, so it is tested in Node. Nothing here sends anything.
export type ContactState =
  | { kind: "loading" | "signed-out" | "none" | "failed" | "invalid" }
  | { kind: "ready"; name: string; relation: string; phone: string };

export const smsBody = "Please call me as soon as you can. / যত তাড়াতাড়ি পারো আমাকে ফোন দাও।";

/** Bangla digits ০-৯ become ASCII 0-9 (same logic as Adapt's normalizePhone, copied locally). */
export const toAsciiDigits = (value: string) => value.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));

/** Digits and a leading + only, so a tel:/sms: link can never carry anything else.
 *  A number saved in Bangla digits (০১৭…) dials exactly like its ASCII form. */
export function dialable(phone: string): string {
  const cleaned = toAsciiDigits(phone).replace(/[^0-9+]/g, "");
  return cleaned.replace(/(?!^)\+/g, "");
}

export function smsHref(phone: string, locationLink?: string): string {
  const body = locationLink ? `${smsBody}\n${locationLink}` : smsBody;
  return `sms:${dialable(phone)}?body=${encodeURIComponent(body)}`;
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function contactState(status: number, body: unknown): ContactState {
  if (status === 401) return { kind: "signed-out" };
  if (status !== 200 || !body || typeof body !== "object" || !("account" in body)) return { kind: "failed" };
  const account = (body as { account: unknown }).account;
  const details = account && typeof account === "object" && "details" in account ? (account as { details: unknown }).details : null;
  if (!details || typeof details !== "object") return { kind: "none" };
  const d = details as Record<string, unknown>;
  const phone = text(d.emergencyPhone, 32);
  if (!phone) return { kind: "none" };
  // Saved but not dialable is not "not saved": she must fix it, not re-add.
  if (dialable(phone).replace("+", "").length < 6) return { kind: "invalid" };
  return { kind: "ready", name: text(d.emergencyName, 120), relation: text(d.emergencyRelation, 60), phone };
}
