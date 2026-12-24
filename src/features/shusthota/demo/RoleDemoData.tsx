"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useModalFocus } from "@/components/accessibility/useModalFocus";
import { useLanguage } from "@/i18n/use-language";

/**
 * Sample-account preparation is never one tap: the button opens a
 * confirmation (Cancel focused by default) and the server requires an
 * explicit confirm flag. Mothers confirm in Shusthota's DemoDataBar, where
 * the 29-day demo-provider permission is spelled out.
 */
export function RoleDemoData({ role }: { role: string }) {
  const { language, t } = useLanguage();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setConfirming(false);
    opener.current?.focus();
  }, []);
  const dialog = useModalFocus<HTMLDivElement>(confirming, close);
  useEffect(() => {
    if (!confirming) return;
    const frame = window.requestAnimationFrame(() => cancelButton.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [confirming]);

  async function load() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/demo/seed", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      if (!response.ok) throw new Error("Not saved");
      setConfirming(false);
      opener.current?.focus();
      setMessage(t({ en: "Your fictional preparation is saved to your account.", bn: "কৃত্রিম প্রস্তুতির তথ্য আপনার অ্যাকাউন্টে সংরক্ষিত।" }));
    } catch {
      setMessage(t({ en: "Saving could not be confirmed — some sample records may already have been added. Check before trying again, or cancel.", bn: "সংরক্ষণ নিশ্চিত করা যায়নি — কিছু নমুনা রেকর্ড ইতিমধ্যে যোগ হয়ে থাকতে পারে। আবার চেষ্টার আগে দেখুন, অথবা বাতিল করুন।" }));
    } finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-card border border-pro-border p-4" lang={language}>
    <p>{t({ en: "Synthetic sample account", bn: "কৃত্রিম তথ্যের নমুনা অ্যাকাউন্ট" })}</p>
    {role === "mother"
      ? <Link href="/app/shusthota#demo-data" className="pro-btn pro-btn-secondary">{t({ en: "Load my module sample data", bn: "আমার মডিউলগুলোর নমুনা তথ্য লোড করুন" })}</Link>
      : <><button type="button" className="pro-btn pro-btn-secondary min-h-11" ref={opener} aria-haspopup="dialog" disabled={busy} onClick={() => setConfirming(true)}>{t({ en: "Prepare my sample account…", bn: "আমার নমুনা অ্যাকাউন্ট প্রস্তুত করুন…" })}</button>
        <Link className="underline" href={role === "provider" ? "/provider/bondhon" : "/supporter"}>{t({ en: "Open my authorized work", bn: "আমার অনুমোদিত কাজ খুলুন" })}</Link></>}
    <p role="status">{message}</p>
    {role === "mother" && <nav aria-label={t({ en: "My saved modules", bn: "আমার সংরক্ষিত মডিউল" })} className="flex flex-wrap gap-4">
      <Link className="underline" href="/account/barta">{t({ en: "My Barta history", bn: "আমার বার্তার ইতিহাস" })}</Link>
      <Link className="underline" href="/account/poth?tab=plan">{t({ en: "My Poth preparation", bn: "আমার পথের প্রস্তুতি" })}</Link>
    </nav>}
    {confirming && createPortal(
      <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" lang={language}>
        <div className="absolute inset-0 bg-black/40" onClick={close} aria-hidden="true" />
        <div ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} tabIndex={-1}
          className="relative grid w-full max-w-md gap-3 rounded-card border border-pro-border bg-pro-surface p-5 text-pro-text shadow-xl">
          <h2 id={`${id}-title`} className="text-lg font-semibold">{t({ en: "Prepare the sample account?", bn: "নমুনা অ্যাকাউন্ট প্রস্তুত করবেন?" })}</h2>
          <div id={`${id}-body`} className="grid gap-2">
            <p>{t({ en: "This adds fictional sample drafts to this account so you can try the app. They are not real records, and this button does not share anything with anyone.", bn: "এতে এই অ্যাকাউন্টে কৃত্রিম নমুনা খসড়া যোগ হবে, যাতে অ্যাপটি দেখে নিতে পারেন। এগুলো আসল রেকর্ড নয়, এবং এই বোতাম কারও সঙ্গে কিছু শেয়ার করে না।" })}</p>
            <p className="text-sm text-pro-muted">{t({ en: "If you tapped this by mistake, choose Cancel — nothing will change.", bn: "ভুল করে চেপে থাকলে বাতিল বেছে নিন — কিছুই বদলাবে না।" })}</p>
            {message && <p className="text-sm" role="status">{message}</p>}
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="pro-btn pro-btn-secondary min-h-11" ref={cancelButton} disabled={busy} onClick={close}>{t({ en: "Cancel — add nothing", bn: "বাতিল — কিছু যোগ করবেন না" })}</button>
            <button type="button" className="pro-btn pro-btn-primary min-h-11" disabled={busy} onClick={() => void load()}>{busy ? t({ en: "Preparing…", bn: "প্রস্তুত হচ্ছে…" }) : t({ en: "Yes, add the sample drafts", bn: "হ্যাঁ, নমুনা খসড়া যোগ করুন" })}</button>
          </div>
        </div>
      </div>,
      document.body,
    )}
  </section>;
}
