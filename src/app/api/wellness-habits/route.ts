import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createHabitRequestSchema } from "@/lib/contracts/shusthota-p1";
import { shusthotaMotherDb, shusthotaRateLimited } from "@/lib/shusthota/server";
import { habitCapExceeded, HABIT_CAP_MESSAGE } from "@/features/shusthota/server-limits";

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
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to view habits." }, auth.status);
  // Stable order by id: offset pages must not reshuffle between requests
  // when two habits share a created_at (or a new one lands mid-walk).
  const result = await auth.db.from("wellness_habits_active").select("id,label,icon,created_at")
    .order("id", { ascending: true })
    .range(offset, offset + PAGE_SIZE - 1);
  // A page past the end is an empty page, not an error.
  if (result.error?.code === "PGRST103") return jsonNoStore({ habits: [] }, 200);
  if (result.error) return jsonNoStore({ message: "Habits are temporarily unavailable." }, 503);
  return jsonNoStore({ habits: result.data }, 200);
}

// Keep in sync with normalizeHabitLabel / KNOWN_HABIT_LABELS in
// src/features/shusthota/api.ts: NFC, trim, collapse inner spaces,
// casefold, and the Bangla/English pair of a known seeded/weather habit
// counts as one habit, so spacing/case/language variants are not duplicates.
const KNOWN_HABIT_LABEL_PAIRS: readonly (readonly [string, string])[] = [
  ["Water before going out", "বাইরে যাওয়ার আগে এক গ্লাস পানি"],
  ["A glass of water before going out", "বাইরে যাওয়ার আগে এক গ্লাস পানি"],
  ["Rest indoors in the hottest hours", "সবচেয়ে গরম সময়ে ঘরে বিশ্রাম"],
  ["Damp cloth ready", "ঘাড়ের জন্য একটি ভেজা কাপড় রাখা"],
  ["Keep a damp cloth for your neck", "ঘাড়ের জন্য একটি ভেজা কাপড় রাখা"],
  ["Put up feet for 10 minutes", "১০ মিনিট পা উঁচু করে রাখা"],
  ["Iron tablet after lunch", "দুপুরের খাবারের পর আয়রন ট্যাবলেট"],
];
function baseNormalizeHabitLabel(label: string): string {
  return label.normalize("NFC").replace(/[\u200c\u200d]/gu, "").replace(/[০-৯]/gu, ch => String("০১২৩৪৫৬৭৮৯".indexOf(ch))).trim().replace(/\s+/gu, " ").toLowerCase();
}
function normalizeHabitLabel(label: string): string {
  const key = baseNormalizeHabitLabel(label);
  const known = KNOWN_HABIT_LABEL_PAIRS.find(([en, bn]) => baseNormalizeHabitLabel(en) === key || baseNormalizeHabitLabel(bn) === key);
  return baseNormalizeHabitLabel(known ? known[0] : label);
}

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = createHabitRequestSchema.safeParse(raw);
  if (!parsed.success) return jsonNoStore({ message: "Check the habit name and symbol." }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to create a habit." }, auth.status);
  const limited = shusthotaRateLimited(auth.userId, "shusthota-habit-write", 30);
  if (limited) return limited;
  // Retry of an already-saved create keeps its exact previous behaviour
  // (same id for the same label/icon, 409 for a reused key with different
  // input) and is checked before the duplicate-label guard below.
  const priorRetry = await auth.db.from("wellness_habits").select("id,label,icon").eq("retry_key", parsed.data.retryKey).maybeSingle();
  if (priorRetry.error) return jsonNoStore({ message: "The habit could not be created." }, 503);
  if (priorRetry.data) {
    if (priorRetry.data.label !== parsed.data.label || priorRetry.data.icon !== parsed.data.icon) {
      return jsonNoStore({ message: "This habit could not be confirmed. Refresh the list before retrying." }, 409);
    }
    // A retry after archiving must not resurrect the archived habit in her
    // list: only an active habit is confirmed as saved.
    const stillActive = await auth.db.from("wellness_habits_active").select("id").eq("id", priorRetry.data.id).maybeSingle();
    if (stillActive.error) return jsonNoStore({ message: "The habit could not be created." }, 503);
    if (!stillActive.data) return jsonNoStore({ message: "This habit was archived. Refresh the list before adding it again." }, 409);
    return jsonNoStore({ saved: true, id: priorRetry.data.id }, 201);
  }
  // Duplicate guard: an active habit with the same normalized label is
  // returned as-is (200, duplicate) instead of inserting a second copy.
  // Row-level security scopes both reads to the owner's own habits.
  const wanted = normalizeHabitLabel(parsed.data.label);
  let existing: { id: string; label: string; icon: string } | undefined;
  let activeCount = 0;
  // Page through every active habit so a duplicate is never missed past an
  // arbitrary first page. (Two truly simultaneous creates on different
  // devices can still race this check; the client guard and retry keys
  // cover the same-device cases.) The same walk counts her active habits
  // for the cap below, so the cap costs no extra query. When a duplicate is
  // found the walk stops early and the count is never used: returning the
  // existing habit is always allowed, cap or not.
  for (let offset = 0; !existing; offset += 1000) {
    const active = await auth.db.from("wellness_habits_active").select("id,label,icon").order("id", { ascending: true }).range(offset, offset + 999);
    if (active.error) return jsonNoStore({ message: "The habit could not be created." }, 503);
    const rows = active.data ?? [];
    activeCount += rows.length;
    existing = rows.find(habit => normalizeHabitLabel(habit.label) === wanted);
    if (rows.length < 1000) break;
  }
  // Duplicate label: the existing habit is kept as-is. If she picked a
  // different icon, say so in the response instead of silently discarding
  // her choice (the stored icon does not change).
  if (existing) return jsonNoStore({ saved: true, id: existing.id, duplicate: true, ...(existing.icon !== parsed.data.icon ? { iconMismatch: true } : {}) }, 200);
  // Cap active habits so the list stays usable (and one runaway client cannot
  // grow it without bound). Archiving an old habit frees a place.
  if (habitCapExceeded(activeCount)) return jsonNoStore({ message: HABIT_CAP_MESSAGE.bn }, 409);
  const result = await auth.db.from("wellness_habits").insert({ label: parsed.data.label, icon: parsed.data.icon, retry_key: parsed.data.retryKey }).select("id").single();
  if (result.error?.code === "23505") {
    const prior = await auth.db.from("wellness_habits").select("id,label,icon").eq("retry_key", parsed.data.retryKey).maybeSingle();
    if (!prior.error && prior.data?.label === parsed.data.label && prior.data.icon === parsed.data.icon) return jsonNoStore({ saved: true, id: prior.data.id }, 201);
    // The database duplicate guard (migration 20261224140000) fired: a
    // simultaneous create on another device won. Return that habit as the
    // duplicate, exactly as the pre-check above would have.
    for (let offset = 0; ; offset += 1000) {
      const active = await auth.db.from("wellness_habits_active").select("id,label,icon").order("id", { ascending: true }).range(offset, offset + 999);
      if (active.error) break;
      const rows = active.data ?? [];
      const winner = rows.find(habit => normalizeHabitLabel(habit.label) === wanted);
      if (winner) return jsonNoStore({ saved: true, id: winner.id, duplicate: true, ...(winner.icon !== parsed.data.icon ? { iconMismatch: true } : {}) }, 200);
      if (rows.length < 1000) break;
    }
    return jsonNoStore({ message: "This habit could not be confirmed. Refresh the list before retrying." }, 409);
  }
  // 23514 = the database cap guard fired in a cross-device race.
  if (result.error?.code === "23514") return jsonNoStore({ message: HABIT_CAP_MESSAGE.bn }, 409);
  if (result.error) return jsonNoStore({ message: "The habit could not be created." }, result.error.code === "42501" ? 403 : 503);
  return jsonNoStore({ saved: true, id: result.data.id }, 201);
}
