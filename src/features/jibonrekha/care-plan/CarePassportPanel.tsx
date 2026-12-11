"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, ChevronLeft, Plus, Printer, X } from "lucide-react";
import { EMPTY_WATCH, readWatch, subscribeWatch } from "@/features/shonket/first-24h";
import type { AccountRecordsData } from "../account-records-model";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";
import { itemCopy, statusCopy } from "./BirthPlanPanel";
import { readPlan } from "./birth-plan";
import { buildPassport, emptyPassportChoice, isEmptyPassport, passportSections, type PassportChoice, type PassportSection } from "./passport";
import { printOnly } from "./print-only";
import { provenanceCopy } from "./VisitPrepPanel";
import { provenanceOf, selectable } from "./visit-prep";
import "./care-plan-print.css";

const sectionCopy: Record<PassportSection, [string, string]> = {
  profile: ["My name", "আমার নাম"], pregnancy: ["Pregnancy stage and dates", "গর্ভকাল ও তারিখ"],
  measurements: ["Measurements", "মাপ"], reports: ["Values from reports", "রিপোর্টের মান"], visits: ["Visits", "ভিজিট"],
  medicines: ["Medicines and allergies", "ওষুধ ও অ্যালার্জি"], birthPlan: ["Birth preparation", "প্রসবের প্রস্তুতি"],
  contacts: ["People to call", "যাদের ফোন করবেন"], questions: ["Questions", "প্রশ্ন"],
};

