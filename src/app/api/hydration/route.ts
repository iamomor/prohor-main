import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { hydrationGetQuerySchema, hydrationRequestSchema } from "@/lib/contracts/shusthota-p1";
import { futureTimestamp, shusthotaMotherDb, shusthotaRateLimited } from "@/lib/shusthota/server";
import { recordDateWithinBounds, RECORD_DATE_MESSAGE } from "@/features/shusthota/server-limits";

function dhakaDayBounds() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "2000";
  const start = Date.parse(`${get("year")}-${get("month")}-${get("day")}T00:00:00+06:00`);
  return { start: new Date(start).toISOString(), end: new Date(start + 86_400_000).toISOString() };
}

// History pagination: ?offset= pages of 100 with the response shape unchanged,
// so clients loop pages until a short page instead of truncating at 100 rows.
// The strict query schema only knows scope, so offset is parsed and removed
// manually before the schema sees the remaining parameters.
const PAGE_SIZE = 100;
function parseOffset(searchParams: URLSearchParams): number | null {
  const values = searchParams.getAll("offset");
  if (values.length === 0) return 0;
  if (values.length > 1 || !/^\d+$/.test(values[0])) return null;
  const offset = Number(values[0]);
  return Number.isSafeInteger(offset) ? offset : null;
}

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const offset = parseOffset(searchParams);
  if (offset === null) return jsonNoStore({ message: "Use a valid history page." }, 400);
  if (searchParams.getAll("scope").length > 1) return jsonNoStore({ message: "Use the supported hydration history filter." }, 400);
  const queryParameters = Object.fromEntries([...searchParams.entries()].filter(([key]) => key !== "offset"));
  const parsedQuery = hydrationGetQuerySchema.safeParse(queryParameters);
  if (!parsedQuery.success) return jsonNoStore({ message: "Use the supported hydration history filter." }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to view hydration entries." }, auth.status);
  const scope = parsedQuery.data.scope;
  let dbQuery = auth.db.from("hydration_entries").select("id,amount_ml,occurred_at,created_at");
  if (scope !== "history") {
    const bounds = dhakaDayBounds();
    dbQuery = dbQuery.gte("occurred_at", bounds.start).lt("occurred_at", bounds.end);
  }
  const result = await dbQuery.order("occurred_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  // A page past the end is an empty page, not an error.
  if (result.error?.code === "PGRST103") return jsonNoStore({ entries: [] }, 200);
  if (result.error) return jsonNoStore({ message: "Hydration entries are temporarily unavailable." }, 503);
  return jsonNoStore({ entries: result.data }, 200);
}

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  let raw: unknown;
  try { raw = await boundedJson(request, 8192); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = hydrationRequestSchema.safeParse(raw);
  if (!parsed.success || futureTimestamp(parsed.data.occurredAt)) return jsonNoStore({ message: "Check the amount and timestamp." }, 400);
  // A typo'd year must not silently bury an entry where she will never find it.
  if (!recordDateWithinBounds(parsed.data.occurredAt)) return jsonNoStore({ message: RECORD_DATE_MESSAGE.bn }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to add hydration." }, auth.status);
  const limited = shusthotaRateLimited(auth.userId, "shusthota-hydration-write", 60);
  if (limited) return limited;
  const input = parsed.data;
  const result = await auth.db.from("hydration_entries").insert({ amount_ml: input.amountMl, occurred_at: input.occurredAt, retry_key: input.retryKey }).select("id").single();
  if (result.error?.code === "23505") {
    const prior = await auth.db.from("hydration_entries").select("id,amount_ml,occurred_at").eq("retry_key", input.retryKey).maybeSingle();
    if (!prior.error && prior.data?.amount_ml === input.amountMl && Date.parse(prior.data.occurred_at) === Date.parse(input.occurredAt))
      return jsonNoStore({ saved: true, id: prior.data.id }, 201);
    return jsonNoStore({ message: "This entry could not be confirmed. Check your history." }, 409);
  }
  if (result.error) return jsonNoStore({ message: result.error.code === "42501" ? "Hydration is available to confirmed mother accounts." : "Saving is temporarily unavailable." }, result.error.code === "42501" ? 403 : 503);
  return jsonNoStore({ saved: true, id: result.data.id }, 201);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Undo one mistaken pour. Same-origin + confirmed-mother auth mirror POST;
// row-level security (hydration_entries_owner_delete, migration
// 20261223200000) scopes the delete to the owner's own entries, so an id
// belonging to someone else deletes nothing. Deleting is idempotent: a
// retry after the entry is already gone (lost response, double tap)
// still answers success, because the desired state already holds.
export async function DELETE(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const ids = new URL(request.url).searchParams.getAll("id");
  if (ids.length !== 1 || !UUID_PATTERN.test(ids[0])) return jsonNoStore({ message: "Use a valid water entry." }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to remove hydration." }, auth.status);
  const result = await auth.db.from("hydration_entries").delete().eq("id", ids[0]).select("id");
  if (result.error) {
    // 42501 = no DELETE grant/policy yet (migration 20261223200000 not
    // applied): say so honestly instead of pretending the entry was removed.
    return jsonNoStore(
      { message: result.error.code === "42501" ? "Removing a water entry is not available yet. Your entry was not removed." : "Removing is temporarily unavailable. Your entry was not removed." },
      503,
    );
  }
  // Zero rows deleted means the entry is already gone (or was never
  // hers): the end state the caller asked for holds either way.
  return jsonNoStore({ deleted: true, id: ids[0] }, 200);
}
