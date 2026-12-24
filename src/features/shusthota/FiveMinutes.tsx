"use client";

import { HeartHandshake, Phone, Wind } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ReadAloudButton } from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { useSafetyBase } from "@/features/shonket/safety-base";
import { noteCalmSession } from "./weekly-recap";

type Words = { en: string; bn: string };
// Draft calm scripts: general relaxation only, no health claims. Need native-speaker review.
export const choices: { id: string; label: Words; steps: Words[] }[] = [
  { id: "breathing", label: { en: "Slow breathing", bn: "ধীরে শ্বাস" }, steps: [
    { en: "Close your eyes if you like.", bn: "চোখ বন্ধ করুন, যদি চান।" },
    { en: "Breathe in slowly… and breathe out slowly.", bn: "ধীরে শ্বাস নিন… আর ধীরে ছাড়ুন।" },
    { en: "Let your shoulders drop a little with each breath out.", bn: "প্রতিবার শ্বাস ছাড়ার সময় কাঁধ একটু আলগা করে দিন।" },
    { en: "These five minutes are only yours.", bn: "এই পাঁচ মিনিট শুধু আপনার।" },
  ] },
  { id: "rest", label: { en: "Body rest", bn: "শরীরের বিশ্রাম" }, steps: [
    { en: "Sit or lie in a way that feels comfortable.", bn: "যেভাবে আরাম লাগে, বসুন বা শুয়ে পড়ুন।" },
    { en: "Notice your feet, then your legs, and let them feel heavy.", bn: "পায়ের পাতা, তারপর পা খেয়াল করুন, ভারী হতে দিন।" },
    { en: "Notice your hands and your face, and let them soften.", bn: "হাত আর মুখ খেয়াল করুন, নরম হতে দিন।" },
    { en: "Stay here as long as you like.", bn: "যতক্ষণ ইচ্ছা, এভাবে থাকুন।" },
  ] },
  { id: "sleep", label: { en: "Sleep wind-down", bn: "ঘুমের আগে" }, steps: [
    { en: "Dim the light if you can.", bn: "পারলে আলো একটু কমিয়ে দিন।" },
    { en: "Let today's tasks wait until tomorrow.", bn: "আজকের কাজগুলো কালকের জন্য রেখে দিন।" },
    { en: "Breathe out a little longer than you breathe in.", bn: "শ্বাস নেওয়ার চেয়ে একটু লম্বা করে ছাড়ুন।" },
    { en: "Rest now. Sleep may come in pieces, and that is all right.", bn: "এখন বিশ্রাম নিন। ঘুম টুকরো টুকরো আসতে পারে, তাতেও কোনো সমস্যা নেই।" },
  ] },
  { id: "quiet", label: { en: "Quiet reflection (faith-friendly)", bn: "নীরব প্রার্থনা বা ভাবনা" }, steps: [
    { en: "If you wish, take a quiet moment for a prayer or a thought of your own.", bn: "চাইলে নিজের মতো করে একটু নীরবে প্রার্থনা বা ভাবনার সময় নিন।" },
    { en: "There is nothing you need to say or do.", bn: "কিছু বলতে বা করতে হবে না।" },
    { en: "When you are ready, open your eyes.", bn: "প্রস্তুত হলে চোখ খুলুন।" },
  ] },
];

