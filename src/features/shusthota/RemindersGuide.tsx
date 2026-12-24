"use client";

import { useId, useState } from "react";
import { Bell, Calendar, Download, Info, ShieldAlert, Smartphone } from "lucide-react";
import { AppButton } from "@/components/ui/AppButton";
import { useLanguage } from "@/i18n/use-language";

const copy = {
  eyebrow: { en: "REMINDERS & CALENDAR", bn: "রিমাইন্ডার ও ক্যালেন্ডার" },
  title: { en: "Reminders & calendar export", bn: "রিমাইন্ডার ও ক্যালেন্ডার এক্সপোর্ট" },
  lead: {
    en: "Clear, honest information about reminder capabilities. We distinguish between one-time calendar files and automated background notifications.",
    bn: "রিমাইন্ডার সুবিধার স্পষ্ট ও সত্যনিষ্ঠ বিবরণ। আমরা এককালীন ক্যালেন্ডার ফাইল এবং স্বয়ংক্রিয় ব্যাকগ্রাউন্ড নোটিফিকেশনের পার্থক্য স্পষ্টভাবে তুলে ধরি।",
  },
  channelTitle: { en: "Delivery channel capabilities", bn: "নোটিফিকেশন চ্যানেলের অবস্থা" },
  calendarTitle: { en: "1. Device calendar export (.ics)", bn: "১. ডিভাইসের ক্যালেন্ডার এক্সপোর্ট (.ics)" },
  calendarDesc: {
    en: "Downloads a standard .ics calendar file that you can open in Google Calendar, Apple Calendar, or Outlook to schedule a quiet personal check-in. This is a manual one-time file export, NOT an active push reminder service.",
    bn: "একটি প্রমিত .ics ফাইল ডাউনলোড করে যা গুগল ক্যালেন্ডার, অ্যাপল ক্যালেন্ডার বা আউটলুকে খুলে নিজের জন্য শান্ত খোঁজখবরের সময় নির্ধারণ করা যায়। এটি এককালীন ফাইল ডাউনলোড, কোনো স্বয়ংক্রিয় পুশ নোটিফিকেশন নয়।",
  },
  downloadIcsBtn: { en: "Download .ics calendar event", bn: ".ics ক্যালেন্ডার ইভেন্ট ডাউনলোড" },
  browserTitle: { en: "2. Browser notifications", bn: "২. ব্রাউজার নোটিফিকেশন" },
  browserDesc: {
    en: "Requires active browser tab and explicit browser notification permission. Cannot fire when the device is locked or the browser is closed without background push infrastructure.",
    bn: "ব্রাউজার ট্যাব খোলা থাকা এবং ব্রাউজার অনুমতির প্রয়োজন। ব্যাকগ্রাউন্ড পুশ অবকাঠামো ছাড়া ফোন লক থাকলে বা ব্রাউজার বন্ধ থাকলে কাজ করতে পারে না।",
  },
  pushTitle: { en: "3. Background push notifications", bn: "৩. ব্যাকগ্রাউন্ড পুশ নোটিফিকেশন" },
  pushDesc: {
    en: "Currently unavailable. Requires service worker web-push server integration and verified scheduled background worker.",
    bn: "বর্তমানে অনুপলব্ধ। সার্ভিস ওয়ার্কার ওয়েব-পুশ সার্ভার এবং নির্ধারিত ব্যাকগ্রাউন্ড ওয়ার্কারের প্রয়োজন যা এই পরিবেশে সংযুক্ত নেই।",
  },
  unavailableTag: { en: "Unavailable in demo", bn: "ডেমোতে অনুপলব্ধ" },
  manualTag: { en: "Manual download only", bn: "শুধুমাত্র ম্যানুয়াল ডাউনলোড" },
} as const;

