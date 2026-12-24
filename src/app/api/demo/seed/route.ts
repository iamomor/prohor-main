import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import { emptyPlan } from "@/features/poth/poth-plan";
import { moduleDraftSchema } from "@/lib/contracts/module-drafts";
import { createHash } from "node:crypto";
import { DEFAULT_ACCESS_PREFERENCES } from "@/lib/contracts/adapt";
import { createSupportRequestRequestSchema } from "@/lib/contracts/bondhon";
import { patchPreferences } from "@/features/adapt/server/preferences";
import { isDemoAccount } from "@/lib/demo-accounts";

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ code: "request-denied" }, 403);
  // Seeding can grant the demo-provider permission, so it must never happen
  // from an accidental tap or a bare POST: the client sends confirm:true
  // only after the explicit confirmation dialog.
  const body = await request.json().catch(() => null) as { confirm?: unknown } | null;
  if (body?.confirm !== true) return jsonNoStore({ code: "confirmation-required" }, 400);
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 503 : identity.status);
  if (!isDemoAccount(identity.profile.user_id)) return jsonNoStore({ code: "demo-account-required" }, 403);
  const rows = [
    { module: "barta", payload: { question: "গর্ভকালীন সাক্ষাতের আগে কী কী প্রশ্ন লিখে রাখতে পারি?" } },
    { module: "poth", payload: { ...emptyPlan, demoSample: true, purpose: "checkup", questions: ["সাক্ষাতে কী কী কাগজ নিয়ে আসব?", "লিখিত ব্যাখ্যা ও বাড়তি সময় পাওয়া যাবে কি?"] } },
    // No shonket row: a seeded sample sentence must never sit in her account
    // draft as if she wrote it. The wizard shows an example placeholder only.
    { module: "bujhi", payload: { label: "Fictional sample · Hemoglobin", value: "11.4", unit: "g/dL", observedOn: "2025-01-14" } },
  ].map(row => ({ user_id: identity.profile.user_id, ...moduleDraftSchema.parse(row) }));
  const result = await db.from("account_module_drafts").upsert(rows, { onConflict: "user_id,module", ignoreDuplicates: true });
  if (result.error) return jsonNoStore({ code: "seed-unconfirmed" }, 503);
  const preferences = await db.from("access_preferences").select("user_id").eq("user_id", identity.profile.user_id).maybeSingle();
  if (preferences.error) return jsonNoStore({ code: "preferences-unavailable" }, 503);
  if (!preferences.data) {
    try { await patchPreferences(db, DEFAULT_ACCESS_PREFERENCES, { check: true, updatedAt: null }); }
    catch { return jsonNoStore({ code: "preferences-unconfirmed" }, 503); }
  }
  // Remove a sample sentence an older seed planted in her shonket draft, so
  // it cannot resurrect in the wizard. Only the exact seeded text is removed.
  const priorShonket = await db.from("account_module_drafts").select("payload")
    .eq("user_id", identity.profile.user_id).eq("module", "shonket").maybeSingle();
  if (!priorShonket.error && priorShonket.data &&
      (priorShonket.data.payload as { message?: unknown } | null)?.message ===
        "নমুনা সাধারণ সাক্ষাতের প্রস্তুতিতে লিখিত যোগাযোগের সাহায্য চাই।") {
    await db.from("account_module_drafts").delete()
      .eq("user_id", identity.profile.user_id).eq("module", "shonket");
  }
  if (identity.profile.role === "mother") {
    const stamp = await db.from("account_module_drafts").select("created_at").eq("user_id", identity.profile.user_id).eq("module", "barta").single();
    if (stamp.error) return jsonNoStore({ code: "seed-unconfirmed" }, 503);
    const expiresAt = new Date(Date.parse(stamp.data.created_at) + 29 * 86400000).toISOString();
    if (Date.parse(expiresAt) <= Date.now()) return jsonNoStore({ code: "sample-permission-expired" }, 409);
    const recipients = (process.env.PROHOR_DEMO_PROVIDER_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean);
    for (const recipientUserId of recipients) {
      const hash = createHash("sha256").update(`showcase-v1:${identity.profile.user_id}:${recipientUserId}`).digest("hex");
      const key = `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`;
      const payload = createSupportRequestRequestSchema.parse({ recipientUserId, purpose: "Synthetic showcase visit preparation",
        message: "BON-26: কৃত্রিম সাক্ষাতের প্রস্তুতি। অনুগ্রহ করে লিখিতভাবে নমুনা উত্তর দিন।", method: "text",
        consentGrantIds: [], reviewConfirmed: true, coordination: { termsVersion: "bondhon-demo-2026-11-19",
          expiresAt, allowReplies: true, language: "bn", accommodations: ["written"], records: [] } });
      const saved = await db.rpc("mvp_care_create_coordinated_request", { p_payload: payload, p_idempotency_key: key });
      if (saved.error) return jsonNoStore({ code: "request-unconfirmed" }, 503);
    }
  }
  return jsonNoStore({ saved: true, role: identity.profile.role }, 200);
}