/** Five minutes for me (V1): she picks one, the steps read slowly on her device, she can close it any time. */
export function FiveMinutes() {
  const { language } = useLanguage();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  const [open, setOpen] = useState<string | null>(null);
  const [done, setDone] = useState<Words | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const chosen = choices.find((c) => c.id === open);
  useEffect(() => { if (open) heading.current?.focus(); }, [open]);
  return (
    <section id="five-minutes" aria-labelledby="five-minutes-title" className="grid gap-3 rounded-card border border-pro-border bg-pro-surface p-5" data-five-minutes>
      <h2 id="five-minutes-title" className="flex items-center gap-2 text-xl font-semibold"><Wind className="size-5 text-pro-primary" aria-hidden="true" />{w({ en: "Five minutes for me", bn: "পাঁচ মিনিট নিজের জন্য" })}</h2>
      {!chosen ? (
        <>
          <p>{w({ en: "Choose one. You can stop any time.", bn: "একটি বেছে নিন। যেকোনো সময় থামাতে পারবেন।" })}</p>
          {done && <p role="status" className="rounded-card border border-pro-border bg-pro-elevated p-3">{w({ en: `Well done — you finished “${done.en}”. This is counted only on this device; it does not appear in the calendar day detail and is not sent anywhere.`, bn: `ভালো করেছেন — “${done.bn}” শেষ করেছেন। এই হিসাব শুধু এই ডিভাইসেই থাকে; ক্যালেন্ডারের দিনের বিবরণে এটি দেখায় না এবং কোথাও পাঠানো হয় না।` })}</p>}
          <div className="flex flex-wrap gap-2">
            {choices.map((c) => <button key={c.id} type="button" className="min-h-11 rounded-pill border border-pro-control-border bg-pro-elevated px-4 font-semibold text-pro-primary" onClick={() => { setDone(null); setOpen(c.id); }}>{w(c.label)}</button>)}
          </div>
        </>
      ) : (
        <div className="grid gap-3">
          <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold">{w(chosen.label)}</h3>
          <ol className="grid gap-2 text-lg leading-relaxed">{chosen.steps.map((s) => <li key={s.en}>{w(s)}</li>)}</ol>
          <div className="flex flex-wrap items-center gap-2">
            <ReadAloudButton text={chosen.steps.map(w).join(" ")} language={language} label={w({ en: "Read it to me slowly", bn: "ধীরে পড়ে শোনান" })} />
            <button type="button" className="min-h-11 rounded-pill bg-pro-primary px-4 font-semibold text-pro-on-primary" onClick={() => { noteCalmSession(); setDone(chosen.label); setOpen(null); }}>{w({ en: "I have finished", bn: "শেষ করেছি" })}</button>
            <button type="button" className="min-h-11 rounded-pill border border-pro-control-border bg-pro-elevated px-4 font-semibold text-pro-primary" onClick={() => setOpen(null)}>{w({ en: "Stop", bn: "থামুন" })}</button>
          </div>
        </div>
      )}
      <p className="text-sm text-pro-muted">{w({ en: "Nothing is recorded unless you finish; then only that count stays on this device. Stopping counts nothing. Draft wording, awaiting review.", bn: "শেষ না করলে কিছুই নথিভুক্ত হয় না; শেষ করলে শুধু সেই হিসাব এই ডিভাইসে থাকে। থামলে হিসাব হয় না। খসড়া লেখা, যাচাই বাকি।" })}</p>
    </section>
  );
}

/** Someone to talk to (F1): reviewed help and a person, never a model. */
export function TalkToSomeone({ difficult = false }: { difficult?: boolean }) {
  const { language } = useLanguage();
  const safetyBase = useSafetyBase();
  const w = (words: Words) => (language === "bn" ? words.bn : words.en);
  const id = useId();
  // Inside the mood check-in (an h3 card) this sits one level lower.
  const Heading = difficult ? "h4" : "h2";
  return (
    <section aria-labelledby={id} className="grid gap-3 rounded-card border border-pro-border bg-pro-elevated p-5" data-talk-to-someone>
      <Heading id={id} className="flex items-center gap-2 text-xl font-semibold"><HeartHandshake className="size-5 text-pro-primary" aria-hidden="true" />{w({ en: "Someone to talk to", bn: "কারো সাথে কথা বলুন" })}</Heading>
      {difficult && <p className="font-semibold">{w({ en: "It sounds like a hard day. You are not alone.", bn: "কঠিন দিন যাচ্ছে, বুঝতে পারছি। আপনি একা নন।" })}</p>}
      <div className="flex flex-wrap gap-2">
        <Link href={`${safetyBase}/information/perinatal-mental-health`} className="pro-btn pro-btn-secondary">{w({ en: "Read what can help now", bn: "এখন কী সাহায্য করতে পারে, পড়ুন" })}</Link>
        <Link href="/app/care/new" className="pro-btn pro-btn-secondary">{w({ en: "Ask a person to contact me", bn: "কেউ আমার সাথে যোগাযোগ করুক" })}</Link>
        <a href="tel:16263" className="pro-btn pro-btn-secondary"><Phone size={16} aria-hidden="true" />{w({ en: "Health line 16263", bn: "স্বাস্থ্য বাতায়ন ১৬২৬৩" })}</a>
        <a href="tel:999" className="pro-btn pro-btn-primary"><Phone size={16} aria-hidden="true" />{w({ en: "Emergency 999", bn: "জরুরি ৯৯৯" })}</a>
      </div>
      <p className="text-sm text-pro-muted">{w({ en: "No AI is used here. A request is only sent if you write and send it yourself.", bn: "এখানে কোনো এআই নেই। আপনি নিজে লিখে না পাঠালে কোনো অনুরোধ যায় না।" })}</p>
    </section>
  );
}

/** Public calm page: reachable signed out, with help always beside it. */
export function CalmPage() {
  const { language } = useLanguage();
  return (
    <div className="grid max-w-3xl gap-5" lang={language}>
      <h1 id="shonket-screen-title" tabIndex={-1} className="text-3xl font-semibold">{language === "bn" ? "একটু থামুন" : "A quiet moment"}</h1>
      <FiveMinutes />
      <TalkToSomeone />
    </div>
  );
}
