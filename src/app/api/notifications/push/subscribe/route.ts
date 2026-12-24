import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { boundedJson } from "@/lib/auth/validation";
import { requireNotificationUser } from "@/lib/notifications/api";
import { readNotificationConfig } from "@/lib/notifications/config";
import { isValidPushSubscription } from "@/lib/notifications/push";

const subscribeSchema = z.strictObject({
  endpoint: z.string().max(2048),
  keys: z.strictObject({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});
const unsubscribeSchema = z.strictObject({ endpoint: z.string().max(2048) });

export async function POST(request: Request) {
  const context = await requireNotificationUser(request);
  if ("response" in context) return context.response;
  if (!readNotificationConfig().push.configured) {
    return jsonNoStore({ code: "push-not-configured" }, 503);
  }
  let input: unknown;
  try {
    input = await boundedJson(request, 4096);
  } catch {
    return jsonNoStore({ code: "invalid-input" }, 400);
  }
  const parsed = subscribeSchema.safeParse(input);
  if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
  const subscription = {
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
  };
  if (!isValidPushSubscription(subscription)) {
    return jsonNoStore({ code: "invalid-input" }, 400);
  }
  // Re-subscribing the same browser refreshes its row; the endpoint is
  // unique, and RLS plus the user_id check keep it owned by this user. If
  // the endpoint belonged to another account on this browser, the upsert
  // conflict target would touch their row, so delete-then-insert under RLS
  // (which only matches our own rows) and surface a conflict honestly.
  const { db, userId } = context;
  const existing = await db
    .from("notification_push_subscriptions")
    .select("id")
    .eq("user_id", userId)
    .eq("endpoint", subscription.endpoint)
    .maybeSingle();
  if (existing.error) return jsonNoStore({ code: "unavailable" }, 503);
  const now = new Date().toISOString();
  const result = existing.data
    ? await db
        .from("notification_push_subscriptions")
        .update({ p256dh: subscription.p256dh, auth: subscription.auth, updated_at: now })
        .eq("id", existing.data.id)
        .eq("user_id", userId)
    : await db.from("notification_push_subscriptions").insert({
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
        updated_at: now,
      });
  if (result.error) {
    // Unique-endpoint conflict: this browser was subscribed under another
    // account. The other account must turn push off there first.
    if (result.error.code === "23505") return jsonNoStore({ code: "endpoint-in-use" }, 409);
    return jsonNoStore({ code: "unavailable" }, 503);
  }
  return jsonNoStore({ code: "subscribed" }, 200);
}

export async function DELETE(request: Request) {
  const context = await requireNotificationUser(request);
  if ("response" in context) return context.response;
  let input: unknown;
  try {
    input = await boundedJson(request, 4096);
  } catch {
    return jsonNoStore({ code: "invalid-input" }, 400);
  }
  const parsed = unsubscribeSchema.safeParse(input);
  if (!parsed.success) return jsonNoStore({ code: "invalid-input" }, 400);
  const { db, userId } = context;
  const result = await db
    .from("notification_push_subscriptions")
    .delete()
    .eq("user_id", userId)
    .eq("endpoint", parsed.data.endpoint);
  if (result.error) return jsonNoStore({ code: "unavailable" }, 503);
  return jsonNoStore({ code: "unsubscribed" }, 200);
}
