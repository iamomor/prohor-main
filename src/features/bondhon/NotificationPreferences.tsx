"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import {
  currentPushSubscription,
  pushSupported,
  subscribeToPush,
  unsubscribeFromPush,
} from "@/lib/notifications/client";
import { digits } from "./bondhon-view";
import { invalidateNotificationStatus } from "./notification-truth";

type Channel = { channel: "sms" | "push"; optedIn: boolean };
type Status = {
  pushConfigured: boolean;
  smsConfigured: boolean;
  vapidPublicKey: string | null;
  storageReady: boolean;
  pushDevices: number;
  phone: { masked: string; verifiedAt: string | null } | null;
};

const TIMEOUT_MS = 10_000;

/** Bangla (০-৯) and Arabic-Indic digits typed on a Bangla keyboard become
 * the Latin digits the server and the code check expect. */
function normalizeDigits(value: string): string {
  return value.replace(/[০-৯٠-٩]/g, digit => {
    const code = digit.codePointAt(0) ?? 48;
    return String(code >= 0x09e6 ? code - 0x09e6 : code - 0x0660);
  });
}

type ApiResult = { status: number; body: Record<string, unknown> };

/** One bounded, validated JSON call: timeout, no-store, object body or {}. */
async function api(path: string, init?: RequestInit): Promise<ApiResult> {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const body = (await response.json().catch(() => ({}))) as unknown;
  return {
    status: response.status,
    body: body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {},
  };
}

function parseChannels(body: Record<string, unknown>): Channel[] | null {
  if (!Array.isArray(body.channels)) return null;
  const channels: Channel[] = [];
  for (const item of body.channels) {
    if (!item || typeof item !== "object") return null;
    const { channel, optedIn } = item as Record<string, unknown>;
    if ((channel !== "sms" && channel !== "push") || typeof optedIn !== "boolean") return null;
    channels.push({ channel, optedIn });
  }
  return channels.length ? channels : null;
}

function parseStatus(body: Record<string, unknown>): Status | null {
  const { pushConfigured, smsConfigured, vapidPublicKey, storageReady, pushDevices, phone } = body;
  if (
    typeof pushConfigured !== "boolean" ||
    typeof smsConfigured !== "boolean" ||
    (vapidPublicKey !== null && typeof vapidPublicKey !== "string") ||
    typeof storageReady !== "boolean" ||
    typeof pushDevices !== "number" ||
    !Number.isInteger(pushDevices) ||
    pushDevices < 0
  )
    return null;
  if (phone !== null) {
    if (!phone || typeof phone !== "object") return null;
    const { masked, verifiedAt } = phone as Record<string, unknown>;
    if (typeof masked !== "string" || (verifiedAt !== null && typeof verifiedAt !== "string"))
      return null;
    return {
      pushConfigured, smsConfigured, vapidPublicKey, storageReady, pushDevices,
      phone: { masked, verifiedAt },
    };
  }
  return { pushConfigured, smsConfigured, vapidPublicKey, storageReady, pushDevices, phone: null };
}

