"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { maxVisitQuestionLength, maxVisitQuestions, parseVisitQuestions, readRemovedVisitQuestions, readVisitQuestionSnapshot, removeVisitQuestion, subscribeToVisitQuestions } from "@/features/shared/visit-questions";
import { PothBirthReady, readBirthCallNotes } from "./PothBirthReady";
import { PothEmergencySOS, readPothEmergency, type PothEmergencyDraft } from "./PothEmergencySOS";
import { PothSavedVisitQuestions } from "./PothSavedVisitQuestions";
import { PothVisitPreparation, visitSteps } from "./PothVisitPreparation";
import { placeName, usePothEvidence, type PothCopy } from "./PothPlace";
import { downloadPlanPdf } from "./poth-pdf";
import { needQuestions } from "./poth-intent";
import { truncateGraphemes } from "./poth-text";
import { confirmPlanAsOwn, hasCallNotes, isDemoPlanText, isSeededDemoQuestion, maxNightNoteLength, maxNightNotes, planCallNotesForPlace, planHasUnconfirmedDemoSample, removeDemoSampleFromPlan, roleNames, roles, type PlanRole, type PothPlanData, type ResultPlace } from "./poth-plan";
import styles from "./poth.module.css";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";

const purposes = {
  checkup: ["Check-up", "চেকআপ"], scan: ["Scan or test", "স্ক্যান বা পরীক্ষা"],
  birth: ["Birth", "প্রসব"], after: ["After birth", "প্রসবের পর"],
} as const;
type Purpose = keyof typeof purposes;
const bagItems = {
  records: ["Visit records and prescriptions", "সাক্ষাতের রেকর্ড ও প্রেসক্রিপশন"],
  ancCard: ["ANC card", "ANC কার্ড"],
  referral: ["Referral slip, if you were given one", "রেফারেলের কাগজ, দিয়ে থাকলে"],
  clothing: ["A change of clothes", "বাড়তি পোশাক"],
  babyClothes: ["Baby clothes and a wrap", "শিশুর পোশাক ও কাঁথা/মোড়ক"],
  sanitary: ["Sanitary pads and soap", "স্যানিটারি প্যাড ও সাবান"],
  phone: ["Phone and charger", "ফোন ও চার্জার"],
  waterSnack: ["Water and a snack", "পানি ও হালকা খাবার"],
  vaccineCard: ["Baby's vaccine (EPI) card", "শিশুর টিকার (EPI) কার্ড"],
  babyRecords: ["Baby's health records", "শিশুর স্বাস্থ্য রেকর্ড"],
} as const;
type BagKey = keyof typeof bagItems;
/** Which bag items are suggested for each purpose; every item stays available. */
const bagForPurpose: Record<Purpose, BagKey[]> = {
  checkup: ["records", "ancCard", "phone", "waterSnack"],
  scan: ["records", "ancCard", "referral", "phone", "waterSnack"],
  birth: ["records", "ancCard", "clothing", "babyClothes", "sanitary", "phone"],
  after: ["records", "ancCard", "babyClothes", "sanitary", "phone", "waterSnack"],
};
/** Early motherhood (S5) after-birth visits: the baby's vaccine card and
 * records lead, and the ANC card is no longer suggested — she is past
 * antenatal care. Suggestion order only: every item stays available and
 * tickable, and S3/S4 (and every non-mother route) keep the lists above. */
const bagForEarlyMotherhood: BagKey[] = [
  "vaccineCard", "babyRecords", "records", "babyClothes", "phone", "waterSnack",
];
const emptyQuestions = () => "[]";
const NO_PLACE = "none";
const isDemoText = isDemoPlanText;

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

