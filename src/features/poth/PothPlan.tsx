"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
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
const NO_PLACE = "none";

/** A numbered, hairline-separated section: the same calm rhythm as Find and Choose. */
function PlanSection({ id, number, title, hint, children }: { id?: string; number: string; title: string; hint?: string; children: ReactNode }) {
  const titleId = (id ?? title.replace(/\W+/g, "-")) + "-title";
  return <section id={id} className={styles.planSection} aria-labelledby={titleId}>
    <div className={styles.planSectionHead}>
      <span className={styles.planSectionNo} aria-hidden="true">{number}</span>
      <div><h2 id={titleId}>{title}</h2>{hint && <p>{hint}</p>}</div>
    </div>
    <div className={styles.planSectionBody}>{children}</div>
  </section>;
}

export type PothPreviousVisit = { occurredAt: string; place: string | null };

export function PothPlan({ plan, t, language, visible, embedded, count, saved, onProgress, onChange, onSave, onRole, onQuestion, chooseHref, previousVisit, accountSaved = false }: {
  plan: PothPlanData; t: PothCopy; language: "en" | "bn"; visible: boolean; embedded: boolean; count: number;
  saved: boolean; onProgress: (count: number) => void; onChange: (plan: PothPlanData) => void; onSave: () => void;
  onRole: (role: PlanRole, place: ResultPlace | null) => void; onQuestion: (text: string) => boolean; chooseHref: string;
  previousVisit?: PothPreviousVisit | null;
  accountSaved?: boolean;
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
    clone.querySelectorAll<HTMLElement>("[role=checkbox]").forEach(box => {
      const mark = document.createElement("span");
      mark.textContent = box.getAttribute("aria-checked") === "true" ? "☑ " : "☐ ";
      box.replaceWith(mark);
    });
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

  const num = (value: number) => value.toLocaleString(language === "bn" ? "bn-BD" : "en");
  const roleLabel = (role: PlanRole) => roleNames[role][language === "en" ? 0 : 1];
  return <div hidden={!visible} className={styles.planPage}>
    <header className={styles.chooseHead}>
      <h1 id="poth-plan-heading" tabIndex={-1}>{t("Prepare your visit", "সাক্ষাতের প্রস্তুতি নিন")}</h1>
      <p>{accountSaved ? t("Your saved visit plan belongs to your signed-in account.", "সংরক্ষিত সাক্ষাতের পরিকল্পনা আপনার সাইন-ইন করা অ্যাকাউন্টে থাকে।") : t("Your preparation stays in this browser.", "প্রস্তুতি এই ব্রাউজারে থাকে।")}</p>
      <p role="status" className={styles.statusNote}>{saved ? <><Check size={15} aria-hidden="true" />{accountSaved ? t("Saved to your account", "অ্যাকাউন্টে সংরক্ষিত") : t("Saved on this device", "এই ডিভাইসে রাখা হয়েছে")}</> : t("Draft · not saved yet", "খসড়া · এখনো রাখা হয়নি")}</p>
    </header>
    {previousVisit && <section className={styles.panel} aria-labelledby="poth-previous-visit">
      <h2 id="poth-previous-visit">{t("Last visit saved in Jibonrekha", "জীবনরেখায় রাখা সর্বশেষ ভিজিট")}</h2>
      <p><time dateTime={previousVisit.occurredAt}>{new Date(previousVisit.occurredAt).toLocaleDateString(language === "bn" ? "bn-BD" : "en-GB",
        { dateStyle: "long", timeZone: "Asia/Dhaka" })}</time>{previousVisit.place ? ` · ${previousVisit.place}` : ""}</p>
      <Link className={styles.textButton} href="/app/jibonrekha">{t("Open Jibonrekha", "জীবনরেখা খুলুন")}</Link>
    </section>}
    <nav className={styles.planIndex} aria-label={t("Preparation sections", "প্রস্তুতির অংশ")}>
      {[
        ["poth-plan-places", t("Where", "কোথায়")], ["poth-plan-purpose", t("Why", "কেন")],
        ["poth-plan-questions", t("Questions", "প্রশ্ন")], ["poth-visit-preparation", t(`What to bring (${count}/8)`, `সাথে নেবেন (${num(count)}/৮)`)],
        ["poth-plan-night", t("Birth night", "প্রসবের রাত")], ["poth-sos", t("Emergency information", "জরুরি তথ্য")],
      ].map(([id, label], index) => <a href={"#" + id} key={id}><span aria-hidden="true">{num(index + 1)}</span>{label}</a>)}
    </nav>

    <div className={styles.planLayout}>
      <div className={styles.planMain} ref={printable}>
        <h2 className={styles.printOnly}>{t("My visit plan", "আমার সাক্ষাতের পরিকল্পনা")}</h2>
        <PlanSection id="poth-plan-places" number={num(1)} title={t("Where you are going", "কোথায় যাচ্ছেন")}
          hint={t("Pick from the places you saved. One place can cover more than one need.", "রাখা জায়গা থেকে বাছুন। একটা জায়গা একাধিক কাজে রাখা যায়।")}>
          <dl className={styles.roleList}>
            {roles.map(role => {
              const chosen = plan.places.find(place => place.id === plan.roles[role]);
              return <div key={role} className={styles.roleRow}>
                <dt>{roleLabel(role)}</dt>
                <dd>
                  <span className={styles.printOnly}>{chosen ? placeName(chosen, language) : "—"}</span>
                  {plan.places.length ? <span data-no-print className={styles.roleSelect}>
                    <span className="sr-only" id={`poth-role-select-${role}`}>{t("Choose", "বেছে নিন")} · {roleLabel(role)}</span>
                    <select aria-labelledby={`poth-role-select-${role}`} className={styles.kindTrigger} value={chosen?.id ?? NO_PLACE} onChange={event => onRole(role, plan.places.find(place => place.id === event.target.value) ?? null)}>
                      <option value={NO_PLACE}>{t("No place chosen", "জায়গা বাছা হয়নি")}</option>
                      {plan.places.map(place => <option value={place.id} key={place.id}>{placeName(place, language)}</option>)}
                    </select>
                  </span> : <span data-no-print className={styles.muted}>{chosen ? placeName(chosen, language) : t("No place saved yet", "এখনো কোনো জায়গা রাখা হয়নি")}</span>}
                </dd>
              </div>;
            })}
          </dl>
          <Link data-no-print className={styles.textButton} href={chooseHref}>{t("Choose from saved places", "রাখা জায়গা থেকে বেছে নিন")}</Link>
        </PlanSection>

        <PlanSection id="poth-plan-purpose" number={num(2)} title={t("Why you are going", "কেন যাচ্ছেন")}
          hint={t("This changes what the checklist and bag suggest.", "এটা অনুযায়ী তালিকা ও ব্যাগের পরামর্শ বদলায়।")}>
          <p className={styles.printOnly}>{plan.purpose && purposes[plan.purpose][language === "en" ? 0 : 1]}</p>
          <div className={styles.intentRow} data-no-print>{(Object.keys(purposes) as (keyof typeof purposes)[]).map(purpose =>
            <button key={purpose} type="button" className={styles.intent} aria-pressed={plan.purpose === purpose} onClick={() => onChange({ ...plan, purpose: plan.purpose === purpose ? "" : purpose })}>{purposes[purpose][language === "en" ? 0 : 1]}</button>)}</div>
        </PlanSection>

        <PlanSection id="poth-plan-questions" number={num(3)} title={t("Questions to ask", "যা জিজ্ঞেস করবেন")}
          hint={t("Write them now so nothing is forgotten in the room.", "এখনই লিখে রাখুন, যাতে ডাক্তারের সামনে কিছু ভুলে না যান।")}>
          <PothSavedVisitQuestions />
          {!!plan.questions.length && <ul className={styles.questionList}>{plan.questions.map(text => <li key={text}><span dir="auto">{text}</span>
            <button type="button" className={styles.textButton} onClick={() => onChange({ ...plan, questions: plan.questions.filter(item => item !== text) })}>{t("Remove", "সরান")}</button></li>)}</ul>}
          <form className={styles.inlineForm} onSubmit={event => { event.preventDefault(); if (onQuestion(question)) setQuestion(""); }}>
            <label className={styles.field}>{t("Add your question", "নিজের প্রশ্ন যোগ করুন")}<textarea value={question} maxLength={1500} rows={2} onChange={event => setQuestion(event.target.value)} /></label>
            <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={!question.trim()}>{t("Add question", "প্রশ্ন যোগ করুন")}</button>
          </form>
          <Link data-no-print href={embedded ? "/app/ask" : "/ask"} className={styles.textButton}>{t("Ask Barta", "বার্তাকে জিজ্ঞেস করুন")}</Link>
          {!!questions.length && <div data-no-print className={styles.stack}>
            <div className={styles.inlineForm}>
              <span className={styles.field}><span id="poth-note-language">{t("Note heading language", "নোটের শিরোনামের ভাষা")}</span>
                <select aria-labelledby="poth-note-language" className={styles.kindTrigger} value={noteLanguage} onChange={event => setNoteLanguage(event.target.value === "bn" ? "bn" : "en")}>
                  <option value="bn" lang="bn">বাংলা</option>
                  <option value="en" lang="en">English</option>
                </select></span>
              <button type="button" className={styles.button} onClick={() => setNote([noteLanguage === "bn" ? "সাক্ষাতে আমার প্রশ্ন" : "My questions for the visit", ...questions].join("\n"))}>{t("Create a note from my questions", "আমার প্রশ্ন থেকে নোট তৈরি করুন")}</button>
            </div>
            {note !== null && <><label className={styles.field}>{t("Editable note draft", "সম্পাদনাযোগ্য নোটের খসড়া")}<textarea rows={5} value={note} onChange={event => setNote(event.target.value)} /></label>
              <div className={styles.actions}><button type="button" className={styles.button} onClick={() => void copy(note)}>{t("Copy note", "নোট কপি করুন")}</button><button type="button" className={styles.textButton} onClick={() => setNote(null)}>{t("Clear draft", "খসড়া মুছুন")}</button></div></>}
          </div>}
        </PlanSection>

        <div className={styles.planEmbedded}><PothVisitPreparation inPlan onProgress={onProgress}
          accountSaved={accountSaved} accountChecklist={plan.checklist} accountSaveConfirmed={saved}
          onChecklistChange={checked => onChange({ ...plan, checklist: checked })} onAccountSave={onSave} /></div>

        <PlanSection id="poth-plan-night" number={num(5)} title={t("Birth night plan (optional)", "প্রসবের রাতের পরিকল্পনা (ঐচ্ছিক)")}
          hint={t("Who takes you, how, and who can give blood if needed.", "কে নিয়ে যাবে, কীভাবে যাবেন, আর দরকারে কে রক্ত দিতে পারবেন।")}>
          <div data-no-print className={styles.stack}>
            {birth && <PothBirthReady place={{ ...birth, name: placeName(birth, language) }} bn={language === "bn"}
              verified={key => Object.hasOwn(evidence[birth.id] ?? {}, key)} showBirthChoice={false} />}
            <div className={styles.fieldPair}>
              <label className={styles.field}>{t("Transport", "যাতায়াত")}<input value={plan.transport} maxLength={300} onChange={event => onChange({ ...plan, transport: event.target.value })} /></label>
              <label className={styles.field}>{t("Blood donor contact", "রক্তদাতার যোগাযোগ")}<input value={plan.donor} maxLength={300} onChange={event => onChange({ ...plan, donor: event.target.value })} /></label>
            </div>
            <label className={styles.field}>{t("What they told you (one item per line)", "ফোনে তাঁরা যা বললেন (প্রতি লাইনে একটি কথা)")}
              <textarea value={nightDraft} maxLength={1500} rows={3} onChange={event => setNightDraft(event.target.value)} /></label>
            <button type="button" className={styles.button} disabled={!nightDraft.trim()} onClick={() => setNightRows(nightDraft.split("\n").map(item => item.trim()).filter(Boolean).slice(0, 20)
              .map(text => ({ text: text.slice(0, 300), keep: false })))}>
              {t("Review phone notes", "ফোনের নোট মিলিয়ে দেখুন")}</button>
            {nightRows.length > 0 && <><fieldset className={styles.checkGroup}><legend>{t("Keep only the notes you confirm", "শুধু ঠিক মনে হওয়া নোট রাখুন")}</legend>
              {nightRows.map((row, index) => <label className={styles.checkChip} data-on={row.keep} key={index}><Checkbox checked={row.keep} onCheckedChange={value => {
                const keep = value === true; setNightRows(current => current.map((item, i) => i === index ? { ...item, keep } : item));
              }} />{row.text}</label>)}</fieldset>
              <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => {
                onChange({ ...plan, nightNotes: nightRows.filter(row => row.keep).map(row => row.text) });
                setNightRows([]); setNightDraft("");
              }}>{t("Save reviewed phone notes", "মিলিয়ে দেখা ফোনের নোট রাখুন")}</button></>}
          </div>
          {!!plan.nightNotes.length && <ul className={styles.questionList}>{plan.nightNotes.map((text, index) => <li key={index}>
            <span dir="auto">{text}</span>
            <button type="button" className={styles.textButton} onClick={() => onChange({ ...plan, nightNotes: plan.nightNotes.filter((_, i) => i !== index) })}>{t("Remove note", "নোট সরান")}</button>
          </li>)}</ul>}
          {plan.transport && <p className={styles.printOnly}>{t("Transport", "যাতায়াত")} · {plan.transport}</p>}
          {plan.purpose === "birth" && <fieldset className={styles.checkGroup}><legend>{t("Hospital bag (clinician review pending)", "হাসপাতালের ব্যাগ (চিকিৎসকের পর্যালোচনা বাকি)")}</legend>
            {(Object.keys(bagItems) as (keyof typeof bagItems)[]).map(key => <label key={key} className={styles.checkChip} data-on={plan.bag.includes(key)}><Checkbox checked={plan.bag.includes(key)} onCheckedChange={value =>
              onChange({ ...plan, bag: value === true ? [...plan.bag, key] : plan.bag.filter(item => item !== key) })} />{bagItems[key][language === "en" ? 0 : 1]}</label>)}</fieldset>}
        </PlanSection>
        <div className={styles.planEmbedded}><PothEmergencySOS setupOnly /></div>
      </div>

      <aside className={styles.planSummary} aria-labelledby="poth-summary-title">
        <h2 id="poth-summary-title">{t("At a glance", "এক নজরে")}</h2>
        <div className={styles.planMeter} aria-hidden="true"><span style={{ width: `${Math.round(count / 8 * 100)}%` }} /></div>
        <p className={styles.summaryText}>{summary}</p>
        <p className={styles.muted}>{t("Nothing was sent.", "কিছুই পাঠানো হয়নি।")}</p>
        <div className={styles.summaryActions}>
          <button type="button" className={`${styles.button} ${styles.primary}`} onClick={onSave}>{accountSaved ? t("Save to my account", "অ্যাকাউন্টে সংরক্ষণ করুন") : t("Save on this device", "এই ডিভাইসে রাখুন")}</button>
          <button type="button" className={styles.button} onClick={print}>{t("Print or PDF", "প্রিন্ট বা PDF")}</button>
          <button type="button" className={styles.button} onClick={() => void copy(summary)}>{t("Copy plan summary", "পরিকল্পনার সারাংশ কপি করুন")}</button>
          <label className={styles.checkChip} data-on={includeEmergency}><Checkbox checked={includeEmergency} onCheckedChange={value => setIncludeEmergency(value === true)} />{t("Include saved emergency contact in print", "প্রিন্টে রাখা জরুরি যোগাযোগ যোগ করুন")}</label>
          <Link className={styles.textButton} href={embedded ? "/app/bondhon" : "/bondhon"}>{t("Open Bondhon for consent review", "সম্মতি পর্যালোচনার জন্য বন্ধন খুলুন")}</Link>
        </div>
        <p role="status">{copyStatus}</p>
      </aside>
    </div>
  </div>;
}
