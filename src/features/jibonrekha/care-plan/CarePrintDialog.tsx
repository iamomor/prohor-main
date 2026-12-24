"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { ChevronLeft, Printer } from "lucide-react";
import Link from "next/link";
import { AppDialog } from "@/components/ui/AppDialog";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";
import { isolateSummaryPrint } from "./print-only";
import "./care-plan-print.css";

export function CarePrintDialog({ title, onClose, children, canPrint = true, returnFocusTo }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  canPrint?: boolean;
  returnFocusTo?: HTMLElement | null;
}) {
  const t = useL();
  const id = useId();
  const paper = useRef<HTMLElement>(null);
  useEffect(() => {
    let clear: (() => void) | undefined;
    const beforePrint = () => { clear ??= isolateSummaryPrint(paper.current); };
    const afterPrint = () => { clear?.(); clear = undefined; };
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
      afterPrint();
    };
  }, []);
  return <AppDialog bare open onClose={onClose} labelledBy={id} returnFocusTo={returnFocusTo} className="jr-care-print-dialog">
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={ui.link} onClick={onClose}><ChevronLeft className="size-4" aria-hidden="true" />{t("Change selection", "বাছাই বদলান")}</button>
        <button type="button" className={ui.primary} disabled={!canPrint} onClick={() => {
          // Consent record (M36), fire-and-forget: printing never waits on it.
          void fetch("/api/jibonrekha/consent", { method: "POST", keepalive: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind: "print", document: title.slice(0, 80) }) }).catch(() => undefined);
          window.print();
        }}><Printer className="size-4" aria-hidden="true" />{t("Print or save as PDF", "প্রিন্ট বা PDF")}</button>
      </div>
      <p className="jr-print-notice">{t("This preview shows exactly what will print. Nothing has been sent.", "এই পূর্বরূপে যা দেখছেন, ঠিক তাই প্রিন্ট হবে। কোথাও কিছু পাঠানো হয়নি।")}{" "}
        <Link href="/app/bondhon" className={ui.link}>{t("Give separate consent in Bondhon", "বন্ধনে আলাদা সম্মতি দিন")}</Link>
      </p>
      <article ref={paper} lang={t.bn ? "bn" : "en"} className="jr-care-print-paper grid min-w-0 gap-4 rounded-field border border-pro-border p-4 sm:p-6">
        <h2 id={id} className="text-xl font-semibold">{title}</h2>
        {children}
      </article>
    </div>
  </AppDialog>;
}
