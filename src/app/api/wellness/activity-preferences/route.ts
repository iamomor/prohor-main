import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { activityPreferencesRequestSchema } from "@/lib/contracts/shusthota-p1";
import { futureTimestamp, shusthotaMotherDb, shusthotaRateLimited } from "@/lib/shusthota/server";
import { recordDateWithinBounds, RECORD_DATE_MESSAGE } from "@/features/shusthota/server-limits";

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
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to view activity preferences." }, auth.status);
  const result = await auth.db.from("wellness_activity_preferences").select("id,preferences,occurred_at,created_at")
    .order("occurred_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  // A page past the end is an empty page, not an error.
  if (result.error?.code === "PGRST103") return jsonNoStore({ entries: [] }, 200);
  if (result.error) return jsonNoStore({ message: "Activity preferences are temporarily unavailable." }, 503);
  return jsonNoStore({ entries: result.data }, 200);
}

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = activityPreferencesRequestSchema.safeParse(raw);
  if (!parsed.success || futureTimestamp(parsed.data.occurredAt)) return jsonNoStore({ message: "Choose supported preferences and a valid time." }, 400);
  // Same date bounds as every other Shusthota record: a typo'd year must not
  // silently bury the preference where she will never find it.
  if (!recordDateWithinBounds(parsed.data.occurredAt)) return jsonNoStore({ message: RECORD_DATE_MESSAGE.bn }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to save activity preferences." }, auth.status);
  const limited = shusthotaRateLimited(auth.userId, "shusthota-activity-preferences-write", 30);
  if (limited) return limited;
  const result = await auth.db.from("wellness_activity_preferences").insert({ preferences: parsed.data.preferences, occurred_at: parsed.data.occurredAt, retry_key: parsed.data.retryKey }).select("id").single();
  if (result.error?.code === "23505") {
    // The (owner, retry_key) unique index fired: this submission already
    // landed. Report success only if it carried the same preferences.
    const prior = await auth.db.from("wellness_activity_preferences")
      .select("id,preferences,occurred_at").eq("retry_key", parsed.data.retryKey).maybeSingle();
    if (prior.error) return jsonNoStore({ message: "Activity preferences could not be saved." }, 503);
    if (prior.data
      && Date.parse(prior.data.occurred_at) === Date.parse(parsed.data.occurredAt)
      && prior.data.preferences.length === parsed.data.preferences.length
      && [...prior.data.preferences].sort().join(",") === [...parsed.data.preferences].sort().join(","))
      return jsonNoStore({ saved: true, id: prior.data.id }, 201);
    return jsonNoStore({ message: "This preference update could not be confirmed. Check your preferences." }, 409);
  }
  if (result.error) return jsonNoStore({ message: result.error.code === "42501" ? "Preferences are available to confirmed mother accounts." : "Activity preferences could not be saved." }, result.error.code === "42501" ? 403 : 503);
  return jsonNoStore({ saved: true, id: result.data.id }, 201);
}
