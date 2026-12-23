import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { createWellnessEntryRequestSchema } from "@/lib/contracts/wellness";

// Shusthota check-ins. Owner-only via RLS (mvp_private_is_mother); diary lives at /api/diary.
async function motherDb() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return { status: identity.status, db: null, userId: null };
  if (identity.profile.role !== "mother" || !db) return { status: 403, db: null, userId: null };
  return { status: 200, db, userId: identity.profile.user_id };
}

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
  const auth = await motherDb();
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
  if (!parsed.success || Date.parse(parsed.data.occurredAt) > Date.now() + 60_000)
    return jsonNoStore({ message: "Choose at least one field and a time that is not in the future." }, 400);
  const auth = await motherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to save a check-in." }, auth.status);
  const { occurredAt, mood, energy, activityNote, restNote } = parsed.data;
  const result = await auth.db.from("wellness_entries")
    .insert({
      occurred_at: occurredAt, mood, energy, activity_note: activityNote, rest_note: restNote,
      ...(retryKey === null ? {} : { retry_key: retryKey }),
    })
    .select("id").single();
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
export async function DELETE(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const auth = await motherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to clear a check-in." }, auth.status);
  const result = await auth.db.rpc("shusthota_clear_today_checkins");
  if (result.error) {
    const status = result.error.code === "42501" ? 403
      : result.error.code === "PT409" || result.error.code === "23503" ? 409 : 503;
    return jsonNoStore({ message: status === 403 ? "Check-ins are available to confirmed mother accounts." : status === 409 ? "This check-in is shared. Stop sharing first, then clear it." : "Clearing is unavailable. Your check-in was not deleted." }, status);
  }
  if (typeof result.data !== "number") return jsonNoStore({ message: "Clearing is unavailable. Your check-in was not deleted." }, 503);
  return jsonNoStore({ deleted: true, count: result.data }, 200);
}
