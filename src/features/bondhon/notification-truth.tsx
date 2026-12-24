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
/** Service availability (pushConfigured/smsConfigured) is NOT this
 * account's state: pushDevices/pushOptedIn/smsOptedIn describe the
 * signed-in account only (null = not known). Copy must never turn
 * "service available" into "alerts are connected for you/them". */
export type NotificationStatus = {
  pushConfigured: boolean; smsConfigured: boolean;
  pushDevices: number | null; pushOptedIn: boolean | null; smsOptedIn: boolean | null;
} | "unknown";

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
      const [response, preferences] = await Promise.all([
        fetch("/api/notifications/status", {
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(8_000),
        }),
        // Own opt-in switches; a failure here only means "not known",
        // it must not blank the service-availability truth.
        fetch("/api/notifications/preferences", {
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(8_000),
        }).catch(() => null),
      ]);
      if (!response.ok) throw new Error(`status-${response.status}`);
      const body = (await response.json()) as { pushConfigured?: unknown; smsConfigured?: unknown; pushDevices?: unknown };
      if (typeof body.pushConfigured !== "boolean" || typeof body.smsConfigured !== "boolean")
        throw new Error("status-shape");
      const optedIn = async (channel: string): Promise<boolean | null> => {
        if (!preferences?.ok) return null;
        const parsed = (await preferences.clone().json().catch(() => null)) as { channels?: unknown } | null;
        if (!Array.isArray(parsed?.channels)) return null;
        const row = parsed.channels.find(item => item && typeof item === "object" && (item as { channel?: unknown }).channel === channel) as { optedIn?: unknown } | undefined;
        return typeof row?.optedIn === "boolean" ? row.optedIn : null;
      };
      return {
        pushConfigured: body.pushConfigured, smsConfigured: body.smsConfigured,
        pushDevices: typeof body.pushDevices === "number" && Number.isInteger(body.pushDevices) && body.pushDevices >= 0 ? body.pushDevices : null,
        pushOptedIn: await optedIn("push"), smsOptedIn: await optedIn("sms"),
      };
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
    "Replies wait inside Bondhon. The phone-notification (push) and text-message (SMS) services are available, but that does not mean alerts are on for that person: an alert only arrives if they turned it on in notification settings AND, for push, connected a device there (for SMS, verified their number); it only says something new or changed is waiting in Bondhon, never health details. No phone call is placed.",
    "উত্তর বন্ধনের ভেতরেই থাকবে। ফোন বিজ্ঞপ্তি (পুশ) ও টেক্সট বার্তা (এসএমএস) সেবা চালু আছে, তবে তার মানে সেই ব্যক্তির জন্য সতর্কবার্তা চালু নয়: সতর্কবার্তা শুধু তখনই আসবে যদি তিনি বিজ্ঞপ্তির সেটিংসে তা চালু করে থাকেন এবং পুশের ক্ষেত্রে সেখানে একটি ডিভাইস যুক্ত করে থাকেন (এসএমএসের ক্ষেত্রে নম্বর যাচাই করে থাকেন); তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে, স্বাস্থ্যের তথ্য কখনও নয়। কোনো ফোন কল করা হয় না।");
  if (status.pushConfigured) return words(
    "Replies wait inside Bondhon. The phone-notification (push) service is available, but that does not mean alerts are on for that person: an alert only arrives if they turned push on in notification settings AND connected a device there; it only says something new or changed is waiting in Bondhon, never health details. The SMS service is not available, and no phone call is placed.",
    "উত্তর বন্ধনের ভেতরেই থাকবে। ফোন বিজ্ঞপ্তি (পুশ) সেবা চালু আছে, তবে তার মানে সেই ব্যক্তির জন্য সতর্কবার্তা চালু নয়: সতর্কবার্তা শুধু তখনই আসবে যদি তিনি বিজ্ঞপ্তির সেটিংসে পুশ চালু করে সেখানে একটি ডিভাইস যুক্ত করে থাকেন; তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে, স্বাস্থ্যের তথ্য কখনও নয়। এসএমএস সেবা চালু নেই, এবং কোনো ফোন কল করা হয় না।");
  if (status.smsConfigured) return words(
    "Replies wait inside Bondhon. The text-message (SMS) service is available, but that does not mean alerts are on for that person: an alert only arrives if they turned SMS on and verified their number in notification settings; it only says something new or changed is waiting in Bondhon, never health details. The phone-notification (push) service is not available, and no phone call is placed.",
    "উত্তর বন্ধনের ভেতরেই থাকবে। টেক্সট বার্তা (এসএমএস) সেবা চালু আছে, তবে তার মানে সেই ব্যক্তির জন্য সতর্কবার্তা চালু নয়: সতর্কবার্তা শুধু তখনই আসবে যদি তিনি বিজ্ঞপ্তির সেটিংসে এসএমএস চালু করে নম্বর যাচাই করে থাকেন; তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে, স্বাস্থ্যের তথ্য কখনও নয়। ফোন বিজ্ঞপ্তি (পুশ) সেবা চালু নেই, এবং কোনো ফোন কল করা হয় না।");
  return words(
    "Replies wait inside Bondhon — no SMS or push service is available yet and no phone call is placed, so nobody is alerted outside PROHOR.",
    "উত্তর বন্ধনের ভেতরেই থাকবে — এখনও এসএমএস বা পুশ সেবা চালু নেই এবং কোনো ফোন কল করা হয় না, তাই প্রহরের বাইরে কাউকে জানানো হয় না।");
}

