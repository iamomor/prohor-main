"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { ShonketRequest } from "@/lib/contracts/shonket-requests";
import { legacyListSchema, legacyRequestSchema, shortRef } from "./care/care-data";
import { providerRequestSchema } from "@/lib/contracts/bondhon";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import styles from "./shonket.module.css";

export function ProviderQueue() {
  const { language, t } = useLanguage();
  const copy = translations.shonket;
  const [items, setItems] = useState<ShonketRequest[]>([]);
  const [opened, setOpened] = useState<Record<string, ShonketRequest>>({});
  const [loading, setLoading] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [sessionChanged, setSessionChanged] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const ackKeys = useRef<Record<string, string>>({});
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/provider/requests?workflow=shonket&limit=50", { cache: "no-store" });
      const body = await response.json() as { data?: unknown; error?: { message?: string } };
      const parsed = legacyListSchema.safeParse(body.data);
      if (!response.ok || !parsed.success) {
        setSessionChanged([401, 403, 409].includes(response.status));
        throw new Error(t(copy.provider.loadError));
      }
      setSessionChanged(false); setLoadedOnce(true);
      setItems(parsed.data);
      setOpened(current => Object.fromEntries(Object.entries(current).flatMap(([id, detail]) => {
        const latest = parsed.data.find(item => item.id === id);
        return latest ? [[id, { ...detail, status: latest.status, revision: latest.revision, updatedAt: latest.updatedAt }]] : [];
      })));
    } catch { setError(t(copy.provider.loadError)); /* keep last confirmed list: error is not empty */ }
    finally { setLoading(false); }
  }, [copy.provider.loadError, t]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  async function openRequest(id: string) {
    if (busyId) return;
    setBusyId(id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/provider/requests/${encodeURIComponent(id)}/open`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = await response.json() as { data?: unknown; error?: { message?: string } };
      const parsed = legacyRequestSchema.safeParse(body.data);
      if (!response.ok || !parsed.success) throw new Error([401, 403, 409].includes(response.status)
        ? t({ en: "The signed-in account or role changed (for example in another tab). Sign in again as the provider, then retry.", bn: "সাইন-ইন করা অ্যাকাউন্ট বা ভূমিকা বদলে গেছে (যেমন অন্য ট্যাবে)। সেবাদাতা হিসেবে আবার সাইন ইন করে চেষ্টা করুন।" })
        : t(copy.provider.openError));
      setOpened(current => ({ ...current, [id]: parsed.data })); setItems(current => current.map(item => item.id === id ? parsed.data : item));
      setNotice(t(copy.provider.openConfirmed));
    } catch (cause) { setError(cause instanceof Error ? cause.message : t(copy.provider.openError)); }
    finally { setBusyId(""); }
  }
  async function acknowledge(request: ShonketRequest) {
    if (busyId) return;
    setBusyId(request.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/provider/requests/${encodeURIComponent(request.id)}/acknowledge`, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": (ackKeys.current[request.id] ??= crypto.randomUUID()) },
        body: JSON.stringify({ expectedRevision: request.revision }),
      });
      const body = await response.json() as { data?: unknown; error?: { message?: string } };
      const confirmed = providerRequestSchema.safeParse(body.data);
      if (!response.ok || !confirmed.success || confirmed.data.id !== request.id || confirmed.data.status !== "acknowledged")
        throw new Error([401, 403].includes(response.status)
          ? t({ en: "The signed-in account or role changed (for example in another tab). Sign in again as the provider, then retry.", bn: "সাইন-ইন করা অ্যাকাউন্ট বা ভূমিকা বদলে গেছে (যেমন অন্য ট্যাবে)। সেবাদাতা হিসেবে আবার সাইন ইন করে চেষ্টা করুন।" })
          : response.status === 409 ? t(copy.provider.changed) : t(copy.provider.ackError));
      setNotice(t(copy.provider.ackSaved));
      setOpened(current => ({ ...current, [request.id]: { ...request, status: "acknowledged", revision: confirmed.data.revision, updatedAt: confirmed.data.updatedAt } }));
      setItems(current => current.map(item => item.id === request.id
        ? { ...item, status: "acknowledged", revision: confirmed.data.revision, updatedAt: confirmed.data.updatedAt }
        : item));
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : t(copy.provider.ackError)); }
    finally { setBusyId(""); }
  }
  return <section className={`${styles.experience} border-y border-pro-border`} aria-labelledby="shonket-provider-title" lang={language}>
    <header className={styles.pageHeader}><p className={styles.eyebrow}>{t(copy.provider.eyebrow)}</p><h2 id="shonket-provider-title" className={styles.sectionTitle}>{t(copy.provider.title)}</h2><p className={styles.lead}>{t(copy.provider.lead)}</p></header>
    {notice && <p role="status" className="rounded-field bg-pro-success-soft p-3">{notice}</p>}
    {error && <p role="alert" className="rounded-field border border-pro-danger p-3 text-pro-danger">{sessionChanged && loadedOnce
      ? t({ en: "The signed-in account or role changed (for example, a mother account in another tab), so the list could not be refreshed. The requests below are the last confirmed list — nothing was removed. Sign in again as the provider, then refresh.", bn: "সাইন-ইন করা অ্যাকাউন্ট বা ভূমিকা বদলে গেছে (যেমন অন্য ট্যাবে মায়ের অ্যাকাউন্ট), তাই তালিকা আবার আনা যায়নি। নিচের অনুরোধগুলো শেষ নিশ্চিত তালিকা — কিছু সরানো হয়নি। সেবাদাতা হিসেবে আবার সাইন ইন করে রিফ্রেশ করুন।" })
      : error} <button type="button" className="pro-btn pro-btn-secondary" disabled={loading} onClick={() => void load()}>{t(copy.provider.refresh)}</button></p>}
    {loading && <p role="status">{t(copy.provider.loading)}</p>}
    {!loading && !error && loadedOnce && !items.length && <p className="rounded-card border border-pro-border p-4">{t(copy.provider.empty)}</p>}
    <ul className="border-t border-pro-border">{items.map(item => {
      const detail = opened[item.id];
      const waiting = item.status === "delivered";
      return <li key={item.id} className="grid gap-3 border-b border-pro-border py-4">
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-pro-surface font-bold text-pro-primary">{"র"}</span>
          <span className="min-w-0"><strong>{t(copy.provider.requestId)}</strong> <span className="text-sm text-pro-muted">{shortRef(item.id)} · {t({ en: "Demo provider", bn: "ডেমো সেবাদাতা" })}</span>
            <small className="block text-pro-muted"><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString(language === "bn" ? "bn-BD" : "en-BD", { timeZone: "Asia/Dhaka" })}</time></small></span>
          <span className={`rounded-full px-3 py-0.5 text-xs font-semibold ${waiting ? "bg-pro-warning-soft text-pro-warning" : "bg-pro-surface"}`}>{t(copy.values.status[item.status])}</span>
        </div>
        {!detail && <p className="text-sm text-pro-muted">{t({ en: "Message hidden until you open this request.", bn: "এই অনুরোধ না খোলা পর্যন্ত বার্তা লুকানো থাকে।" })}</p>}
        {!detail && <button type="button" className="pro-btn pro-btn-secondary w-fit" disabled={Boolean(busyId)} onClick={() => void openRequest(item.id)}>{busyId === item.id ? t(copy.provider.opening) : t(copy.provider.open)}</button>}
        {detail && <div className="grid gap-3 rounded-card bg-pro-surface p-4">
          <dl className="grid gap-2 sm:grid-cols-3">
            <div><dt className="text-sm text-pro-muted">{t(copy.provider.concernTypes)}</dt><dd className="font-semibold">{detail.concernTypes.length ? detail.concernTypes.map(value => t(copy.values.concerns[value])).join(", ") : t(copy.form.noneSelected)}</dd></div>
            <div><dt className="text-sm text-pro-muted">{t(copy.provider.onset)}</dt><dd className="font-semibold">{detail.onset ? t(copy.values.onset[detail.onset]) : t(copy.form.notSelected)}</dd></div>
            <div><dt className="text-sm text-pro-muted">{t(copy.provider.method)}</dt><dd className="font-semibold">{t(copy.values.method[detail.method === "call" ? "callProvider" : detail.method])}</dd></div>
          </dl>
          <div><strong>{t(copy.provider.message)}</strong><p className="whitespace-pre-wrap">{detail.message}</p></div>
          {detail.status === "delivered" && <button type="button" className="pro-btn pro-btn-primary w-fit" disabled={Boolean(busyId)} onClick={() => void acknowledge(detail)}>{busyId === detail.id ? t(copy.provider.saving) : t(copy.provider.acknowledge)}</button>}
          {detail.status === "acknowledged" && <p role="status" className="font-semibold">{t(copy.provider.acknowledged)}</p>}
        </div>}
      </li>;
    })}</ul>
    {loadedOnce && <p className="text-sm text-pro-muted" role="status">{t({ en: `Showing ${items.length} loaded requests${error ? " (last confirmed list)" : ""}.`, bn: `আনা ${items.length}টি অনুরোধ দেখানো হচ্ছে${error ? " (শেষ নিশ্চিত তালিকা)" : ""}।` })}
      {items.length === 50 ? t({ en: " Older requests beyond the latest 50 may not be shown.", bn: " সর্বশেষ ৫০টির আগের পুরোনো অনুরোধ হয়তো দেখানো হচ্ছে না।" }) : ""}</p>}
    <button type="button" className="pro-btn pro-btn-secondary w-fit" disabled={loading} onClick={() => void load()}><RefreshCw size={16} aria-hidden="true" /> {t(copy.provider.refresh)}</button>
  </section>;
}
