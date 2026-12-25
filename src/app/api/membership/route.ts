import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { checkUserRateLimit } from "@/features/shusthota/server-limits";
import { demoPlan } from "@/lib/membership/catalog";
import { membershipAction, membershipAudience } from "@/lib/membership/entitlements";
import { readEffectiveMembership } from "@/lib/membership/server";

export const dynamic = "force-dynamic";

async function handle(request: Request, write: boolean) {
  if (write && !sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ code: "forbidden" }, 403);
  try {
    const db = await createServerSupabase();
    const identity = await readIdentity(db);
    if (identity.status === 401) return jsonNoStore({ code: "unauthenticated" }, 401);
    if (!db || identity.status !== 200) return jsonNoStore({ code: "unavailable" }, 503);
    const account = identity.profile.user_id;
    let audience: "mother" | "doctor";
    let operation: Parameters<typeof readEffectiveMembership>[2];

    if (write) {
      if (request.headers.get("X-Prohor-Account") !== account)
        return jsonNoStore({ code: "account_changed" }, 409);
      let body: unknown;
      try { body = await boundedJson(request, 512); } catch { return jsonNoStore({ code: "invalid_request" }, 400); }
      const parsed = membershipAction.safeParse(body);
      if (!parsed.success) return jsonNoStore({ code: "invalid_request" }, 400);
      operation = parsed.data;
      audience = parsed.data.audience;
      if (operation.action === "activate" && demoPlan(operation.planId)?.audience !== audience)
        return jsonNoStore({ code: "invalid_request" }, 400);
      const retryAfter = checkUserRateLimit(`user:${account}`, { name: "membership-write", max: 12 });
      if (retryAfter) {
        const response = jsonNoStore({ code: "rate_limited" }, 429);
        response.headers.set("Retry-After", String(retryAfter));
        return response;
      }
    } else {
      const parsed = membershipAudience.safeParse(new URL(request.url).searchParams.get("audience"));
      if (!parsed.success) return jsonNoStore({ code: "invalid_request" }, 400);
      audience = parsed.data;
    }

    const result = await readEffectiveMembership(db, audience, operation);
    if (result.membership) return jsonNoStore({ membership: result.membership, account }, 200);
    // A deployment whose open-demo migration has not run yet still has the
    // old allowlist RPC: say so honestly instead of blaming the account.
    if (result.error === "42501" && result.message?.includes("enrollment"))
      return jsonNoStore({ code: "demo_unavailable" }, 503);
    if (result.error === "42501") return jsonNoStore({ code: "ineligible" }, 403);
    if (result.error === "PT409") return jsonNoStore({ code: "already_used" }, 409);
    if (result.error === "22023") return jsonNoStore({ code: "invalid_request" }, 400);
    return jsonNoStore({ code: "unavailable" }, 503);
  } catch {
    return jsonNoStore({ code: "unavailable" }, 503);
  }
}

export function GET(request: Request) { return handle(request, false); }
export function POST(request: Request) { return handle(request, true); }
