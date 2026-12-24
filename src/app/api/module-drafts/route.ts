import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { moduleDraftSchema } from "@/lib/contracts/module-drafts";
import { strictPlanSchema } from "@/features/poth/poth-plan";
import { createServerSupabase } from "@/lib/supabase/server";

// A full Poth plan (20 long Bangla questions, places, notes) is legitimately
// larger than the old 64KB cap, which made the most carefully prepared plans
// the ones that could never save. 300KB still bounds abuse; the strict plan
// schema bounds the actual content.
const MAX_DRAFT_BYTES = 300_000;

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
  try { input = await boundedJson(request, MAX_DRAFT_BYTES); }
  catch { return jsonNoStore({ code: "payload-too-large" }, 413); }
  const parsed = moduleDraftSchema.safeParse(input);
  if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
  // Reading salvages older/seeded plans so the page never dies on one bad
  // field; writing stays strict so stored plans are always well-formed.
  if (parsed.data.module === "poth") {
    const rawPayload = (input as { payload?: unknown }).payload;
    if (!strictPlanSchema.safeParse(rawPayload).success)
      return jsonNoStore({ code: "invalid-input" }, 400);
  }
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
  // Optimistic concurrency: a tab that loaded an older plan must not silently
  // overwrite a newer save from another tab/device. The client sends the
  // updated_at it based its edits on; a mismatch is a visible conflict.
  const baseUpdatedAt = request.headers.get("X-Prohor-Base-Updated-At");
  if (parsed.data.module === "poth" && baseUpdatedAt) {
    const stored = await db.from("account_module_drafts").select("payload,updated_at")
      .eq("user_id", identity.profile.user_id).eq("module", "poth").maybeSingle();
    if (stored.error) return jsonNoStore({ code: "save-unconfirmed" }, 503);
    if (stored.data && stored.data.updated_at !== baseUpdatedAt &&
        JSON.stringify(stored.data.payload) !== JSON.stringify(parsed.data.payload)) {
      return jsonNoStore({ code: "plan-changed-elsewhere", updatedAt: stored.data.updated_at }, 409);
    }
  }
  const updatedAt = new Date().toISOString();
  const result = await db.from("account_module_drafts").upsert({
    user_id: identity.profile.user_id, ...parsed.data, updated_at: updatedAt,
  });
  return result.error
    ? jsonNoStore({ code: "save-unconfirmed" }, 503)
    : jsonNoStore({ saved: true, updatedAt }, 200);
}
