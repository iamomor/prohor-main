/**
 * Optional motherhood date captured at sign-up (Batch 4 / B7).
 *
 * The date lives OUTSIDE `details` jsonb: both profile RPCs reject unknown
 * detail keys, so a date in there would break mother sign-up. It travels as
 * its own optional onboarding field and, only after the profile save succeeds
 * with a live session, becomes a pregnancy/baby record through the existing
 * `jr_save` RPC. Every failure in that step is silent — the account is
 * already created and the mother can add the date later in Jibonrekha.
 */

export type SignupJourneyKind = "edd" | "lmp" | "baby_birth";
export type SignupJourney = { kind: SignupJourneyKind | ""; date: string };

export const emptySignupJourney: SignupJourney = { kind: "", date: "" };

/** Asia/Dhaka calendar day, matching records-model / jr_save's future check. */
export function dhakaToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);
}

function dayNumber(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const ms = Date.UTC(year, month - 1, day);
  const parsed = new Date(ms);
  // Reject rolled-over dates such as 2026-02-31.
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return ms / 86_400_000;
}

/**
 * True when the captured date is usable. Empty is always fine (optional).
 * Ranges are generous anti-typo bounds, not clinical limits: EDD from today
 * (the existing pregnancy setup also sets min=today) to 42 weeks out, LMP
 * within the last 300 days, baby birth date not in the future.
 */
export function signupJourneyIsValid(
  journey: SignupJourney | undefined,
  careStage: string,
  today: string = dhakaToday(),
): boolean {
  // No date means skipped, whatever the selector was left on — never block
  // sign-up for an optional field the mother chose not to fill in.
  if (!journey || !journey.date) return true;
  if (!journey.kind) return false;
  const date = dayNumber(journey.date);
  const now = dayNumber(today);
  if (date === null || now === null) return false;
  if (careStage === "pregnant") {
    if (journey.kind === "edd") return date >= now && date <= now + 294;
    if (journey.kind === "lmp") return date <= now && date >= now - 300;
    return false;
  }
  if (careStage === "postpartum") {
    return journey.kind === "baby_birth" && date <= now && date >= now - 9131;
  }
  return false;
}

/**
 * The existing `jr_save` payload for a captured date, or null when there is
 * nothing to save. Labels reuse the defaults the Jibonrekha forms already
 * fall back to, so the record looks the same as one added there by hand.
 */
export function signupJourneyRecord(journey: SignupJourney | undefined):
  | { action: "pregnancy"; data: { label: string; due: string | null; period: string | null } }
  | { action: "baby"; data: { label: string; pregnancyId: null; birthDate: string } }
  | null {
  if (!journey?.kind || !journey.date) return null;
  if (journey.kind === "baby_birth") {
    return { action: "baby", data: { label: "আমার শিশু", pregnancyId: null, birthDate: journey.date } };
  }
  return {
    action: "pregnancy",
    data: {
      label: "আমার গর্ভকাল",
      due: journey.kind === "edd" ? journey.date : null,
      period: journey.kind === "lmp" ? journey.date : null,
    },
  };
}
