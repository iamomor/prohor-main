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
 * construction: the RPC (mvp_care_list_consents_page) derives the owner
 * from auth.uid(), requires an approved mother membership whatever
 * workspace role is active, and returns only unrevoked grants inside their
 * start/expiry window. Migration 20261224110000 additionally labels each
 * grant: `standalone: true` when no care request carries it (nobody can see
 * the record yet — never present it as active sharing), names the carrying
 * request otherwise, and excludes grants whose only request is closed or
 * permission-revoked. Every row is re-validated here — including that it
 * belongs to her — before it leaves, and a non-standalone grant that names
 * no request is a phantom share and never leaves.
 *
 * The two migrations that define the paged RPC return slightly different
 * shapes (20261224100000: { items, total, nextCursor: string }, limit
 * 1..100; 20261224110000: { items, nextCursor: object } with the
 * standalone/requestId labels, limit 1..200), so this route accepts either
 * shape, walks every RPC page server-side (50 x 100 sanity bound, honest
 * 503 past it) instead of truncating, then serves the requested page with
 * the exact filtered total.
 *
 * Until a paged-RPC migration is applied the RPC is missing: fall back to
 * the legacy capped list (mvp_care_list_consents, max 100) with total null
 * and no next cursor, so the client knows the count may be incomplete
 * rather than being told a false total. If neither RPC answers, an honest
 * 503 — never an empty list that would claim nothing is shared.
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
  // Defence in depth: a non-standalone grant must name its active request;
  // anything else is a phantom share and never leaves.
  const isPhantom = (grant: z.infer<typeof consentGrantSchema>) =>
    grant.standalone === false && !grant.requestId;
  const rpcPageSchema = z.strictObject({
    items: z.array(consentGrantSchema).max(200),
    total: z.number().int().min(0).nullable().optional(),
    nextCursor: z.union([z.string().min(1).max(2048), cursorSchema]).nullable(),
  });
  const collected: z.infer<typeof consentGrantSchema>[] = [];
  const seen = new Set<string>();
  let rpcCursor: { createdAt: string; id: string } | null = null;
  for (let page = 0; page < 50; page++) {
    const result = await auth.db.rpc("mvp_care_list_consents_page", {
      p_limit: 100, p_after_created_at: rpcCursor?.createdAt ?? null, p_after_id: rpcCursor?.id ?? null,
    });
    if (result.error) {
      if (page !== 0 || (result.error.code !== "PGRST202" && result.error.code !== "42883"))
        return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
      // Paged RPC not applied yet: legacy capped list, honestly labelled.
      if (cursor) return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
      const legacy = await auth.db.rpc("mvp_care_list_consents");
      if (legacy.error) return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
      const parsedLegacy = z.array(consentGrantSchema).max(10000).safeParse(legacy.data);
      if (!parsedLegacy.success || parsedLegacy.data.some(grant => grant.ownerUserId !== auth.userId))
        return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
      return jsonNoStore({
        data: {
          items: parsedLegacy.data.filter(grant => !isPhantom(grant)).slice(0, limit),
          total: null, nextCursor: null,
        },
        requestId, contractVersion,
      }, 200);
    }
    const parsed = rpcPageSchema.safeParse(result.data);
    if (!parsed.success || parsed.data.items.some(grant => grant.ownerUserId !== auth.userId))
      return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
    for (const grant of parsed.data.items) {
      if (isPhantom(grant)) continue;
      if (!seen.has(grant.id)) { seen.add(grant.id); collected.push(grant); }
    }
    const next = parsed.data.nextCursor;
    if (next === null) {
      // Every grant collected: serve the requested page with the exact
      // filtered total, so no caller ever sees a silently truncated list.
      const afterCursor = cursor === null ? collected : collected.filter(grant => {
        const at = Date.parse(grant.createdAt), cursorAt = Date.parse(cursor.createdAt);
        return at < cursorAt || (at === cursorAt && grant.id < cursor.id);
      });
      const items = afterCursor.slice(0, limit);
      const last = items[items.length - 1];
      const data = {
        items,
        total: collected.length,
        nextCursor: afterCursor.length > limit && last
          ? JSON.stringify({ createdAt: last.createdAt, id: last.id })
          : null,
      };
      if (!consentGrantPageSchema.safeParse(data).success)
        return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
      return jsonNoStore({ data, requestId, contractVersion }, 200);
    }
    const nextCursor = typeof next === "string"
      ? cursorSchema.safeParse(safeJson(next))
      : { success: true as const, data: next };
    if (!nextCursor.success
      || (rpcCursor !== null && nextCursor.data.createdAt === rpcCursor.createdAt && nextCursor.data.id === rpcCursor.id))
      return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
    rpcCursor = nextCursor.data;
  }
  return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
}

function safeJson(value: string): unknown {
  try { return JSON.parse(value); } catch { return null; }
}
