"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";

type Channel = { channel: "sms" | "push"; optedIn: boolean };

// Opt-in is stored, but no SMS/push provider exists: nothing is ever sent or "delivered". In-app messages stay the source of truth.
/** `embedded`: inside the Bondhon rail card, which already has the heading and frame. */
export function NotificationPreferences({ embedded = false }: { embedded?: boolean } = {}) {
  const { language } = useLanguage();
  const t = (en: string, bn: string) => (language === "bn" ? bn : en);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "signin" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [message, setMessage] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const uid = useId();

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/notifications/preferences", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (response.status === 401 || response.status === 403) return setState("signin");
        if (!response.ok) throw new Error("unavailable");
        setChannels(((await response.json()) as { channels: Channel[] }).channels); setState("ready");
      }).catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => controller.abort();
  }, [reload]);

  async function toggle(channel: Channel["channel"], optedIn: boolean) {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/notifications/preferences", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel, optedIn }) });
      if (!response.ok) throw new Error("unavailable");
      setChannels(previous => previous?.map(item => item.channel === channel ? { ...item, optedIn } : item) ?? previous);
      setMessage(optedIn ? t("Preference saved. No notification service is connected yet, so nothing will be sent.", "পছন্দ সংরক্ষিত হয়েছে। এখনো কোনো বিজ্ঞপ্তি সেবা যুক্ত নেই, তাই কিছুই পাঠানো হবে না।")
        : t("Preference saved: this channel is off.", "পছন্দ সংরক্ষিত হয়েছে: এই মাধ্যম বন্ধ।"));
    } catch { setMessage(t("Your choice could not be saved. It was not changed. Try again.", "আপনার পছন্দ সংরক্ষণ হয়নি। বদলায়নি। আবার চেষ্টা করুন।")); }
    finally { setBusy(false); requestAnimationFrame(() => status.current?.focus()); }
  }

  const names = { sms: t("Text message (SMS)", "টেক্সট বার্তা (এসএমএস)"), push: t("Phone notification (push)", "ফোন বিজ্ঞপ্তি (পুশ)") };
  return (
    <section aria-labelledby={embedded ? undefined : "notify-title"} aria-label={embedded ? t("Notification choices", "বিজ্ঞপ্তির পছন্দ") : undefined} className={embedded ? "grid gap-2 text-sm" : "pro-card grid gap-3"}>
      {!embedded && <h2 id="notify-title" className="text-xl font-semibold">{t("Notifications", "বিজ্ঞপ্তি")}</h2>}
      <p>{t("Everything important stays in Bondhon messages inside PROHOR. Notifications are off unless you turn them on, and could only ever say “You have a new message in PROHOR” — never health details.", "গুরুত্বপূর্ণ সবকিছু প্রহরের ভেতরে বন্ধন বার্তায় থাকে। আপনি চালু না করলে বিজ্ঞপ্তি বন্ধ থাকে, এবং তাতে শুধু “প্রহরে আপনার একটি নতুন বার্তা আছে” লেখা থাকতে পারবে — স্বাস্থ্যের কোনো তথ্য নয়।")}</p>
      <p className="font-semibold">{t("Status: no SMS or push service is connected. Turning a channel on records your choice only; nothing is sent and nothing can be marked delivered.", "অবস্থা: কোনো এসএমএস বা পুশ সেবা যুক্ত নেই। চালু করলে শুধু আপনার পছন্দ রাখা হয়; কিছু পাঠানো হয় না এবং “পৌঁছেছে” দেখানো যায় না।")}</p>
      {state === "loading" && <p role="status">{t("Loading…", "লোড হচ্ছে…")}</p>}
      {state === "signin" && <p role="status">{t("Sign in to manage notification choices.", "বিজ্ঞপ্তির পছন্দ ঠিক করতে সাইন ইন করুন।")}</p>}
      {state === "error" && <div className="grid gap-2">
        <p role="alert">{t("Notification choices could not be loaded. Nothing has changed. Replies still wait for you inside Bondhon.", "বিজ্ঞপ্তির পছন্দ লোড করা যায়নি। কিছু বদলায়নি। উত্তর বন্ধনের ভেতরেই আপনার জন্য থাকবে।")}</p>
        <button type="button" className="pro-btn pro-btn-secondary justify-self-start" onClick={() => { setState("loading"); setReload(value => value + 1); }}>{t("Try again", "আবার চেষ্টা করুন")}</button>
      </div>}
      {state === "ready" && channels?.map(item => (
        <label key={item.channel} className="flex min-h-12 items-center gap-3">
          <input type="checkbox" className="size-5" checked={item.optedIn} disabled aria-describedby={`${uid}-notify`} onChange={event => void toggle(item.channel, event.currentTarget.checked)} />
          <span>{names[item.channel]} <span className="text-pro-muted">— {t("not connected yet", "এখনও যুক্ত নয়")}</span></span>
        </label>
      ))}
      {state === "ready" && <p id={`${uid}-notify`} className="text-pro-muted">{t("These switches stay off until an SMS/push service is connected, so they never promise a message that cannot arrive. Check Bondhon for replies.", "এসএমএস/পুশ সেবা যুক্ত না হওয়া পর্যন্ত এই সুইচ বন্ধ থাকবে, যাতে আসতে পারে না এমন বার্তার প্রতিশ্রুতি না হয়। উত্তরের জন্য বন্ধন দেখুন।")}</p>}
      <p ref={status} tabIndex={-1} role="status" aria-atomic="true">{message}</p>
    </section>
  );
}