export function RemindersGuide() {
  const { language, t } = useLanguage();
  const id = useId();
  // Structured confirmation so a language switch re-renders it.
  const [downloaded, setDownloaded] = useState<{ startIso: string; frequency: "once" | "daily" | "weekly" } | null>(null);
  const [time, setTime] = useState("10:00");
  const [frequency, setFrequency] = useState<"once" | "daily" | "weekly">("once");

  const downloadIcs = () => {
    const now = new Date();
    // Today at the time she chose if still ahead, otherwise tomorrow —
    // never silently tomorrow when today was still possible. The
    // confirmation names the exact first date either way.
    const [hour, minute] = time.split(":").map(Number);
    const start = new Date(now);
    start.setHours(Number.isFinite(hour) ? hour : 10, Number.isFinite(minute) ? minute : 0, 0, 0);
    if (start.getTime() <= now.getTime()) start.setDate(start.getDate() + 1);
    const end = new Date(start.getTime() + 15 * 60000); // 15 mins

    const formatIcsDate = (d: Date) =>
      d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    // Floating local time: calendar reads it in this device's zone and a
    // daily/weekly rule stays at the same wall-clock time.
    const localStamp = (d: Date) => {
      const pad = (value: number) => String(value).padStart(2, "0");
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    };

    const icsContent = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//PROHOR//Maternal Wellness//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:prohor-wellness-${Date.now()}@prohor.care`,
      `DTSTAMP:${formatIcsDate(now)}`,
      `DTSTART:${localStamp(start)}`,
      `DTEND:${localStamp(end)}`,
      language === "bn" ? "SUMMARY:প্রহর · নিজের জন্য শান্ত মুহূর্ত" : "SUMMARY:PROHOR · Quiet Self-Care Moment",
      language === "bn"
        ? "DESCRIPTION:একটু থামুন, কেমন লাগছে খেয়াল করুন, আর একটু পানি খান। যা কাজে লাগে নিন, বাকিটা ছেড়ে দিন।"
        : "DESCRIPTION:A gentle reminder to pause, notice how you feel, and drink water. Take what is useful, leave the rest.",
      ...(frequency === "daily" ? ["RRULE:FREQ=DAILY"] : frequency === "weekly" ? ["RRULE:FREQ=WEEKLY"] : []),
      "BEGIN:VALARM", "ACTION:DISPLAY",
      language === "bn" ? "DESCRIPTION:প্রহর · নিজের জন্য শান্ত মুহূর্ত" : "DESCRIPTION:PROHOR · Quiet Self-Care Moment",
      "TRIGGER:PT0M", "END:VALARM",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    // RFC 5545: fold content lines at 75 octets (Bangla DESCRIPTION
    // exceeds it unfolded) and end the file with a final CRLF.
    const fold = (line: string) => {
      if (new TextEncoder().encode(line).length <= 75) return line;
      const parts: string[] = [];
      let current = "";
      let currentBytes = 0;
      for (const char of line) {
        const size = new TextEncoder().encode(char).length;
        if (currentBytes + size > (parts.length === 0 ? 75 : 74)) { parts.push(current); current = char; currentBytes = size; }
        else { current += char; currentBytes += size; }
      }
      parts.push(current);
      return parts.join("\r\n ");
    };
    const icsText = icsContent.map(fold).join("\r\n") + "\r\n";

    const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "prohor-wellness-moment.ics";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDownloaded({ startIso: start.toISOString(), frequency });
  };

  return (
    <section id="reminders" aria-labelledby={`${id}-title`} lang={language} className="grid gap-6 border-t border-pro-border pt-7 sm:pt-9">
      <header className="grid gap-2">
        <p className="pro-eyebrow tracking-normal">{t(copy.eyebrow)}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={`${id}-title`} className="pro-display text-2xl sm:text-3xl flex items-center gap-2">
            <Bell size={26} className="text-pro-primary" aria-hidden="true" />
            {t(copy.title)}
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-pro-border bg-pro-surface px-3 py-1 text-xs font-semibold text-pro-muted">
            <Info size={14} className="text-pro-primary" aria-hidden="true" />
            {t({ en: "Transparent status", bn: "স্বচ্ছ বিবরণ" })}
          </span>
        </div>
        <p className="pro-muted max-w-prose leading-relaxed">{t(copy.lead)}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        {/* Card 1: Calendar .ics download */}
        <div className="grid content-between gap-4 rounded-hero border border-pro-border bg-pro-surface p-5">
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-full bg-pro-elevated text-pro-primary">
                <Calendar size={18} aria-hidden="true" />
              </span>
              <span className="rounded-pill bg-pro-surface-2 px-2.5 py-0.5 text-xs font-medium text-pro-primary">
                {t(copy.manualTag)}
              </span>
            </div>
            <h3 className="font-semibold text-base text-pro-text">{t(copy.calendarTitle)}</h3>
            <p className="pro-muted text-sm leading-relaxed">{t(copy.calendarDesc)}</p>
          </div>
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm font-medium text-pro-text">
              {t({ en: "Remind me at (this device's time)", bn: "কখন মনে করাবেন (এই ডিভাইসের সময়)" })}
              <input type="time" value={time} onChange={event => { setTime(event.target.value); setDownloaded(null); }}
                className="min-h-11 rounded-control border border-pro-control-border bg-pro-bg px-3 text-base text-pro-text" />
            </label>
            <fieldset className="grid gap-1">
              <legend className="text-sm font-medium text-pro-text">{t({ en: "How often", bn: "কতবার" })}</legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t({ en: "How often", bn: "কতবার" })}>
                {([["once", { en: "Once", bn: "একবার" }], ["daily", { en: "Every day", bn: "প্রতিদিন" }], ["weekly", { en: "Every week", bn: "প্রতি সপ্তাহে" }]] as const).map(([value, label]) => (
                  <button key={value} type="button" role="radio" aria-checked={frequency === value}
                    onClick={() => { setFrequency(value); setDownloaded(null); }}
                    className={`min-h-11 rounded-pill px-4 text-sm font-semibold ${frequency === value ? "bg-pro-primary text-pro-on-primary" : "border border-pro-control-border bg-pro-elevated text-pro-text"}`}>
                    {t(label)}
                  </button>
                ))}
              </div>
            </fieldset>
            <AppButton
              type="button"
              variant="secondary"
              onClick={downloadIcs}
              className="w-full text-xs min-h-10"
            >
              <Download size={14} className="me-1.5" aria-hidden="true" />
              {t(copy.downloadIcsBtn)}
            </AppButton>
            {downloaded && (
              <p className="mt-1.5 text-sm text-pro-success font-medium" role="status">
                {t({
                  en: `Downloaded. Open the file to add it to your calendar: first reminder ${new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(downloaded.startIso))}${downloaded.frequency === "daily" ? ", then every day at that time" : downloaded.frequency === "weekly" ? ", then every week at that time" : ", once only"}. PROHOR itself does not send it.`,
                  bn: `ডাউনলোড হয়েছে। ফাইলটি খুলে ক্যালেন্ডারে যোগ করুন: প্রথম রিমাইন্ডার ${new Intl.DateTimeFormat("bn-BD", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(new Date(downloaded.startIso))}${downloaded.frequency === "daily" ? ", তারপর প্রতিদিন ওই সময়ে" : downloaded.frequency === "weekly" ? ", তারপর প্রতি সপ্তাহে ওই সময়ে" : ", শুধু একবার"}। প্রহর নিজে এটি পাঠায় না।`,
                })}
              </p>
            )}
          </div>
        </div>

        {/* Card 2: Browser notification */}
        <div className="grid content-between gap-4 rounded-hero border border-pro-border bg-pro-surface p-5">
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-full bg-pro-elevated text-pro-primary">
                <Smartphone size={18} aria-hidden="true" />
              </span>
              <span className="rounded-pill border border-pro-border px-2.5 py-0.5 text-xs font-medium text-pro-muted">
                {t({ en: "Active tab only", bn: "শুধু চালু ট্যাবে" })}
              </span>
            </div>
            <h3 className="font-semibold text-base text-pro-text">{t(copy.browserTitle)}</h3>
            <p className="pro-muted text-sm leading-relaxed">{t(copy.browserDesc)}</p>
          </div>
          <div className="rounded-control bg-pro-elevated p-2.5 text-xs text-pro-muted">
            {t({ en: "Requires browser window to remain open.", bn: "ব্রাউজার উইন্ডো খোলা থাকা প্রয়োজন।" })}
          </div>
        </div>

        {/* Card 3: Background Push */}
        <div className="grid content-between gap-4 rounded-hero border border-pro-border bg-pro-elevated p-5 opacity-90">
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-full bg-pro-surface text-pro-muted">
                <ShieldAlert size={18} aria-hidden="true" />
              </span>
              <span className="rounded-pill bg-pro-warning-soft text-pro-warning px-2.5 py-0.5 text-xs font-semibold">
                {t(copy.unavailableTag)}
              </span>
            </div>
            <h3 className="font-semibold text-base text-pro-text">{t(copy.pushTitle)}</h3>
            <p className="pro-muted text-sm leading-relaxed">{t(copy.pushDesc)}</p>
          </div>
          <div className="rounded-control bg-pro-surface p-2.5 text-xs text-pro-muted">
            {t({ en: "Scheduled background workers are not configured.", bn: "নির্ধারিত ব্যাকগ্রাউন্ড ওয়ার্কার সংযুক্ত নেই।" })}
          </div>
        </div>
      </div>
    </section>
  );
}
