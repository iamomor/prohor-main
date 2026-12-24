// Dispatch logic for notifyUser(), with every side effect injected so unit
// tests can mock providers and storage. server.ts wires the real Supabase
// service client + Web Push/SMS senders.
//
// Privacy contract (existing product rule, kept exactly): a notification may
// only ever say, generically, that something new or changed waits inside
// PROHOR. No names, no health details, no message text, no deep links with
// identifiers — the service worker renders fixed text from the {v, kind}
// marker below. Wording is truthful per kind: an acknowledgement, close,
// revoke or task change must never claim "a new message" arrived.

export type NotifyEventKind =
  | "bondhon-request" // a new care request arrived for this user
  | "bondhon-message" // a reply/follow-up arrived in Bondhon
  | "bondhon-update" // a request was acknowledged/closed/sharing stopped (not a message)
  | "bondhon-task" // a support task was assigned/changed for this user
  | "reminder"; // personal reminder (existing service-worker marker)

export type NotifyTargets = {
  pushOptedIn: boolean;
  smsOptedIn: boolean;
  subscriptions: { id: string; endpoint: string; p256dh: string; auth: string }[];
  /** Verified phone only; unverified numbers must never be returned here. */
  verifiedPhone: string | null;
};

export type ChannelOutcome =
  | "sent"
  | "partially-sent"
  | "not-configured"
  | "not-opted-in"
  | "no-subscription"
  | "no-verified-phone"
  | "failed";

export type NotifyResult = {
  userId: string;
  event: NotifyEventKind;
  push: ChannelOutcome;
  sms: ChannelOutcome;
  /** Dead subscriptions removed during this dispatch. */
  prunedSubscriptions: number;
};

export type NotifyDeps = {
  pushConfigured: boolean;
  smsConfigured: boolean;
  loadTargets: (userId: string) => Promise<NotifyTargets | null>;
  sendPush: (
    subscription: NotifyTargets["subscriptions"][number],
    payload: { v: 1; kind: "bondhon" | "bondhon-update" | "reminder" },
    urgency: "normal" | "high",
  ) => Promise<{ ok: boolean; gone: boolean }>;
  sendSms: (phoneE164: string, message: string) => Promise<{ ok: boolean }>;
  deleteSubscription: (id: string) => Promise<void>;
};

/** Fixed bilingual SMS texts, truthful per event kind: only an actual
 * message/request may say "new message"; updates and tasks say so. */
export const BONDHON_SMS_TEXT =
  "PROHOR: You have a new message in Bondhon. Open PROHOR to read it. " +
  "প্রহর: বন্ধনে আপনার একটি নতুন বার্তা আছে। পড়তে প্রহর খুলুন।";
export const BONDHON_UPDATE_SMS_TEXT =
  "PROHOR: A Bondhon request was updated. Open PROHOR to see the change. " +
  "প্রহর: বন্ধনে একটি অনুরোধে পরিবর্তন হয়েছে। দেখতে প্রহর খুলুন।";
export const BONDHON_TASK_SMS_TEXT =
  "PROHOR: A Bondhon support task was updated. Open PROHOR to see it. " +
  "প্রহর: বন্ধনে একটি সহায়তার কাজে পরিবর্তন হয়েছে। দেখতে প্রহর খুলুন।";

export function smsTextFor(event: NotifyEventKind): string {
  if (event === "reminder") return REMINDER_SMS_TEXT;
  if (event === "bondhon-update") return BONDHON_UPDATE_SMS_TEXT;
  if (event === "bondhon-task") return BONDHON_TASK_SMS_TEXT;
  return BONDHON_SMS_TEXT;
}
export const REMINDER_SMS_TEXT =
  "PROHOR: You have a new personal reminder. Open PROHOR to view it. " +
  "প্রহর: আপনার একটি নতুন ব্যক্তিগত রিমাইন্ডার আছে। দেখতে প্রহর খুলুন।";

export function pushPayloadFor(
  event: NotifyEventKind,
): { v: 1; kind: "bondhon" | "bondhon-update" | "reminder" } {
  // "bondhon-update" needs the matching generic entry in public/sw.js
  // ("A Bondhon request or task was updated…", tag prohor-bondhon-update,
  // path /app/bondhon); until the worker ships it, update/task pushes are
  // dropped by the worker rather than mislabelled as a new message, and
  // the SMS text above stays truthful either way.
  if (event === "reminder") return { v: 1, kind: "reminder" };
  if (event === "bondhon-update" || event === "bondhon-task")
    return { v: 1, kind: "bondhon-update" };
  return { v: 1, kind: "bondhon" };
}

export async function notifyUserWithDeps(
  deps: NotifyDeps,
  userId: string,
  event: NotifyEventKind,
): Promise<NotifyResult> {
  const result: NotifyResult = {
    userId,
    event,
    push: "not-configured",
    sms: "not-configured",
    prunedSubscriptions: 0,
  };
  if (!deps.pushConfigured && !deps.smsConfigured) return result;

  let targets: NotifyTargets | null;
  try {
    targets = await deps.loadTargets(userId);
  } catch {
    targets = null;
  }
  if (!targets) {
    if (deps.pushConfigured) result.push = "failed";
    if (deps.smsConfigured) result.sms = "failed";
    return result;
  }

  if (deps.pushConfigured) {
    if (!targets.pushOptedIn) result.push = "not-opted-in";
    else if (targets.subscriptions.length === 0) result.push = "no-subscription";
    else {
      const payload = pushPayloadFor(event);
      const urgency = event === "bondhon-request" ? "high" : "normal";
      let sent = 0;
      for (const subscription of targets.subscriptions) {
        try {
          const outcome = await deps.sendPush(subscription, payload, urgency);
          if (outcome.ok) sent += 1;
          else if (outcome.gone) {
            result.prunedSubscriptions += 1;
            await deps.deleteSubscription(subscription.id).catch(() => {});
          }
        } catch {
          // One dead device must not stop the others or the SMS channel.
        }
      }
      result.push =
        sent === targets.subscriptions.length
          ? "sent"
          : sent > 0
            ? "partially-sent"
            : "failed";
    }
  }

  if (deps.smsConfigured) {
    if (!targets.smsOptedIn) result.sms = "not-opted-in";
    else if (!targets.verifiedPhone) result.sms = "no-verified-phone";
    else {
      try {
        const outcome = await deps.sendSms(
          targets.verifiedPhone,
          smsTextFor(event),
        );
        result.sms = outcome.ok ? "sent" : "failed";
      } catch {
        result.sms = "failed";
      }
    }
  }

  return result;
}
