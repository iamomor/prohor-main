import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";

export type NotificationApiContext = { db: SupabaseClient; userId: string };

/** Same-origin + signed-in gate shared by every notification mutation. */
export async function requireNotificationUser(
  request: Request,
): Promise<NotificationApiContext | { response: Response }> {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) {
    return { response: jsonNoStore({ code: "request-denied" }, 403) };
  }
  return readNotificationUser();
}

/** Signed-in gate for reads (GET status). */
export async function readNotificationUser(): Promise<
  NotificationApiContext | { response: Response }
> {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) {
    return {
      response: jsonNoStore(
        { code: "session-required" },
        identity.status === 200 ? 503 : identity.status,
      ),
    };
  }
  return { db, userId: identity.profile.user_id };
}