/** Short form for summaries: what a written reply does and does not do,
 * naming push as well as SMS so neither channel is silently dropped. */
export function writtenReplyTruth(status: NotificationStatus) {
  if (status === "unknown") return words(
    "inside PROHOR; a phone or text alert only if they turned it on",
    "প্রহরের ভেতরে; ফোন বা টেক্সট সতর্কবার্তা শুধু চালু থাকলে");
  if (status.pushConfigured && status.smsConfigured) return words(
    "inside PROHOR; a phone (push) alert only if they turned it on and connected a device, a text (SMS) alert only if they turned it on and verified their number",
    "প্রহরের ভেতরে; ফোন (পুশ) সতর্কবার্তা শুধু চালু করে ডিভাইস যুক্ত থাকলে, টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু করে নম্বর যাচাই থাকলে");
  if (status.pushConfigured) return words(
    "inside PROHOR; a phone (push) alert only if they turned it on and connected a device; no SMS is sent (the SMS service is not available)",
    "প্রহরের ভেতরে; ফোন (পুশ) সতর্কবার্তা শুধু চালু করে ডিভাইস যুক্ত থাকলে; এসএমএস পাঠানো হয় না (এসএমএস সেবা চালু নেই)");
  if (status.smsConfigured) return words(
    "inside PROHOR; a text (SMS) alert only if they turned it on and verified their number; no push is sent (the push service is not available)",
    "প্রহরের ভেতরে; টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু করে নম্বর যাচাই থাকলে; পুশ পাঠানো হয় না (পুশ সেবা চালু নেই)");
  return words(
    "inside PROHOR; no SMS or push alert is sent (neither service is available)",
    "প্রহরের ভেতরে; এসএমএস বা পুশ সতর্কবার্তা পাঠানো হয় না (কোনো সেবাই চালু নেই)");
}

/** One-line alert truth appended to action notices (acknowledged, reply
 * sent, sharing stopped…): the other person sees it in Bondhon, and an
 * outside alert depends on their own settings and connected channels. */
export function counterpartAlertTruth(status: NotificationStatus) {
  if (status === "unknown") return words(
    "They will see this in Bondhon; a phone or text alert can only reach them if they turned it on in notification settings.",
    "তিনি বন্ধনে এটি দেখবেন; ফোন বা টেক্সট সতর্কবার্তা শুধু তখনই পৌঁছাতে পারে, যদি তিনি বিজ্ঞপ্তির সেটিংসে তা চালু করে থাকেন।");
  if (status.pushConfigured && status.smsConfigured) return words(
    "They will see this in Bondhon. A phone (push) alert can reach them only if they turned it on and connected a device, and a text (SMS) alert only if they turned it on and verified their number; it never includes health details.",
    "তিনি বন্ধনে এটি দেখবেন। ফোন (পুশ) সতর্কবার্তা শুধু চালু করে ডিভাইস যুক্ত থাকলেই পৌঁছাতে পারে, আর টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু করে নম্বর যাচাই থাকলেই; তাতে স্বাস্থ্যের তথ্য কখনও থাকে না।");
  if (status.pushConfigured) return words(
    "They will see this in Bondhon. A phone (push) alert can reach them only if they turned it on and connected a device; the SMS service is not available.",
    "তিনি বন্ধনে এটি দেখবেন। ফোন (পুশ) সতর্কবার্তা শুধু চালু করে ডিভাইস যুক্ত থাকলেই পৌঁছাতে পারে; এসএমএস সেবা চালু নেই।");
  if (status.smsConfigured) return words(
    "They will see this in Bondhon. A text (SMS) alert can reach them only if they turned it on and verified their number; the push service is not available.",
    "তিনি বন্ধনে এটি দেখবেন। টেক্সট (এসএমএস) সতর্কবার্তা শুধু চালু করে নম্বর যাচাই থাকলেই পৌঁছাতে পারে; পুশ সেবা চালু নেই।");
  return words(
    "They will see this in Bondhon. No SMS or push alert is sent — neither service is available yet, so nobody is alerted outside PROHOR.",
    "তিনি বন্ধনে এটি দেখবেন। এসএমএস বা পুশ সতর্কবার্তা পাঠানো হয় না — কোনো সেবাই এখনও চালু নেই, তাই প্রহরের বাইরে কাউকে জানানো হয় না।");
}


