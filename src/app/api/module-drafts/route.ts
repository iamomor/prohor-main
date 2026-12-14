import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { moduleDraftSchema } from "@/lib/contracts/module-drafts";
import { createServerSupabase } from "@/lib/supabase/server";

export async function GET() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 503 : identity.status);
  const result = await db.from("account_module_drafts").select("module,payload,updated_at").eq("user_id", identity.profile.user_id);
  if (result.error) return jsonNoStore({ code: "unavailable" }, 503);
  return jsonNoStore({ userId: identity.profile.user_id, drafts: result.data }, 200);
}

export async function PUT(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ code: "request-denied" }, 403);
  let input: unknown;
  try { input = await boundedJson(request, 64000); } catch { return jsonNoStore({ code: "invalid-input" }, 400); }
  const parsed = moduleDraftSchema.safeParse(input);
  if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 503 : identity.status);
  if (request.headers.get("X-Prohor-Account") !== identity.profile.user_id) return jsonNoStore({ code: "account-changed" }, 409);
  if (parsed.data.module === "poth" && typeof input === "object" && input !== null && "payload" in input &&
      typeof input.payload === "object" && input.payload !== null && !("checklist" in input.payload)) {
    const stored = await db.from("account_module_drafts").select("module,payload").eq("user_id", identity.profile.user_id).eq("module", "poth").maybeSingle();
    if (stored.error) return jsonNoStore({ code: "save-unconfirmed" }, 503);
    if (stored.data) {
      const prior = moduleDraftSchema.safeParse(stored.data);
      if (!prior.success || prior.data.module !== "poth") return jsonNoStore({ code: "save-unconfirmed" }, 503);
      parsed.data.payload.checklist = prior.data.payload.checklist;
    }
  }
  const result = await db.from("account_module_drafts").upsert({
    user_id: identity.profile.user_id, ...parsed.data, updated_at: new Date().toISOString(),
  });
  return result.error ? jsonNoStore({ code: "save-unconfirmed" }, 503) : jsonNoStore({ saved: true }, 200);
}
