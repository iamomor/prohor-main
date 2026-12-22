"use client";
import Link from "next/link";
import { ArrowRight, Stethoscope } from "lucide-react";
type Language = "bn" | "en";
import { bartaActions, safeBartaActions } from "./barta-actions";
import { doctorConsultDraftKey } from "./doctor-consult";

/** Links to her own PROHOR pages, built only from the registry. Opening a page needs no confirm step. */
export function BartaActionLinks({ ids, locale, question, secondary = false }: { ids: unknown; locale: Language; question?: string; secondary?: boolean }) {
  const actions = safeBartaActions(ids);
  if (actions.length === 0) return null;
  const consult = actions.includes("doctorConsult");
  const rest = actions.filter(id => id !== "doctorConsult");
  // Only the one question she taps with travels, session-only, and Bondhon
  // deletes it on read. Nothing is sent until she reviews and consents there.
  const keepDraft = () => {
    try {
      if (question?.trim()) sessionStorage.setItem(doctorConsultDraftKey, JSON.stringify({ question: question.trim().slice(0, 1000), at: Date.now() }));
      else sessionStorage.removeItem(doctorConsultDraftKey);
    } catch { /* storage unavailable: the form simply opens blank */ }
  };
  return (
    <div lang={locale}>
      {consult && (
        <div className="mt-3 rounded-2xl border border-pro-control-border bg-pro-elevated p-4">
          <p className="text-sm font-semibold text-pro-primary">
            {secondary
              ? (locale === "bn" ? "পাশাপাশি আপনার ডাক্তারকেও জানিয়ে রাখতে পারেন" : "You can also tell your doctor alongside")
              : (locale === "bn" ? "এটা ডাক্তারকে জিজ্ঞেস করে নেওয়া ভালো" : "This is worth asking your doctor")}
          </p>
          <p className="mt-1 text-sm text-pro-muted">
            {secondary
              ? (locale === "bn"
                ? "আগে ৯৯৯-এ কল করুন বা হাসপাতালে যান — সেটাই প্রথম কাজ। ডাক্তারকে জানানো শুধু পাশাপাশি; তাঁর উত্তরের অপেক্ষা করে বাসায় থাকবেন না। পাঠানোর আগে আপনি দেখে অনুমতি দেবেন। এখন এটি সিমুলেটেড ডেমো, আসল ডাক্তার উত্তর দেবেন না।"
                : "Call 999 or go to hospital first — that is the first step. Telling your doctor is only alongside; do not stay home waiting for their reply. You review and approve before anything is sent. This is currently a simulated demo; no real doctor will reply.")
              : (locale === "bn"
                ? "বার্তা নিশ্চিত উত্তর দিতে পারছে না। বন্ধনে আপনার ডাক্তারকে এই প্রশ্নটাই পাঠাতে পারেন — পাঠানোর আগে আপনি দেখে অনুমতি দেবেন। এখন এটি সিমুলেটেড ডেমো, আসল ডাক্তার উত্তর দেবেন না।"
                : "Barta cannot answer this with certainty. You can send this question to your doctor in Bondhon — you review and approve before anything is sent. This is currently a simulated demo; no real doctor will reply.")}
          </p>
          {/* Plain anchor on purpose: a full navigation cannot die on a
              stale client bundle after a deploy the way client-side routing
              did live ("This page couldn't load"). */}
          <a href={bartaActions.doctorConsult.href} onClick={keepDraft}
            className={`${secondary ? "pro-btn" : "pro-btn pro-btn-primary"} mt-3 inline-flex min-h-11 items-center gap-1.5 no-underline`}>
            <Stethoscope size={16} aria-hidden="true" />
            {bartaActions.doctorConsult.label[locale]} <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      )}
      {rest.length > 0 && (
        <nav aria-label={locale === "bn" ? "প্রহরে খুলুন" : "Open in PROHOR"} className="mt-3 flex flex-wrap gap-2">
          {rest.map((id) => (
            <Link key={id} href={bartaActions[id].href}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-pro-control-border bg-pro-elevated px-4 text-sm font-semibold text-pro-primary no-underline hover:bg-pro-surface focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">
              {bartaActions[id].label[locale]} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
