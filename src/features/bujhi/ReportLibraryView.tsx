"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ArrowRight, Camera, FolderOpen, X } from "./BujhiIcons";
import "./bujhi.css";
import "./bujhi-reference.css";

export type LibraryTab = "saved" | "rejected" | "pending";
export type LibraryRow = { review_id: string; field_id: string; reviewed_value: string; reviewed_unit: string; observed_on: string; raw_label?: string };
/** Same field + value + unit + date saved more than once is one measurement
 * to her. Collapse deterministically (newest first, as listed) and keep every
 * underlying row in the group so Delete removes all copies at once. */
export function dedupeLibraryRows(rows: LibraryRow[]): { row: LibraryRow; copies: LibraryRow[] }[] {
  const groups = new Map<string, { row: LibraryRow; copies: LibraryRow[] }>();
  for (const row of rows) {
    const field = (row.raw_label ?? "hemoglobin").trim().toLowerCase().replace(/\s+/g, " ");
    const key = [field, row.reviewed_value.trim(), row.reviewed_unit.trim().toLowerCase(), row.observed_on].join("|");
    const group = groups.get(key);
    if (group) group.copies.push(row); else groups.set(key, { row, copies: [row] });
  }
  return [...groups.values()];
}
export function ReportLibraryView({ rows, tab, counts, failed = false, page = 1, empty = false }: {
  rows: LibraryRow[];
  tab: LibraryTab;
  counts: Record<LibraryTab, number>;
  failed?: boolean;
  page?: number;
  empty?: boolean;
}) {
  // Href built here, not passed from the server page: functions cannot
  // cross the server/client boundary (that crashed this page).
  const pathname = usePathname();
  const href = (key: LibraryTab, nextPage = 1) => pathname?.includes("qa-preview")
    ? "?library=" + key + (empty ? "&empty=1" : "")
    : "?tab=" + key + "&page=" + nextPage;
  const { language, t } = useLanguage();
  const router = useRouter();
  const [deleteState, setDeleteState] = useState("");
  const [pendingDelete, setPendingDelete] = useState<{ row: LibraryRow; copies: LibraryRow[] } | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Optimistic: the row leaves the list the moment she confirms; a failed
  // delete brings it back with the error, never a silent disappearance.
  const [hiddenKeys, setHiddenKeys] = useState<ReadonlySet<string>>(new Set());
  const groups = (tab === "saved" ? dedupeLibraryRows(rows) : rows.map(row => ({ row, copies: [row] })))
    .filter(group => !hiddenKeys.has(group.row.review_id + group.row.field_id));
  async function deleteMeasurement(group: { row: LibraryRow; copies: LibraryRow[] }) {
    const key = group.row.review_id + group.row.field_id;
    setDeleting(true);
    setPendingDelete(null);
    setHiddenKeys(previous => new Set(previous).add(key));
    setDeleteState(t({ en: "Deleting…", bn: "মুছে ফেলা হচ্ছে…" }));
    try {
      for (const copy of group.copies) {
        const response = await fetch("/api/reports/library", { method: "DELETE", credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reviewId: copy.review_id, fieldId: copy.field_id }) });
        if (!response.ok) throw new Error("delete failed");
      }
      setDeleteState(t({ en: "Measurement deleted.", bn: "মাপটি মুছে ফেলা হয়েছে।" }));
      router.refresh();
    } catch {
      setHiddenKeys(previous => { const next = new Set(previous); next.delete(key); return next; });
      setDeleteState(t({ en: "The measurement could not be deleted. Try again.", bn: "মাপটি মোছা যায়নি। আবার চেষ্টা করুন।" }));
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }
  const labels: Record<LibraryTab, string> = {
    saved: t({ en: "Verified measurements", bn: "যাচাই করা মাপ" }),
    rejected: t({ en: "Not saved", bn: "রাখা হয়নি" }),
    pending: t({ en: "Unfinished", bn: "অসমাপ্ত" }),
  };
  const digit = (value: number) => language === "bn" ? String(value).replace(/[0-9]/g, n => "০১২৩৪৫৬৭৮৯"[Number(n)]) : String(value);
  return <section className="bujhi-ui" lang={language}><div className="eyeline">{t({ en: "Bujhi", bn: "বুঝি" })}</div><h1 className="h-l" tabIndex={-1} style={{marginTop:".3rem"}}>{t({ en: "My reports and measurements", bn: "আমার রিপোর্ট ও মাপ" })}</h1><p className="lead">{t({ en: "What you kept, what you did not keep, and what is unfinished. The original photo is never kept.", bn: "যা রেখেছেন, যা রাখেননি, আর যা মাঝপথে আছে। মূল ছবি কখনো রাখা হয় না।" })}</p>
    {deleteState && <p className="note" role="status">{deleteState}</p>}
    <ConfirmDialog
      open={pendingDelete !== null}
      busy={deleting}
      title={t({ en: "Delete this saved measurement?", bn: "এই সংরক্ষিত মাপটি মুছে ফেলবেন?" })}
      body={t({ en: "It will also leave Jibonrekha. This cannot be undone.", bn: "জীবনরেখা থেকেও সরে যাবে। ফেরানো যাবে না।" })}
      confirmLabel={t(deleting ? { en: "Deleting…", bn: "মুছে ফেলা হচ্ছে…" } : { en: "Delete", bn: "মুছে ফেলুন" })}
      cancelLabel={t({ en: "Keep it", bn: "রেখে দিন" })}
      onClose={() => setPendingDelete(null)}
      onConfirm={() => { if (pendingDelete) void deleteMeasurement(pendingDelete); }}
    />
    <nav className="tabs" aria-label={t({ en: "Report lists", bn: "রিপোর্টের তালিকা" })}>{(Object.keys(labels) as LibraryTab[]).map(key => <Link key={key} href={href(key)} prefetch={false} aria-current={key === tab ? "page" : undefined}>{labels[key]} · {digit(counts[key])}</Link>)}</nav>
    {failed ? <p className="note e" role="alert">{t({ en: "The list could not be loaded.", bn: "তালিকা লোড করা যায়নি।" })} <Link className="link" href={href(tab, page)} prefetch={false}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</Link></p> : groups.length ? <>
      <div className="vals">{groups.map(({ row, copies }) => <div className="val" key={row.review_id + row.field_id}>
        {tab === "saved" ? <span className="n">{row.reviewed_value} <small>{row.reviewed_unit}</small></span> : <span className="tile sm"><X /></span>}
        <div><b>{tab === "saved" ? t({ en: "Hemoglobin", bn: "হিমোগ্লোবিন" }) : labels[tab]} · {new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {dateStyle:"long"}).format(new Date(row.observed_on + "T12:00:00"))}</b><small>{tab === "saved" ? t({ en: "From Bujhi · from your report · checked by you", bn: "বুঝি থেকে · রিপোর্ট থেকে · আপনি যাচাই করেছেন" }) : t({ en: "Report review decision · original photo not kept", bn: "রিপোর্ট যাচাইয়ের সিদ্ধান্ত · মূল ছবি রাখা হয়নি" })}</small></div>
        <span className="flex flex-wrap gap-4"><Link className="link" href={tab === "saved" ? "/app/jibonrekha?area=history" : "/app/bujhi#report-review"}>{tab === "saved" ? t({ en: "In Jibonrekha", bn: "জীবনরেখায়" }) : t({ en: "Try again", bn: "আবার চেষ্টা" })}<ArrowRight /></Link>{tab === "saved" && <button type="button" className="link" onClick={() => setPendingDelete({ row, copies })}>{t({ en: "Delete", bn: "মুছে ফেলুন" })}<span className="sr-only"> · {row.reviewed_value} {row.reviewed_unit}</span></button>}</span>
      </div>)}</div>
      <div className="flex gap-4">{page > 1 && <Link className="link" href={href(tab, page - 1)} prefetch={false}>{t({ en: "Previous page", bn: "আগের পাতা" })}</Link>}{page * 20 < counts[tab] && <Link className="link" href={href(tab, page + 1)} prefetch={false}>{t({ en: "Next page", bn: "পরের পাতা" })}</Link>}</div>
    </> : <div className="empty"><span className="tile"><FolderOpen /></span><b>{tab === "saved" ? t({ en: "No measurement kept yet", bn: "এখনো কোনো মাপ রাখা হয়নি" }) : tab === "pending" ? t({ en: "Nothing unfinished", bn: "অসমাপ্ত কিছু নেই" }) : t({ en: "Nothing here", bn: "কিছু নেই" })}</b><p className="muted small">{tab === "saved" ? t({ en: "Check hemoglobin from a report photo and keep it to see it here.", bn: "রিপোর্টের ছবি দিয়ে হিমোগ্লোবিন মিলিয়ে রাখলে এখানে দেখাবে।" }) : tab === "pending" ? t({ en: "Unfinished reviews recorded on the server will appear here.", bn: "সার্ভারে নথিভুক্ত অসমাপ্ত যাচাই এখানে দেখা যাবে।" }) : t({ en: "Decisions for reports you choose not to keep will stay here.", bn: "যে রিপোর্ট রাখবেন না বলবেন, তার সিদ্ধান্ত এখানে থাকবে।" })}</p><Link className="btn p" href="/app/bujhi#report-review"><Camera />{t({ en: "Give a report photo", bn: "রিপোর্টের ছবি দিন" })}</Link></div>}
  </section>;
}