/** Maternal Care Passport: choose sections and rows, review the exact document, then print. Nothing is stored or sent. */
export function CarePassportPanel({ records, pregnancyId, stage, kindLabel }: { records: AccountRecordsData; pregnancyId: string | null; stage: string | null; kindLabel: (kind: string) => string }) {
  const t = useL();
  const watch = useSyncExternalStore(subscribeWatch, readWatch, () => EMPTY_WATCH);
  const [choice, setChoice] = useState<PassportChoice>(emptyPassportChoice);
  const [reviewing, setReviewing] = useState(false);
  const [draftQuestion, setDraftQuestion] = useState("");
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  const locale = t.bn ? "bn-BD" : "en-GB";
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });
  const stamp = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const pickable = selectable(records);
  const motherVisits = records.visits.filter(v => v.subject === "mother").sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const isReport = (o: (typeof pickable)[number]) => ["extracted_verified", "extracted_unverified"].includes(provenanceOf(o));
  const set = (change: Partial<PassportChoice>) => setChoice(c => ({ ...c, ...change }));
  const toggleIn = (key: "observations" | "visits", id: string) => setChoice(c => ({ ...c, [key]: c[key].includes(id) ? c[key].filter(x => x !== id) : [...c[key], id] }));
  const on = (s: PassportSection) => choice.sections[s] === true;
  const doc = generatedAt ? buildPassport(records, choice, { now: generatedAt, pregnancyId, stage, plan: readPlan(), facility: watch.facilityName,
    transport: watch.transport ? `${watch.transport.name}${watch.transport.phone ? ` · ${watch.transport.phone}` : ""}` : undefined }) : null;

  const check = (checked: boolean, onChange: () => void, label: React.ReactNode, hint?: React.ReactNode) => <label className="flex min-h-11 items-start gap-3 rounded-field px-2 py-1.5 hover:bg-pro-surface">
    <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--pro-primary)]" checked={checked} onChange={onChange} />
    <span className="grid min-w-0"><span className="[overflow-wrap:anywhere]">{label}</span>{hint && <span className="text-sm text-pro-muted">{hint}</span>}</span></label>;

  const rows = (list: typeof pickable) => list.length === 0 ? <p className="ps-10 text-sm text-pro-muted">{t("Nothing recorded yet.", "এখনও কিছু লেখা নেই।")}</p>
    : <div className="grid ps-8">{list.slice(0, 30).map(o => <div key={o.id}>{check(choice.observations.includes(o.id), () => toggleIn("observations", o.id),
      `${kindLabel(o.kind)}: ${o.value} ${o.unit ?? ""}`, `${day.format(new Date(o.observed_at))} · ${t(...provenanceCopy[provenanceOf(o)])}`)}</div>)}</div>;

  if (reviewing && doc) {
    const table = (title: string, lines: typeof doc.measurements) => lines.length > 0 && <section className="grid gap-1"><h4 className="font-semibold">{title}</h4>
      <table className="w-full border-collapse text-left text-sm"><thead><tr className="border-b border-pro-text"><th scope="col" className="p-1.5">{t("Item", "তথ্য")}</th><th scope="col" className="p-1.5">{t("Value", "মান")}</th><th scope="col" className="p-1.5">{t("Date", "তারিখ")}</th><th scope="col" className="p-1.5">{t("Source", "উৎস")}</th></tr></thead>
        <tbody>{lines.map(l => <tr key={l.id} className="border-b border-pro-border"><td className="p-1.5">{kindLabel(l.kind)}</td><td className="p-1.5">{l.value} {l.unit}</td><td className="p-1.5">{day.format(new Date(l.observedAt))}</td><td className="p-1.5">{t(...provenanceCopy[l.provenance])}</td></tr>)}</tbody></table></section>;
    return (
      <section aria-labelledby="passport-title" className={`${ui.card} grid gap-4 sm:p-6`}>
        <button type="button" className={`${ui.link} w-fit text-sm`} onClick={() => setReviewing(false)}><ChevronLeft className="size-4" aria-hidden="true" />{t("Change what is included", "কী থাকবে তা বদলান")}</button>
        <p role="status" className="rounded-field bg-pro-info-soft p-3 text-sm text-pro-info">{t("Review: this is exactly what will print. Nothing has been sent or saved anywhere.", "দেখে নিন: ঠিক এটুকুই প্রিন্ট হবে। কোথাও কিছু পাঠানো বা রাখা হয়নি।")}</p>
        <article className="passport-print grid gap-4 rounded-field border border-pro-border bg-pro-surface p-4 sm:p-6">
          <header className="grid gap-1 border-b border-pro-border pb-3">
            <h3 id="passport-title" className="text-xl font-semibold">{t("My care passport", "আমার যত্নের পাসপোর্ট")}</h3>
            <p className="text-sm">{t("Prepared by me from my own PROHOR records. It is not an official, government-issued or clinician-certified document; please check values with your own records.",
              "আমার নিজের প্রহর রেকর্ড থেকে আমি তৈরি করেছি। এটি সরকারি বা চিকিৎসক-প্রত্যয়িত কোনো নথি নয়; মানগুলো নিজের কাগজের সঙ্গে মিলিয়ে নিন।")}</p>
            <p className="text-sm text-pro-muted">{t("Generated", "তৈরি")}: {stamp.format(generatedAt!)}</p>
          </header>
          {isEmptyPassport(doc) && <p className="text-pro-muted">{t("Nothing is selected yet. Go back and choose what to include.", "এখনও কিছু বাছা হয়নি। ফিরে গিয়ে কী রাখবেন বাছুন।")}</p>}
          {doc.name && <p><strong>{t("Name", "নাম")}:</strong> {doc.name}</p>}
          {doc.pregnancy && <dl className="grid gap-1 text-sm sm:grid-cols-3">
            <div><dt className="text-pro-muted">{t("Stage", "সময়কাল")}</dt><dd className="font-semibold">{doc.pregnancy.stage ?? "—"}</dd></div>
            <div><dt className="text-pro-muted">{t("Due date (estimate)", "সম্ভাব্য প্রসবের তারিখ")}</dt><dd className="font-semibold">{doc.pregnancy.dueDate ? day.format(new Date(`${doc.pregnancy.dueDate}T00:00:00+06:00`)) : "—"}</dd></div>
            <div><dt className="text-pro-muted">{t("Last period", "শেষ মাসিক")}</dt><dd className="font-semibold">{doc.pregnancy.lmp ? day.format(new Date(`${doc.pregnancy.lmp}T00:00:00+06:00`)) : "—"}</dd></div></dl>}
          {table(t("Measurements", "মাপ"), doc.measurements)}
          {table(t("Values from reports", "রিপোর্টের মান"), doc.reports)}
          {doc.visits.length > 0 && <section><h4 className="font-semibold">{t("Visits", "ভিজিট")}</h4><ul className="list-disc ps-5 text-sm">{doc.visits.map(v => <li key={v.id}>{day.format(new Date(v.at))}{v.place ? ` · ${v.place}` : ""}</li>)}</ul></section>}
          {(doc.medicines || doc.allergies) && <section className="text-sm"><h4 className="font-semibold">{t("Medicines and allergies (my own list, checked by me)", "ওষুধ ও অ্যালার্জি (আমার নিজের তালিকা, আমি দেখেছি)")}</h4>
            {doc.medicines && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{t("Medicines", "ওষুধ")}: {doc.medicines}</p>}
            {doc.allergies && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{t("Allergies", "অ্যালার্জি")}: {doc.allergies}</p>}</section>}
          {doc.birthPlan && <section className="text-sm"><h4 className="font-semibold">{t("Birth preparation", "প্রসবের প্রস্তুতি")}</h4>
            <p>{t("Preferred facility", "পছন্দের সেবাকেন্দ্র")}: {doc.birthPlan.facility ?? "—"}</p><p>{t("Transport", "যানবাহন")}: {doc.birthPlan.transport ?? "—"}</p>
            {doc.birthPlan.items.map(item => <p key={item.id} className="[overflow-wrap:anywhere]">{t(itemCopy[item.id].en, itemCopy[item.id].bn)} ({t(...statusCopy[item.status as keyof typeof statusCopy])}): {item.amount !== null ? `৳${new Intl.NumberFormat(locale).format(item.amount)} ` : ""}{item.text}</p>)}</section>}
          {doc.contacts && <p className="text-sm whitespace-pre-line [overflow-wrap:anywhere]"><strong>{t("People to call", "যাদের ফোন করবেন")}:</strong> {doc.contacts}</p>}
          {doc.questions.length > 0 && <section className="text-sm"><h4 className="font-semibold">{t("Questions for the doctor", "চিকিৎসকের জন্য প্রশ্ন")}</h4><ol className="list-decimal ps-5">{doc.questions.map((q, i) => <li key={i} className="[overflow-wrap:anywhere]">{q}</li>)}</ol></section>}
          <footer className="border-t border-pro-border pt-2 text-xs text-pro-muted">{t("Device data (Google Health) is never included. Source labels show who entered each value.", "ডিভাইসের তথ্য (Google Health) কখনও যোগ হয় না। প্রতিটি মান কে লিখেছেন তা উৎসে দেখানো আছে।")}</footer>
        </article>
        <button type="button" className={`${ui.primary} w-fit`} disabled={isEmptyPassport(doc)} onClick={event => printOnly(event.currentTarget.parentElement?.querySelector<HTMLElement>(".passport-print") ?? null)}><Printer className="size-5" aria-hidden="true" />{t("Print or save as PDF", "প্রিন্ট বা PDF")}</button>
      </section>
    );
  }

  return (
    <section aria-labelledby="passport-choose-title" className={`${ui.card} grid gap-4 sm:p-6`}>
      <header className="grid gap-1">
        <h2 id="passport-choose-title" className="text-2xl font-semibold">{t("My care passport", "আমার যত্নের পাসপোর্ট")}</h2>
        <p className="text-sm text-pro-muted">{t("One printable page to take to any consultation. Only what you tick is included; you review it before printing.", "যেকোনো পরামর্শে নেওয়ার মতো একটি প্রিন্টযোগ্য পাতা। শুধু যা টিক দেবেন তাই থাকবে; প্রিন্টের আগে দেখে নেবেন।")}</p>
      </header>
      <fieldset className="grid gap-1 rounded-field border border-pro-border p-2">
        <legend className="px-1 font-semibold">{t("Include", "যা থাকবে")}</legend>
        {passportSections.map(section => <div key={section} className="grid">
          {check(on(section), () => setChoice(c => ({ ...c, sections: { ...c.sections, [section]: !on(section) } })), t(...sectionCopy[section]))}
          {on(section) && section === "profile" && <label className={`${ui.field} ps-10`}>{t("Name as you want it printed", "যেভাবে নাম ছাপাতে চান")}<input className={ui.input} maxLength={120} value={choice.name} onChange={e => set({ name: e.target.value })} /></label>}
          {on(section) && section === "pregnancy" && !pregnancyId && <p className="ps-10 text-sm text-pro-muted">{t("No pregnancy dates recorded.", "গর্ভকালের তারিখ লেখা নেই।")}</p>}
          {on(section) && section === "measurements" && rows(pickable.filter(o => !isReport(o)))}
          {on(section) && section === "reports" && rows(pickable.filter(isReport))}
          {on(section) && section === "visits" && (motherVisits.length === 0 ? <p className="ps-10 text-sm text-pro-muted">{t("No visits recorded.", "কোনো ভিজিট লেখা নেই।")}</p>
            : <div className="grid ps-8">{motherVisits.slice(0, 20).map(v => <div key={v.id}>{check(choice.visits.includes(v.id), () => toggleIn("visits", v.id), day.format(new Date(v.occurred_at)), v.place_note ?? undefined)}</div>)}</div>)}
          {on(section) && section === "medicines" && <div className="grid gap-2 ps-10">
            <label className={ui.field}>{t("Medicines you take now", "এখন যে ওষুধ খান")}<textarea className={`${ui.input} min-h-16`} maxLength={1500} value={choice.medicines} onChange={e => set({ medicines: e.target.value, medicinesConfirmed: false })} /></label>
            <label className={ui.field}>{t("Allergies", "অ্যালার্জি")}<textarea className={`${ui.input} min-h-16`} maxLength={600} value={choice.allergies} onChange={e => set({ allergies: e.target.value, medicinesConfirmed: false })} /></label>
            {check(choice.medicinesConfirmed, () => set({ medicinesConfirmed: !choice.medicinesConfirmed }), t("I checked these lists; include them", "তালিকাগুলো দেখেছি; যোগ করুন"))}</div>}
          {on(section) && section === "questions" && <div className="grid gap-2 ps-10">
            <div className="flex gap-2"><label className={`${ui.field} min-w-0 flex-1`}><span className="sr-only">{t("New question", "নতুন প্রশ্ন")}</span>
              <input className={ui.input} maxLength={300} value={draftQuestion} placeholder={t("Type a question", "একটি প্রশ্ন লিখুন")} onChange={e => setDraftQuestion(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && draftQuestion.trim()) { e.preventDefault(); set({ questions: [...choice.questions, draftQuestion.trim()].slice(0, 15) }); setDraftQuestion(""); } }} /></label>
              <button type="button" className={`${ui.secondary} self-end`} onClick={() => { if (draftQuestion.trim()) { set({ questions: [...choice.questions, draftQuestion.trim()].slice(0, 15) }); setDraftQuestion(""); } }}><Plus className="size-4" aria-hidden="true" />{t("Add", "যোগ")}</button></div>
            {choice.questions.map((q, i) => <p key={`${i}-${q}`} className="flex items-start justify-between gap-2 rounded-field bg-pro-surface p-2 text-sm"><span className="[overflow-wrap:anywhere]">{q}</span>
              <button type="button" className="min-h-11 min-w-11 shrink-0" onClick={() => set({ questions: choice.questions.filter((_, j) => j !== i) })}><X className="mx-auto size-4" aria-hidden="true" /><span className="sr-only">{t("Remove question", "প্রশ্ন সরান")}</span></button></p>)}</div>}
        </div>)}
      </fieldset>
      <button type="button" className={`${ui.primary} w-fit`} onClick={() => { setGeneratedAt(new Date()); setReviewing(true); }}><Check className="size-5" aria-hidden="true" />{t("Review before printing", "প্রিন্টের আগে দেখে নিন")}</button>
    </section>
  );
}
