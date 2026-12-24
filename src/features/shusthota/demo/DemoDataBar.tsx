"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import { useLanguage } from "@/i18n/use-language";
import { SHARE_REFRESH_EVENT } from "../ShareSupport";
import { prepareDemoSeed } from "./seed-demo";

/**
 * Sample-data entry. Loading samples is never one tap: the button only opens
 * a confirmation that spells out the synthetic records and, for the showcase
 * account, the up-to-29-day demo-provider message/reply permission. Cancel
 * is the default focus; Escape, the scrim and Cancel all leave everything
 * unchanged. The server also requires an explicit confirm flag.
 */
export function DemoDataBar({ showcaseAccount, onSeeded }: { showcaseAccount: boolean; onSeeded: () => void }) {
  const { language, t } = useLanguage();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState("");
  const running = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const seed = useRef<Awaited<ReturnType<typeof prepareDemoSeed>> | null>(null);
  const close = useCallback(() => {
    if (running.current) return; // mid-load: let it finish, don't strand state
    setConfirming(false);
    opener.current?.focus();
  }, []);
  const dialog = useModalFocus<HTMLDivElement>(confirming, close);
  // Cancel-safe default: focus lands on Cancel, not on the confirm action,
  // so an accidental Enter/Space after opening cannot grant anything.
  useEffect(() => {
    if (!confirming) return;
    const frame = window.requestAnimationFrame(() => cancelButton.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [confirming]);

  async function run() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      seed.current ??= await prepareDemoSeed(Date.now(), showcaseAccount);
      const count = await seed.current((done, total) => setProgress(`${done}/${total}`));
      if (showcaseAccount) {
        const response = await fetch("/api/demo/seed", {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirm: true }),
        });
        if (!response.ok) throw new Error("Module preparation was not saved.");
      }
      seed.current = null;
      setConfirming(false);
      opener.current?.focus();
      if (!count) {
        setProgress(t({ en: "Sample records are already loaded.", bn: "নমুনা তথ্য আগে থেকেই আছে।" }));
        return;
      }
      onSeeded();
      try { window.dispatchEvent(new Event(SHARE_REFRESH_EVENT)); } catch { /* no window */ }
      setProgress(t({ en: "Sample records loaded.", bn: "নমুনা তথ্য যোগ হয়েছে।" }));
    } catch {
      // Stay in the dialog so she can retry or cancel with full context.
      setProgress(t({ en: "Demo loading paused. The last step could not be confirmed, so some sample records may already have been added — try again here to continue, or cancel.", bn: "নমুনা তথ্য যোগ করা থেমেছে। শেষ ধাপ নিশ্চিত করা যায়নি, তাই কিছু নমুনা রেকর্ড ইতিমধ্যে যোগ হয়ে থাকতে পারে — চালিয়ে যেতে এখানেই আবার চেষ্টা করুন, অথবা বাতিল করুন।" }));
      onSeeded();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <div id="demo-data" className="note" style={{ marginTop: 16 }}>
      <p>{t(showcaseAccount
        ? { en: "Optional, for trying the app: fictional sample records. Adding them also approves message-only sample requests with replies to the configured demo providers for up to 29 days. You will be asked to confirm first. ", bn: "ঐচ্ছিক, অ্যাপটি দেখে নেওয়ার জন্য: কৃত্রিম নমুনা রেকর্ড। যোগ করলে নির্ধারিত ডেমো সেবাদাতার কাছে সর্বোচ্চ ২৯ দিনের জন্য শুধু নমুনা বার্তা ও উত্তরের অনুমতিও যাবে। আগে আপনার নিশ্চিতকরণ চাওয়া হবে। " }
        : { en: "Optional, for trying the app: sample records for this test account. You will be asked to confirm first. ", bn: "ঐচ্ছিক, অ্যাপটি দেখে নেওয়ার জন্য: এই পরীক্ষামূলক অ্যাকাউন্টে নমুনা রেকর্ড। আগে আপনার নিশ্চিতকরণ চাওয়া হবে। " })}
        <button type="button" className="link plain sm" ref={opener} aria-haspopup="dialog" disabled={busy} onClick={() => setConfirming(true)}>{busy ? t({ en: "Adding demo records…", bn: "নমুনা তথ্য যোগ হচ্ছে…" }) : t({ en: "Add sample data…", bn: "নমুনা তথ্য যোগ করুন…" })}</button>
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
      {confirming && createPortal(
        <div className="sv6 share-dialog-wrap" lang={language}>
          <div className="scrim" onClick={close} aria-hidden="true" />
          <div className="drawer sheet share-dialog" ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} tabIndex={-1}>
            <h2 id={`${id}-title`}>{t({ en: "Add sample data?", bn: "নমুনা তথ্য যোগ করবেন?" })}</h2>
            <div id={`${id}-body`}>
              <p>{t({ en: "This adds fictional sample records and module drafts to this account so you can try the app. They are not your real records.", bn: "এতে এই অ্যাকাউন্টে কৃত্রিম নমুনা রেকর্ড ও মডিউলের খসড়া যোগ হবে, যাতে অ্যাপটি দেখে নিতে পারেন। এগুলো আপনার আসল রেকর্ড নয়।" })}</p>
              {showcaseAccount && <p><b>{t({ en: "It also gives the configured demo providers permission, for up to 29 days, to receive sample messages and send sample replies.", bn: "এর সঙ্গে নির্ধারিত ডেমো সেবাদাতারা সর্বোচ্চ ২৯ দিনের জন্য নমুনা বার্তা পাওয়া ও নমুনা উত্তর পাঠানোর অনুমতিও পাবেন।" })}</b> {t({ en: "No diary and no real check-ins are included. You can review and stop this sharing any time in Bondhon.", bn: "কোনো ডায়েরি বা আসল খোঁজখবর এতে নেই। বন্ধনে যেকোনো সময় এই শেয়ার দেখে বন্ধ করতে পারবেন।" })}</p>}
              <p className="sm mu">{t({ en: "If you tapped this by mistake, choose Cancel — nothing will change.", bn: "ভুল করে চেপে থাকলে বাতিল বেছে নিন — কিছুই বদলাবে না।" })}</p>
              {progress && <p className="sm" role="status">{progress}</p>}
            </div>
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <button type="button" className="btn" ref={cancelButton} disabled={busy} onClick={close}>{t({ en: "Cancel — add nothing", bn: "বাতিল — কিছু যোগ করবেন না" })}</button>
              <button type="button" className="btn p" disabled={busy} onClick={() => void run()}>{busy
                ? t({ en: "Adding…", bn: "যোগ হচ্ছে…" })
                : showcaseAccount
                  ? t({ en: "Yes, add samples and give the 29-day demo permission", bn: "হ্যাঁ, নমুনা যোগ করুন ও ২৯ দিনের ডেমো অনুমতি দিন" })
                  : t({ en: "Yes, add the sample records", bn: "হ্যাঁ, নমুনা রেকর্ড যোগ করুন" })}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