// Notifications are real when the server says a provider is configured
// (VAPID/SMS env + dispatch key + storage migration); until then the switches
// stay off and say so, exactly as before. Either way a notification only ever
// says, generically, that something new or changed waits in Bondhon — never
// health details, names or message text, and never "new message" for an
// acknowledgement, close, revoke or task change. In-app Bondhon messages
// stay the source of truth. The on/off choice is account-wide (every role
// and device on this account); push additionally needs each device connected.
/** `embedded`: inside the Bondhon rail card, which already has the heading and frame. */
export function NotificationPreferences({ embedded = false }: { embedded?: boolean } = {}) {
  const { language } = useLanguage();
  const t = (en: string, bn: string) => (language === "bn" ? bn : en);
  const num = (value: string | number) => digits(value, language);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "signin" | "error">("loading");
  const [busy, setBusy] = useState("");
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [codeSentTo, setCodeSentTo] = useState("");
  const [codeSentFor, setCodeSentFor] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [thisDeviceSubscribed, setThisDeviceSubscribed] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const phoneRef = useRef<HTMLInputElement>(null);
  const uid = useId();

  useEffect(() => {
    let live = true;
    Promise.all([api("/api/notifications/preferences"), api("/api/notifications/status")])
      .then(async ([preferences, notificationStatus]) => {
        if (!live) return;
        if ([401, 403].includes(preferences.status) || [401, 403].includes(notificationStatus.status)) {
          invalidateNotificationStatus();
          return setState("signin");
        }
        const parsedChannels = preferences.status === 200 ? parseChannels(preferences.body) : null;
        const parsedStatus = notificationStatus.status === 200 ? parseStatus(notificationStatus.body) : null;
        if (!parsedChannels || !parsedStatus) throw new Error("unavailable");
        setChannels(parsedChannels);
        setStatus(parsedStatus);
        setThisDeviceSubscribed(Boolean(await currentPushSubscription()));
        if (live) setState("ready");
      })
      .catch(() => {
        if (!live) return;
        invalidateNotificationStatus();
        setState("error");
      });
    return () => { live = false; };
  }, [reload]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  // Screen readers hear this through role="status"; focus is never moved
  // for an announcement — the user stays where they were working.
  function announce(text: string) {
    setMessage(text);
  }

  function signInAgain() {
    invalidateNotificationStatus();
    setState("signin");
    announce(
      t(
        "Your sign-in could not be confirmed, so nothing was changed. Sign in again, then come back to these choices.",
        "আপনার সাইন ইন নিশ্চিত করা যায়নি, তাই কিছু বদলায়নি। আবার সাইন ইন করে এই পছন্দে ফিরে আসুন।",
      ),
    );
  }

  async function saveOptIn(
    channel: Channel["channel"],
    optedIn: boolean,
  ): Promise<"ok" | "signin" | "failed"> {
    try {
      const { status: httpStatus, body } = await api("/api/notifications/preferences", {
        method: "PUT",
        body: JSON.stringify({ channel, optedIn }),
      });
      if (httpStatus === 401 || httpStatus === 403) return "signin";
      if (httpStatus !== 200 || body.channel !== channel || body.optedIn !== optedIn)
        return "failed";
      setChannels(previous =>
        previous?.map(item => (item.channel === channel ? { ...item, optedIn } : item)) ?? previous,
      );
      invalidateNotificationStatus();
      return "ok";
    } catch {
      return "failed";
    }
  }

  async function togglePush(optedIn: boolean) {
    if (busy || !status) return;
    setBusy("push");
    setMessage("");
    try {
      if (optedIn) {
        if (!status.vapidPublicKey) throw new Error("not-configured");
        // A subscription that already existed may belong to another
        // account on this browser; it is never rolled back/unsubscribed.
        const wasSubscribed = Boolean(await currentPushSubscription());
        const outcome = await subscribeToPush(status.vapidPublicKey);
        if (!outcome.ok) {
          announce(
            outcome.reason === "permission-denied"
              ? t(
                  "Your browser blocked notifications for PROHOR. Allow notifications in your browser site settings, then try again. Nothing was turned on.",
                  "আপনার ব্রাউজার প্রহরের বিজ্ঞপ্তি বন্ধ করে দিয়েছে। ব্রাউজারের সাইট সেটিংসে বিজ্ঞপ্তি অনুমতি দিয়ে আবার চেষ্টা করুন। কিছু চালু হয়নি।",
                )
              : outcome.reason === "unsupported"
                ? t(
                    "This browser cannot receive push notifications. On iPhone, add PROHOR to your Home Screen first, then open it from there. Nothing was turned on.",
                    "এই ব্রাউজারে পুশ বিজ্ঞপ্তি পাওয়া যাবে না। আইফোনে প্রথমে প্রহরকে হোম স্ক্রিনে যোগ করে সেখান থেকে খুলুন। কিছু চালু হয়নি।",
                  )
                : t(
                    "Push could not be turned on. Nothing changed. Try again.",
                    "পুশ চালু করা যায়নি। কিছু বদলায়নি। আবার চেষ্টা করুন।",
                  ),
          );
          return;
        }
        // Roll back the browser subscription if any later step fails, so
        // "nothing was turned on" is actually true; if the rollback itself
        // fails, say exactly what state things are in.
        const rollback = async (): Promise<boolean> => {
          if (wasSubscribed) return true; // pre-existing connection: leave it as found
          const endpoint = await unsubscribeFromPush();
          if (endpoint) {
            await api("/api/notifications/push/subscribe", {
              method: "DELETE",
              body: JSON.stringify({ endpoint }),
            }).catch(() => null);
          }
          const still = Boolean(await currentPushSubscription());
          setThisDeviceSubscribed(still);
          return !still;
        };
        let stored: ApiResult;
        try {
          stored = await api("/api/notifications/push/subscribe", {
            method: "POST",
            body: JSON.stringify(outcome.subscription),
          });
        } catch {
          stored = { status: 0, body: {} };
        }
        if (stored.status !== 200 && stored.status !== 201) {
          const clean = await rollback();
          if (stored.status === 401 || stored.status === 403) return signInAgain();
          if (stored.body.code === "endpoint-in-use") {
            announce(
              t(
                "This browser's notifications are connected to a different PROHOR account, so push was not turned on for this account. Sign in to that account to turn it off there, or use another browser/device.",
                "এই ব্রাউজারের বিজ্ঞপ্তি অন্য একটি প্রহর অ্যাকাউন্টে যুক্ত আছে, তাই এই অ্যাকাউন্টে পুশ চালু হয়নি। সেই অ্যাকাউন্টে সাইন ইন করে সেখানে বন্ধ করুন, অথবা অন্য ব্রাউজার/ডিভাইস ব্যবহার করুন।",
              ),
            );
            return;
          }
          announce(
            clean
              ? t(
                  "This device could not be connected, so push was not turned on. Nothing changed. Try again.",
                  "এই ডিভাইস যুক্ত করা যায়নি, তাই পুশ চালু হয়নি। কিছু বদলায়নি। আবার চেষ্টা করুন।",
                )
              : t(
                  "This device could not be connected to your account, and this browser is still subscribed on its own. Push is off in your account, so no alerts will be sent. Try again, or remove PROHOR notifications in your browser site settings.",
                  "এই ডিভাইস আপনার অ্যাকাউন্টে যুক্ত করা যায়নি, আর এই ব্রাউজার নিজে এখনও সাবস্ক্রাইব করা আছে। আপনার অ্যাকাউন্টে পুশ বন্ধ, তাই কোনো সতর্কবার্তা পাঠানো হবে না। আবার চেষ্টা করুন, অথবা ব্রাউজারের সাইট সেটিংস থেকে প্রহরের বিজ্ঞপ্তি সরান।",
                ),
          );
          return;
        }
        setThisDeviceSubscribed(true);
        if (!wasSubscribed)
          setStatus(previous =>
            previous ? { ...previous, pushDevices: previous.pushDevices + 1 } : previous,
          );
        const saved = await saveOptIn("push", true);
        if (saved !== "ok") {
          const clean = await rollback();
          if (!wasSubscribed && clean)
            setStatus(previous =>
              previous
                ? { ...previous, pushDevices: Math.max(0, previous.pushDevices - 1) }
                : previous,
            );
          if (saved === "signin") return signInAgain();
          announce(
            clean
              ? t(
                  "Your choice could not be saved, so push was not turned on and this device was disconnected again. Nothing changed. Try again.",
                  "আপনার পছন্দ সংরক্ষণ হয়নি, তাই পুশ চালু হয়নি এবং এই ডিভাইসের সংযোগ আবার সরানো হয়েছে। কিছু বদলায়নি। আবার চেষ্টা করুন।",
                )
              : t(
                  "Your choice could not be saved, so push stays off in your account and no alerts will be sent. This browser is still subscribed on its own; try again, or remove PROHOR notifications in your browser site settings.",
                  "আপনার পছন্দ সংরক্ষণ হয়নি, তাই আপনার অ্যাকাউন্টে পুশ বন্ধ থাকবে এবং কোনো সতর্কবার্তা পাঠানো হবে না। এই ব্রাউজার নিজে এখনও সাবস্ক্রাইব করা আছে; আবার চেষ্টা করুন, অথবা ব্রাউজারের সাইট সেটিংস থেকে প্রহরের বিজ্ঞপ্তি সরান।",
                ),
          );
          return;
        }
        announce(
          t(
            "Phone notifications are on for your whole account, and this device is connected. They only say something new or changed is waiting in Bondhon — never health details.",
            "আপনার পুরো অ্যাকাউন্টে ফোন বিজ্ঞপ্তি চালু হয়েছে, আর এই ডিভাইস যুক্ত হয়েছে। তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে — স্বাস্থ্যের তথ্য কখনও নয়।",
          ),
        );
      } else {
        // Account switch first: once it is off, no alert can be sent to any
        // device, whatever happens to this browser's subscription after.
        const saved = await saveOptIn("push", false);
        if (saved === "signin") return signInAgain();
        if (saved !== "ok") {
          announce(
            t(
              "Your choice could not be saved. It was not changed — push is still on. Try again.",
              "আপনার পছন্দ সংরক্ষণ হয়নি। বদলায়নি — পুশ এখনও চালু আছে। আবার চেষ্টা করুন।",
            ),
          );
          return;
        }
        const endpoint = await unsubscribeFromPush();
        let removed = !thisDeviceSubscribed;
        if (endpoint) {
          const deleted = await api("/api/notifications/push/subscribe", {
            method: "DELETE",
            body: JSON.stringify({ endpoint }),
          }).catch(() => null);
          removed = deleted !== null && deleted.status >= 200 && deleted.status < 300;
          if (removed)
            setStatus(previous =>
              previous
                ? { ...previous, pushDevices: Math.max(0, previous.pushDevices - 1) }
                : previous,
            );
        }
        const still = Boolean(await currentPushSubscription());
        setThisDeviceSubscribed(still);
        announce(
          removed && !still
            ? t(
                "Phone notifications are off for your whole account — every device, every role. Replies still wait for you inside Bondhon.",
                "আপনার পুরো অ্যাকাউন্টে ফোন বিজ্ঞপ্তি বন্ধ — সব ডিভাইসে, সব ভূমিকায়। উত্তর বন্ধনের ভেতরেই আপনার জন্য থাকবে।",
              )
            : t(
                "Phone notifications are off for your whole account, so no alerts will be sent to any device. This browser's own subscription could not be removed here; you can remove PROHOR notifications in your browser site settings.",
                "আপনার পুরো অ্যাকাউন্টে ফোন বিজ্ঞপ্তি বন্ধ, তাই কোনো ডিভাইসেই সতর্কবার্তা পাঠানো হবে না। এই ব্রাউজারের নিজের সাবস্ক্রিপশন এখান থেকে সরানো যায়নি; ব্রাউজারের সাইট সেটিংস থেকে প্রহরের বিজ্ঞপ্তি সরাতে পারেন।",
              ),
        );
      }
    } catch {
      announce(
        t(
          "Push could not be changed just now. Check the switch above for the actual state, then try again.",
          "এখন পুশ বদলানো যায়নি। আসল অবস্থা উপরের সুইচে দেখে আবার চেষ্টা করুন।",
        ),
      );
    } finally {
      setBusy("");
    }
  }

  async function toggleSms(optedIn: boolean) {
    if (busy || !status) return;
    if (optedIn && !status.phone) {
      announce(
        t(
          "Add and verify your phone number first, then SMS can be turned on.",
          "প্রথমে আপনার ফোন নম্বর দিয়ে যাচাই করুন, তারপর এসএমএস চালু করা যাবে।",
        ),
      );
      phoneRef.current?.focus();
      return;
    }
    setBusy("sms");
    setMessage("");
    try {
      const saved = await saveOptIn("sms", optedIn);
      if (saved === "signin") return signInAgain();
      if (saved !== "ok") throw new Error("unavailable");
      announce(
        optedIn
          ? t(
              "Text messages are on for your whole account. They only say something new or changed is waiting in Bondhon — never health details.",
              "আপনার পুরো অ্যাকাউন্টে টেক্সট বার্তা চালু হয়েছে। তাতে শুধু লেখা থাকবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে — স্বাস্থ্যের তথ্য কখনও নয়।",
            )
          : t(
              "Text messages are off for your whole account.",
              "আপনার পুরো অ্যাকাউন্টে টেক্সট বার্তা বন্ধ।",
            ),
      );
    } catch {
      announce(
        t(
          "Your choice could not be saved. It was not changed. Try again.",
          "আপনার পছন্দ সংরক্ষণ হয়নি। বদলায়নি। আবার চেষ্টা করুন।",
        ),
      );
    } finally {
      setBusy("");
    }
  }

  async function requestCode() {
    if (busy || resendIn > 0) return;
    const phone = normalizeDigits(phoneInput).trim();
    setBusy("otp-request");
    setMessage("");
    try {
      const { status: httpStatus, body } = await api("/api/notifications/phone/request-otp", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      const code = typeof body.code === "string" ? body.code : "";
      const maskedPhone = typeof body.maskedPhone === "string" ? body.maskedPhone : "";
      if (httpStatus === 401 || httpStatus === 403) return signInAgain();
      if (httpStatus >= 200 && httpStatus < 300) {
        setCodeSentTo(maskedPhone);
        setCodeSentFor(phone);
        setCodeInput("");
        setResendIn(60);
        announce(
          t(
            `A 6-digit code was sent by SMS to ${maskedPhone || "your phone"}. It works for 10 minutes.`,
            `${num(maskedPhone) || "আপনার ফোনে"} এসএমএসে ৬ সংখ্যার কোড পাঠানো হয়েছে। ১০ মিনিট চলবে।`,
          ),
        );
      } else if (code === "invalid-phone") {
        announce(
          t(
            "That phone number does not look right. Check it and try again; no code was sent.",
            "ফোন নম্বরটি ঠিক মনে হচ্ছে না। দেখে আবার চেষ্টা করুন; কোনো কোড পাঠানো হয়নি।",
          ),
        );
      } else if (code === "otp-rate-limited") {
        const wait = typeof body.waitSeconds === "number" && body.waitSeconds > 0
          ? Math.ceil(body.waitSeconds)
          : 60;
        setResendIn(wait);
        announce(
          t(
            `Too many codes requested. Please wait ${wait} seconds before asking for another.`,
            `অনেকবার কোড চাওয়া হয়েছে। আরেকটি চাওয়ার আগে ${num(wait)} সেকেন্ড অপেক্ষা করুন।`,
          ),
        );
      } else if (code === "sms-not-configured") {
        announce(
          t(
            "SMS is not configured yet, so no code can be sent.",
            "এসএমএস এখনও যুক্ত নয়, তাই কোড পাঠানো যাবে না।",
          ),
        );
      } else {
        announce(
          t(
            "The code could not be sent. Nothing was saved. Try again.",
            "কোড পাঠানো যায়নি। কিছু সংরক্ষণ হয়নি। আবার চেষ্টা করুন।",
          ),
        );
      }
    } catch {
      announce(
        t("The code could not be sent. Try again.", "কোড পাঠানো যায়নি। আবার চেষ্টা করুন।"),
      );
    } finally {
      setBusy("");
    }
  }

  async function verifyCode() {
    if (busy) return;
    const phone = normalizeDigits(phoneInput).trim();
    if (!codeSentFor || phone !== codeSentFor) {
      setCodeSentTo("");
      setCodeSentFor("");
      setCodeInput("");
      announce(
        t(
          "The number changed after the code was sent, so that code no longer matches. Send a new code to the number now shown.",
          "কোড পাঠানোর পর নম্বর বদলে গেছে, তাই সেই কোড আর মিলবে না। এখন দেখানো নম্বরে নতুন কোড পাঠান।",
        ),
      );
      return;
    }
    setBusy("otp-verify");
    setMessage("");
    try {
      const { status: httpStatus, body } = await api("/api/notifications/phone/verify-otp", {
        method: "POST",
        body: JSON.stringify({ phone, code: normalizeDigits(codeInput) }),
      });
      const code = typeof body.code === "string" ? body.code : "";
      if (httpStatus === 401 || httpStatus === 403) return signInAgain();
      if (httpStatus >= 200 && httpStatus < 300) {
        const maskedPhone = typeof body.maskedPhone === "string" ? body.maskedPhone : codeSentTo;
        setStatus(previous =>
          previous
            ? { ...previous, phone: { masked: maskedPhone, verifiedAt: new Date().toISOString() } }
            : previous,
        );
        setCodeInput("");
        setCodeSentTo("");
        setCodeSentFor("");
        invalidateNotificationStatus();
        // Verifying a number is not choosing SMS alerts: they turn on only
        // if the switch was already on, or when the user turns it on.
        const smsAlreadyOn = channels?.some(item => item.channel === "sms" && item.optedIn);
        announce(
          smsAlreadyOn
            ? t(
                "Phone verified. Text messages stay on, as you had already chosen.",
                "ফোন যাচাই হয়েছে। আপনার আগের পছন্দ অনুযায়ী টেক্সট বার্তা চালু থাকবে।",
              )
            : t(
                "Phone verified. Text messages are still off — turn on the Text message (SMS) switch above if you want them.",
                "ফোন যাচাই হয়েছে। টেক্সট বার্তা এখনও বন্ধ আছে — চাইলে উপরে টেক্সট বার্তা (এসএমএস) সুইচ চালু করুন।",
              ),
        );
      } else if (code === "otp-incorrect") {
        const attemptsLeft = typeof body.attemptsLeft === "number" ? body.attemptsLeft : 0;
        announce(
          t(
            `That code is not right. ${attemptsLeft} tries left.`,
            `কোডটি ঠিক নয়। আর ${num(attemptsLeft)} বার চেষ্টা করা যাবে।`,
          ),
        );
      } else if (code === "otp-expired") {
        announce(
          t("That code has expired. Ask for a new one.", "কোডটির সময় শেষ। নতুন কোড চান।"),
        );
      } else if (code === "otp-too-many-attempts") {
        announce(
          t(
            "Too many wrong tries. Ask for a new code.",
            "অনেকবার ভুল চেষ্টা হয়েছে। নতুন কোড চান।",
          ),
        );
      } else {
        announce(
          t(
            "The code could not be checked. Nothing was saved. Try again.",
            "কোড যাচাই করা যায়নি। কিছু সংরক্ষণ হয়নি। আবার চেষ্টা করুন।",
          ),
        );
      }
    } catch {
      announce(t("The code could not be checked. Try again.", "কোড যাচাই করা যায়নি। আবার চেষ্টা করুন।"));
    } finally {
      setBusy("");
    }
  }

  async function removePhone() {
    if (busy) return;
    setBusy("phone-remove");
    setMessage("");
    try {
      const { status: httpStatus } = await api("/api/notifications/phone", { method: "DELETE" });
      if (httpStatus === 401 || httpStatus === 403) return signInAgain();
      if (httpStatus < 200 || httpStatus >= 300) throw new Error("unavailable");
      setStatus(previous => (previous ? { ...previous, phone: null } : previous));
      setChannels(previous =>
        previous?.map(item => (item.channel === "sms" ? { ...item, optedIn: false } : item)) ??
        previous,
      );
      setPhoneInput("");
      setCodeInput("");
      setCodeSentTo("");
      setCodeSentFor("");
      setConfirmRemove(false);
      invalidateNotificationStatus();
      announce(
        t(
          "Phone number removed and text messages are off.",
          "ফোন নম্বর মুছে ফেলা হয়েছে এবং টেক্সট বার্তা বন্ধ।",
        ),
      );
    } catch {
      announce(
        t(
          "The phone number could not be removed. Nothing changed. Try again.",
          "ফোন নম্বর মোছা যায়নি। কিছু বদলায়নি। আবার চেষ্টা করুন।",
        ),
      );
    } finally {
      setBusy("");
    }
  }

  const names = {
    sms: t("Text message (SMS)", "টেক্সট বার্তা (এসএমএস)"),
    push: t("Phone notification (push)", "ফোন বিজ্ঞপ্তি (পুশ)"),
  };
  const configured = { sms: status?.smsConfigured ?? false, push: status?.pushConfigured ?? false };
  const anyConfigured = configured.sms || configured.push;
  const phoneDigits = normalizeDigits(phoneInput).replace(/\D/g, "");
  const sendCodeDisabledReason = busy
    ? t("Please wait — the last action is still finishing.", "অপেক্ষা করুন — আগের কাজটি এখনও শেষ হচ্ছে।")
    : resendIn > 0
      ? t(
          `A new code can be sent in ${resendIn} ${resendIn === 1 ? "second" : "seconds"}.`,
          `${num(resendIn)} সেকেন্ড পরে নতুন কোড পাঠানো যাবে।`,
        )
      : phoneDigits.length < 6
        ? t(
            "Write your mobile number first, then the code can be sent.",
            "প্রথমে আপনার মোবাইল নম্বর লিখুন, তারপর কোড পাঠানো যাবে।",
          )
        : "";
  const verifyDisabledReason = busy
    ? t("Please wait — the last action is still finishing.", "অপেক্ষা করুন — আগের কাজটি এখনও শেষ হচ্ছে।")
    : codeInput.length !== 6
      ? t(
          `Write the full 6-digit code (${codeInput.length} of 6 written) to verify.`,
          `যাচাই করতে পুরো ৬ সংখ্যার কোড লিখুন (${num(codeInput.length)}টি লেখা হয়েছে)।`,
        )
      : "";

  return (
    <section
      aria-labelledby={embedded ? undefined : "notify-title"}
      aria-label={embedded ? t("Notification choices", "বিজ্ঞপ্তির পছন্দ") : undefined}
      className={embedded ? "grid gap-2 text-sm" : "pro-card grid gap-3"}
    >
      {!embedded && (
        <h2 id="notify-title" className="text-xl font-semibold">
          {t("Notifications", "বিজ্ঞপ্তি")}
        </h2>
      )}
      <p>
        {t(
          "Everything important stays in Bondhon messages inside PROHOR. Notifications are off unless you turn them on, and could only ever say something new or changed is waiting in Bondhon — never health details. These choices apply to your whole account: every role and every device signed in to it.",
          "গুরুত্বপূর্ণ সবকিছু প্রহরের ভেতরে বন্ধন বার্তায় থাকে। আপনি চালু না করলে বিজ্ঞপ্তি বন্ধ থাকে, এবং তাতে শুধু লেখা থাকতে পারবে বন্ধনে নতুন কিছু বা পরিবর্তন অপেক্ষা করছে — স্বাস্থ্যের কোনো তথ্য নয়। এই পছন্দ আপনার পুরো অ্যাকাউন্টের জন্য: সব ভূমিকা ও সাইন ইন করা সব ডিভাইসে।",
        )}
      </p>
      {state === "ready" && !anyConfigured && (
        <p className="font-semibold">
          {t(
            "Status: no SMS or push service is available yet, so alerts are off for your account. These switches stay off so they never promise a message that cannot arrive. Check Bondhon for replies.",
            "অবস্থা: এখনও কোনো এসএমএস বা পুশ সেবা চালু নেই, তাই আপনার অ্যাকাউন্টে সতর্কবার্তা বন্ধ। আসতে পারে না এমন বার্তার প্রতিশ্রুতি যাতে না হয়, তাই এই সুইচ বন্ধ থাকবে। উত্তরের জন্য বন্ধন দেখুন।",
          )}
        </p>
      )}
      {state === "ready" && anyConfigured && status && channels && (
        <p className="font-semibold">
          {(() => {
            // One truth: a service being available is not alerts being
            // on for THIS account. Push needs the switch on AND a
            // connected device; SMS needs the switch on AND a verified
            // number. Say the current off / 0-device state plainly.
            const pushOn = channels.find(item => item.channel === "push")?.optedIn === true;
            const smsOn = channels.find(item => item.channel === "sms")?.optedIn === true;
            const pushPart = !configured.push
              ? t("the push service is not available yet", "পুশ সেবা এখনও চালু নেই")
              : pushOn && status.pushDevices > 0
                ? t(`push is on for your account with ${status.pushDevices} connected ${status.pushDevices === 1 ? "device" : "devices"}`, `আপনার অ্যাকাউন্টে পুশ চালু আছে, যুক্ত ডিভাইস ${num(status.pushDevices)}টি`)
                : pushOn
                  ? t("push is switched on for your account but no device is connected (0 devices), so no push alert can arrive until you connect a device here", "আপনার অ্যাকাউন্টে পুশের সুইচ চালু, কিন্তু কোনো ডিভাইস যুক্ত নেই (০টি ডিভাইস), তাই এখানে ডিভাইস যুক্ত না করা পর্যন্ত কোনো পুশ সতর্কবার্তা আসতে পারবে না")
                  : t(`push is off for your account (${status.pushDevices} connected ${status.pushDevices === 1 ? "device" : "devices"}), so no push alert will arrive`, `আপনার অ্যাকাউন্টে পুশ বন্ধ আছে (যুক্ত ডিভাইস ${num(status.pushDevices)}টি), তাই কোনো পুশ সতর্কবার্তা আসবে না`);
            const smsPart = !configured.sms
              ? t("the SMS service is not available yet", "এসএমএস সেবা এখনও চালু নেই")
              : smsOn && status.phone?.verifiedAt
                ? t("SMS is on for your account with a verified number", "আপনার অ্যাকাউন্টে এসএমএস চালু আছে, যাচাই করা নম্বরসহ")
                : smsOn
                  ? t("SMS is switched on for your account but no verified number is saved, so no text alert can arrive until you verify a number below", "আপনার অ্যাকাউন্টে এসএমএসের সুইচ চালু, কিন্তু যাচাই করা নম্বর রাখা নেই, তাই নিচে নম্বর যাচাই না করা পর্যন্ত কোনো টেক্সট সতর্কবার্তা আসতে পারবে না")
                  : t("SMS is off for your account, so no text alert will arrive", "আপনার অ্যাকাউন্টে এসএমএস বন্ধ আছে, তাই কোনো টেক্সট সতর্কবার্তা আসবে না");
            return t(`Status: ${pushPart}; ${smsPart}.`, `অবস্থা: ${pushPart}; ${smsPart}।`);
          })()}
        </p>
      )}
      {state === "loading" && <p role="status">{t("Loading…", "লোড হচ্ছে…")}</p>}
      {state === "signin" && (
        <div className="grid gap-2">
          <p role="status">
            {t(
              "Sign in to manage notification choices. Nothing was changed.",
              "বিজ্ঞপ্তির পছন্দ ঠিক করতে সাইন ইন করুন। কিছু বদলায়নি।",
            )}
          </p>
          <Link href="/sign-in" className="pro-btn pro-btn-primary justify-self-start">
            {t("Sign in", "সাইন ইন")}
          </Link>
        </div>
      )}
      {state === "error" && (
        <div className="grid gap-2">
          <p role="alert">
            {t(
              "Notification choices could not be loaded. Nothing has changed. Replies still wait for you inside Bondhon.",
              "বিজ্ঞপ্তির পছন্দ লোড করা যায়নি। কিছু বদলায়নি। উত্তর বন্ধনের ভেতরেই আপনার জন্য থাকবে।",
            )}
          </p>
          <button
            type="button"
            className="pro-btn pro-btn-secondary justify-self-start"
            onClick={() => {
              setState("loading");
              setReload(value => value + 1);
            }}
          >
            {t("Try again", "আবার চেষ্টা করুন")}
          </button>
        </div>
      )}
      {state === "ready" &&
        channels?.map(item => (
          <div key={item.channel} className="grid gap-1">
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="size-5"
                checked={
                  item.optedIn &&
                  configured[item.channel] &&
                  (item.channel === "sms" || thisDeviceSubscribed)
                }
                disabled={!configured[item.channel] || busy !== ""}
                aria-describedby={`${uid}-notify`}
                onChange={event =>
                  void (item.channel === "push"
                    ? togglePush(event.currentTarget.checked)
                    : toggleSms(event.currentTarget.checked))
                }
              />
              <span>
                {names[item.channel]}{" "}
                <span className="text-pro-muted">
                  —{" "}
                  {!configured[item.channel]
                    ? t("service not available yet, so this switch cannot be turned on", "সেবা এখনও চালু নেই, তাই এই সুইচ চালু করা যাবে না")
                    : item.channel === "push" && item.optedIn && !thisDeviceSubscribed
                      ? t("on for your account on another device; turn on here too if you want this one", "অন্য ডিভাইসে আপনার অ্যাকাউন্টে চালু; এই ডিভাইসেও চাইলে এখানে চালু করুন")
                      : item.optedIn
                        ? t("on for your whole account", "আপনার পুরো অ্যাকাউন্টে চালু")
                        : t("off", "বন্ধ")}
                </span>
              </span>
            </label>
            {item.channel === "push" && configured.push && item.optedIn && !thisDeviceSubscribed && (
              <button
                type="button"
                className="pro-btn pro-btn-secondary justify-self-start"
                disabled={busy !== ""}
                onClick={() => void togglePush(false)}
              >
                {t("Turn push off for all devices", "সব ডিভাইসে পুশ বন্ধ করুন")}
              </button>
            )}
          </div>
        ))}
      {state === "ready" && configured.push && status && (
        <p className="text-pro-muted">
          {t(
            `Connected devices for push: ${status.pushDevices}. This device: ${thisDeviceSubscribed ? "connected" : "not connected"}. A push alert arrives only if push is turned on above AND a device is connected here. Turning push off stops alerts on every device; each device must be connected here once to receive them.`,
            `পুশের জন্য যুক্ত ডিভাইস: ${num(status.pushDevices)}টি। এই ডিভাইস: ${thisDeviceSubscribed ? "যুক্ত" : "যুক্ত নয়"}। পুশ সতর্কবার্তা শুধু তখনই আসবে, যদি ওপরে পুশ চালু থাকে এবং এখানে একটি ডিভাইস যুক্ত থাকে। পুশ বন্ধ করলে সব ডিভাইসে সতর্কবার্তা বন্ধ হবে; পেতে হলে প্রতিটি ডিভাইস এখান থেকে একবার যুক্ত করতে হবে।`,
          )}
        </p>
      )}
      {state === "ready" && configured.push && !pushSupported() && (
        <p className="text-pro-muted">
          {t(
            "This browser cannot receive push notifications. On iPhone, add PROHOR to your Home Screen first, then open it from there.",
            "এই ব্রাউজারে পুশ বিজ্ঞপ্তি পাওয়া যাবে না। আইফোনে প্রথমে প্রহরকে হোম স্ক্রিনে যোগ করে সেখান থেকে খুলুন।",
          )}
        </p>
      )}
      {state === "ready" && configured.sms && (
        <div className="grid gap-2">
          {status?.phone ? (
            <>
              <p>
                {t("Verified phone:", "যাচাই করা ফোন:")} {num(status.phone.masked)}
              </p>
              {!confirmRemove ? (
                <button
                  type="button"
                  className="pro-btn pro-btn-secondary justify-self-start"
                  disabled={busy !== ""}
                  onClick={() => setConfirmRemove(true)}
                >
                  {t("Remove this number", "এই নম্বর মুছুন")}
                </button>
              ) : (
                <div className="grid gap-2" role="alertdialog" aria-label={t("Remove this phone number?", "এই ফোন নম্বর মুছবেন?")}>
                  <p>
                    {t(
                      `Remove ${status.phone.masked}? Text messages will turn off, and you would need to verify a number again to use SMS. Bondhon messages inside PROHOR are not affected.`,
                      `${num(status.phone.masked)} মুছবেন? টেক্সট বার্তা বন্ধ হয়ে যাবে, আর এসএমএস ব্যবহার করতে আবার নম্বর যাচাই করতে হবে। প্রহরের ভেতরে বন্ধন বার্তায় কোনো প্রভাব পড়বে না।`,
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="pro-btn pro-btn-primary"
                      disabled={busy !== ""}
                      onClick={() => void removePhone()}
                    >
                      {t("Yes, remove this number", "হ্যাঁ, এই নম্বর মুছুন")}
                    </button>
                    <button
                      type="button"
                      className="pro-btn pro-btn-secondary"
                      disabled={busy !== ""}
                      onClick={() => setConfirmRemove(false)}
                    >
                      {t("Keep this number", "নম্বরটি রাখুন")}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <label className="grid gap-1" htmlFor={`${uid}-phone`}>
                <span>{t("Your mobile number for text messages", "টেক্সট বার্তার জন্য আপনার মোবাইল নম্বর")}</span>
                <input
                  ref={phoneRef}
                  id={`${uid}-phone`}
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder={t("01XXXXXXXXX", "০১XXXXXXXXX")}
                  className="pro-input min-h-12"
                  value={phoneInput}
                  onChange={event => {
                    const next = normalizeDigits(event.currentTarget.value);
                    setPhoneInput(next);
                    if (codeSentFor && next.trim() !== codeSentFor) {
                      setCodeSentTo("");
                      setCodeSentFor("");
                      setCodeInput("");
                      setMessage(
                        t(
                          "The number changed after the code was sent, so that code no longer matches. Send a new code to the number now shown.",
                          "কোড পাঠানোর পর নম্বর বদলে গেছে, তাই সেই কোড আর মিলবে না। এখন দেখানো নম্বরে নতুন কোড পাঠান।",
                        ),
                      );
                    }
                  }}
                />
              </label>
              <p className="text-pro-muted">
                {t(
                  "We send a 6-digit code by SMS to check the number is yours. Verifying does not turn text messages on by itself — that stays your choice on the switch above. Your number is used only for these notifications; message charges from your operator may apply for receiving SMS.",
                  "নম্বরটি আপনার কিনা যাচাই করতে এসএমএসে ৬ সংখ্যার কোড পাঠানো হবে। যাচাই করলেই টেক্সট বার্তা চালু হয় না — সেটি উপরের সুইচে আপনার পছন্দ। নম্বরটি শুধু এই বিজ্ঞপ্তির জন্য ব্যবহার হবে; এসএমএস পেতে অপারেটরের চার্জ লাগতে পারে।",
                )}
              </p>
              <button
                type="button"
                className="pro-btn pro-btn-secondary justify-self-start"
                disabled={busy !== "" || resendIn > 0 || phoneDigits.length < 6}
                aria-describedby={sendCodeDisabledReason ? `${uid}-send-reason` : undefined}
                onClick={() => void requestCode()}
              >
                {resendIn > 0
                  ? t(`Send a new code in ${resendIn}s`, `${num(resendIn)} সেকেন্ড পরে নতুন কোড পাঠান`)
                  : codeSentTo
                    ? t("Send a new code", "নতুন কোড পাঠান")
                    : t("Send code by SMS", "এসএমএসে কোড পাঠান")}
              </button>
              {sendCodeDisabledReason && (
                <p id={`${uid}-send-reason`} className="text-pro-muted">
                  {sendCodeDisabledReason}
                </p>
              )}
              {codeSentTo && (
                <>
                  <label className="grid gap-1" htmlFor={`${uid}-code`}>
                    <span>{t(`Code sent to ${codeSentTo}`, `${num(codeSentTo)} নম্বরে পাঠানো কোড`)}</span>
                    <input
                      id={`${uid}-code`}
                      type="text"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      className="pro-input min-h-12"
                      value={codeInput}
                      onChange={event =>
                        setCodeInput(
                          normalizeDigits(event.currentTarget.value).replace(/[^0-9]/g, "").slice(0, 6),
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="pro-btn pro-btn-primary justify-self-start"
                    disabled={busy !== "" || codeInput.length !== 6}
                    aria-describedby={verifyDisabledReason ? `${uid}-verify-reason` : undefined}
                    onClick={() => void verifyCode()}
                  >
                    {t("Verify number", "নম্বর যাচাই করুন")}
                  </button>
                  {verifyDisabledReason && (
                    <p id={`${uid}-verify-reason`} className="text-pro-muted">
                      {verifyDisabledReason}
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
      {state === "ready" && (
        <p id={`${uid}-notify`} className="text-pro-muted">
          {busy
            ? t(
                "Saving your choice — the switches wait until it finishes, so the state you see is the real one.",
                "আপনার পছন্দ সংরক্ষণ হচ্ছে — শেষ না হওয়া পর্যন্ত সুইচ অপেক্ষা করবে, যাতে দেখানো অবস্থাই আসল হয়।",
              )
            : anyConfigured
              ? t(
                  "Turning a channel off stops it right away, for your whole account. Notifications never include health details or message text.",
                  "কোনো মাধ্যম বন্ধ করলে সঙ্গে সঙ্গে বন্ধ হয়ে যাবে, আপনার পুরো অ্যাকাউন্টের জন্য। বিজ্ঞপ্তিতে কখনো স্বাস্থ্যের তথ্য বা বার্তার লেখা থাকে না।",
                )
              : t(
                  "These switches stay off until an SMS/push service is available, so they never promise a message that cannot arrive. Check Bondhon for replies.",
                  "এসএমএস/পুশ সেবা যুক্ত না হওয়া পর্যন্ত এই সুইচ বন্ধ থাকবে, যাতে আসতে পারে না এমন বার্তার প্রতিশ্রুতি না হয়। উত্তরের জন্য বন্ধন দেখুন।",
                )}
        </p>
      )}
      <p role="status" aria-live="polite" aria-atomic="true">
        {message}
      </p>
    </section>
  );
}
