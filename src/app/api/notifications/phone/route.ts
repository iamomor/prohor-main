import { jsonNoStore } from "@/lib/api-response";
import { requireNotificationUser } from "@/lib/notifications/api";

// Remove the verified phone and turn SMS opt-in off with it, so no state is
// left where SMS looks enabled but has nowhere to go.
export async function DELETE(request: Request) {
  const context = await requireNotificationUser(request);
  if ("response" in context) return context.response;
  const { db, userId } = context;
  const removed = await db.from("notification_phones").delete().eq("user_id", userId);
  if (removed.error) return jsonNoStore({ code: "unavailable" }, 503);
  const optOut = await db.from("notification_opt_ins").upsert({
    user_id: userId,
    channel: "sms",
    opted_in: false,
    updated_at: new Date().toISOString(),
  });
  if (optOut.error) return jsonNoStore({ code: "unavailable" }, 503);
  return jsonNoStore({ code: "phone-removed" }, 200);
}
