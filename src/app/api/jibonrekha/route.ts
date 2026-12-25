import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { readMaternalObservations, type MaternalObservationRow } from "@/features/jibonrekha/read-maternal-observations";
import { checkRateLimit, isMissingRpc } from "@/features/jibonrekha/server-guards";
import { saveBabyWithBirthFallback } from "@/features/jibonrekha/record-birth";
import { isMissingAppointmentsTable } from "@/lib/appointments/appointments-core";
import { createBabyRequestSchema, createMaternalConditionRequestSchema, createObservationRequestSchema, createPregnancyRequestSchema, createSymptomNoteRequestSchema, measurementFitsDestination, measurementSchema, newbornKinds } from "@/lib/contracts/health";

const saveSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("pregnancy"), record: createPregnancyRequestSchema }),
  z.strictObject({ type: z.literal("baby"), record: createBabyRequestSchema }),
  z.strictObject({ type: z.literal("edit_pregnancy"), record: createPregnancyRequestSchema.extend({ id: z.uuid() }) }),
  z.strictObject({ type: z.literal("edit_baby"), record: createBabyRequestSchema.extend({ id: z.uuid() }) }),
  z.strictObject({ type: z.literal("observation"), record: createObservationRequestSchema }),
  z.strictObject({ type: z.literal("blood_pressure_pair"), record: z.strictObject({
    pregnancyId: z.uuid().nullable(), observedAt: z.iso.datetime({ offset: true }),
    systolic: z.number().min(20).max(400), diastolic: z.number().min(10).max(300),
  }).refine(value => value.systolic > value.diastolic) }),
  z.strictObject({ type: z.literal("condition"), record: createMaternalConditionRequestSchema }),
  z.strictObject({ type: z.literal("symptom_note"), record: createSymptomNoteRequestSchema }),
  z.strictObject({ type: z.literal("visit"), record: z.strictObject({ subject: z.enum(["mother", "baby"]), parentId: z.uuid().nullable(), occurredAt: z.iso.datetime({ offset: true }), placeNote: z.string().trim().min(1).max(300).nullable(), note: z.string().trim().min(1).max(2000).nullable() }) }),
  z.strictObject({ type: z.literal("correction"), record: z.strictObject({ subject: z.enum(["mother", "baby"]), observationId: z.uuid(), value: z.string().trim().min(1).max(2000), unit: z.string().trim().max(20).nullable(), reason: z.string().trim().min(1).max(500) }) }),
]);

async function motherDb() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return { status: identity.status, db: null };
  if (identity.profile.role !== "mother" || !db) return { status: 403, db: null };
  return { status: 200, db };
}

const durableBabyKinds = ["weight", "length", "head_circumference", "vaccine_dose", "vaccine_missed", "vaccine_unknown", "milestone"];
const newbornKind = new Set<string>(newbornKinds);

type CorrectionRow = { id: string; subject: string; old_observation_id: string; new_observation_id: string; reason: string; corrected_at: string };

/** Corrections are paginated in full: a capped list would resurrect superseded
 * values in the client, which hides old rows only via this list. */
async function readAllCorrections(db: NonNullable<Awaited<ReturnType<typeof motherDb>>["db"]>) {
  const data: CorrectionRow[] = [];
  const pageSize = 500;
  for (let page = 0; ; page++) {
    const result = await db.from("jr_observation_corrections")
      .select("id,subject,old_observation_id,new_observation_id,reason,corrected_at")
      .order("corrected_at", { ascending: false }).order("id")
      .range(page * pageSize, (page + 1) * pageSize - 1);
    if (result.error || !result.data) return { data, error: true };
    data.push(...result.data);
    if (result.data.length < pageSize) return { data, error: false };
  }
}

type PregnancyRow = {
  id: string; label: string;
  estimated_due_date: string | null; last_menstrual_period_date: string | null;
  source_note: string | null;
  created_at: string;
  // Batch 5 columns; absent until the owner runs the migration.
  status?: "ongoing" | "ended";
  outcome?: "birth" | "loss" | "termination" | "other" | "unknown" | null;
  ended_on?: string | null;
};

