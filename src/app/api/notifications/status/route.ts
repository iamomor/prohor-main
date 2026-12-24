import { jsonNoStore } from "@/lib/api-response";
import { readNotificationUser } from "@/lib/notifications/api";
import { publicNotificationStatus } from "@/lib/notifications/config";
import { maskPhone } from "@/lib/notifications/otp";

// Honest configuration state for the UI. A channel is reported configured
// only when its provider env is complete, the dispatch service key exists,
// AND the storage tables are actually present (migration applied) — so the
// toggle never promises a message that cannot be stored or sent.
export async function GET() {
  const context = await readNotificationUser();
  if ("response" in context) return context.response;
  const { db, userId } = context;
  const status = publicNotificationStatus();

  const [subscriptions, phone] = await Promise.all([
    db.from("notification_push_subscriptions").select("id").eq("user_id", userId),
    db
      .from("notification_phones")
      .select("phone_e164,verified_at")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const storageReady = !subscriptions.error && !phone.error;

  return jsonNoStore(
    {
      pushConfigured: status.pushConfigured && storageReady,
      smsConfigured: status.smsConfigured && storageReady,
      vapidPublicKey: storageReady ? status.vapidPublicKey : null,
      storageReady,
      pushDevices: storageReady ? subscriptions.data.length : 0,
      phone:
        storageReady && phone.data
          ? { masked: maskPhone(phone.data.phone_e164), verifiedAt: phone.data.verified_at }
          : null,
    },
    200,
  );
}
