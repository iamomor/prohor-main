import { localDateIn } from "../jibonrekha/day-status.ts";

/**
 * Dashboard calendar dates are Bangladesh (Asia/Dhaka) dates, never UTC
 * dates: between 00:00 and 05:59 Dhaka the UTC date is still yesterday.
 * `localDateIn` is the shared Jibonrekha helper for that conversion.
 */

/** Today's Asia/Dhaka calendar date as UTC midnight, so day counts never drift with time zones. */
export function dhakaTodayMs(now: number = Date.now()): number {
  return Date.parse(`${localDateIn(now)}T00:00:00Z`);
}

/** The Asia/Dhaka calendar date (YYYY-MM-DD) of an instant, e.g. for `stageOn`. */
export function dhakaDateOf(instant: number): string {
  return localDateIn(instant);
}

/**
 * Whether a visit falls on or after today in Asia/Dhaka, by calendar date.
 * Comparing the instant against UTC midnight of the Dhaka date would drop a
 * visit later today between 00:00 and 05:59 Dhaka, so compare dates instead.
 */
export function visitOnOrAfterDhakaToday(occurredAt: string, todayMs: number): boolean {
  const at = Date.parse(occurredAt);
  return Number.isFinite(at) && localDateIn(at) >= localDateIn(todayMs);
}