/** Pregnancy list, feature-detected: ask for the Batch 5 status columns
 * (plus source_note, which the round-2 account view/demo detection reads),
 * and if the migration is not applied yet (missing-column error) read the
 * pre-Batch-5 column list, source_note included. Any other error stays an error. */
async function readPregnancies(db: NonNullable<Awaited<ReturnType<typeof motherDb>>["db"]>) {
  const withStatus = await db.from("pregnancy_records")
    .select("id,label,estimated_due_date,last_menstrual_period_date,source_note,created_at,status,outcome,ended_on")
    .order("created_at", { ascending: false }).limit(50)
    .overrideTypes<PregnancyRow[], { merge: false }>();
  if (!withStatus.error) return withStatus;
  if (!isMissingAppointmentsTable(withStatus.error.code)) return withStatus;
  return db.from("pregnancy_records")
    .select("id,label,estimated_due_date,last_menstrual_period_date,source_note,created_at")
    .order("created_at", { ascending: false }).limit(50)
    .overrideTypes<PregnancyRow[], { merge: false }>();
}

export async function GET() {
  const { db, status } = await motherDb();
  if (!db) return jsonNoStore({ message: "Sign in as a mother to view account records." }, status);
  const [pregnancies, babies, maternal, baby, babyHistory, conditions, symptomNotes, visits, corrections] = await Promise.all([
    readPregnancies(db),
    db.from("baby_records").select("id,pregnancy_id,label,birth_date,created_at").order("created_at", { ascending: false }).limit(100),
    readMaternalObservations(fields => db.from("health_observations").select(fields)
      .order("observed_at", { ascending: false }).limit(500).overrideTypes<MaternalObservationRow[], { merge: false }>()),
    db.from("baby_observations").select("id,baby_id,kind,value,unit,observed_at,source,verification,source_note").order("observed_at", { ascending: false }).limit(500),
    // Growth, vaccines and milestones are kept in view even when daily feeding and diaper logs fill the recent list.
    db.from("baby_observations").select("id,baby_id,kind,value,unit,observed_at,source,verification,source_note").in("kind", durableBabyKinds).order("observed_at", { ascending: false }).limit(500),
    db.from("maternal_conditions").select("id,pregnancy_id,label,documented_at,source_note").order("documented_at", { ascending: false }).limit(100),
    db.from("maternal_symptom_notes").select("id,pregnancy_id,note,occurred_at").order("occurred_at", { ascending: false }).limit(100),
    db.from("jr_visits").select("id,subject,pregnancy_id,baby_id,occurred_at,place_note,note").order("occurred_at", { ascending: false }).limit(100),
    readAllCorrections(db),
  ]);
  if (pregnancies.error || babies.error || maternal.error || baby.error || babyHistory.error || conditions.error || symptomNotes.error || visits.error || corrections.error) return jsonNoStore({ message: "Account records are unavailable. Try again." }, 503);
  return jsonNoStore({ pregnancies: pregnancies.data, babies: babies.data, observations: [
    ...maternal.data.map(row => ({ ...row, subject: "mother" as const })),
    ...[...new Map([...baby.data, ...babyHistory.data].map(row => [row.id, row])).values()].map(row => ({ ...row, subject: "baby" as const })),
  ].sort((a, b) => b.observed_at.localeCompare(a.observed_at)), conditions: conditions.data, symptomNotes: symptomNotes.data,
  visits: visits.data, corrections: corrections.data,
  // True when a capped list may be hiding older rows, so the client can say so
  // instead of silently presenting a partial history as complete.
  truncated: {
    pregnancies: pregnancies.data.length >= 50, babies: babies.data.length >= 100,
    observations: maternal.data.length >= 500 || baby.data.length >= 500 || babyHistory.data.length >= 500,
    conditions: conditions.data.length >= 100, symptomNotes: symptomNotes.data.length >= 100,
    visits: visits.data.length >= 100, corrections: false,
  } }, 200);
}

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const auth = await motherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to save account records." }, auth.status);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = saveSchema.safeParse(raw);
  if (!parsed.success) return jsonNoStore({ message: "Check the required fields, date and unit." }, 400);
  const limited = await checkRateLimit(auth.db, "jr-save");
  if (limited === "limited") return jsonNoStore({ message: "Too many saves in a short time. Wait a little and try again." }, 429);
  if (limited === "error") return jsonNoStore({ message: "Account save is unavailable. Try again." }, 503);
  const key = request.headers.get("idempotency-key");
  if (!key || !z.uuid().safeParse(key).success) return jsonNoStore({ message: "A retry key is required. Reload and try again." }, 400);
  const { type, record } = parsed.data;
  // Interim volume cap matching the GET list caps, so a runaway client cannot
  // create records the account view can never show. Edits are not capped.
  if (type === "pregnancy" || type === "baby") {
    const table = type === "pregnancy" ? "pregnancy_records" : "baby_records";
    const cap = type === "pregnancy" ? 50 : 100;
    const { count, error } = await auth.db.from(table).select("id", { count: "exact", head: true });
    if (error) return jsonNoStore({ message: "Account save is unavailable. Try again." }, 503);
    if ((count ?? 0) >= cap) return jsonNoStore({ message: type === "pregnancy"
      ? "This account already has 50 pregnancy records, the most it can show. Nothing was saved."
      : "This account already has 100 baby records, the most it can show. Nothing was saved." }, 400);
  }
  if (type === "correction") {
    // A corrected value must pass the same plausibility ranges as a new entry.
    const table = record.subject === "mother" ? "health_observations" : "baby_observations";
    const { data: old } = await auth.db.from(table).select("kind,unit").eq("id", record.observationId).maybeSingle();
    if (old && measurementSchema.options.some(option => option.shape.kind.value === old.kind) &&
      !measurementSchema.safeParse({ kind: old.kind, value: record.value, unit: record.unit ?? old.unit }).success)
      return jsonNoStore({ message: "Check the corrected value and unit." }, 400);
  }
  if (type === "observation" && !measurementFitsDestination(record.destination, record.measurement)) return jsonNoStore({ message: "That measurement is not supported for this record." }, 400);
  const newborn = type === "observation" && newbornKind.has(record.measurement.kind);
  if (newborn && Date.parse(record.observedAt) > Date.now()) return jsonNoStore({ message: "Check the date, value, unit and destination." }, 400);
  const data = type === "pregnancy" || type === "edit_pregnancy" ? { label: record.label, due: record.estimatedDueDate, period: record.lastMenstrualPeriodDate }
    : type === "baby" || type === "edit_baby" ? { label: record.label, pregnancyId: record.pregnancyId, birthDate: record.birthDate }
    : type === "observation" ? { subject: record.destination.subject,
        parentId: record.destination.subject === "mother" ? record.destination.pregnancyId : record.destination.babyId,
        kind: record.measurement.kind, value: record.measurement.value, unit: record.measurement.unit,
        observedAt: record.observedAt, sourceNote: record.sourceNote }
    : record;
  // Edits overwrite in place (previous values are logged server-side), so they are naturally idempotent and need no operation key.
  // Baby creation goes through jr_record_birth when the Batch 5 migration is
  // applied (baby + pregnancy ended + careStage in one transaction) and
  // falls back to the exact jr_save call above when it is not; see
  // record-birth.ts for why that fallback cannot duplicate or bypass a guard.
  const result = type === "edit_pregnancy" || type === "edit_baby"
    ? await auth.db.rpc("jr_edit_profile", { p_subject: type === "edit_pregnancy" ? "pregnancy" : "baby", p_id: record.id, p_data: data })
    : type === "blood_pressure_pair" ? await auth.db.rpc("jr_save_pressure_pair", { p_data: data, p_key: key })
    : type === "baby" ? await saveBabyWithBirthFallback(
        async (fn, args) => auth.db.rpc(fn, args),
        data as { label: string; pregnancyId: string | null; birthDate: string | null },
        key)
    : await auth.db.rpc("jr_save", { p_action: type, p_data: data, p_key: key });
  // The request already passed the same format rules the database uses, so a refusal of a newborn kind means
  // the newborn migration is not applied yet: say so instead of blaming her input.
  if (result.error && newborn && result.error.code === "22023") return jsonNoStore({ code: "not-enabled", message: "Baby logs aren't switched on yet. Nothing was saved." }, 503);
  if (result.error) {
    const status = ["PT409", "40001", "23505"].includes(result.error.code ?? "") ? 409 :
      ["42501", "P0002"].includes(result.error.code ?? "") ? 403 : ["22023", "22007", "22008", "22P02", "23514"].includes(result.error.code ?? "") ? 400 : 503;
    return jsonNoStore({ message: status === 409 ? "This record changed. Reload to review before trying again." : status === 403 ? "That record is not available in your account." : status === 400 ? "Check the date, value, unit and destination." : "Account save is unavailable. Try again." }, status);
  }
  return jsonNoStore({ saved: true, id: result.data }, 201);
}

