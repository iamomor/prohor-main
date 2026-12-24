import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson, sameOriginPost, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createDiaryEntryRequestSchema } from "@/lib/contracts/wellness";
import { futureTimestamp, shusthotaMotherDb, shusthotaRateLimited } from "@/lib/shusthota/server";
import { recordDateWithinBounds, RECORD_DATE_MESSAGE } from "@/features/shusthota/server-limits";

// Private diary: owner-only by RLS, never in consent scopes, AI context or
// provider projections. Mother means an approved mother membership, whatever
// workspace role is currently active (shusthotaMotherDb).

// History pagination: ?limit= (1-100, default 100) and ?offset= page through
// the whole diary instead of silently truncating at the newest 100 pages.
// The response shape stays { entries } so existing clients keep working; a
// full page means there may be older pages, a short page is the end.
// Returns null for malformed parameters (repeated, negative, non-integer,
// or a limit outside 1-100).
const MAX_PAGE_SIZE = 100;
function parsePage(request: Request): { limit: number; offset: number } | null {
  const params = new URL(request.url).searchParams;
  const read = (name: string, fallback: number): number | null => {
    const values = params.getAll(name);
    if (values.length === 0) return fallback;
    if (values.length > 1 || !/^\d+$/.test(values[0])) return null;
    const value = Number(values[0]);
    return Number.isSafeInteger(value) ? value : null;
  };
  const limit = read("limit", MAX_PAGE_SIZE);
  const offset = read("offset", 0);
  if (limit === null || offset === null || limit < 1 || limit > MAX_PAGE_SIZE) return null;
  return { limit, offset };
}

