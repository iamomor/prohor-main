"use client";
import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { words } from "./bondhon-copy";

/**
 * One source of truth for "will anyone be alerted outside PROHOR?".
 * Every Bondhon surface (banner, wizard, recipient step, task saved,
 * settings) reads the same server status the settings switches use, so
 * copy can never say "no push" while a push toggle is live, or promise
 * SMS that is not connected. Unknown (loading / signed out / error)
 * claims nothing either way.
 */
export type NotificationStatus = { pushConfigured: boolean; smsConfigured: boolean } | "unknown";

let cached: Promise<NotificationStatus> | null = null;

/** Drop the cached status so the next reader re-checks the server. Called
 * after any error/auth failure (a stale "unknown" must never stick for the
 * whole session) and after the user changes notification settings. */
export function invalidateNotificationStatus() {
  cached = null;
}

export function loadNotificationStatus(): Promise<NotificationStatus> {
  cached ??= (async (): Promise<NotificationStatus> => {
    try {
      const response = await fetch("/api/notifications/status", {
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error(`status-${response.status}`);
      const body = (await response.json()) as { pushConfigured?: unknown; smsConfigured?: unknown };
      if (typeof body.pushConfigured !== "boolean" || typeof body.smsConfigured !== "boolean")
        throw new Error("status-shape");
      return { pushConfigured: body.pushConfigured, smsConfigured: body.smsConfigured };
    } catch {
      // Error, timeout, signed-out (401/403) or a malformed payload: claim
      // nothing, and do not cache the failure — the next surface to ask
      // (or the same one after sign-in) must get a fresh check.
      invalidateNotificationStatus();
      return "unknown";
    }
  })();
  return cached;
}

export function useNotificationStatus(): NotificationStatus {
  const [status, setStatus] = useState<NotificationStatus>("unknown");
  useEffect(() => {
    let live = true;
    void loadNotificationStatus().then(value => { if (live) setStatus(value); });
    return () => { live = false; };
  }, []);
  return status;
}

/** Plain sentence naming exactly which alert channels exist right now.
 * Alert wording is generic per kind (new message / request updated / task
 * updated) and never carries names, health details or message text. */
export function notificationTruth(status: NotificationStatus) {
  if (status === "unknown") return words(
    "Replies wait inside Bondhon. A phone or text alert can only arrive if that person turned it on in notification settings.",
    "উত্তর বন্ধনের ভেতরেই থাকবে। ফোন বা টেক্সট সতর্কবার্তা শুধু তখনই আসতে পারে, যদি সেই ব্যক্তি বিজ্ঞপ্তির সেটিংসে তা চালু করে থাকেন।");
  if (status.pushConfigured && status.smsConfigured) return words(
    "Replies wait inside Bondhon. Phone notifications and text messages (SMS) are connected, but an alert only arrives if that person turned it on in notification settings; it only says something new or changed is waiting in Bondhon, never health details. No phone call is placed.",
    "উত্তর বন্ধনের ভেতরেই থাকবে। ফোন বিজ্ঞপ্তি ও টেক্সট বার্তা (এসএমএস) যুক্ত আছে, তবে সতর্কবার্তা শুধু তখনই আসবে যদি সেই ব্যক্তি বিজ্ঞপ্তির সেটিংসে তা চালু করে থাকেন; তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে, স্বাস্থ্যের তথ্য কখনও নয়। কোনো ফোন কল করা হয় না।");
  if (status.pushConfigured) return words(
    "Replies wait inside Bondhon. Phone notifications (push) are connected, but an alert only arrives if that person turned them on in notification settings; it only says something new or changed is waiting in Bondhon, never health details. SMS is not connected, and no phone call is placed.",
    "উত্তর বন্ধনের ভেতরেই থাকবে। ফোন বিজ্ঞপ্তি (পুশ) যুক্ত আছে, তবে সতর্কবার্তা শুধু তখনই আসবে যদি সেই ব্যক্তি বিজ্ঞপ্তির সেটিংসে তা চালু করে থাকেন; তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে, স্বাস্থ্যের তথ্য কখনও নয়। এসএমএস যুক্ত নেই, এবং কোনো ফোন কল করা হয় না।");
  if (status.smsConfigured) return words(
    "Replies wait inside Bondhon. Text messages (SMS) are connected, but an alert only arrives if that person turned them on and verified their number in notification settings; it only says something new or changed is waiting in Bondhon, never health details. Phone notifications (push) are not connected, and no phone call is placed.",
    "উত্তর বন্ধনের ভেতরেই থাকবে। টেক্সট বার্তা (এসএমএস) যুক্ত আছে, তবে সতর্কবার্তা শুধু তখনই আসবে যদি সেই ব্যক্তি বিজ্ঞপ্তির সেটিংসে তা চালু করে নম্বর যাচাই করে থাকেন; তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে, স্বাস্থ্যের তথ্য কখনও নয়। ফোন বিজ্ঞপ্তি (পুশ) যুক্ত নেই, এবং কোনো ফোন কল করা হয় না।");
  return words(
    "Replies wait inside Bondhon — no SMS, push or phone call is connected yet, so nobody is alerted outside PROHOR.",
    "উত্তর বন্ধনের ভেতরেই থাকবে — এখনও এসএমএস, পুশ বা ফোন কল যুক্ত নেই, তাই প্রহরের বাইরে কাউকে জানানো হয় না।");
}

/** Short form for summaries: what a written reply does and does not do,
 * naming push as well as SMS so neither channel is silently dropped. */
export function writtenReplyTruth(status: NotificationStatus) {
  if (status === "unknown") return words(
    "inside PROHOR; a phone or text alert only if they turned it on",
    "প্রহরের ভেতরে; ফোন বা টেক্সট সতর্কবার্তা শুধু চালু থাকলে");
  if (status.pushConfigured && status.smsConfigured) return words(
    "inside PROHOR; a phone (push) or text (SMS) alert only if they turned it on",
    "প্রহরের ভেতরে; ফোন (পুশ) বা টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু থাকলে");
  if (status.pushConfigured) return words(
    "inside PROHOR; a phone (push) alert only if they turned it on; no SMS is sent (SMS is not connected)",
    "প্রহরের ভেতরে; ফোন (পুশ) সতর্কবার্তা শুধু চালু থাকলে; এসএমএস পাঠানো হয় না (এসএমএস যুক্ত নেই)");
  if (status.smsConfigured) return words(
    "inside PROHOR; a text (SMS) alert only if they turned it on; no push is sent (push is not connected)",
    "প্রহরের ভেতরে; টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু থাকলে; পুশ পাঠানো হয় না (পুশ যুক্ত নেই)");
  return words(
    "inside PROHOR; no SMS or push alert is sent (neither is connected)",
    "প্রহরের ভেতরে; এসএমএস বা পুশ সতর্কবার্তা পাঠানো হয় না (কোনোটিই যুক্ত নেই)");
}

/** One-line alert truth appended to action notices (acknowledged, reply
 * sent, sharing stopped…): the other person sees it in Bondhon, and an
 * outside alert depends on their own settings and connected channels. */
export function counterpartAlertTruth(status: NotificationStatus) {
  if (status === "unknown") return words(
    "They will see this in Bondhon; a phone or text alert can only reach them if they turned it on in notification settings.",
    "তিনি বন্ধনে এটি দেখবেন; ফোন বা টেক্সট সতর্কবার্তা শুধু তখনই পৌঁছাতে পারে, যদি তিনি বিজ্ঞপ্তির সেটিংসে তা চালু করে থাকেন।");
  if (status.pushConfigured && status.smsConfigured) return words(
    "They will see this in Bondhon. A phone (push) or text (SMS) alert can reach them only if they turned it on; it never includes health details.",
    "তিনি বন্ধনে এটি দেখবেন। ফোন (পুশ) বা টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু থাকলেই পৌঁছাতে পারে; তাতে স্বাস্থ্যের তথ্য কখনও থাকে না।");
  if (status.pushConfigured) return words(
    "They will see this in Bondhon. A phone (push) alert can reach them only if they turned it on; SMS is not connected.",
    "তিনি বন্ধনে এটি দেখবেন। ফোন (পুশ) সতর্কবার্তা শুধু চালু থাকলেই পৌঁছাতে পারে; এসএমএস যুক্ত নেই।");
  if (status.smsConfigured) return words(
    "They will see this in Bondhon. A text (SMS) alert can reach them only if they turned it on and verified their number; push is not connected.",
    "তিনি বন্ধনে এটি দেখবেন। টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু করে নম্বর যাচাই থাকলেই পৌঁছাতে পারে; পুশ যুক্ত নেই।");
  return words(
    "They will see this in Bondhon. No SMS or push alert is sent — neither is connected yet, so nobody is alerted outside PROHOR.",
    "তিনি বন্ধনে এটি দেখবেন। এসএমএস বা পুশ সতর্কবার্তা পাঠানো হয় না — কোনোটিই এখনও যুক্ত নেই, তাই প্রহরের বাইরে কাউকে জানানো হয় না।");
}

export function NotificationTruth() {
  const { t } = useLanguage();
  const status = useNotificationStatus();
  return <>{t(notificationTruth(status))}</>;
}