const deleteSchema = z.union([
  z.strictObject({ id: z.uuid() }),
  z.strictObject({ subject: z.enum(["mother", "baby"]), id: z.uuid() }),
]);

/** Delete one own symptom note ({ id }) via jr_delete_note (owner + mother
 * checked in the RPC) so the direct table DELETE grant can be revoked (M30);
 * pre-migration that RPC is missing and the old RLS-guarded delete runs. Or
 * delete one own maternal/baby observation ({ subject, id }) through
 * jr_delete_observation (migration 20261225040000), which enforces ownership
 * and cleans correction rows; until that migration is applied the RPC is
 * missing and the client is told honestly (code "not-enabled") instead of
 * seeing a fake success. */
export async function DELETE(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const auth = await motherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to delete a note." }, auth.status);
  let raw: unknown;
  try { raw = await boundedJson(request, 4096); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = deleteSchema.safeParse(raw);
  if (!parsed.success) return jsonNoStore({ message: "Check the note and try again." }, 400);
  const limited = await checkRateLimit(auth.db, "jr-note-delete");
  if (limited === "limited") return jsonNoStore({ message: "Too many deletions in a short time. Wait a little and try again." }, 429);
  if (limited === "error") return jsonNoStore({ message: "The entry could not be deleted. Try again." }, 503);
  if ("subject" in parsed.data) {
    const result = await auth.db.rpc("jr_delete_observation", { p_subject: parsed.data.subject, p_id: parsed.data.id });
    if (result.error) {
      // PGRST202/42883: the function does not exist yet (migration not applied).
      if (result.error.code === "PGRST202" || result.error.code === "42883")
        return jsonNoStore({ code: "not-enabled", message: "Deleting measurements is not switched on yet. Nothing was deleted." }, 503);
      if (result.error.code === "PT409")
        return jsonNoStore({ message: "This entry is linked to a report or a shared record, so it was not deleted." }, 409);
      if (result.error.code === "42501")
        return jsonNoStore({ message: "That entry is not available in your account." }, 403);
      return jsonNoStore({ message: "The entry could not be deleted. Try again." }, 503);
    }
    if (result.data !== true) return jsonNoStore({ message: "That entry is not available in your account." }, 404);
    return jsonNoStore({ deleted: true }, 200);
  }
  const rpc = await auth.db.rpc("jr_delete_note", { p_id: parsed.data.id });
  if (!rpc.error) {
    if (rpc.data !== true) return jsonNoStore({ message: "That note is not available in your account." }, 404);
    return jsonNoStore({ deleted: true }, 200);
  }
  if (!isMissingRpc(rpc.error)) return jsonNoStore({ message: "The note could not be deleted. Try again." }, 503);
  const result = await auth.db.from("maternal_symptom_notes").delete()
    .eq("id", parsed.data.id).select("id");
  if (result.error) {
    console.error("note delete failed", result.error.code ?? "unknown");
    return jsonNoStore({ code: result.error.code, message: "The note could not be deleted. Try again." }, 503);
  }
  if (!result.data?.length) return jsonNoStore({ message: "That note is not available in your account." }, 404);
  return jsonNoStore({ deleted: true }, 200);
}
