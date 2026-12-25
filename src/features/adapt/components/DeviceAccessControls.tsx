"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { AdaptSeg, AdaptSwitch } from "./AdaptControls";

/**
 * Device-only Adapt choices (PDF: surfaces system/solid, targets
 * standard/large, highlight, routine-message duration). Saved values from
 * the earlier checkbox/switch UI migrate unchanged: surfaces "solid" and
 * largeControls true keep meaning the same thing.
 */
export function DeviceAccessControls({ adapt = false }: { adapt?: boolean } = {}) {
  const { prefs, updatePref } = useAdaptPreferences();
  const { language, t } = useLanguage();
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const say = (en: string, bn: string) => setMessage({ text: t({ en, bn }) });
  const selectClass =
    "min-h-11 w-full rounded-control border border-pro-control-border bg-pro-bg px-2";
  if (adapt) {
    return (
      <div lang={language}>
        <AdaptSwitch
          checked={prefs.surfaces === "solid"}
          label={t({ en: "Solid backgrounds", bn: "অস্বচ্ছ পটভূমি" })}
          help={t({ en: "No see-through or blurred panels.", bn: "স্বচ্ছ বা ঝাপসা প্যানেল নয়।" })}
          deviceOnly
          onToggle={(solid) => {
            updatePref("surfaces", solid ? "solid" : "system");
            say(
              solid ? "Solid backgrounds turned on." : "Backgrounds now follow your device.",
              solid ? "অস্বচ্ছ পটভূমি চালু করা হয়েছে।" : "পটভূমি এখন ডিভাইস অনুযায়ী হবে।",
            );
          }}
        />
        <AdaptSwitch
          checked={prefs.highlightControl === true}
          label={t({ en: "Highlight current control", bn: "বর্তমান বোতাম বা ঘর চিহ্নিত করুন" })}
          help={t({ en: "A fixed, clear outline where you are.", bn: "আপনি যেখানে আছেন, সেখানে নির্দিষ্ট স্পষ্ট দাগ।" })}
          deviceOnly
          onToggle={(next) => {
            updatePref("highlightControl", next);
            say(
              next ? "Highlight current control turned on." : "Highlight current control turned off.",
              next ? "বর্তমান বোতাম বা ঘর চিহ্নিত করা চালু করা হয়েছে।" : "বর্তমান বোতাম বা ঘর চিহ্নিত করা বন্ধ করা হয়েছে।",
            );
          }}
        />
        <AdaptSeg
          value={String(prefs.feedbackSeconds ?? 0)}
          label={t({ en: "Routine confirmations", bn: "সাধারণ বার্তা" })}
          options={[
            { value: "0", label: t({ en: "Keep visible", bn: "দেখাতে থাকুন" }) },
            { value: "10", label: t({ en: "10 seconds", bn: "১০ সেকেন্ড" }) },
            { value: "30", label: t({ en: "30 seconds", bn: "৩০ সেকেন্ড" }) },
          ]}
          onChange={(value) => {
            const seconds = value === "10" ? 10 : value === "30" ? 30 : 0;
            updatePref("feedbackSeconds", seconds);
            say(
              seconds === 0
                ? "Routine messages will stay visible until you dismiss them."
                : `Routine messages will hide after ${seconds} seconds.`,
              seconds === 0
                ? "সাধারণ বার্তা আপনি না সরানো পর্যন্ত দেখা যাবে।"
                : `সাধারণ বার্তা ${seconds === 10 ? "১০" : "৩০"} সেকেন্ড পরে লুকাবে।`,
            );
          }}
        />
        <p lang={language}>
          {t({
            en: "Warnings, consent, failures and required actions never disappear by themselves.",
            bn: "সতর্কতা, সম্মতি, ব্যর্থতা ও জরুরি করণীয় নিজে থেকে কখনো হারিয়ে যায় না।",
          })}
        </p>
        <PreferenceConfirmation message={message} className="font-semibold text-pro-primary" />
      </div>
    );
  }
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-field border border-pro-border p-3" lang={language}>
      <legend className="px-1 font-semibold">{t({ en: "On this device", bn: "এই ডিভাইসে" })}</legend>
      <label className="grid gap-1">
        <span>{t({ en: "Backgrounds", bn: "পটভূমি" })}</span>
        <select
          aria-label={t({ en: "Backgrounds", bn: "পটভূমি" })}
          className={selectClass}
          value={prefs.surfaces === "solid" ? "solid" : "system"}
          onChange={(event) => {
            const solid = event.target.value === "solid";
            updatePref("surfaces", solid ? "solid" : "system");
            say(
              solid ? "Solid backgrounds turned on." : "Backgrounds now follow your device.",
              solid ? "অস্বচ্ছ পটভূমি চালু করা হয়েছে।" : "পটভূমি এখন ডিভাইস অনুযায়ী হবে।",
            );
          }}
        >
          <option value="system">{t({ en: "Follow device", bn: "ডিভাইস অনুযায়ী" })}</option>
          <option value="solid">{t({ en: "Solid backgrounds", bn: "অস্বচ্ছ পটভূমি" })}</option>
        </select>
      </label>
      <label className="grid gap-1">
        <span>{t({ en: "Touch target size", bn: "ছোঁয়ার জায়গার আকার" })}</span>
        <select
          aria-label={t({ en: "Touch target size", bn: "ছোঁয়ার জায়গার আকার" })}
          className={selectClass}
          value={prefs.largeControls === true ? "large" : "standard"}
          onChange={(event) => {
            const large = event.target.value === "large";
            updatePref("largeControls", large);
            say(
              large ? "Large touch targets turned on." : "Standard touch targets selected.",
              large ? "বড় ছোঁয়ার জায়গা চালু করা হয়েছে।" : "সাধারণ ছোঁয়ার জায়গা বেছে নেওয়া হয়েছে।",
            );
          }}
        >
          <option value="standard">{t({ en: "Standard", bn: "সাধারণ" })}</option>
          <option value="large">{t({ en: "Large", bn: "বড়" })}</option>
        </select>
      </label>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-6 shrink-0 accent-pro-primary"
          checked={prefs.highlightControl === true}
          onChange={(event) => {
            updatePref("highlightControl", event.target.checked);
            say(
              event.target.checked
                ? "Highlight current control turned on."
                : "Highlight current control turned off.",
              event.target.checked
                ? "বর্তমান বোতাম বা ঘর চিহ্নিত করা চালু করা হয়েছে।"
                : "বর্তমান বোতাম বা ঘর চিহ্নিত করা বন্ধ করা হয়েছে।",
            );
          }}
        />
        {t({ en: "Highlight current control", bn: "বর্তমান বোতাম বা ঘর চিহ্নিত করুন" })}
      </label>
      <label className="grid gap-1">
        <span>{t({ en: "Routine setting confirmations", bn: "সেটিংস বদলের সাধারণ বার্তা" })}</span>
        <select
          aria-label={t({ en: "Routine setting confirmations", bn: "সেটিংস বদলের সাধারণ বার্তা" })}
          className={selectClass}
          value={prefs.feedbackSeconds ?? 0}
          onChange={(event) => {
            const seconds = event.target.value === "10" ? 10 : event.target.value === "30" ? 30 : 0;
            updatePref("feedbackSeconds", seconds);
            say(
              seconds === 0
                ? "Routine messages will stay visible until you dismiss them."
                : `Routine messages will hide after ${seconds} seconds.`,
              seconds === 0
                ? "সাধারণ বার্তা আপনি না সরানো পর্যন্ত দেখা যাবে।"
                : `সাধারণ বার্তা ${seconds === 10 ? "১০" : "৩০"} সেকেন্ড পরে লুকাবে।`,
            );
          }}
        >
          <option value="0">{t({ en: "Keep visible", bn: "দেখাতে থাকুন" })}</option>
          <option value="10">{t({ en: "Hide after 10 seconds", bn: "১০ সেকেন্ড পরে লুকান" })}</option>
          <option value="30">{t({ en: "Hide after 30 seconds", bn: "৩০ সেকেন্ড পরে লুকান" })}</option>
        </select>
      </label>
      <p className="text-sm text-pro-muted">
        {t({
          en: "Warnings and actions that need your attention stay visible.",
          bn: "সতর্কতা ও আপনার করণীয় পর্দায় দেখা যাবে।",
        })}
      </p>
      <PreferenceConfirmation message={message} className="font-semibold text-pro-primary" />
    </fieldset>
  );
}

/**
 * Routine confirmation governed by the device message-duration choice:
 * keep visible (with a dismiss button) by default, or hide after 10/30s
 * for routine confirmations only, pausing on hover/focus. Failures,
 * consent, urgent and required actions must use inline persistent copy,
 * never this component.
 */
export function PreferenceConfirmation({
  message,
  className,
}: {
  message: { text: string } | null;
  className?: string;
}) {
  const { prefs } = useAdaptPreferences();
  const { language, t } = useLanguage();
  const [hiddenMessage, setHiddenMessage] = useState<typeof message>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const countdown = useRef<{ message: typeof message; seconds: number; remaining: number } | null>(null);
  const seconds = prefs.feedbackSeconds;
  const visible = !!message && message !== hiddenMessage;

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

  if (!visible) return <p role="status" aria-atomic="true" className={className} lang={language} />;
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <p role="status" aria-atomic="true" className={className} lang={language}>
        {message?.text}
      </p>
      <button
        type="button"
        className="min-h-11 rounded-control border border-pro-control-border px-3 font-semibold"
        onClick={() => setHiddenMessage(message)}
      >
        {t({ en: "Dismiss", bn: "সরিয়ে দিন" })}
      </button>
    </div>
  );
}
