"use client";
import { useEffect, useRef, useState } from "react";
import { Building2, ClipboardCheck, ExternalLink, Info, Phone, Printer, RotateCcw, Save, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useLanguage } from "@/i18n/use-language";
import { PothSavedVisitQuestions } from "./PothSavedVisitQuestions";
import type { DirectoryPlace } from "./directoryCore";
import { phoneDigits } from "./poth-text";
import { parseVisitChecklist, serializeVisitChecklist, visitChecklistKey } from "./visitChecklist";
import styles from "./poth.module.css";
export type VisitFacility = Pick<DirectoryPlace, "id" | "name" | "nameBn" | "area" | "sourceUrl" | "phone">;
export type VisitPurpose = "" | "checkup" | "scan" | "birth" | "after";
export const visitSteps = [
  ["Confirm the service and any referral needed.", "প্রয়োজনীয় সেবা ও রেফারেল নিশ্চিত করুন।"],
  ["Check hours, fees and the exact entrance.", "সময়, খরচ ও সঠিক প্রবেশপথ জানুন।"],
  ["Ask about step-free entry, toilets and examination access.", "সিঁড়িবিহীন প্রবেশ, টয়লেট ও পরীক্ষার সুবিধা জানুন।"],
  ["Request writing, plain language, an interpreter or extra time.", "লিখিত তথ্য, সহজ ভাষা, দোভাষী বা বাড়তি সময় চান।"],
  ["Ask for transfer or positioning help if you choose.", "চাইলে স্থানান্তর বা উপযুক্ত অবস্থানে সহায়তা চান।"],
  ["Bring your reports, prescriptions and questions.", "রিপোর্ট, প্রেসক্রিপশন ও প্রশ্ন গুছিয়ে নিন।"],
  ["Plan transport and your optional support person.", "যাতায়াত ও চাইলে সহায়তাকারীর পরিকল্পনা করুন।"],
  ["Decide what to discuss privately and what to share.", "কী একান্তে বলবেন ও কী শেয়ার করবেন ঠিক করুন।"],
] as const;
const steps = visitSteps;
const groups = [
  { en: "Confirm the visit", bn: "সাক্ষাৎ নিশ্চিত করুন", indices: [0, 1] },
  { en: "Access & communication", bn: "প্রবেশ ও যোগাযোগ", indices: [2, 3, 4] },
  { en: "Bring & plan", bn: "গুছিয়ে নিন", indices: [5, 6, 7] },
];
/** What changes with the purpose of the visit: guidance plus the steps that matter most. */
const purposeGuidance: Record<Exclude<VisitPurpose, "">, { en: string; bn: string; focus: number[] }> = {
  checkup: {
    en: "For a check-up: bring your ANC card and previous reports, and note any new symptoms or questions.",
    bn: "চেকআপের জন্য: ANC কার্ড ও আগের রিপোর্ট নিন, নতুন কোনো উপসর্গ বা প্রশ্ন থাকলে লিখে রাখুন।",
    focus: [0, 5],
  },
  scan: {
    en: "For a scan or test: confirm whether you need a referral, fasting or a full bladder, the fee, and when the report will be ready.",
    bn: "স্ক্যান বা পরীক্ষার জন্য: রেফারেল লাগবে কিনা, খালি পেটে বা প্রস্রাব চেপে আসতে হবে কিনা, খরচ ও রিপোর্ট কবে পাবেন — জেনে নিন।",
    focus: [0, 1, 5],
  },
  birth: {
    en: "For birth: confirm night entry, who can stay with you, blood arrangements and what to bring for you and the baby.",
    bn: "প্রসবের জন্য: রাতে ঢোকার পথ, কে সঙ্গে থাকতে পারবেন, রক্তের ব্যবস্থা এবং আপনার ও শিশুর জন্য যা নিতে হবে — নিশ্চিত করুন।",
    focus: [1, 2, 6],
  },
  after: {
    en: "After birth: bring the discharge paper and baby's records, and ask about feeding, bleeding, stitches and the baby's check-up.",
    bn: "প্রসবের পর: ছাড়পত্র ও শিশুর রেকর্ড নিন; খাওয়ানো, রক্তপাত, সেলাই ও শিশুর পরীক্ষা সম্পর্কে জিজ্ঞেস করুন।",
    focus: [5, 7],
  },
};
const safeSourceUrl = (value: string | null | undefined) => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch { return null; }
};
export function PothVisitPreparation({ facility, onClearFacility, inPlan = false, onProgress,
  accountSaved = false, accountChecklist, accountSaveConfirmed = false, onChecklistChange, onAccountSave,
  account, purpose = "", saving = false }: {
  facility?: VisitFacility | null; onClearFacility?: () => void; inPlan?: boolean; onProgress?: (count: number) => void;
  accountSaved?: boolean; accountChecklist?: boolean[]; accountSaveConfirmed?: boolean;
  onChecklistChange?: (checked: boolean[]) => void; onAccountSave?: () => void;
  account?: string; purpose?: VisitPurpose; saving?: boolean;
} = {}) {
  const { language } = useLanguage();
  const t = (en: string, bn: string) => language === "bn" ? bn : en;
  const [localChecked, setLocalChecked] = useState<boolean[]>(() => steps.map(() => false));
  // Inside the plan, the plan's checklist is the single source of truth in
  // every mode — public ticks used to go into the plan but be read back from
  // session storage, so they vanished on reload while the summary kept them.
  const planBacked = Boolean(accountChecklist && onChecklistChange);
  const rawChecked = planBacked ? accountChecklist! : localChecked;
  const checked = steps.map((_, index) => rawChecked[index] === true);
  const checkedRef = useRef(checked);
  useEffect(() => { checkedRef.current = checked; });
  const [dirty, setDirty] = useState(false);
  const setChecked = (values: boolean[]) => {
    setDirty(true);
    checkedRef.current = values;
    if (planBacked) onChecklistChange!(values);
    else { setLocalChecked(values); onChecklistChange?.(values); }
  };
  const [status, setStatus] = useState<{ en: string; bn: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const edited = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLElement>(null);
  const printCleanup = useRef<(() => void) | null>(null);
  // Account-namespaced session key: another account never sees these check marks.
  const sessionKey = account ? `${visitChecklistKey}:${account}` : visitChecklistKey;
  useEffect(() => { onProgress?.(checked.filter(Boolean).length); }, [checked, onProgress]);
  useEffect(() => { const current = printCleanup; return () => current.current?.(); }, []);
  useEffect(() => {
    if (!accountSaveConfirmed) return;
    const timer = window.setTimeout(() => setDirty(false), 0);
    return () => window.clearTimeout(timer);
  }, [accountSaveConfirmed]);
  const sessionMerged = useRef(false);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (edited.current || sessionMerged.current) return;
      sessionMerged.current = true;
      try {
        const value = parseVisitChecklist(window.sessionStorage.getItem(sessionKey));
        if (!value) return;
        if (planBacked) {
          // Ticks kept only in the old session list join the plan checklist.
          const merged = checkedRef.current.map((item, index) => item || value[index] === true);
          if (merged.some((item, index) => item !== checkedRef.current[index])) setChecked(merged);
        } else { setLocalChecked(value); setSaved(true); }
      } catch { /* Optional storage never blocks the checklist. */ }
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planBacked, sessionKey]);
  useEffect(() => {
    if (!facility) return;
    const timer = window.setTimeout(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: "start" }); }, 0);
    return () => window.clearTimeout(timer);
  }, [facility]);
  function save() {
    if (saving) return;
    edited.current = true;
    if (onAccountSave && (accountSaved || inPlan)) { onAccountSave(); return; }
    try {
      window.sessionStorage.setItem(sessionKey, serializeVisitChecklist(checked));
      setSaved(true); setDirty(false);
      setStatus({ en: "Check marks saved in this tab. No request was sent.", bn: "টিক চিহ্ন এই ট্যাবে রাখা হয়েছে। কোনো অনুরোধ পাঠানো হয়নি।" });
    } catch { setSaved(false); setStatus({ en: "This browser could not save the checklist. You can still print it.", bn: "এই ব্রাউজারে তালিকা রাখা যায়নি। প্রিন্ট করতে পারবেন।" }); }
  }
  function clear() {
    edited.current = true; setChecked(steps.map(() => false)); setSaved(false);
    if (accountSaved) { setStatus({ en: "Check marks cleared. They save to your account automatically.", bn: "টিক চিহ্ন সরেছে। অ্যাকাউন্টে নিজে থেকেই সংরক্ষিত হবে।" }); return; }
    if (inPlan) {
      try { window.sessionStorage.removeItem(sessionKey); } catch { /* plan copy already cleared */ }
      setStatus({ en: "Check marks cleared. The plan on this device saves automatically.", bn: "টিক চিহ্ন সরেছে। এই ডিভাইসের পরিকল্পনা নিজে থেকেই রাখা হয়।" });
      return;
    }
    try { window.sessionStorage.removeItem(sessionKey); setStatus({ en: "Check marks cleared.", bn: "টিক চিহ্ন মুছে গেছে।" }); }
    catch { setStatus({ en: "Cleared on this page; the saved copy could not be removed.", bn: "এই পাতার চিহ্ন মুছেছে; রাখা কপি সরানো যায়নি।" }); }
  }
  function print() {
    if (!content.current) return;
    printCleanup.current?.();
    const root = document.createElement("div"); root.className = styles.printVisitRoot; root.lang = language;
    const clone = content.current.cloneNode(true) as HTMLElement;
    // Checkboxes are Radix buttons: turn them into marks before other buttons are stripped.
    clone.querySelectorAll("[role=checkbox]").forEach(box => {
      const mark = document.createElement("span"); mark.textContent = box.getAttribute("aria-checked") === "true" ? "☑ " : "☐ "; box.replaceWith(mark);
    });
    clone.querySelectorAll("button").forEach(button => button.remove());
    root.appendChild(clone); document.body.appendChild(root);
    const cleanup = () => { root.remove(); window.removeEventListener("afterprint", cleanup); printCleanup.current = null; };
    printCleanup.current = cleanup; window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch { cleanup(); setStatus({ en: "Print unavailable. Your checklist is still here.", bn: "প্রিন্ট করা যাচ্ছে না। তালিকা এখানেই আছে।" }); }
  }
  const guidance = purpose ? purposeGuidance[purpose] : null;
  const facilityName = facility ? (language === "bn" && facility.nameBn?.trim() ? facility.nameBn : facility.name) : "";
  const sourceUrl = safeSourceUrl(facility?.sourceUrl);
  const facilityPhone = facility?.phone ? phoneDigits(facility.phone) : "";
  const confirmed = accountSaved || inPlan ? accountSaveConfirmed && !dirty : saved && !dirty;
  return <section ref={content} id="poth-visit-preparation" className={`${styles.panel} ${styles.stack}`} aria-labelledby="poth-preparation-title">
    <div className={styles.sectionHead}><span className={styles.iconTile} aria-hidden="true"><ClipboardCheck size={22} /></span><div><h2 id="poth-preparation-title" ref={heading} tabIndex={-1}>{inPlan ? t("What to bring", "যা সাথে নেবেন") : t("Prepare a visit", "সাক্ষাতের প্রস্তুতি")}</h2></div></div>
    {!inPlan && (facility ? <div className={styles.chosenPlace}>
      <p className={styles.meta}>{t("Your chosen place · confirm before travelling", "আপনার বাছাই করা স্থান · যাওয়ার আগে নিশ্চিত করুন")}</p>
      <h3>{facilityName}</h3>
      {facility.area && <p>{facility.area}</p>}
      <div className={styles.actions}>{facilityPhone && <a className={styles.button} href={`tel:${facilityPhone}`}><Phone size={17} aria-hidden="true" />{t("Call", "কল করুন")}</a>}{sourceUrl && <a className={styles.textButton} href={sourceUrl} target="_blank" rel="noopener noreferrer">{t("Source", "উৎস")}<ExternalLink size={14} aria-hidden="true" /></a>}{onClearFacility && <button type="button" className={styles.textButton} onClick={() => { onClearFacility?.(); window.requestAnimationFrame(() => heading.current?.focus()); }}><X size={16} aria-hidden="true" />{t("Remove place", "স্থান সরান")}</button>}</div>
    </div> : <div className={styles.emptyPlace}><Building2 size={22} aria-hidden="true" /><p className={styles.meta}>{t("No place chosen yet.", "এখনো স্থান বাছা হয়নি।")}</p></div>)}
    {!inPlan && <PothSavedVisitQuestions account={account} language={language} />}
    {guidance && <p className={styles.meta} role="note">{t(guidance.en, guidance.bn)}</p>}
    <div className={styles.planGroups}>{groups.map(group => <fieldset className={styles.planGroup} key={group.en}><legend>{t(group.en, group.bn)}</legend>
      {group.indices.map(index => <label key={index} className={styles.checkRow} data-on={checked[index]}>
        <Checkbox checked={checked[index]} onCheckedChange={value => { edited.current = true; const next = value === true; setChecked(checkedRef.current.map((item, i) => i === index ? next : item)); setSaved(false); setStatus(null); }} />
        <span>{t(steps[index][0], steps[index][1])}{guidance?.focus.includes(index) && <strong> · {t("especially for this visit", "এই সাক্ষাতের জন্য বিশেষভাবে")}</strong>}</span>
      </label>)}
    </fieldset>)}</div>
    <div className={styles.progress}>
      <div className={styles.resultBar}><p className={styles.count}>{t(`${checked.filter(Boolean).length} of ${steps.length} checked`, `${checked.filter(Boolean).length.toLocaleString("bn-BD")}/${steps.length.toLocaleString("bn-BD")}টি চিহ্নিত`)}</p><p className={`${styles.meta} ${styles.small}`}>{confirmed ? accountSaved ? t("Checklist saved to your account", "তালিকা অ্যাকাউন্টে সংরক্ষিত") : inPlan ? t("Checklist saved in your plan on this device", "তালিকা এই ডিভাইসে পরিকল্পনায় রাখা আছে") : t("Saved in this tab", "এই ট্যাবে রাখা আছে") : saving ? t("Saving check marks…", "টিক চিহ্ন সংরক্ষণ হচ্ছে…") : t("Not saved yet — check marks save automatically, or press Save", "এখনো রাখা হয়নি — টিক চিহ্ন নিজে থেকে সংরক্ষিত হয়, অথবা সংরক্ষণ চাপুন")}</p></div>
      <progress value={Math.min(checked.filter(Boolean).length, steps.length)} max={steps.length} aria-label={t("Checklist progress", "চেকলিস্টের অগ্রগতি")} />
    </div>
    <div className={styles.actionBar}><button type="button" className={`${styles.button} ${styles.primary}`} onClick={save} disabled={saving} aria-disabled={saving}><Save size={18} aria-hidden="true" />{saving ? t("Saving…", "সংরক্ষণ হচ্ছে…") : accountSaved ? t("Save now — check marks also save automatically", "এখনই সংরক্ষণ করুন — টিক চিহ্ন নিজে থেকেও সংরক্ষিত হয়") : inPlan ? t("Save checklist & plan on this device", "তালিকা ও পরিকল্পনা এই ডিভাইসে রাখুন") : t("Save checklist in this tab", "তালিকা এই ট্যাবে রাখুন")}</button><button type="button" className={styles.button} onClick={print}><Printer size={18} aria-hidden="true" />{t("Print checklist", "তালিকা প্রিন্ট করুন")}</button><button type="button" className={styles.textButton} onClick={clear}><RotateCcw size={16} aria-hidden="true" />{t("Clear", "মুছুন")}</button></div>
    {status && <p role="status" className={styles.statusLine}><Info size={18} aria-hidden="true" /><span>{language === "bn" ? status.bn : status.en}</span></p>}
    <details className={styles.disclosure}><summary>{t("What is saved?", "কী রাখা হয়?")}</summary><p>{accountSaved ? t("These eight check marks are saved to your account automatically as you tick them.", "টিক দিলেই আটটি টিক চিহ্ন নিজে থেকে আপনার অ্যাকাউন্টে রাখা হয়।") : inPlan ? t("These eight check marks are kept in your plan on this device automatically as you tick them, so they are still here after a reload. Nothing is sent to a care provider.", "টিক দিলেই আটটি টিক চিহ্ন নিজে থেকে এই ডিভাইসে আপনার পরিকল্পনায় রাখা হয়, তাই রিলোডের পরেও থাকে। সেবাদাতাকে কিছু পাঠানো হয় না।") : t("Only these check marks are saved in this tab until it closes. Facility selection is not saved; Barta questions use their existing tab storage. Nothing is sent to a care provider.", "ট্যাব বন্ধ হওয়া পর্যন্ত শুধু এই টিক চিহ্ন রাখা হয়। প্রতিষ্ঠান বাছাই রাখা হয় না; বার্তার প্রশ্ন আগের মতো ট্যাবে থাকে। সেবাদাতাকে কিছু পাঠানো হয় না।")}</p></details>
  </section>;
}
