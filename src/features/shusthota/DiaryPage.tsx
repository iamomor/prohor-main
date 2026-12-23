"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AACComposer, HeldAacText, mergeAacText } from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { deleteDiaryEntry, loadDiaryEntries, saveDiaryEntry, shusthotaErrorCopy, type DiaryHistoryEntry } from "./api";
import { StatusLabel } from "./V6Ui";
import { MicButton } from "./voice/MicButton";

/** v6 diary: a lined paper page. Same owner-only API as before; it is never sent to AI, shared or edited later. */
const MAX = 10000;
// Checked on the device only, nothing is sent. Needs clinical sign-off before it is more than a gentle cue.
const RISK = /hurt myself|end my life|can't go on|can’t go on|kill myself|আত্মহত্যা|মরে যেতে/i;
const phrases = [
  { en: "Today was good.", bn: "আজকের দিনটা ভালো ছিল।" }, { en: "I felt tired.", bn: "আমি ক্লান্ত ছিলাম।" },
  { en: "The baby moved.", bn: "বাচ্চা নড়েছে।" }, { en: "I am worried.", bn: "আমি চিন্তিত।" },
  { en: "I slept badly.", bn: "ভালো ঘুম হয়নি।" }, { en: "Someone helped me.", bn: "কেউ আমাকে সাহায্য করেছে।" },
];

