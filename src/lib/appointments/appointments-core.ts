/**
 * Appointments + reminder dispatch: pure logic shared by the mother-facing
 * API route and the cron dispatch route (Batch 5 backend). No I/O here so
 * the due-selection, claim and transition rules are unit-testable.
 *
 * The appointments table arrives with migration
 * 20261225101043_five_motherhood_stages.sql, which the owner runs by hand.
 * Until then every caller must degrade to an honest "not-configured"
 * answer instead of an error — isMissingAppointmentsTable() is that check.
 */

export const appointmentPurposes = [
  "anc", "pnc", "baby_checkup", "vaccination",
  "lab_recheck", "immunization", "follow_up", "other",
] as const;
export type AppointmentPurpose = (typeof appointmentPurposes)[number];

export const appointmentStatuses = ["planned", "done", "missed", "cancelled"] as const;
export type AppointmentStatus = (typeof appointmentStatuses)[number];

/** Stage-appropriate default purpose for a new planned appointment:
 * postpartum recovery starts at PNC, early motherhood at a baby
 * check-up, pregnancy (and unknown/planning) at ANC. She can always
 * change it — this only sets where the form starts. */
export function defaultAppointmentPurpose(stage: string | null | undefined): AppointmentPurpose {
  if (stage === "postpartum_recovery") return "pnc";
  if (stage === "early_motherhood") return "baby_checkup";
  return "anc";
}

/** planned -> done/missed/cancelled; any of those may be undone to planned. */
export function canTransitionAppointment(from: string, to: string): boolean {
  if (!(appointmentStatuses as readonly string[]).includes(to)) return false;
  if (from === to) return true;
  if (from === "planned") return to !== "planned";
  return to === "planned";
}

export type AppointmentRow = {
  id: string;
  owner_user_id: string;
  subject: "mother" | "baby";
  pregnancy_id: string | null;
  baby_id: string | null;
  purpose: AppointmentPurpose;
  scheduled_at: string;
  place_note: string | null;
  note: string | null;
  status: AppointmentStatus;
  remind_at: string | null;
  reminder_sent_at: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * A reminder is due when its remind_at has passed, it is still planned and
 * unclaimed, and the appointment itself is not long past: a reminder for a
 * visit more than a day ago is noise, not help. The 24h tail also bounds
 * retries after a failed dispatch (see reminderClaimAction).
 */
export const reminderGraceMs = 24 * 60 * 60 * 1000;

export function isReminderDue(
  row: Pick<AppointmentRow, "status" | "remind_at" | "reminder_sent_at" | "scheduled_at">,
  now: Date,
): boolean {
  if (row.status !== "planned" || row.reminder_sent_at !== null || !row.remind_at) return false;
  const remindAt = Date.parse(row.remind_at);
  const scheduledAt = Date.parse(row.scheduled_at);
  if (Number.isNaN(remindAt) || Number.isNaN(scheduledAt)) return false;
  return remindAt <= now.getTime() && scheduledAt >= now.getTime() - reminderGraceMs;
}

export function selectDueReminders<T extends Pick<AppointmentRow, "status" | "remind_at" | "reminder_sent_at" | "scheduled_at">>(
  rows: T[],
  now: Date,
  limit: number,
): T[] {
  return rows
    .filter(row => isReminderDue(row, now))
    .sort((a, b) => Date.parse(a.remind_at as string) - Date.parse(b.remind_at as string))
    .slice(0, limit);
}

export type ReminderChannelOutcome =
  | "sent" | "partially-sent" | "not-configured" | "not-opted-in"
  | "no-subscription" | "no-verified-phone" | "failed";

/**
 * reminder_sent_at means "claimed and attempted" (assumption A9): the claim
 * is written BEFORE sending so overlapping cron runs cannot double-send.
 * The one exception is a dispatch that could not really attempt anything —
 * no channel configured, or every configured channel failed — where the
 * claim is released so a later run (after env is fixed, or a transient
 * provider failure clears) can still remind her. Not-opted-in / no target
 * is her current choice/state, so that attempt stays claimed.
 */
export function reminderClaimAction(result: {
  push: ReminderChannelOutcome;
  sms: ReminderChannelOutcome;
}): "keep" | "release" {
  const outcomes = [result.push, result.sms];
  if (outcomes.some(outcome => outcome === "sent" || outcome === "partially-sent")) return "keep";
  if (outcomes.some(outcome => outcome === "not-configured" || outcome === "failed")) return "release";
  return "keep";
}

/**
 * True when a PostgREST/Postgres error means the appointments table (or a
 * Batch 5 column/function) is not there yet because the owner has not run
 * the migration: 42P01 undefined_table, PGRST205 table not in schema cache,
 * 42703 undefined_column, PGRST204 column not in schema cache.
 */
export function isMissingAppointmentsTable(code: string | null | undefined): boolean {
  return code === "42P01" || code === "PGRST205" || code === "42703" || code === "PGRST204";
}
