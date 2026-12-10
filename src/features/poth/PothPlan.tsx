"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useSyncExternalStore } from "react";
import { parseVisitQuestions, readVisitQuestionSnapshot, subscribeToVisitQuestions } from "@/features/shared/visit-questions";
import { PothBirthReady } from "./PothBirthReady";
import { PothEmergencySOS, readPothEmergency } from "./PothEmergencySOS";
import { PothSavedVisitQuestions } from "./PothSavedVisitQuestions";
import { PothVisitPreparation } from "./PothVisitPreparation";
import { placeName, usePothEvidence, type PothCopy } from "./PothPlace";
import { roleNames, roles, type PlanRole, type PothPlanData, type ResultPlace } from "./poth-plan";
import styles from "./poth.module.css";

const purposes = {
  checkup: ["Check-up", "চেকআপ"], scan: ["Scan or test", "স্ক্যান বা পরীক্ষা"],
  birth: ["Birth", "প্রসব"], after: ["After birth", "প্রসবের পর"],
} as const;
const bagItems = {
  records: ["Visit records and prescriptions", "সাক্ষাতের রেকর্ড ও প্রেসক্রিপশন"],
  clothing: ["A change of clothes", "বাড়তি পোশাক"],
  phone: ["Phone and charger", "ফোন ও চার্জার"],
} as const;
const emptyQuestions = () => "[]";

