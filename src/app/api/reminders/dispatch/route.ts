import { createClient } from "@supabase/supabase-js";
import { jsonNoStore } from "@/lib/api-response";
import { schedulerAuthorized } from "@/features/jibonrekha/google-health/scheduler-auth";
import { notifyUser } from "@/lib/notifications/server";
import {
  isMissingAppointmentsTable,
  reminderClaimAction,
  reminderGraceMs,
  selectDueReminders,
  type AppointmentRow,
} from "@/lib/appointments/appointments-core";

export const runtime = "nodejs";
// 300 s is the documented maximum on every Vercel plan with fluid compute (the default).
export const maxDuration = 300;

const batchLimit = 100;

/**
 * Appointment reminder dispatch (Batch 5 backend), Vercel Cron GET with
 * `Authorization: Bearer $CRON_SECRET`, reusing the google-health scheduler
 * auth helper and its conventions: 403 when unauthorized, counts-only
 * responses/logs, idempotent and safe to overlap.
 *
 * Schedule: daily 02:00 UTC (08:00 Asia/Dhaka) in vercel.json — the repo's
 * Vercel plan is Hobby, which allows only daily cron jobs
 * (docs/jibonrekha/GOOGLE_HEALTH_CAPABILITIES.md). On a Pro plan this can
 * become hourly ("0 * * * *") with no code change.
 *
 * Graceful before setup, never an error storm:
 * - service env absent  -> 503 { configured: false } (scheduler convention)
 * - appointments table absent (owner has not run the Batch 5 migration)
 *   -> 200 { configured: false }, because that is the expected state until
 *      the owner runs it, not a failure.
 *
 * Each due reminder is claimed atomically (update reminder_sent_at where it
 * is still null) BEFORE notifyUser(owner, "reminder") runs, so overlapping
 * runs cannot double-send. The notification text is the existing generic
 * reminder text — no purpose, place or date ever leaves in push/SMS.
 * reminder_sent_at means claimed/attempted; a dispatch where no channel was
 * configured or every channel failed releases the claim for a later run
 * (see reminderClaimAction).
 */
export async function GET(request: Request) {
  if (!schedulerAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return jsonNoStore({ code: "request-denied" }, 403);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NOTIFICATIONS_SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key) return jsonNoStore({ code: "unavailable", configured: false }, 503);
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const now = new Date();
  const { data, error } = await db.from("appointments")
    .select("id,owner_user_id,status,remind_at,reminder_sent_at,scheduled_at")
    .eq("status", "planned")
    .is("reminder_sent_at", null)
    .not("remind_at", "is", null)
    .lte("remind_at", now.toISOString())
    .gte("scheduled_at", new Date(now.getTime() - reminderGraceMs).toISOString())
    .order("remind_at", { ascending: true })
    .limit(batchLimit);
  if (error) {
    if (isMissingAppointmentsTable(error.code)) {
      return jsonNoStore({ configured: false, due: 0, claimed: 0, notified: 0, released: 0 }, 200);
    }
    return jsonNoStore({ code: "unavailable", configured: true }, 503);
  }

  const due = selectDueReminders((data ?? []) as AppointmentRow[], now, batchLimit);
  let claimed = 0;
  let notified = 0;
  let released = 0;
  for (const row of due) {
    const claimAt = new Date().toISOString();
    const claim = await db.from("appointments")
      .update({ reminder_sent_at: claimAt, updated_at: claimAt })
      .eq("id", row.id)
      .eq("status", "planned")
      .is("reminder_sent_at", null)
      .select("id,owner_user_id")
      .maybeSingle();
    if (claim.error) {
      if (isMissingAppointmentsTable(claim.error.code)) {
        return jsonNoStore({ configured: false, due: due.length, claimed, notified, released }, 200);
      }
      continue; // one bad row must not stop the rest of the batch
    }
    if (!claim.data) continue; // another run claimed it first
    claimed += 1;
    const result = await notifyUser(claim.data.owner_user_id, "reminder");
    if (reminderClaimAction(result) === "release") {
      const release = await db.from("appointments")
        .update({ reminder_sent_at: null, updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("reminder_sent_at", claimAt)
        .select("id")
        .maybeSingle();
      if (!release.error && release.data) released += 1;
    } else if (result.push === "sent" || result.push === "partially-sent" || result.sms === "sent") {
      notified += 1;
    }
  }

  const summary = { configured: true, due: due.length, claimed, notified, released };
  console.info("reminder dispatch", JSON.stringify(summary));
  return jsonNoStore(summary, 200);
}
