"use client";

import { useId, useState, type FormEvent } from "react";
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
    <section className="blk" aria-label={bn ? "নিজের ভাষায় বলুন" : "Set up by talking"}>
      <h2 id={`${id}-title`} lang={language}>{bn ? "নিজের ভাষায় বলুন" : "Say it in your own words"}</h2>
      <p className="sub" lang={language}>
        {bn
          ? "কীভাবে ব্যবহার করতে চান লিখুন। নিয়ম মেনে প্রস্তাব হয়, এআই নয়। আপনি বেছে না নেওয়া পর্যন্ত কিছু বদলায় না। কোনো কারণ বা অবস্থা রাখা হয় না।"
          : "Write how you like to use PROHOR. Suggestions come from fixed rules, not AI. Nothing changes until you choose. No reasons or conditions are stored."}
      </p>
      <form onSubmit={propose}>
        <label className="f" htmlFor={`${id}-text`} lang={language}>{bn ? "আপনার কথা" : "Your words"}</label>
        <textarea
          id={`${id}-text`}
          value={text}
          maxLength={400}
          rows={2}
          onChange={(event) => { setText(event.target.value); if (changes) { restoreSavedAccess(); setChanges(null); setChosen(new Set()); } }}
          placeholder={bn ? "যেমন: আমি ছোট লেখা পড়তে পারি না, আর পড়ে শোনালে ভালো হয়" : "e.g. I can't read small text, and reading aloud would help"}
        />
        <div className="row-actions">
          <button type="submit" disabled={!text.trim()} className="btn" lang={language}>{bn ? "প্রস্তাব দেখুন" : "Suggest changes"}</button>
        </div>
      </form>
      {changes && changes.length > 0 && (
        <div className="diff">
          <b lang={language}>{bn ? "প্রস্তাবিত পরিবর্তন — বেছে নিলে নমুনায় দেখাবে" : "Suggested changes — tick to preview"}</b>
          {changes.map((change) => (
            <label key={change.key} className="check">
              <input type="checkbox" checked={chosen.has(change.key)} onChange={(event) => toggle(change.key, event.target.checked)} />
              <span lang={language}>{bn ? change.label.bn : change.label.en}</span>
            </label>
          ))}
          <div className="row-actions">
            <button type="button" onClick={apply} className="btn" lang={language}>{bn ? "বেছে নেওয়াগুলো প্রয়োগ করুন" : "Apply chosen changes"}</button>
            <button type="button" onClick={cancel} className="btn plain" lang={language}>{bn ? "বাতিল" : "Cancel"}</button>
          </div>
        </div>
      )}
      <InlineLiveRegion message={message} />
    </section>
  );
}
