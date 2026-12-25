"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { Check, Plus, X } from "lucide-react";
import { EMPTY_WATCH, readWatch, subscribeWatch } from "@/features/shonket/first-24h";
import type { AccountRecordsData } from "../account-records-model";
import { ui } from "../jibonrekha-ui";
import { unitLabel, useL } from "../use-l";
import { itemCopy, statusCopy } from "./BirthPlanPanel";
import { readPlan } from "./birth-plan";
import { buildPassport, emptyPassportChoice, isEmptyPassport, passportSections, type PassportChoice, type PassportSection } from "./passport";
import { CarePrintDialog } from "./CarePrintDialog";
import { provenanceCopy } from "./VisitPrepPanel";
import { pregnancyLabelOf, provenanceOf, selectable } from "./visit-prep";
import { glucoseContextLabel, glucoseContextSuffix } from "../glucose-context";

const sectionCopy: Record<PassportSection, [string, string]> = {
  profile: ["My name", "আমার নাম"], pregnancy: ["Pregnancy stage and dates", "গর্ভকাল ও তারিখ"],
  measurements: ["Measurements", "মাপ"], reports: ["Values from reports", "রিপোর্টের মান"], visits: ["Visits", "ভিজিট"],
  medicines: ["Medicines and allergies", "ওষুধ ও অ্যালার্জি"], birthPlan: ["Birth preparation", "প্রসবের প্রস্তুতি"],
  contacts: ["People to call", "যাদের ফোন করবেন"], questions: ["Questions", "প্রশ্ন"],
};

