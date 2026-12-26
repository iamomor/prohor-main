"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { z } from "zod";
import { AACComposer, HeldAacText, mergeAacText } from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { deleteDiaryEntry, ShusthotaApiError, shusthotaErrorCopy, type DiaryHistoryEntry } from "./api";
import { insertPastedText } from "./diary-text";
import { StatusLabel } from "./V6Ui";
import { characterCount, graphemePreview } from "./format";
import { MicButton } from "./voice/MicButton";
import { deviceKey, ensureDeviceOwner, subscribeDeviceOwner } from "./device-prefs";
import { SpeakButton } from "./voice/SpeakButton";
import { peekVoiceHandoff, subscribeVoiceHandoff, takeVoiceHandoff } from "@/features/voice/voice-handoff";

/** v6 diary: a lined paper page. Same owner-only API as before; it is never sent to AI, shared or edited later. */
const MAX = 10000;
// Earlier pages load a page at a time so a diary longer than the old
// 100-page cap stays reachable; a full page back means older pages may exist.
const PAGE_SIZE = 20;
const FIRST_SHOWN = 4;
// Unsaved writing survives a reload on this device only. It is never sent
// anywhere until she presses "Keep this page", and it is removed once that
// exact text is saved (or she empties the page herself).
const DRAFT_KEY = "prohor-shusthota-diary-draft-v1";
// Checked on the device only, nothing is sent. Needs clinical sign-off before it is more than a gentle cue.
const RISK = /hurt myself|end my life|can't go on|can’t go on|kill myself|আত্মহত্যা|মরে যেতে|বাঁচতে চাই না|morte chai|mor te chai|bachte chai na|bachte chai na|suicide|attohotta/i;
const phrases = [
  { en: "Today was good.", bn: "আজকের দিনটা ভালো ছিল।" }, { en: "I felt tired.", bn: "আমি ক্লান্ত ছিলাম।" },
  { en: "The baby moved.", bn: "বাচ্চা নড়েছে।" }, { en: "I am worried.", bn: "আমি চিন্তিত।" },
  { en: "I slept badly.", bn: "ভালো ঘুম হয়নি।" }, { en: "Someone helped me.", bn: "কেউ আমাকে সাহায্য করেছে।" },
];

// Page fetch/save live here until api.ts grows the same options the wellness
// calls already have (loadDiaryEntries(signal, { limit, offset }) and
// saveDiaryEntry(text, occurredAt, { retryKey })): the diary GET pages with
// ?limit=&offset= and the POST dedupes on the Idempotency-Key header, and
// api.ts cannot express either yet. Error kinds match api.ts exactly so
// shusthotaErrorCopy keeps working; delete still goes through api.ts.
const diaryPageSchema = z.object({
  entries: z.array(z.object({
    id: z.uuid(), text: z.string(), privacy: z.literal("owner_only"),
    occurred_at: z.string(), created_at: z.string(),
  })),
});
const diarySavedSchema = z.object({ saved: z.literal(true), id: z.uuid() });

async function diaryRequest<TSchema extends z.ZodType>(path: string, schema: TSchema, init: RequestInit = {}): Promise<z.infer<TSchema>> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, credentials: "same-origin", cache: "no-store" });
  } catch (error) {
    if (typeof error === "object" && error !== null && "name" in error && error.name === "AbortError") throw error;
    throw new ShusthotaApiError("network");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ShusthotaApiError("http", response.status);
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ShusthotaApiError("invalid-response", response.status);
  return parsed.data;
}

function fetchDiaryPage(offset: number, signal?: AbortSignal): Promise<DiaryHistoryEntry[]> {
  return diaryRequest(`/api/diary?limit=${PAGE_SIZE}&offset=${offset}`, diaryPageSchema, { method: "GET", signal })
    .then(result => result.entries);
}

