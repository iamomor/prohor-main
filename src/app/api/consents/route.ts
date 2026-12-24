import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { handleCareRequest } from "@/lib/care/server";
import { consentGrantSchema } from "@/lib/contracts/bondhon";
import { contractVersion, type ApiError } from "@/lib/contracts/common";
import { shusthotaMotherDb } from "@/lib/shusthota/server";

export async function POST(request: Request) {
  return handleCareRequest(request, "create-consent");
}

/**
 * Her own currently-active consent grants, newest first, so a page
 * can show what is shared right now instead of only what was shared in this
 * visit. Owner-only by construction: the RPC (mvp_care_list_consents,
 * migration 20261224030000) derives the owner from auth.uid(), requires an
 * approved mother membership whatever workspace role is active, and returns
 * only unrevoked grants inside their start/expiry window. Migration
 * 20261224110000 additionally labels each grant: `standalone: true` when no
 * care request carries it (nobody can see the record yet — never present it
 * as active sharing) and excludes grants whose only request is closed or
 * permission-revoked. Pages are aggregated server-side (50 x 200 sanity
 * bound, honest 503 past it) instead of truncating at the old 100 cap. The
 * response uses
 * the same v1 envelope and grant DTO as POST /api/consents, and every row is
 * re-validated here — including that it belongs to her — before it leaves.
 * Until the migration is applied the RPC is missing and this answers an
 * honest 503, never an empty list that would claim nothing is shared.
 */
export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  const fail = (code: ApiError["error"]["code"], status: number, message: string) =>
    jsonNoStore({ error: { code, message }, requestId } satisfies ApiError, status);
  if ([...new URL(request.url).searchParams.keys()].length > 0)
    return fail("invalid_request", 400, "This operation accepts no query parameters.");
  const auth = await shusthotaMotherDb();
  if (!auth.db || !auth.userId) {
    return auth.status === 401
      ? fail("unauthenticated", 401, "Authentication required.")
      : auth.status === 403
        ? fail("forbidden", 403, "This action is not permitted for your account.")
        : fail("unavailable", 503, "Sharing information is unavailable. Try again.");
  }
  const pageSchema = z.strictObject({
    items: z.array(consentGrantSchema).max(200),
    nextCursor: z.strictObject({ createdAt: z.string(), id: z.uuid() }).nullable(),
  });
  const collected: z.infer<typeof consentGrantSchema>[] = [];
  const seen = new Set<string>();
  let cursor: { createdAt: string; id: string } | null = null;
  for (let page = 0; page < 50; page++) {
    const result = await auth.db.rpc("mvp_care_list_consents_page", {
      p_limit: 200, p_after_created_at: cursor?.createdAt ?? null, p_after_id: cursor?.id ?? null,
    });
    if (result.error?.code === "PGRST202" && page === 0) {
      // Migration 20261224110000 not applied yet: legacy capped list.
      const legacy = await auth.db.rpc("mvp_care_list_consents");
      if (legacy.error) return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
      const parsed = z.array(consentGrantSchema).max(10000).safeParse(legacy.data);
      if (!parsed.success || parsed.data.some(grant => grant.ownerUserId !== auth.userId))
        return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
      return jsonNoStore({ data: parsed.data, requestId, contractVersion }, 200);
    }
    if (result.error) return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
    const parsed = pageSchema.safeParse(result.data);
    if (!parsed.success || parsed.data.items.some(grant => grant.ownerUserId !== auth.userId))
      return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
    for (const grant of parsed.data.items) {
      // Defence in depth: a non-standalone grant must name its active
      // request; anything else is a phantom share and never leaves.
      if (grant.standalone === false && !grant.requestId) continue;
      if (!seen.has(grant.id)) { seen.add(grant.id); collected.push(grant); }
    }
    cursor = parsed.data.nextCursor;
    if (!cursor) return jsonNoStore({ data: collected, requestId, contractVersion }, 200);
  }
  return fail("unavailable", 503, "Sharing information is unavailable. Try again.");
}
