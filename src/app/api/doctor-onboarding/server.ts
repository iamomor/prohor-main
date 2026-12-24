import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity, type OwnProfile } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAdminEmail } from "./logic";

/** Shared gate for doctor-onboarding routes: confirmed identity from the
 * cookie-bound client, same-origin writes, bounded JSON, honest codes.
 * Authorization itself lives in the database RPCs (admin table, own-row
 * checks); ADMIN_EMAILS only marks the owner for the bootstrap notice. */
export type DoctorSession = { db: SupabaseClient; profile: OwnProfile; adminViaEnv: boolean };

export function doctorRespond(body: unknown, status: number) {
  const response = jsonNoStore(body, status);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export function doctorFail(code: string, status: number, message: string) {
  return doctorRespond({ error: { code, message }, requestId: crypto.randomUUID() }, status);
}

export async function doctorSession(request: Request, write: boolean):
  Promise<{ session: DoctorSession } | { response: ReturnType<typeof doctorFail> }> {
  if (write && !sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return { response: doctorFail("forbidden", 403, "This request is not permitted.") };
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status === 401)
    return { response: doctorFail("unauthenticated", 401, "Sign in to continue.") };
  if (identity.status !== 200 || !db)
    return { response: doctorFail("unavailable", 503, "Doctor onboarding is unavailable. Try again.") };
  const expectedAccount = request.headers.get("X-Prohor-Account");
  if (expectedAccount !== null && expectedAccount !== identity.profile.user_id)
    return { response: doctorFail("conflict", 409, "Your signed-in account changed. Reload and review before continuing.") };
  return { session: { db, profile: identity.profile,
    adminViaEnv: isAdminEmail(identity.profile.email, process.env.ADMIN_EMAILS) } };
}

export async function doctorBody(request: Request): Promise<unknown | null> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  try { return await boundedJson(request, 8192); } catch { return null; }
}

/** Map database outcomes without inventing success. A missing RPC means the
 * owner has not run migration 20261224100000 yet — say exactly that. */
export function doctorRpcFailure(error: { code?: string } | null) {
  const code = error?.code;
  if (code === "PGRST202" || code === "42883")
    return doctorFail("migration_pending", 503,
      "Doctor onboarding is not switched on yet. The owner still needs to run its database migration.");
  if (code === "42501") return doctorFail("forbidden", 403, "This action is not permitted for your account.");
  if (code === "P0002") return doctorFail("not_found", 404, "That application is unavailable.");
  if (code === "PT409" || code === "23505" || code === "40001")
    return doctorFail("conflict", 409, "This application changed. Reload and review before continuing.");
  if (code === "22023" || code === "23514" || code === "23502" || code === "22P02")
    return doctorFail("invalid_request", 400, "Review the application fields and try again.");
  return doctorFail("unavailable", 503, "Doctor onboarding is unavailable. Try again.");
}
