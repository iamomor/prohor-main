"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Plus, X } from "lucide-react";
import type { AccountRecordsData } from "../account-records-model";
import { ui } from "../jibonrekha-ui";
import { useL } from "../use-l";
import { CarePrintDialog } from "./CarePrintDialog";
import { buildSummary, emptyChoice, provenanceOf, selectable, type Provenance, type VisitChoice } from "./visit-prep";

export const provenanceCopy: Record<Provenance, [string, string]> = {
  self_reported: ["You entered", "আপনার লেখা"],
  extracted_unverified: ["From report · not yet checked", "রিপোর্ট থেকে · এখনও যাচাই হয়নি"],
  extracted_verified: ["From report · checked by you", "রিপোর্ট থেকে · আপনি যাচাই করেছেন"],
  clinician_confirmed: ["Clinician confirmed", "চিকিৎসক নিশ্চিত করেছেন"],
  clinician_entered: ["Clinician entered · not confirmed", "চিকিৎসক লিখেছেন · নিশ্চিত নয়"],
  device: ["Device", "ডিভাইস"],
  unknown: ["Source unclear", "উৎস অস্পষ্ট"],
};
type Step = "when" | "records" | "notes" | "questions";

/** Prepare for my visit: pick from her own records, add notes, preview, print. Nothing is sent anywhere. */
export function VisitPrepPanel({ records, stage, kindLabel, onQuestionCount, onStepChange }: {
  records: AccountRecordsData; stage: string | null; kindLabel: (kind: string) => string;
  onQuestionCount?: (count: number) => void;
  onStepChange?: (step: number) => void;
}) {
  const t = useL();
  const [choice, setChoice] = useState<VisitChoice>(() => {
    try { const raw = window.localStorage.getItem("prohor:jibonrekha:visit-choice"); return raw ? { ...emptyChoice(), ...(JSON.parse(raw) as Partial<VisitChoice>) } : emptyChoice(); }
    catch { return emptyChoice(); }
  });
  const [visitDate, setVisitDate] = useState(() => { try { return window.localStorage.getItem("prohor:jibonrekha:visit-date") ?? ""; } catch { return ""; } });
  useEffect(() => { try { window.localStorage.setItem("prohor:jibonrekha:visit-choice", JSON.stringify(choice)); } catch { /* device storage full/blocked */ } }, [choice]);
  useEffect(() => { try { window.localStorage.setItem("prohor:jibonrekha:visit-date", visitDate); } catch { /* ignore */ } }, [visitDate]);
  const [open, setOpen] = useState<Step>("when");
  const [draftQuestion, setDraftQuestion] = useState("");
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    onQuestionCount?.(choice.questions.length);
  }, [choice.questions.length, onQuestionCount]);
  const locale = t.bn ? "bn-BD" : "en-GB";
  const n = (value: number) => new Intl.NumberFormat(locale).format(value);
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" });
  const pickable = selectable(records);
  const pastVisits = records.visits.filter(v => v.subject === "mother").sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, 5);
  const summary = buildSummary(records, choice, { visitDate: visitDate || null, stage });
  const reportRows = pickable.filter(o => ["extracted_verified", "extracted_unverified"].includes(provenanceOf(o)));
  const ownRows = pickable.filter(o => !reportRows.includes(o));
  const toggle = (id: string) => setChoice(c => ({ ...c, observations: c.observations.includes(id) ? c.observations.filter(x => x !== id) : [...c.observations, id] }));
  const addQuestion = () => { const q = draftQuestion.trim(); if (q) { setChoice(c => ({ ...c, questions: [...c.questions, q].slice(0, 15) })); setDraftQuestion(""); } };

  const steps = [
    { id: "when", title: t("Date and stage", "তারিখ ও পর্যায়") },
    { id: "records", title: t("Measurements and reports", "মাপ ও রিপোর্ট") },
    { id: "notes", title: t("Symptoms and medicines", "উপসর্গ ও ওষুধ") },
    { id: "questions", title: t("Questions", "প্রশ্ন") },
  ] as const;
  const activeStep = steps.findIndex(step => step.id === open);
  function goToStep(step: Step) {
    setOpen(step);
    onStepChange?.(steps.findIndex(item => item.id === step) + 1);
    setPreview(false);
    document.getElementById(`visit-step-${step}`)?.focus();
  }
  const section = (step: Step, body: React.ReactNode) => open === step && <div className="grid gap-3">{body}</div>;

  const rowList = (rows: typeof pickable, empty: string) => rows.length === 0 ? <p className="text-sm text-pro-muted">{empty}</p> :
    <ul className="grid gap-1">{rows.slice(0, 30).map(o => { const p = provenanceOf(o); return <li key={o.id}>
      <label className="flex min-h-11 items-start gap-3 rounded-field px-2 py-1.5 hover:bg-pro-surface">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--pro-primary)]" checked={choice.observations.includes(o.id)} onChange={() => toggle(o.id)} />
        <span className="grid min-w-0"><span className="font-semibold [overflow-wrap:anywhere]">{kindLabel(o.kind)}: {o.value} {o.unit ?? ""}</span>
          <span className="text-sm text-pro-muted">{day.format(new Date(o.observed_at))} · <span className={p === "extracted_unverified" ? "font-semibold text-pro-warning" : ""}>{t(...provenanceCopy[p])}</span></span></span>
      </label></li>; })}</ul>;

  return (
    <section aria-labelledby="visit-prep-title" className={`${ui.card} grid gap-5 sm:p-6`}>
      <header className="grid gap-2">
        <h2 id="visit-prep-title" className="text-2xl font-semibold">{t("Before seeing a doctor", "ডাক্তার দেখানোর আগে")}</h2>
        <p className="text-sm text-pro-muted">{t("Choose only what you want to bring. Nothing is sent to anyone; you print or save it yourself. Device (Google Health) data is not included.",
          "চার ধাপে গুছিয়ে নিন। শেষে এক পাতা পাবেন — ফোনে দেখাবেন বা প্রিন্ট করবেন।")}</p>
      </header>
      <ol aria-label={t("Visit preparation steps", "ভিজিটের প্রস্তুতির ধাপ")} className="jr-visit-steps">
        {steps.map(({ id, title }, index) => <li key={id}>
          <button id={`visit-step-${id}`} type="button" aria-current={open === id ? "step" : undefined} aria-controls="visit-step-panel" onClick={() => goToStep(id)}>
            <span>{n(index + 1)}</span>{title}
          </button>
        </li>)}
      </ol>
      <div id="visit-step-panel" className="grid gap-3" role="region" aria-labelledby={`visit-step-${open}`}>
        {section("when", <>
          <label className={ui.field}>{t("Date of the visit", "ভিজিটের তারিখ")}<input type="date" className={ui.input} value={visitDate} onChange={e => setVisitDate(e.target.value)} /></label>
          {pastVisits.length > 0 && <p className="text-sm text-pro-muted">{t("Your recorded visits: ", "আপনার লেখা ভিজিট: ")}{pastVisits.map(v => day.format(new Date(v.occurred_at))).join(", ")}</p>}
          {stage && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--pro-primary)]" checked={choice.includeStage} onChange={e => { const v = e.target.checked; setChoice(c => ({ ...c, includeStage: v })); }} />{t(`Include: ${stage}`, `যোগ করুন: ${stage}`)}</label>}
        </>)}
        {section("records", <>
          <h3 className="font-semibold">{t("Your measurements", "আপনার মাপ")}</h3>
          {rowList(ownRows, t("No measurements recorded yet.", "এখনও কোনো মাপ লেখা নেই।"))}
          <h3 className="font-semibold">{t("Values from your reports (Bujhi)", "আপনার রিপোর্টের মান (বুঝি)")}</h3>
          {rowList(reportRows, t("No report values saved yet.", "এখনও রিপোর্টের কোনো মান রাখা নেই।"))}
          <Link href="/app/bujhi" className={`${ui.link} w-fit text-sm`}>{t("Check or add reports in Bujhi", "বুঝিতে রিপোর্ট যাচাই বা যোগ করুন")}<ArrowUpRight className="size-4" aria-hidden="true" /></Link>
        </>)}
        {section("notes", <>
          <label className={ui.field}>{t("Symptoms or worries, in your words", "উপসর্গ বা দুশ্চিন্তা, নিজের ভাষায়")}<textarea className={`${ui.input} min-h-24`} maxLength={1500} value={choice.symptoms} onChange={e => { const v = e.target.value; setChoice(c => ({ ...c, symptoms: v })); }} /></label>
          <label className={ui.field}>{t("Medicines you take now", "এখন যে ওষুধ খান")}<textarea className={`${ui.input} min-h-20`} maxLength={1500} value={choice.medicines} onChange={e => { const v = e.target.value; setChoice(c => ({ ...c, medicines: v, medicinesConfirmed: false })); }} /></label>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-[var(--pro-primary)]" checked={choice.medicinesConfirmed} disabled={!choice.medicines.trim()} onChange={e => { const v = e.target.checked; setChoice(c => ({ ...c, medicinesConfirmed: v })); }} />{t("I checked this list; include it", "তালিকাটি দেখেছি; যোগ করুন")}</label>
        </>)}
        {section("questions", <>
          <div className="flex gap-2"><label className={`${ui.field} min-w-0 flex-1`}><span className="sr-only">{t("New question", "নতুন প্রশ্ন")}</span>
            <input className={ui.input} maxLength={300} value={draftQuestion} placeholder={t("Type a question", "একটি প্রশ্ন লিখুন")} onChange={e => setDraftQuestion(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addQuestion(); } }} /></label>
            <button type="button" className={`${ui.secondary} self-end`} onClick={addQuestion}><Plus className="size-4" aria-hidden="true" />{t("Add", "যোগ")}</button></div>
          {choice.questions.length > 0 && <ul className="grid gap-1">{choice.questions.map((q, i) => <li key={`${i}-${q}`} className="flex items-start justify-between gap-2 rounded-field bg-pro-surface p-2 text-sm">
            <span className="[overflow-wrap:anywhere]">{q}</span>
            <button type="button" className="min-h-11 min-w-11 shrink-0 rounded-field focus-visible:outline-3 focus-visible:outline-pro-focus" onClick={() => setChoice(c => ({ ...c, questions: c.questions.filter((_, j) => j !== i) }))}><X className="mx-auto size-4" aria-hidden="true" /><span className="sr-only">{t("Remove question", "প্রশ্ন সরান")}</span></button></li>)}</ul>}
          <Link href="/app/ask" className={`${ui.link} w-fit text-sm`}>{t("Get help wording questions in Barta (your records are not sent)", "বার্তায় প্রশ্ন সাজাতে সাহায্য নিন (আপনার রেকর্ড পাঠানো হয় না)")}<ArrowUpRight className="size-4" aria-hidden="true" /></Link>
        </>)}
      </div>

      <div className="flex flex-wrap gap-2">
        {activeStep > 0 && <button type="button" className={ui.secondary} onClick={() => goToStep(steps[activeStep - 1].id)}><ArrowLeft className="size-4" aria-hidden="true" />{t("Previous step", "আগের ধাপ")}</button>}
        {activeStep < steps.length - 1
          ? <button type="button" className={ui.primary} onClick={() => goToStep(steps[activeStep + 1].id)}>{t("Next step", "পরের ধাপ")}<ArrowRight className="size-4" aria-hidden="true" /></button>
          : <button type="button" className={ui.primary} aria-haspopup="dialog" onClick={() => setPreview(true)}>{t("Preview summary", "সারাংশ দেখুন")}</button>}
      </div>
      {preview && <CarePrintDialog title={t("Visit summary", "ভিজিটের সারাংশ")} onClose={() => setPreview(false)}>
        <p className="font-semibold">{t("Prepared by me for my visit. Not a medical document; values are copied as recorded.", "আমার ভিজিটের জন্য আমি তৈরি করেছি। চিকিৎসা নথি নয়; মানগুলো যেমন লেখা ছিল তেমনই।")}</p>
        <p>{t("Visit", "ভিজিট")}: {summary.visitDate ? day.format(new Date(`${summary.visitDate}T00:00:00+06:00`)) : "—"}{summary.stage ? ` · ${summary.stage}` : ""}</p>
        {[{ title: t("Measurements", "মাপ"), lines: summary.measurements }, { title: t("From reports", "রিপোর্ট থেকে"), lines: summary.reports }].map(group => group.lines.length > 0 && <div key={group.title} className="overflow-x-auto">
          <table className="w-full border-collapse text-left"><caption className="text-left font-semibold">{group.title}</caption>
            <thead><tr className="border-b border-pro-border"><th scope="col" className="p-1.5">{t("Item", "তথ্য")}</th><th scope="col" className="p-1.5">{t("Value", "মান")}</th><th scope="col" className="p-1.5">{t("Date", "তারিখ")}</th><th scope="col" className="p-1.5">{t("Source", "উৎস")}</th></tr></thead>
            <tbody>{group.lines.map(l => <tr key={l.id} className="border-b border-pro-border"><td className="p-1.5">{kindLabel(l.kind)}</td><td className="p-1.5">{l.value} {l.unit}</td><td className="p-1.5">{day.format(new Date(l.observedAt))}</td><td className="p-1.5">{t(...provenanceCopy[l.provenance])}</td></tr>)}</tbody></table></div>)}
        {summary.symptoms && <p className="[overflow-wrap:anywhere] whitespace-pre-line"><strong>{t("Symptoms (my words)", "উপসর্গ (আমার কথায়)")}:</strong> {summary.symptoms}</p>}
        {summary.medicines && <p className="[overflow-wrap:anywhere] whitespace-pre-line"><strong>{t("Medicines (checked by me)", "ওষুধ (আমি দেখেছি)")}:</strong> {summary.medicines}</p>}
        {summary.questions.length > 0 && <div><strong>{t("Questions", "প্রশ্ন")}</strong><ol className="list-decimal ps-5">{summary.questions.map((q, i) => <li key={i} className="[overflow-wrap:anywhere]">{q}</li>)}</ol></div>}
        {summary.measurements.length + summary.reports.length === 0 && !summary.symptoms && !summary.medicines && summary.questions.length === 0 && <p className="text-pro-muted">{t("Nothing chosen yet.", "এখনও কিছু বাছা হয়নি।")}</p>}
      </CarePrintDialog>}
    </section>
  );
}
