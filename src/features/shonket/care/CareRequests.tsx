"use client";
// "My requests" and "Request status" for the mother. Shows only what the server returned for this account.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { careFetch, CareError } from "@/features/bondhon/client";
import { readRequestIds } from "@/features/bondhon/request-history";
import { accommodations } from "@/features/bondhon/bondhon-copy";
import { NetworkStatus } from "@/components/pwa/NetworkStatus";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { bondhonDetailSchema, type BondhonDetail } from "@/lib/contracts/bondhon-detail";
import { supportRequestEventSummarySchema, supportRequestSchema, type SupportRequestStatus } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import { shonketRequestSchema } from "@/lib/contracts/shonket-requests";
import { statusWords, whenText } from "../CareHub";
import { CareFrame, MotherRail, bnDigits, w } from "./CareFrame";
import { Icon } from "./Icon";
import { isOpen, type CareItem } from "./care-data";
import { motherSheet, useMyRequests, useReadiness } from "./mother-shared";

const values = translations.shonket.values;
const methodWords = { text: w("In writing", "লিখে"), aac: w("Pictures and text (AAC)", "ছবি ও লেখা (AAC)"), call: w("Phone call (your choice)", "ফোন কল (আপনার পছন্দ)") };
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
    await careFetch(`/api/care-requests/${encodeURIComponent(item.id)}/revoke`, bondhonDetailSchema, account, { post: true, key: crypto.randomUUID() });
    return;
  }
  const response = await fetch(`/api/care-requests/${encodeURIComponent(item.id)}/shonket-revoke`, { method: "POST", cache: "no-store", credentials: "same-origin" });
  const body = await response.json().catch(() => null) as { data?: unknown } | null;
  if (!response.ok || !shonketRequestSchema.safeParse(body?.data).success) throw new CareError(response.status || 503);
}

export function MyRequests({ account, name }: { account: string; name: string }) {
  const { language, t } = useLanguage();
  const { items, names, error, partial, reload } = useMyRequests(account);
  const ready = useReadiness();
  const [now] = useState(Date.now);
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState("");
  const n = (value: number) => bnDigits(value, language);
  async function stop(item: CareItem) {
    setBusy(item.id); setFailed("");
    try { await stopSharing(item, account); reload(); } catch { setFailed(item.id); } finally { setBusy(""); }
  }
  const list = items ?? [];
  const open = list.find(item => isOpen(item));
  const who = (item: CareItem) => (item.recipientId && names[item.recipientId]) || t(w("Demo provider", "ডেমো সেবাদাতা"));
  return <CareFrame rail={<MotherRail open={open ? { id: open.id, label: who(open), sub: `${t(shortStatus(open.status))} · ${whenText(open.createdAt, language)}` } : null} />}
    sheet={motherSheet(name, list.length, ready.count, language)}>
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    <div className="sec-h"><div><h1 className="h-l" id="h1" tabIndex={-1}>{t(w("My requests", "আমার অনুরোধ"))}</h1>
      <p className="lead">{t(w("The saved status of each one, and who can still see what.", "প্রতিটির সংরক্ষিত অবস্থা, আর কে এখনও কী দেখতে পারেন।"))}</p></div>
      <button type="button" className="btn s" onClick={reload}><Icon name="refresh" size="sm" />{t(w("Check again", "আবার দেখুন"))}</button></div>
    {error ? <p className="note e" role="alert"><Icon name="alert" size="sm" /><span>{t(w("Your requests could not be loaded. Check again a little later.", "অনুরোধগুলো আনা যায়নি। একটু পরে আবার দেখুন।"))}</span></p>
      : items === null ? <p className="muted" role="status">{t(w("Loading…", "আনা হচ্ছে…"))}</p>
      : list.length ? <>
        {partial && <p className="note w" role="status" style={{ marginBottom: ".8rem" }}><Icon name="alert" size="sm" /><span>{t(w("Some requests could not be loaded. Check again later.", "কিছু অনুরোধ আনা যায়নি। পরে আবার দেখুন।"))}</span></p>}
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
                {sharing ? <button type="button" className="btn dl" aria-disabled={busy === item.id} onClick={() => void stop(item)}><Icon name="eyeoff" size="sm" />{t(busy === item.id ? w("Stopping…", "থামানো হচ্ছে…") : w("Stop sharing", "শেয়ার বন্ধ করুন"))}</button>
                  : <span className="tag n"><Icon name="eyeoff" size="sm" />{t(w("Sharing off · the provider can no longer open it", "শেয়ার বন্ধ · সেবাদাতা আর খুলতে পারবেন না"))}</span>}</div>
              {failed === item.id && <p className="err" role="alert"><Icon name="alert" size="sm" />{t(w("Sharing could not be stopped. Try again.", "শেয়ার বন্ধ করা যায়নি। আবার চেষ্টা করুন।"))}</p>}
              <p className="small muted" style={{ fontFamily: "ui-monospace,monospace" }}>{item.id}</p></div></details>;
        })}</>
      : <div className="empty"><span className="orb"><Icon name="inbox" size="xl" /></span><h2 className="h-m">{t(w("No requests yet", "এখনও কোনো অনুরোধ নেই"))}</h2>
        <p className="muted">{t(w("When you send one, its real status shows here.", "পাঠালে এখানে তার আসল অবস্থা দেখাবে।"))}</p><Link className="btn p" href="/app/care/new">{t(w("Tell a person", "একজন মানুষকে জানান"))}</Link></div>}
    <p className="demo-note" style={{ marginTop: "1rem" }}>{t(w(`Providers: demo providers (synthetic). No real clinician is connected. ${n(list.length)} requests.`, `সেবাদাতা: ডেমো সেবাদাতা (কাল্পনিক)। কোনো বাস্তব চিকিৎসক যুক্ত নেই। মোট ${n(list.length)}টি অনুরোধ।`))}</p>
  </CareFrame>;
}

