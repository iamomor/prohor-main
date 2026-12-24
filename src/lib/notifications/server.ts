import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readNotificationConfig } from "./config";
import {
  notifyUserWithDeps,
  type NotifyEventKind,
  type NotifyResult,
  type NotifyTargets,
} from "./notify-core";
import { sendWebPush } from "./push";
import { sendSms } from "./sms";

export type { NotifyEventKind, NotifyResult } from "./notify-core";

/**
 * COORDINATOR INTEGRATION POINTS — call notifyUser() AFTER the underlying
 * Bondhon write has succeeded (never before, never instead of it), e.g.:
 *
 *   import { notifyUser } from "@/lib/notifications/server";
 *   // care-request created        -> await notifyUser(recipientUserId, "bondhon-request");
 *   // provider/mother reply saved -> await notifyUser(otherUserId, "bondhon-message");
 *   // support task assigned       -> await notifyUser(assigneeUserId, "bondhon-task");
 *
 * It never throws and never blocks the care flow on provider health: when
 * VAPID/SMS env or the dispatch service key is absent it returns
 * "not-configured" outcomes and sends nothing. Await it (or `void` it) —
 * the result is for logs/QA only; never show "delivered" to a user from it,
 * because push/SMS acceptance is not proof the person saw anything.
 */

function dispatchClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NOTIFICATIONS_SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadTargets(db: SupabaseClient, userId: string): Promise<NotifyTargets | null> {
  const [optIns, subscriptions, phone] = await Promise.all([
    db.from("notification_opt_ins").select("channel,opted_in").eq("user_id", userId),
    db
      .from("notification_push_subscriptions")
      .select("id,endpoint,p256dh,auth")
      .eq("user_id", userId),
    db
      .from("notification_phones")
      .select("phone_e164,verified_at")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (optIns.error || subscriptions.error || phone.error) return null;
  return {
    pushOptedIn: optIns.data.some(row => row.channel === "push" && row.opted_in === true),
    smsOptedIn: optIns.data.some(row => row.channel === "sms" && row.opted_in === true),
    subscriptions: subscriptions.data,
    verifiedPhone: phone.data?.verified_at ? phone.data.phone_e164 : null,
  };
}

export async function notifyUser(
  userId: string,
  event: NotifyEventKind,
): Promise<NotifyResult> {
  const config = readNotificationConfig();
  const db = dispatchClient();
  const pushConfigured = config.push.configured && db !== null;
  const smsConfigured = config.sms.configured && db !== null;
  if (!db || (!pushConfigured && !smsConfigured)) {
    return { userId, event, push: "not-configured", sms: "not-configured", prunedSubscriptions: 0 };
  }
  return notifyUserWithDeps(
    {
      pushConfigured,
      smsConfigured,
      loadTargets: id => loadTargets(db, id),
      sendPush: (subscription, payload, urgency) =>
        sendWebPush(subscription, payload, { config: config.push, urgency }),
      sendSms: (phone, message) => sendSms(phone, message, { config: config.sms }),
      deleteSubscription: async id => {
        await db.from("notification_push_subscriptions").delete().eq("id", id);
      },
    },
    userId,
    event,
  );
}

/** Notify several users once each; duplicates and blanks are dropped. */
export async function notifyUsers(
  userIds: string[],
  event: NotifyEventKind,
): Promise<NotifyResult[]> {
  const unique = [...new Set(userIds.filter(id => typeof id === "string" && id.length > 0))];
  return Promise.all(unique.map(id => notifyUser(id, event)));
}

/** Notify the other party of a care request (owner<->recipient) after a
 * successful write. Counterpart id comes from a service-role-only RPC so no
 * client DTO ever carries it. Never throws; silent when unconfigured. */
export async function notifyCareCounterpart(requestId: string, actorId: string, event: NotifyEventKind): Promise<void> {
  try {
    const db = dispatchClient(); if (!db) return;
    const { data, error } = await db.rpc("prohor_notify_care_counterpart", { p_request: requestId, p_actor: actorId });
    if (!error && typeof data === "string" && data && data !== actorId) await notifyUser(data, event);
  } catch { /* notifications never break the care flow */ }
}
/** Notify the other party of a support task (mother<->supporter). */
export async function notifyTaskCounterpart(taskId: string, actorId: string): Promise<void> {
  try {
    const db = dispatchClient(); if (!db) return;
    const { data, error } = await db.rpc("prohor_notify_task_counterpart", { p_task: taskId, p_actor: actorId });
    if (!error && typeof data === "string" && data && data !== actorId) await notifyUser(data, "bondhon-task");
  } catch { /* notifications never break the task flow */ }
}
