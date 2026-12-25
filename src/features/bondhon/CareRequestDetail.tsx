"use client";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Clock, MessageSquare, Printer, RefreshCw, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { ReadAloudButton } from "@/features/adapt";
import { bondhonDetailSchema, type BondhonDetail } from "@/lib/contracts/bondhon-detail";
import { providerRequestSchema, supportRequestSchema, careRecipientsSchema, supportRequestEventSummarySchema, type SupportRequest, type SupportRequestEventSummary } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import { SharingRing } from "./SharingRing";
import { RevokeDialog } from "./RevokeDialog";
import { BondhonRequestTracker } from "./BondhonRequestTracker";
import { careFetch, CareError } from "./client";
import { accommodations, fieldNames, methodWords, recordNames, replyPermissionWords, statusNames, words } from "./bondhon-copy";
import { accessState as accessOf, accessWords, auditTimeline, digits, displayField, durationLabel, isOpenAccess, closestHours, formatLeft, formatWhen, fractionLeft, msLeft, nextStep, providerOpens, ringNodes, stopEvidence } from "./bondhon-view";
import type { FormInitial } from "./CareRequestForm";
import { counterpartAlertTruth, listTitle, redactPhoneLike, shortRequestRef, translateSystemTitle, useNotificationStatus } from "./notification-truth";
import styles from "./bondhon.module.css";

