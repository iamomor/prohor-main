"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";

export function DeviceAccessControls() {
  const { prefs, updatePref } = useAdaptPreferences();
  const { language, t } = useLanguage();
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-field border border-pro-border p-3" lang={language}>
      <legend className="px-1 font-semibold">{t({ en: "On this device", bn: "এই ডিভাইসে" })}</legend>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className="size-6 shrink-0 accent-pro-primary" checked={prefs.surfaces === "solid"} onChange={event => updatePref("surfaces", event.target.checked ? "solid" : "system")} />
        {t({ en: "Solid backgrounds", bn: "অস্বচ্ছ পটভূমি" })}
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className="size-6 shrink-0 accent-pro-primary" checked={prefs.highlightControl === true} onChange={event => updatePref("highlightControl", event.target.checked)} />
        {t({ en: "Highlight current control", bn: "বর্তমান বোতাম বা ঘর চিহ্নিত করুন" })}
      </label>
      <label className="grid gap-1">
        <span>{t({ en: "Routine setting confirmations", bn: "সেটিংস বদলের সাধারণ বার্তা" })}</span>
        <select className="w-full rounded-control border border-pro-control-border bg-pro-bg px-2" value={prefs.feedbackSeconds ?? 0} onChange={event => updatePref("feedbackSeconds", event.target.value === "10" ? 10 : event.target.value === "30" ? 30 : 0)}>
          <option value="0">{t({ en: "Keep visible", bn: "দেখাতে থাকুন" })}</option>
          <option value="10">{t({ en: "Hide after 10 seconds", bn: "১০ সেকেন্ড পরে লুকান" })}</option>
          <option value="30">{t({ en: "Hide after 30 seconds", bn: "৩০ সেকেন্ড পরে লুকান" })}</option>
        </select>
      </label>
      <p className="text-sm text-pro-muted">{t({ en: "Warnings and actions that need your attention stay visible.", bn: "সতর্কতা ও আপনার করণীয় পর্দায় দেখা যাবে।" })}</p>
    </fieldset>
  );
}

export function PreferenceConfirmation({ message, className }: { message: { text: string } | null; className?: string }) {
  const { prefs } = useAdaptPreferences();
  const [hiddenMessage, setHiddenMessage] = useState<typeof message>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const countdown = useRef<{ message: typeof message; seconds: number; remaining: number } | null>(null);
  const seconds = prefs.feedbackSeconds;
  const visible = !!message && (!seconds || message !== hiddenMessage);

  useEffect(() => {
    if (!visible || !seconds) {
      countdown.current = null;
      return;
    }
    if (countdown.current?.message !== message || countdown.current.seconds !== seconds) {
      countdown.current = { message, seconds, remaining: seconds * 1000 };
    }
    if (hovered || focused) return;
    const period = countdown.current;
    const started = performance.now();
    const timer = window.setTimeout(() => setHiddenMessage(message), period.remaining);
    return () => {
      window.clearTimeout(timer);
      period.remaining = Math.max(0, period.remaining - (performance.now() - started));
    };
  }, [visible, message, seconds, hovered, focused]);

  return (
    <p role="status" aria-atomic="true" className={className} tabIndex={visible ? 0 : undefined}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      {visible ? message?.text : ""}
    </p>
  );
}
