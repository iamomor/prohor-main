/**
 * Local-day boundaries and the daily record's archival status.
 *
 * A day closes at local midnight in the mother's IANA timezone. PROHOR has no timezone
 * setting yet, so every mother uses Asia/Dhaka (the app is Bangladesh-focused); the
 * functions take the zone as a parameter so a future setting only has to pass it in.
 *
 * Archival is derived from the date, not written by a job. That makes it idempotent by
 * construction: a late, repeated, overlapping or missed scheduler run cannot close a day
 * twice or fail to close it, a mother who never opens PROHOR gets the same boundary, and
 * no empty row is ever created that could suggest she was monitored or checked.
 */
export const DEFAULT_TIME_ZONE = "Asia/Dhaka";

/** The calendar date (YYYY-MM-DD) of an instant in a timezone, daylight saving included. */
export function localDateIn(instant: number | Date, timeZone: string = DEFAULT_TIME_ZONE) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
        .formatToParts(typeof instant === "number" ? new Date(instant) : instant);
    const part = (type: string) => parts.find(item => item.type === type)!.value;
    return `${part("year")}-${part("month")}-${part("day")}`;
}

/** The next instant at which the local date changes (the coming local midnight). */
export function nextLocalMidnight(now: number, timeZone: string = DEFAULT_TIME_ZONE) {
    const today = localDateIn(now, timeZone);
    // Coarse 15-minute steps, then minute steps; works for any offset or daylight-saving jump.
    let probe = now - (now % 60000);
    while (localDateIn(probe + 15 * 60000, timeZone) === today) probe += 15 * 60000;
    while (localDateIn(probe, timeZone) === today) probe += 60000;
    return probe;
}

export function isValidTimeZone(timeZone: string) {
    try { new Intl.DateTimeFormat("en", { timeZone }); return true; } catch { return false; }
}

/**
 * - in_progress: today; the day is still open.
 * - saved: a closed day where every "any day" field has a value.
 * - partial: a closed day with some values; what is missing stays "not recorded".
 * - no_measurements: a closed day with nothing recorded. No record is created for it.
 * Every past day is closed for the day. A clinical check-up is a separate status that only
 * the mother (or an authorized clinician record) confirms; nothing here sets it.
 */
export type DayStatus = "in_progress" | "saved" | "partial" | "no_measurements";

export function dayStatus(input: {
    date: string;
    today: string;
    /** Fields meant for any day in this stage (sleep, steps, active minutes). */
    expected: readonly string[];
    /** Fields with at least one value from any source (manual or imported). */
    recorded: ReadonlySet<string>;
    /** True when something without a fixed expectation was recorded (pulse, weight, …). */
    anythingElse: boolean;
}): { status: DayStatus; closed: boolean } {
    if (input.date >= input.today) return { status: "in_progress", closed: false };
    const have = input.expected.filter(field => input.recorded.has(field)).length;
    if (have === input.expected.length && have > 0) return { status: "saved", closed: true };
    if (have > 0 || input.anythingElse) return { status: "partial", closed: true };
    return { status: "no_measurements", closed: true };
}

/**
 * Whether a manual save to `date` is allowed. Today is open; earlier days are closed and
 * need an explicit correction; future days are refused. Corrections reach back as far as
 * the tracker shows (BACKFILL_DAYS).
 */
/** How far back a missed day can be written. The daily read API allows 62-day ranges. */
export const BACKFILL_DAYS = 60;

export function saveAllowed(date: string, today: string, correction: boolean): "ok" | "day-closed" | "future-date" | "too-old" {
    if (date > today) return "future-date";
    if (date === today) return "ok";
    const age = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000;
    if (age > BACKFILL_DAYS) return "too-old";
    return correction ? "ok" : "day-closed";
}
