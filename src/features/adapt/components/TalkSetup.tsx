"use client";

import { useId, useState, type FormEvent } from "react";
import { InlineLiveRegion } from "@/components/accessibility/LiveRegion";
import { useLanguage } from "@/i18n/use-language";
import { readLocalPreferences } from "@/lib/access-preferences";
import { openVoicePanel } from "@/features/voice/voice-handoff";
import { proposeAccessPatch, type AccessChange } from "../lib/access-proposal";
import { previewAccessChanges, restoreSavedAccess, saveAccessChanges } from "../lib/apply-access-changes";

/** Adapt A1: say or type how she likes it; each proposed change is previewed and accepted one by one. */
export function TalkSetup() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [changes, setChanges] = useState<AccessChange[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");

  const propose = (event: FormEvent) => {
    event.preventDefault();
    const next = proposeAccessPatch(text, readLocalPreferences());
    setChanges(next);
    setChosen(new Set());
    restoreSavedAccess();
    setMessage(next.length
      ? (bn ? `${next.length}টি পরিবর্তনের প্রস্তাব। প্রতিটি বেছে নিন, তারপর প্রয়োগ করুন।` : `${next.length} suggested ${next.length === 1 ? "change" : "changes"}. Choose each one, then apply.`)
      : (bn ? "কোনো সেটিং বুঝতে পারিনি। অন্য ধাপগুলো দেখুন।" : "No matching setting. Try the other steps."));
  };
  const toggle = (key: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(key); else next.delete(key);
    setChosen(next);
    previewAccessChanges((changes ?? []).filter((change) => next.has(change.key))); // live preview, not saved
  };
  const apply = () => {
    const accepted = (changes ?? []).filter((change) => chosen.has(change.key));
    saveAccessChanges(accepted);
    setChanges(null);
    setChosen(new Set());
    setMessage(accepted.length
      ? (bn ? `প্রয়োগ হয়েছে: ${accepted.map((change) => change.label.bn).join(", ")}।` : `Applied: ${accepted.map((change) => change.label.en).join(", ")}.`)
      : (bn ? "কিছু বদলানো হয়নি।" : "Nothing changed."));
  };
  const cancel = () => {
    restoreSavedAccess();
    setChanges(null);
    setChosen(new Set());
    setMessage(bn ? "বাতিল। কিছু বদলায়নি।" : "Cancelled. Nothing changed.");
  };

  return (
    <details
      className="own"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary lang={language}>
        {bn ? "✎ কোনোটাই মিলছে না? নিজের কথায় বলুন" : "✎ None of these fit? Describe it in your own words"}
      </summary>
      <p lang={language}>
        {bn
          ? "কী কষ্ট হচ্ছে লিখুন। নির্দিষ্ট নিয়মে (এআই নয়) সেটিংসের প্রস্তাব হয়, প্রতিটি আপনি বেছে নিন। আপনার কথা ও কারণ সংরক্ষণ হয় না।"
          : "Write what is hard. Fixed rules (not AI) suggest settings, and you choose each one. Your words and reasons are not saved."}
      </p>
      <form onSubmit={propose}>
        <label className="sr-only" htmlFor={`${id}-text`} lang={language}>{bn ? "আপনার কথা" : "Your words"}</label>
        <textarea
          id={`${id}-text`}
          value={text}
          maxLength={400}
          onChange={(event) => { setText(event.target.value); if (changes) { restoreSavedAccess(); setChanges(null); setChosen(new Set()); } }}
          placeholder={bn ? "যেমন: আমি ছোট লেখা পড়তে পারি না" : "For example: I can’t read small text"}
        />
        <div className="acts">
          <button type="submit" disabled={!text.trim()} className="btn" lang={language}>{bn ? "সেটিংসের প্রস্তাব দেখুন" : "Suggest settings"}</button>
          <button type="button" className="btn ghost" onClick={() => openVoicePanel(false)} lang={language}>
            {bn ? "🎙 কথা বলে সাজান" : "🎙 Set up by talking"}
          </button>
        </div>
      </form>
      {changes && changes.length > 0 && (
        <div>
          {changes.map((change) => (
            <label key={change.key} className="chk">
              <input type="checkbox" checked={chosen.has(change.key)} onChange={(event) => toggle(change.key, event.target.checked)} />
              <span lang={language}>{bn ? change.label.bn : change.label.en}</span>
            </label>
          ))}
          <div className="acts">
            <button type="button" onClick={apply} className="btn" lang={language}>{bn ? "বেছে নেওয়াগুলো চালু করুন" : "Apply chosen"}</button>
            <button type="button" onClick={cancel} className="btn ghost" lang={language}>{bn ? "বাতিল" : "Cancel"}</button>
          </div>
        </div>
      )}
      {changes && changes.length === 0 && (
        <p role="status" lang={language}>{bn ? "কোনো সেটিং বুঝতে পারিনি। অন্য ধাপগুলো দেখুন।" : "No matching setting. Try the other steps."}</p>
      )}
      <InlineLiveRegion message={message} />
    </details>
  );
}
