import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginRequest, siteOrigin } from "@/lib/auth/validation";
import { publicNotificationStatus } from "@/lib/notifications/config";
import { createServerSupabase } from "@/lib/supabase/server";

const channels = ["sms", "push"] as const;
const schema = z.strictObject({ channel: z.enum(channels), optedIn: z.boolean() });
// Real provider state from env (see src/lib/notifications/config.ts). When no
// provider is configured this stays false and opt-in records the choice only;
// no delivery state is ever reported from this route.
function providers() {
  const status = publicNotificationStatus();
  return { providerConfigured: status.pushConfigured || status.smsConfigured };
}

export async function GET() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 503 : identity.status);
  const result = await db.from("notification_opt_ins").select("channel,opted_in,updated_at").eq("user_id", identity.profile.user_id);
  if (result.error) return jsonNoStore({ code: "unavailable" }, 503);
  return jsonNoStore({ ...providers(), channels: channels.map(channel => {
    const row = result.data.find(item => item.channel === channel);
    return { channel, optedIn: row?.opted_in === true, updatedAt: row?.updated_at ?? null };
  }) }, 200);
}

export async function PUT(request: Request) {
  if (!sameOriginRequest(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL))) return jsonNoStore({ code: "request-denied" }, 403);
  let input: unknown;
  try { input = await boundedJson(request, 512); } catch { return jsonNoStore({ code: "invalid-input" }, 400); }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (!db || identity.status !== 200) return jsonNoStore({ code: "session-required" }, identity.status === 200 ? 503 : identity.status);
  // When a channel can really deliver, turning it on requires its delivery
  // target to exist first: a verified phone for SMS, a stored subscription
  // for push. Turning a channel off is always allowed.
  if (parsed.data.optedIn) {
    const status = publicNotificationStatus();
    if (parsed.data.channel === "sms" && status.smsConfigured) {
      const phone = await db.from("notification_phones").select("verified_at").eq("user_id", identity.profile.user_id).maybeSingle();
      if (phone.error) return jsonNoStore({ code: "unavailable" }, 503);
      if (!phone.data?.verified_at) return jsonNoStore({ code: "phone-not-verified" }, 409);
    }
    if (parsed.data.channel === "push" && status.pushConfigured) {
      const subscriptions = await db.from("notification_push_subscriptions").select("id").eq("user_id", identity.profile.user_id).limit(1);
      if (subscriptions.error) return jsonNoStore({ code: "unavailable" }, 503);
      if (subscriptions.data.length === 0) return jsonNoStore({ code: "no-push-subscription" }, 409);
    }
  }
  const result = await db.from("notification_opt_ins").upsert({ user_id: identity.profile.user_id, channel: parsed.data.channel, opted_in: parsed.data.optedIn, updated_at: new Date().toISOString() });
  if (result.error) return jsonNoStore({ code: "unavailable" }, 503);
  return jsonNoStore({ channel: parsed.data.channel, optedIn: parsed.data.optedIn, ...providers() }, 200);
}
