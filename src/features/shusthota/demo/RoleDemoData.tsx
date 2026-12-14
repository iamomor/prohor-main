"use client";
import { useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";

export function RoleDemoData({ role }: { role: string }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function load() {
    setBusy(true);
    try {
      const response = await fetch("/api/demo/seed", { method: "POST", credentials: "same-origin" });
      if (!response.ok) throw new Error("Not saved");
      setMessage(t({ en: "Your fictional preparation is saved to your account.", bn: "কৃত্রিম প্রস্তুতির তথ্য আপনার অ্যাকাউন্টে সংরক্ষিত।" }));
    } catch {
      setMessage(t({ en: "Saving was not confirmed. Try again.", bn: "সংরক্ষণ নিশ্চিত হয়নি। আবার চেষ্টা করুন।" }));
    } finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-card border border-pro-border p-4">
    <p>{t({ en: "Synthetic showcase account", bn: "কৃত্রিম তথ্যের শোকেস অ্যাকাউন্ট" })}</p>
    {role === "mother"
      ? <Link href="/app/shusthota#demo-data" className="pro-btn pro-btn-secondary">{t({ en: "Load my module sample data", bn: "আমার মডিউলগুলোর নমুনা তথ্য লোড করুন" })}</Link>
      : <><button className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => void load()}>{t({ en: "Prepare my sample account", bn: "আমার নমুনা অ্যাকাউন্ট প্রস্তুত করুন" })}</button>
        <Link className="underline" href={role === "provider" ? "/provider/bondhon" : "/supporter"}>{t({ en: "Open my authorized work", bn: "আমার অনুমোদিত কাজ খুলুন" })}</Link></>}
    <p role="status">{message}</p>
    <nav aria-label={t({ en: "My saved modules", bn: "আমার সংরক্ষিত মডিউল" })} className="flex flex-wrap gap-4">
      <Link className="underline" href="/account/barta">{t({ en: "My Barta history", bn: "আমার বার্তার ইতিহাস" })}</Link>
      <Link className="underline" href="/account/poth?tab=plan">{t({ en: "My Poth preparation", bn: "আমার পথের প্রস্তুতি" })}</Link>
    </nav>
  </section>;
}
