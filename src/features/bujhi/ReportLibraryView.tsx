"use client";
import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import { ArrowRight, Camera, FolderOpen, X } from "./BujhiIcons";
import "./bujhi.css";
import "./bujhi-reference.css";

export type LibraryTab = "saved" | "rejected" | "pending";
export type LibraryRow = { review_id: string; field_id: string; reviewed_value: string; reviewed_unit: string; observed_on: string };
export function ReportLibraryView({ rows, tab, counts, failed = false, page = 1, href = key => "?tab=" + key }: {
  rows: LibraryRow[];
  tab: LibraryTab;
  counts: Record<LibraryTab, number>;
  failed?: boolean;
  page?: number;
  href?: (tab: LibraryTab, page?: number) => string;
}) {
  const { language, t } = useLanguage();
  const labels: Record<LibraryTab, string> = {
    saved: t({ en: "Verified measurements", bn: "যাচাই করা মাপ" }),
    rejected: t({ en: "Not saved", bn: "রাখা হয়নি" }),
    pending: t({ en: "Unfinished", bn: "অসমাপ্ত" }),
  };
  const digit = (value: number) => language === "bn" ? String(value).replace(/[0-9]/g, n => "০১২৩৪৫৬৭৮৯"[Number(n)]) : String(value);
  return <section className="bujhi-ui" lang={language}><div className="eyeline">{t({ en: "Bujhi", bn: "বুঝি" })}</div><h1 className="h-l" tabIndex={-1} style={{marginTop:".3rem"}}>{t({ en: "My reports and measurements", bn: "আমার রিপোর্ট ও মাপ" })}</h1><p className="lead">{t({ en: "What you kept, what you did not keep, and what is unfinished. The original photo is never kept.", bn: "যা রেখেছেন, যা রাখেননি, আর যা মাঝপথে আছে। মূল ছবি কখনো রাখা হয় না।" })}</p>
    <nav className="tabs" aria-label={t({ en: "Report lists", bn: "রিপোর্টের তালিকা" })}>{(Object.keys(labels) as LibraryTab[]).map(key => <Link key={key} href={href(key)} prefetch={false} aria-current={key === tab ? "page" : undefined}>{labels[key]} · {digit(counts[key])}</Link>)}</nav>
    {failed ? <p className="note e" role="alert">{t({ en: "The list could not be loaded.", bn: "তালিকা লোড করা যায়নি।" })} <Link className="link" href={href(tab, page)} prefetch={false}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</Link></p> : rows.length ? <>
      <div className="vals">{rows.map(row => <div className="val" key={row.review_id + row.field_id}>
        {tab === "saved" ? <span className="n">{row.reviewed_value} <small>{row.reviewed_unit}</small></span> : <span className="tile sm"><X /></span>}
        <div><b>{tab === "saved" ? t({ en: "Hemoglobin", bn: "হিমোগ্লোবিন" }) : labels[tab]} · {new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {dateStyle:"long"}).format(new Date(row.observed_on + "T12:00:00"))}</b><small>{tab === "saved" ? t({ en: "From Bujhi · from your report · checked by you", bn: "বুঝি থেকে · রিপোর্ট থেকে · আপনি যাচাই করেছেন" }) : t({ en: "Report review decision · original photo not kept", bn: "রিপোর্ট যাচাইয়ের সিদ্ধান্ত · মূল ছবি রাখা হয়নি" })}</small></div>
        <Link className="link" href={tab === "saved" ? "/app/jibonrekha?area=history" : "/app/bujhi#report-review"}>{tab === "saved" ? t({ en: "In Jibonrekha", bn: "জীবনরেখায়" }) : t({ en: "Try again", bn: "আবার চেষ্টা" })}<ArrowRight /></Link>
      </div>)}</div>
      <div className="flex gap-4">{page > 1 && <Link className="link" href={href(tab, page - 1)} prefetch={false}>{t({ en: "Previous page", bn: "আগের পাতা" })}</Link>}{page * 20 < counts[tab] && <Link className="link" href={href(tab, page + 1)} prefetch={false}>{t({ en: "Next page", bn: "পরের পাতা" })}</Link>}</div>
    </> : <div className="empty"><span className="tile"><FolderOpen /></span><b>{tab === "saved" ? t({ en: "No measurement kept yet", bn: "এখনো কোনো মাপ রাখা হয়নি" }) : tab === "pending" ? t({ en: "Nothing unfinished", bn: "অসমাপ্ত কিছু নেই" }) : t({ en: "Nothing here", bn: "কিছু নেই" })}</b><p className="muted small">{tab === "saved" ? t({ en: "Check hemoglobin from a report photo and keep it to see it here.", bn: "রিপোর্টের ছবি দিয়ে হিমোগ্লোবিন মিলিয়ে রাখলে এখানে দেখাবে।" }) : tab === "pending" ? t({ en: "Unfinished reviews recorded on the server will appear here.", bn: "সার্ভারে নথিভুক্ত অসমাপ্ত যাচাই এখানে দেখা যাবে।" }) : t({ en: "Decisions for reports you choose not to keep will stay here.", bn: "যে রিপোর্ট রাখবেন না বলবেন, তার সিদ্ধান্ত এখানে থাকবে।" })}</p><Link className="btn p" href="/app/bujhi#report-review"><Camera />{t({ en: "Give a report photo", bn: "রিপোর্টের ছবি দিন" })}</Link></div>}
  </section>;
}
