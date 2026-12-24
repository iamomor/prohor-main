"use client";
// "My requests" and "Request status" for the mother. Shows only what the server returned for this account.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { careFetch, CareError } from "@/features/bondhon/client";
import { readRequestIds } from "@/features/bondhon/request-history";
import { accommodations, fieldNames, recordNames } from "@/features/bondhon/bondhon-copy";
import { NetworkStatus } from "@/components/pwa/NetworkStatus";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { bondhonDetailSchema, type BondhonDetail } from "@/lib/contracts/bondhon-detail";
import { supportRequestEventSummarySchema, supportRequestSchema, type SupportRequestStatus } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import { legacyRequestSchema, loadMoreMyRequests, myRequestsPageState, shortRef } from "./care-data";
import { statusWords, whenText } from "../CareHub";
import { CareFrame, MotherRail, bnDigits, w } from "./CareFrame";
import { Icon } from "./Icon";
import { isOpen, type CareItem } from "./care-data";
import { motherSheet, useMyRequests, useReadiness } from "./mother-shared";

const values = translations.shonket.values;
const methodWords = { text: w("In writing", "লিখে"), aac: w("Talking board", "কথা বলার বোর্ড"), call: w("Phone call (your choice)", "ফোন কল (আপনার পছন্দ)") };
const TIMELINE: { status: SupportRequestStatus; help: { en: string; bn: string } }[] = [
  { status: "submitted", help: w("PROHOR saved your request.", "PROHOR আপনার অনুরোধ সংরক্ষণ করেছে।") },
  { status: "delivered", help: w("Shown only when the provider's queue received it, not before.", "সেবাদাতার তালিকায় পৌঁছালে তবেই এটা দেখায়, তার আগে নয়।") },
  { status: "acknowledged", help: w("The provider said they have seen it.", "সেবাদাতা জানিয়েছেন তিনি দেখেছেন।") },
  { status: "responded", help: w("The provider wrote a reply. Read it below.", "সেবাদাতা উত্তর লিখেছেন। নিচে পড়ুন।") },
  { status: "closed", help: w("You closed it, or it expired. No one can open it any more.", "আপনি বন্ধ করেছেন, বা মেয়াদ শেষ। আর কেউ খুলতে পারবেন না।") },
];
const RANK: Record<SupportRequestStatus, number> = { submitted: 0, delivered: 1, acknowledged: 2, responded: 3, closed: 4 };
const shortStatus = (status: SupportRequestStatus) => ({ en: statusWords[status].en.split(" · ")[0], bn: statusWords[status].bn.split(" · ")[0] });

function shareText(item: CareItem, lang: "en" | "bn") {
  if (item.revokedAt || item.status === "closed") return lang === "bn" ? "শেয়ার বন্ধ" : "Sharing stopped";
  if (!item.expiresAt) return lang === "bn" ? "জানা নেই" : "Unknown";
  if (Date.parse(item.expiresAt) <= Date.now()) return lang === "bn" ? "মেয়াদ শেষ" : "Expired";
  return lang === "bn" ? `${whenText(item.expiresAt, "bn")} পর্যন্ত` : `Until ${whenText(item.expiresAt, "en")}`;
}

/** Stop sharing: coordinated → revoke (server-confirmed), older Shonket rows → shonket-revoke. */
async function stopSharing(item: CareItem, account: string) {
  if (item.kind === "coordinated") {
    const detail = await careFetch(`/api/care-requests/${encodeURIComponent(item.id)}/revoke`, bondhonDetailSchema, account, { post: true, key: crypto.randomUUID() });
    // Success only when the server says sharing actually ended.
    const ended = detail.request.id === item.id &&
      (detail.request.status === "closed" || Boolean(detail.request.coordination?.revokedAt));
    if (!ended) throw new CareError(503);
    return;
  }
  const response = await fetch(`/api/care-requests/${encodeURIComponent(item.id)}/shonket-revoke`, { method: "POST", cache: "no-store", credentials: "same-origin" });
  const body = await response.json().catch(() => null) as { data?: unknown } | null;
  const parsed = legacyRequestSchema.safeParse(body?.data);
  if (!response.ok || !parsed.success || parsed.data.id !== item.id || !parsed.data.consent?.revokedAt)
    throw new CareError(response.status || 503);
}

const notifyNote = w(
  "No SMS or phone notification is connected yet, so nothing will buzz your phone. Check this page to see replies.",
  "এখনও কোনো SMS বা ফোন নোটিফিকেশন যুক্ত নেই, তাই ফোনে কিছু আসবে না। উত্তর দেখতে এই পাতায় এসে দেখুন।");

