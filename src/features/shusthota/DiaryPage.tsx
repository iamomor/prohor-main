"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AACComposer, HeldAacText, mergeAacText } from "@/features/adapt";
import { MicButton } from "./voice/MicButton";
import { peekVoiceHandoff, subscribeVoiceHandoff, takeVoiceHandoff } from "@/features/voice/voice-handoff";
import { useLanguage } from "@/i18n/use-language";
import { loadDiaryEntries, saveDiaryEntry, shusthotaErrorCopy, type DiaryHistoryEntry } from "./api";
import { StatusLabel } from "./V6Ui";

/** v6 diary: a lined paper page. Same owner-only API as before; it is never sent to AI, shared or edited later. */
const MAX = 10000;
// Checked on the device only, nothing is sent. Needs clinical sign-off before it is more than a gentle cue.
const RISK = /hurt myself|end my life|can't go on|can’t go on|kill myself|আত্মহত্যা|মরে যেতে/i;
const phrases = [
  { en: "Today was good.", bn: "আজকের দিনটা ভালো ছিল।" }, { en: "I felt tired.", bn: "আমি ক্লান্ত ছিলাম।" },
  { en: "The baby moved.", bn: "বাচ্চা নড়েছে।" }, { en: "I am worried.", bn: "আমি চিন্তিত।" },
  { en: "I slept badly.", bn: "ভালো ঘুম হয়নি।" }, { en: "Someone helped me.", bn: "কেউ আমাকে সাহায্য করেছে।" },
];