// Delete failures must name the diary. shusthotaErrorCopy(error, "delete")
// is written for the check-in ("খোঁজখবর মোছা যায়নি"), so diary deletes use
// their own copy until api.ts gains a diary-delete variant.
function diaryDeleteErrorCopy(error: unknown): { en: string; bn: string } {
  if (error instanceof ShusthotaApiError && error.kind === "network")
    return { en: "We could not confirm whether this diary page was deleted. Check your pages before retrying.", bn: "এই ডায়েরির পাতাটি মোছা হয়েছে কি না নিশ্চিত করা যায়নি। আবার চেষ্টার আগে পাতাগুলো দেখুন।" };
  if (error instanceof ShusthotaApiError && error.status === 404)
    return { en: "That diary page could not be found. It may already be deleted.", bn: "ওই ডায়েরির পাতাটি পাওয়া যায়নি। এটি হয়তো আগেই মোছা হয়েছে।" };
  return { en: "This diary page could not be deleted. It is still here; try again.", bn: "এই ডায়েরির পাতাটি মোছা যায়নি। এটি এখনও এখানেই আছে; আবার চেষ্টা করুন।" };
}

// Join dictated/phrase words without eating her line breaks: a separator
// space is added only when the page does not already end in whitespace.
const appendWords = (current: string, words: string) =>
  (current && !/\s$/.test(current) ? `${current} ${words}` : current + words).slice(0, MAX);

