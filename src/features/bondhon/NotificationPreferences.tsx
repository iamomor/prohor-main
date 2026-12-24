"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import {
  currentPushSubscription,
  pushSupported,
  subscribeToPush,
  unsubscribeFromPush,
} from "@/lib/notifications/client";

type Channel = { channel: "sms" | "push"; optedIn: boolean };
type Status = {
  pushConfigured: boolean;
  smsConfigured: boolean;
  vapidPublicKey: string | null;
  storageReady: boolean;
  pushDevices: number;
  phone: { masked: string; verifiedAt: string } | null;
};

// Notifications are real when the server says a provider is configured
// (VAPID/SMS env + dispatch key + storage migration); until then the switches
// stay off and say so, exactly as before. Either way a notification can only
// ever say "You have a new message in PROHOR" — never health details, names
// or message text. In-app Bondhon messages stay the source of truth.
/** `embedded`: inside the Bondhon rail card, which already has the heading and frame. */
export function NotificationPreferences({ embedded = false }: { embedded?: boolean } = {}) {
  const { language } = useLanguage();
  const t = (en: string, bn: string) => (language === "bn" ? bn : en);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "signin" | "error">("loading");
  const [busy, setBusy] = useState("");
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [codeSentTo, setCodeSentTo] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [thisDeviceSubscribed, setThisDeviceSubscribed] = useState(false);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const uid = useId();

  useEffect(() => {
    const controller = new AbortController();
    const load = async (path: string) => {
      const response = await fetch(path, {
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) return "signin" as const;
      if (!response.ok) throw new Error("unavailable");
      return response.json();
    };
    Promise.all([load("/api/notifications/preferences"), load("/api/notifications/status")])
      .then(async ([preferences, notificationStatus]) => {
        if (preferences === "signin" || notificationStatus === "signin") return setState("signin");
        setChannels((preferences as { channels: Channel[] }).channels);
        setStatus(notificationStatus as Status);
        setThisDeviceSubscribed(Boolean(await currentPushSubscription()));
        setState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  function announce(text: string) {
    setMessage(text);
    requestAnimationFrame(() => statusRef.current?.focus());
  }

  async function saveOptIn(channel: Channel["channel"], optedIn: boolean): Promise<boolean> {
    const response = await fetch("/api/notifications/preferences", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, optedIn }),
    });
    if (!response.ok) return false;
    setChannels(previous =>
      previous?.map(item => (item.channel === channel ? { ...item, optedIn } : item)) ?? previous,
    );
    return true;
  }

  async function togglePush(optedIn: boolean) {
    if (busy || !status) return;
    setBusy("push");
    setMessage("");
    try {
      if (optedIn) {
        if (!status.vapidPublicKey) throw new Error("not-configured");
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
        const stored = await fetch("/api/notifications/push/subscribe", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(outcome.subscription),
        });
        if (!stored.ok) throw new Error("unavailable");
        setThisDeviceSubscribed(true);
        if (!(await saveOptIn("push", true))) throw new Error("unavailable");
        announce(
          t(
            "Phone notifications are on for this device. They only say you have a new message in PROHOR.",
            "এই ডিভাইসে ফোন বিজ্ঞপ্তি চালু হয়েছে। তাতে শুধু লেখা থাকবে প্রহরে আপনার নতুন বার্তা আছে।",
          ),
        );
      } else {
        const endpoint = await unsubscribeFromPush();
        if (endpoint) {
          await fetch("/api/notifications/push/subscribe", {
            method: "DELETE",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint }),
          }).catch(() => null);
        }
        setThisDeviceSubscribed(false);
        if (!(await saveOptIn("push", false))) throw new Error("unavailable");
        announce(
          t(
            "Phone notifications are off. Replies still wait for you inside Bondhon.",
            "ফোন বিজ্ঞপ্তি বন্ধ। উত্তর বন্ধনের ভেতরেই আপনার জন্য থাকবে।",
          ),
        );
      }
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
      if (!(await saveOptIn("sms", optedIn))) throw new Error("unavailable");
      announce(
        optedIn
          ? t(
              "Text messages are on. They only say you have a new message in PROHOR.",
              "টেক্সট বার্তা চালু হয়েছে। তাতে শুধু লেখা থাকবে প্রহরে আপনার নতুন বার্তা আছে।",
            )
          : t("Text messages are off.", "টেক্সট বার্তা বন্ধ।"),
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
    setBusy("otp-request");
    setMessage("");
    try {
      const response = await fetch("/api/notifications/phone/request-otp", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneInput }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        code?: string;
        maskedPhone?: string;
        waitSeconds?: number;
      };
      if (response.ok) {
        setCodeSentTo(body.maskedPhone ?? "");
        setResendIn(60);
        announce(
          t(
            `A 6-digit code was sent by SMS to ${body.maskedPhone ?? "your phone"}. It works for 10 minutes.`,
            `${body.maskedPhone ?? "আপনার ফোনে"} এসএমএসে ৬ সংখ্যার কোড পাঠানো হয়েছে। ১০ মিনিট চলবে।`,
          ),
        );
      } else if (body.code === "invalid-phone") {
        announce(
          t(
            "That phone number does not look right. Check it and try again; no code was sent.",
            "ফোন নম্বরটি ঠিক মনে হচ্ছে না। দেখে আবার চেষ্টা করুন; কোনো কোড পাঠানো হয়নি।",
          ),
        );
      } else if (body.code === "otp-rate-limited") {
        setResendIn(body.waitSeconds ?? 60);
        announce(
          t(
            "Too many codes requested. Please wait before asking for another.",
            "অনেকবার কোড চাওয়া হয়েছে। আরেকটি চাওয়ার আগে অপেক্ষা করুন।",
          ),
        );
      } else if (body.code === "sms-not-configured") {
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
    setBusy("otp-verify");
    setMessage("");
    try {
      const response = await fetch("/api/notifications/phone/verify-otp", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneInput, code: codeInput }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        code?: string;
        maskedPhone?: string;
        attemptsLeft?: number;
      };
      if (response.ok) {
        setStatus(previous =>
          previous
            ? {
                ...previous,
                phone: { masked: body.maskedPhone ?? "", verifiedAt: new Date().toISOString() },
              }
            : previous,
        );
        setCodeInput("");
        setCodeSentTo("");
        const turnedOn = await saveOptIn("sms", true);
        announce(
          turnedOn
            ? t(
                "Phone verified and text messages are on. They only say you have a new message in PROHOR.",
                "ফোন যাচাই হয়েছে এবং টেক্সট বার্তা চালু হয়েছে। তাতে শুধু লেখা থাকবে প্রহরে আপনার নতুন বার্তা আছে।",
              )
            : t(
                "Phone verified. Turn on text messages above when you are ready.",
                "ফোন যাচাই হয়েছে। প্রস্তুত হলে উপরে টেক্সট বার্তা চালু করুন।",
              ),
        );
      } else if (body.code === "otp-incorrect") {
        announce(
          t(
            `That code is not right. ${body.attemptsLeft ?? 0} tries left.`,
            `কোডটি ঠিক নয়। আর ${body.attemptsLeft ?? 0} বার চেষ্টা করা যাবে।`,
          ),
        );
      } else if (body.code === "otp-expired") {
        announce(
          t("That code has expired. Ask for a new one.", "কোডটির সময় শেষ। নতুন কোড চান।"),
        );
      } else if (body.code === "otp-too-many-attempts") {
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
      const response = await fetch("/api/notifications/phone", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("unavailable");
      setStatus(previous => (previous ? { ...previous, phone: null } : previous));
      setChannels(previous =>
        previous?.map(item => (item.channel === "sms" ? { ...item, optedIn: false } : item)) ??
        previous,
      );
      setPhoneInput("");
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
          "Everything important stays in Bondhon messages inside PROHOR. Notifications are off unless you turn them on, and could only ever say “You have a new message in PROHOR” — never health details.",
          "গুরুত্বপূর্ণ সবকিছু প্রহরের ভেতরে বন্ধন বার্তায় থাকে। আপনি চালু না করলে বিজ্ঞপ্তি বন্ধ থাকে, এবং তাতে শুধু “প্রহরে আপনার একটি নতুন বার্তা আছে” লেখা থাকতে পারবে — স্বাস্থ্যের কোনো তথ্য নয়।",
        )}
      </p>
      {state === "ready" && !anyConfigured && (
        <p className="font-semibold">
          {t(
            "Status: no SMS or push service is connected yet. These switches stay off so they never promise a message that cannot arrive. Check Bondhon for replies.",
            "অবস্থা: এখনও কোনো এসএমএস বা পুশ সেবা যুক্ত নয়। আসতে পারে না এমন বার্তার প্রতিশ্রুতি যাতে না হয়, তাই এই সুইচ বন্ধ থাকবে। উত্তরের জন্য বন্ধন দেখুন।",
          )}
        </p>
      )}
      {state === "loading" && <p role="status">{t("Loading…", "লোড হচ্ছে…")}</p>}
      {state === "signin" && (
        <p role="status">
          {t("Sign in to manage notification choices.", "বিজ্ঞপ্তির পছন্দ ঠিক করতে সাইন ইন করুন।")}
        </p>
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
          <label key={item.channel} className="flex min-h-12 items-center gap-3">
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
                  ? t("not connected yet", "এখনও যুক্ত নয়")
                  : item.channel === "push" && item.optedIn && !thisDeviceSubscribed
                    ? t("on for another device; turn on here too if you want this one", "অন্য ডিভাইসে চালু; এই ডিভাইসেও চাইলে এখানে চালু করুন")
                    : item.optedIn
                      ? t("on", "চালু")
                      : t("off", "বন্ধ")}
              </span>
            </span>
          </label>
        ))}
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
                {t("Verified phone:", "যাচাই করা ফোন:")} {status.phone.masked}
              </p>
              <button
                type="button"
                className="pro-btn pro-btn-secondary justify-self-start"
                disabled={busy !== ""}
                onClick={() => void removePhone()}
              >
                {t("Remove this number", "এই নম্বর মুছুন")}
              </button>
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
                  placeholder="01XXXXXXXXX"
                  className="pro-input min-h-12"
                  value={phoneInput}
                  onChange={event => setPhoneInput(event.currentTarget.value)}
                />
              </label>
              <p className="text-pro-muted">
                {t(
                  "We send a 6-digit code by SMS to check the number is yours. Your number is used only for these notifications; message charges from your operator may apply for receiving SMS.",
                  "নম্বরটি আপনার কিনা যাচাই করতে এসএমএসে ৬ সংখ্যার কোড পাঠানো হবে। নম্বরটি শুধু এই বিজ্ঞপ্তির জন্য ব্যবহার হবে; এসএমএস পেতে অপারেটরের চার্জ লাগতে পারে।",
                )}
              </p>
              <button
                type="button"
                className="pro-btn pro-btn-secondary justify-self-start"
                disabled={busy !== "" || resendIn > 0 || phoneInput.trim().length < 6}
                onClick={() => void requestCode()}
              >
                {resendIn > 0
                  ? t(`Send a new code in ${resendIn}s`, `${resendIn} সেকেন্ড পরে নতুন কোড পাঠান`)
                  : codeSentTo
                    ? t("Send a new code", "নতুন কোড পাঠান")
                    : t("Send code by SMS", "এসএমএসে কোড পাঠান")}
              </button>
              {codeSentTo && (
                <>
                  <label className="grid gap-1" htmlFor={`${uid}-code`}>
                    <span>{t(`Code sent to ${codeSentTo}`, `${codeSentTo} নম্বরে পাঠানো কোড`)}</span>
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
                        setCodeInput(event.currentTarget.value.replace(/[^0-9]/g, ""))
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="pro-btn pro-btn-primary justify-self-start"
                    disabled={busy !== "" || codeInput.length !== 6}
                    onClick={() => void verifyCode()}
                  >
                    {t("Verify number", "নম্বর যাচাই করুন")}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
      {state === "ready" && (
        <p id={`${uid}-notify`} className="text-pro-muted">
          {anyConfigured
            ? t(
                "Turning a channel off stops it right away. Notifications never include health details or message text.",
                "কোনো মাধ্যম বন্ধ করলে সঙ্গে সঙ্গে বন্ধ হয়ে যাবে। বিজ্ঞপ্তিতে কখনো স্বাস্থ্যের তথ্য বা বার্তার লেখা থাকে না।",
              )
            : t(
                "These switches stay off until an SMS/push service is connected, so they never promise a message that cannot arrive. Check Bondhon for replies.",
                "এসএমএস/পুশ সেবা যুক্ত না হওয়া পর্যন্ত এই সুইচ বন্ধ থাকবে, যাতে আসতে পারে না এমন বার্তার প্রতিশ্রুতি না হয়। উত্তরের জন্য বন্ধন দেখুন।",
              )}
        </p>
      )}
      <p ref={statusRef} tabIndex={-1} role="status" aria-atomic="true">
        {message}
      </p>
    </section>
  );
}
