"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { ShonketRequest } from "@/lib/contracts/shonket-requests";
import { legacyListSchema, legacyPageSchema, legacyRequestSchema, shortRef } from "./care/care-data";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import styles from "./shonket.module.css";

export function MyRequests() {
  const { language, t } = useLanguage();
  const copy = translations.shonket;
  const [items, setItems] = useState<ShonketRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [paging, setPaging] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/care-requests?workflow=shonket&limit=50", { cache: "no-store" });
      const body = await response.json() as { data?: unknown; error?: { message?: string } };
      const parsed = legacyListSchema.safeParse(body.data);
      if (!response.ok || !parsed.success) throw new Error(t(copy.history.loadError));
      setItems(parsed.data);
      setCursor(parsed.data.length === 50
        ? JSON.stringify({ createdAt: parsed.data[parsed.data.length - 1].createdAt, id: parsed.data[parsed.data.length - 1].id }) : null);
    } catch { setError(t(copy.history.loadError)); }
    finally { setLoading(false); }
  }, [copy.history.loadError, t]);
  const [confirming, setConfirming] = useState("");
  const [busyId, setBusyId] = useState("");
  const stopGuard = useRef(false);
  async function stopSharing(id: string) {
    if (stopGuard.current) return;
    stopGuard.current = true; setBusyId(id); setError("");
    try {
      const response = await fetch(`/api/care-requests/${encodeURIComponent(id)}/shonket-revoke`, { method: "POST", cache: "no-store" });
      const body = await response.json() as { data?: unknown };
      const parsed = legacyRequestSchema.safeParse(body.data);
      // Success only when the server confirms sharing actually stopped.
      if (!response.ok || !parsed.success || parsed.data.id !== id || !parsed.data.consent?.revokedAt)
        throw new Error("revoke");
      setItems(current => current.map(item => item.id === id ? parsed.data : item));
      setConfirming("");
    } catch { setError(t(copy.history.revokeError)); }
    finally { setBusyId(""); stopGuard.current = false; }
  }
  async function loadMore() {
    if (!cursor || paging) return;
    setPaging(true);
    try {
      const response = await fetch(`/api/care-requests?workflow=shonket&limit=50&cursor=${encodeURIComponent(cursor)}`, { cache: "no-store" });
      const body = await response.json() as { data?: unknown };
      const parsed = legacyPageSchema.safeParse(body.data);
      if (!response.ok || !parsed.success) throw new Error("page");
      setItems(current => [...current, ...parsed.data.items.filter(item => !current.some(x => x.id === item.id))]);
      setCursor(parsed.data.nextCursor);
    } catch {
      setCursor(null);
      setError(t({ en: "Older requests cannot be loaded yet; the latest 50 are shown.",
        bn: "পুরোনো অনুরোধ এখনও আনা যাচ্ছে না; সর্বশেষ ৫০টি দেখানো হচ্ছে।" }));
    } finally { setPaging(false); }
  }
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  return <div className={styles.experience} lang={language}>
    <header className={styles.pageHeader}><p className={styles.eyebrow}>{t(copy.history.eyebrow)}</p><h1 id="shonket-screen-title" tabIndex={-1} className={`${styles.title} pro-editorial`}>{t(copy.history.title)}</h1><p className={styles.lead}>{t(copy.history.lead)}</p></header>
    <p className="rounded-field bg-pro-surface p-4 text-sm">{t(copy.history.demoProvider)}</p>
    {loading && <p role="status">{t(copy.history.loading)}</p>}
    {error && <p role="alert" className="rounded-field border border-pro-danger p-4 text-pro-danger">{error} <button type="button" className="pro-btn pro-btn-secondary" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
    {!loading && !error && items.length === 0 && <p className="rounded-card border border-pro-border p-5">{t(copy.history.empty)}</p>}
    <div className="grid max-w-3xl gap-4">{items.map(request => <article key={request.id} className="grid gap-3 rounded-card border border-pro-border p-4" aria-labelledby={`request-${request.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 id={`request-${request.id}`} className="text-lg font-semibold">{t(copy.values.status[request.status])}</h2><time dateTime={request.createdAt}>{new Date(request.createdAt).toLocaleString(language === "bn" ? "bn-BD" : "en-BD", { timeZone: "Asia/Dhaka" })}</time></div>
      <p><strong>{t(copy.history.requestId)}:</strong> {shortRef(request.id)} · {t({ en: "Demo provider", bn: "ডেমো সেবাদাতা" })}</p>
      <p><strong>{t(copy.history.concernTypes)}:</strong> {request.concernTypes.length ? request.concernTypes.map(value => t(copy.values.concerns[value])).join(", ") : t(copy.form.noneSelected)}</p>
      <p><strong>{t(copy.history.contact)}:</strong> {t(copy.values.method[request.method])}</p>
      <div><strong>{t(copy.history.message)}:</strong><p className="whitespace-pre-wrap">{request.message}</p></div>
      {request.consent && <p className="text-sm text-pro-muted">{t({ en: "No health records were shared — message only. Permission lasts 30 days from sending unless you stop it sooner. No SMS or phone notification is connected; check here for updates.", bn: "কোনো স্বাস্থ্য রেকর্ড শেয়ার হয়নি — শুধু বার্তা। আগে বন্ধ না করলে অনুমতি পাঠানোর দিন থেকে ৩০ দিন থাকে। কোনো SMS বা ফোন নোটিফিকেশন যুক্ত নেই; আপডেট এখানেই দেখুন।" })}</p>}
      {request.consent && <p role="status"><strong>{t(copy.history.sharing)}:</strong> {request.consent.revokedAt ? t(copy.history.stopped) : `${t(copy.history.endsOn)} ${new Date(request.consent.expiresAt).toLocaleDateString(language === "bn" ? "bn-BD" : "en-BD", { timeZone: "Asia/Dhaka" })}`}</p>}
      {request.consent && !request.consent.revokedAt && (confirming === request.id
        ? <span className="flex flex-wrap items-center gap-2"><span>{t({ en: "Stop sharing with the demo provider? This cannot be undone.", bn: "ডেমো সেবাদাতার সঙ্গে শেয়ার বন্ধ করবেন? এটা ফেরানো যাবে না।" })}</span>
            <button type="button" disabled={busyId === request.id} onClick={() => void stopSharing(request.id)} className="pro-btn pro-btn-secondary w-fit">{t(busyId === request.id ? { en: "Stopping…", bn: "থামানো হচ্ছে…" } : { en: "Yes, stop sharing", bn: "হ্যাঁ, শেয়ার বন্ধ করুন" })}</button>
            <button type="button" disabled={busyId === request.id} onClick={() => setConfirming("")} className="pro-btn pro-btn-secondary w-fit">{t({ en: "Keep sharing", bn: "শেয়ার রাখুন" })}</button></span>
        : <button type="button" onClick={() => setConfirming(request.id)} className="pro-btn pro-btn-secondary w-fit">{t(copy.history.stopSharing)}</button>)}
      {!request.consent && <p role="status">{t(copy.history.noPermission)}</p>}
      <ol className="grid gap-2 border-t border-pro-border pt-3" aria-label={t(copy.history.events)}>{request.events?.map(event => <li key={`${event.status}-${event.requestRevision}`}><strong>{t(copy.values.status[event.status])}</strong> · <time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString(language === "bn" ? "bn-BD" : "en-BD", { timeZone: "Asia/Dhaka" })}</time></li>)}</ol>
    </article>)}</div>
    {!loading && !error && <p className="text-sm text-pro-muted" role="status">{t({ en: `Showing ${items.length} loaded requests.`, bn: `আনা ${items.length.toLocaleString("bn-BD")}টি অনুরোধ দেখানো হচ্ছে।` })}
      {items.length >= 50 && cursor ? t({ en: " Older requests exist beyond these.", bn: " এগুলোর আগেও পুরোনো অনুরোধ আছে।" }) : ""}</p>}
    {cursor && <button type="button" onClick={() => void loadMore()} disabled={paging} className="pro-btn pro-btn-secondary w-fit">
      {t(paging ? { en: "Loading more…", bn: "আরও আনা হচ্ছে…" } : { en: "Show older requests", bn: "আগের অনুরোধ দেখুন" })}</button>}
    <button type="button" onClick={() => void load()} disabled={loading} className="pro-btn pro-btn-secondary w-fit"><RefreshCw size={17} aria-hidden="true" /> {t(copy.history.refresh)}</button>
  </div>;
}
