import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createWellnessEntryRequestSchema } from "@/lib/contracts/wellness";
import { futureTimestamp, shusthotaMotherDb, shusthotaRateLimited } from "@/lib/shusthota/server";
import { recordDateWithinBounds, RECORD_DATE_MESSAGE } from "@/features/shusthota/server-limits";

// Shusthota check-ins. Owner-only via RLS (mvp_private_is_mother); diary lives
// at /api/diary. Mother means an approved mother membership, whatever
// workspace role is currently active (shusthotaMotherDb).

// History pagination: ?offset= pages of 100 with the response shape unchanged,
// so clients loop pages until a short page instead of truncating at 100 rows.
// Returns null for a malformed offset (repeated, negative, or non-integer).
const PAGE_SIZE = 100;
function parseOffset(request: Request): number | null {
  const values = new URL(request.url).searchParams.getAll("offset");
  if (values.length === 0) return 0;
  if (values.length > 1 || !/^\d+$/.test(values[0])) return null;
  const offset = Number(values[0]);
  return Number.isSafeInteger(offset) ? offset : null;
}

export async function GET(request: Request) {
  const offset = parseOffset(request);
  if (offset === null) return jsonNoStore({ message: "Use a valid history page." }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to view check-ins." }, auth.status);
  const result = await auth.db.from("wellness_entries")
    .select("id,occurred_at,mood,energy,activity_note,rest_note,created_at")
    .order("occurred_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  // A page past the end is an empty page, not an error.
  if (result.error?.code === "PGRST103") return jsonNoStore({ entries: [] }, 200);
  if (result.error) return jsonNoStore({ message: "Check-ins are unavailable. Try again." }, 503);
  return jsonNoStore({ entries: result.data }, 200);
}

// The retry_key column arrives with migration 20261223180000. Until that
// migration is applied, an insert naming the column fails before anything
// is written (Postgres 42703 / PostgREST PGRST204 naming retry_key), so it
// is safe to retry the same insert without the column and save exactly as
// before. Any other error is reported honestly, never retried blindly.
function isMissingRetryKeyColumn(error: { code?: string; message?: string; details?: string; hint?: string } | null): boolean {
  if (!error || (error.code !== "42703" && error.code !== "PGRST204")) return false;
  return /retry_key/i.test(`${error.message ?? ""} ${error.details ?? ""} ${error.hint ?? ""}`);
}

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  // Optional idempotency: the strict request contract has no retry field, so
  // the key travels in the Idempotency-Key header. A retry with the same key
  // and the same answers returns the first entry instead of duplicating it.
  const retryKey = request.headers.get("idempotency-key");
  if (retryKey !== null && !z.uuid().safeParse(retryKey).success)
    return jsonNoStore({ message: "The retry key is invalid. Reload and try again." }, 400);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = createWellnessEntryRequestSchema.safeParse(raw);
  if (!parsed.success || futureTimestamp(parsed.data.occurredAt))
    return jsonNoStore({ message: "Choose at least one field and a time that is not in the future." }, 400);
  // A typo'd year must not silently bury a check-in where she will never find it.
  if (!recordDateWithinBounds(parsed.data.occurredAt))
    return jsonNoStore({ message: RECORD_DATE_MESSAGE.bn }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to save a check-in." }, auth.status);
  const limited = shusthotaRateLimited(auth.userId, "shusthota-checkin-write", 30);
  if (limited) return limited;
  const { occurredAt, mood, energy, activityNote } = parsed.data;
  // The contract schema trims, which would eat blank lines she typed at the
  // start or end of her rest note. Store the note exactly as written:
  // validation above already proved the trimmed note is 1-1,000 characters
  // (or an explicit null, which is how a cleared field is saved), and the
  // raw note is capped at the same 1,000 the editor allows. The database
  // check (btrim length 1-1,000) accepts this shape.
  const rawRestNote = (raw as { restNote?: unknown }).restNote;
  const restNote = typeof rawRestNote === "string" && rawRestNote.length <= 1000 && rawRestNote.trim().length >= 1
    ? rawRestNote
    : parsed.data.restNote;
  const entry = { occurred_at: occurredAt, mood, energy, activity_note: activityNote, rest_note: restNote };
  // The generated Supabase types predate the retry_key column (migration
  // 20261223180000), so type the payload with the column added locally and
  // narrow-cast only this insert object to the generated entry shape. The
  // runtime payload still carries retry_key when a key was supplied.
  type WellnessEntryInsert = typeof entry & { retry_key?: string };
  const payload: WellnessEntryInsert = retryKey === null ? entry : { ...entry, retry_key: retryKey };
  let result = await auth.db.from("wellness_entries")
    .insert(payload as typeof entry)
    .select("id").single();
  if (result.error && retryKey !== null && isMissingRetryKeyColumn(result.error)) {
    // Migration not applied yet: the first insert definitely did not
    // commit, so save without idempotency protection, as before the fix.
    // Protection switches itself on once the migration lands.
    result = await auth.db.from("wellness_entries").insert(entry).select("id").single();
  }
  if (result.error?.code === "23505" && retryKey !== null) {
    // The (owner, retry_key) unique index fired: this submission already
    // landed. Confirm it was the same answers before reporting success.
    const prior = await auth.db.from("wellness_entries")
      .select("id,occurred_at,mood,energy,activity_note,rest_note")
      .eq("owner_user_id", auth.userId).eq("retry_key", retryKey).maybeSingle();
    if (prior.error) return jsonNoStore({ message: "Saving is unavailable. Your entry was not saved." }, 503);
    if (prior.data
      && Date.parse(prior.data.occurred_at) === Date.parse(occurredAt)
      && prior.data.mood === mood && prior.data.energy === energy
      && prior.data.activity_note === activityNote && prior.data.rest_note === restNote)
      return jsonNoStore({ saved: true, id: prior.data.id }, 201);
    return jsonNoStore({ message: "This entry could not be confirmed. Check your history." }, 409);
  }
  if (result.error) {
    const status = result.error.code === "42501" ? 403 : result.error.code === "23514" ? 400 : 503;
    return jsonNoStore({ message: status === 403 ? "Check-ins are available to confirmed mother accounts." : status === 400 ? "Check the values and try again." : "Saving is unavailable. Your entry was not saved." }, status);
  }
  return jsonNoStore({ saved: true, id: result.data.id }, 201);
}

// Clear answers: delete only the signed-in mother's own check-ins from today
// (Asia/Dhaka). The RPC also removes revoked/expired sharing grants that
// reference today's check-ins, which otherwise block the delete forever via
// foreign key; an active share blocks with PT409 so she stops sharing first.
//
// Backward compatibility: the RPC arrives with migration 20261223180000 and
// the delete grant/policy with 20261223170000. Before those are applied this
// route must not break anything else: if only the RPC is missing, fall back
// to a direct owner-scoped delete of today's entries (the consent_grants
// foreign key still blocks deleting any shared check-in, so active-share
// protection is never bypassed); if the delete permission is missing too,
// report honestly that clearing is not available yet and nothing was deleted.
// Bangladesh time is UTC+6 year-round; "today" is the Dhaka calendar day.
function dhakaDayRange(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now);
  const part = (type: string) => Number(parts.find(item => item.type === type)?.value);
  const start = Date.UTC(part("year"), part("month") - 1, part("day")) - 6 * 60 * 60 * 1000;
  return { start: new Date(start).toISOString(), end: new Date(start + 24 * 60 * 60 * 1000).toISOString() };
}

export async function DELETE(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to clear a check-in." }, auth.status);
  const result = await auth.db.rpc("shusthota_clear_today_checkins");
  if (!result.error && typeof result.data === "number")
    return jsonNoStore({ deleted: true, count: result.data }, 200);
  const code = result.error?.code;
  if (code === "PT409" || code === "23503")
    return jsonNoStore({ message: "This check-in is shared. Stop sharing first, then clear it." }, 409);
  if (code === "42883" || code === "PGRST202") {
    // RPC missing (migration 20261223180000 not applied yet). Try the direct
    // owner-scoped delete, which works once migration 20261223170000 (delete
    // grant/policy) is in. One statement, so it is all-or-nothing: a shared
    // check-in fails the whole delete via foreign key (23503) instead of
    // being silently removed.
    const { start, end } = dhakaDayRange();
    const fallback = await auth.db.from("wellness_entries").delete()
      .eq("owner_user_id", auth.userId).gte("occurred_at", start).lt("occurred_at", end)
      .select("id");
    if (!fallback.error) return jsonNoStore({ deleted: true, count: fallback.data.length }, 200);
    if (fallback.error.code === "23503")
      return jsonNoStore({ message: "This check-in is shared. Stop sharing first, then clear it." }, 409);
    // 42501 here means the delete grant/policy is missing too (neither
    // migration applied): clearing is simply not available yet.
    return jsonNoStore({ message: "Clearing is not available yet. Your check-in was not deleted." }, 503);
  }
  // 42501 from the RPC (execute permission / mother check) and anything else:
  // nothing was deleted; say so plainly instead of pretending success. The
  // client renders this 503 in Bangla/English ("এখন মোছা যাচ্ছে না…").
  return jsonNoStore({ message: "Clearing is not available yet. Your check-in was not deleted." }, 503);
}