export function MyRequests({ account, name }: { account: string; name: string }) {
  const { language, t } = useLanguage();
  const { items, names, namesFailed, error, partial, reload } = useMyRequests(account);
  const ready = useReadiness(account);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(id); }, []);
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState("");
  const [confirming, setConfirming] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"new" | "old">("new");
  const [extra, setExtra] = useState<CareItem[] | null>(null);
  const [paging, setPaging] = useState(false);
  const [pageTick, setPageTick] = useState(0);
  const stopGuard = useRef(false);
  const n = (value: number) => bnDigits(value, language);
  async function stop(item: CareItem) {
    if (stopGuard.current) return;
    stopGuard.current = true;
    setBusy(item.id); setFailed("");
    try { await stopSharing(item, account); setConfirming(""); setExtra(null); reload(); }
    catch { setFailed(item.id); }
    finally { setBusy(""); stopGuard.current = false; }
  }
  const all = extra ?? items ?? [];
  const needle = query.trim().toLowerCase();
  const list = all.filter(item => !needle ||
    [item.message, item.purpose ?? "", shortRef(item.id), item.id].join(" ").toLowerCase().includes(needle))
    .sort((a, b) => sort === "new" ? Date.parse(b.createdAt) - Date.parse(a.createdAt)
      : Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const page = myRequestsPageState(account);
  void pageTick;
  async function loadMore() {
    if (paging) return;
    setPaging(true);
    try { const more = await loadMoreMyRequests(account); setExtra(more.items); if (more.partial) setFailed("page"); }
    catch { setFailed("page"); }
    finally { setPaging(false); setPageTick(value => value + 1); }
  }
  const open = list.find(item => isOpen(item));
  const who = (item: CareItem) => (item.recipientId && names[item.recipientId]?.trim()) ||
    t(namesFailed ? w("Recipient name could not be loaded", "প্রাপকের নাম আনা যায়নি") : w("Demo provider", "ডেমো সেবাদাতা"));
  const sheet = motherSheet(name, list.length, ready.count, language);
  // No false "0 requests" in the sheet while the list is still loading or failed.
  if (items === null) sheet.here[0] = { ...sheet.here[0], sub: error ? w("Could not load", "আনা যায়নি") : w("Loading…", "আনা হচ্ছে…") };
  if (ready.contact.kind === "loading") sheet.here[1] = { ...sheet.here[1], sub: w("Checking your saved plan…", "রাখা পরিকল্পনা দেখা হচ্ছে…") };
  if (items !== null) sheet.here[0] = { ...sheet.here[0], sub: w(`${all.length} loaded requests`, `আনা ${all.length}টি অনুরোধ`) };
  return <CareFrame rail={<MotherRail open={open ? { id: open.id, label: who(open), sub: `${t(shortStatus(open.status))} · ${whenText(open.createdAt, language)}` } : null} />}
    sheet={sheet}>
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    <div className="sec-h"><div><h1 className="h-l" id="h1" tabIndex={-1}>{t(w("My requests", "আমার অনুরোধ"))}</h1>
      <p className="lead">{t(w("The saved status of each one, and who can still see what.", "প্রতিটির সংরক্ষিত অবস্থা, আর কে এখনও কী দেখতে পারেন।"))}</p></div>
      <button type="button" className="btn s" onClick={reload}><Icon name="refresh" size="sm" />{t(w("Check again", "আবার দেখুন"))}</button></div>
    {error ? <p className="note e" role="alert"><Icon name="alert" size="sm" /><span>{t(w("Your requests could not be loaded. This does not mean you have none.", "অনুরোধগুলো আনা যায়নি। এর মানে এই নয় যে আপনার কোনো অনুরোধ নেই।"))} <button type="button" className="btn s" onClick={() => { setExtra(null); reload(); }}>{t(w("Try again", "আবার চেষ্টা করুন"))}</button></span></p>
      : items === null ? <p className="muted" role="status">{t(w("Loading…", "আনা হচ্ছে…"))}</p>
      : all.length ? <>
        {partial && <p className="note w" role="status" style={{ marginBottom: ".8rem" }}><Icon name="alert" size="sm" /><span>{t(w("Some requests could not be loaded. Check again later.", "কিছু অনুরোধ আনা যায়নি। পরে আবার দেখুন।"))}</span></p>}
        <div className="row" style={{ marginBottom: ".8rem" }}>
          <label className="grow">{t(w("Search your requests", "আপনার অনুরোধ খুঁজুন"))}
            <input className="inp" type="search" value={query} onChange={event => setQuery(event.target.value)}
              placeholder={t(w("Word from your message, or reference", "বার্তার কোনো শব্দ, বা রেফারেন্স"))} /></label>
          <label>{t(w("Order", "সাজানো"))}
            <select className="inp" value={sort} onChange={event => setSort(event.target.value as "new" | "old")}>
              <option value="new">{t(w("Newest first", "নতুন আগে"))}</option>
              <option value="old">{t(w("Oldest first", "পুরোনো আগে"))}</option>
            </select></label>
        </div>
        <p className="small muted" role="status">{t(w(
          `Showing ${n(list.length)} of ${n(all.length)} loaded requests. Search looks only in what is loaded below.`,
          `আনা ${n(all.length)}টির মধ্যে ${n(list.length)}টি দেখানো হচ্ছে। খোঁজ শুধু নিচে আনা অনুরোধগুলোর মধ্যেই হয়।`))}
          {page.legacyCapped && !page.legacyPagingUnavailable ? t(w(
            " Older Shonket requests beyond the latest 50 are not shown yet.",
            " সর্বশেষ ৫০টির আগের পুরোনো সংকেত অনুরোধ এখনও দেখানো হয় না।")) : ""}
          {page.legacyPagingUnavailable ? t(w(
            " Older Shonket requests cannot be loaded yet; the latest 50 are shown.",
            " পুরোনো সংকেত অনুরোধ এখনও আনা যাচ্ছে না; সর্বশেষ ৫০টি দেখানো হচ্ছে।")) : ""}</p>
        {needle && list.length === 0 && <p className="muted" role="status">{t(w("No loaded request matches that search.", "আনা অনুরোধগুলোর মধ্যে ওই খোঁজে কিছু মেলেনি।"))}</p>}
        {list.map((item, index) => {
          const sharing = !item.revokedAt && item.status !== "closed" && (!item.expiresAt || Date.parse(item.expiresAt) > now);
          const tag = item.status === "closed" ? "n" : item.status === "submitted" ? "w" : item.status === "responded" ? "ok" : "in";
          return <details className="req" key={item.id} open={index === 0}>
            <summary><span className={`tag ${tag}`}><Icon name={item.status === "closed" || item.status === "responded" ? "check" : "clock"} size="sm" />{t(shortStatus(item.status))}</span>
              <div><p className="msg">{item.message}</p><small>{who(item)} · {whenText(item.createdAt, language)}</small></div><Icon name="chevr" /></summary>
            <div className="body">
              <dl className="facts" style={{ margin: 0 }}>
                {item.kind === "shonket" ? <><div><dt>{t(w("About", "কী নিয়ে"))}</dt><dd>{item.concerns.map(c => t(values.concerns[c])).join(", ") || t(w("Not chosen", "বাছা হয়নি"))}</dd></div>
                  <div><dt>{t(w("Since", "কবে থেকে"))}</dt><dd>{item.onset ? t(values.onset[item.onset]) : t(w("Not chosen", "বাছা হয়নি"))}</dd></div></>
                  : <div><dt>{t(w("Topic", "বিষয়"))}</dt><dd>{item.purpose}</dd></div>}
                <div><dt>{t(w("How to answer", "উত্তরের উপায়"))}</dt><dd>{t(methodWords[item.method])}</dd></div>
                <div><dt>{t(w("Sharing", "শেয়ার"))}</dt><dd>{shareText(item, language)}</dd></div>
                {item.kind === "coordinated" && <div><dt>{t(w("Can reply", "উত্তর দিতে পারবেন"))}</dt><dd>{t(item.allowReplies ? w("Yes", "হ্যাঁ") : w("No", "না"))}</dd></div>}
              </dl>
              <div className="row"><Link className="btn s" href={`/app/care/status?id=${encodeURIComponent(item.id)}`}>{t(w("Full status", "পুরো অবস্থা"))}</Link>
                {sharing && confirming === item.id ? <span className="row"><span>{t(w("Stop sharing with the demo provider? They will no longer be able to open it. This cannot be undone.", "ডেমো সেবাদাতার সঙ্গে শেয়ার বন্ধ করবেন? তিনি আর এটা খুলতে পারবেন না। এটা ফেরানো যাবে না।"))}</span>
                    <button type="button" className="btn dl" disabled={busy === item.id} onClick={() => void stop(item)}><Icon name="eyeoff" size="sm" />{t(busy === item.id ? w("Stopping…", "থামানো হচ্ছে…") : w("Yes, stop sharing", "হ্যাঁ, শেয়ার বন্ধ করুন"))}</button>
                    <button type="button" className="btn g" disabled={busy === item.id} onClick={() => setConfirming("")}>{t(w("Keep sharing", "শেয়ার রাখুন"))}</button></span>
                  : sharing ? <button type="button" className="btn dl" disabled={busy === item.id} onClick={() => setConfirming(item.id)}><Icon name="eyeoff" size="sm" />{t(w("Stop sharing", "শেয়ার বন্ধ করুন"))}</button>
                  : <span className="tag n"><Icon name="eyeoff" size="sm" />{t(w("Sharing off · the provider can no longer open it", "শেয়ার বন্ধ · সেবাদাতা আর খুলতে পারবেন না"))}</span>}</div>
              {failed === item.id && <p className="err" role="alert"><Icon name="alert" size="sm" />{t(w("Sharing could not be stopped, so it is still on. Try again.", "শেয়ার বন্ধ করা যায়নি, তাই এখনও চালু আছে। আবার চেষ্টা করুন।"))}</p>}
              <p className="small muted">{t(w("Reference", "রেফারেন্স"))} {shortRef(item.id)} · {t(w("Demo provider", "ডেমো সেবাদাতা"))}</p></div></details>;
        })}</>
      : <div className="empty"><span className="orb"><Icon name="inbox" size="xl" /></span><h2 className="h-m">{t(w("No requests yet", "এখনও কোনো অনুরোধ নেই"))}</h2>
        <p className="muted">{t(w("When you send one, its real status shows here.", "পাঠালে এখানে তার আসল অবস্থা দেখাবে।"))}</p><Link className="btn p" href="/app/care/new">{t(w("Tell a person", "একজন মানুষকে জানান"))}</Link></div>}
    {(page.coordinatedCursor || page.legacyCursor) && items !== null && !error &&
      <div className="row" style={{ marginTop: "1rem" }}><button type="button" className="btn s" disabled={paging} onClick={() => void loadMore()}>
        {t(paging ? w("Loading more…", "আরও আনা হচ্ছে…") : w("Show older requests", "আগের অনুরোধ দেখুন"))}</button>
        {failed === "page" && <span className="err" role="alert">{t(w("Older requests could not be loaded. Try again.", "আগের অনুরোধ আনা যায়নি। আবার চেষ্টা করুন।"))}</span>}</div>}
    <p className="small muted" style={{ marginTop: "1rem" }}>{t(notifyNote)}</p>
    <p className="demo-note" style={{ marginTop: "1rem" }}>{items === null
      ? t(error ? w("Providers: demo providers (synthetic). No real clinician is connected.", "সেবাদাতা: ডেমো সেবাদাতা (কাল্পনিক)। কোনো বাস্তব চিকিৎসক যুক্ত নেই।")
        : w("Providers: demo providers (synthetic). No real clinician is connected. Loading your requests…", "সেবাদাতা: ডেমো সেবাদাতা (কাল্পনিক)। কোনো বাস্তব চিকিৎসক যুক্ত নেই। আপনার অনুরোধ আনা হচ্ছে…"))
      : t(w(`Providers: demo providers (synthetic). No real clinician is connected. ${n(all.length)} requests loaded.`, `সেবাদাতা: ডেমো সেবাদাতা (কাল্পনিক)। কোনো বাস্তব চিকিৎসক যুক্ত নেই। মোট ${n(all.length)}টি অনুরোধ আনা হয়েছে।`))}</p>
  </CareFrame>;
}

