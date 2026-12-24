import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { handleCareRequest } from "@/lib/care/server";
import { consentGrantPageSchema, consentGrantSchema } from "@/lib/contracts/bondhon";
import { contractVersion, idSchema, timestampSchema, type ApiError } from "@/lib/contracts/common";
import { shusthotaMotherDb } from "@/lib/shusthota/server";

export async function POST(request: Request) {
  return handleCareRequest(request, "create-consent");
}

const cursorSchema = z.strictObject({ createdAt: timestampSchema, id: idSchema });

/**
 * Her own currently-active consent grants, newest first, one page at a time
 * (?limit=1..100, default 50; ?cursor= from the previous page), with the
 * full active total — so "sharing now" and stop-all can walk every grant
 * instead of silently truncating at a capped list. Owner-only by
 * construction: the RPC (mvp_care_list_consents_page, migration
 * 20261224080000) derives the owner from auth.uid(), requires an approved
 * mother membership whatever workspace role is active, and returns only
 * unrevoked grants inside their start/expiry window. Every row is
 * re-validated here — including that it belongs to her — before it leaves.
 *
 * Until that migration is applied the paged RPC is missing: fall back to the
 * legacy capped list (mvp_care_list_consents, max 100) with total null and
 * no next cursor, so the client knows the count may be incomplete rather
 * than being told a false total. If neither RPC answers, an honest 503 —
 * never an empty list that would claim nothing is shared.
 */
export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  const fail = (code: ApiError["error"]["code"], status: number, message: string) =>
    jsonNoStore({ error: { code, message }, requestId } satisfies ApiError, status);
  const params = new URL(request.url).searchParams;
  const keys = [...params.keys()];
  if (keys.some(key => key !== "limit" && key !== "cursor") || new Set(keys).size !== keys.length)
    return fail("invalid_request", 400, "Use only the supported page limit and cursor.");
  const limitRaw = params.get("limit");
  const limit = limitRaw === null ? 50 : /^\d{1,3}$/.test(limitRaw) ? Number(limitRaw) : NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    return fail("invalid_request", 400, "Use a page limit between 1 and 100.");
  let cursor: z.infer<typeof cursorSchema> | null = null;
  const cursorRaw = params.get("cursor");
  if (cursorRaw !== null) {
    try { cursor = cursorSchema.parse(JSON.parse(cursorRaw)); }
    catch { return fail("invalid_request", 400, "Use the cursor from your previous sharing page."); }
  }
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) {
    return auth.status === 401
      ? fail("unauthenticated", 401, "Authentication required.")
      : auth.status === 403
        ? fail("forbidden", 403, "This action is not permitted for your account.")
        : fail("unavailable", 503, "Sharing information is unavailable. Try again.");
  }
  const paged = await auth.db.rpc("mvp_care_list_consents_page", {
    p_limit: limit,
    p_after_created_at: cursor?.createdAt ?? null,
    p_after_id: cursor?.id ?? null,
  });
  if (!paged.error) {
    const parsed = consentGrantPageSchema.safeParse(paged.data);
    if (!parsed.success || parsed.data.items.length > limit
      || parsed.data.items.some(grant => grant.ownerUserId !== auth.userId)
      || (parsed.data.nextCursor !== null && !cursorSchema.safeParse(safeJson(parsed.data.nextCursor)).success))
      return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
    return jsonNoStore({ data: parsed.data, requestId, contractVersion }, 200);
  }
  if (paged.error.code !== "PGRST202" && paged.error.code !== "42883")
    return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
  // Paged RPC not applied yet: legacy capped list, honestly labelled.
  if (cursor) return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
  const legacy = await auth.db.rpc("mvp_care_list_consents");
  if (legacy.error) return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
  const parsedLegacy = z.array(consentGrantSchema).max(100).safeParse(legacy.data);
  if (!parsedLegacy.success || parsedLegacy.data.some(grant => grant.ownerUserId !== auth.userId))
    return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
  return jsonNoStore({
    data: { items: parsedLegacy.data.slice(0, limit), total: null, nextCursor: null },
    requestId, contractVersion,
  }, 200);
}

function safeJson(value: string): unknown {
  try { return JSON.parse(value); } catch { return null; }
}