/** Maternal Care Passport: choose sections and rows, review the exact document, then print. Nothing is stored or sent. */
export function CarePassportPanel({ records, pregnancyId, stage, kindLabel, accountId }: {
  records: AccountRecordsData; pregnancyId: string | null; stage: string | null; kindLabel: (kind: string) => string;
  /** Scopes the on-device birth plan read for the passport; without it no plan items are included. */
  accountId?: string;
}) {
  const t = useL();
  const uid = useId();
  const watch = useSyncExternalStore(subscribeWatch, readWatch, () => EMPTY_WATCH);
  const [choice, setChoice] = useState<PassportChoice>(emptyPassportChoice);
  const [reviewing, setReviewing] = useState(false);
  const [draftQuestion, setDraftQuestion] = useState("");
  const [questionsFull, setQuestionsFull] = useState(false);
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
  const hasSelection = passportSections.some(on);
  const n = (value: number) => new Intl.NumberFormat(locale).format(value);
  const pregnancyText = (label: string | null) => label ?? t("Pregnancy not recorded", "গর্ভকাল লেখা নেই");
  const unconfirmedLists = Boolean(choice.medicines.trim() || choice.allergies.trim()) && !choice.medicinesConfirmed;
  const addQuestion = () => {
    if (!draftQuestion.trim()) return;
    if (choice.questions.length >= 15) { setQuestionsFull(true); return; } // keep the draft; never discard it silently
    setQuestionsFull(false);
    set({ questions: [...choice.questions, draftQuestion.trim()].slice(0, 15) });
    setDraftQuestion("");
  };
  const doc = generatedAt ? buildPassport(records, choice, { now: generatedAt, pregnancyId, stage, plan: readPlan(accountId), facility: watch.facilityName,
    transport: watch.transport ? `${watch.transport.name}${watch.transport.phone ? ` · ${watch.transport.phone}` : ""}` : undefined }) : null;

  const check = (checked: boolean, onChange: () => void, label: React.ReactNode, hint?: React.ReactNode) => <label className="flex min-h-11 items-start gap-3 rounded-field px-2 py-1.5 hover:bg-pro-surface">
    <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--pro-primary)]" checked={checked} onChange={onChange} />
    <span className="grid min-w-0"><span className="[overflow-wrap:anywhere]">{label}</span>{hint && <span className="text-sm text-pro-muted">{hint}</span>}</span></label>;

  const rows = (list: typeof pickable) => list.length === 0 ? <p className="ps-10 text-sm text-pro-muted">{t("Nothing recorded yet.", "এখনও কিছু লেখা নেই।")}</p>
    : <div className="grid ps-8">{list.slice(0, 30).map(o => <div key={o.id}>{check(choice.observations.includes(o.id), () => toggleIn("observations", o.id),
      `${kindLabel(o.kind)}${glucoseContextSuffix(o, t.bn)}: ${o.value} ${unitLabel(o.unit, t.bn)}`, `${day.format(new Date(o.observed_at))} · ${t(...provenanceCopy[provenanceOf(o)])} · ${pregnancyText(pregnancyLabelOf(records, o.pregnancy_id))}`)}</div>)}
      {list.length > 30 && <p className="ps-2 text-sm text-pro-muted">{t(`Showing the latest 30 · ${n(list.length)} in total`, `সাম্প্রতিক ${n(30)}টি · মোট ${n(list.length)}টি`)}</p>}</div>;

  let review: React.ReactNode;
  if (reviewing && doc) {
    const table = (title: string, lines: typeof doc.measurements) => lines.length > 0 && <section className="grid gap-1"><h4 className="font-semibold">{title}</h4>
      <table className="w-full border-collapse text-left text-sm"><thead><tr className="border-b border-pro-text"><th scope="col" className="p-1.5">{t("Item", "তথ্য")}</th><th scope="col" className="p-1.5">{t("Value", "মান")}</th><th scope="col" className="p-1.5">{t("Date", "তারিখ")}</th><th scope="col" className="p-1.5">{t("Source", "উৎস")}</th></tr></thead>
        <tbody>{lines.map(l => <tr key={l.id} className="border-b border-pro-border"><td className="p-1.5">{kindLabel(l.kind)}{l.glucoseContext ? ` · ${glucoseContextLabel(l.glucoseContext, t.bn)}` : ""}</td><td className="p-1.5">{l.value} {unitLabel(l.unit, t.bn)}</td><td className="p-1.5">{day.format(new Date(l.observedAt))}</td><td className="p-1.5">{t(...provenanceCopy[l.provenance])} · {pregnancyText(l.pregnancyLabel)}</td></tr>)}</tbody></table></section>;
    review = (
      <CarePrintDialog title={t("My care passport", "আমার যত্নের পাসপোর্ট")} canPrint={!isEmptyPassport(doc)} onClose={() => setReviewing(false)}>
          <header className="grid gap-1 border-b border-pro-border pb-3">
            <p className="text-sm">{t("Prepared by me from my own PROHOR records. It is not an official, government-issued or clinician-certified document; please check values with your own records.",
              "আমার নিজের প্রহর রেকর্ড থেকে আমি তৈরি করেছি। এটি সরকারি বা চিকিৎসক-প্রত্যয়িত কোনো নথি নয়; মানগুলো নিজের কাগজের সঙ্গে মিলিয়ে নিন।")}</p>
            <p className="text-sm text-pro-muted">{t("Generated", "তৈরি")}: {stamp.format(generatedAt!)}</p>
          </header>
          {isEmptyPassport(doc) && !unconfirmedLists && <p className="text-pro-muted">{t("Nothing is selected yet. Go back and choose what to include.", "এখনও কিছু বাছা হয়নি। ফিরে গিয়ে কী রাখবেন বাছুন।")}</p>}
          {unconfirmedLists && <p className="font-semibold text-pro-warning">{t("You typed medicines/allergies but did not tick \u201cI checked these lists\u201d — they will not be printed.", "ওষুধ/অ্যালার্জির তালিকা লেখা আছে কিন্তু 'দেখেছি' টিক দেওয়া হয়নি — প্রিন্টে যাবে না।")}</p>}
          {doc.name && <p><strong>{t("Name", "নাম")}:</strong> {doc.name}</p>}
          {doc.pregnancy && <dl className="grid gap-1 text-sm sm:grid-cols-3">
            <div><dt className="text-pro-muted">{t("Stage", "সময়কাল")}</dt><dd className="font-semibold">{doc.pregnancy.stage ?? "—"}</dd></div>
            <div><dt className="text-pro-muted">{t("Due date (estimate)", "সম্ভাব্য প্রসবের তারিখ")}</dt><dd className="font-semibold">{doc.pregnancy.dueDate ? day.format(new Date(`${doc.pregnancy.dueDate}T00:00:00+06:00`)) : "—"}</dd></div>
            <div><dt className="text-pro-muted">{t("Last period", "শেষ মাসিক")}</dt><dd className="font-semibold">{doc.pregnancy.lmp ? day.format(new Date(`${doc.pregnancy.lmp}T00:00:00+06:00`)) : "—"}</dd></div></dl>}
          {table(t("Measurements", "মাপ"), doc.measurements)}
          {table(t("Values from reports", "রিপোর্টের মান"), doc.reports)}
          {doc.visits.length > 0 && <section><h4 className="font-semibold">{t("Visits", "ভিজিট")}</h4><ul className="list-disc ps-5 text-sm">{doc.visits.map(v => <li key={v.id}>{day.format(new Date(v.at))}{v.place ? ` · ${v.place}` : ""} · {pregnancyText(v.pregnancyLabel)}</li>)}</ul></section>}
          {(doc.medicines || doc.allergies) && <section className="text-sm"><h4 className="font-semibold">{t("Medicines and allergies (my own list, checked by me)", "ওষুধ ও অ্যালার্জি (আমার নিজের তালিকা, আমি দেখেছি)")}</h4>
            {doc.medicines && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{t("Medicines", "ওষুধ")}: {doc.medicines}</p>}
            {doc.allergies && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{t("Allergies", "অ্যালার্জি")}: {doc.allergies}</p>}</section>}
          {doc.birthPlan && <section className="text-sm"><h4 className="font-semibold">{t("Birth preparation", "প্রসবের প্রস্তুতি")}</h4>
            <p>{t("Preferred facility", "পছন্দের সেবাকেন্দ্র")}: {doc.birthPlan.facility ?? "—"}</p><p>{t("Transport", "যানবাহন")}: {doc.birthPlan.transport ?? "—"}</p>
            {doc.birthPlan.items.map(item => <p key={item.id} className="[overflow-wrap:anywhere]">{t(itemCopy[item.id].en, itemCopy[item.id].bn)} ({t(...statusCopy[item.status as keyof typeof statusCopy])}): {item.amount !== null ? `৳${new Intl.NumberFormat(locale).format(item.amount)} ` : ""}{item.text}</p>)}</section>}
          {doc.contacts && <p className="text-sm whitespace-pre-line [overflow-wrap:anywhere]"><strong>{t("People to call", "যাদের ফোন করবেন")}:</strong> {doc.contacts}</p>}
          {doc.questions.length > 0 && <section className="text-sm"><h4 className="font-semibold">{t("Questions for the doctor", "চিকিৎসকের জন্য প্রশ্ন")}</h4><ol className="list-decimal ps-5">{doc.questions.map((q, i) => <li key={i} className="[overflow-wrap:anywhere]">{q}</li>)}</ol></section>}
          <footer className="border-t border-pro-border pt-2 text-xs text-pro-muted">{t("Device data (Google Health) is never included. Source labels show who entered each value.", "ডিভাইসের তথ্য (Google Health) কখনও যোগ হয় না। প্রতিটি মান কে লিখেছেন তা উৎসে দেখানো আছে।")}</footer>
      </CarePrintDialog>
    );
  }

  return (
    <section aria-labelledby={`${uid}-title`} className={`${ui.card} grid gap-4 sm:p-6`}>
      <header className="grid gap-1">
        <h2 id={`${uid}-title`} className="text-2xl font-semibold">{t("My health on one page", "আমার স্বাস্থ্যের এক পাতা")}</h2>
        <p className="text-sm text-pro-muted">{t("Your key information together for a new doctor or an urgent visit. Include only what you choose.", "কী থাকবে, বেছে নিন। ওষুধ ও অ্যালার্জি নিজে লিখে নিন।")}</p>
      </header>
      <fieldset className="jr-passport-picks">
        <legend className="sr-only">{t("Include", "যা থাকবে")}</legend>
        {passportSections.map(section => <div key={section}>
          {check(on(section), () => setChoice(c => ({ ...c, sections: { ...c.sections, [section]: !c.sections[section] } })), t(...sectionCopy[section]))}
        </div>)}
      </fieldset>
      {passportSections.filter(on).map(section => <div key={section} className="jr-passport-details">
          {on(section) && section === "profile" && <label className={`${ui.field} ps-10`}>{t("Name as you want it printed", "যেভাবে নাম ছাপাতে চান")}<input className={ui.input} maxLength={120} value={choice.name} onChange={e => set({ name: e.target.value })} /></label>}
          {on(section) && section === "pregnancy" && !pregnancyId && <p className="ps-10 text-sm text-pro-muted">{t("No pregnancy dates recorded.", "গর্ভকালের তারিখ লেখা নেই।")}</p>}
          {on(section) && section === "measurements" && rows(pickable.filter(o => !isReport(o)))}
          {on(section) && section === "reports" && rows(pickable.filter(isReport))}
          {on(section) && section === "visits" && (motherVisits.length === 0 ? <p className="ps-10 text-sm text-pro-muted">{t("No visits recorded.", "কোনো ভিজিট লেখা নেই।")}</p>
            : <div className="grid ps-8">{motherVisits.slice(0, 20).map(v => <div key={v.id}>{check(choice.visits.includes(v.id), () => toggleIn("visits", v.id), day.format(new Date(v.occurred_at)),
              [v.place_note, pregnancyText(pregnancyLabelOf(records, v.pregnancy_id))].filter(Boolean).join(" · "))}</div>)}
              {motherVisits.length > 20 && <p className="ps-2 text-sm text-pro-muted">{t(`Showing the latest 20 · ${n(motherVisits.length)} in total`, `সাম্প্রতিক ${n(20)}টি · মোট ${n(motherVisits.length)}টি`)}</p>}</div>)}
          {on(section) && section === "medicines" && <div className="grid gap-2 ps-10">
            <label className={ui.field}>{t("Medicines you take now", "এখন যে ওষুধ খান")}<textarea className={`${ui.input} min-h-16`} maxLength={1500} value={choice.medicines} onChange={e => set({ medicines: e.target.value, medicinesConfirmed: false })} /></label>
            <label className={ui.field}>{t("Allergies", "অ্যালার্জি")}<textarea className={`${ui.input} min-h-16`} maxLength={600} value={choice.allergies} onChange={e => set({ allergies: e.target.value, medicinesConfirmed: false })} /></label>
            {check(choice.medicinesConfirmed, () => set({ medicinesConfirmed: !choice.medicinesConfirmed }), t("I checked these lists; include them", "তালিকাগুলো দেখেছি; যোগ করুন"))}</div>}
          {on(section) && section === "questions" && <div className="grid gap-2 ps-10">
            <div className="flex gap-2"><label className={`${ui.field} min-w-0 flex-1`}><span className="sr-only">{t("New question", "নতুন প্রশ্ন")}</span>
              <input className={ui.input} maxLength={300} value={draftQuestion} placeholder={t("Type a question", "একটি প্রশ্ন লিখুন")} onChange={e => setDraftQuestion(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && draftQuestion.trim()) { e.preventDefault(); addQuestion(); } }} /></label>
              <button type="button" className={`${ui.secondary} self-end`} onClick={addQuestion}><Plus className="size-4" aria-hidden="true" />{t("Add", "যোগ")}</button></div>
            {questionsFull && <p role="status" className="text-sm text-pro-muted">{t("15 questions added — remove one to add another. Your typed question is kept above.", "১৫টি প্রশ্ন হয়ে গেছে — আরেকটি যোগ করতে একটি সরান। আপনার লেখা প্রশ্নটি ওপরে রয়ে গেছে।")}</p>}
            {choice.questions.map((q, i) => <p key={`${i}-${q}`} className="flex items-start justify-between gap-2 rounded-field bg-pro-surface p-2 text-sm"><span className="[overflow-wrap:anywhere]">{q}</span>
              <button type="button" className="min-h-11 min-w-11 shrink-0" onClick={() => { setQuestionsFull(false); set({ questions: choice.questions.filter((_, j) => j !== i) }); }}><X className="mx-auto size-4" aria-hidden="true" /><span className="sr-only">{t("Remove question", "প্রশ্ন সরান")}</span></button></p>)}</div>}
        </div>)}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`${ui.primary} w-fit`} aria-haspopup="dialog" disabled={!hasSelection} onClick={() => { setGeneratedAt(new Date()); setReviewing(true); }}><Check className="size-5" aria-hidden="true" />{t("Review before printing", "প্রিন্টের আগে দেখে নিন")}</button>
        {!hasSelection && <p className="text-sm text-pro-muted">{t("Choose at least one section.", "অন্তত একটি অংশ বাছুন।")}</p>}
      </div>
      {review}
    </section>
  );
}
