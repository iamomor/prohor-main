"use client";
// Provider inbox (doctor / health worker): list on the left, detail on the right, master-detail below 1024px.
// Coordinated requests can be acknowledged and answered; older Shonket rows can be opened and acknowledged only.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { careFetch, CareError } from "@/features/bondhon/client";
import { accommodations, fieldNames, recordNames } from "@/features/bondhon/bondhon-copy";
import { displayField } from "@/features/bondhon/bondhon-view";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import { bondhonDetailSchema, type BondhonDetail } from "@/lib/contracts/bondhon-detail";
import { providerRequestSchema, providerRequestSummarySchema, type SupportRequestStatus } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import type { ShonketRequest } from "@/lib/contracts/shonket-requests";
import { legacyListSchema, legacyPageSchema, legacyRequestSchema, shortRef } from "./care-data";
import { whenText } from "../CareHub";
import { CareFrame, bnDigits, w } from "./CareFrame";
import { Icon } from "./Icon";
import { SignOutButton } from "@/features/auth/SignOutButton";

type Summary = z.infer<typeof providerRequestSummarySchema>;
type Row = { id: string; kind: "coordinated" | "shonket"; status: SupportRequestStatus; message: string; createdAt: string; revision: number;
  method: "text" | "aac" | "call"; purpose?: string; expiresAt?: string; allowReplies?: boolean; concerns: ShonketRequest["concernTypes"]; onset: ShonketRequest["onset"] };
type Filter = "new" | "ack" | "replied" | "all";
const values = translations.shonket.values;
const bucket = (status: SupportRequestStatus): Filter | "closed" => status === "acknowledged" ? "ack" : status === "responded" ? "replied" : status === "closed" ? "closed" : "new";
const methodWords = { text: w("In writing", "লিখে"), aac: w("Talking board", "কথা বলার বোর্ড"), call: w("Phone call (mother's choice)", "ফোন কল (মায়ের পছন্দ)") };
const toRow = (r: Summary): Row => ({ id: r.id, kind: "coordinated", status: r.status, message: r.message, createdAt: r.createdAt, revision: r.revision, method: r.method,
  purpose: r.purpose, expiresAt: r.coordination?.expiresAt, allowReplies: r.coordination?.allowReplies, concerns: [], onset: null });
const fromShonket = (r: ShonketRequest): Row => ({ id: r.id, kind: "shonket", status: r.status, message: r.message, createdAt: r.createdAt, revision: r.revision, method: r.method,
  expiresAt: r.consent?.expiresAt, concerns: r.concernTypes, onset: r.onset });

