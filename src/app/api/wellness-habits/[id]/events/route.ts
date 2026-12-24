import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { habitEventRequestSchema } from "@/lib/contracts/shusthota-p1";
import { idSchema } from "@/lib/contracts/common";
import { futureTimestamp, shusthotaMotherDb, shusthotaRateLimited } from "@/lib/shusthota/server";
import { recordDateWithinBounds, RECORD_DATE_MESSAGE } from "@/features/shusthota/server-limits";

type Context = { params: Promise<{ id: string }> };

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

export async function GET(request: Request, context: Context) {
  const offset = parseOffset(request);
  if (offset === null) return jsonNoStore({ message: "Use a valid history page." }, 400);
  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonNoStore({ message: "Habit not found." }, 404);
  const auth = await shusthotaMotherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to view habit activity." }, auth.status);
  const owned = await auth.db.from("wellness_habits").select("id").eq("id", id).maybeSingle();
  if (owned.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
  if (!owned.data) return jsonNoStore({ message: "Habit not found." }, 404);
  const result = await auth.db.from("wellness_habit_events").select("id,habit_id,event_type,related_event_id,occurred_at,created_at")
    .eq("habit_id", id).order("occurred_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  // A page past the end is an empty page, not an error.
  if (result.error?.code === "PGRST103") return jsonNoStore({ entries: [] }, 200);
  if (result.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
  return jsonNoStore({ entries: result.data }, 200);
}

export async function POST(request: Request, context: Context) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) return jsonNoStore({ message: "Habit not found." }, 404);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = habitEventRequestSchema.safeParse(raw);
  if (!parsed.success || futureTimestamp(parsed.data.occurredAt)) return jsonNoStore({ message: "Check the habit activity and time." }, 400);
  // A typo'd year must not silently bury the activity where she will never find it.
  if (!recordDateWithinBounds(parsed.data.occurredAt)) return jsonNoStore({ message: RECORD_DATE_MESSAGE.bn }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to record habit activity." }, auth.status);
  const limited = shusthotaRateLimited(auth.userId, "shusthota-habit-event-write", 60);
  if (limited) return limited;
  const relatedEventId = parsed.data.eventType === "completion_undone" ? parsed.data.relatedEventId : null;
  // Idempotent retry first, before the active check: archiving a habit makes
  // it inactive, so an archive (or tick) retry after a lost response would
  // otherwise 404 even though the first attempt already landed. A retry key
  // that already recorded this exact event is success, whatever the habit's
  // current state; the same key with different content is a conflict.
  const priorRetry = await auth.db.from("wellness_habit_events")
    .select("id,habit_id,event_type,related_event_id,occurred_at").eq("retry_key", parsed.data.retryKey).maybeSingle();
  if (priorRetry.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
  if (priorRetry.data) {
    if (priorRetry.data.habit_id === id && priorRetry.data.event_type === parsed.data.eventType
      && priorRetry.data.related_event_id === relatedEventId
      && Date.parse(priorRetry.data.occurred_at) === Date.parse(parsed.data.occurredAt))
      return jsonNoStore({ saved: true, id: priorRetry.data.id }, 201);
    return jsonNoStore({ message: "This habit activity could not be confirmed. Refresh before retrying." }, 409);
  }
  // An undo whose completion is already undone (double tap with a fresh key)
  // has also already reached the desired state.
  if (relatedEventId !== null) {
    const undo = await auth.db.from("wellness_habit_events").select("id")
      .eq("habit_id", id).eq("event_type", "completion_undone").eq("related_event_id", relatedEventId).maybeSingle();
    if (undo.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
    if (undo.data) return jsonNoStore({ saved: true, id: undo.data.id }, 201);
  }
  const active = await auth.db.from("wellness_habits_active").select("id").eq("id", id).maybeSingle();
  if (active.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
  if (!active.data) return jsonNoStore({ message: "Habit not found or no longer active." }, 404);
  if (parsed.data.eventType === "completion_undone") {
    const related = await auth.db.from("wellness_habit_events").select("id,habit_id,event_type").eq("id", parsed.data.relatedEventId).maybeSingle();
    if (related.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
    if (!related.data || related.data.habit_id !== id || related.data.event_type !== "completed") return jsonNoStore({ message: "Choose a completion that belongs to this habit." }, 400);
  }
  const result = await auth.db.from("wellness_habit_events").insert({
    habit_id: id, event_type: parsed.data.eventType,
    related_event_id: parsed.data.eventType === "completion_undone" ? parsed.data.relatedEventId : null,
    occurred_at: parsed.data.occurredAt, retry_key: parsed.data.retryKey,
  }).select("id").single();
  if (result.error?.code === "23505") {
    // Either the (owner, retry_key) index fired (this exact submission
    // already landed) or the one-undo-per-completion index fired (this
    // completion was already undone). Both mean the desired state exists,
    // so confirm which row proves it before reporting success.
    const prior = await auth.db.from("wellness_habit_events")
      .select("id,habit_id,event_type,related_event_id,occurred_at").eq("retry_key", parsed.data.retryKey).maybeSingle();
    if (prior.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
    if (prior.data && prior.data.habit_id === id && prior.data.event_type === parsed.data.eventType
      && prior.data.related_event_id === relatedEventId
      && Date.parse(prior.data.occurred_at) === Date.parse(parsed.data.occurredAt))
      return jsonNoStore({ saved: true, id: prior.data.id }, 201);
    if (relatedEventId !== null) {
      const undo = await auth.db.from("wellness_habit_events").select("id")
        .eq("habit_id", id).eq("event_type", "completion_undone").eq("related_event_id", relatedEventId).maybeSingle();
      if (undo.error) return jsonNoStore({ message: "Habit activity is unavailable." }, 503);
      if (undo.data) return jsonNoStore({ saved: true, id: undo.data.id }, 201);
    }
    return jsonNoStore({ message: "This habit activity could not be confirmed. Refresh before retrying." }, 409);
  }
  if (result.error) return jsonNoStore({ message: result.error.code === "42501" ? "Habit activity is available to confirmed mother accounts." : "Habit activity could not be recorded." }, result.error.code === "42501" ? 403 : result.error.code === "23503" ? 400 : 503);
  return jsonNoStore({ saved: true, id: result.data.id }, 201);
}
