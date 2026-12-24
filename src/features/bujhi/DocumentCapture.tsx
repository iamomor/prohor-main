"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { importDocument, readDocumentPage, type DocumentPage } from "./document-pages";
import { ReportReview } from "./ReportReview";
import type { ExtractedReport } from "./types";
import { PageThumbnail } from "./PageThumbnail";
import { SourcePreview } from "./SourcePreview";
import { understandDocument } from "./document-understanding";

export function DocumentCapture({ active = true }: { active?: boolean }) {
  const { t } = useLanguage();
  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false), [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { if (!active) controller.current?.abort(); }, [active]);
  const button = "min-h-12 rounded-control border border-pro-control-border px-3 focus-visible:outline-3 focus-visible:outline-pro-focus disabled:opacity-50";
  function change(id: string, patch: Partial<DocumentPage>) { setPages(old => old.map(p => p.id === id ? { ...p, ...patch } : p)); }
  async function add(files: File[]) {
    controller.current?.abort(); const next = new AbortController(); controller.current = next;
    setBusy(true); setError(""); setConfirmed(false);
    try {
      const originals = [...new Set(pages.map(page => page.original)), ...files];
      if (originals.reduce((total, file) => total + file.size, 0) > 50 * 1024 * 1024) throw new Error("Document too large");
      const added = await importDocument(files, next.signal);
      if (!next.signal.aborted) setPages(old => { if (old.length + added.length > 12) { setError(t({ en: "Choose at most 12 pages.", bn: "সর্বোচ্চ ১২টি পৃষ্ঠা দিন।" })); return old; } return [...old, ...added]; });
    } catch { if (!next.signal.aborted) setError(t({ en: "Could not open this document. Choose an unlocked PDF or report images within the limits.", bn: "নথিটি খোলা যায়নি। লক ছাড়া PDF বা সীমার মধ্যে ছবি দিন।" })); }
    finally { if (controller.current === next) setBusy(false); }
  }
  async function read(targets: DocumentPage[]) {
    const next = new AbortController(); controller.current?.abort(); controller.current = next; setBusy(true);
    for (const page of targets) {
      if (next.signal.aborted) break;
      change(page.id, { status: "reading" });
      try { const result = await readDocumentPage(page, next.signal); if (!next.signal.aborted) change(page.id, result); }
      catch { if (!next.signal.aborted) change(page.id, { status: "failed" }); }
    }
    if (controller.current === next) { setPages(old => old.map(p => p.status === "reading" ? { ...p, status: "ready" } : p)); setBusy(false); }
  }
  const readLatest=useRef(read);
  const automaticBatch=useRef("");
  useEffect(()=>{readLatest.current=read;});
  useEffect(()=>{
    const ready=pages.filter(page=>page.status==="ready");
    const key=ready.map(page=>`${page.id}-${page.turns}-${page.crop}`).join("|");
    if(!confirmed||busy||!ready.length||automaticBatch.current===key)return;
    automaticBatch.current=key;
    void readLatest.current(ready);
  },[confirmed,busy,pages]);
  function reorder(index: number, direction: number) { setConfirmed(false); setPages(old => { const copy = [...old]; [copy[index], copy[index + direction]] = [copy[index + direction], copy[index]]; return copy; }); }
  const current = pages.find(p => p.id === selected);
  const combinedReport = useMemo<ExtractedReport>(() => {
    const fields = pages.flatMap(page => page.report?.fields ?? []);
    const types = new Set(pages.flatMap(page => page.report?.documentType && page.report.documentType !== "unknown" ? [page.report.documentType] : []));
    const rawText=pages.map((page,i)=>`Page ${i+1}\n${page.report?.rawText??""}`).join("\n\n");
    const reviewText=pages.map((page,i)=>`Page ${i+1}\n${page.report?.reviewText??page.report?.rawText??""}`).join("\n\n");
    const ocrEvidence=pages.flatMap(page=>page.report?.ocrEvidence??[]);
    return { id: pages.map(page => page.id).join("-"), name: "Document review", inputMethod: "image", status: "needs_review", source: "document_extracted", observedAt: "", documentType: types.size === 1 ? [...types][0] : "unknown", fields,
      rawText, reviewText,ocrEvidence,document:understandDocument(reviewText,ocrEvidence), ocrAttempts:pages.flatMap(page=>page.report?.ocrAttempts??[]),
      unrecognizedText: pages.flatMap(page => page.report?.unrecognizedText ?? []) };
  }, [pages]);
  const complete = pages.length > 0 && pages.every(p => p.status === "complete");
  return <details data-document-complete={complete||undefined} className="min-w-0 rounded-card border border-pro-border bg-pro-surface p-4">
    <summary className="min-h-12 cursor-pointer font-semibold">{t({ en: "PDF or several report pages", bn: "PDF বা রিপোর্টের একাধিক পৃষ্ঠা" })}</summary>
    <div className="grid min-w-0 gap-4 pt-4">
      <label>{t({ en: "Add PDF or images (12 pages, 25 MB per file)", bn: "PDF বা ছবি যোগ করুন (১২ পৃষ্ঠা, প্রতি ফাইল ২৫ MB)" })}<input className="block w-full" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" multiple disabled={busy} onChange={e => { void add(Array.from(e.target.files ?? [])); e.target.value = ""; }} /></label>
      {error && <p role="alert">{error}</p>}
      {new Set(pages.map(p => p.fingerprint)).size < pages.length && <p role="alert">{t({ en: "Possible duplicate pages. Check before continuing.", bn: "একই পৃষ্ঠা একাধিকবার থাকতে পারে। যাচাই করুন।" })}</p>}
      <p role="status">{busy ? t({ en: "Reading document. Please wait…", bn: "নথি পড়া হচ্ছে। অপেক্ষা করুন…" }) : complete ? t({ en: "All pages read. Compare every value with the original.", bn: "সব পৃষ্ঠা পড়া হয়েছে। মূল নথির সঙ্গে প্রতিটি মান মিলিয়ে নিন।" }) : pages.length ? t({ en: "Document incomplete. Read or retry all pages.", bn: "নথি অসম্পূর্ণ। সব পৃষ্ঠা পড়ুন বা আবার চেষ্টা করুন।" }) : ""}</p>
      <ol className="grid gap-3">{pages.map((page, index) => <li key={page.id} className="min-w-0 rounded-control border border-pro-border p-3">
        <p>{t({ en: "Page", bn: "পৃষ্ঠা" })} {index + 1} · {page.status} {page.method && `· ${page.method}`}</p>
        <div className="flex flex-wrap gap-2">
          <button className={button} aria-pressed={selected === page.id} onClick={() => setSelected(page.id)}><PageThumbnail file={page.image} />{t({ en: "Original", bn: "মূল পৃষ্ঠা" })} {index + 1}</button>
          <button className={button} disabled={busy || index === 0} onClick={() => reorder(index, -1)}>{t({ en: "Move up", bn: "উপরে নিন" })}</button>
          <button className={button} disabled={busy || index === pages.length - 1} onClick={() => reorder(index, 1)}>{t({ en: "Move down", bn: "নিচে নিন" })}</button>
          <button className={button} disabled={busy} onClick={() => change(page.id, { turns: (page.turns + 1) % 4, status: "ready", report: undefined })}>{t({ en: "Rotate", bn: "ঘোরান" })} {page.turns * 90}°</button>
          <button className={button} disabled={busy} onClick={() => change(page.id, { crop: !page.crop, status: "ready", report: undefined })}>{t({ en: "Edge crop", bn: "কিনারা কাটুন" })} {page.crop ? "✓" : ""}</button>
          <button className={button} disabled={busy} onClick={() => change(page.id, { turns: 0, crop: false, status: "ready", report: undefined })}>{t({ en: "Reset adjustments", bn: "পরিবর্তন মুছুন" })}</button>
          <label className="min-w-0 max-w-full">{t({ en: "Replace page", bn: "পৃষ্ঠা বদলান" })}<input className="block w-full min-w-0 max-w-full" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async e => { const file = e.target.files?.[0]; if (!file) return; controller.current?.abort(); const next = new AbortController(); controller.current = next; setBusy(true); setConfirmed(false); try { const replacement = await importDocument([file], next.signal); if (!next.signal.aborted) setPages(old => old.map(p => p.id === page.id ? replacement[0] : p)); } catch { setError(t({ en: "Could not replace page.", bn: "পৃষ্ঠা বদলানো যায়নি।" })); } finally { if (controller.current === next) setBusy(false); } }} /></label>
          <button className={button} disabled={busy} onClick={() => { setConfirmed(false); setPages(old => old.filter(p => p.id !== page.id)); }}>{t({ en: "Remove", bn: "সরান" })}</button>
          {page.status === "failed" && <button className={button} disabled={busy || !confirmed} onClick={() => void read([page])}>{t({ en: "Retry", bn: "আবার চেষ্টা করুন" })}</button>}
        </div>

      </li>)}</ol>
      {complete && <ReportReview key={pages.map(p => p.id + p.turns + p.crop).join("|")} localOnly sourcePages={pages} recordsHref="/demo/jibonrekha/records" report={combinedReport} /> }
      {current && <SourcePreview source={current.image} expanded />}
      {pages.length > 0 && <><label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} /> {t({ en: "I consent to local reading and checked that these pages belong to the same person and report.", bn: "এই ডিভাইসে পড়তে সম্মতি দিচ্ছি; পৃষ্ঠা একই ব্যক্তির একই রিপোর্টের, আমি যাচাই করেছি।" })}</label><button className={button} disabled={busy || !confirmed} onClick={() => void read(pages.filter(p => p.status !== "complete"))}>{t({ en: "Read report pages", bn: "রিপোর্টের পৃষ্ঠা পড়ুন" })}</button></>}
      {busy && <button className={button} onClick={() => { controller.current?.abort(); controller.current = null; setConfirmed(false); setBusy(false); setPages(old => old.map(page => page.status === "reading" ? { ...page, status: "ready" } : page)); }}>{t({ en: "Stop", bn: "থামান" })}</button>}
    </div>
  </details>;
}