export function DiaryPage({ refreshVersion = 0, renderedAt }: { refreshVersion?: number; renderedAt: number }) {
  const { language, t } = useLanguage();
  const id = useId();
  const submitting = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [visible, setVisible] = useState(FIRST_SHOWN);
  // Words she dictated to Hey Prohor arrive as a one-time handoff draft.
  const [text, setText] = useState(() => peekVoiceHandoff("draft", (handoff) => handoff.module === "shusthota")?.text.slice(0, MAX) ?? "");
  useEffect(() => {
    takeVoiceHandoff("draft", (item) => item.module === "shusthota"); // used by the initializer above
    return subscribeVoiceHandoff(() => {
      const handoff = takeVoiceHandoff("draft", (item) => item.module === "shusthota");
      if (!handoff) return;
      setText((current) => (current.trim() ? `${current.trimEnd()}\n${handoff.text}`.slice(0, MAX) : handoff.text.slice(0, MAX))); // never overwrite her draft
    });
  }, []);
  const [draftRestored, setDraftRestored] = useState(false);
  const [held, setHeld] = useState("");
  const [entries, setEntries] = useState<DiaryHistoryEntry[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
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
  // Pagination sequence: a load-more that started before a refresh, save or
  // delete must never append its stale page or move the offset afterwards.
  const pageSeq = useRef(0);
  // How many rows the server has handed us, independent of local deletes or
  // an optimistically shown new page, so load-more offsets stay aligned.
  const serverOffset = useRef(0);
  // One submission keeps one retry key and timestamp until it succeeds, so a
  // retry after a lost response returns the first page instead of saving a
  // duplicate. Editing the page changes the fingerprint and starts a new
  // submission with a fresh key. (Same pattern as CheckIn.)
  const pendingSave = useRef<{ key: string; fingerprint: string; occurredAt: string } | null>(null);
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
  const num = (value: number) => value.toLocaleString(locale);
  const today = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(renderedAt);

  // The draft is namespaced to the verified signed-in user (deviceKey), so
  // one person's unsaved diary writing is never restored for the next user
  // of a shared device. The legacy shared key is removed unread. Until the
  // owner is known nothing is read or written; typing stays in memory and
  // is persisted once the owner resolves. An owner change swaps drafts.
  const [draftOwner, setDraftOwner] = useState<string | null>(null);
  const draftOwnerRef = useRef<string | null>(null);
  const textRef = useRef("");
  useEffect(() => { textRef.current = text; }, [text]);
  useEffect(() => {
    let cancelled = false;
    const apply = () => {
      if (cancelled) return;
      const key = deviceKey(DRAFT_KEY);
      try { window.localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      if (!key) {
        // Confirmed sign-out after an owner was known: her draft stays under
        // her own key, but the editor must not keep showing it to whoever
        // uses this device next.
        if (draftOwnerRef.current !== null) {
          draftOwnerRef.current = null;
          setDraftOwner(null);
          setText("");
          setDraftRestored(false);
        }
        return;
      }
      if (key === draftOwnerRef.current) return;
      const firstOwner = draftOwnerRef.current === null;
      draftOwnerRef.current = key;
      setDraftOwner(key);
      try {
        const draft = window.localStorage.getItem(key);
        if (firstOwner && textRef.current) {
          // She typed before identity resolved: keep her words, save as hers.
          window.localStorage.setItem(key, textRef.current);
        } else if (draft) {
          setText(draft.slice(0, MAX));
          setDraftRestored(true);
        } else if (!firstOwner) {
          setText("");
          setDraftRestored(false);
        }
      } catch { /* storage unavailable: the page simply starts empty */ }
    };
    void ensureDeviceOwner().then(apply);
    const off = subscribeDeviceOwner(apply);
    return () => { cancelled = true; off(); };
  }, []);
  // Keep the on-device draft in step with the editor, under her key only.
  // A successful save of unchanged text empties the editor, which removes
  // the draft here; text typed during a save stays as the new draft.
  useEffect(() => {
    if (!draftOwner) return;
    try {
      if (text) window.localStorage.setItem(draftOwner, text);
      else window.localStorage.removeItem(draftOwner);
    } catch { /* storage full/blocked: writing still works, draft just is not kept */ }
  }, [text, draftOwner]);

  const load = useCallback(async (): Promise<boolean> => {
    pageSeq.current += 1;
    setLoadingMore(false);
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const page = await fetchDiaryPage(0, controller.signal);
      if (controller.signal.aborted) return false;
      serverOffset.current = page.length;
      setHasMore(page.length === PAGE_SIZE);
      setEntries(page.filter(entry => !removedIds.current.has(entry.id)));
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        // Keep pages already on screen: a failed refresh must not turn a
        // real diary into a false "empty" one. Only a first load that
        // never succeeded shows the error with no pages.
        setEntries(current => current);
        setLoadError(shusthotaErrorCopy(error, "load"));
      }
      return false;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(load);
    return () => request.current?.abort();
  }, [load, refreshVersion]);

  async function loadMore() {
    if (loadingMore || loading || !hasMore) return;
    const seq = ++pageSeq.current;
    setLoadingMore(true);
    setLoadError(null);
    setDeleteError(null);
    try {
      const page = await fetchDiaryPage(serverOffset.current);
      if (seq !== pageSeq.current) return;
      serverOffset.current += page.length;
      setHasMore(page.length === PAGE_SIZE);
      setEntries(current => {
        const known = new Set((current ?? []).map(entry => entry.id));
        const fresh = page.filter(entry => !known.has(entry.id) && !removedIds.current.has(entry.id));
        return [...(current ?? []), ...fresh];
      });
      setVisible(current => current + PAGE_SIZE);
    } catch (error) {
      if (seq === pageSeq.current) setLoadError(shusthotaErrorCopy(error, "load"));
    } finally {
      if (seq === pageSeq.current) setLoadingMore(false);
    }
  }

  // Any new action retires the previous save/delete message, so a stale
  // "Page kept" or error never sits next to unrelated writing.
  const touch = () => { setStatus(null); setDeleteError(null); setDraftRestored(false); };

  async function save() {
    // The page is kept exactly as written, blank lines included; only a
    // page with nothing but whitespace is refused.
    const snapshot = text;
    if (!snapshot.trim() || saving || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setStatus(null);
    setDeleteError(null);
    if (!pendingSave.current || pendingSave.current.fingerprint !== snapshot)
      pendingSave.current = { key: crypto.randomUUID(), fingerprint: snapshot, occurredAt: new Date().toISOString() };
    const submission = pendingSave.current;
    try {
      const saved = await diaryRequest("/api/diary", diarySavedSchema, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": submission.key },
        body: JSON.stringify({ text: snapshot, occurredAt: submission.occurredAt }),
      });
      pendingSave.current = null;
      // Clear only the exact submitted snapshot. Words typed while the save
      // was in flight are hers and stay in the editor (and in the draft).
      setText(current => (current === snapshot ? "" : current));
      setDraftRestored(false);
      const refreshed = await load();
      if (refreshed) {
        setStatus({ kind: "ok", copy: { en: "Page kept. Only you can open it.", bn: "পাতাটি রাখা হয়েছে। শুধু আপনি এটি খুলতে পারবেন।" } });
      } else {
        // The save is confirmed but the list could not refresh: show the
        // kept page from the confirmed response instead of an empty list
        // next to a success message, and say the list may be behind.
        serverOffset.current += 1;
        setEntries(current => current?.some(entry => entry.id === saved.id) ? current : [
          { id: saved.id, text: snapshot, privacy: "owner_only" as const, occurred_at: submission.occurredAt, created_at: submission.occurredAt },
          ...(current ?? []),
        ]);
        setStatus({ kind: "ok", copy: { en: "Page kept. Only you can open it. Your page list could not refresh just now, so it may be behind — try again in a moment.", bn: "পাতাটি রাখা হয়েছে। শুধু আপনি এটি খুলতে পারবেন। পাতার তালিকা এখন হালনাগাদ করা যায়নি, তাই এটি পিছিয়ে থাকতে পারে — একটু পরে আবার চেষ্টা করুন।" } });
      }
    } catch (error) {
      const copy = shusthotaErrorCopy(error, "save");
      setStatus({ kind: "error", copy: { en: `${copy.en} Your writing is still here.`, bn: `${copy.bn} আপনার লেখা এখানেই আছে।` } });
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  async function remove(entryId: string) {
    if (deletingId) return;
    setDeletingId(entryId);
    setDeleteError(null);
    setStatus(null);
    try {
      await deleteDiaryEntry(entryId);
      pageSeq.current += 1;
      setLoadingMore(false);
      removedIds.current.add(entryId);
      // The server list shrank by one within the loaded range: the next
      // load-older offset must shrink too, or it skips a page.
      serverOffset.current = Math.max(0, serverOffset.current - 1);
      setEntries(current => current?.filter(entry => entry.id !== entryId) ?? current);
      setConfirmDeleteId(null);
      if (openId === entryId) setOpenId(null);
    } catch (error) {
      // Entry stays put; only the error is shown, naming the diary.
      setDeleteError(diaryDeleteErrorCopy(error));
    } finally {
      setDeletingId(null);
    }
  }
  // Year and time included, in her numerals: two pages from different
  // years, or morning and night, must not look like the same page.
  const stamp = (value: string) => new Intl.DateTimeFormat(locale, {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    // 24-hour in both languages: bn-BD otherwise mixes a Latin "PM" into
    // Bangla numerals.
    hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Dhaka",
  }).format(new Date(value));

  const loaded = entries?.length ?? 0;
  const shown = Math.min(visible, loaded);
  const saveDisabled = !text.trim() || saving;

  return (
    <section className="sec" id="diary" data-private aria-labelledby={`${id}-t`} lang={language}>
      <div className="sh"><div><h2 id={`${id}-t`}>{t({ en: "My diary", bn: "আমার ডায়েরি" })}</h2><p>{t({ en: "Only you can read it. Never shared or summarised. Typed pages are never sent to AI; only if you dictate is your voice sent for transcription.", bn: "শুধু আপনি পড়তে পারবেন। কখনো শেয়ার বা সারাংশ হয় না। টাইপ করা পাতা কখনো এআই-তে যায় না; শুধু বলে লিখলে আপনার কণ্ঠ লেখায় রূপান্তরের জন্য পাঠানো হয়।" })}</p></div></div>
      <div className="diary">
        <div>
          <div className="paper">
            <p className="date">{today}</p>
            <textarea value={text} maxLength={MAX} aria-label={t({ en: "Diary entry", bn: "ডায়েরির লেখা" })} placeholder={t({ en: "Dear diary…", bn: "প্রিয় ডায়েরি…" })} data-voice-target="shusthota"
              onChange={event => { setText(event.target.value); touch(); }}
              onPaste={event => {
                // Paste her words exactly: line breaks and blank lines stay,
                // so neighbouring lines never join into one word. Handling
                // the paste ourselves keeps that true in every browser.
                const pasted = event.clipboardData.getData("text/plain");
                if (!pasted) return;
                event.preventDefault();
                const area = event.currentTarget;
                const next = insertPastedText(text, pasted, area.selectionStart, area.selectionEnd, MAX);
                setText(next.text);
                touch();
                requestAnimationFrame(() => area.setSelectionRange(next.caret, next.caret));
              }} />
            <div className="foot">
              <span>🔒 {t({ en: "Only you · typed pages never sent to AI · pages can't be edited later, but you can delete one", bn: "শুধু আপনি · টাইপ করা পাতা এআই-তে যায় না · পাতা পরে বদলানো যায় না, তবে মুছে ফেলতে পারবেন" })} · <span className="num">{characterCount(text.length, MAX, t({ en: "characters", bn: "অক্ষর" }), language)}</span></span>
              <span className="row" style={{ gap: 6 }}>
                <button type="button" className="btn p" disabled={saveDisabled} aria-describedby={saveDisabled && !saving ? `${id}-save-why` : undefined} onClick={() => void save()}
                  style={saveDisabled ? { opacity: 0.45, cursor: "not-allowed" } : undefined}>{saving ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" }) : t({ en: "Keep this page", bn: "পাতাটি রাখুন" })}</button>
                {saveDisabled && !saving && <span className="xs mu" id={`${id}-save-why`}>{t({ en: "Write something first.", bn: "আগে কিছু লিখুন।" })}</span>}
              </span>
            </div>
          </div>
          <p className="xs mu" style={{ marginTop: 6 }}>
            {draftRestored
              ? t({ en: "Your unsaved writing was kept on this device only and brought back here. It is not saved to your diary until you press “Keep this page”.", bn: "আপনার অসংরক্ষিত লেখা শুধু এই ডিভাইসেই রাখা ছিল, এখানে ফিরিয়ে আনা হয়েছে। ‘পাতাটি রাখুন’ না চাপা পর্যন্ত এটি ডায়েরিতে সংরক্ষিত হয় না।" })
              : t({ en: "Unsaved writing is kept as a draft on this device only, so a reload does not lose it. Anyone who can open this device could see the draft.", bn: "অসংরক্ষিত লেখা শুধু এই ডিভাইসে খসড়া হিসেবে থাকে, যাতে রিলোডে হারিয়ে না যায়। এই ডিভাইস খুলতে পারা যে কেউ খসড়াটি দেখতে পারবেন।" })}
          </p>
          <div className="row" style={{ marginTop: 10 }}>
            <MicButton label={t({ en: "Calm recording · say it instead", bn: "শান্ত রেকর্ডিং · বলে লিখুন" })}
              onText={words => { setText(current => appendWords(current, words)); touch(); }} />
          </div>
          <div aria-live="polite" className="sm" role={status?.kind === "error" ? "alert" : "status"} style={{ marginTop: 8, color: status?.kind === "error" ? "var(--warn)" : undefined }}>{status ? t(status.copy) : null}</div>
          {RISK.test(text) && (
            <p className="note w" style={{ marginTop: 12 }}>
              {t({ en: "You deserve support right now. ", bn: "এখন আপনার সাহায্য পাওয়া উচিত। " })}<a href="tel:16263">{t({ en: "Call 16263", bn: "১৬২৬৩-এ ফোন করুন" })}</a>, <a href="tel:999">{t({ en: "999", bn: "৯৯৯" })}</a>, {t({ en: "or ", bn: "অথবা " })}<a href="#help">{t({ en: "ask a person to contact you", bn: "একজন মানুষকে যোগাযোগ করতে বলুন" })}</a>. {t({ en: "Nothing you wrote here has been sent anywhere.", bn: "এখানে আপনার লেখা কোথাও পাঠানো হয়নি।" })}
            </p>
          )}
          <details className="more" style={{ marginTop: 8 }}>
            <summary>{t({ en: "Talking board · tap to add words", bn: "কথা বলার বোর্ড · ট্যাপ করে শব্দ যোগ করুন" })}</summary>
            <div>
              <div className="phr">
                {phrases.map(phrase => <button key={phrase.en} type="button" className="link plain sm" onClick={() => { setText(current => appendWords(current, t(phrase))); touch(); }}>{t(phrase)}</button>)}
              </div>
              <AACComposer initialLanguage={language === "en" ? "en" : "bn"} targetLabel={t({ en: "Add to private note", bn: "ব্যক্তিগত নোটে যোগ করুন" })} onInsert={phrase => {
                const next = mergeAacText(text, phrase);
                if (next.length <= MAX) { setText(next); setHeld(""); touch(); } else setHeld(phrase);
              }} />
              {held && <HeldAacText text={held} value={text} maxLength={MAX} lang={language === "en" ? "en" : "bn"} onDismiss={() => setHeld("")} onAdd={next => { setText(next); setHeld(""); touch(); }} />}
            </div>
          </details>
          <p className="xs mu" style={{ marginTop: 6 }}>{t({ en: "Dictation ", bn: "বলে লেখা " })}<StatusLabel kind="limited" /> {t({ en: "Tap “Calm recording” to speak instead of typing. Your voice is sent for transcription (AI) and the words are added to the page; the page itself is saved only when you press “Keep this page”. Typing and the phrase board never send anything to AI.", bn: "টাইপের বদলে বলতে ‘শান্ত রেকর্ডিং’ চাপুন। আপনার কণ্ঠ লেখায় রূপান্তরের জন্য (এআই) পাঠানো হবে এবং কথাগুলো পাতায় যোগ হবে; পাতাটি সংরক্ষিত হবে শুধু ‘পাতাটি রাখুন’ চাপলে। টাইপ করা ও বাক্যের বোর্ড কখনো এআই-তে কিছু পাঠায় না।" })}</p>
        </div>
        <div>
          <h3 style={{ marginBottom: 10 }}>{t({ en: "Earlier pages", bn: "আগের পাতা" })}</h3>
          <div className="pages">
            {loading && entries === null && <p className="sm mu" role="status">{t({ en: "Loading your private pages…", bn: "আপনার ব্যক্তিগত পাতা আনা হচ্ছে…" })}</p>}
            {!loading && loadError && <p className="note w" role="alert">{t(loadError)} <button type="button" className="link plain sm" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
            {!loading && !loadError && entries?.length === 0 && <p className="sm mu">{t({ en: "Your diary is ready when you are.", bn: "আপনি প্রস্তুত হলে ডায়েরি অপেক্ষায় আছে।" })}</p>}
            {deleteError && <p className="note w" role="alert">{t(deleteError)}</p>}
            {entries?.slice(0, visible).map(entry => {
              const open = openId === entry.id;
              const body = entry.text ?? "";
              const confirming = confirmDeleteId === entry.id;
              // Her line breaks and blank lines are part of the page: render
              // them exactly (pre-wrap), in the open page and the preview.
              const pageText = open ? body : graphemePreview(body, 70);
              return <div key={entry.id} className="pg">
                <button type="button" aria-expanded={open} onClick={() => { setOpenId(open ? null : entry.id); setDeleteError(null); if (confirmDeleteId !== entry.id) setConfirmDeleteId(null); }}
                  style={{ display: "block", width: "100%", textAlign: "start", background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", cursor: "pointer" }}>
                  <b>{stamp(entry.occurred_at)}</b>{" "}
                  <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{pageText}</span>
                </button>
                {open && (
                  <span className="row" style={{ gap: 6, marginTop: 8 }}>
                    {/* Device voice only (allowHosted stays off): a diary page is never sent out to be read. */}
                    <SpeakButton text={body} label={t({ en: "Read this page aloud", bn: "এই পাতাটি পড়ে শোনান" })} />
                  </span>
                )}
                {confirming ? <span className="row" style={{ gap: 6, marginTop: 8 }}>
                  <span className="xs">{t({ en: "Delete this page for good?", bn: "এই পাতাটি চিরতরে মুছে ফেলবেন?" })}</span>
                  <button type="button" autoFocus className="link plain xs" style={{ minHeight: 44, paddingInline: 8, color: "var(--warn)" }} disabled={deletingId === entry.id}
                    onClick={() => void remove(entry.id)}>{deletingId === entry.id ? t({ en: "Deleting…", bn: "মোছা হচ্ছে…" }) : t({ en: "Yes, delete", bn: "হ্যাঁ, মুছুন" })}</button>
                  <button type="button" className="link plain xs" style={{ minHeight: 44, paddingInline: 8 }} disabled={deletingId === entry.id}
                    onClick={() => setConfirmDeleteId(null)}>{t({ en: "Keep it", bn: "রেখে দিন" })}</button>
                </span> : <button type="button" className="link plain xs" style={{ minHeight: 44, paddingInline: 8, color: "var(--mu)" }}
                  aria-label={`${t({ en: "Delete diary page", bn: "ডায়েরির পাতা মুছুন" })}: ${stamp(entry.occurred_at)}`}
                  onClick={() => { setDeleteError(null); setStatus(null); setConfirmDeleteId(entry.id); }}>{t({ en: "Delete", bn: "মুছুন" })}</button>}
              </div>;
            })}
          </div>
          {loaded > 0 && (
            <p className="xs mu" style={{ marginTop: 8 }} role="status">
              {hasMore
                ? t({ en: `Showing ${num(shown)} of ${num(loaded)} loaded pages — there are older pages too.`, bn: `আনা ${num(loaded)} টি পাতার মধ্যে ${num(shown)} টি দেখানো হচ্ছে — আরও পুরোনো পাতাও আছে।` })
                : t({ en: `Showing ${num(shown)} of all ${num(loaded)} pages.`, bn: `সব ${num(loaded)} টি পাতার মধ্যে ${num(shown)} টি দেখানো হচ্ছে।` })}
            </p>
          )}
          <span className="row" style={{ gap: 6, marginTop: 4 }}>
            {shown < loaded && <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => setVisible(current => current + PAGE_SIZE)}>{t({ en: "Show more pages", bn: "আরও পাতা দেখান" })}</button>}
            {shown >= loaded && hasMore && <button type="button" className="link plain sm" disabled={loadingMore || loading} onClick={() => void loadMore()}
              style={{ minHeight: 44, ...(loadingMore || loading ? { opacity: 0.45, cursor: "not-allowed" } : {}) }}>{loadingMore ? t({ en: "Bringing older pages…", bn: "পুরোনো পাতা আনা হচ্ছে…" }) : t({ en: "Load older pages", bn: "পুরোনো পাতা আনুন" })}</button>}
            {visible > FIRST_SHOWN && loaded > FIRST_SHOWN && <button type="button" className="link plain sm" style={{ minHeight: 44 }} onClick={() => setVisible(FIRST_SHOWN)}>{t({ en: "Show fewer pages", bn: "কম পাতা দেখান" })}</button>}
          </span>
        </div>
      </div>
    </section>
  );
}
