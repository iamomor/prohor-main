"use client";

import { MessageSquareText } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { AppCard } from "@/components/ui/AppCard";
import { InlineLiveRegion } from "@/components/accessibility/LiveRegion";
import { useLanguage } from "@/i18n/use-language";
import { readLocalPreferences } from "@/lib/access-preferences";
import { proposeAccessPatch, type AccessChange } from "../lib/access-proposal";
import { previewAccessChanges, restoreSavedAccess, saveAccessChanges } from "../lib/apply-access-changes";

/** Adapt A1: say or type how she likes it; each proposed change is previewed and accepted one by one. */
export function TalkSetup() {
  const { language } = useLanguage();
  const bn = language === "bn";
  const id = useId();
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
      : (bn ? "কোনো সেটিং বুঝতে পারিনি। নিচের তালিকা থেকে বেছে নিন।" : "I could not match a setting. Choose from the list below."));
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
    <AppCard as="section" aria-labelledby={`${id}-title`}>
      <div className="mb-3 flex items-center gap-3">
        <span className="prohor-decorative flex h-9 w-9 items-center justify-center rounded-control bg-pro-surface text-pro-primary" aria-hidden="true"><MessageSquareText size={18} /></span>
        <h2 id={`${id}-title`} className="text-base font-semibold text-pro-text">{bn ? "নিজের ভাষায় বলুন" : "Set up by talking"}</h2>
      </div>
      <form onSubmit={propose} className="grid gap-2">
        <label htmlFor={`${id}-text`} className="font-semibold">{bn ? "কীভাবে ব্যবহার করতে চান, লিখুন বা প্রহর ভয়েসে বলুন" : "Tell PROHOR how you like it (type, or say it to Prohor Voice)"}</label>
        <textarea
          id={`${id}-text`}
          value={text}
          maxLength={400}
          rows={2}
          onChange={(event) => { setText(event.target.value); if (changes) { restoreSavedAccess(); setChanges(null); setChosen(new Set()); } }}
          placeholder={bn ? "যেমন: আমি ছোট লেখা পড়তে পারি না, আর পড়ে শোনালে ভালো হয়" : "e.g. I can't read small text, and reading aloud would help"}
          className="w-full rounded-field border border-pro-control-border bg-pro-bg px-3 py-2 text-base text-pro-text focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
        />
        <p className="text-sm text-pro-muted">{bn ? "নিয়ম মেনে প্রস্তাব হয়, এআই নয়। আপনি বেছে না নেওয়া পর্যন্ত কিছু বদলায় না। কোনো কারণ বা অবস্থা রাখা হয় না।" : "Suggestions come from fixed rules, not AI. Nothing changes until you choose it. No reasons or conditions are stored."}</p>
        <div><button type="submit" disabled={!text.trim()} className="inline-flex min-h-11 items-center rounded-control bg-pro-primary px-4 font-semibold text-pro-on-primary disabled:opacity-60">{bn ? "প্রস্তাব দেখুন" : "Suggest changes"}</button></div>
      </form>
      {changes && changes.length > 0 && (
        <fieldset className="mt-4 grid gap-2">
          <legend className="font-semibold">{bn ? "প্রস্তাবিত পরিবর্তন (বেছে নিলে আগে দেখাবে)" : "Suggested changes (choosing one previews it)"}</legend>
          {changes.map((change) => (
            <label key={change.key} className="flex min-h-11 items-center gap-3 rounded-field border border-pro-control-border p-3">
              <input type="checkbox" className="size-5 accent-pro-primary" checked={chosen.has(change.key)} onChange={(event) => toggle(change.key, event.target.checked)} />
              <span>{bn ? change.label.bn : change.label.en}</span>
            </label>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={apply} className="inline-flex min-h-11 items-center rounded-control bg-pro-primary px-4 font-semibold text-pro-on-primary">{bn ? "বেছে নেওয়াগুলো প্রয়োগ করুন" : "Apply chosen changes"}</button>
            <button type="button" onClick={cancel} className="inline-flex min-h-11 items-center rounded-control border border-pro-control-border px-4 font-semibold text-pro-primary">{bn ? "বাতিল" : "Cancel"}</button>
          </div>
        </fieldset>
      )}
      <InlineLiveRegion message={message} />
      {message && <p className="mt-3 text-sm">{message}</p>}
    </AppCard>
  );
}
