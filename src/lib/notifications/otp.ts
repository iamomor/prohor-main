// Phone-number normalisation and one-time-code helpers for SMS verification.
// Codes are never stored in plain text: only a SHA-256 hash of
// pepper + phone + code is persisted (see the migration), with a short
// expiry, an attempt cap and request rate limits enforced by the API routes.

import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_REQUESTS_PER_HOUR = 5;
export const OTP_MIN_SECONDS_BETWEEN_REQUESTS = 60;

/**
 * Normalise a Bangladeshi mobile number (01…, 8801…, +8801…) or any other
 * E.164 number to "+<country><number>". Returns null when it cannot be a
 * real dialable number; callers show a plain error and store nothing.
 */
export function normalizePhone(input: string): string | null {
  const compact = input.replace(/[\s()-]/g, "");
  if (/^01[3-9][0-9]{8}$/.test(compact)) return `+88${compact}`;
  if (/^8801[3-9][0-9]{8}$/.test(compact)) return `+${compact}`;
  if (/^\+8801[3-9][0-9]{8}$/.test(compact)) return compact;
  if (/^\+[1-9][0-9]{7,14}$/.test(compact) && !compact.startsWith("+880")) return compact;
  return null;
}

/** "+8801712345678" -> "+88017•••••5678" (safe to show back to its owner). */
export function maskPhone(phoneE164: string): string {
  if (phoneE164.length <= 8) return "••••";
  return `${phoneE164.slice(0, 6)}•••••${phoneE164.slice(-4)}`;
}

export function generateOtpCode(): string {
  return String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0");
}

export function hashOtpCode(phoneE164: string, code: string, pepper = ""): string {
  return createHash("sha256").update(`${pepper}\0${phoneE164}\0${code}`, "utf8").digest("hex");
}

export function otpCodeMatches(
  phoneE164: string,
  code: string,
  storedHashHex: string,
  pepper = "",
): boolean {
  if (!/^[0-9]{6}$/.test(code) || !/^[0-9a-f]{64}$/.test(storedHashHex)) return false;
  const candidate = Buffer.from(hashOtpCode(phoneE164, code, pepper), "hex");
  const stored = Buffer.from(storedHashHex, "hex");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}

export type OtpChallengeState = {
  expiresAt: string;
  consumedAt: string | null;
  attempts: number;
};

/** Why a challenge can no longer be verified, or null when it still can. */
export function otpChallengeProblem(
  challenge: OtpChallengeState,
  now: Date = new Date(),
): "consumed" | "expired" | "too-many-attempts" | null {
  if (challenge.consumedAt) return "consumed";
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) return "too-many-attempts";
  if (new Date(challenge.expiresAt).getTime() <= now.getTime()) return "expired";
  return null;
}

/**
 * Rate-limit decision from the timestamps of recent challenges for one user.
 * Returns seconds to wait, or 0 when a new code may be requested.
 */
export function otpRequestWaitSeconds(recentCreatedAt: string[], now: Date = new Date()): number {
  const times = recentCreatedAt
    .map(value => new Date(value).getTime())
    .filter(time => Number.isFinite(time) && time <= now.getTime())
    .sort((a, b) => b - a);
  if (times.length === 0) return 0;
  const sinceLatest = (now.getTime() - times[0]) / 1000;
  if (sinceLatest < OTP_MIN_SECONDS_BETWEEN_REQUESTS) {
    return Math.ceil(OTP_MIN_SECONDS_BETWEEN_REQUESTS - sinceLatest);
  }
  const withinHour = times.filter(time => now.getTime() - time < 60 * 60 * 1000);
  if (withinHour.length >= OTP_MAX_REQUESTS_PER_HOUR) {
    const oldest = withinHour[withinHour.length - 1];
    return Math.ceil((oldest + 60 * 60 * 1000 - now.getTime()) / 1000);
  }
  return 0;
}