export function ProviderInbox({ account, role }: { account: string; role: "doctor" | "health_worker" | "provider" }) {
  const { language, t } = useLanguage();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [partial, setPartial] = useState(false);
  const [filter, setFilter] = useState<Filter>("new");
  const [selected, setSelected] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const openItem = useRef<HTMLButtonElement>(null);
  const detailHeading = useRef<HTMLElement>(null);
  const [detail, setDetail] = useState<BondhonDetail | null>(null);
  const [detailState, setDetailState] = useState<"idle" | "loading" | "failed">("idle");
  const [busy, setBusy] = useState<"" | "ack" | "send" | "open">("");
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [reply, setReply] = useState("");
  const [writing, setWriting] = useState(false);
  const [coordinatedCursor, setCoordinatedCursor] = useState<string | null>(null);
  const [legacyCursor, setLegacyCursor] = useState<string | null>(null);
  const [legacyCapped, setLegacyCapped] = useState(false);
  const [paging, setPaging] = useState(false);
  const [openedBodies, setOpenedBodies] = useState<Record<string, string>>({});
  const drafts = useRef<Record<string, string>>({});
  const sendGuard = useRef(false);
  const sendKey = useRef<{ key: string; rowId: string; text: string } | null>(null);
  const [now, setNow] = useState(0);
  const n = (value: number) => bnDigits(value, language);

  const load = useCallback(async () => {
    const [coordinated, shonket] = await Promise.allSettled([
      careFetch("/api/provider/requests?limit=50", pageSchema(providerRequestSummarySchema), account),
      careFetch("/api/provider/requests?workflow=shonket&limit=50", legacyListSchema, account),
    ]);
    if (coordinated.status === "rejected" && shonket.status === "rejected") { setFailed(true); return; }
    const legacy = shonket.status === "fulfilled" ? shonket.value : [];
    setCoordinatedCursor(coordinated.status === "fulfilled" ? coordinated.value.nextCursor : null);
    setLegacyCapped(legacy.length === 50);
    setLegacyCursor(legacy.length === 50
      ? JSON.stringify({ createdAt: legacy[legacy.length - 1].createdAt, id: legacy[legacy.length - 1].id }) : null);
    const all = [...(coordinated.status === "fulfilled" ? coordinated.value.items.map(toRow) : []), ...legacy.map(fromShonket)]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    setRows(all); setFailed(false); setPartial(coordinated.status === "rejected" || shonket.status === "rejected");
  }, [account]);
  useEffect(() => { window.setTimeout(() => setNow(Date.now()), 0); void Promise.resolve().then(load); const tick = window.setInterval(() => setNow(Date.now()), 30_000); const poll = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000); return () => { window.clearInterval(tick); window.clearInterval(poll); }; }, [load]);
  async function loadMore() {
    if (paging) return;
    setPaging(true);
    try {
      const pages: Row[][] = [];
      if (coordinatedCursor) {
        const page = await careFetch(`/api/provider/requests?limit=50&cursor=${encodeURIComponent(coordinatedCursor)}`,
          pageSchema(providerRequestSummarySchema), account);
        setCoordinatedCursor(page.nextCursor); pages.push(page.items.map(toRow));
      }
      if (legacyCursor) {
        try {
          const page = await careFetch(`/api/provider/requests?workflow=shonket&limit=50&cursor=${encodeURIComponent(legacyCursor)}`,
            legacyPageSchema, account);
          setLegacyCursor(page.nextCursor); setLegacyCapped(page.nextCursor !== null);
          pages.push(page.items.map(fromShonket));
        } catch { setLegacyCursor(null); /* pre-migration: cap note stays honest */ }
      }
      setRows(previous => {
        const merged = new Map((previous ?? []).map(row => [row.id, row]));
        pages.flat().forEach(row => { if (!merged.has(row.id)) merged.set(row.id, row); });
        return [...merged.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      });
    } catch { setProblem("page"); }
    finally { setPaging(false); }
  }

  const list = (rows ?? []).filter(r => filter === "all" || bucket(r.status) === filter);
  // Nothing is auto-selected: a message body shows only after explicit open.
  const current = (rows ?? []).find(r => r.id === selected);
  const count = (f: Filter) => (rows ?? []).filter(r => bucket(r.status) === f).length;

  const loadDetail = useCallback(async (row: Row, keep = false) => {
    if (!keep) { setDetail(null); setReply(drafts.current[row.id] ?? ""); setWriting(Boolean(drafts.current[row.id])); }
    setProblem("");
    if (row.kind !== "coordinated") return;
    // A background re-check after acknowledge/reply must not paint
    // "checking current access…" over the success she just saw.
    if (!keep) setDetailState("loading");
    try { setDetail(await careFetch(`/api/care-requests/${encodeURIComponent(row.id)}/coordination`, bondhonDetailSchema, account)); setDetailState("idle"); }
    catch { setDetailState("failed"); }
  }, [account]);
  const currentId = current?.id;
  useEffect(() => { if (current) void Promise.resolve().then(() => loadDetail(current)); }, [currentId]); // eslint-disable-line react-hooks/exhaustive-deps -- reload only when the selected request changes

  async function acknowledge(row: Row) {
    if (busy) return;
    setBusy("ack"); setProblem(""); setNotice("");
    try {
      const revision = detail?.request.revision ?? row.revision;
      const response = await fetch(`/api/provider/requests/${encodeURIComponent(row.id)}/acknowledge`, { method: "POST", cache: "no-store", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID(), "X-Prohor-Account": account }, body: JSON.stringify({ expectedRevision: revision }) });
      if (!response.ok) throw new CareError(response.status);
      const updated = providerRequestSchema.safeParse(await response.json().catch(() => null));
      const status = updated.success ? updated.data.status : "acknowledged" as const;
      const nextRevision = updated.success ? updated.data.revision : row.revision + 1;
      setRows(previous => previous?.map(item => item.id === row.id ? { ...item, status, revision: nextRevision } : item) ?? previous);
      if (updated.success) setDetail(previous => previous && previous.request.id === row.id ? { ...previous, request: updated.data } : previous);
      /* keep her place: do not hijack the filter on acknowledge */
      setNotice(t(w("Acknowledged. The mother now sees “Acknowledged”.", "প্রাপ্তি স্বীকার হয়েছে। মা এখন “প্রাপ্তি স্বীকার করা হয়েছে” দেখছেন।")));
      void load(); void loadDetail({ ...row, status }, true);
    } catch (cause) { setProblem(cause instanceof CareError && cause.status === 409 ? "changed" : "ack"); } finally { setBusy(""); }
  }
  async function openShonket(row: Row) {
    if (busy) return;
    setBusy("open"); setProblem("");
    try {
      const response = await fetch(`/api/provider/requests/${encodeURIComponent(row.id)}/open`, { method: "POST", cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Prohor-Account": account }, body: "{}" });
      const body = await response.json().catch(() => null) as { data?: unknown } | null;
      const parsed = legacyRequestSchema.safeParse(body?.data);
      if (!response.ok || !parsed.success || parsed.data.id !== row.id) throw new CareError(response.status || 503);
      setOpenedBodies(previous => ({ ...previous, [row.id]: parsed.data.message }));
      setRows(previous => previous?.map(item => item.id === row.id
        ? { ...item, status: parsed.data.status, revision: parsed.data.revision } : item) ?? previous);
    } catch { setProblem("open"); } finally { setBusy(""); }
  }
  async function sendReply(event: FormEvent<HTMLFormElement>, row: Row) {
    event.preventDefault();
    if (!detail || !reply.trim() || busy || sendGuard.current) return;
    sendGuard.current = true;
    setBusy("send"); setProblem(""); setNotice("");
    const first = detail.request.status === "acknowledged" && !detail.messages.some(m => m.sender === "provider");
    const body = { expectedRevision: detail.request.revision, message: reply.trim() };
    if (!sendKey.current || sendKey.current.rowId !== row.id || sendKey.current.text !== body.message)
      sendKey.current = { key: crypto.randomUUID(), rowId: row.id, text: body.message };
    const key = sendKey.current.key;
    try {
      if (first) {
        const updated = await careFetch(`/api/provider/requests/${encodeURIComponent(row.id)}/respond`, providerRequestSchema, account, { post: true, key, body });
        setRows(previous => previous?.map(item => item.id === row.id ? { ...item, status: updated.status, revision: updated.revision } : item) ?? previous);
        setDetail(previous => previous ? { ...previous, request: updated,
          messages: [...previous.messages, { id: `local-${updated.revision}`, sender: "provider" as const, message: body.message, sentAt: updated.updatedAt, simulated: true }] } : previous);
      } else {
        const updated = await careFetch(`/api/care-requests/${encodeURIComponent(row.id)}/messages`, bondhonDetailSchema, account, { post: true, key, body });
        setDetail(updated);
        setRows(previous => previous?.map(item => item.id === row.id ? { ...item, status: updated.request.status, revision: updated.request.revision } : item) ?? previous);
      }
      setReply(""); setWriting(false); delete drafts.current[row.id]; sendKey.current = null;
      setNotice(t(w("Reply sent. The mother sees it on her request.", "উত্তর পাঠানো হয়েছে। মা তাঁর অনুরোধে এটা দেখবেন।")));
      void load(); // background reconcile; counts/thread already updated above
    } catch (cause) { setProblem(cause instanceof CareError && cause.status === 409 ? "changed" : "send"); /* draft kept for retry */ }
    finally { setBusy(""); sendGuard.current = false; }
  }

  const lab = { new: [w("New", "নতুন"), "w"], ack: [w("Acknowledged", "স্বীকার করা"), "ok"], replied: [w("Replied", "উত্তর দেওয়া"), "in"], all: [w("All", "সব"), "n"] } as const;
  const sheetRow = { href: "/provider", icon: "inbox" as const, title: w("Mothers' requests", "মায়েদের অনুরোধ") };
  const accessOn = (r: Row) => !r.expiresAt || Date.parse(r.expiresAt) > now;
  const canReply = !!current && current.kind === "coordinated" && !!detail && accessOn(current) && detail.request.coordination?.allowReplies !== false
    && (current.status === "acknowledged" || current.status === "responded");

  return <CareFrame layout="wide" mother={false} sheet={{ name: t(role === "doctor" ? w("Doctor", "ডাক্তার") : role === "health_worker" ? w("Community health worker", "কমিউনিটি স্বাস্থ্যকর্মী") : w("Care provider", "সেবাদাতা")), here: [sheetRow], linked: [],
    settings: [{ href: "/account", icon: "access", title: w("Accessibility", "অ্যাক্সেসিবিলিটি"), sub: w("Text size, colour, contrast", "লেখার আকার, রং, কনট্রাস্ট") }] }}>
    <div className="sec-h"><div><h2 className="h-l" id="h1" tabIndex={-1}>{t(w("Mothers' requests", "মায়েদের অনুরোধ"))}</h2>
      <p className="lead">{t(w("Recent Shonket and Bondhon requests that mothers sent to you. Access depends on each mother’s permission.", "মায়েরা আপনাকে সংকেত ও বন্ধনে সম্প্রতি যে অনুরোধগুলো পাঠিয়েছেন। প্রতিটি মায়ের অনুমতি অনুযায়ী তা দেখা যাবে।"))}</p></div>
      <span className="row"><button type="button" className="btn s" onClick={() => { void load(); if (current) void loadDetail(current); }}><Icon name="refresh" size="sm" />{t(w("Check again", "আবার দেখুন"))}</button><SignOutButton className="btn s" /></span></div>
    <div className="chips" style={{ marginTop: "1rem" }}>{(["new", "ack", "replied", "all"] as const).map(f => <button type="button" className="chip" key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
      {t(lab[f][0])}{f !== "all" ? ` · ${n(count(f))}` : ""}</button>)}</div>
    {partial && !failed && <p className="note w" role="status">{t(w("Some requests could not be loaded. Check again to refresh both queues.", "কিছু অনুরোধ আনা যায়নি। দুই তালিকা আবার আনতে আবার দেখুন।"))}</p>}
    {failed ? <p className="note e" style={{ marginTop: "1rem" }} role="alert"><Icon name="alert" size="sm" /><span>{t(w("The list could not be loaded.", "তালিকা আনা যায়নি।"))}</span></p>
      : rows === null ? <p className="muted" role="status" style={{ marginTop: "1rem" }}>{t(w("Loading…", "আনা হচ্ছে…"))}</p>
      : <div className={`inbox${showDetail ? " detail" : ""}`}>
        {list.length ? <ul className="ilist" role="list">{list.map(r => <li key={r.id}><button type="button" className="iitem" aria-current={r.id === current?.id}
          onClick={event => { openItem.current = event.currentTarget; setSelected(r.id); setShowDetail(true); setNotice(""); requestAnimationFrame(() => detailHeading.current?.focus()); }}>
          <span className="t"><span className="av soft" style={{ width: 30, height: 30, fontSize: ".85rem" }}>{t(w("M", "মা"))}</span><b>{t(w("Mother", "মা"))} · {shortRef(r.id)}</b><span className={`tag ${r.status === "closed" ? "n" : lab[bucket(r.status) as Filter][1]}`}>{t(r.status === "closed" ? w("Closed", "বন্ধ") : lab[bucket(r.status) as Filter][0])}</span></span>
          <small>{r.kind === "shonket"
            ? (r.concerns.map(c => t(values.concerns[c])).join(", ") || t(w("Shonket request", "সংকেত অনুরোধ")))
            : t(methodWords[r.method])} · {t(w("message shows after you open it", "খুললে বার্তা দেখা যাবে"))}</small>
          <small>{whenText(r.createdAt, language)}{r.expiresAt ? ` · ${t(w("permission until", "অনুমতি"))} ${whenText(r.expiresAt, language)}${language === "bn" ? " পর্যন্ত" : ""}` : ""}</small></button></li>)}</ul>
          : <p className="ilist muted" style={{ padding: "1rem" }}>{t(w("Nothing in this group.", "এই ভাগে কিছু নেই।"))}</p>}
        {current && <article className="idetail" tabIndex={-1} ref={detailHeading} aria-label={t(w("Request details", "অনুরোধের বিস্তারিত"))}>
          <button type="button" className="back qback" onClick={() => { setShowDetail(false); requestAnimationFrame(() => openItem.current?.focus()); }}><Icon name="arrowl" size="sm" />{t(w("All requests", "সব অনুরোধ"))}</button>
          <div className="row"><span className="av soft">{t(w("M", "মা"))}</span><div style={{ flex: 1 }}><b style={{ fontSize: "1.15rem" }}>{t(w("Mother", "মা"))} · {shortRef(current.id)}</b>
            <p className="small muted">{whenText(current.createdAt, language)} · {t(current.status === "submitted" ? w("Not opened yet", "এখনও খোলা হয়নি") : w("Delivered to your queue", "আপনার তালিকায় পৌঁছেছে"))}</p></div>
            {(detail?.request.coordination?.expiresAt ?? current.expiresAt) && <span className="tag n"><Icon name="clock" size="sm" />{t(w("Permission until ", "অনুমতি "))}{whenText(detail?.request.coordination?.expiresAt ?? current.expiresAt!, language)}{language === "bn" ? " পর্যন্ত" : ""}</span>}</div>
          {current.kind === "coordinated"
            ? detail
              ? <div className="bubble" style={{ marginTop: "1.2rem", background: "var(--paper)", boxShadow: "none" }}>{detail.request.message}</div>
              : <p className="muted" role="status" style={{ marginTop: "1.2rem" }}>{t(detailState === "failed"
                  ? w("The message could not be loaded. It is not shown from the list.", "বার্তাটি আনা যায়নি। তালিকা থেকে তা দেখানো হয় না।")
                  : w("Loading the message…", "বার্তা আনা হচ্ছে…"))}</p>
            : openedBodies[current.id]
              ? <div className="bubble" style={{ marginTop: "1.2rem", background: "var(--paper)", boxShadow: "none" }}>{openedBodies[current.id]}</div>
              : <p className="muted" style={{ marginTop: "1.2rem" }}>{t(w("The message is hidden until you open this request. Opening tells the mother it was delivered.", "এই অনুরোধ না খোলা পর্যন্ত বার্তা লুকানো থাকে। খুললে মা জানবেন তা পৌঁছেছে।"))}</p>}
          <dl className="facts">
            {current.kind === "shonket" ? <><div><dt>{t(w("About", "কী নিয়ে"))}</dt><dd>{current.concerns.map(c => t(values.concerns[c])).join(", ") || t(w("Not chosen", "বাছা হয়নি"))}</dd></div>
              <div><dt>{t(w("Since", "কবে থেকে"))}</dt><dd>{current.onset ? t(values.onset[current.onset]) : t(w("Not chosen", "বাছা হয়নি"))}</dd></div></>
              : <div><dt>{t(w("Topic", "বিষয়"))}</dt><dd>{current.purpose ?? "—"}</dd></div>}
            <div><dt>{t(w("Wants answers", "উত্তর চান"))}</dt><dd>{t(methodWords[current.method])}</dd></div>
            {detail?.request.coordination && <div><dt>{t(w("Support asked", "চাওয়া সুবিধা"))}</dt><dd>{detail.request.coordination.accommodations.map(a => t(accommodations[a])).join(", ") || t(w("None", "নেই"))}</dd></div>}
            {detail && "consentedRecords" in detail.request && <div><dt>{t(w("Records shared", "শেয়ার করা নথি"))}</dt><dd>{detail.request.consentedRecords.length
              ? detail.request.consentedRecords.map(record => t(recordNames[record.type])).join(", ")
              : t(w("None", "নেই"))}</dd></div>}
          </dl>
          {detail && "consentedRecords" in detail.request && (detail.request.consentedRecords.length > 0
            ? <div style={{ marginTop: "1rem", overflowX: "auto" }} role="region" aria-label={t(w("Approved information table", "অনুমোদিত তথ্যের ছক"))}>
              <p className="small muted">{t(w("Exactly what the mother shared with you", "মা ঠিক যা শেয়ার করেছেন"))}{detail.request.coordination?.expiresAt ? ` · ${t(w("permission until", "অনুমতি"))} ${whenText(detail.request.coordination.expiresAt, language)}${language === "bn" ? " পর্যন্ত" : ""}` : ""}</p>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".9rem" }}>
                <thead><tr><th scope="col" style={{ textAlign: "start", padding: ".6rem" }}>{t(w("Approved information", "মা যা দেখার অনুমতি দিয়েছেন"))}</th><th scope="col" style={{ textAlign: "start", padding: ".6rem" }}>{t(w("Value", "মান"))}</th><th scope="col" style={{ textAlign: "start", padding: ".6rem" }}>{t(w("Date", "তারিখ"))}</th><th scope="col" style={{ textAlign: "start", padding: ".6rem" }}>{t(w("Source", "উৎস"))}</th></tr></thead>
                <tbody>{detail.request.consentedRecords.map(record => {
                  const fields = Object.entries(record.fields);
                  const date = fields.find(([name]) => ["observedAt", "documentedAt", "occurredAt", "birthDate"].includes(name));
                  const source = fields.find(([name]) => name === "provenance");
                  const values = fields.filter(([name]) => name !== date?.[0] && name !== "provenance");
                  return <tr key={record.id}><th scope="row" style={{ textAlign: "start", padding: ".6rem", verticalAlign: "top" }}>{t(recordNames[record.type])}</th>
                    <td style={{ padding: ".6rem", verticalAlign: "top" }}>{values.length ? <dl>{values.map(([name, value]) => <div key={name}><dt className="small muted">{t(fieldNames[name] ?? w(name, name))}</dt><dd style={{ margin: 0 }}>{displayField(name, value, language)}</dd></div>)}</dl> : "—"}</td>
                    <td style={{ padding: ".6rem", verticalAlign: "top" }}>{date ? displayField(date[0], date[1], language) : "—"}</td>
                    <td style={{ padding: ".6rem", verticalAlign: "top" }}>{source ? displayField(source[0], source[1], language, "provider") : "—"}</td></tr>;
                })}</tbody></table>
              <p className="small muted">{t(w("Not shared with you: anything not listed above. To see more, the mother must send a new request.", "আপনার সঙ্গে শেয়ার হয়নি: ওপরে যা নেই তা। আরও দেখতে হলে মাকে নতুন অনুরোধ পাঠাতে হবে।"))}</p>
            </div>
            : <p className="small muted" style={{ marginTop: ".8rem" }}>{t(role === "health_worker"
              ? w("Health records shared in Bondhon go to doctors only, so none are shown here.", "বন্ধনে শেয়ার করা স্বাস্থ্য রেকর্ড শুধু ডাক্তারের কাছে যায়, তাই এখানে দেখানো হয় না।")
              : w("No health records were shared with this request — message only.", "এই অনুরোধে কোনো স্বাস্থ্য রেকর্ড শেয়ার হয়নি — শুধু বার্তা।"))}</p>)}
          <p className="note w" style={{ marginTop: "1.2rem" }}><Icon name="alert" size="sm" /><span>{t(w("If the message has a danger sign, tell the mother to call 999 now and go to hospital. This is not an emergency service.", "বার্তায় বিপদচিহ্ন থাকলে মাকে এখনই ৯৯৯-এ কল করে হাসপাতালে যেতে বলুন। এটা জরুরি সেবা নয়।"))}</span></p>
          {detailState === "loading" && <p className="small muted" role="status" style={{ marginTop: ".8rem" }}>{t(w("Checking current access…", "বর্তমান অনুমতি যাচাই হচ্ছে…"))}</p>}
          {detailState === "failed" && <p className="note e" role="status" style={{ marginTop: ".8rem" }}><Icon name="alert" size="sm" /><span>{t(w("Access ended or could not be checked. Refresh to verify.", "প্রবেশ শেষ বা যাচাই করা যায়নি। আবার দেখুন।"))}</span></p>}
          {detail && detail.messages.length > 0 && <ol className="thread">{detail.messages.map(m => <li key={m.id} className={m.sender === "provider" ? "me" : "them"}>
            <small>{m.sender === "provider" ? t(w("You", "আপনি")) : t(w("Mother", "মা"))} · {whenText(m.sentAt, language)}</small><div className="bubble">{m.message}</div></li>)}</ol>}
          {notice && <p className="note q" role="status" style={{ marginTop: "1rem" }}><Icon name="check" size="sm" /><span>{notice}</span></p>}
          <div className="row" style={{ marginTop: "1.2rem" }}>
            {current.kind === "shonket" && current.status === "submitted" && <button type="button" className="btn s" disabled={busy === "open"} onClick={() => void openShonket(current)}><Icon name="eye" size="sm" />{t(w("Open (mother sees “Delivered”)", "খুলুন (মা দেখবেন “পৌঁছেছে”)"))}</button>}
            {current.status === "delivered" ? <button type="button" className="btn p" disabled={busy === "ack"} onClick={() => void acknowledge(current)}><Icon name="check" size="sm" />{t(busy === "ack" ? w("Saving…", "রাখা হচ্ছে…") : w("Acknowledge receipt", "প্রাপ্তি স্বীকার করুন"))}</button>
              : current.status === "closed" ? <span className="tag n">{t(w("Closed by the mother", "মা বন্ধ করেছেন"))}</span>
              : current.status !== "submitted" && <span className="tag ok"><Icon name="check" size="sm" />{t(w("You acknowledged it", "প্রাপ্তি স্বীকার করেছেন"))}</span>}
            {current.kind === "shonket" ? <span className="small muted">{t(w("Older Shonket request: replies are not available. Ask the mother to send a new request.", "পুরোনো সংকেত অনুরোধ: এতে উত্তর দেওয়া যায় না। মাকে নতুন অনুরোধ পাঠাতে বলুন।"))}</span>
              : detail?.request.coordination?.allowReplies === false ? <span className="small muted">{t(w("The mother did not allow replies", "মা উত্তরের অনুমতি দেননি"))}</span>
              : current.status === "submitted" ? <span className="small muted">{t(w("This request is saved but not delivered to your queue yet. Check again in a moment.", "অনুরোধটি রাখা আছে, এখনও আপনার তালিকায় পৌঁছায়নি। একটু পরে আবার দেখুন।"))}</span>
              : canReply ? !writing && <button type="button" className="btn s" onClick={() => setWriting(true)}><Icon name="chat" size="sm" />{t(w("Write a reply", "উত্তর লিখুন"))}</button>
              : current.status === "delivered" && <span className="small muted">{t(w("Acknowledge first, then you can reply", "আগে প্রাপ্তি স্বীকার করুন, তারপর উত্তর দিতে পারবেন"))}</span>}
          </div>
          {canReply && writing && <form className="composer" style={{ marginTop: "1rem" }} onSubmit={event => void sendReply(event, current)}>
            <label className="sr" htmlFor="sk-provider-reply">{t(w("Your reply", "আপনার উত্তর"))}</label>
            <textarea id="sk-provider-reply" autoFocus maxLength={2000} value={reply} onChange={event => { setReply(event.target.value); drafts.current[current.id] = event.target.value; }} style={{ minHeight: 110 }}
              placeholder={t(w("Write your reply to the mother. If anything is urgent, tell her to call 999.", "মাকে উত্তর লিখুন। জরুরি কিছু হলে ৯৯৯-এ কল করতে বলুন।"))} />
            <div className="tools"><span className="count">{n(reply.length)}/{n(2000)}</span><span className="grow" />
              <button type="button" className="btn g" onClick={() => setWriting(false)}>{t(w("Cancel", "বাতিল"))}</button>
              {!reply.trim() && <span className="small muted">{t(w("Write your reply first.", "আগে উত্তর লিখুন।"))}</span>}<button type="submit" className="btn p" disabled={!reply.trim() || busy === "send"}><Icon name="send" size="sm" />{t(busy === "send" ? w("Sending…", "পাঠানো হচ্ছে…") : w("Send reply", "উত্তর পাঠান"))}</button></div></form>}
          {problem && <p className="err" role="alert"><Icon name="alert" size="sm" />{t(problem === "changed" ? w("The request changed. Check again, then retry.", "অনুরোধটি বদলেছে। আবার দেখে চেষ্টা করুন।") : w("That did not go through. Retry.", "কাজটি হয়নি। আবার চেষ্টা করুন।"))}</p>}
        </article>}
      </div>}
    {rows !== null && !failed && !current && list.length > 0 &&
      <p className="muted" role="status" style={{ marginTop: "1rem" }}>{t(w("Choose a request to open it. No message is shown before that.", "খুলতে একটি অনুরোধ বাছুন। তার আগে কোনো বার্তা দেখানো হয় না।"))}</p>}
    <p className="small muted" role="status" style={{ marginTop: ".6rem" }}>{t(w(
      `Showing ${n((rows ?? []).length)} loaded requests.`, `আনা ${n((rows ?? []).length)}টি অনুরোধ দেখানো হচ্ছে।`))}
      {legacyCapped ? t(w(" Older Shonket requests beyond the latest 50 may not be shown.", " সর্বশেষ ৫০টির আগের পুরোনো সংকেত অনুরোধ হয়তো দেখানো হচ্ছে না।")) : ""}</p>
    {(coordinatedCursor || legacyCursor) && rows !== null && !failed &&
      <div className="row" style={{ marginTop: ".6rem" }}><button type="button" className="btn s" disabled={paging} onClick={() => void loadMore()}>
        {t(paging ? w("Loading more…", "আরও আনা হচ্ছে…") : w("Show older requests", "আগের অনুরোধ দেখুন"))}</button>
        {problem === "page" && <span className="err" role="alert">{t(w("Older requests could not be loaded. Try again.", "আগের অনুরোধ আনা যায়নি। আবার চেষ্টা করুন।"))}</span>}</div>}
    <p className="demo-note" style={{ marginTop: "1.4rem" }}>{t(w("Demo accounts and synthetic data. No real patient information.", "ডেমো অ্যাকাউন্ট ও কৃত্রিম ডেটা। আসল রোগীর তথ্য নেই।"))}</p>
  </CareFrame>;
}