// ---------- request-title truth (shared list/detail copy) ----------
// A stored purpose can be a system title written in the language she
// sent it in, user words, or a composed Shonket purpose whose callback
// segment embeds her phone number ("Callback: +8801… (Morning)").
// Lists must never expose that number; detail keeps it for the owner /
// the provider who must call. Known system titles render in the
// current language; user words are shown exactly as written.
const SYSTEM_TITLES: Array<{ en: string; bn: string }> = [
  words("Prepare for a visit", "সাক্ষাতের প্রস্তুতি"),
  words("After the birth", "প্রসবের পরের সেবা"),
  words("Feeding my baby", "শিশুকে খাওয়ানো"),
  words("Access needs", "প্রবেশ ও সুবিধার চাহিদা"),
  words("Question for a doctor", "ডাক্তারের কাছে প্রশ্ন"),
  words("Share a record", "রেকর্ড শেয়ার"),
  words("Wellness check-in review", "সুস্থতার খোঁজখবর পর্যালোচনা"),
  words("Callback", "কলব্যাক"),
  words("Morning", "সকালে"), words("Midday", "দুপুরে"),
  words("Afternoon", "বিকেলে"), words("Evening", "সন্ধ্যায়"),
  words("Any time", "যেকোনো সময়"),
];
// Stored internal wording for the wellness share (not her words).
const STORED_TITLES: Record<string, { en: string; bn: string }> = {
  "Maternal wellness review and care coordination": words("Wellness check-in review", "সুস্থতার খোঁজখবর পর্যালোচনা"),
};
const PHONE_LIKE = /(?:\+?880|0)?1[3-9](?:[\s-]?[0-9\u09E6-\u09EF]){8}|\+?[0-9\u09E6-\u09EF](?:[\s-]?[0-9\u09E6-\u09EF]){8,}/gu;

/** Hide phone-like numbers (Latin or Bangla digits) in list display. */
export function redactPhoneLike(text: string, language: "en" | "bn"): string {
  return text.replace(PHONE_LIKE, language === "bn" ? "[ফোন নম্বর লুকানো]" : "[phone number hidden]");
}

/** Translate known system-title segments; leave user text untouched. */
export function translateSystemTitle(text: string, language: "en" | "bn"): string {
  const stored = STORED_TITLES[text.trim()];
  if (stored) return stored[language];
  return text.split(" · ").map(segment => {
    const trimmed = segment.trim();
    const exact = SYSTEM_TITLES.find(title => title.en === trimmed || title.bn === trimmed);
    if (exact) return exact[language];
    // "Callback: <number> (Morning)" / "কলব্যাক: <number> (সকালে)":
    // translate the label and a known call-time, keep the rest as-is.
    const callback = trimmed.match(/^(Callback|কলব্যাক):\s*(.*)$/u);
    if (callback) {
      const rest = callback[2].replace(/\(([^)]+)\)\s*$/u, (whole, inner: string) => {
        const time = SYSTEM_TITLES.find(title => title.en === inner.trim() || title.bn === inner.trim());
        return time ? `(${time[language]})` : whole;
      });
      return `${language === "bn" ? "কলব্যাক" : "Callback"}: ${rest}`;
    }
    return segment;
  }).join(" · ");
}

/** List title/excerpt: system titles in her language, no phone numbers. */
export function listTitle(text: string, language: "en" | "bn"): string {
  return translateSystemTitle(redactPhoneLike(text, language), language);
}

/** Short human reference (same pattern as Shonket's shortRef): never a UUID. */
export function shortRequestRef(id: string): string {
  return `#${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

export function NotificationTruth() {
  const { t } = useLanguage();
  const status = useNotificationStatus();
  return <>{t(notificationTruth(status))}</>;
}
