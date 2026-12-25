import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  appointmentPurposes,
  appointmentStatuses,
  canTransitionAppointment,
  isMissingAppointmentsTable,
} from "@/lib/appointments/appointments-core";

/**
 * Planned appointments for the signed-in mother (Batch 5 backend).
 *
 * The table arrives with migration 20261225101043_five_motherhood_stages.sql,
 * which the owner runs by hand. Until then every method answers an honest
 * 503 { code: "not-configured", configured: false } and nothing else in the
 * product depends on this route — jr_visits ("a visit that happened") and
 * the device-side appointment kinds keep working exactly as before.
 *
 * Access is the user client under RLS (owner + approved mother membership,
 * column grants), the same pattern as /api/jibonrekha. No new UI ships with
 * this route; wiring it into the existing visit form is a separate,
 * pixel-perfect-reviewed step once the migration is confirmed applied.
 */

async function motherDb() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return { status: identity.status, db: null };
  if (identity.profile.role !== "mother" || !db) return { status: 403, db: null };
  return { status: 200, db };
}

const notConfigured = () =>
  jsonNoStore({ code: "not-configured", configured: false, message: "Appointments are not switched on yet. Nothing was saved." }, 503);

const columns =
  "id,subject,pregnancy_id,baby_id,purpose,scheduled_at,place_note,note,status,remind_at,reminder_sent_at,created_at,updated_at";

export async function GET() {
  const { db, status } = await motherDb();
  if (!db) return jsonNoStore({ message: "Sign in as a mother to view appointments." }, status);
  const result = await db.from("appointments").select(columns)
    .order("scheduled_at", { ascending: true }).limit(100);
  if (result.error) {
    if (isMissingAppointmentsTable(result.error.code)) return notConfigured();
    return jsonNoStore({ message: "Appointments are unavailable. Try again." }, 503);
  }
  return jsonNoStore({ configured: true, appointments: result.data }, 200);
}

const createSchema = z.strictObject({
  subject: z.enum(["mother", "baby"]),
  pregnancyId: z.uuid().nullable(),
  babyId: z.uuid().nullable(),
  purpose: z.enum(appointmentPurposes),
  scheduledAt: z.iso.datetime({ offset: true }),
  placeNote: z.string().trim().min(1).max(300).nullable(),
  note: z.string().trim().min(1).max(2000).nullable(),
  remindAt: z.iso.datetime({ offset: true }).nullable(),
}).refine(value =>
  (value.subject === "mother" && value.babyId === null)
  || (value.subject === "baby" && value.pregnancyId === null && value.babyId !== null),
{ message: "Check whose appointment this is." })
  .refine(value => value.remindAt === null
    || Date.parse(value.remindAt) <= Date.parse(value.scheduledAt),
  { message: "The reminder must be at or before the appointment." })
  .refine(value => {
    // Generous anti-typo bounds, not clinical limits: a planned appointment
    // a year in the past or more than two years out is a typing mistake.
    const scheduled = Date.parse(value.scheduledAt);
    const now = Date.now();
    return scheduled >= now - 366 * 86_400_000 && scheduled <= now + 731 * 86_400_000;
  }, { message: "Check the appointment date." });

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ message: "Request rejected." }, 403);
  const auth = await motherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to save appointments." }, auth.status);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); }
  catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return jsonNoStore({ message: "Check the appointment fields and date." }, 400);
  const record = parsed.data;

  // Interim volume cap matching the list cap's spirit, as in /api/jibonrekha.
  const { count, error: countError } = await auth.db.from("appointments")
    .select("id", { count: "exact", head: true });
  if (countError) {
    if (isMissingAppointmentsTable(countError.code)) return notConfigured();
    return jsonNoStore({ message: "Appointment save is unavailable. Try again." }, 503);
  }
  if ((count ?? 0) >= 500)
    return jsonNoStore({ message: "This account already has 500 appointments, the most it can hold. Nothing was saved." }, 400);

  const result = await auth.db.from("appointments").insert({
    subject: record.subject,
    pregnancy_id: record.pregnancyId,
    baby_id: record.babyId,
    purpose: record.purpose,
    scheduled_at: record.scheduledAt,
    place_note: record.placeNote,
    note: record.note,
    status: "planned",
    remind_at: record.remindAt,
  }).select(columns).single();
  if (result.error) {
    if (isMissingAppointmentsTable(result.error.code)) return notConfigured();
    const status = result.error.code === "42501" || result.error.code === "23503" ? 403
      : ["22023", "23514", "22P02"].includes(result.error.code ?? "") ? 400 : 503;
    return jsonNoStore({ message: status === 403
      ? "That record is not available in your account."
      : status === 400 ? "Check the appointment fields and date."
      : "Appointment save is unavailable. Try again." }, status);
  }
  return jsonNoStore({ configured: true, saved: true, appointment: result.data }, 201);
}

const updateSchema = z.strictObject({
  id: z.uuid(),
  status: z.enum(appointmentStatuses),
});

/** Status only (done / missed / cancelled, or undo back to planned).
 * Rescheduling is deliberately not offered here: once a reminder has been
 * claimed, moving scheduled_at could not re-arm it (the mother has no grant
 * on reminder_sent_at), so a moved appointment is cancel + create anew. */
export async function PATCH(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ message: "Request rejected." }, 403);
  const auth = await motherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to update appointments." }, auth.status);
  let raw: unknown;
  try { raw = await boundedJson(request, 4096); }
  catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success) return jsonNoStore({ message: "Check the appointment status." }, 400);

  const existing = await auth.db.from("appointments").select("id,status")
    .eq("id", parsed.data.id).maybeSingle();
  if (existing.error) {
    if (isMissingAppointmentsTable(existing.error.code)) return notConfigured();
    return jsonNoStore({ message: "Appointments are unavailable. Try again." }, 503);
  }
  if (!existing.data) return jsonNoStore({ message: "That appointment is not available in your account." }, 404);
  if (!canTransitionAppointment(existing.data.status, parsed.data.status))
    return jsonNoStore({ message: "That status change is not possible. Reload and try again." }, 409);

  // Guard on the status just read so a concurrent change wins visibly.
  const result = await auth.db.from("appointments")
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.id).eq("status", existing.data.status)
    .select(columns).maybeSingle();
  if (result.error) {
    if (isMissingAppointmentsTable(result.error.code)) return notConfigured();
    return jsonNoStore({ message: "Appointment update is unavailable. Try again." }, 503);
  }
  if (!result.data) return jsonNoStore({ message: "This appointment changed. Reload to review before trying again." }, 409);
  return jsonNoStore({ configured: true, saved: true, appointment: result.data }, 200);
}
