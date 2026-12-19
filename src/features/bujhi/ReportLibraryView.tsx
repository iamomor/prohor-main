import Link from "next/link";
import { ArrowRight, Camera, FolderOpen, X } from "./BujhiIcons";
import "./bujhi.css";
import "./bujhi-reference.css";

export type LibraryTab = "saved" | "rejected" | "pending";
export type LibraryRow = { review_id: string; field_id: string; reviewed_value: string; reviewed_unit: string; observed_on: string };
const labels = { saved: "যাচাই করা মাপ", rejected: "রাখা হয়নি", pending: "অসমাপ্ত" };
const digit = (value: number) => String(value).replace(/[0-9]/g, n => "০১২৩৪৫৬৭৮৯"[Number(n)]);
export function ReportLibraryView({ rows, tab, counts, failed = false, page = 1, href = key => "?tab=" + key }: {
  rows: LibraryRow[];
  tab: LibraryTab;
  counts: Record<LibraryTab, number>;
  failed?: boolean;
  page?: number;
  href?: (tab: LibraryTab, page?: number) => string;
}) {
  return <section className="bujhi-ui" lang="bn"><div className="eyeline">বুঝি</div><h1 className="h-l" tabIndex={-1} style={{marginTop:".3rem"}}>আমার রিপোর্ট ও মাপ</h1><p className="lead">যা রেখেছেন, যা রাখেননি, আর যা মাঝপথে আছে। মূল ছবি কখনো রাখা হয় না।</p>
    <nav className="tabs" aria-label="রিপোর্টের তালিকা">{(Object.keys(labels) as LibraryTab[]).map(key => <Link key={key} href={href(key)} aria-current={key === tab ? "page" : undefined}>{labels[key]} · {digit(counts[key])}</Link>)}</nav>
    {failed ? <p className="note e" role="alert">তালিকা লোড করা যায়নি। <Link className="link" href={href(tab, page)}>আবার চেষ্টা করুন</Link></p> : rows.length ? <>
      <div className="vals">{rows.map(row => <div className="val" key={row.review_id + row.field_id}>
        {tab === "saved" ? <span className="n">{row.reviewed_value} <small>{row.reviewed_unit}</small></span> : <span className="tile sm"><X /></span>}
        <div><b>{tab === "saved" ? "হিমোগ্লোবিন" : labels[tab]} · {new Intl.DateTimeFormat("bn-BD", {dateStyle:"long"}).format(new Date(row.observed_on + "T12:00:00"))}</b><small>{tab === "saved" ? "বুঝি থেকে · রিপোর্ট থেকে · আপনি যাচাই করেছেন" : "রিপোর্ট যাচাইয়ের সিদ্ধান্ত · মূল ছবি রাখা হয়নি"}</small></div>
        <Link className="link" href={tab === "saved" ? "/app/jibonrekha?area=history" : "/app/bujhi#report-review"}>{tab === "saved" ? "জীবনরেখায়" : "আবার চেষ্টা"}<ArrowRight /></Link>
      </div>)}</div>
      <div className="flex gap-4">{page > 1 && <Link className="link" href={href(tab, page - 1)}>আগের পাতা</Link>}{page * 20 < counts[tab] && <Link className="link" href={href(tab, page + 1)}>পরের পাতা</Link>}</div>
    </> : <div className="empty"><span className="tile"><FolderOpen /></span><b>{tab === "saved" ? "এখনো কোনো মাপ রাখা হয়নি" : tab === "pending" ? "অসমাপ্ত কিছু নেই" : "কিছু নেই"}</b><p className="muted small">{tab === "saved" ? "রিপোর্টের ছবি দিয়ে হিমোগ্লোবিন মিলিয়ে রাখলে এখানে দেখাবে।" : tab === "pending" ? "সার্ভারে নথিভুক্ত অসমাপ্ত যাচাই এখানে দেখা যাবে।" : "যে রিপোর্ট রাখবেন না বলবেন, তার সিদ্ধান্ত এখানে থাকবে।"}</p><Link className="btn p" href="/app/bujhi#report-review"><Camera />রিপোর্টের ছবি দিন</Link></div>}
  </section>;
}