export function DiaryPage() {
  const { language, t } = useLanguage();
  const id = useId();
  const submitting = useRef(false);
  const request = useRef<AbortController | null>(null);
  // A confirmed Prohor Voice diary draft arrives in memory only; it is never sent to a model or saved until she saves.
  const [showAll, setShowAll] = useState(false);
  const [text, setText] = useState(() => peekVoiceHandoff("draft", handoff => handoff.module === "shusthota")?.text ?? "");
  const [held, setHeld] = useState("");
  const [entries, setEntries] = useState<DiaryHistoryEntry[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const today = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(new Date());

  useEffect(() => {
    takeVoiceHandoff("draft", item => item.module === "shusthota"); // used by the initializer above
    return subscribeVoiceHandoff(() => {
      const handoff = takeVoiceHandoff("draft", item => item.module === "shusthota");
      if (!handoff) return;
      setText(current => (current.trim() ? `${current.trimEnd()}\n${handoff.text}` : handoff.text)); // never overwrite her draft
    });
  }, []);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadError("");
    try {
      const result = await loadDiaryEntries(controller.signal);
      if (!controller.signal.aborted) setEntries(result);
    } catch (error) {
      if (!controller.signal.aborted) { setEntries(null); setLoadError(t(shusthotaErrorCopy(error, "load"))); }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [t]);
  useEffect(() => {
    void Promise.resolve().then(load);
    return () => request.current?.abort();
  }, [load]);

  async function save() {
    const value = text.trim();
    if (!value || saving || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setStatus(null);
    try {
      await saveDiaryEntry(value);
      setText("");
      setStatus({ kind: "ok", text: t({ en: "Page kept. Only you can open it.", bn: "পাতাটি রাখা হয়েছে। শুধু আপনি এটি খুলতে পারবেন।" }) });
      await load();
    } catch (error) {
      setStatus({ kind: "error", text: `${t(shusthotaErrorCopy(error, "save"))} ${t({ en: "Your writing is still here. Check your pages before retrying if the save was not confirmed.", bn: "আপনার লেখা এখানেই আছে। সংরক্ষণ নিশ্চিত না হলে আবার চেষ্টার আগে পাতাগুলো দেখে নিন।" })}` });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  const stamp = (value: string) => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(new Date(value));

  return (
    <section className="sec" id="diary" aria-labelledby={`${id}-t`} lang={language}>
      <div className="sh"><div><h2 id={`${id}-t`}>{t({ en: "My diary", bn: "আমার ডায়েরি" })}</h2><p>{t({ en: "Only you can read it. Never shared, summarised or read by AI.", bn: "শুধু আপনি পড়তে পারবেন। কখনো শেয়ার, সারাংশ বা এআই দিয়ে পড়া হয় না।" })}</p></div></div>
      <div className="diary">
        <div>
          <div className="paper">
            <p className="date">{today}</p>
            <textarea value={text} maxLength={MAX} aria-label={t({ en: "Diary entry", bn: "ডায়েরির লেখা" })} placeholder={t({ en: "Dear diary…", bn: "প্রিয় ডায়েরি…" })} data-voice-target="shusthota"
              onChange={event => { setText(event.target.value); if (status?.kind === "ok") setStatus(null); }} />
            <div className="foot">
              <span>🔒 {t({ en: "Only you · never sent to AI · pages can't be edited later", bn: "শুধু আপনি · এআই-তে পাঠানো হয় না · পাতা পরে বদলানো যায় না" })} · {text.length.toLocaleString(locale)}/{MAX.toLocaleString(locale)}</span>
              <span className="row" style={{ gap: 6 }}>
                <MicButton onText={words => setText(current => (current ? current + " " + words : words).slice(0, MAX))} label={t({ en: "Speak instead of typing", bn: "লেখার বদলে বলুন" })} />
                <button type="button" className="btn p" disabled={!text.trim() || saving} onClick={() => void save()}>{saving ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" }) : t({ en: "Keep this page", bn: "পাতাটি রাখুন" })}</button>
              </span>
            </div>
          </div>
          <div aria-live="polite" className="sm" role={status?.kind === "error" ? "alert" : "status"} style={{ marginTop: 8, color: status?.kind === "error" ? "var(--warn)" : undefined }}>{status?.text}</div>
          {RISK.test(text) && (
            <p className="note w" style={{ marginTop: 12 }}>
              {t({ en: "You deserve support right now. ", bn: "এখন আপনার সাহায্য পাওয়া উচিত। " })}<a href="tel:16263">{t({ en: "Call 16263", bn: "১৬২৬৩-এ ফোন করুন" })}</a>, <a href="tel:999">999</a>, {t({ en: "or ", bn: "অথবা " })}<a href="#help">{t({ en: "ask a person to contact you", bn: "একজন মানুষকে যোগাযোগ করতে বলুন" })}</a>. {t({ en: "This check ran on your device; nothing was sent. ", bn: "এই যাচাই আপনার ডিভাইসেই হয়েছে; কিছু পাঠানো হয়নি। " })}<StatusLabel kind="future">{t({ en: "Future · needs clinical sign-off", bn: "ভবিষ্যৎ · চিকিৎসা-অনুমোদন লাগবে" })}</StatusLabel>
            </p>
          )}
          <details className="more" style={{ marginTop: 8 }}>
            <summary>{t({ en: "Phrase board · tap to add words", bn: "বাক্যের বোর্ড · ট্যাপ করে শব্দ যোগ করুন" })}</summary>
            <div>
              <div className="phr">
                {phrases.map(phrase => <button key={phrase.en} type="button" className="link plain sm" onClick={() => setText(current => (current + (current ? " " : "") + t(phrase)).slice(0, MAX))}>{t(phrase)}</button>)}
              </div>
              <AACComposer initialLanguage={language === "en" ? "en" : "bn"} targetLabel={t({ en: "Add to private note", bn: "ব্যক্তিগত নোটে যোগ করুন" })} onInsert={phrase => {
                const next = mergeAacText(text, phrase);
                if (next.length <= MAX) { setText(next); setHeld(""); } else setHeld(phrase);
              }} />
              {held && <HeldAacText text={held} value={text} maxLength={MAX} lang={language === "en" ? "en" : "bn"} onDismiss={() => setHeld("")} onAdd={next => { setText(next); setHeld(""); }} />}
            </div>
          </details>
          <p className="xs mu" style={{ marginTop: 6 }}>{t({ en: "Dictation ", bn: "বলে লেখা " })}<StatusLabel kind="limited" /> {t({ en: "works in browsers with speech support. Typing and the phrase board always work. No AI reads this page.", bn: "যেসব ব্রাউজারে বাক্-সহায়তা আছে সেখানে চলে। টাইপ করা ও বাক্যের বোর্ড সবসময় চলে। কোনো এআই এই পাতা পড়ে না।" })}</p>
        </div>
        <div>
          <h3 style={{ marginBottom: 10 }}>{t({ en: "Earlier pages", bn: "আগের পাতা" })}</h3>
          <div className="pages">
            {loading && <p className="sm mu" role="status">{t({ en: "Loading your private pages…", bn: "আপনার ব্যক্তিগত পাতা আনা হচ্ছে…" })}</p>}
            {!loading && loadError && <p className="note w" role="alert">{loadError} <button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
            {!loading && !loadError && entries?.length === 0 && <p className="sm mu">{t({ en: "Your diary is ready when you are.", bn: "আপনি প্রস্তুত হলে ডায়েরি অপেক্ষায় আছে।" })}</p>}
            {entries?.slice(0, showAll ? 100 : 4).map(entry => {
              const open = openId === entry.id;
              const body = entry.text ?? "";
              return <button key={entry.id} type="button" className="pg" aria-expanded={open} onClick={() => setOpenId(open ? null : entry.id)}><b>{stamp(entry.occurred_at)}</b>{open || body.length <= 70 ? body : `${body.slice(0, 70)}…`}</button>;
            })}
          </div>
          {(entries?.length ?? 0) > 4 && <button type="button" className="link plain sm" onClick={() => setShowAll(value => !value)}>{showAll ? t({ en: "Show fewer pages", bn: "কম পাতা দেখান" }) : t({ en: `Show all ${entries?.length} pages`, bn: `সব ${entries?.length}টি পাতা দেখুন` })}</button>}
        </div>
      </div>
    </section>
  );
}