export function PothPlan({ plan, t, language, visible, embedded, count, saved, onProgress, onChange, onSave, onRole, onQuestion, chooseHref, previousVisit, accountSaved = false, account, saving = false, routeKind = embedded ? "mother" : "public" }: {
  plan: PothPlanData; t: PothCopy; language: "en" | "bn"; visible: boolean; embedded: boolean; count: number;
  /** Which shell the mother is in: /app (mother), /account (other roles), public. */
  routeKind?: "mother" | "account" | "public";
  saved: boolean; onProgress: (count: number) => void;
  onChange: (plan: PothPlanData, options?: { debounce?: boolean }) => void; onSave: () => void;
  onRole: (role: PlanRole, place: ResultPlace | null) => void; onQuestion: (text: string) => boolean; chooseHref: string;
  previousVisit?: PothPreviousVisit | null;
  accountSaved?: boolean; account?: string; saving?: boolean;
}) {
  const [nowMs] = useState(() => Date.now());
  const [question, setQuestion] = useState("");
  const [questionStatus, setQuestionStatus] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [includeEmergency, setIncludeEmergency] = useState(false);
  const [noteLanguage, setNoteLanguage] = useState<"en" | "bn">(language);
  const [note, setNote] = useState<string | null>(null);
  const [noteEdited, setNoteEdited] = useState(false);
  const [confirmNoteReplace, setConfirmNoteReplace] = useState(false);
  const [nightDraft, setNightDraft] = useState("");
  const [nightRows, setNightRows] = useState<{ text: string; keep: boolean }[]>([]);
  const [nightStatus, setNightStatus] = useState("");
  const [sosDraft, setSosDraft] = useState<PothEmergencyDraft | null>(null);
  // Stage-based purpose pre-select (mother shell only; public/account Poth
  // never fetches records). Display-only initial value: it is never written
  // into the plan, so a saved purpose can never be overridden by it — not
  // even by the device-legacy merge that runs after mount — and tapping the
  // pre-selected purpose clears it for this visit.
  const motherhood = useMotherhoodStage(routeKind === "mother");
  const [purposeTouched, setPurposeTouched] = useState(false);
  const [, setNotesTick] = useState(0);
  const birth = plan.places.find(place => place.id === plan.roles.birth);
  const evidence = usePothEvidence(birth ? [birth.id] : []);
  const readSnapshot = useCallback(() => readVisitQuestionSnapshot(account), [account]);
  const bartaSnapshot = useSyncExternalStore(subscribeToVisitQuestions, readSnapshot, emptyQuestions);
  const sessionQuestions = parseVisitQuestions(bartaSnapshot);
  // A question removed in Barta (or here) stays removed even though Poth
  // copied it into the plan earlier; the removal mark is the shared truth.
  const removedQuestions = readRemovedVisitQuestions(account);
  // One list, no duplicates: a question kept in both places is shown once.
  const questions = [...new Set([...sessionQuestions, ...plan.questions])].filter(text => !removedQuestions.includes(text));
  const planOnlyQuestions = plan.questions.filter(text => !sessionQuestions.includes(text) && !removedQuestions.includes(text));
  const duplicateQuestions = plan.questions.length - planOnlyQuestions.length;
  const displayName = (place: ResultPlace) => placeName(place, language).trim() || place.name;
  const num = (value: number) => value.toLocaleString(language === "bn" ? "bn-BD" : "en");
  const afterBirth = motherhood?.stage === "postpartum_recovery" || motherhood?.stage === "early_motherhood";
  const roleLabel = (role: PlanRole) => afterBirth && role === "birth"
    ? (language === "en" ? "Birth place (before birth)" : "প্রসবের স্থান (জন্মের আগে)")
    : roleNames[role][language === "en" ? 0 : 1];
  // Toggles compute from the latest plan, not a stale render closure, so a
  // fast double-tap really toggles twice. The count is derived from the plan
  // itself, never from a child effect, so it cannot flash a wrong value.
  const latestPlan = useRef(plan);
  useEffect(() => { latestPlan.current = plan; });
  const change = (mutate: (current: PothPlanData) => PothPlanData, options?: { debounce?: boolean }) => {
    const next = mutate(latestPlan.current);
    latestPlan.current = next;
    onChange(next, options);
  };
  const demoPresent = planHasUnconfirmedDemoSample(plan);
  // Sample ticks are not her progress: counts start from 0 until confirmed.
  const checkedCount = plan.checklist.filter(Boolean).length;
  void count;
  const bagKeys = Object.keys(bagItems) as BagKey[];
  const stagePurpose: Purpose | "" =
    motherhood?.stage === "birth_preparation" ? "birth"
    : motherhood?.stage === "postpartum_recovery" || motherhood?.stage === "early_motherhood" ? "after"
    : "";
  const effectivePurpose: Purpose | "" =
    plan.purpose || (!purposeTouched && !demoPresent ? stagePurpose : "");
  const suggestedBag = effectivePurpose === "after" && motherhood?.stage === "early_motherhood"
    ? bagForEarlyMotherhood
    : effectivePurpose ? bagForPurpose[effectivePurpose] : bagKeys;
  const orderedBag = [...suggestedBag, ...bagKeys.filter(key => !suggestedBag.includes(key))];
  const packedBag = orderedBag.filter(key => plan.bag.includes(key));
  const legacyBag = plan.bag.filter(key => !bagKeys.includes(key as BagKey));
  const realNightNotes = plan.nightNotes.filter(text => !isDemoText(text));
  // (demoPresent above: seeded/sample plan until she confirms it is hers.)
  const ownQuestions = questions.filter(text => !isSeededDemoQuestion(text));
  // Account-draft call notes first (they follow her across devices); the
  // device copy is the fallback until the fold-in has run.
  const draftBirthAnswers = birth ? planCallNotesForPlace(plan.callNotes, birth.id) : [];
  const birthAnswers = draftBirthAnswers.length ? draftBirthAnswers
    : birth ? readBirthCallNotes(birth.id, account) : [];
  const emergency = sosDraft ?? { ...readPothEmergency(account), dirty: false };

  const summaryLines = [
    ...(demoPresent ? [] : roles.flatMap(role => {
      const place = plan.places.find(item => item.id === plan.roles[role]);
      if (!place) return [];
      const details = [place.phone, place.area ?? place.district].filter(Boolean).join(" · ");
      return [`${roleLabel(role)} · ${displayName(place)}${details ? ` (${details})` : ""}`];
    })),
    effectivePurpose && !demoPresent && `${t("Purpose", "উদ্দেশ্য")} · ${purposes[effectivePurpose][language === "en" ? 0 : 1]}`,
    !demoPresent && t(`${checkedCount}/8 checklist items marked`, `${num(checkedCount)}/৮টি চিহ্নিত`),
    ...(demoPresent ? [] : plan.checklist.flatMap((checked, index) => checked && visitSteps[index]
      ? [`☑ ${visitSteps[index][language === "en" ? 0 : 1]}`] : [])),
    !demoPresent && packedBag.length > 0 && `${t("Bag packed", "ব্যাগে রাখা")} · ${packedBag.map(key => bagItems[key][language === "en" ? 0 : 1]).join(", ")} (${num(packedBag.length)}/${num(orderedBag.length)})`,
    plan.transport.trim() && !isDemoText(plan.transport) && `${t("Transport", "যাতায়াত")} · ${plan.transport.trim()}`,
    plan.donor.trim() && !isDemoText(plan.donor) && `${t("Blood donor contact", "রক্তদাতার যোগাযোগ")} · ${plan.donor.trim()}`,
    ...realNightNotes.map(text => `${t("Phone note", "ফোনের নোট")} · ${text}`),
    ...birthAnswers.map(entry => `${t(needQuestions[entry.need].en, needQuestions[entry.need].bn)} ${entry.answer} (${entry.on})`),
    ...ownQuestions.map(text => `${t("Question", "প্রশ্ন")} · ${text}`),
    ...(includeEmergency ? [
      emergency.address.trim() && `${t("My address", "আমার ঠিকানা")} · ${emergency.address.trim()}`,
      emergency.contact.name.trim() && `${t("Trusted contact", "বিশ্বস্ত যোগাযোগ")} · ${emergency.contact.name.trim()}`,
      emergency.contact.phone.trim() && `${t("Contact phone", "যোগাযোগের ফোন")} · ${emergency.contact.phone.trim()}`,
      emergency.contact.address.trim() && `${t("Contact address", "যোগাযোগের ঠিকানা")} · ${emergency.contact.address.trim()}`,
      t("Emergency · call 999", "জরুরি · ৯৯৯-এ কল করুন"),
    ] : []),
    demoPresent && t("Demo/sample plan was left out of this summary.", "ডেমো/নমুনা পরিকল্পনা এই সারাংশে রাখা হয়নি।"),
  ].filter(Boolean) as string[];
  const summary = summaryLines.join("\n");
  const summaryEmpty = !plan.places.length && !questions.length && !plan.transport.trim() && !plan.donor.trim() && !realNightNotes.length;

  async function copy(text: string) {
    if (!text.trim()) { setCopyStatus(t("Nothing to copy yet.", "কপি করার মতো এখনো কিছু নেই।")); return; }
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(accountSaved
        ? t("Copied. Copying does not send your plan to anyone.", "কপি হয়েছে। কপি করলে পরিকল্পনা কারও কাছে পাঠানো হয় না।")
        : t("Copied. Nothing was sent.", "কপি হয়েছে। কিছুই পাঠানো হয়নি।"));
    }
    catch { setCopyStatus(t("Copy unavailable. Select the text and copy it manually.", "কপি করা যায়নি। লেখা বেছে নিয়ে কপি করতে পারেন।")); }
  }

  // Same button, same place: it now downloads a real PDF file instead of
  // cloning the plan DOM and calling window.print(), which hung and
  // produced no file on the live site. The PDF carries exactly the summary
  // lines above (emergency contact only when the existing opt-in is on),
  // plus the same empty-plan / empty-emergency warnings print used to add.
  async function print() {
    const lines = [...summaryLines];
    if (summaryEmpty) {
      lines.push(t("Warning: this plan is still empty — no place, questions or notes have been added yet.", "সতর্কতা: এই পরিকল্পনা এখনো খালি — কোনো জায়গা, প্রশ্ন বা নোট যোগ হয়নি।"));
    }
    if (includeEmergency && !emergency.address.trim() && !emergency.contact.name.trim() && !emergency.contact.phone.trim()) {
      lines.push(t("Warning: no emergency address or contact has been saved yet.", "সতর্কতা: এখনো কোনো জরুরি ঠিকানা বা যোগাযোগ রাখা হয়নি।"));
    }
    try {
      await downloadPlanPdf({
        title: t("My visit plan", "আমার সাক্ষাতের পরিকল্পনা"),
        lines,
        filename: "poth-visit-plan.pdf",
      });
      setCopyStatus(t("PDF downloaded. Nothing was sent.", "PDF ডাউনলোড হয়েছে। কিছুই পাঠানো হয়নি।"));
    } catch {
      setCopyStatus(t("PDF could not be made. Your plan is still here — copy the summary instead.", "PDF তৈরি করা যায়নি। পরিকল্পনা এখানেই আছে — বরং সারাংশ কপি করুন।"));
    }
  }

  function addOwnQuestion() {
    const text = question.trim();
    if (!text) { setQuestionStatus(t("Write a question first.", "আগে একটি প্রশ্ন লিখুন।")); return; }
    if (text.length > maxVisitQuestionLength) {
      setQuestionStatus(t(`That question is longer than ${maxVisitQuestionLength} characters, so it was not added. Shorten it and try again.`,
        `প্রশ্নটি ${num(maxVisitQuestionLength)} অক্ষরের বেশি, তাই যোগ হয়নি। ছোট করে আবার চেষ্টা করুন।`));
      return;
    }
    if (questions.includes(text)) {
      setQuestionStatus(t("That question is already in your list, so it was not added again.", "এই প্রশ্নটি ইতিমধ্যে তালিকায় আছে, তাই আবার যোগ হয়নি।"));
      return;
    }
    if (plan.questions.length >= maxVisitQuestions) {
      setQuestionStatus(t("Your question list is full. Remove a question before adding more.", "প্রশ্নের তালিকা ভরে গেছে। আরও যোগ করতে একটি প্রশ্ন সরান।"));
      return;
    }
    if (onQuestion(text)) { setQuestion(""); setQuestionStatus(t("Question added.", "প্রশ্ন যোগ হয়েছে।")); }
    else setQuestionStatus(t("That question could not be added. Try again.", "প্রশ্নটি যোগ করা যায়নি। আবার চেষ্টা করুন।"));
  }

  function reviewNightNotes() {
    const lines = nightDraft.split("\n").map(item => item.trim()).filter(Boolean);
    if (lines.length > maxNightNotes) {
      setNightStatus(t(`That is ${lines.length} lines; at most ${maxNightNotes} notes can be reviewed at once. Nothing was cut — split it into two reviews.`,
        `এটা ${num(lines.length)} লাইন; একবারে সর্বোচ্চ ${num(maxNightNotes)}টি নোট মেলানো যায়। কিছু কাটা হয়নি — দুই ভাগে মেলান।`));
      return;
    }
    const longLines = lines.filter(line => line.length > maxNightNoteLength).length;
    setNightRows(lines.map(text => ({ text: truncateGraphemes(text, maxNightNoteLength), keep: false })));
    setNightStatus(longLines
      ? t(`${longLines} line(s) were longer than ${maxNightNoteLength} characters and were shortened — check them below before saving.`,
        `${num(longLines)}টি লাইন ${num(maxNightNoteLength)} অক্ষরের বেশি ছিল, ছোট করা হয়েছে — রাখার আগে নিচে দেখে নিন।`)
      : "");
  }

  function saveNightNotes() {
    const ticked = nightRows.filter(row => row.keep).map(row => row.text);
    if (!ticked.length) {
      setNightStatus(t("Tick at least one note to keep it. Your earlier notes were not changed.", "রাখতে অন্তত একটিতে টিক দিন। আগের নোট বদলানো হয়নি।"));
      return;
    }
    // Merge with earlier notes instead of replacing them; duplicates are skipped.
    const merged = [...latestPlan.current.nightNotes];
    const overflow: string[] = [];
    for (const text of ticked) {
      if (merged.includes(text)) continue;
      if (merged.length >= maxNightNotes) overflow.push(text);
      else merged.push(text);
    }
    const added = merged.length - latestPlan.current.nightNotes.length;
    change(current => ({ ...current, nightNotes: merged }));
    if (overflow.length) {
      setNightRows(overflow.map(text => ({ text, keep: true })));
      setNightStatus(t(`Kept ${added} note(s). The list holds at most ${maxNightNotes}, so ${overflow.length} note(s) are still below — remove an old note, then save again.`,
        `${num(added)}টি নোট রাখা হয়েছে। তালিকায় সর্বোচ্চ ${num(maxNightNotes)}টি থাকে, তাই ${num(overflow.length)}টি নোট নিচে রয়ে গেছে — পুরনো একটি সরিয়ে আবার রাখুন।`));
      return;
    }
    setNightRows([]);
    setNightDraft("");
    setNightStatus(added
      ? t(`Kept ${added} new note(s) together with your earlier notes.`, `আগের নোটের সঙ্গে ${num(added)}টি নতুন নোট রাখা হয়েছে।`)
      : t("Those notes were already kept, so nothing changed.", "ওই নোটগুলো আগেই রাখা ছিল, তাই কিছু বদলায়নি।"));
  }

  const previousDate = previousVisit ? new Date(previousVisit.occurredAt) : null;
  const previousValid = previousDate !== null && !Number.isNaN(previousDate.getTime());
  const previousFuture = previousValid && previousDate.getTime() > nowMs;

  return <div hidden={!visible} className={styles.planPage}>
    <header className={styles.chooseHead}>
      <h1 id="poth-plan-heading" tabIndex={-1}>{t("Prepare your visit", "সাক্ষাতের প্রস্তুতি নিন")}</h1>
      <p>{accountSaved ? t("Your visit plan is kept with your signed-in account.", "সাক্ষাতের পরিকল্পনা আপনার সাইন-ইন করা অ্যাকাউন্টের সঙ্গে থাকে।") : t("Your preparation stays in this browser.", "প্রস্তুতি এই ব্রাউজারে থাকে।")}</p>
      <p role="status" className={styles.statusNote}>{saving
        ? t("Saving your preparation…", "আপনার প্রস্তুতি সংরক্ষণ হচ্ছে…")
        : saved ? <><Check size={15} aria-hidden="true" />{accountSaved ? t("Saved to your account", "অ্যাকাউন্টে সংরক্ষিত") : t("Saved on this device", "এই ডিভাইসে রাখা হয়েছে")}</>
        : t("Changes are kept on this device — save to keep them in your account", "বদল এই ডিভাইসে রাখা আছে — অ্যাকাউন্টে রাখতে সংরক্ষণ করুন")}{sosDraft?.dirty && ` · ${t("emergency draft not saved yet", "জরুরি তথ্যের খসড়া এখনো রাখা হয়নি")}`}</p>
    </header>
    {demoPresent && <div className={styles.actions} data-no-print>
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => change(current => confirmPlanAsOwn(current))}>{t("These are mine — keep them", "এগুলো আমার নিজের — রেখে দিন")}</button>
        <button type="button" className={styles.button} onClick={() => change(current => removeDemoSampleFromPlan(current))}>{t("Remove the sample — start fresh", "নমুনা সরিয়ে নতুন করে শুরু করুন")}</button>
    </div>}
    {previousVisit && <section className={styles.panel} aria-labelledby="poth-previous-visit">
      <h2 id="poth-previous-visit">{previousFuture
        ? t("Upcoming visit saved in Jibonrekha", "জীবনরেখায় রাখা আসন্ন ভিজিট")
        : t("Last visit saved in Jibonrekha", "জীবনরেখায় রাখা সর্বশেষ ভিজিট")}</h2>
      <p>{previousValid
        ? <time dateTime={previousVisit.occurredAt}>{previousDate.toLocaleDateString(language === "bn" ? "bn-BD" : "en-GB",
            { dateStyle: "long", timeZone: "Asia/Dhaka" })}</time>
        : t("Date not known", "তারিখ জানা নেই")}{previousVisit.place ? ` · ${previousVisit.place}` : ""}</p>
      <Link className={styles.textButton} href={routeKind === "mother" ? "/app/jibonrekha" : "/jibonrekha"}>{t("Open Jibonrekha", "জীবনরেখা খুলুন")}</Link>
    </section>}
    <nav className={styles.planIndex} aria-label={t("Preparation sections", "প্রস্তুতির অংশ")}>
      {[
        ["poth-plan-places", t("Where", "কোথায়")], ["poth-plan-purpose", t("Why", "কেন")],
        ["poth-plan-questions", t("Questions", "প্রশ্ন")], ["poth-visit-preparation", t(`What to bring (${checkedCount}/8)`, `সাথে নেবেন (${num(checkedCount)}/৮)`)],
        ["poth-plan-night", t("Birth night", "প্রসবের রাত")], ["poth-sos", t("Emergency information", "জরুরি তথ্য")],
      ].map(([id, label], index) => <a href={"#" + id} key={id}><span aria-hidden="true">{num(index + 1)}</span>{label}</a>)}
    </nav>

    <div className={styles.planLayout}>
      <div className={styles.planMain}>
        <h2 className={styles.printOnly}>{t("My visit plan", "আমার সাক্ষাতের পরিকল্পনা")}</h2>
        <PlanSection id="poth-plan-places" number={num(1)} title={t("Where you are going", "কোথায় যাচ্ছেন")}
          hint={t("Pick from the places you saved. One place can cover more than one need.", "রাখা জায়গা থেকে বাছুন। একটা জায়গা একাধিক কাজে রাখা যায়।")}>
          <dl className={styles.roleList}>
            {roles.map(role => {
              const chosen = plan.places.find(place => place.id === plan.roles[role]);
              return <div key={role} className={styles.roleRow}>
                <dt>{roleLabel(role)}</dt>
                <dd>
                  <span className={styles.printOnly}>{chosen ? displayName(chosen) : "—"}</span>
                  {plan.places.length ? <span data-no-print className={styles.roleSelect}>
                    <span className="sr-only" id={`poth-role-select-${role}`}>{t("Choose", "বেছে নিন")} · {roleLabel(role)}</span>
                    <select aria-labelledby={`poth-role-select-${role}`} className={styles.kindTrigger} value={chosen?.id ?? NO_PLACE} onChange={event => onRole(role, plan.places.find(place => place.id === event.target.value) ?? null)}>
                      <option value={NO_PLACE}>{t("No place chosen", "জায়গা বাছা হয়নি")}</option>
                      {plan.places.map(place => <option value={place.id} key={place.id}>{displayName(place)}</option>)}
                    </select>
                  </span> : <span data-no-print className={styles.muted}>{chosen ? displayName(chosen) : t("No place saved yet", "এখনো কোনো জায়গা রাখা হয়নি")}</span>}
                </dd>
              </div>;
            })}
          </dl>
          <Link data-no-print className={styles.textButton} href={chooseHref}>{t("Choose from saved places", "রাখা জায়গা থেকে বেছে নিন")}</Link>
        </PlanSection>

        <PlanSection id="poth-plan-purpose" number={num(2)} title={t("Why you are going", "কেন যাচ্ছেন")}
          hint={t("This changes what the checklist and bag suggest.", "এটা অনুযায়ী তালিকা ও ব্যাগের পরামর্শ বদলায়।")}>
          <p className={styles.printOnly}>{effectivePurpose && purposes[effectivePurpose][language === "en" ? 0 : 1]}</p>
          <div className={styles.intentRow} data-no-print>{(Object.keys(purposes) as Purpose[]).map(purpose =>
            <button key={purpose} type="button" className={styles.intent} aria-pressed={effectivePurpose === purpose} onClick={() => { setPurposeTouched(true); if (plan.purpose || purpose !== effectivePurpose) change(current => ({ ...current, purpose: current.purpose === purpose ? "" : purpose })); }}>{purposes[purpose][language === "en" ? 0 : 1]}</button>)}</div>
        </PlanSection>

        <PlanSection id="poth-plan-questions" number={num(3)} title={t("Questions to ask", "যা জিজ্ঞেস করবেন")}
          hint={motherhood?.stage === "early_motherhood"
            ? t("Write them now so nothing is forgotten in the room — including anything about your baby's vaccine card or records.", "এখনই লিখে রাখুন, যাতে ডাক্তারের সামনে কিছু ভুলে না যান — শিশুর টিকার কার্ড বা রেকর্ড নিয়ে কোনো প্রশ্ন থাকলেও।")
            : t("Write them now so nothing is forgotten in the room.", "এখনই লিখে রাখুন, যাতে ডাক্তারের সামনে কিছু ভুলে না যান।")}>
          <PothSavedVisitQuestions account={account} language={language} hasOtherQuestions={planOnlyQuestions.length > 0}
            onRemoveQuestion={text => { if (latestPlan.current.questions.includes(text)) change(current => ({ ...current, questions: current.questions.filter(item => item !== text) })); }} />
          {duplicateQuestions > 0 && <p className={styles.meta} data-no-print>{t("A question kept in both lists is shown only once.", "দুই তালিকায় রাখা প্রশ্ন একবারই দেখানো হচ্ছে।")}</p>}
          {!!planOnlyQuestions.length && <ul className={styles.questionList}>{planOnlyQuestions.map((text, index) => <li key={`${index}-${text}`} {...(isSeededDemoQuestion(text) ? { "data-no-print": true } : {})}><span dir="auto">{text}{isSeededDemoQuestion(text) && <strong> · {t("Demo sample — not your own question", "ডেমো নমুনা — আপনার নিজের প্রশ্ন নয়")}</strong>}</span>
            <button type="button" className={styles.textButton} aria-label={t(`Remove question ${index + 1}`, `${num(index + 1)} নম্বর প্রশ্ন সরান`)}
              onClick={() => { removeVisitQuestion(text, account); change(current => {
                const at = current.questions.indexOf(text);
                return { ...current, questions: current.questions.filter((_, i) => i !== at) };
              }); }}>{t("Remove", "সরান")}</button></li>)}</ul>}
          <form className={styles.inlineForm} data-no-print onSubmit={event => { event.preventDefault(); addOwnQuestion(); }}>
            <label className={styles.field}>{t("Add your question", "নিজের প্রশ্ন যোগ করুন")}
              <textarea value={question} rows={2} onChange={event => { setQuestion(event.target.value); setQuestionStatus(""); }}
                onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); addOwnQuestion(); } }} />
              <span className={styles.meta}>{num(question.length)}/{num(maxVisitQuestionLength)}</span></label>
            <button type="submit" className={`${styles.button} ${styles.primary}`} disabled={!question.trim()}>{t("Add question", "প্রশ্ন যোগ করুন")}</button>
          </form>
          <p role="status" data-no-print>{questionStatus}</p>
          <Link data-no-print href={routeKind === "mother" ? "/app/ask" : routeKind === "account" ? "/account/barta" : "/ask"} className={styles.textButton}>{t("Ask Barta", "বার্তাকে জিজ্ঞেস করুন")}</Link>
          {!!questions.length && <div data-no-print className={styles.stack}>
            <div className={styles.inlineForm}>
              <span className={styles.field}><span id="poth-note-language">{t("Note heading language", "নোটের শিরোনামের ভাষা")}</span>
                <select aria-labelledby="poth-note-language" className={styles.kindTrigger} value={noteLanguage} onChange={event => setNoteLanguage(event.target.value === "bn" ? "bn" : "en")}>
                  <option value="bn" lang="bn">বাংলা</option>
                  <option value="en" lang="en">English</option>
                </select></span>
              <button type="button" className={styles.button} onClick={() => {
                if (note !== null && noteEdited && !confirmNoteReplace) { setConfirmNoteReplace(true); return; }
                setNote([noteLanguage === "bn" ? "সাক্ষাতে আমার প্রশ্ন" : "My questions for the visit", ...questions].join("\n"));
                setNoteEdited(false); setConfirmNoteReplace(false);
              }}>{confirmNoteReplace
                ? t("Replace my edited draft?", "সম্পাদিত খসড়া বদলে দেবেন?")
                : t("Create a note from my questions", "আমার প্রশ্ন থেকে নোট তৈরি করুন")}</button>
            </div>
            {confirmNoteReplace && <p role="status">{t("Your edited draft below would be replaced. Press the button again to replace it, or keep editing.", "নিচের সম্পাদিত খসড়া বদলে যাবে। বদলাতে বোতামটি আবার চাপুন, অথবা সম্পাদনা চালিয়ে যান।")}</p>}
            {note !== null && <><label className={styles.field}>{t("Editable note draft", "সম্পাদনাযোগ্য নোটের খসড়া")}
              <textarea rows={5} value={note} onChange={event => { setNote(event.target.value); setNoteEdited(true); setConfirmNoteReplace(false); }} />
              <span className={styles.meta}>{num(note.length)} {t("characters", "অক্ষর")}</span></label>
              <div className={styles.actions}><button type="button" className={styles.button} onClick={() => void copy(note)}>{t("Copy note", "নোট কপি করুন")}</button><button type="button" className={styles.textButton} onClick={() => { setNote(null); setNoteEdited(false); setConfirmNoteReplace(false); }}>{t("Clear draft", "খসড়া মুছুন")}</button></div></>}
          </div>}
        </PlanSection>

        <div className={styles.planEmbedded}><PothVisitPreparation inPlan onProgress={onProgress}
          accountSaved={accountSaved} accountChecklist={plan.checklist} accountSaveConfirmed={saved}
          account={account} purpose={effectivePurpose} saving={saving}
          onChecklistChange={checked => change(current => ({ ...current, checklist: checked }))} onAccountSave={onSave} /></div>

        <PlanSection id="poth-plan-night" number={num(5)} title={t("Birth night plan (optional)", "প্রসবের রাতের পরিকল্পনা (ঐচ্ছিক)")}
          hint={t("Who takes you, how, and who can give blood if needed.", "কে নিয়ে যাবে, কীভাবে যাবেন, আর দরকারে কে রক্ত দিতে পারবেন।")}>
          <div data-no-print className={styles.stack}>
            {birth && <PothBirthReady place={{ ...birth, name: displayName(birth) }} bn={language === "bn"} account={account}
              birthPlaceId={plan.roles.birth}
              verified={key => { const claim = evidence[birth.id]?.[key as keyof typeof evidence[string]]; return Boolean(claim && claim.value !== "unknown"); }}
              showBirthChoice={false} onNotesChange={() => setNotesTick(value => value + 1)}
              draftNotes={plan.callNotes}
              onCallNotesChange={notes => change(current => ({
                ...current,
                callNotes: hasCallNotes(notes) ? notes : undefined,
              }), { debounce: true })} />}
            <div className={styles.fieldPair}>
              <label className={styles.field}>{t("Transport", "যাতায়াত")}
                <input value={plan.transport} maxLength={300} placeholder={t("Who takes you, and how", "কে নিয়ে যাবেন, কীভাবে")}
                  onChange={event => change(current => ({ ...current, transport: event.target.value }), { debounce: true })} />
                <span className={styles.meta}>{isDemoText(plan.transport)
                  ? t("Demo example — write your own transport plan here. The demo text is not printed or copied.", "ডেমো উদাহরণ — নিজের যাতায়াতের পরিকল্পনা লিখুন। ডেমো লেখা প্রিন্ট বা কপিতে যাবে না।")
                  : `${num(plan.transport.length)}/300`}</span></label>
              <label className={styles.field}>{t("Blood donor contact", "রক্তদাতার যোগাযোগ")}
                <input value={plan.donor} maxLength={300} placeholder={t("Name and phone of a possible donor", "সম্ভাব্য রক্তদাতার নাম ও ফোন")}
                  onChange={event => change(current => ({ ...current, donor: event.target.value }), { debounce: true })} />
                <span className={styles.meta}>{isDemoText(plan.donor)
                  ? t("Demo example — write your own donor contact here. The demo text is not printed or copied.", "ডেমো উদাহরণ — নিজের রক্তদাতার যোগাযোগ লিখুন। ডেমো লেখা প্রিন্ট বা কপিতে যাবে না।")
                  : `${num(plan.donor.length)}/300`}</span></label>
            </div>
            <label className={styles.field}>{t("What they told you (one item per line)", "ফোনে তাঁরা যা বললেন (প্রতি লাইনে একটি কথা)")}
              <textarea value={nightDraft} rows={3} onChange={event => { setNightDraft(event.target.value); setNightStatus(""); }} />
              <span className={styles.meta}>{num(nightDraft.split("\n").filter(line => line.trim()).length)}/{num(maxNightNotes)} {t("lines", "লাইন")} · {num(nightDraft.length)} {t("characters", "অক্ষর")}</span></label>
            <button type="button" className={styles.button} disabled={!nightDraft.trim()} onClick={reviewNightNotes}>
              {t("Review phone notes", "ফোনের নোট মিলিয়ে দেখুন")}</button>
            {nightRows.length > 0 && <><fieldset className={styles.checkGroup}><legend>{t("Keep only the notes you confirm — they are added to your earlier notes", "শুধু ঠিক মনে হওয়া নোট রাখুন — আগের নোটের সঙ্গে যোগ হবে")}</legend>
              {nightRows.map((row, index) => <label className={styles.checkChip} data-on={row.keep} key={index}><Checkbox checked={row.keep} onCheckedChange={value => {
                const keep = value === true; setNightRows(current => current.map((item, i) => i === index ? { ...item, keep } : item));
              }} />{row.text}</label>)}</fieldset>
              <button type="button" className={`${styles.button} ${styles.primary}`} onClick={saveNightNotes}>{t("Save reviewed phone notes", "মিলিয়ে দেখা ফোনের নোট রাখুন")}</button></>}
            <p role="status">{nightStatus}</p>
          </div>
          {!!plan.nightNotes.length && <ul className={styles.questionList}>{plan.nightNotes.map((text, index) => <li key={index} {...(isDemoText(text) ? { "data-no-print": true } : {})}>
            <span dir="auto">{text}{isDemoText(text) && <strong> · {t("Demo example — not your own note", "ডেমো উদাহরণ — আপনার নিজের নোট নয়")}</strong>}</span>
            <button type="button" className={styles.textButton} aria-label={t(`Remove note ${index + 1}`, `${num(index + 1)} নম্বর নোট সরান`)}
              onClick={() => change(current => ({ ...current, nightNotes: current.nightNotes.filter((_, i) => i !== index) }))}>{t("Remove note", "নোট সরান")}</button>
          </li>)}</ul>}
          {plan.transport.trim() && !isDemoText(plan.transport) && <p className={styles.printOnly}>{t("Transport", "যাতায়াত")} · {plan.transport.trim()}</p>}
          {plan.donor.trim() && !isDemoText(plan.donor) && <p className={styles.printOnly}>{t("Blood donor contact", "রক্তদাতার যোগাযোগ")} · {plan.donor.trim()}</p>}
          {!!birthAnswers.length && <div className={styles.printOnly}>
            <p><strong>{t("Answers from the birth place", "প্রসবের স্থান থেকে পাওয়া উত্তর")}</strong></p>
            {birthAnswers.map(entry => <p key={entry.need}>{t(needQuestions[entry.need].en, needQuestions[entry.need].bn)} {entry.answer} ({entry.on})</p>)}
          </div>}
          <fieldset className={styles.checkGroup}><legend>{t("Hospital bag (clinician review pending)", "হাসপাতালের ব্যাগ (চিকিৎসকের পর্যালোচনা বাকি)")} · {num(packedBag.length)}/{num(orderedBag.length)} {t("packed", "রাখা হয়েছে")}</legend>
            {orderedBag.map(key => <label key={key} className={styles.checkChip} data-on={plan.bag.includes(key)}><Checkbox checked={plan.bag.includes(key)} onCheckedChange={value =>
              change(current => ({ ...current, bag: value === true ? [...new Set([...current.bag, key])] : current.bag.filter(item => item !== key) }))} />
              {bagItems[key][language === "en" ? 0 : 1]}{effectivePurpose && suggestedBag.includes(key) && <strong> · {t("suggested for this visit", "এই সাক্ষাতের জন্য পরামর্শ")}</strong>}</label>)}
            {legacyBag.length > 0 && <p className={styles.meta}>{t(`${legacyBag.length} earlier bag item(s) are still kept in your plan.`, `আগের ${num(legacyBag.length)}টি ব্যাগের জিনিস পরিকল্পনায় রাখা আছে।`)}</p>}
          </fieldset>
        </PlanSection>
        <div className={styles.planEmbedded}><PothEmergencySOS setupOnly account={account} onDraftChange={setSosDraft} /></div>
      </div>

      <aside className={styles.planSummary} aria-labelledby="poth-summary-title">
        <h2 id="poth-summary-title">{t("At a glance", "এক নজরে")}</h2>
        <div className={styles.planMeter} aria-hidden="true"><span style={{ width: `${Math.min(100, Math.round(checkedCount / 8 * 100))}%` }} /></div>
        <p className={styles.summaryText}>{summary || t("Nothing in your plan yet — save a place or add a question to begin.", "পরিকল্পনায় এখনো কিছু নেই — শুরু করতে জায়গা রাখুন বা প্রশ্ন যোগ করুন।")}</p>
        <p className={styles.muted}>{accountSaved
          ? t("Your plan is saved to your account. Copying or printing does not send it to anyone.", "পরিকল্পনা আপনার অ্যাকাউন্টে সংরক্ষিত। কপি বা প্রিন্ট করলে কারও কাছে পাঠানো হয় না।")
          : t("Nothing was sent.", "কিছুই পাঠানো হয়নি।")}</p>
        <p className={styles.muted}>{accountSaved
          ? t("Every change saves to your account automatically. This button saves right now.", "প্রতিটি বদল নিজে থেকে অ্যাকাউন্টে সংরক্ষিত হয়। এই বোতাম এখনই সংরক্ষণ করে।")
          : t("Every change is kept on this device automatically. This button saves right now.", "প্রতিটি বদল নিজে থেকে এই ডিভাইসে রাখা হয়। এই বোতাম এখনই রাখে।")}</p>
        <div className={styles.summaryActions}>
          <button type="button" className={`${styles.button} ${styles.primary}`} onClick={onSave} disabled={saving} aria-disabled={saving}>
            {saving ? t("Saving…", "সংরক্ষণ হচ্ছে…") : accountSaved ? t("Save whole preparation to my account", "পুরো প্রস্তুতি অ্যাকাউন্টে সংরক্ষণ করুন") : t("Save whole preparation on this device", "পুরো প্রস্তুতি এই ডিভাইসে রাখুন")}</button>
          <button type="button" className={styles.button} onClick={() => void print()}>{t("Print or PDF", "প্রিন্ট বা PDF")}</button>
          <button type="button" className={styles.button} onClick={() => void copy(summary)}>{t("Copy plan summary", "পরিকল্পনার সারাংশ কপি করুন")}</button>
          <label className={styles.checkChip} data-on={includeEmergency}><Checkbox checked={includeEmergency} onCheckedChange={value => setIncludeEmergency(value === true)} />{t("Include emergency contact in print and copy", "প্রিন্ট ও কপিতে জরুরি যোগাযোগ যোগ করুন")}</label>
          <Link className={styles.textButton} href={routeKind === "mother" ? "/app/bondhon" : "/bondhon"}>{t("Open Bondhon for consent review", "সম্মতি পর্যালোচনার জন্য বন্ধন খুলুন")}</Link>
        </div>
        <p role="status">{copyStatus}</p>
      </aside>
    </div>
  </div>;
}
