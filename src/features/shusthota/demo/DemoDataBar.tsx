"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { prepareDemoSeed } from "./seed-demo";

export function DemoDataBar({ showcaseAccount, onSeeded }: { showcaseAccount: boolean; onSeeded: () => void }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const running = useRef(false);
  const seed = useRef<Awaited<ReturnType<typeof prepareDemoSeed>> | null>(null);
  async function run() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      seed.current ??= await prepareDemoSeed(Date.now(), showcaseAccount);
      const count = await seed.current((done, total) => setProgress(`${done}/${total}`));
      if (showcaseAccount) {
        const response = await fetch("/api/demo/seed", { method: "POST", credentials: "same-origin" });
        if (!response.ok) throw new Error("Module preparation was not saved.");
      }
      seed.current = null;
      if (!count) {
        setProgress(t({ en: "Sample records are already loaded.", bn: "নমুনা তথ্য আগে থেকেই আছে।" }));
        return;
      }
      onSeeded();
      setProgress(t({ en: "Sample records loaded.", bn: "নমুনা তথ্য যোগ হয়েছে।" }));
    } catch {
      setProgress(t({ en: "Demo loading paused. Try again here to continue.", bn: "নমুনা তথ্য যোগ করা থেমেছে। চালিয়ে যেতে এখানেই আবার চেষ্টা করুন।" }));
      onSeeded();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <div id="demo-data" className="note" style={{ marginTop: 16 }}>
      <p>{t(showcaseAccount
        ? { en: "Load fictional records and module drafts. This also approves message-only sample requests with replies to the configured demo providers for up to 29 days. Review sharing in Bondhon afterward. ", bn: "কৃত্রিম রেকর্ড ও মডিউলের খসড়া লোড করুন। এতে নির্ধারিত ডেমো সেবাদাতার কাছে সর্বোচ্চ ২৯ দিনের জন্য শুধু নমুনা বার্তা ও উত্তরের অনুমতি যাবে। পরে বন্ধনে শেয়ার পর্যালোচনা করুন। " }
        : { en: "Load sample records for this test account. ", bn: "এই পরীক্ষামূলক অ্যাকাউন্টে নমুনা রেকর্ড যোগ করুন। " })}
        <button type="button" className="link plain sm" disabled={busy} onClick={() => void run()}>{busy ? t({ en: "Adding demo records…", bn: "নমুনা তথ্য যোগ হচ্ছে…" }) : t({ en: "Load demo data", bn: "নমুনা তথ্য যোগ করুন" })}</button>
        <span className="xs mu" role="status"> {progress}</span>
      </p>
      <details className="more">
        <summary>{t({ en: "Try the other modules with this account", bn: "এই অ্যাকাউন্টে অন্য মডিউলগুলো দেখুন" })}</summary>
        <ul>
          <li><Link href="/app/jibonrekha">{t({ en: "Jibonrekha · sample pregnancy, baby, measurements and visit", bn: "জীবনরেখা · নমুনা গর্ভকাল, শিশুর রেকর্ড, পরিমাপ ও ভিজিট" })}</Link></li>
          <li><Link href="/app/bujhi">{t({ en: "Bujhi · review a sample report", bn: "বুঝি · নমুনা রিপোর্ট যাচাই করুন" })}</Link></li>
          <li><Link href="/app/ask">{t({ en: "Barta · try a suggested question", bn: "বার্তা · একটি নমুনা প্রশ্ন করুন" })}</Link></li>
          <li><Link href="/app/poth?tab=plan">{t({ en: "Poth · prepare for a visit", bn: "পথ · ভিজিটের প্রস্তুতি নিন" })}</Link></li>
          <li><Link href="/app/bondhon">{t({ en: "Bondhon · review sharing and care requests", bn: "বন্ধন · শেয়ার ও সেবার অনুরোধ দেখুন" })}</Link></li>
          <li><Link href="/app/safety">{t({ en: "Shonket · find safety information", bn: "সংকেত · নিরাপত্তার তথ্য দেখুন" })}</Link></li>
          <li><Link href="/app/accessibility">{t({ en: "Adapt · try access preferences", bn: "অভিযোজন · ব্যবহারের পছন্দ বদলান" })}</Link></li>
        </ul>
      </details>
    </div>
  );
}
