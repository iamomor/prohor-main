"use client";

import { ArrowRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppCard } from "@/components/ui/AppCard";
import { readRequestIds } from "@/features/bondhon/request-history";
import { RequestTracker } from "@/features/bondhon/RequestTracker";
import { supportRequestSchema, type SupportRequest } from "@/lib/contracts/bondhon";
import { bondhonDetailSchema } from "@/lib/contracts/bondhon-detail";
import { fieldNames, recordNames } from "@/features/bondhon/bondhon-copy";
import { shortRef } from "./care/care-data";
import { CareRequestEmpty } from "./CareRequestEmpty";
import styles from "./shonket.module.css";

const methodLabels = { text: "Text message", aac: "Talking board", call: "Phone call (stated preference)" } as const;

/** Shows only what the server returned for this account's request; never a local guess. */
export function RequestStatus({ requestId }: { requestId?: string }) {
  const [id, setId] = useState(requestId);
  const [resolved, setResolved] = useState(Boolean(requestId));
  // Fallback to this device's latest request after hydration (localStorage is client-only).
  useEffect(() => { if (!requestId) void Promise.resolve().then(() => { setId(readRequestIds()[0]); setResolved(true); }); }, [requestId]);
  const [request, setRequest] = useState<SupportRequest | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [grants, setGrants] = useState<{ label: string; fields: string[]; expiresAt: string; revokedAt: string | null }[] | null>(null);
  const [grantsFailed, setGrantsFailed] = useState(false);
  const closeKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const response = await fetch(`/api/care-requests/${encodeURIComponent(id)}`, { cache: "no-store" });
      const body = await response.json().catch(() => ({})) as { data?: unknown; error?: { message?: string } };
      const parsed = supportRequestSchema.safeParse(body.data);
      if (!response.ok || !parsed.success) throw new Error([401, 403, 409].includes(response.status)
        ? "The signed-in account or role changed (for example in another tab), so the status could not be checked here. Sign in again as this account, then try again."
        : body.error?.message ?? "This request could not be loaded.");
      setRequest(parsed.data); setError("");
      // Exact shared records (titles + fields + expiry), or honest unknown.
      try {
        const detailResponse = await fetch(`/api/care-requests/${encodeURIComponent(id)}/coordination`, { cache: "no-store" });
        const detailBody = await detailResponse.json().catch(() => ({})) as { data?: unknown };
        const detail = bondhonDetailSchema.safeParse(detailBody.data);
        if (!detailResponse.ok || !detail.success) throw new Error("detail");
        setGrants(detail.data.grants.map(grant => ({
          label: recordNames[grant.record.type].en,
          fields: grant.record.fields.map(f => fieldNames[f]?.en ?? f),
          expiresAt: grant.expiresAt, revokedAt: grant.revokedAt })));
        setGrantsFailed(false);
      } catch { setGrants(null); setGrantsFailed(true); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Status could not be checked. Try again."); }
  }, [id]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function close() {
    if (!request || busy) return;
    setBusy(true); setError("");
    closeKey.current ??= crypto.randomUUID();
    try {
      const response = await fetch(`/api/care-requests/${request.id}/close`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": closeKey.current }, body: JSON.stringify({ expectedRevision: request.revision }) });
      const body = await response.json().catch(() => ({})) as { data?: unknown; error?: { message?: string } };
      const parsed = supportRequestSchema.safeParse(body.data);
      if (!response.ok || !parsed.success || parsed.data.id !== request.id || parsed.data.status !== "closed")
        throw new Error(body.error?.message ?? "The request could not be closed, so nothing changed.");
      closeKey.current = null; setConfirming(false);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The request could not be closed."); }
    finally { setBusy(false); }
  }

  if (!resolved) return <p role="status">Checking status…</p>;
  if (!id) return <CareRequestEmpty screen="status" />;
  const closed = request?.status === "closed";
  // Heading derives exactly from the server-returned status. "Delivered"
  // means it reached the demo care queue — never that a provider opened
  // or acknowledged it; only the acknowledged/responded states say so.
  const heading = !request ? (error ? "Status unknown — it could not be loaded" : "Checking status…")
    : request.status === "submitted" ? "Request saved in PROHOR — not yet delivered to the demo care queue"
    : request.status === "delivered" ? "Delivered to the demo care queue — not yet acknowledged"
    : request.status === "acknowledged" ? "A provider acknowledged your request"
    : request.status === "responded" ? "A provider replied to your request"
    : "This request is closed";

  return (
    <div className={styles.experience}>
      <header className={styles.pageHeader}>
        <p className={styles.eyebrow}>STEP 3 OF 3 · STATUS</p>
        <h1 id="shonket-screen-title" tabIndex={-1} className={`${styles.title} pro-editorial`}>Your request status</h1>
        <p className={styles.lead}>This is the status saved in PROHOR. It changes only when the provider acts. Refresh to check again.</p>
      </header>
      <AppCard as="section" className={styles.statusCard} aria-labelledby="request-status-heading">
        <div className="grid gap-4">
          <h2 id="request-status-heading" className={styles.cardTitle}>{heading}</h2>
          {!request && !error && <p role="status">Checking status…</p>}
          {error && <p role="alert" className="text-pro-danger">{error} This does not mean the request was not sent. <button type="button" className="pro-btn pro-btn-secondary" onClick={() => void load()}>Try again</button></p>}
          {request && <>
            <div role="status" aria-live="polite"><RequestTracker status={request.status} updatedAt={request.updatedAt} /></div>
            <dl className={styles.reviewList}>
              <div><dt>Message</dt><dd className={styles.userMessage}>{request.message}</dd></div>
              <div><dt>Preferred method</dt><dd>{methodLabels[request.method]}</dd></div>
              <div><dt>Why</dt><dd>{request.purpose}</dd></div>
              <div><dt>Records shared</dt><dd>{grantsFailed
                ? "Could not be loaded — unknown, not none."
                : grants === null ? "Loading…"
                : grants.length === 0 ? "None — message only."
                : <ul>{grants.map((grant, index) => <li key={index}>{grant.label}: {grant.fields.join(", ")} · {grant.revokedAt ? "stopped" : `until ${new Date(grant.expiresAt).toLocaleString("en-GB")}`}</li>)}</ul>}</dd></div>
              {request.coordination && <div><dt>Permission ends</dt><dd>{new Date(request.coordination.expiresAt).toLocaleString("en-GB")}. Closing or revoking ends future access sooner.</dd></div>}
              <div><dt>Reference</dt><dd>{shortRef(request.id)} · Demo provider</dd></div>
            </dl>
          </>}
          <p className="text-sm text-pro-muted">The provider is a demo account with synthetic data, not a real clinician or emergency service. No SMS or phone notification is connected; check here for updates. For an emergency, call 999.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void load()} className="pro-btn pro-btn-secondary"><RefreshCw size={17} aria-hidden="true" /> Refresh status</button>
            {request && !closed && (confirming
              ? <span className="flex flex-wrap items-center gap-2"><span>Close this request and stop sharing with the demo provider? This cannot be undone.</span>
                  <button type="button" onClick={() => void close()} disabled={busy} className="pro-btn pro-btn-secondary text-pro-danger">{busy ? "Closing…" : "Yes, close it"}</button>
                  <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="pro-btn pro-btn-secondary">Keep it open</button></span>
              : <button type="button" onClick={() => setConfirming(true)} disabled={busy} className="pro-btn pro-btn-secondary text-pro-danger">Close request and stop sharing</button>)}
            <Link href="/app" className="pro-btn pro-btn-primary">Back to dashboard <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </div>
      </AppCard>
    </div>
  );
}