type Action = { path: string; key: string; body?: unknown; detail: boolean };
export function CareRequestDetail({ account, requestId, provider, onBack, onShareAgain, escapeSignal = 0, onChanged, initialRecipientName = "" }: {
  account: string; requestId: string; provider: boolean; onBack: () => void; onShareAgain?: (initial: FormInitial) => void;
  escapeSignal?: number;
  initialRecipientName?: string;
  /** Patch the parent list in place so counts/status move without waiting for refresh. */
  onChanged?: (request: { id: string; status: SupportRequest["status"]; revision: number; updatedAt: string; coordination?: SupportRequest["coordination"] }) => void;
}) {
  const { language, t } = useLanguage();
  const notifyStatus = useNotificationStatus();
  const id = useId();
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const receipt = useRef<HTMLElement>(null);
  const printCleanup = useRef<(() => void) | null>(null);
  useEffect(() => { const current = printCleanup; return () => current.current?.(); }, []);
  const [detail, setDetail] = useState<BondhonDetail | null>(null);
  const [recipientName, setRecipientName] = useState(initialRecipientName);
  const [events, setEvents] = useState<SupportRequestEventSummary[]>([]);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const revision = useRef<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ en: string; bn: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<"revoke" | "close" | null>(null);
  const [text, setText] = useState(() => { try { const stored = localStorage.getItem(`bondhon-followup:${account}:${requestId}`) ?? ""; if (!stored.trim()) { localStorage.removeItem(`bondhon-followup:${account}:${requestId}`); return ""; } return stored; } catch { return ""; } });
  const [approvedText, setApprovedText] = useState<string | null>(null);
  const approved = approvedText !== null && approvedText === text;
  const tickStale = approvedText !== null && !approved;
  const [closeAsk, setCloseAsk] = useState(false);
  const closeAskRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (closeAsk) closeAskRef.current?.focus(); }, [closeAsk]);
  const [cutNote, setCutNote] = useState("");
  const [eventsCursor, setEventsCursor] = useState<string | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [pending, setPending] = useState<Action | null>(null);
  const running = useRef(false);
  const poll = useRef(true); // false once nothing can change, so we stop writing read events to the history
  const loadCounter = useRef(0);
  const onChangedRef = useRef(onChanged);
  useEffect(() => { onChangedRef.current = onChanged; }, [onChanged]);
  const readController = useRef<AbortController | null>(null);
  const [unavailable, setUnavailable] = useState<"access" | "session" | null>(null);
  const [now, setNow] = useState(0);
  const load = useCallback(async () => {
    const current = ++loadCounter.current;
    readController.current?.abort();
    const request = new AbortController();
    readController.current = request;
    setLoading(true); // keep current detail visible while re-checking; blanking reads as stuck/lost
    try {
      // Detail renders as soon as coordination resolves; history/recipients
      // fill in after, so a slow secondary call never holds the dialog on
      // "checking current access" after a successful send.
      const eventsPromise = careFetch(`/api/care-requests/${requestId}/events?limit=50`, pageSchema(supportRequestEventSummarySchema), account, { signal: request.signal });
      const recipientsPromise = provider ? Promise.resolve([]) : careFetch("/api/care-recipients", careRecipientsSchema, account, { signal: request.signal });
      const value = await careFetch(`/api/care-requests/${requestId}/coordination`, bondhonDetailSchema, account, { signal: request.signal });
      // Reject an owner DTO on a provider screen, or vice versa, even if the outer envelope parses.
      if (provider ? !providerRequestSchema.safeParse(value.request).success || value.grants.length > 0 || value.audit.length > 0 : !supportRequestSchema.safeParse(value.request).success)
        throw new CareError(503);
      if (current !== loadCounter.current) return;
      const changed = revision.current !== null && revision.current !== value.request.revision;
      revision.current = value.request.revision;
      // Keep the parent list/queue filter following outside changes
      // (provider acknowledged, mother stopped sharing, request closed).
      if (changed) onChangedRef.current?.(value.request);
      const receiverId = "recipientUserId" in value.request ? value.request.recipientUserId : null;
      setUnavailable(null); setDetail(value); setError(previous => previous === "load" ? "" : previous); setNow(Date.now());
      void recipientsPromise.then(people => { if (current === loadCounter.current) setRecipientName(people.find(person => person.id === receiverId)?.displayName ?? ""); }).catch(() => {});
      void eventsPromise.then(page => { if (current !== loadCounter.current) return; setEvents(page.items); setEventsCursor(page.nextCursor); setHistoryUnavailable(false); })
        .catch(() => { if (current === loadCounter.current) setHistoryUnavailable(true); });
    } catch (cause) {
      if (current !== loadCounter.current) return;
      const status = cause instanceof CareError ? cause.status : 0;
      setUnavailable(status === 401 ? "session" : provider && [403, 404].includes(status) ? "access" : null);
      // A failed refresh never blanks what she is reading: keep the last
      // good detail and say it could not be re-checked.
      if (status === 401 || (provider && [403, 404].includes(status))) { setDetail(null); setEvents([]); setApprovedText(null); }
      setError("load");
    } finally { if (current === loadCounter.current) setLoading(false); }
  }, [account, requestId, provider]);
  useEffect(() => {
    const counter = loadCounter;
    const activeRead = readController;
    const initial = window.setTimeout(() => { detailHeading.current?.focus(); void load(); }, 0);
    window.setTimeout(() => setNow(Date.now()), 0); const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    const timer = window.setInterval(() => { setNow(Date.now()); if (!running.current && !document.hidden && poll.current) void load(); }, 30_000);
    function visibility() {
      if (document.hidden && provider) { counter.current++; activeRead.current?.abort(); setDetail(null); setEvents([]); setApprovedText(null); }
      if (!document.hidden && !running.current) void load();
    }
    document.addEventListener("visibilitychange", visibility);
    return () => { counter.current++; activeRead.current?.abort(); window.clearInterval(clock); window.clearTimeout(initial); window.clearInterval(timer); document.removeEventListener("visibilitychange", visibility); };
  }, [load, provider]);
  async function perform(action: Action) {
    if (running.current) return;
    running.current = true; setBusy(true); setError(""); setNotice(null); setPending(action);
    // Discard a read started before this mutation, so it cannot restore stale content.
    loadCounter.current++;
    readController.current?.abort();
    const operation = loadCounter.current;
    try {
      if (action.detail) {
        const value = await careFetch(action.path, bondhonDetailSchema, account, { post: true, body: action.body, key: action.key });
        if (action.path.endsWith("/revoke") && !["stopped", "ended"].includes(stopEvidence(requestId, value.request))) throw new CareError(503);
        if (operation === loadCounter.current && (!provider || !document.hidden)) { setDetail(value); revision.current = value.request.revision; }
        onChanged?.(value.request);
      } else if (provider) {
        const value = await careFetch(action.path, providerRequestSchema, account, { post: true, body: action.body, key: action.key });
        onChanged?.(value);
        // First reply: show it in the thread now, not after a refetch.
        if (action.path.endsWith("/respond") && typeof (action.body as { message?: unknown })?.message === "string") {
          const sent = (action.body as { message: string }).message;
          setDetail(previous => previous ? { ...previous, request: value,
            messages: [...previous.messages, { id: `local-${value.revision}`, sender: "provider" as const, message: sent, sentAt: value.updatedAt, simulated: true }] } : previous);
          revision.current = value.revision;
        } else if (action.path.endsWith("/acknowledge")) {
          setDetail(previous => previous ? { ...previous, request: value } : previous);
          revision.current = value.revision;
        }
      } else {
        const value = await careFetch(action.path, supportRequestSchema, account, { post: true, body: action.body, key: action.key });
        onChanged?.(value);
        // Close/follow-up update this dialog now, not after a reload.
        setDetail(previous => previous ? { ...previous, request: value } : previous);
        revision.current = value.revision;
      }
      setPending(null); setConfirmation(null);
      if (action.path.endsWith("/messages") || action.path.endsWith("/respond")) { setText(""); setApprovedText(null); try { localStorage.removeItem(`bondhon-followup:${account}:${requestId}`); } catch { /* ignore */ } }
      // Every notice states the alert truth from the live server status:
      // the other person sees it in Bondhon, and any phone/text alert
      // depends on their own settings — never an implied instant alert.
      const alertTruth = counterpartAlertTruth(notifyStatus);
      const withAlert = (base: { en: string; bn: string }) =>
        words(`${base.en} ${alertTruth.en}`, `${base.bn} ${alertTruth.bn}`);
      setNotice(withAlert(action.path.endsWith("/revoke") ? words("Sharing stopped. The server confirmed withdrawal of this request’s access.", "শেয়ার বন্ধ হয়েছে। সার্ভার এই অনুরোধের প্রবেশ প্রত্যাহার নিশ্চিত করেছে।")
        : action.path.endsWith("/close") ? words("Request closed. This does not mean a medical concern was resolved.", "অনুরোধ বন্ধ হয়েছে। এর অর্থ চিকিৎসার কোনো সমস্যা সমাধান হয়েছে তা নয়।")
        : action.path.endsWith("/acknowledge") ? words("Acknowledged. The mother now sees “Acknowledged” in Bondhon.", "প্রাপ্তি স্বীকার হয়েছে। মা এখন বন্ধনে “প্রাপ্তি স্বীকার করা হয়েছে” দেখছেন।")
        : action.path.endsWith("/respond") ? words("Reply sent. The mother can read it in Bondhon.", "উত্তর পাঠানো হয়েছে। মা বন্ধনে পড়তে পারবেন।")
        : words("Message sent.", "বার্তা পাঠানো হয়েছে।")));
      if ((!provider || !document.hidden) && operation === loadCounter.current) void load(); // background reconcile; busy clears now
    } catch (cause) {
      if (cause instanceof CareError && cause.status < 500) {
        setPending(null); setDetail(null); setEvents([]); setApprovedText(null); setConfirmation(null); setError("rejected");
      } else { setError("uncertain"); if (provider) setDetail(null); }
    } finally { running.current = false; setBusy(false); window.requestAnimationFrame(() => document.getElementById(`${id}-feedback`)?.focus()); }
  }
  function mutate(action: "acknowledge" | "close" | "revoke") {
    if (!detail) return;
    const path = action === "acknowledge" ? `/api/provider/requests/${requestId}/acknowledge` : `/api/care-requests/${requestId}/${action}`;
    void perform({ path, key: crypto.randomUUID(), detail: action === "revoke",
      ...(action !== "revoke" ? { body: { expectedRevision: detail.request.revision } } : {}) });
  }
  function requestBack() {
    if (text.trim() && !busy && !pending) setCloseAsk(true); else onBack();
  }
  const escapeSeen = useRef(escapeSignal);
  useEffect(() => {
    if (escapeSignal === escapeSeen.current) return;
    escapeSeen.current = escapeSignal;
    requestBack();
    // requestBack reads current text; only the signal should retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escapeSignal]);
  async function loadMoreEvents() {
    if (!eventsCursor || loadingEvents) return;
    setLoadingEvents(true);
    try {
      const page = await careFetch(`/api/care-requests/${requestId}/events?limit=50&cursor=${encodeURIComponent(eventsCursor)}`,
        pageSchema(supportRequestEventSummarySchema), account);
      setEvents(previous => [...previous, ...page.items.filter(item => !previous.some(old => old.id === item.id))]);
      setEventsCursor(page.nextCursor);
      setHistoryUnavailable(false);
    } catch { setHistoryUnavailable(true); }
    finally { setLoadingEvents(false); }
  }
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail || !approved || !text.trim()) return;
    const initialResponse = provider && detail.request.status === "acknowledged" && !detail.messages.some(item => item.sender === "provider");
    void perform({ path: initialResponse ? `/api/provider/requests/${requestId}/respond` : `/api/care-requests/${requestId}/messages`,
      key: crypto.randomUUID(), detail: !initialResponse, body: { expectedRevision: detail.request.revision, message: text.trim() } });
  }
  const r = detail?.request;
  const policy = r?.coordination;
  const requestAccess = r ? accessOf(r, now) : "legacy";
  const state = requestAccess === "ending_soon" ? "active" : requestAccess;
  // One ended record must not poison the whole request: record access is
  // shown per grant below; request access comes from the permission.
  const accessState = state;
  const active = !!r && r.status !== "closed" && accessState === "active";
  const access = r?.status === "closed" ? "closed" : accessState === "active" ? requestAccess : accessState;
  useEffect(() => { poll.current = !r || (r.status !== "closed" && (isOpenAccess(access) || access === "unknown" || access === "scheduled")); });
  const step = nextStep(r?.status ?? "submitted", access);
  const left = policy ? msLeft(policy.expiresAt, now) : 0;
  const soon = access === "ending_soon";
  const timeline = detail ? auditTimeline(detail.audit, r?.createdAt) : [];
  const opens = detail ? providerOpens(detail.audit) : { count: 0, lastAt: null, atLeast: false };
  const receiverId = r && "recipientUserId" in r ? r.recipientUserId : "";
  // Purpose root cause: the chosen purpose can live on the consent
  // grant(s) while the request DTO's own purpose is absent/blank
  // (provider DTO purpose is optional). Read both, never show blank
  // when a purpose was chosen. System titles render in her language;
  // her own words stay exact (callback number kept in detail only).
  const purposeRaw = r && "purpose" in r && r.purpose?.trim() ? r.purpose
    : detail?.grants.find(grant => grant.purpose?.trim())?.purpose ?? "";
  const purposeText = purposeRaw ? translateSystemTitle(purposeRaw, language) : "";
  // One exact field list for receipt "Items" and "Who can see what":
  // the two surfaces can never name different fields again.
  const grantsText = detail?.grants.length
    ? detail.grants.map(g => `${t(recordNames[g.record.type])}: ${g.record.fields.map(f => t(fieldNames[f] ?? words(f, f))).join(", ")}`).join("; ")
    : "";
  const person = recipientName || (loading || !detail
    ? t(words("Loading name…", "নাম আনা হচ্ছে…"))
    : t(words("Recipient (name could not be loaded)", "প্রাপক (নাম আনা যায়নি)")));
  const nodes = !provider && r && active ? ringNodes([{ id: r.id, status: r.status, recipientUserId: receiverId, createdAt: r.createdAt, coordination: policy }], { [receiverId]: recipientName }, now) : [];
  function printReceipt() {
    if (!receipt.current) return;
    printCleanup.current?.();
    const isolated = document.createElement("div");
    isolated.className = styles.printRoot;
    isolated.dataset.bondhonPrintRoot = "true";
    isolated.lang = language;
    isolated.appendChild(receipt.current.cloneNode(true));
    isolated.querySelectorAll("button").forEach(button => button.remove());
    document.body.appendChild(isolated);
    document.body.dataset.print = "receipt";
    const cleanup = () => {
      isolated.remove(); delete document.body.dataset.print;
      window.removeEventListener("afterprint", cleanup);
      printCleanup.current = null;
    };
    printCleanup.current = cleanup;
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch { cleanup(); }
  }
  function shareAgain() {
    if (!r || !policy || !("recipientUserId" in r)) return;
    onShareAgain?.({ shareAgain: true, recipient: r.recipientUserId, purpose: purposeRaw || r.purpose, method: r.method, hours: closestHours(Date.parse(policy.expiresAt) - Date.parse(policy.approvedAt)),
      allowReplies: policy.allowReplies, needs: [...policy.accommodations], message: r.message,
      selection: Object.fromEntries([...(detail?.grants ?? []).reduce((map, grant) => {
        const key = `${grant.record.type}/${grant.record.id}`;
        map.set(key, [...new Set([...(map.get(key) ?? []), ...grant.record.fields])]);
        return map;
      }, new Map<string, string[]>())]) });
  }
  const canWrite = active && policy?.allowReplies && (!provider || r?.status === "acknowledged" || r?.status === "responded");
  const feedback = <>
    {loading && !detail && <p role="status">{t(words("Checking current access…", "বর্তমান অনুমতি যাচাই হচ্ছে…"))}</p>}
    {!provider && r && <p className={styles.meta}><strong>{t(words("Request reference", "অনুরোধের রেফারেন্স"))}</strong>: <span className={styles.requestId}>{shortRequestRef(r.id)}</span></p>}
    {notice && <p id={`${id}-feedback`} tabIndex={-1} role="status" className={styles.notice}>{t(notice)}</p>}
    {error && !unavailable && <div id={`${id}-feedback`} tabIndex={-1} role="alert" className={styles.error}>{t(error === "uncertain" ? words("Action unconfirmed. Retry the same action with its preserved retry key.", "কাজটি নিশ্চিত হয়নি। একই চাবি দিয়ে একই কাজ আবার চেষ্টা করুন।") : error === "rejected" ? words("This action was rejected or the request changed. Refresh and review before continuing.", "কাজটি গ্রহণ করা হয়নি অথবা অনুরোধ বদলেছে। আবার এনে পর্যালোচনা করুন।") : words("Current access could not be verified. The request may have expired, been revoked or closed, or the connection may be unavailable.", "বর্তমান অনুমতি নিশ্চিত হয়নি। মেয়াদ শেষ, অনুমতি প্রত্যাহার, অনুরোধ বন্ধ অথবা সংযোগ বিচ্ছিন্ন হতে পারে।"))}</div>}
    {unavailable && <div role="status" className={styles.accessEnded}>
      <h3>{t(unavailable === "session" ? words("Please sign in again", "আবার সাইন ইন করুন") : words("Access ended or unavailable", "প্রবেশ শেষ বা পাওয়া যাচ্ছে না"))}</h3>
      <p>{t(unavailable === "session" ? words("Your session could not be confirmed. Private request information is hidden. Sign in again, then refresh.", "আপনার সেশন নিশ্চিত করা যায়নি। ব্যক্তিগত তথ্য লুকানো আছে। সাইন ইন করে আবার আনুন।") : words("This provider account cannot open this request. The mother may have stopped sharing, the permission may have ended, or the request may no longer be available. No mother information is displayed.", "এই সেবাদাতা অ্যাকাউন্ট অনুরোধটি খুলতে পারছে না। মা শেয়ার বন্ধ করে থাকতে পারেন, অনুমতির সময় শেষ হতে পারে, অথবা অনুরোধটি আর উপলব্ধ নেই। মায়ের কোনো তথ্য দেখানো হচ্ছে না।"))}</p>
    </div>}
    {pending && !busy && <button type="button" className="pro-btn pro-btn-primary" onClick={() => void perform(pending)}>{t(words("Retry the same action", "একই কাজ আবার চেষ্টা করুন"))}</button>}
    {provider && r && !active && <p role="status" className={styles.notice}>{t(words("Access ended or is not confirmed. Request text and shared fields are hidden. Refresh to verify access.", "বর্তমান অনুমতি আর কার্যকর নেই। অনুরোধের লেখা ও শেয়ার করা তথ্য লুকানো হয়েছে। প্রবেশাধিকার যাচাই করতে রিফ্রেশ করুন।"))}</p>}
  </>;
  const messagesSection = r && detail ? <section id={`${id}-messages`} className={`${styles.panel} ${styles.anchor}`} aria-labelledby={`${id}-messages-title`}>
        <h3 id={`${id}-messages-title`}>{t(words("Messages about this request", "এই অনুরোধের বার্তা"))}</h3>
        <p>{t(words("All provider messages are demo data (synthetic). A new purpose, recipient or record category needs a new reviewed request.", "সেবাদাতার সব বার্তা ডেমো। নতুন উদ্দেশ্য, প্রাপক বা ধরনের তথ্যের জন্য নতুন পর্যালোচিত অনুরোধ দরকার।"))}</p>
        {!detail.messages.length && <p>{t(words("No replies recorded.", "কোনো উত্তর লিপিবদ্ধ হয়নি।"))}</p>}
        <ol className={styles.list}>{detail.messages.map(item => <li className={styles.message} key={item.id}>
      <strong>{item.sender === "mother" ? t(words("Mother", "মা")) : recipientName || t(words("Provider", "সেবাদাতা"))}</strong>
      <p className={styles.meta}>{formatWhen(item.sentAt, language, now)}</p>
      <p>{item.message}</p>
      </li>)}</ol>
        {!canWrite && <p className={styles.notice}>{t(!active ? words("Messages are unavailable because current access is not active.", "বর্তমান প্রবেশ চালু না থাকায় বার্তা পাঠানো যাবে না।") : !policy?.allowReplies ? words("Replies were not authorized for this request. A new reviewed request is needed to allow messages.", "এই অনুরোধে উত্তরের অনুমতি দেওয়া হয়নি। বার্তার জন্য নতুন পর্যালোচিত অনুরোধ দরকার।") : words("Acknowledge the demo request before replying.", "উত্তরের আগে ডেমো অনুরোধ গ্রহণ করুন।"))}</p>}
        {canWrite && <form onSubmit={send} className={styles.choices}>
          <label className={styles.field}>
      <span>{t(words("Follow-up message", "পরবর্তী বার্তা"))} <span className={styles.meta}>{digits(text.length, language)}/{digits(2000, language)}</span></span>
      <textarea className="pro-input" rows={3} value={text} maxLength={2000} disabled={busy || !!pending}
        onPaste={event => { if (text.length + event.clipboardData.getData("text").length > 2000) setCutNote(t(words("That was longer than 2,000 characters, so the end was not added. Shorten it and check.", "লেখাটি ২,০০০ অক্ষরের বেশি ছিল, তাই শেষের অংশ যোগ হয়নি। ছোট করে দেখে নিন।"))); }}
        onChange={event => { setText(event.target.value); try { if (event.target.value.trim()) localStorage.setItem(`bondhon-followup:${account}:${requestId}`, event.target.value); else localStorage.removeItem(`bondhon-followup:${account}:${requestId}`); } catch { /* ignore */ } }} placeholder={t(words("Write your follow-up…", "পরবর্তী বার্তা লিখুন…"))} />
      </label>
      {text.length >= 2000 && <p role="status" className={styles.meta}>{t(words("You reached 2,000 characters. More writing will not be added.", "২,০০০ অক্ষর হয়ে গেছে। এর বেশি লেখা যোগ হবে না।"))}</p>}
      {cutNote && <p role="alert" className={styles.error}>{cutNote}</p>}
      {text.length > 0 && !text.trim() && <p role="status" className={styles.meta}>{t(words("Write some words — spaces alone cannot be sent.", "কিছু শব্দ লিখুন — শুধু ফাঁকা জায়গা পাঠানো যায় না।"))}</p>}
          <label className={styles.check}>
      <input type="checkbox" checked={approved} disabled={busy || !!pending} onChange={event => setApprovedText(event.target.checked ? text : null)} />
      <span>{t(words("I reviewed this exact message. It stays within the approved purpose and information scope. If you change the words after ticking, review and tick again.", "এই নির্দিষ্ট বার্তাটি পর্যালোচনা করেছি। এটি অনুমোদিত উদ্দেশ্য ও তথ্যের সীমার মধ্যে আছে। টিক দেওয়ার পর লেখা বদলালে আবার পর্যালোচনা করে টিক দিন।"))}</span>
      </label>
          <button className="pro-btn pro-btn-primary" disabled={busy || !!pending || !approved || !text.trim()}>{t(words("Send reviewed message", "পর্যালোচিত বার্তা পাঠান"))}</button>
          {!busy && !pending && (!text.trim() || !approved) && <p className={styles.meta}>{t(!text.trim() ? words("Write your message first.", "আগে বার্তা লিখুন।") : tickStale ? words("You changed the message after ticking. Review the final words and tick again to send.", "টিক দেওয়ার পর বার্তা বদলেছেন। শেষ লেখাটি পর্যালোচনা করে আবার টিক দিন।") : words("Tick the review box above to send.", "পাঠাতে ওপরের পর্যালোচনার ঘরে টিক দিন।"))}</p>}
          {(busy || pending) && <p className={styles.meta} role="status">{t(busy ? words("Sending… buttons pause until the server confirms.", "পাঠানো হচ্ছে… সার্ভার নিশ্চিত না করা পর্যন্ত বোতাম থেমে থাকবে।") : words("The last action is unconfirmed. Retry it above before sending anything else.", "শেষ কাজটি নিশ্চিত হয়নি। অন্য কিছু পাঠানোর আগে ওপরে আবার চেষ্টা করুন।"))}</p>}
        </form>}
      </section> : null;
  const loadOlderButton = eventsCursor ? <p><button type="button" className="pro-btn pro-btn-secondary" disabled={loadingEvents} onClick={() => void loadMoreEvents()}>{t(loadingEvents ? words("Loading older history…", "আগের ইতিহাস আনা হচ্ছে…") : words("Load older history", "আগের ইতিহাস দেখুন"))}</button>
    <span className={styles.meta}> {t(words("Older events may fill in missing stage times above.", "আগের ঘটনা ওপরের বাদ পড়া ধাপের সময় পূরণ করতে পারে।"))}</span></p> : null;
  const historySection = r && detail ? <section id={`${id}-history`} className={`${styles.panel} ${styles.anchor}`} aria-labelledby={`${id}-history-title`}>
        <h3 id={`${id}-history-title`}>{t(words("History", "ইতিহাস"))}</h3>
        {opens.count > 0 && <p><strong>{t(words(`A provider account opened this request on ${opens.atLeast ? "at least " : ""}${opens.count} ${opens.count === 1 ? "occasion" : "occasions"}.`, `একটি সেবাদাতা অ্যাকাউন্ট অনুরোধটি ${opens.atLeast ? "অন্তত " : ""}${digits(opens.count, "bn")} বার খুলেছে।`))}</strong> {opens.lastAt && <>{t(words("Last:", "শেষবার:"))} {formatWhen(opens.lastAt, language, now)}</>}</p>}
        {detail.audit.length >= 100 && <p className={styles.notice}>{t(words("Only the latest 100 recorded actions were returned. Older actions may be missing from this view.", "শুধু সর্বশেষ ১০০টি কাজ পাওয়া গেছে। আরও আগের কাজ এই অংশে নাও থাকতে পারে।"))}</p>}
        <ol className={styles.timeline}>{timeline.map(entry => <li key={entry.key}>
          <span aria-hidden="true" className={styles.dot}>{entry.who === "you" ? "•" : entry.who === "provider" ? "◦" : "·"}</span>
          <span><strong>{t(entry.text)}</strong><br /><time className={styles.meta} dateTime={entry.at}>{formatWhen(entry.at, language, now)}</time></span>
        </li>)}</ol>
        <p className={styles.meta}>{t(words("Recorded by the server. “Opened” means a provider account fetched the request, not that a person read it. Automatic refreshes within a few minutes count as one opening. Your own page refreshes are not listed.", "সার্ভার লিপিবদ্ধ করেছে। “খুলেছে” মানে একটি সেবাদাতা অ্যাকাউন্ট অনুরোধটি এনেছে, কেউ পড়েছেন তা নয়। কয়েক মিনিটের মধ্যে স্বয়ংক্রিয় আনা একবার খোলা হিসেবে গোনা হয়। আপনার নিজের পাতা নতুন করে আনা দেখানো হয় না।"))}</p>
        {r.status === "closed" && <p className={styles.meta}>{t(words("This request is closed, so it stays in this history list with its receipt and who-opened-it record. Closed requests cannot be deleted here; access has already ended.", "অনুরোধ বন্ধ, তাই রসিদ ও কে খুলেছিলেন তার রেকর্ডসহ এটি ইতিহাসের তালিকায় থাকে। বন্ধ অনুরোধ এখান থেকে মোছা যায় না; প্রবেশ ইতিমধ্যে শেষ।"))}</p>}
        {loadOlderButton}
      </section> : null;
  const recordsText = detail ? (detail.grants.length
    ? t(words(`${detail.grants.reduce((sum, grant) => sum + grant.record.fields.length, 0)} ${detail.grants.reduce((sum, grant) => sum + grant.record.fields.length, 0) === 1 ? "item" : "items"} from ${detail.grants.length} ${detail.grants.length === 1 ? "record" : "records"}`, `${digits(detail.grants.length, "bn")}টি রেকর্ড থেকে ${digits(detail.grants.reduce((sum, grant) => sum + grant.record.fields.length, 0), "bn")}টি তথ্য`))
    : t(words("Message only", "শুধু বার্তা"))) : "";
  const receiptSection = r && detail && policy ? <section ref={receipt} className={`${styles.receipt}`} aria-labelledby={`${id}-receipt`}>
        <h3 id={`${id}-receipt`}>{t(words("Sharing receipt", "শেয়ারের রসিদ"))}</h3>
        <dl>
          <div><dt>{t(words("Shared with", "যাঁর সঙ্গে"))}</dt><dd>{person}</dd></div>
          <div><dt>{t(words("Request reference", "অনুরোধের রেফারেন্স"))}</dt><dd>{shortRequestRef(r.id)}</dd></div>
          <div><dt>{t(words("Purpose", "উদ্দেশ্য"))}</dt><dd>{purposeText || t(words("No purpose was written — see your message.", "কোনো উদ্দেশ্য লেখা হয়নি — আপনার বার্তা দেখুন।"))}</dd></div>
          <div><dt>{t(words("Items", "তথ্য"))}</dt><dd>{detail.grants.length ? `${recordsText} — ${grantsText}` : t(words("Message and purpose only", "শুধু বার্তা ও উদ্দেশ্য"))}</dd></div>
          <div><dt>{t(words("Answer by", "উত্তরের উপায়"))}</dt><dd>{t(methodWords[r.method])}</dd></div>
          <div><dt>{t(words("Asked for", "চাওয়া সুবিধা"))}</dt><dd>{policy.accommodations.length ? policy.accommodations.map(key => t(accommodations[key])).join(", ") : t(words("Nothing extra", "বাড়তি কিছু নয়"))}</dd></div>
          <div><dt>{t(words("Shared for", "শেয়ারের মেয়াদ"))}</dt><dd>{durationLabel(Date.parse(policy.expiresAt) - Date.parse(policy.approvedAt), language)}</dd></div>
          <div><dt>{t(words("They can", "তিনি পারবেন"))}</dt><dd>{t(replyPermissionWords(r.method, policy.allowReplies))}</dd></div>
          <div><dt>{t(words("Approved", "অনুমোদন"))}</dt><dd>{formatWhen(policy.approvedAt, language, now)}</dd></div>
          <div><dt>{t(policy.revokedAt ? words("Stopped", "বন্ধ করা হয়েছে") : words("Ends", "শেষ"))}</dt><dd>{formatWhen(policy.revokedAt ?? policy.expiresAt, language, now)}</dd></div>
          <div><dt>{t(words("Receipt version", "রসিদের সংস্করণ"))}</dt><dd>{digits(policy.version, language)}</dd></div>
        </dl>
        <p className={styles.meta}>{t(words("Demo record. This is not a legal consent form.", "ডেমো রেকর্ড। এটি আইনি সম্মতিপত্র নয়।"))}</p>
        <div className={styles.rowActions}>
          <ReadAloudButton uiLanguage={language} text={[t(words("Sharing receipt. Demo record.", "শেয়ারের রসিদ। ডেমো রেকর্ড।")), person, purposeText, r.message,
            ...detail.grants.map(grant => `${t(recordNames[grant.record.type])}: ${grant.record.fields.map(field => t(fieldNames[field] ?? words(field, field))).join(", ")}`),
            `${t(words("Answer by", "উত্তরের উপায়"))}: ${t(methodWords[r.method])}`,
            `${t(words("Asked for", "চাওয়া সুবিধা"))}: ${policy.accommodations.length ? policy.accommodations.map(key => t(accommodations[key])).join(", ") : t(words("Nothing extra", "বাড়তি কিছু নয়"))}`,
            t(replyPermissionWords(r.method, policy.allowReplies)),
            t(words("Approved", "অনুমোদন")), formatWhen(policy.approvedAt, language, now), t(policy.revokedAt ? words("Stopped", "বন্ধ") : words("Ends", "শেষ")), formatWhen(policy.revokedAt ?? policy.expiresAt, language, now)].join(". ")} language={policy.language} label={t(words("Read it aloud", "পড়ে শোনান"))} />
        </div>
      </section> : null;
  // Mother view: prototype "Request · who" sheet. Main column (title, status, track, reply, receipt, actions) beside "Who can see what".
  const lastReply = detail ? [...detail.messages].reverse().find(item => item.sender === "provider") : undefined;
  const auditAt = (action: string) => detail?.audit.find(item => item.action === action)?.occurredAt;
  const stageFallbacks = r ? {
    ...(auditAt("request.delivered") ? { delivered: auditAt("request.delivered") } : {}),
    ...(auditAt("request.acknowledged") ? { acknowledged: auditAt("request.acknowledged") } : {}),
    ...(lastReply ? { responded: lastReply.sentAt } : auditAt("request.responded") ? { responded: auditAt("request.responded") } : {}),
    ...(auditAt("request.closed") ? { closed: auditAt("request.closed") } : {}),
  } : undefined;
  const stopped = !!r && (r.status === "closed" || state === "revoked" || state === "expired");
  const canStop = !!r && r.status !== "closed" && state !== "revoked" && state !== "expired";
  // Shared by mother sheet and provider pane: Back with an unsent
  // follow-up must ask in both, never silently do nothing.
  const closeAskBox = closeAsk ? <div ref={closeAskRef} tabIndex={-1} className={styles.dangerPanel} role="alertdialog"
      aria-label={t(words("Close without sending your follow-up?", "পরবর্তী বার্তা না পাঠিয়ে বন্ধ করবেন?"))}
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setCloseAsk(false); } }}>
      <p><strong>{t(words("Your follow-up is not sent yet.", "আপনার পরবর্তী বার্তা এখনও পাঠানো হয়নি।"))}</strong> {t(words("Keep writing, or throw this draft away and close.", "লেখা চালিয়ে যান, অথবা এই খসড়া বাদ দিয়ে বন্ধ করুন।"))}</p>
      <div className={styles.actions}>
        <button type="button" className="pro-btn pro-btn-primary" onClick={() => setCloseAsk(false)}>{t(words("Keep writing", "লেখা চালিয়ে যান"))}</button>
        <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} onClick={() => { setText(""); setApprovedText(null); setCloseAsk(false); try { localStorage.removeItem(`bondhon-followup:${account}:${requestId}`); } catch { /* ignore */ } onBack(); }}>{t(words("Throw away and close", "বাদ দিয়ে বন্ধ করুন"))}</button>
      </div>
    </div> : null;
  const motherView = <section className={`${styles.workspace} ${styles.detailPane} ${styles.dt}`} aria-labelledby={`${id}-title`}>
    <div className={styles.wzHead}>
      <span className={styles.meta}>{t(words("Request", "অনুরোধ"))} · {person}</span>
      <span className={styles.dtHeadActions}>
        <button type="button" className={styles.textLink} disabled={busy || loading} onClick={() => void load()}><RefreshCw size={16} aria-hidden="true" /> {t(loading ? words("Checking…", "যাচাই হচ্ছে…") : words("Refresh", "আবার দেখুন"))}</button>
        <button type="button" className="pro-btn pro-btn-secondary" disabled={busy || !!pending} onClick={requestBack}>{t(words("Close", "বন্ধ করুন"))}</button>
      </span>
    </div>
    {feedback}
    {closeAskBox}
    <div className={styles.dtGrid}>
      <div className={styles.dtMain}>
        <h2 ref={detailHeading} tabIndex={-1} id={`${id}-title`} className={styles.q1}>{purposeText || t(words("Request and permissions", "অনুরোধ ও অনুমতি"))}</h2>
        {r && <p className={styles.dtStatus}>{t(step.meaning)} <strong>{t(words("Next:", "এরপর:"))}</strong> {t(step.next)}</p>}
        {r && detail && <>
          <div id={`${id}-progress`} className={`${styles.anchor} ${styles.dtTrack}`}><BondhonRequestTracker request={r} now={now} events={events} historyUnavailable={historyUnavailable} fallbackTimes={stageFallbacks} />{loadOlderButton}</div>
          {lastReply && <div className={styles.noteBox}><MessageSquare size={22} aria-hidden="true" /><span><strong>{t(words(`Reply from ${person}`, `${person}-এর উত্তর`))}</strong> · <span className={styles.meta}>{formatWhen(lastReply.sentAt, language, now)}</span><br />{lastReply.message}</span></div>}
          <details className={styles.softDetails}>
            <summary>{t(words("Your message", "আপনার বার্তা"))}</summary>
            <p className="whitespace-pre-wrap">{r.message}</p>
            <ReadAloudButton uiLanguage={language} text={r.message} language={policy?.language ?? language} label={t(words("Read request aloud", "অনুরোধ পড়ে শোনান"))} />
          </details>
          {receiptSection}
          <div className={styles.wzFoot}>
            {canWrite && <button type="button" className="pro-btn pro-btn-secondary" onClick={() => { setText(previous => previous.trim() ? previous : t(words("Correction to my earlier message: ", "আমার আগের বার্তার সংশোধন: "))); document.getElementById(`${id}-messages`)?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }}>{t(words("Send a correction", "সংশোধন পাঠান"))}</button>}
            {canStop && <button type="button" className={`pro-btn ${styles.dangerBtn}`} disabled={busy || !!pending} onClick={() => setConfirmation("revoke")}>{t(words(`Stop sharing with ${person}`, `${person}-এর সঙ্গে শেয়ার বন্ধ করুন`))}</button>}
            {r.status !== "closed" && <button type="button" className="pro-btn pro-btn-secondary" disabled={busy || !!pending} onClick={() => setConfirmation("close")}>{t(words("Close this request", "এই অনুরোধ বন্ধ করুন"))}</button>}
            {canStop && r.status !== "closed" && <p className={styles.meta}>{t(policy
              ? words("Stop sharing ends their access but keeps this request and its history. Closing ends the whole request. Neither takes back what was already seen.", "শেয়ার বন্ধ করলে তাঁর প্রবেশ শেষ হয়, কিন্তু অনুরোধ ও ইতিহাস থাকে। অনুরোধ বন্ধ করলে পুরো অনুরোধটাই শেষ হয়। কোনোটিতেই আগে দেখা তথ্য ফেরত আসে না।")
              : words("This older request has no separate permission receipt, so stopping sharing also closes the request. What was already seen cannot be taken back.", "এই পুরোনো অনুরোধে আলাদা অনুমতির রসিদ নেই, তাই শেয়ার বন্ধ করলে অনুরোধটিও বন্ধ হয়ে যাবে। আগে দেখা তথ্য ফেরত আসে না।"))}</p>}
            {(busy || pending) && <p className={styles.meta} role="status">{t(busy ? words("Working… these buttons pause until the server confirms.", "কাজ হচ্ছে… সার্ভার নিশ্চিত না করা পর্যন্ত এই বোতামগুলো থেমে থাকবে।") : words("The last action is unconfirmed. Retry it above before doing anything else here.", "শেষ কাজটি নিশ্চিত হয়নি। এখানে অন্য কিছু করার আগে ওপরে আবার চেষ্টা করুন।"))}</p>}
            {stopped && policy && onShareAgain && !pending && !busy && <button type="button" className="pro-btn pro-btn-primary" onClick={shareAgain}><RefreshCw size={18} aria-hidden="true" /> {t(words("Share again", "আবার শেয়ার করুন"))}</button>}
            {r.status === "closed" && <p className={styles.meta}>{t(words("Closed requests stay in your history and cannot be deleted here — the sharing receipt and who-opened-it record are kept so you can always check what was shared. Access has already ended.", "বন্ধ অনুরোধ আপনার ইতিহাসে থাকে এবং এখান থেকে মোছা যায় না — শেয়ারের রসিদ ও কে খুলেছিলেন তার রেকর্ড রাখা হয়, যাতে আপনি সবসময় যাচাই করতে পারেন কী শেয়ার হয়েছিল। প্রবেশ ইতিমধ্যে শেষ হয়েছে।"))}</p>}
            {policy && <button type="button" className="pro-btn pro-btn-secondary" onClick={printReceipt}><Printer size={18} aria-hidden="true" /> {t(words("Print receipt", "রসিদ প্রিন্ট করুন"))}</button>}
          </div>
          {confirmation && <RevokeDialog action={confirmation} busy={busy} details={[{ title: `${person} — ${listTitle(purposeRaw, language)}`,
              meta: `${redactPhoneLike(r.message.length > 90 ? `${r.message.slice(0, 90)}…` : r.message, language)}${policy?.revokedAt ? ` · ${t(words("Sharing stopped", "শেয়ার বন্ধ হয়েছে"))} ${formatWhen(policy.revokedAt, language, now)}` : policy ? ` · ${t(words("Shared until", "শেয়ার চলবে"))} ${formatWhen(policy.expiresAt, language, now)}` : ""}` }]}
              onConfirm={() => mutate(confirmation)} onCancel={() => setConfirmation(null)} />}
          {messagesSection}
          {detail.grants.length > 0 && <details className={styles.softDetails}>
            <summary>{t(words(`Exact record permissions (${recordsText})`, `রেকর্ডের নির্দিষ্ট অনুমতি (${recordsText})`))}</summary>
            <ul className={styles.list}>{detail.grants.map(grant => <li className={styles.record} key={grant.id}>{t(recordNames[grant.record.type])} · {grant.record.fields.map(field => t(fieldNames[field] ?? words(field, field))).join(" · ")}
              <p>{t(words("Starts", "শুরু"))} <time dateTime={grant.startsAt}>{formatWhen(grant.startsAt, language, now)}</time> · {t(words("Ends", "শেষ"))} <time dateTime={grant.expiresAt}>{formatWhen(grant.expiresAt, language, now)}</time></p>
              <p>{t(grant.revokedAt ? words("Revoked", "প্রত্যাহার হয়েছে") : Date.parse(grant.expiresAt) <= now ? words("Expired", "মেয়াদ শেষ") : Date.parse(grant.startsAt) > now ? words("Not started", "এখনো শুরু হয়নি") : active ? words("Active for this request", "এই অনুরোধে কার্যকর") : words("No current request access", "এই অনুরোধে বর্তমান প্রবেশাধিকার নেই"))}</p>
            </li>)}</ul>
          </details>}
          {historySection}
        </>}
      </div>
      {r && detail && <aside id={`${id}-sharing`} className={`${styles.dtAside} ${styles.anchor}`} aria-labelledby={`${id}-who`}>
        <h3 id={`${id}-who`}>{t(words("Who can see what", "কে কী দেখতে পারেন"))}</h3>
        <dl>
          <div><dt>{t(words("Person", "ব্যক্তি"))}</dt><dd>{person}</dd></div>
          <div><dt>{t(words("Records", "রেকর্ড"))}</dt><dd>{detail.grants.length ? grantsText : recordsText}</dd></div>
          <div><dt>{t(words("Time left", "বাকি সময়"))}</dt><dd>{policy && (access === "active" || soon) ? formatLeft(left, language) : t(accessWords[access])}</dd></div>
          <div><dt>{t(words("Status", "অবস্থা"))}</dt><dd>{t(isOpenAccess(access) ? statusNames[r.status] : accessWords[access])}</dd></div>
        </dl>
        {policy && (access === "active" || soon) && <div aria-hidden="true" className={`${styles.bar} ${soon ? styles.barSoon : ""}`}><span style={{ width: `${Math.round(fractionLeft(policy, now) * 100)}%` }} /></div>}
        {policy && <p className={styles.dtAsideNote}>{access === "scheduled" && <>{t(words("Starts", "শুরু"))} {formatWhen(policy.approvedAt, language, now)} · </>}{t(words("Ends", "শেষ"))} {formatWhen(policy.revokedAt ?? policy.expiresAt, language, now)} · {t(words("Bangladesh time", "বাংলাদেশ সময়"))} · {t(words("Shared for", "শেয়ারের মেয়াদ"))} {durationLabel(Date.parse(policy.expiresAt) - Date.parse(policy.approvedAt), language)}</p>}
        <p className={styles.dtAsideNote}>{t(words("History keeps the last 100 events.", "ইতিহাসে শেষ ১০০টি ঘটনা থাকে।"))}</p>
      </aside>}
    </div>
  </section>;
  if (!provider) return motherView;
  return <section className={`${styles.workspace} ${styles.detailPane} ${provider ? "jr-role-prototype" : ""}`} aria-labelledby={`${id}-title`} lang={language}>
    <div className={styles.actions}>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={busy || !!pending} onClick={requestBack}>{t(words("Back to requests", "অনুরোধের তালিকায় ফিরুন"))}</button>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => void load()}>{t(words("Refresh current access", "বর্তমান অনুমতি আবার দেখুন"))}</button>
      </div>
    <h2 ref={detailHeading} tabIndex={-1} id={`${id}-title`} className="text-2xl font-semibold">{t(words("Request and permissions", "অনুরোধ ও অনুমতি"))}</h2>
    {feedback}
    {closeAskBox}
    {provider && r && detail && !active && <section className={styles.panel} aria-labelledby={`${id}-ended`}>
      <h3 id={`${id}-ended`}>{t(accessWords[access])}</h3>
      <p>{t(state === "legacy" ? words("This is an older request with no sharing receipt, so its content cannot be shown or answered here. The mother needs to send a new reviewed request; nothing you do here can open it.", "এটি পুরোনো অনুরোধ, এতে সম্মতির রসিদ নেই, তাই এর বিষয়বস্তু এখানে দেখা বা উত্তর দেওয়া যায় না। মাকে পর্যালোচনা করে নতুন অনুরোধ পাঠাতে হবে; এখানে কিছু করেই এটি খোলা যাবে না।")
        : access === "scheduled" ? words(`Sharing has not started yet. It starts ${policy ? formatWhen(policy.approvedAt, language, now) : ""} (Bangladesh time); the request content stays hidden until then.`, `শেয়ার এখনও শুরু হয়নি। শুরু হবে ${policy ? formatWhen(policy.approvedAt, language, now) : ""} (বাংলাদেশ সময়); ততক্ষণ অনুরোধের বিষয়বস্তু লুকানো থাকবে।`)
        : access === "unknown" ? words("Current access could not be confirmed from the permission times, so the content stays hidden. Refresh to check again; do not assume the mother withdrew it.", "অনুমতির সময় থেকে বর্তমান প্রবেশ নিশ্চিত করা যায়নি, তাই বিষয়বস্তু লুকানো আছে। আবার যাচাই করতে রিফ্রেশ করুন; মা প্রত্যাহার করেছেন ধরে নেবেন না।")
        : r.status === "closed" ? words("This request is closed. It stays in the mother's history with its receipt; there is nothing more to do here.", "এই অনুরোধ বন্ধ। রসিদসহ এটি মায়ের ইতিহাসে থাকে; এখানে আর কিছু করার নেই।")
        : words("Access to this request has ended — the mother stopped sharing or the permission time ran out. The content is hidden again; she can share again with a new request if she still needs help.", "এই অনুরোধের প্রবেশ শেষ — মা শেয়ার বন্ধ করেছেন অথবা অনুমতির সময় ফুরিয়েছে। বিষয়বস্তু আবার লুকানো; দরকার হলে তিনি নতুন অনুরোধে আবার শেয়ার করতে পারেন।"))}</p>
      <div className={styles.actions}>
        <button type="button" className="pro-btn pro-btn-primary" disabled={busy || !!pending} onClick={requestBack}>{t(words("Back to requests", "অনুরোধের তালিকায় ফিরুন"))}</button>
        <button type="button" className="pro-btn pro-btn-secondary" disabled={busy || loading} onClick={() => void load()}>{t(loading ? words("Checking…", "যাচাই হচ্ছে…") : words("Refresh current access", "বর্তমান অনুমতি আবার দেখুন"))}</button>
      </div>
    </section>}
    {r && detail && (!provider || active) && <>
      {!provider && policy && <section className={styles.summary} aria-labelledby={`${id}-summary`}>
        <h3 id={`${id}-summary`} className={styles.statusWord}>{t(isOpenAccess(access) ? statusNames[r.status] : accessWords[access])}</h3>
        <p>{t(step.meaning)}</p>
        <p><strong>{t(words("Next:", "এরপর:"))}</strong> {t(step.next)}</p>
        {(access === "active" || soon) && <>
          <div aria-hidden="true" className={`${styles.meter} ${soon ? styles.meterSoon : ""}`}><span style={{ width: `${Math.round(fractionLeft(policy, now) * 100)}%` }} /></div>
          <p>{soon ? <TriangleAlert size={18} aria-hidden="true" /> : <Clock size={18} aria-hidden="true" />} <strong>{formatLeft(left, language)}</strong> · {formatWhen(policy.expiresAt, language, now)} · {t(words("Bangladesh time", "বাংলাদেশ সময়"))}</p>
        </>}
        <button type="button" className="pro-btn pro-btn-secondary justify-self-start" disabled={busy || loading} onClick={() => void load()}><RefreshCw size={18} aria-hidden="true" /> {t(words("Refresh", "আবার দেখুন"))}</button>
      </section>}
      {provider && policy && <div className={styles.supporterMeta} role="status">
        <p><strong>{t(words("Permission", "অনুমতি"))} · {formatLeft(left, language)}</strong></p>
        <p>{t(replyPermissionWords(r.method, policy.allowReplies))}</p>
      </div>}
      {provider && (r.method === "aac" || !!policy?.accommodations.length) && <section className={styles.supporterNotice} aria-labelledby={`${id}-needs`}>
        <h3 id={`${id}-needs`}>{t(words("Access requests from the mother", "মায়ের সুবিধার অনুরোধ"))}</h3>
        {!!policy?.accommodations.length && <ul className={styles.chips}>{policy.accommodations.map(key => <li key={key} className={styles.chip}>{t(accommodations[key])}</li>)}</ul>}
        {r.method === "aac" && <p>{t(words("The mother chose the talking board for this request. Reply in short, plain sentences.", "মা এই অনুরোধের জন্য কথা বলার বোর্ড বেছে নিয়েছেন। ছোট ও সহজ বাক্যে উত্তর দিন।"))}</p>}
        <p className={styles.meta}>{t(words("These are requests. Confirm separately whether you can meet them.", "এগুলো অনুরোধ। পূরণ করা সম্ভব কি না আলাদাভাবে নিশ্চিত করুন।"))}</p>
      </section>}
      {!provider && <nav className={styles.jump} aria-label={t(words("On this page", "এই পাতায়"))}>
        <a href={`#${id}-progress`}>{t(words("Progress", "অগ্রগতি"))}</a><a href={`#${id}-sharing`}>{t(words("Sharing", "শেয়ার"))}</a>
        <a href={`#${id}-messages`}>{t(words("Messages", "বার্তা"))}</a><a href={`#${id}-history`}>{t(words("History", "ইতিহাস"))}</a>
      </nav>}
      <div className={styles.providerRequestLayout}>
      <div className={styles.workspace}>
      <div id={`${id}-progress`} className={styles.anchor}><BondhonRequestTracker request={r} now={now} events={events} historyUnavailable={historyUnavailable} fallbackTimes={stageFallbacks} />{loadOlderButton}</div>
      {!provider && <div className={styles.detailSharing}>
        <SharingRing nodes={nodes} label={active ? `${person}: ${formatLeft(left, language)}` : t(words("Nothing is shared for this request now.", "এই অনুরোধে এখন কিছু শেয়ার হচ্ছে না।"))} />
        <p>{t(active ? words(`${person} can see what is listed under “Who can see what”, until the time shown.`, `${person} “কে কী দেখতে পারেন” অংশের তথ্য দেখতে পারবেন, দেখানো সময় পর্যন্ত।`) : words("Current access for this request is not active or could not be confirmed.", "এই অনুরোধে বর্তমান প্রবেশ কার্যকর নয় অথবা নিশ্চিত করা যায়নি।"))}</p>
      </div>}
      <div id={`${id}-sharing`} className={`${styles.panel} ${styles.anchor}`}>
        {!provider && <h3>{t(words("Who can see what", "কে কী দেখতে পারেন"))}</h3>}
        <p className={styles.meta}>{t(words("Demo data (synthetic) · coordination", "ডেমো তথ্য (কৃত্রিম) · সমন্বয়"))} · {formatWhen(r.createdAt, language, now)}</p>
        <p><strong>{t(words("Purpose", "উদ্দেশ্য"))}</strong> {purposeText || t(words("No purpose was written.", "কোনো উদ্দেশ্য লেখা হয়নি।"))}</p>
        <p className="whitespace-pre-wrap">{r.message}</p>
        <ReadAloudButton uiLanguage={language} text={r.message} language={policy?.language ?? language} label={t(words("Read request aloud", "অনুরোধ পড়ে শোনান"))} />
        {policy ? <div className={styles.notice}>
          <p>
      <strong>{t(accessWords[access])}</strong>
      </p>
          <p>{t(words("Expires", "মেয়াদ শেষ"))} {formatWhen(policy.expiresAt, language, now)} · {t(words("Bangladesh time", "বাংলাদেশ সময়"))}</p>
          <p>{t(replyPermissionWords(r.method, policy.allowReplies))}</p>
          <p>{t(words("Answer by", "উত্তরের উপায়"))}: {t(methodWords[r.method])}</p>
          {policy.accommodations.length > 0 && <ul>{policy.accommodations.map(key => <li key={key}>{t(accommodations[key])}</li>)}</ul>}
          <p>{t(words("Consent receipt version", "সম্মতির রসিদের সংস্করণ"))} {policy.version} · {formatWhen(policy.approvedAt, language, now)}</p>
        </div> : <p>{t(words("This earlier request has no request-bound permission receipt. Close or revoke it and create a reviewed request to use follow-up.", "এই পুরোনো অনুরোধে অনুরোধভিত্তিক সম্মতির রসিদ নেই। বন্ধ বা প্রত্যাহার করে পর্যালোচিত নতুন অনুরোধ তৈরি করুন।"))}</p>}
        {!provider && detail.grants.length > 0 && <details>
      <summary className="pro-btn pro-btn-secondary">{t(words(`Exact record permissions (${recordsText})`, `রেকর্ডের নির্দিষ্ট অনুমতি (${recordsText})`))}</summary>
      <ul className={styles.list}>{detail.grants.map(grant => <li className={styles.record} key={grant.id}>{t(recordNames[grant.record.type])} · {grant.record.fields.map(field => t(fieldNames[field] ?? words(field, field))).join(" · ")}
        <p>{t(words("Starts", "শুরু"))} <time dateTime={grant.startsAt}>{formatWhen(grant.startsAt, language, now)}</time></p>
        <p>{t(words("Ends", "শেষ"))} <time dateTime={grant.expiresAt}>{formatWhen(grant.expiresAt, language, now)}</time></p>
        <p>{t(grant.revokedAt ? words("Revoked", "প্রত্যাহার হয়েছে") : Date.parse(grant.expiresAt) <= now ? words("Expired", "মেয়াদ শেষ") : Date.parse(grant.startsAt) > now ? words("Not started", "এখনো শুরু হয়নি") : active ? words("Active for this request", "এই অনুরোধে কার্যকর") : words("No current request access", "এই অনুরোধে বর্তমান প্রবেশাধিকার নেই"))}</p>
        </li>)}</ul>
      </details>}
        {"consentedRecords" in r && r.consentedRecords.length > 0 && <div className={styles.providerRecords} tabIndex={0} role="region" aria-label={t(words("Approved information table", "অনুমোদিত তথ্যের ছক"))}>
          <table>
            <thead><tr>
              <th scope="col">{t(words("Approved information", "মা যা দেখার অনুমতি দিয়েছেন"))}</th>
              <th scope="col">{t(words("Value", "মান"))}</th>
              <th scope="col">{t(words("Date", "তারিখ"))}</th>
              <th scope="col">{t(words("Source and verification", "উৎস ও যাচাই"))}</th>
            </tr></thead>
            <tbody>{r.consentedRecords.map(record => {
              const fields = Object.entries(record.fields);
              const date = fields.find(([name]) => ["observedAt", "documentedAt", "occurredAt", "birthDate"].includes(name));
              const source = fields.find(([name]) => name === "provenance");
              const values = fields.filter(([name]) => name !== date?.[0] && name !== "provenance");
              return <tr key={record.id}>
                <th scope="row">{t(recordNames[record.type])}</th>
                <td>{values.length ? <dl>{values.map(([name, value]) => <div key={name}>
                  <dt>{t(fieldNames[name] ?? words(name, name))}</dt><dd>{displayField(name, value, language)}</dd>
                </div>)}</dl> : "—"}</td>
                <td>{date ? displayField(date[0], date[1], language) : "—"}</td>
                <td>{source ? displayField(source[0], source[1], language, provider ? "provider" : "mother") : "—"}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
        {provider && <div className={styles.privateBox}><p><strong>{t(words("Not shared with you", "আপনার সঙ্গে শেয়ার হয়নি"))}</strong><br />{t(words("Anything not listed above. To see more, the mother must send a new request.", "ওপরে যা নেই তা। আরও দেখতে হলে মাকে নতুন অনুরোধ পাঠাতে হবে।"))}</p></div>}
        <div className={styles.actions}>
          {provider && r.status === "delivered" && <button id={`${id}-acknowledge`} className="pro-btn pro-btn-primary" disabled={busy || !!pending} onClick={() => mutate("acknowledge")}>{t(words("Acknowledge demo request", "ডেমো অনুরোধ গ্রহণ করুন"))}</button>}
          {!provider && canStop && <button className="pro-btn pro-btn-secondary" disabled={busy || !!pending} onClick={() => setConfirmation("revoke")}>{t(words("Stop sharing", "শেয়ার বন্ধ করুন"))}</button>}
          {r.status !== "closed" && <button className="pro-btn pro-btn-secondary" disabled={busy || !!pending} onClick={() => setConfirmation("close")}>{t(words("Close request", "অনুরোধ বন্ধ করুন"))}</button>}
        </div>
        {provider && r.status !== "closed" && <p className={styles.meta}>{t(words("Closing ends this request for both of you and removes it from your queue. It does not mean the mother's concern was resolved, and it does not take back what was already seen.", "বন্ধ করলে দুজনের জন্যই অনুরোধ শেষ হয় এবং আপনার তালিকা থেকে সরে যায়। এর অর্থ মায়ের সমস্যা সমাধান হয়েছে তা নয়, আর আগে দেখা তথ্য ফেরত আসে না।"))}</p>}
        {(busy || pending) && <p className={styles.meta} role="status">{t(busy ? words("Working… these buttons pause until the server confirms.", "কাজ হচ্ছে… সার্ভার নিশ্চিত না করা পর্যন্ত এই বোতামগুলো থেমে থাকবে।") : words("The last action is unconfirmed. Retry it above before doing anything else here.", "শেষ কাজটি নিশ্চিত হয়নি। এখানে অন্য কিছু করার আগে ওপরে আবার চেষ্টা করুন।"))}</p>}
        {confirmation && <RevokeDialog action={confirmation} busy={busy} details={[{ title: `${person} — ${listTitle(purposeRaw, language)}`,
              meta: `${redactPhoneLike(r.message.length > 90 ? `${r.message.slice(0, 90)}…` : r.message, language)}${policy?.revokedAt ? ` · ${t(words("Sharing stopped", "শেয়ার বন্ধ হয়েছে"))} ${formatWhen(policy.revokedAt, language, now)}` : policy ? ` · ${t(words("Shared until", "শেয়ার চলবে"))} ${formatWhen(policy.expiresAt, language, now)}` : ""}` }]}
              onConfirm={() => mutate(confirmation)} onCancel={() => setConfirmation(null)} />}
      </div>
      {messagesSection}
      </div>
      <aside className={styles.dtAside} aria-labelledby={`${id}-provider-next`}>
        <h3 id={`${id}-provider-next`}>{t(words("For this request", "এই অনুরোধে করণীয়"))}</h3>
        <ol className="grid gap-2 ps-5 list-decimal">
          {r.status === "delivered" && <li><a className={styles.textLink} href={`#${id}-acknowledge`}>{t(words("Acknowledge receipt", "প্রাপ্তি স্বীকার"))}</a></li>}
          <li><a className={styles.textLink} href={`#${id}-sharing`}>{t(words("Read the approved information", "অনুমোদিত তথ্য পড়ুন"))}</a>
            {"consentedRecords" in r && <p className={styles.meta}>{t(words(`${r.consentedRecords.length} shared ${r.consentedRecords.length === 1 ? "record" : "records"} · ${r.consentedRecords.reduce((sum, record) => sum + Object.keys(record.fields).length, 0)} ${r.consentedRecords.reduce((sum, record) => sum + Object.keys(record.fields).length, 0) === 1 ? "field" : "fields"}`, `${digits(r.consentedRecords.length, "bn")}টি শেয়ার করা রেকর্ড · ${digits(r.consentedRecords.reduce((sum, record) => sum + Object.keys(record.fields).length, 0), "bn")}টি তথ্য`))}</p>}</li>
          {canWrite && <li><a className={styles.textLink} href={`#${id}-messages`}>{t(words("Reply to the request", "উত্তর দিন"))}</a></li>}
        </ol>
        {r.method === "aac" && <section>
          <h3>{t(words("What is the talking board?", "কথা বলার বোর্ড কী?"))}</h3>
          <p className={styles.meta}>{t(words("The talking board (AAC) lets her communicate with pictures, symbols or text instead of, or alongside, speech.", "কথা বলার বোর্ড (AAC) দিয়ে ছবি, প্রতীক বা লেখা ব্যবহার করে কথা বলার পাশাপাশি বা বদলে যোগাযোগ করা যায়।"))}</p>
        </section>}
        {policy && <p className={styles.dtAsideNote}>{t(words("Permission ends", "অনুমতির মেয়াদ শেষ"))} {formatWhen(policy.expiresAt, language, now)} · {t(words("Bangladesh time", "বাংলাদেশ সময়"))}</p>}
      </aside>
      </div>
      {!provider && policy && onShareAgain && !pending && !busy && <section className={styles.shareCard}>
        <h3>{t(words("Need the same help again?", "আবার একই সহায়তা লাগবে?"))}</h3>
        <p>{t(words("Start a new request with the same person, purpose, message and records filled in. You review and can change everything before sending.", "একই ব্যক্তি, উদ্দেশ্য, বার্তা ও রেকর্ড ভরা অবস্থায় নতুন অনুরোধ শুরু করুন। পাঠানোর আগে সব দেখে বদলাতে পারবেন।"))}</p>
        <button type="button" className="pro-btn pro-btn-primary justify-self-start" onClick={shareAgain}><RefreshCw size={18} aria-hidden="true" /> {t(words("Share again", "আবার শেয়ার করুন"))}</button>
      </section>}
    </>}
  </section>;
}