export async function GET(request: Request) {
  const page = parsePage(request);
  if (page === null) return jsonNoStore({ message: "Use a valid diary page." }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to open your diary." }, auth.status);
  const result = await auth.db.from("wellness_diary_entries")
    // Exact count rides along so clients can say "showing X of Y" and know
    // whether older pages exist without probing past the end.
    .select("id,text,occurred_at,privacy,created_at", { count: "exact" })
    // id breaks occurred_at ties so offset pages never repeat or skip a page.
    .order("occurred_at", { ascending: false }).order("id", { ascending: false })
    .range(page.offset, page.offset + page.limit - 1);
  // A page past the end is an empty page, not an error; the total still
  // answers honestly via a count-only read.
  if (result.error?.code === "PGRST103") {
    const counted = await auth.db.from("wellness_diary_entries")
      .select("id", { count: "exact", head: true });
    if (counted.error || counted.count === null)
      return jsonNoStore({ message: "Your diary is unavailable. Try again." }, 503);
    return jsonNoStore({ entries: [], total: counted.count }, 200);
  }
  if (result.error || result.count === null) return jsonNoStore({ message: "Your diary is unavailable. Try again." }, 503);
  return jsonNoStore({ entries: result.data, total: result.count }, 200);
}

// The retry_key column arrives with migration 20261224010000. Until that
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
  // the key travels in the Idempotency-Key header (same pattern as
  // /api/wellness). A retry with the same key and the same page returns the
  // first entry instead of creating a duplicate page.
  const retryKey = request.headers.get("idempotency-key");
  if (retryKey !== null && !z.uuid().safeParse(retryKey).success)
    return jsonNoStore({ message: "The retry key is invalid. Reload and try again." }, 400);
  let raw: unknown;
  try { raw = await boundedJson(request, 48_000); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = createDiaryEntryRequestSchema.safeParse(raw);
  if (!parsed.success || futureTimestamp(parsed.data.occurredAt))
    return jsonNoStore({ message: "Write 1 to 10,000 characters and use a time that is not in the future." }, 400);
  // A typo'd year must not silently bury a page where she will never find it.
  if (!recordDateWithinBounds(parsed.data.occurredAt))
    return jsonNoStore({ message: RECORD_DATE_MESSAGE.bn }, 400);
  // The contract schema trims, which would eat the blank lines she typed at
  // the start or end of the page. Her page is stored exactly as written:
  // validation above already proved the trimmed text is 1-10,000 characters,
  // and the raw text is capped at the same 10,000 the editor allows. The
  // database check (btrim length 1-10,000) accepts this shape.
  const rawText = (raw as { text?: unknown }).text;
  const text = typeof rawText === "string" && rawText.length <= 10_000 && rawText.trim().length >= 1
    ? rawText
    : parsed.data.text;
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) return jsonNoStore({ message: "Sign in as a mother to save your diary." }, auth.status);
  const limited = shusthotaRateLimited(auth.userId, "shusthota-diary-write", 20);
  if (limited) return limited;
  const entry = { text, occurred_at: parsed.data.occurredAt };
  // The generated Supabase types predate the retry_key column (migration
  // 20261224010000), so type the payload with the column added locally and
  // narrow-cast only this insert object to the generated entry shape. The
  // runtime payload still carries retry_key when a key was supplied.
  type DiaryEntryInsert = typeof entry & { retry_key?: string };
  const payload: DiaryEntryInsert = retryKey === null ? entry : { ...entry, retry_key: retryKey };
  let result = await auth.db.from("wellness_diary_entries")
    .insert(payload as typeof entry)
    .select("id").single();
  if (result.error && retryKey !== null && isMissingRetryKeyColumn(result.error)) {
    // Migration not applied yet: the first insert definitely did not
    // commit, so save without idempotency protection, as before the fix.
    // Protection switches itself on once the migration lands.
    result = await auth.db.from("wellness_diary_entries").insert(entry).select("id").single();
  }
  if (result.error?.code === "23505" && retryKey !== null) {
    // The (owner, retry_key) unique index fired: this submission already
    // landed. Confirm it was the same page before reporting success.
    const prior = await auth.db.from("wellness_diary_entries")
      .select("id,text,occurred_at")
      .eq("owner_user_id", auth.userId).eq("retry_key", retryKey).maybeSingle();
    if (prior.error) return jsonNoStore({ message: "Saving is unavailable. Your entry was not saved." }, 503);
    if (prior.data
      && Date.parse(prior.data.occurred_at) === Date.parse(parsed.data.occurredAt)
      && prior.data.text === text)
      return jsonNoStore({ saved: true, id: prior.data.id }, 201);
    return jsonNoStore({ message: "This entry could not be confirmed. Check your diary." }, 409);
  }
  if (result.error) {
    const status = result.error.code === "42501" ? 403 : result.error.code === "23514" ? 400 : 503;
    return jsonNoStore({ message: status === 403 ? "The diary is available to confirmed mother accounts." : status === 400 ? "Check the entry and try again." : "Saving is unavailable. Your entry was not saved." }, status);
  }
  return jsonNoStore({ saved: true, id: result.data.id }, 201);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Delete one of her own diary entries. Same-origin + confirmed-mother auth
// mirror POST; row-level security (wellness_diary_entries_owner_delete,
// migration 20261223200000) scopes the delete to the owner's own entries,
// so an id belonging to someone else deletes nothing and answers 404. The
// diary stays owner-only: nothing here shares or logs the entry text.
export async function DELETE(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ message: "Request rejected." }, 403);
  const ids = new URL(request.url).searchParams.getAll("id");
  if (ids.length !== 1 || !UUID_PATTERN.test(ids[0])) return jsonNoStore({ message: "Use a valid diary entry." }, 400);
  const auth = await shusthotaMotherDb();
  if (!auth.db) return jsonNoStore({ message: "Sign in as a mother to delete a diary entry." }, auth.status);
  const result = await auth.db.from("wellness_diary_entries").delete().eq("id", ids[0]).select("id");
  if (result.error) {
    // 42501 = no DELETE grant/policy yet (migration 20261223200000 not
    // applied): say so honestly instead of pretending the entry was deleted.
    return jsonNoStore(
      { message: result.error.code === "42501" ? "Deleting a diary entry is not available yet. Your entry was not deleted." : "Deleting is temporarily unavailable. Your entry was not deleted." },
      503,
    );
  }
  if (!result.data || result.data.length === 0) return jsonNoStore({ message: "That diary entry could not be found." }, 404);
  return jsonNoStore({ deleted: true, id: ids[0] }, 200);
}