export function PothPlan({ plan, t, language, visible, embedded, count, saved, onProgress, onChange, onSave, onRole, onQuestion, chooseHref }: {
  plan: PothPlanData; t: PothCopy; language: "en" | "bn"; visible: boolean; embedded: boolean; count: number;
  saved: boolean; onProgress: (count: number) => void; onChange: (plan: PothPlanData) => void; onSave: () => void;
  onRole: (role: PlanRole, place: ResultPlace | null) => void; onQuestion: (text: string) => boolean; chooseHref: string;
}) {
  const [question, setQuestion] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [includeEmergency, setIncludeEmergency] = useState(false);
  const [noteLanguage, setNoteLanguage] = useState<"en" | "bn">(language);
  const [note, setNote] = useState<string | null>(null);
  const [nightDraft, setNightDraft] = useState("");
  const [nightRows, setNightRows] = useState<{ text: string; keep: boolean }[]>([]);
  const printable = useRef<HTMLDivElement>(null);
  const birth = plan.places.find(place => place.id === plan.roles.birth);
  const evidence = usePothEvidence(birth ? [birth.id] : []);
  const bartaSnapshot = useSyncExternalStore(subscribeToVisitQuestions, readVisitQuestionSnapshot, emptyQuestions);
  const questions = [...new Set([...parseVisitQuestions(bartaSnapshot), ...plan.questions])];
  const summary = [
    ...roles.flatMap(role => {
      const place = plan.places.find(item => item.id === plan.roles[role]);
      return place ? [roleNames[role][language === "en" ? 0 : 1] + " · " + placeName(place, language)] : [];
    }),
    plan.purpose && purposes[plan.purpose][language === "en" ? 0 : 1],
    t(`${count}/8 checklist items marked`, `${count.toLocaleString("bn-BD")}/৮টি চিহ্নিত`),
    ...questions,
  ].filter(Boolean).join("\n");

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopyStatus(t("Copied. Nothing was sent.", "কপি হয়েছে। কিছুই পাঠানো হয়নি।")); }
    catch { setCopyStatus(t("Copy unavailable. Select the text and copy it manually.", "কপি করা যায়নি। লেখা বেছে নিয়ে কপি করতে পারেন।")); }
  }

  function print() {
    if (!printable.current) return;
    const root = document.createElement("div");
    root.className = styles.printVisitRoot;
    root.lang = language;
    const clone = printable.current.cloneNode(true) as HTMLDivElement;
    clone.querySelectorAll("button, form, select, [data-no-print], #poth-sos, details, [role=status], progress").forEach(node => node.remove());
    clone.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach(input => {
      const mark = document.createElement("span");
      mark.textContent = input.checked ? "☑ " : "☐ ";
      input.replaceWith(mark);
    });
    root.append(clone);
    if (includeEmergency) {
      const savedInfo = readPothEmergency();
      const info = document.createElement("p");
      info.textContent = [t("Emergency information", "জরুরি তথ্য"), savedInfo.address, savedInfo.contact.name, savedInfo.contact.phone].filter(Boolean).join(" · ");
      root.append(info);
    }
    document.body.append(root);
    try { window.print(); } catch { setCopyStatus(t("Print unavailable.", "প্রিন্ট করা যাচ্ছে না।")); }
    finally { root.remove(); }
  }

  return <div hidden={!visible} className={styles.stack}>
    <header className={`${styles.panel} ${styles.hero} ${styles.stack}`}>
      <h1 id="poth-plan-heading" tabIndex={-1}>{t("Prepare your visit", "সাক্ষাতের প্রস্তুতি নিন")}</h1>
      <p>{t("Your plan is stored in this browser. On a shared device, other people may be able to see it.", "আপনার পরিকল্পনা এই ব্রাউজারে রাখা হয়। শেয়ার করা ডিভাইসে অন্য কেউ দেখতে পারেন।")}</p>
      <p role="status">{saved ? t("✓ Saved on this device", "✓ এই ডিভাইসে রাখা হয়েছে") : t("Draft", "খসড়া")}</p>
    </header>
    <nav className={styles.chipRow} aria-label={t("Preparation sections", "প্রস্তুতির অংশ")}>
      {[
        ["poth-plan-places", t("Where", "কোথায়")], ["poth-plan-purpose", t("Why", "কেন")],
        ["poth-visit-questions", t("Questions", "প্রশ্ন")], ["poth-visit-preparation", t(`What to bring (${count}/8)`, `সাথে নেবেন (${count.toLocaleString("bn-BD")}/৮)`)],
        ["poth-plan-night", t("Birth night", "প্রসবের রাত")], ["poth-sos", t("Emergency information", "জরুরি তথ্য")],
      ].map(([id, label]) => <a className={styles.textButton} href={"#" + id} key={id}>{label}</a>)}
    </nav>

    <div className={styles.planLayout}>
      <div className={styles.stack} ref={printable}>
        <h2 className={styles.printOnly}>{t("My visit plan", "আমার সাক্ষাতের পরিকল্পনা")}</h2>
        <section id="poth-plan-places" className={`${styles.panel} ${styles.stack}`} aria-labelledby="poth-plan-places-title">
          <h2 id="poth-plan-places-title">{t("Where you are going", "কোথায় যাচ্ছেন")}</h2>
          {roles.map(role => <div className={styles.stack} key={role}>
            <p><strong>{roleNames[role][language === "en" ? 0 : 1]}</strong>{plan.places.some(place => place.id === plan.roles[role]) && " · " + placeName(plan.places.find(place => place.id === plan.roles[role])!, language)}</p>
            {!!plan.places.length && <label className={styles.field} data-no-print>{t("Choose", "বেছে নিন")} · {roleNames[role][language === "en" ? 0 : 1]}
              <select value={plan.roles[role]} onChange={event => onRole(role, plan.places.find(place => place.id === event.target.value) ?? null)}>
                <option value="">{t("No place chosen", "জায়গা বাছা হয়নি")}</option>
                {plan.places.map(place => <option value={place.id} key={place.id}>{placeName(place, language)}</option>)}
              </select></label>}
          </div>)}
          <Link data-no-print className={styles.textButton} href={chooseHref}>{t("Choose from saved places", "রাখা জায়গা থেকে বেছে নিন")}</Link>
        </section>
        <section id="poth-plan-purpose" className={`${styles.panel} ${styles.stack}`}>
          <h2>{t("Why you are going", "কেন যাচ্ছেন")}</h2>
          <p className={styles.printOnly}>{plan.purpose && purposes[plan.purpose][language === "en" ? 0 : 1]}</p>
          <div className={styles.chipRow} data-no-print>{(Object.keys(purposes) as (keyof typeof purposes)[]).map(purpose =>
            <button key={purpose} type="button" className={styles.chip} aria-pressed={plan.purpose === purpose} onClick={() => onChange({ ...plan, purpose: plan.purpose === purpose ? "" : purpose })}>{purposes[purpose][language === "en" ? 0 : 1]}</button>)}</div>
        </section>
        <section className={`${styles.panel} ${styles.stack}`}>
          <h2>{t("Questions to ask", "যা জিজ্ঞেস করবেন")}</h2>
          <PothSavedVisitQuestions />
          {!!plan.questions.length && <ul className={styles.questionList}>{plan.questions.map(text => <li key={text}><span dir="auto">{text}</span>
            <button type="button" className={styles.textButton} onClick={() => onChange({ ...plan, questions: plan.questions.filter(item => item !== text) })}>{t("Remove", "সরান")}</button></li>)}</ul>}
          <form className={styles.stack} onSubmit={event => { event.preventDefault(); if (onQuestion(question)) setQuestion(""); }}>
            <label className={styles.field}>{t("Add your question", "নিজের প্রশ্ন যোগ করুন")}<textarea value={question} maxLength={1500} rows={2} onChange={event => setQuestion(event.target.value)} /></label>
            <button type="submit" className={styles.button} disabled={!question.trim()}>{t("Add question", "প্রশ্ন যোগ করুন")}</button>
          </form>
          <Link data-no-print href={embedded ? "/app/ask" : "/ask"} className={styles.textButton}>{t("Ask Barta", "বার্তাকে জিজ্ঞেস করুন")}</Link>
          {!!questions.length && <div data-no-print className={styles.stack}>
            <label className={styles.field}>{t("Note heading language", "নোটের শিরোনামের ভাষা")}<select value={noteLanguage} onChange={event => setNoteLanguage(event.target.value === "bn" ? "bn" : "en")}><option value="bn">বাংলা</option><option value="en">English</option></select></label>
            <button type="button" className={styles.button} onClick={() => setNote([noteLanguage === "bn" ? "সাক্ষাতে আমার প্রশ্ন" : "My questions for the visit", ...questions].join("\n"))}>{t("Create a note from my questions", "আমার প্রশ্ন থেকে নোট তৈরি করুন")}</button>
            {note !== null && <><label className={styles.field}>{t("Editable note draft", "সম্পাদনাযোগ্য নোটের খসড়া")}<textarea rows={5} value={note} onChange={event => setNote(event.target.value)} /></label>
              <div className={styles.actions}><button type="button" className={styles.button} onClick={() => void copy(note)}>{t("Copy note", "নোট কপি করুন")}</button><button type="button" className={styles.textButton} onClick={() => setNote(null)}>{t("Clear draft", "খসড়া মুছুন")}</button></div></>}
          </div>}
        </section>

        <PothVisitPreparation inPlan onProgress={onProgress} />

        <section id="poth-plan-night" className={`${styles.panel} ${styles.stack}`}>
          <h2>{t("Birth night plan (optional)", "প্রসবের রাতের পরিকল্পনা (ঐচ্ছিক)")}</h2>
          <div data-no-print className={styles.stack}>
            {birth && <PothBirthReady place={{ ...birth, name: placeName(birth, language) }} bn={language === "bn"}
              verified={key => Object.hasOwn(evidence[birth.id] ?? {}, key)} showBirthChoice={false} />}
            <label className={styles.field}>{t("What they told you (one item per line)", "ফোনে তাঁরা যা বললেন (প্রতি লাইনে একটি কথা)")}
              <textarea value={nightDraft} maxLength={1500} rows={3} onChange={event => setNightDraft(event.target.value)} /></label>
            <button type="button" className={styles.button} disabled={!nightDraft.trim()} onClick={() => setNightRows(nightDraft.split("\n").map(item => item.trim()).filter(Boolean).slice(0, 20)
              .map(text => ({ text: text.slice(0, 300), keep: false })))}>
              {t("Review phone notes", "ফোনের নোট মিলিয়ে দেখুন")}</button>
            {nightRows.length > 0 && <><fieldset className={styles.stack}><legend>{t("Keep only the notes you confirm", "শুধু ঠিক মনে হওয়া নোট রাখুন")}</legend>
              {nightRows.map((row, index) => <label className={styles.check} key={index}><input type="checkbox" checked={row.keep} onChange={event => {
                const keep = event.target.checked; setNightRows(current => current.map((item, i) => i === index ? { ...item, keep } : item));
              }} />{row.text}</label>)}</fieldset>
              <button type="button" className={styles.button} onClick={() => {
                onChange({ ...plan, nightNotes: nightRows.filter(row => row.keep).map(row => row.text) });
                setNightRows([]); setNightDraft("");
              }}>{t("Save reviewed phone notes", "মিলিয়ে দেখা ফোনের নোট রাখুন")}</button></>}
            <label className={styles.field}>{t("Transport", "যাতায়াত")}<input value={plan.transport} maxLength={300} onChange={event => onChange({ ...plan, transport: event.target.value })} /></label>
            <label className={styles.field}>{t("Blood donor contact", "রক্তদাতার যোগাযোগ")}<input value={plan.donor} maxLength={300} onChange={event => onChange({ ...plan, donor: event.target.value })} /></label>
          </div>
          {!!plan.nightNotes.length && <ul className={styles.questionList}>{plan.nightNotes.map((text, index) => <li key={index}>
            <span dir="auto">{text}</span>
            <button type="button" className={styles.textButton} onClick={() => onChange({ ...plan, nightNotes: plan.nightNotes.filter((_, i) => i !== index) })}>{t("Remove note", "নোট সরান")}</button>
          </li>)}</ul>}
          {plan.transport && <p className={styles.printOnly}>{t("Transport", "যাতায়াত")} · {plan.transport}</p>}
          {plan.purpose === "birth" && <fieldset className={styles.stack}><legend>{t("Hospital bag (clinician review pending)", "হাসপাতালের ব্যাগ (চিকিৎসকের পর্যালোচনা বাকি)")}</legend>
            {(Object.keys(bagItems) as (keyof typeof bagItems)[]).map(key => <label key={key} className={styles.check}><input type="checkbox" checked={plan.bag.includes(key)} onChange={event =>
              onChange({ ...plan, bag: event.target.checked ? [...plan.bag, key] : plan.bag.filter(item => item !== key) })} />{bagItems[key][language === "en" ? 0 : 1]}</label>)}</fieldset>}
        </section>
        <PothEmergencySOS setupOnly />
      </div>

      <aside className={`${styles.panel} ${styles.stack} ${styles.planSummary}`} aria-labelledby="poth-summary-title">
        <h2 id="poth-summary-title">{t("At a glance", "এক নজরে")}</h2>
        <p className={styles.summaryText}>{summary}</p>
        <p>{t("Nothing was sent.", "কিছুই পাঠানো হয়নি।")}</p>
        <div className={styles.stack}>
          <button type="button" className={`${styles.button} ${styles.primary}`} onClick={onSave}>{t("Save on this device", "এই ডিভাইসে রাখুন")}</button>
          <button type="button" className={styles.button} onClick={print}>{t("Print or PDF", "প্রিন্ট বা PDF")}</button>
          <label className={styles.check}><input type="checkbox" checked={includeEmergency} onChange={event => setIncludeEmergency(event.target.checked)} />{t("Include saved emergency contact in print", "প্রিন্টে রাখা জরুরি যোগাযোগ যোগ করুন")}</label>
          <button type="button" className={styles.button} onClick={() => void copy(summary)}>{t("Copy plan summary", "পরিকল্পনার সারাংশ কপি করুন")}</button>
          <Link className={styles.textButton} href={embedded ? "/app/bondhon" : "/bondhon"}>{t("Open Bondhon for consent review", "সম্মতি পর্যালোচনার জন্য বন্ধন খুলুন")}</Link>
        </div>
        <p role="status">{copyStatus}</p>
      </aside>
    </div>
  </div>;
}