export function DiaryPage({ refreshVersion = 0, renderedAt }: { refreshVersion?: number; renderedAt: number }) {
  const { language, t } = useLanguage();
  const id = useId();
  const submitting = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [text, setText] = useState("");
  const [held, setHeld] = useState("");
  const [entries, setEntries] = useState<DiaryHistoryEntry[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ en: string; bn: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; copy: { en: string; bn: string } } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ en: string; bn: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // Pages deleted in this visit: a load that started before the delete
  // must not resurrect them.
  const removedIds = useRef(new Set<string>());
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const today = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(renderedAt);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await loadDiaryEntries(controller.signal);
      if (!controller.signal.aborted) setEntries(result.filter(entry => !removedIds.current.has(entry.id)));
    } catch (error) {
      if (!controller.signal.aborted) { setEntries(null); setLoadError(shusthotaErrorCopy(error, "load")); }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
    return () => request.current?.abort();
  }, [load, refreshVersion]);

  async function save() {
    const value = text.trim();
    if (!value || saving || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setStatus(null);
    try {
      await saveDiaryEntry(value);
      setText("");
      setStatus({ kind: "ok", copy: { en: "Page kept. Only you can open it.", bn: "পাতাটি রাখা হয়েছে। শুধু আপনি এটি খুলতে পারবেন।" } });
      await load();
    } catch (error) {
      const copy = shusthotaErrorCopy(error, "save");
      setStatus({ kind: "error", copy: { en: `${copy.en} Your writing is still here. Check your pages before retrying if the save was not confirmed.`, bn: `${copy.bn} আপনার লেখা এখানেই আছে। সংরক্ষণ নিশ্চিত না হলে আবার চেষ্টার আগে পাতাগুলো দেখে নিন।` } });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  async function remove(entryId: string) {
    if (deletingId) return;
    setDeletingId(entryId);
    setDeleteError(null);
    try {
      await deleteDiaryEntry(entryId);
      removedIds.current.add(entryId);
      setEntries(current => current?.filter(entry => entry.id !== entryId) ?? current);
      setConfirmDeleteId(null);
      if (openId === entryId) setOpenId(null);
    } catch (error) {
      // Entry stays put; only the error is shown.
      setDeleteError(shusthotaErrorCopy(error, "delete"));
    } finally {
      setDeletingId(null);
    }
  }
  const stamp = (value: string) => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(new Date(value));

  return (
    <section className="sec" id="diary" aria-labelledby={`${id}-t`} lang={language}>
      <div className="sh"><div><h2 id={`${id}-t`}>{t({ en: "My diary", bn: "আমার ডায়েরি" })}</h2><p>{t({ en: "Only you can read it. Never shared or summarised. Typed pages are never sent to AI; only if you dictate is your voice sent for transcription.", bn: "শুধু আপনি পড়তে পারবেন। কখনো শেয়ার বা সারাংশ হয় না। টাইপ করা পাতা কখনো এআই-তে যায় না; শুধু বলে লিখলে আপনার কণ্ঠ লেখায় রূপান্তরের জন্য পাঠানো হয়।" })}</p></div></div>
      <div className="diary">
        <div>
          <div className="paper">
            <p className="date">{today}</p>
            <textarea value={text} maxLength={MAX} aria-label={t({ en: "Diary entry", bn: "ডায়েরির লেখা" })} placeholder={t({ en: "Dear diary…", bn: "প্রিয় ডায়েরি…" })} data-voice-target="shusthota"
              onChange={event => { setText(event.target.value); if (status?.kind === "ok") setStatus(null); }} />
            <div className="foot">
              <span>🔒 {t({ en: "Only you · typed pages never sent to AI · pages can't be edited later, but you can delete one", bn: "শুধু আপনি · টাইপ করা পাতা এআই-তে যায় না · পাতা পরে বদলানো যায় না, তবে মুছে ফেলতে পারবেন" })} · {text.length.toLocaleString(locale)}/{MAX.toLocaleString(locale)}</span>
              <span className="row" style={{ gap: 6 }}>
                <button type="button" className="btn p" disabled={!text.trim() || saving} onClick={() => void save()}>{saving ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" }) : t({ en: "Keep this page", bn: "পাতাটি রাখুন" })}</button>
              </span>
            </div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <MicButton label={t({ en: "Calm recording · say it instead", bn: "শান্ত রেকর্ডিং · বলে লিখুন" })}
              onText={words => { setText(current => (current ? `${current} ${words}` : words).slice(0, MAX)); if (status?.kind === "ok") setStatus(null); }} />
          </div>
          <div aria-live="polite" className="sm" role={status?.kind === "error" ? "alert" : "status"} style={{ marginTop: 8, color: status?.kind === "error" ? "var(--warn)" : undefined }}>{status ? t(status.copy) : null}</div>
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
          <p className="xs mu" style={{ marginTop: 6 }}>{t({ en: "Dictation ", bn: "বলে লেখা " })}<StatusLabel kind="limited" /> {t({ en: "Tap “Calm recording” to speak instead of typing. Your voice is sent for transcription (AI) and the words are added to the page; the page itself is saved only when you press “Keep this page”. Typing and the phrase board never send anything to AI.", bn: "টাইপের বদলে বলতে ‘শান্ত রেকর্ডিং’ চাপুন। আপনার কণ্ঠ লেখায় রূপান্তরের জন্য (এআই) পাঠানো হবে এবং কথাগুলো পাতায় যোগ হবে; পাতাটি সংরক্ষিত হবে শুধু ‘পাতাটি রাখুন’ চাপলে। টাইপ করা ও বাক্যের বোর্ড কখনো এআই-তে কিছু পাঠায় না।" })}</p>
        </div>
        <div>
          <h3 style={{ marginBottom: 10 }}>{t({ en: "Earlier pages", bn: "আগের পাতা" })}</h3>
          <div className="pages">
            {loading && <p className="sm mu" role="status">{t({ en: "Loading your private pages…", bn: "আপনার ব্যক্তিগত পাতা আনা হচ্ছে…" })}</p>}
            {!loading && loadError && <p className="note w" role="alert">{t(loadError)} <button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
            {!loading && !loadError && entries?.length === 0 && <p className="sm mu">{t({ en: "Your diary is ready when you are.", bn: "আপনি প্রস্তুত হলে ডায়েরি অপেক্ষায় আছে।" })}</p>}
            {deleteError && <p className="note w" role="alert">{t(deleteError)}</p>}
            {entries?.slice(0, showAll ? 100 : 4).map(entry => {
              const open = openId === entry.id;
              const body = entry.text ?? "";
              const confirming = confirmDeleteId === entry.id;
              return <div key={entry.id} className="pg">
                <button type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : entry.id)}
                  style={{ display: "block", width: "100%", textAlign: "start", background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", cursor: "pointer" }}>
                  <b>{stamp(entry.occurred_at)}</b>{open || body.length <= 70 ? body : `${body.slice(0, 70)}…`}
                </button>
                {confirming ? <span className="row" style={{ gap: 6, marginTop: 8 }}>
                  <span className="xs">{t({ en: "Delete this page for good?", bn: "এই পাতাটি চিরতরে মুছে ফেলবেন?" })}</span>
                  <button type="button" className="link plain xs" style={{ minHeight: 44, paddingInline: 8, color: "var(--warn)" }} disabled={deletingId === entry.id}
                    onClick={() => void remove(entry.id)}>{deletingId === entry.id ? t({ en: "Deleting…", bn: "মোছা হচ্ছে…" }) : t({ en: "Yes, delete", bn: "হ্যাঁ, মুছুন" })}</button>
                  <button type="button" className="link plain xs" style={{ minHeight: 44, paddingInline: 8 }} disabled={deletingId === entry.id}
                    onClick={() => setConfirmDeleteId(null)}>{t({ en: "Keep it", bn: "রেখে দিন" })}</button>
                </span> : <button type="button" className="link plain xs" style={{ minHeight: 44, paddingInline: 8, color: "var(--mu)" }}
                  aria-label={`${t({ en: "Delete diary page", bn: "ডায়েরির পাতা মুছুন" })}: ${stamp(entry.occurred_at)}`}
                  onClick={() => { setDeleteError(null); setConfirmDeleteId(entry.id); }}>{t({ en: "Delete", bn: "মুছুন" })}</button>}
              </div>;
            })}
          </div>
          {(entries?.length ?? 0) > 4 && <button type="button" className="link plain sm" onClick={() => setShowAll(value => !value)}>{showAll ? t({ en: "Show fewer pages", bn: "কম পাতা দেখান" }) : t({ en: `Show all ${entries?.length} pages`, bn: `সব ${entries?.length}টি পাতা দেখুন` })}</button>}
        </div>
      </div>
    </section>
  );
}