export function RequestStatus({ account, name, requestId }: { account: string; name: string; requestId?: string }) {
  const { language, t } = useLanguage();
  const { items, names, namesFailed, error, reload } = useMyRequests(account);
  const ready = useReadiness(account);
  const [fallbackId, setFallbackId] = useState<string | undefined>(undefined);
  useEffect(() => { if (!requestId) void Promise.resolve().then(() => setFallbackId(readRequestIds()[0])); }, [requestId]);
  const id = requestId ?? fallbackId;
  const item = items?.find(x => x.id === id) ?? (requestId ? undefined : items?.[0]);
  const [detail, setDetail] = useState<BondhonDetail | null>(null);
  const [detailState, setDetailState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [events, setEvents] = useState<{ status: SupportRequestStatus; occurredAt: string }[]>([]);
  const [eventsState, setEventsState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [busy, setBusy] = useState<"" | "close" | "stop" | "send">("");
  const [problem, setProblem] = useState("");
  const [confirming, setConfirming] = useState<"" | "close" | "stop">("");
  // Server-confirmed closure, shown at once: the list reload must not leave
  // a "replied" heading or a live Close button on a closed request.
  const [closedId, setClosedId] = useState("");
  const [text, setText] = useState("");
  const replyDraftKey = item ? `prohor-shonket-reply-draft:${account}:${item.id}` : "";
  const [seenReplyKey, setSeenReplyKey] = useState("");
  if (replyDraftKey && seenReplyKey !== replyDraftKey) {
    setSeenReplyKey(replyDraftKey);
    try { setText(sessionStorage.getItem(replyDraftKey) ?? ""); } catch { setText(""); }
  }
  const closeKey = useRef<string | null>(null);
  const sendGuard = useRef(false);
  const sendKey = useRef<{ key: string; text: string } | null>(null);
  const detailSeq = useRef(0);
  const loadDetail = useCallback(async (target: CareItem) => {
    const seq = ++detailSeq.current;
    // Clear the previous request's detail/events first: Close/reply must
    // never act on another request's revision.
    setDetail(null); setEvents([]); setConfirming(""); setProblem("");
    if (target.kind !== "coordinated") {
      setDetailState("idle");
      setEvents(target.events ?? []); setEventsState(target.events ? "ready" : "failed");
      return;
    }
    setDetailState("loading"); setEventsState("loading");
    const [d, e] = await Promise.allSettled([
      careFetch(`/api/care-requests/${encodeURIComponent(target.id)}/coordination`, bondhonDetailSchema, account),
      careFetch(`/api/care-requests/${encodeURIComponent(target.id)}/events?limit=50`, pageSchema(supportRequestEventSummarySchema), account),
    ]);
    if (seq !== detailSeq.current) return; // a newer request superseded this
    const detailOk = d.status === "fulfilled" && d.value.request.id === target.id;
    setDetail(detailOk ? d.value : null);
    setDetailState(detailOk ? "ready" : "failed");
    setEvents(e.status === "fulfilled" ? e.value.items : []);
    setEventsState(e.status === "fulfilled" ? "ready" : "failed");
  }, [account]);
  useEffect(() => { if (item) void Promise.resolve().then(() => loadDetail(item)); }, [item, loadDetail]);
  const refresh = () => { reload(); };

  async function close() {
    if (!item || !detail || busy) return;
    setBusy("close"); setProblem("");
    closeKey.current ??= crypto.randomUUID();
    try {
      const closed = await careFetch(`/api/care-requests/${encodeURIComponent(item.id)}/close`, supportRequestSchema, account, { post: true, key: closeKey.current, body: { expectedRevision: detail.request.revision } });
      if (closed.id !== item.id || closed.status !== "closed") throw new CareError(503);
      closeKey.current = null; setConfirming(""); setClosedId(item.id); reload();
    } catch (cause) { if (cause instanceof CareError && cause.status < 500) closeKey.current = null; setProblem("close"); } finally { setBusy(""); }
  }
  async function stop() {
    if (!item || busy) return;
    setBusy("stop"); setProblem("");
    try { await stopSharing(item, account); setConfirming(""); reload(); } catch { setProblem("stop"); } finally { setBusy(""); }
  }
  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Real guard against double-send: ref + disabled button + one stable
    // idempotency key for this exact draft, kept across failures.
    if (!item || !detail || !text.trim() || sendGuard.current) return;
    sendGuard.current = true;
    setBusy("send"); setProblem("");
    const draft = text.trim();
    if (!sendKey.current || sendKey.current.text !== draft)
      sendKey.current = { key: crypto.randomUUID(), text: draft };
    try {
      const next = await careFetch(`/api/care-requests/${encodeURIComponent(item.id)}/messages`, bondhonDetailSchema, account, { post: true, key: sendKey.current.key, body: { expectedRevision: detail.request.revision, message: draft } });
      setDetail(next); setText(""); sendKey.current = null;
      try { sessionStorage.removeItem(replyDraftKey); } catch { /* private mode */ }
    } catch { setProblem("send"); /* draft stays in the box for retry */ }
    finally { setBusy(""); sendGuard.current = false; }
  }

  const who = item ? (item.recipientId && names[item.recipientId]?.trim()) || t(namesFailed ? w("the recipient (name could not be loaded)", "প্রাপক (নাম আনা যায়নি)") : w("the provider", "সেবাদাতা")) : "";
  const status = item && closedId === item.id ? "closed" : item?.status ?? "submitted";
  const reached = (s: SupportRequestStatus) => events.some(e => e.status === s);
  const activeShare = !!item && status !== "closed" && isOpen(item);
  const heading = !item ? "" : status === "submitted" ? t(w("Sent. Now it's the provider's turn.", "পাঠানো হয়েছে। এখন সেবাদাতার পালা।"))
    : status === "closed" ? t(w("This request is closed.", "এই অনুরোধ বন্ধ।"))
    : status === "responded" ? t(w(`${who} replied`, `${who} উত্তর দিয়েছেন`))
    : status === "acknowledged" ? t(w(`${who} acknowledged it`, `${who} প্রাপ্তি স্বীকার করেছেন`))
    : t(w(`Delivered to ${who}'s queue`, `${who}-এর তালিকায় পৌঁছেছে`));
  const steps = TIMELINE.filter(s => item?.kind === "coordinated" || s.status !== "responded");
  const canWrite = !!detail && activeShare && detail.request.coordination?.allowReplies;

  return <CareFrame rail={<MotherRail open={null} />} sheet={motherSheet(name, items?.length ?? 0, ready.count, language)}>
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    {error ? <p className="note e" role="alert"><Icon name="alert" size="sm" /><span>{t(w("The status could not be loaded, so it is unknown here. If it is urgent, call 999.", "অবস্থা আনা যায়নি, তাই এখানে তা জানা নেই। জরুরি হলে ৯৯৯-এ কল করুন।"))} <button type="button" className="btn s" onClick={refresh}>{t(w("Try again", "আবার চেষ্টা করুন"))}</button></span></p>
      : items === null ? <p className="muted" role="status">{t(w("Loading…", "আনা হচ্ছে…"))}</p>
      : !item ? <div className="empty"><span className="orb"><Icon name="inbox" size="xl" /></span><h1 className="h-m" id="h1" tabIndex={-1}>{t(w("Request not found", "অনুরোধটি পাওয়া যায়নি"))}</h1>
        <p className="muted">{t(w("It may belong to another account or may no longer be available.", "এটি অন্য অ্যাকাউন্টের হতে পারে, বা আর পাওয়া যাচ্ছে না।"))}</p><Link className="btn p" href="/app/care/requests">{t(w("All requests", "সব অনুরোধ"))}</Link></div>
      : <>
        <p className="eyeline"><Icon name="inbox" size="sm" />{t(w("Request", "অনুরোধ"))} · {whenText(item.createdAt, language)}</p>
        {!requestId && <p className="small muted" role="status">{t(w("Showing your most recent request.", "আপনার সর্বশেষ অনুরোধ দেখানো হচ্ছে।"))}</p>}
        <h1 className="h-l" id="h1" tabIndex={-1} style={{ marginTop: ".3rem" }}>{heading}</h1>
        <p className="lead">{status !== "closed" ? t(w("This shows only what PROHOR records. If you feel worse while waiting, don't wait: call 999.", "এখানে শুধু PROHOR যা রেকর্ড করে, সেটাই দেখায়। অপেক্ষার মধ্যে খারাপ লাগলে অপেক্ষা করবেন না: ৯৯৯-এ কল করুন।")) : t(w("No one can open it any more.", "আর কেউ এটা খুলতে পারবেন না।"))}</p>
        {eventsState === "loading" || eventsState === "idle"
          ? <p className="muted" role="status">{t(w("Loading the step-by-step times…", "ধাপে ধাপে সময় আনা হচ্ছে…"))}</p>
          : eventsState === "failed"
          ? <p className="note w" role="status"><Icon name="alert" size="sm" /><span>{t(w(
              "The step-by-step times could not be loaded, so they are unknown here — not guessed. Current saved status: ",
              "ধাপে ধাপে সময়গুলো আনা যায়নি, তাই এখানে তা জানা নেই — অনুমান করা হয়নি। বর্তমান সংরক্ষিত অবস্থা: "))}{t(shortStatus(status))}.{" "}
              <button type="button" className="btn s" onClick={() => { if (item) void loadDetail(item); reload(); }}>{t(w("Try again", "আবার চেষ্টা করুন"))}</button></span></p>
          : <ol className="timeline" aria-live="polite">{steps.map(s => {
            // A tick only when that exact event was recorded by the server.
            const done = reached(s.status);
            const at = events.find(e => e.status === s.status);
            if (!done && RANK[s.status] < RANK[status]) return <li key={s.status}><span className="dot" /><div><b>{t(shortStatus(s.status))}</b><small>{t(w("No record of this step.", "এই ধাপের কোনো রেকর্ড নেই।"))}</small></div></li>;
            return <li key={s.status} className={`${done ? "done" : ""} ${s.status === status ? "now" : ""}`}><span className="dot">{done && <Icon name="check" size="sm" />}</span>
              <div><b>{t(shortStatus(s.status))}</b><small>{at ? `${whenText(at.occurredAt, language)} · ` : ""}{t(s.help)}</small></div></li>;
          })}</ol>}
        <div className="bubble-wrap" style={{ marginTop: ".4rem" }}><div className="bubble-to"><span>{t(w(`You wrote to ${who}`, `আপনি লিখেছিলেন, ${who}-কে`))}</span></div>
          <div className="bubble">{item.message}</div>
          <dl className="facts"><div><dt>{t(w("Sharing", "শেয়ার"))}</dt><dd>{shareText(item, language)}</dd></div>
            {item.purpose && <div><dt>{t(w("Topic", "বিষয়"))}</dt><dd>{item.purpose}</dd></div>}
            {detail?.request.coordination && detail.request.coordination.accommodations.length > 0 && <div><dt>{t(w("Support needs", "বিশেষ সুবিধা"))}</dt><dd>{detail.request.coordination.accommodations.map(a => t(accommodations[a])).join(", ")}</dd></div>}
            <div><dt>{t(w("Records shared", "শেয়ার করা নথি"))}</dt><dd>{
              item.kind === "shonket"
                ? t(w("No health records — message only. Permission lasts 30 days from sending, unless you stop it sooner.",
                      "কোনো স্বাস্থ্য রেকর্ড নয় — শুধু বার্তা। আগে বন্ধ না করলে অনুমতি পাঠানোর দিন থেকে ৩০ দিন থাকে।"))
                : detailState === "failed" ? t(w("Could not be loaded — unknown, not none.", "আনা যায়নি — জানা নেই, নেই বলা যাবে না।"))
                : detailState === "loading" || !detail ? t(w("Loading…", "আনা হচ্ছে…"))
                : detail.grants.length === 0 ? t(w("None — message only.", "নেই — শুধু বার্তা।"))
                : <ul>{detail.grants.map(grant => <li key={grant.id}>
                    {t(recordNames[grant.record.type])}: {grant.record.fields.map(f => t(fieldNames[f] ?? w(f.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase()), "একটি তথ্য"))).join(", ")}
                    {" · "}{grant.revokedAt ? t(w("stopped", "বন্ধ করা হয়েছে"))
                      : `${t(w("until", "মেয়াদ"))} ${whenText(grant.expiresAt, language)}`}
                  </li>)}</ul>}</dd></div>
            <div><dt>{t(w("Reference", "রেফারেন্স"))}</dt><dd>{shortRef(item.id)} · {t(w("Demo provider", "ডেমো সেবাদাতা"))}</dd></div></dl></div>
        {item.kind === "coordinated" && <section className="sec" aria-labelledby="msgs-h" style={{ marginTop: "2rem" }}>
          <h2 className="h-m" id="msgs-h">{t(w("Replies", "উত্তর"))}</h2>
          {!detail ? detailState === "loading"
            ? <p className="muted small" style={{ marginTop: ".6rem" }} role="status">{t(w("Loading replies…", "উত্তর আনা হচ্ছে…"))}</p>
            : <p className="muted small" style={{ marginTop: ".6rem" }} role="status">{t(w("Replies could not be loaded right now. That does not mean there are none.", "এই মুহূর্তে উত্তর আনা যায়নি। এর মানে উত্তর নেই, তা নয়।"))} <button type="button" className="btn s" onClick={() => { if (item) void loadDetail(item); }}>{t(w("Try again", "আবার চেষ্টা করুন"))}</button></p>
            : detail.messages.length === 0 ? <p className="muted" style={{ marginTop: ".6rem" }}>{t(w("No reply yet. It shows here when the provider writes.", "এখনও উত্তর আসেনি। সেবাদাতা লিখলে এখানে দেখাবে।"))}</p>
            : <ol className="thread">{detail.messages.map(m => <li key={m.id} className={m.sender === "provider" ? "them" : "me"}>
              <small>{m.sender === "provider" ? `${who} · ${t(w("demo provider", "ডেমো সেবাদাতা"))}` : t(w("You", "আপনি"))} · {whenText(m.sentAt, language)}</small><div className="bubble">{m.message}</div></li>)}</ol>}
          {canWrite && <form className="composer" style={{ marginTop: "1rem" }} onSubmit={event => void sendMessage(event)}>
            <label className="sr" htmlFor="sk-reply">{t(w("Write back", "উত্তর লিখুন"))}</label>
            <textarea id="sk-reply" maxLength={2000} value={text} onChange={event => { setText(event.target.value); try { sessionStorage.setItem(replyDraftKey, event.target.value); } catch { /* private mode */ } }} style={{ minHeight: 90 }} placeholder={t(w("Write back to the provider", "সেবাদাতাকে উত্তর লিখুন"))} />
            <div className="tools"><span className="grow" /><button type="submit" className="btn p" disabled={!text.trim() || busy === "send"}><Icon name="send" size="sm" />{t(busy === "send" ? w("Sending…", "পাঠানো হচ্ছে…") : w("Send", "পাঠান"))}</button></div></form>}
          {!canWrite && detail && <p className="small muted" style={{ marginTop: ".6rem" }} role="status">{t(!activeShare
            ? w("You cannot write here now: sharing has ended or the request is closed.", "এখন এখানে লেখা যাবে না: শেয়ার শেষ বা অনুরোধ বন্ধ।")
            : w("Replies are off for this request, so there is no writing box.", "এই অনুরোধে উত্তর বন্ধ, তাই লেখার বাক্স নেই।"))}</p>}
          {problem === "send" && <p className="err" role="alert"><Icon name="alert" size="sm" />{t(w("Your message was not confirmed. Check again, then retry.", "বার্তাটি নিশ্চিত হয়নি। আবার দেখে চেষ্টা করুন।"))}</p>}
        </section>}
        <div className="row" style={{ marginTop: "1.6rem" }}>
          <button type="button" className="btn s" onClick={refresh}><Icon name="refresh" size="sm" />{t(w("Check again", "আবার দেখুন"))}</button>
          {item.kind === "coordinated" && status !== "closed" && (confirming === "close"
            ? <span className="row"><span>{t(w("Close this request and stop sharing with the demo provider? This cannot be undone.", "এই অনুরোধ বন্ধ করে ডেমো সেবাদাতার সঙ্গে শেয়ার থামাবেন? এটা ফেরানো যাবে না।"))}</span>
                <button type="button" className="btn dl" disabled={busy === "close" || !detail} onClick={() => void close()}><Icon name="eyeoff" size="sm" />{t(busy === "close" ? w("Closing…", "বন্ধ হচ্ছে…") : w("Yes, close it", "হ্যাঁ, বন্ধ করুন"))}</button>
                <button type="button" className="btn g" disabled={busy === "close"} onClick={() => setConfirming("")}>{t(w("Keep it open", "খোলা রাখুন"))}</button></span>
            : <button type="button" className="btn dl" disabled={busy === "close" || !detail} onClick={() => setConfirming("close")}><Icon name="eyeoff" size="sm" />{t(w("Close the request and stop sharing", "অনুরোধ বন্ধ করে শেয়ার থামান"))}</button>)}
          {item.kind === "shonket" && activeShare && (confirming === "stop"
            ? <span className="row"><span>{t(w("Stop sharing with the demo provider? They will no longer be able to open it. This cannot be undone.", "ডেমো সেবাদাতার সঙ্গে শেয়ার বন্ধ করবেন? তিনি আর এটা খুলতে পারবেন না। এটা ফেরানো যাবে না।"))}</span>
                <button type="button" className="btn dl" disabled={busy === "stop"} onClick={() => void stop()}><Icon name="eyeoff" size="sm" />{t(busy === "stop" ? w("Stopping…", "থামানো হচ্ছে…") : w("Yes, stop sharing", "হ্যাঁ, শেয়ার বন্ধ করুন"))}</button>
                <button type="button" className="btn g" disabled={busy === "stop"} onClick={() => setConfirming("")}>{t(w("Keep sharing", "শেয়ার রাখুন"))}</button></span>
            : <button type="button" className="btn dl" disabled={busy === "stop"} onClick={() => setConfirming("stop")}><Icon name="eyeoff" size="sm" />{t(w("Stop sharing", "শেয়ার বন্ধ করুন"))}</button>)}
          <span className="grow" /><Link className="btn g" href="/app/care/requests">{t(w("All requests", "সব অনুরোধ"))}</Link></div>
        {(problem === "close" || problem === "stop") && <p className="err" role="alert"><Icon name="alert" size="sm" />{t(w("That did not go through, so nothing changed. Check again and retry.", "কাজটি হয়নি, তাই কিছু বদলায়নি। আবার দেখে চেষ্টা করুন।"))}</p>}
        <p className="small muted" style={{ marginTop: "1rem" }}>{t(notifyNote)}</p>
        <p className="demo-note" style={{ marginTop: "1rem" }}>{t(w("Closing does not mean a medical concern was resolved.", "বন্ধ করা মানে চিকিৎসার কোনো সমস্যা মিটে গেছে, তা নয়।"))}</p>
      </>}
  </CareFrame>;
}
