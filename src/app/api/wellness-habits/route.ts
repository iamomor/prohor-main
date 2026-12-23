import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createHabitRequestSchema } from "@/lib/contracts/shusthota-p1";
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
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to view habits." }, auth.status);
  const result = await auth.db.from("wellness_habits_active").select("id,label,icon,created_at")
    .order("created_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  // A page past the end is an empty page, not an error.
  if (result.error?.code === "PGRST103") return jsonNoStore({ habits: [] }, 200);
  if (result.error) return jsonNoStore({ message: "Habits are temporarily unavailable." }, 503);
  return jsonNoStore({ habits: result.data }, 200);
}

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = createHabitRequestSchema.safeParse(raw);
  if (!parsed.success) return jsonNoStore({ message: "Check the habit name and symbol." }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to create a habit." }, auth.status);
  const result = await auth.db.from("wellness_habits").insert({ label: parsed.data.label, icon: parsed.data.icon, retry_key: parsed.data.retryKey }).select("id").single();
  if (result.error?.code === "23505") {
    const prior = await auth.db.from("wellness_habits").select("id,label,icon").eq("retry_key", parsed.data.retryKey).maybeSingle();
    if (!prior.error && prior.data?.label === parsed.data.label && prior.data.icon === parsed.data.icon) return jsonNoStore({ saved: true, id: prior.data.id }, 201);
    return jsonNoStore({ message: "This habit could not be confirmed. Refresh the list before retrying." }, 409);
  }
  if (result.error) return jsonNoStore({ message: "The habit could not be created." }, result.error.code === "42501" ? 403 : 503);
  return jsonNoStore({ saved: true, id: result.data.id }, 201);
}
