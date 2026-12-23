import { jsonNoStore } from "@/lib/api-response";
import { combinedHabitEventsResponseSchema } from "@/lib/contracts/shusthota-p1";
import { shusthotaMotherDb } from "@/lib/shusthota/server";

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
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to view habit history." }, auth.status);
  const result = await auth.db.from("wellness_habit_events")
    .select("id,habit_id,event_type,related_event_id,occurred_at,created_at")
    .order("occurred_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  // A page past the end is an empty page, not an error.
  if (result.error?.code === "PGRST103") return jsonNoStore({ entries: [] }, 200);
  if (result.error) return jsonNoStore({ message: "Habit history is temporarily unavailable." }, 503);
  const habitIds = [...new Set(result.data.map(entry => entry.habit_id))];
  if (!habitIds.length) return jsonNoStore({ entries: [] }, 200);
  const habits = await auth.db.from("wellness_habits").select("id,label").in("id", habitIds);
  if (habits.error) return jsonNoStore({ message: "Habit history is temporarily unavailable." }, 503);
  const labels = new Map(habits.data.map(habit => [habit.id, habit.label]));
  const entries = result.data.flatMap(entry => {
    const habit_label = labels.get(entry.habit_id);
    return habit_label ? [{ ...entry, habit_label }] : [];
  });
  const parsed = combinedHabitEventsResponseSchema.safeParse({ entries });
  if (!parsed.success) return jsonNoStore({ message: "Habit history is temporarily unavailable." }, 503);
  return jsonNoStore(parsed.data, 200);
}
