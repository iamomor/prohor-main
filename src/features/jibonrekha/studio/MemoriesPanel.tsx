"use client";

import Link from "next/link";
import { FileText, Note, Plus, ShieldCheck } from "./PrototypeIcons";
import { ChevronRight } from "lucide-react";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";

/** Only the working private diary and report tools are linked; photo storage remains unavailable. */
export function MemoriesPanel() {
  const t = useL();
  return <section aria-labelledby="memories-title" className="jr-memories grid gap-3">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 id="memories-title">{t("My memories", "আমার স্মৃতি")}</h2><span className={ui.tag}><ShieldCheck size={14} aria-hidden="true" />{t("Only you can see", "শুধু আপনি দেখবেন")}</span></header>
    <div className="jr-memory-rows">
      <Link href="/app/shusthota#checkin" className="jr-action-row"><span className="jr-row-icon"><Note size={20} aria-hidden="true" /></span><span><b>{t("Write in your diary", "ডায়েরিতে লিখুন")}</b><small>{t("This week's feelings, a letter to your baby", "এই সপ্তাহের অনুভূতি, শিশুকে চিঠি")}</small></span><Plus size={20} aria-hidden="true" /></Link>
      <Link href="/app/bujhi" className="jr-action-row"><span className="jr-row-icon"><FileText size={20} aria-hidden="true" /></span><span><b>{t("Keep a scan report", "স্ক্যানের রিপোর্ট রাখুন")}</b><small>{t("Check extracted values with Bujhi before saving", "বুঝি দিয়ে পড়ে মান যোগ হয়")}</small></span><ChevronRight size={20} aria-hidden="true" /></Link>
    </div>
    <details className="jr-memory-storage"><summary className="min-h-11 cursor-pointer text-sm text-pro-primary">{t("Private memories and photo storage", "ব্যক্তিগত স্মৃতি ও ছবি রাখা")}</summary><div className="grid gap-2 text-sm">
      <p>{t("Your diary stays private. Your own scans and photos are separate from the educational illustration.", "আপনার ডায়েরি গোপন থাকে। আপনার নিজের স্ক্যান ও ছবি শিক্ষামূলক চিত্রণ থেকে আলাদা।")}</p>
      <p>{t("Bujhi reads report text and saves values you check. PROHOR does not interpret scan images.", "বুঝি রিপোর্টের লেখা পড়ে ও আপনার যাচাই করা মান নথিতে রাখে। প্রহর স্ক্যানের ছবি ব্যাখ্যা করে না।")}</p>
      <p className={ui.limitedTag}>{t("Scan and bump photos: not available yet", "স্ক্যান ও পেটের ছবি: এখনও চালু নয়")}</p>
      <p>{t("Photo keeping needs private, owner-only storage.", "শুধু-আপনার ব্যক্তিগত সংরক্ষণ চালু হলে ছবি রাখা যাবে।")}</p>
    </div></details>
  </section>;
}
