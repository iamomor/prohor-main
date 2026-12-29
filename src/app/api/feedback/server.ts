import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity, type OwnProfile } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAdminEmail } from "../doctor-onboarding/logic";

/** Shared gate for feedback routes, mirroring doctor-onboarding: confirmed
 * identity from the cookie-bound client, same-origin writes, bounded JSON,
 * honest codes. Authorization itself lives in the database RPCs (auth.uid()
 * identity, prohor_admins for the inbox); ADMIN_EMAILS only marks the owner
 * for the bootstrap notice. After a new item is saved, the submit route
 * emails the owner a copy via ./email; the inbox routes send no email. */
export type FeedbackSession = { db: SupabaseClient; profile: OwnProfile; adminViaEnv: boolean };

export function feedbackRespond(body: unknown, status: number) {
  const response = jsonNoStore(body, status);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function feedbackFail(code: string, status: number, message: string) {
  return feedbackRespond({ error: { code, message }, requestId: crypto.randomUUID() }, status);
}

export async function feedbackSession(request: Request, write: boolean):
  Promise<{ session: FeedbackSession } | { response: ReturnType<typeof feedbackFail> }> {
  if (write && !sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return { response: feedbackFail("forbidden", 403, "This request is not permitted.") };
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status === 401)
    return { response: feedbackFail("unauthenticated", 401, "Sign in to continue.") };
  if (identity.status !== 200 || !db)
    return { response: feedbackFail("unavailable", 503, "Feedback is unavailable. Try again.") };
  const expectedAccount = request.headers.get("X-Prohor-Account");
  if (expectedAccount !== null && expectedAccount !== identity.profile.user_id)
    return { response: feedbackFail("conflict", 409, "Your signed-in account changed. Reload and review before continuing.") };
  return { session: { db, profile: identity.profile,
    adminViaEnv: isAdminEmail(identity.profile.email, process.env.ADMIN_EMAILS) } };
}

export async function feedbackBody(request: Request): Promise<unknown | null> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  try { return await boundedJson(request, 16384); } catch { return null; }
}

/** Map database outcomes without inventing success. A missing RPC means the
 * owner has not run migration 20261225040000 yet — say exactly that. */
export function feedbackRpcFailure(error: { code?: string } | null, adminViaEnv = false) {
  const code = error?.code;
  if (code === "PGRST202" || code === "42883")
    return feedbackFail("migration_pending", 503,
      "Feedback is not switched on yet. The owner still needs to run its database migration.");
  if (code === "PT429")
    return feedbackFail("rate_limited", 429,
      "You have sent several messages recently. Wait a while, then try again.");
  if (code === "42501" && adminViaEnv)
    return feedbackFail("admin_not_registered", 403,
      "Your email is in ADMIN_EMAILS, but this account is not registered in prohor_admins yet. Run the one insert shown in migration 20261224100000, then reload.");
  if (code === "42501") return feedbackFail("forbidden", 403, "This action is not permitted for your account.");
  if (code === "P0002") return feedbackFail("not_found", 404, "That feedback is unavailable.");
  if (code === "PT409" || code === "23505" || code === "40001")
    return feedbackFail("conflict", 409, "This feedback changed. Reload and review before continuing.");
  if (code === "22023" || code === "23514" || code === "23502" || code === "22P02")
    return feedbackFail("invalid_request", 400, "Review the feedback fields and try again.");
  return feedbackFail("unavailable", 503, "Feedback is unavailable. Try again.");
}