export function RequestStatus({ account, name, requestId }: { account: string; name: string; requestId?: string }) {
  const { language, t } = useLanguage();
  const { items, names, error, reload } = useMyRequests(account);
  const ready = useReadiness();
  const [fallbackId, setFallbackId] = useState<string | undefined>(undefined);
  useEffect(() => { if (!requestId) void Promise.resolve().then(() => setFallbackId(readRequestIds()[0])); }, [requestId]);
  const id = requestId ?? fallbackId;
  const item = items?.find(x => x.id === id) ?? (requestId ? undefined : items?.[0]);
  const [detail, setDetail] = useState<BondhonDetail | null>(null);
  const [events, setEvents] = useState<{ status: SupportRequestStatus; occurredAt: string }[]>([]);
  const [busy, setBusy] = useState<"" | "close" | "stop" | "send">("");
  const [problem, setProblem] = useState("");
  const [text, setText] = useState("");
  const closeKey = useRef<string | null>(null);
  const loadDetail = useCallback(async (target: CareItem) => {
    if (target.kind !== "coordinated") { setDetail(null); setEvents(target.events ?? []); return; }
    const [d, e] = await Promise.allSettled([
      careFetch(`/api/care-requests/${encodeURIComponent(target.id)}/coordination`, bondhonDetailSchema, account),
      careFetch(`/api/care-requests/${encodeURIComponent(target.id)}/events?limit=50`, pageSchema(supportRequestEventSummarySchema), account),
    ]);
    setDetail(d.status === "fulfilled" ? d.value : null);
    setEvents(e.status === "fulfilled" ? e.value.items : []);
  }, [account]);
  useEffect(() => { if (item) void Promise.resolve().then(() => loadDetail(item)); }, [item, loadDetail]);
  const refresh = () => { reload(); };

  async function close() {
    if (!item || !detail) return;
    setBusy("close"); setProblem("");
    closeKey.current ??= crypto.randomUUID();
    try {
      await careFetch(`/api/care-requests/${encodeURIComponent(item.id)}/close`, supportRequestSchema, account, { post: true, key: closeKey.current, body: { expectedRevision: detail.request.revision } });
      closeKey.current = null; reload();
    } catch (cause) { if (cause instanceof CareError && cause.status < 500) closeKey.current = null; setProblem("close"); } finally { setBusy(""); }
  }
  async function stop() {
    if (!item) return;
    setBusy("stop"); setProblem("");
    try { await stopSharing(item, account); reload(); } catch { setProblem("stop"); } finally { setBusy(""); }
  }
  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || !detail || !text.trim()) return;
    setBusy("send"); setProblem("");
    try {
      const next = await careFetch(`/api/care-requests/${encodeURIComponent(item.id)}/messages`, bondhonDetailSchema, account, { post: true, key: crypto.randomUUID(), body: { expectedRevision: detail.request.revision, message: text.trim() } });
      setDetail(next); setText("");
    } catch { setProblem("send"); } finally { setBusy(""); }
  }

  const who = item ? (item.recipientId && names[item.recipientId]) || t(w("the provider", "সেবাদাতা")) : "";
  const status = item?.status ?? "submitted";
  const reached = (s: SupportRequestStatus) => events.some(e => e.status === s);
  const activeShare = !!item && isOpen(item);
  const heading = !item ? "" : status === "submitted" ? t(w("Sent. Now it's the provider's turn.", "পাঠানো হয়েছে। এখন সেবাদাতার পালা।"))
    : status === "closed" ? t(w("This request is closed.", "এই অনুরোধ বন্ধ।"))
    : status === "responded" ? t(w(`${who} replied`, `${who} উত্তর দিয়েছেন`))
    : status === "acknowledged" ? t(w(`${who} acknowledged it`, `${who} প্রাপ্তি স্বীকার করেছেন`))
    : t(w(`${who} opened your message`, `${who} আপনার বার্তা খুলেছেন`));
  const steps = TIMELINE.filter(s => item?.kind === "coordinated" || s.status !== "responded");
  const canWrite = !!detail && activeShare && detail.request.coordination?.allowReplies;

  return <CareFrame rail={<MotherRail open={null} />} sheet={motherSheet(name, items?.length ?? 0, ready.count, language)}>
    <NetworkStatus message={t(translations.shonket.offline.care)} />
    {error ? <p className="note e" role="alert"><Icon name="alert" size="sm" /><span>{t(w("The status could not be loaded. Check again a little later. If it is urgent, call 999.", "অবস্থা আনা যায়নি। একটু পরে আবার দেখুন। জরুরি হলে ৯৯৯-এ কল করুন।"))}</span></p>
      : items === null ? <p className="muted" role="status">{t(w("Loading…", "আনা হচ্ছে…"))}</p>
      : !item ? <div className="empty"><span className="orb"><Icon name="inbox" size="xl" /></span><h1 className="h-m" id="h1" tabIndex={-1}>{t(w("Request not found", "অনুরোধটি পাওয়া যায়নি"))}</h1>
        <p className="muted">{t(w("It may belong to another account or may no longer be available.", "এটি অন্য অ্যাকাউন্টের হতে পারে, বা আর পাওয়া যাচ্ছে না।"))}</p><Link className="btn p" href="/app/care/requests">{t(w("All requests", "সব অনুরোধ"))}</Link></div>
      : <>
        <p className="eyeline"><Icon name="inbox" size="sm" />{t(w("Request", "অনুরোধ"))} · {whenText(item.createdAt, language)}</p>
        <h1 className="h-l" id="h1" tabIndex={-1} style={{ marginTop: ".3rem" }}>{heading}</h1>
        <p className="lead">{status !== "closed" ? t(w("This shows only what PROHOR records. If you feel worse while waiting, don't wait: call 999.", "এখানে শুধু PROHOR যা রেকর্ড করে, সেটাই দেখায়। অপেক্ষার মধ্যে খারাপ লাগলে অপেক্ষা করবেন না: ৯৯৯-এ কল করুন।")) : t(w("No one can open it any more.", "আর কেউ এটা খুলতে পারবেন না।"))}</p>
        <ol className="timeline" aria-live="polite">{steps.map(s => {
          const done = reached(s.status) || (events.length === 0 && RANK[status] >= RANK[s.status]);
          const at = events.find(e => e.status === s.status);
          if (!done && RANK[s.status] < RANK[status]) return <li key={s.status}><span className="dot" /><div><b>{t(shortStatus(s.status))}</b><small>{t(w("This did not happen.", "এটা ঘটেনি।"))}</small></div></li>;
          return <li key={s.status} className={`${done ? "done" : ""} ${s.status === status ? "now" : ""}`}><span className="dot"><Icon name="check" size="sm" /></span>
            <div><b>{t(shortStatus(s.status))}</b><small>{at ? `${whenText(at.occurredAt, language)} · ` : ""}{t(s.help)}</small></div></li>;
        })}</ol>
        <div className="bubble-wrap" style={{ marginTop: ".4rem" }}><div className="bubble-to"><span>{t(w(`You wrote to ${who}`, `আপনি লিখেছিলেন, ${who}-কে`))}</span></div>
          <div className="bubble">{item.message}</div>
          <dl className="facts"><div><dt>{t(w("Sharing", "শেয়ার"))}</dt><dd>{shareText(item, language)}</dd></div>
            {item.purpose && <div><dt>{t(w("Topic", "বিষয়"))}</dt><dd>{item.purpose}</dd></div>}
            {detail?.request.coordination && detail.request.coordination.accommodations.length > 0 && <div><dt>{t(w("Support needs", "বিশেষ সুবিধা"))}</dt><dd>{detail.request.coordination.accommodations.map(a => t(accommodations[a])).join(", ")}</dd></div>}
            <div><dt>{t(w("Records", "নথি"))}</dt><dd>{detail ? (detail.grants.length ? bnDigits(detail.grants.length, language) : t(w("None", "নেই"))) : t(w("None", "নেই"))}</dd></div>
            <div><dt>{t(w("Request ID", "অনুরোধ আইডি"))}</dt><dd style={{ fontFamily: "ui-monospace,monospace", fontWeight: 400, fontSize: ".88rem" }}>{item.id}</dd></div></dl></div>
        {item.kind === "coordinated" && <section className="sec" aria-labelledby="msgs-h" style={{ marginTop: "2rem" }}>
          <h2 className="h-m" id="msgs-h">{t(w("Replies", "উত্তর"))}</h2>
          {!detail ? <p className="muted small" style={{ marginTop: ".6rem" }}>{t(w("Replies could not be loaded right now.", "এই মুহূর্তে উত্তর আনা যায়নি।"))}</p>
            : detail.messages.length === 0 ? <p className="muted" style={{ marginTop: ".6rem" }}>{t(w("No reply yet. It shows here when the provider writes.", "এখনও উত্তর আসেনি। সেবাদাতা লিখলে এখানে দেখাবে।"))}</p>
            : <ol className="thread">{detail.messages.map(m => <li key={m.id} className={m.sender === "provider" ? "them" : "me"}>
              <small>{m.sender === "provider" ? `${who} · ${t(w("demo provider", "ডেমো সেবাদাতা"))}` : t(w("You", "আপনি"))} · {whenText(m.sentAt, language)}</small><div className="bubble">{m.message}</div></li>)}</ol>}
          {canWrite && <form className="composer" style={{ marginTop: "1rem" }} onSubmit={event => void sendMessage(event)}>
            <label className="sr" htmlFor="sk-reply">{t(w("Write back", "উত্তর লিখুন"))}</label>
            <textarea id="sk-reply" maxLength={2000} value={text} onChange={event => setText(event.target.value)} style={{ minHeight: 90 }} placeholder={t(w("Write back to the provider", "সেবাদাতাকে উত্তর লিখুন"))} />
            <div className="tools"><span className="grow" /><button type="submit" className="btn p" aria-disabled={!text.trim() || busy === "send"}><Icon name="send" size="sm" />{t(busy === "send" ? w("Sending…", "পাঠানো হচ্ছে…") : w("Send", "পাঠান"))}</button></div></form>}
          {problem === "send" && <p className="err" role="alert"><Icon name="alert" size="sm" />{t(w("Your message was not confirmed. Check again, then retry.", "বার্তাটি নিশ্চিত হয়নি। আবার দেখে চেষ্টা করুন।"))}</p>}
        </section>}
        <div className="row" style={{ marginTop: "1.6rem" }}>
          <button type="button" className="btn s" onClick={refresh}><Icon name="refresh" size="sm" />{t(w("Check again", "আবার দেখুন"))}</button>
          {item.kind === "coordinated" && status !== "closed" && <button type="button" className="btn dl" aria-disabled={busy === "close" || !detail} onClick={() => void close()}><Icon name="eyeoff" size="sm" />{t(w("Close the request and stop sharing", "অনুরোধ বন্ধ করে শেয়ার থামান"))}</button>}
          {item.kind === "shonket" && activeShare && <button type="button" className="btn dl" aria-disabled={busy === "stop"} onClick={() => void stop()}><Icon name="eyeoff" size="sm" />{t(w("Stop sharing", "শেয়ার বন্ধ করুন"))}</button>}
          <span className="grow" /><Link className="btn g" href="/app/care/requests">{t(w("All requests", "সব অনুরোধ"))}</Link></div>
        {(problem === "close" || problem === "stop") && <p className="err" role="alert"><Icon name="alert" size="sm" />{t(w("That did not go through. Check again and retry.", "কাজটি হয়নি। আবার দেখে চেষ্টা করুন।"))}</p>}
        <p className="demo-note" style={{ marginTop: "1rem" }}>{t(w("Closing does not mean a medical concern was resolved.", "বন্ধ করা মানে চিকিৎসার কোনো সমস্যা মিটে গেছে, তা নয়।"))}</p>
      </>}
  </CareFrame>;
}
