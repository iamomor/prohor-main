"use client";

import { Accessibility } from "./PrototypeIcons";
import { useId, useState } from "react";
import { AppDialog } from "@/components/ui/AppDialog";
import { ContrastPreferenceControl, useSystemContrastPreference } from "@/components/accessibility/ContrastPreferenceControl";
import { useAdaptPreferences } from "@/features/adapt/hooks/useAdaptPreferences";
import { CloudSyncSection } from "@/features/adapt/components/CloudSyncSection";
import { themeIds } from "@/features/adapt/types/adapt.types";
import { hasApprovedEasyRead } from "@/features/adapt/lib/easy-read";
import { useLanguage } from "@/i18n/use-language";
import { ui } from "../jibonrekha-ui";

const themes = { "quiet-garden": "Quiet Garden", "original-rose": "Original Rose", "morning-mist": "Morning Mist" };

export function AccessDrawer() {
  const { prefs, updatePref, resetAll } = useAdaptPreferences();
  const { t } = useLanguage();
  const systemContrast = useSystemContrastPreference();
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const open = trigger !== null;
  const id = useId();
  const text = (en: string, bn: string) => t({ en, bn });
  function openCommunication(index: number) {
    const button = document.querySelectorAll<HTMLButtonElement>(".jr-shell-communication .jr-communication-actions button")[index];
    if (!button || button.disabled) return;
    setTrigger(null);
    requestAnimationFrame(() => {
      button.click();
      requestAnimationFrame(() => {
        const panel = document.getElementById(button.getAttribute("aria-controls") ?? "");
        panel?.scrollIntoView({ block: "start" });
        panel?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
      });
    });
  }
  return <>
    <button type="button" aria-label={text("Accessibility · text size", "অ্যাক্সেসিবিলিটি · লেখার আকার")} aria-haspopup="dialog" aria-expanded={open} onClick={event => setTrigger(event.currentTarget)} className={`${ui.secondary} ${ui.small}`}>
      <Accessibility size={18} aria-hidden="true" /><span className="jr-access-trigger-label">{text("Accessibility", "অ্যাক্সেসিবিলিটি")}</span>
    </button>
    {open && <AppDialog bare open onClose={() => setTrigger(null)} labelledBy={id} returnFocusTo={trigger} className="jr-access-drawer">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id={id}>{text("Make PROHOR your own", "প্রহর নিজের মতো করে নিন")}</h2>
        <button type="button" onClick={() => setTrigger(null)} className={ui.link}>{text("Close", "✕ বন্ধ")}</button>
      </div>
      <p className="text-sm text-pro-muted">{text("Only presentation changes. Your entries and sharing permissions stay the same. These preferences apply across PROHOR.", "শুধু দেখানো বদলায়। আপনার লেখা তথ্য ও শেয়ারের অনুমতি একই থাকে। প্রহরের সব অংশে একই রকম কাজ করে।")}</p>
      <fieldset className="jr-access-group">
        <legend>{text("Text size", "লেখার আকার")}</legend>
        <div className="jr-access-segments">{([
          ["default", "Small (100%)", "ছোট (১০০%)"], ["large", "Medium (112%)", "মাঝারি (১১২%)"], ["extra-large", "Large (125%)", "বড় (১২৫%)"],
        ] as const).map(([value, en, bn]) => <button key={value} type="button" aria-pressed={prefs.textScale === value} onClick={() => updatePref("textScale", value)}>{text(en, bn)}</button>)}</div>
      </fieldset>
      <fieldset className="jr-access-group">
        <legend>{text("Colour", "রং")}</legend>
        <div className="jr-access-swatches">{themeIds.map(theme => <button key={theme} type="button" aria-pressed={prefs.theme === theme} onClick={() => updatePref("theme", theme)}>
          <span aria-hidden="true" className={`jr-theme-swatch jr-theme-${theme}`} />{themes[theme]}
        </button>)}</div>
        <label><input type="checkbox" checked={prefs.highContrast ?? systemContrast} onChange={event => updatePref("highContrast", event.target.checked)} />{text("Higher contrast", "বেশি কনট্রাস্ট")}</label>
      </fieldset>
      <fieldset className="jr-access-group">
        <legend>{text("Space and motion", "জায়গা ও নড়াচড়া")}</legend>
        <label><input type="checkbox" checked={prefs.spaciousLayout} onChange={event => updatePref("spaciousLayout", event.target.checked)} />{text("More space, larger controls", "বড় ফাঁকা জায়গা, বড় বোতাম")}</label>
        <label><input type="checkbox" checked={prefs.reducedMotion} onChange={event => updatePref("reducedMotion", event.target.checked)} />{text("Reduce motion", "নড়াচড়া কম")}</label>
      </fieldset>
      <fieldset className="jr-access-group">
        <legend>{text("My preferences", "আমার প্রয়োজন")}</legend>
        {([
          ["screenReaderSummaries", "I use a screen reader", "স্ক্রিন রিডার ব্যবহার করি", "Visible summaries, image descriptions and chart tables", "প্রতিটি অংশের শুরুতে কথ্য সারাংশ; চিত্রের লেখা বর্ণনা; চার্টের টেবিল"],
          ["visualAlerts", "I have difficulty hearing", "শুনতে পাই না বা কম শুনি", "Visual notices and written alternatives", "শব্দের বদলে চোখে দেখার সংকেত; পড়ে শোনানোর পাশে লেখা"],
          ["largeControls", "I have difficulty moving my hands", "হাত নাড়াতে কষ্ট হয়", "Larger controls and a fixed action strip", "বড় বোতাম, নিচে স্থির কাজের সারি; টেনে আনতে হয় না"],
          ["simplifiedLayout", "Show a simpler view", "সহজ করে দেখান", "Primary tasks, with supplementary sections hidden", "শুধু মূল কাজ; বাড়তি অংশ লুকানো"],
        ] as const).map(([key,en,bn,hintEn,hintBn]) => <label key={key} className="items-start"><input type="checkbox" checked={prefs[key] === true} onChange={event => updatePref(key,event.target.checked)} /><span>{text(en,bn)}<small className="block text-pro-muted">{text(hintEn,hintBn)}</small></span></label>)}
      </fieldset>
      <p className="text-sm text-pro-muted">{text("Read-aloud, AAC, Braille and sign support are available in the communication strip.", "পড়ে শোনানো, AAC, ব্রেইল ও ইশারা সহায়তা নিচের যোগাযোগ সারিতে সব পাতায় থাকে।")}</p>
      <div className="jr-mobile-communication-entry">{[["Communication tools", "যোগাযোগের সহায়ক টুল খুলুন"], ["Braille input and reading", "ব্রেইল লেখা ও পড়া"], ["Sign and written support", "ইশারা ও লিখিত সহায়তা"]].map(([en,bn],index) => <button key={en} type="button" className={ui.secondary} onClick={() => openCommunication(index)}>{text(en,bn)}</button>)}</div>
      <details className="jr-access-group">
        <summary className="min-h-11 cursor-pointer font-semibold">{text("More preferences", "আরও পছন্দ")}</summary>
        <ContrastPreferenceControl value={prefs.highContrast} onChange={value => updatePref("highContrast", value)} compact />
        <label><input type="checkbox" checked={prefs.readAloud !== false} onChange={event => updatePref("readAloud", event.target.checked)} />{text("Show read-aloud buttons", "পড়ে শোনানোর বোতাম দেখান")}</label>
        <label><input type="checkbox" checked={prefs.quietMode} onChange={event => updatePref("quietMode", event.target.checked)} />{text("Keep sounds off", "শব্দ বন্ধ রাখুন")}</label>
        <label><input type="checkbox" checked={prefs.focusedView} onChange={event => updatePref("focusedView", event.target.checked)} />{text("Reduce distractions", "বাড়তি সাজসজ্জা কমান")}</label>
        {hasApprovedEasyRead() && <label><input type="checkbox" checked={prefs.simplifiedContent} onChange={event => updatePref("simplifiedContent", event.target.checked)} />{text("Reviewed Easy Read", "যাচাই করা সহজ লেখা")}</label>}
        <fieldset className="grid gap-2"><legend>{text("Communication", "যোগাযোগ")}</legend>{([['text', 'Text', 'লিখে'], ['aac', 'Picture and text (AAC)', 'ছবি ও লেখা (AAC)']] as const).map(([value,en,bn]) => <label key={value}><input type="radio" name={`${id}-communication`} checked={prefs.communication === value} onChange={() => updatePref("communication", value)} />{text(en,bn)}</label>)}</fieldset>
        <button type="button" className={ui.secondary} onClick={resetAll}>{text("Restore defaults", "আগের পছন্দে ফিরুন")}</button>
        <CloudSyncSection />
      </details>
    </AppDialog>}
  </>;
}
