"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { ReadAloudButton, VoiceDictationButton } from "@/features/adapt";

import { ArrowRight, Check, CircleCheckBig, RotateCcw } from "lucide-react";
import { ImageMedicalEntry } from "./ImageMedicalEntry";

import { DocumentTextReview } from "./DocumentTextReview";
import workspace from "./report-workspace.module.css";
import type {SourceLocation} from "./report-schema";
import { reportObservations, applyReviewedText } from "./report-contract";
import { ReportUnderstanding } from "./ReportUnderstanding";
import { ExtractedResultsReview } from "./ExtractedResultsReview";
import { canConfirmTogether, explanationIssues, explanationRows } from "./explanation-review";
import { SaveReportSummary } from "./SaveReportSummary";

import { fileSha256 } from "./sha256";

import { DateField } from "@/features/jibonrekha/DateField";
import { dhakaToday } from "@/features/jibonrekha/records-model";
import { SourcePreview } from "./SourcePreview";
import { validReportPdf } from "./upload-validation";
import {accountSaveEligible} from "./account-save-eligibility";

import type { ExtractedReport, ExtractedReportField } from "./types";
import { isHemoglobinLabel, validDate } from "./validation";
import { educationTopics } from "../barta/education-topics";

type Pregnancy = { id: string; label: string };

type Draft = { report: ExtractedReport; source: File; reportId: string };

const digit = (n: number, language: string) => language === "bn" ? String(n).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(n);

function ReportSteps({ current }: { current: number }) {
  const { t, language } = useLanguage();
  const steps = [t({ en: "Upload", bn: "আপলোড" }), t({ en: "Verify", bn: "যাচাই" }), t({ en: "Understand", bn: "বুঝুন" })];
  const active=current>=3?2:current>=2?1:0;
  return <ol className="stepper" aria-label={t({ en: "Report steps", bn: "রিপোর্টের ধাপ" })}>
    {steps.map((label, i) => <li key={label} className={i < active ? "done" : i === active ? "on" : ""} aria-current={i === active ? "step" : undefined}>
      <span>{i < active && <Check aria-hidden="true" />}{digit(i + 1, language)}. {label}</span>
    </li>)}
  </ol>;
}

/** A lettered part of the check form, so a long form reads as a short checklist. */
function Part({ letter, title, hint }: { letter: string; title: string; hint: string }) {
  return <div className="flex items-start gap-3 border-t border-pro-border pt-4 sm:col-span-2">
    <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-pill bg-pro-surface text-sm font-bold text-pro-primary">{letter}</span>
    <span className="grid gap-0.5"><span className="font-semibold">{title}</span><span className="text-sm font-normal text-pro-muted">{hint}</span></span>
  </div>;
}

export function AccountReportReview({
  pregnancies,
  sampleDraft,
  savingAvailable=true,
}: {
  pregnancies: Pregnancy[];
  savingAvailable?:boolean;
  sampleDraft?: { label: string; value: string; unit: string; observedOn: string };
}) {
  const { language, t } = useLanguage();
  const [reviewStage, setReviewStage] = useState<"check" | "save">("check");
  const [draft, setDraft] = useState<Draft>();
  const [showUpload,setShowUpload]=useState(false);
  const [reviewedText, setReviewedText] = useState("");
  const [textChecked, setTextChecked] = useState(false);
  const [explanationFields,setExplanationFields]=useState<ExtractedReportField[]>([]);
  const [sourceReturn,setSourceReturn]=useState("");
  const [sourceLocation,setSourceLocation]=useState<SourceLocation>();
  const [documentStage,setDocumentStage]=useState<"verify"|"understand">("verify");
  const [fieldId, setFieldId] = useState("");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState("");
  const [date, setDate] = useState("");
  const [pregnancyId, setPregnancyId] = useState(
    pregnancies.length === 1 ? pregnancies[0].id : "",
  );
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [validationAttempted, setValidationAttempted] = useState(false);
  const invalidValue = validationAttempted && !/^[0-9]{1,3}(\.[0-9]{1,2})?$/.test(value);
  const invalidUnit = validationAttempted && unit.trim() !== "g/dL";
  const invalidDate = validationAttempted && (!validDate(date) || date > dhakaToday());
  const [openingPdf, setOpeningPdf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [locked, setLocked] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [summaryStage, setSummaryStage] = useState<"start" | "reading" | "read" | "saved">("start");
  const pending = useRef(false);
  const snapshot = useRef<string | undefined>(undefined);
  const reviewId = useRef<string | undefined>(undefined);
  const reviewFocus = useRef<HTMLHeadingElement>(null);
  const uploadFocus = useRef<HTMLHeadingElement>(null);

  const feedbackFocus = useRef<HTMLParagraphElement>(null);
  function goDocument(next:"verify"|"understand",upload=false){
    setDocumentStage(next);setShowUpload(upload);
    if(next==="verify")requestAnimationFrame(()=>(upload?uploadFocus:reviewFocus).current?.focus());
    window.history.pushState({...window.history.state,bujhiAccount:draft?.reportId,bujhiDocumentStage:next,bujhiUpload:upload},"",window.location.href);
  }
  useEffect(()=>{
    if(!draft)return;
    const pathname=window.location.pathname;
    window.history.pushState({...window.history.state,bujhiAccount:draft.reportId,bujhiDocumentStage:"verify",bujhiUpload:false},"",window.location.href);
    const back=(event:PopStateEvent)=>{if(window.location.pathname!==pathname)return;if(event.state?.bujhiAccount===draft.reportId){setDocumentStage(event.state.bujhiDocumentStage==="understand"?"understand":"verify");setShowUpload(Boolean(event.state.bujhiUpload));}else setShowUpload(true);};
    window.addEventListener("popstate",back);return()=>window.removeEventListener("popstate",back);
  },[draft]);
  useEffect(()=>{
    if(!draft||saved||reviewedText===(draft.report.reviewText??draft.report.rawText??"")&&!explanationFields.some(field=>field.correctionHistory?.length))return;
    const protect=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",protect);return()=>window.removeEventListener("beforeunload",protect);
  },[draft,saved,reviewedText,explanationFields]);
  async function openSavedSample() {
    if (!sampleDraft) return;
    try {
      const response = await fetch("/bujhi/synthetic-supported.png");
      if (!response.ok) throw new Error("Sample unavailable");
      const file = new File([await response.blob()], "synthetic-supported.png", { type: "image/png" });
      const sourceFileId = await fileSha256(file);
      openReview({ id: sourceFileId, name: sampleDraft.label, status: "needs_review", observedAt: sampleDraft.observedOn,
        source: "self_reported", inputMethod: "manual", sourceFileId,
        fields: [{ id: "sample-hb", label: "Hemoglobin", value: sampleDraft.value, rawValue: "",
          unit: sampleDraft.unit, destination: "mother", reviewStatus: "pending" }] }, file);
      setValue(sampleDraft.value); setUnit(sampleDraft.unit); setDate(sampleDraft.observedOn);
    } catch {
      setFeedback(t({ en: "The sample could not be opened. Try again.", bn: "নমুনাটি খোলা যায়নি। আবার চেষ্টা করুন।" }));
    }
  }

  // Manual input keeps rawValue empty so it is never recorded as an OCR read.
  async function openManual(file: File) {
    const sourceFileId = await fileSha256(file);
    openReview(
      {
        id: `manual-${sourceFileId}`,
        name: "Manual hemoglobin entry",
        status: "needs_review",
        source: "self_reported",
        observedAt: "",
        sourceFileId,
        inputMethod: "manual",
        fields: [
          {
            id: "manual-hemoglobin",
            label: "Hemoglobin",
            value: "",
            unit: /\.pdf$/i.test(file.name) ? "" : "g/dL",
            rawValue: "",
            destination: "",
            reviewStatus: "pending",
            parsingReliability: "unrecognized",
          },
        ],
      },
      file,
    );
  }

  async function openPdf(file: File) {
    setOpeningPdf(true);
    setFeedback("");
    try {
      if (!await validReportPdf(file)) {
        setFeedback(t({ en: "Choose a valid PDF of 5 MiB or less.", bn: "৫ MiB বা তার কম আকারের সঠিক PDF বাছুন।" }));
        return;
      }
      await openManual(file);
    } catch {
      setFeedback(t({ en: "This PDF could not be opened. Choose it again or try another file.", bn: "PDF খোলা যায়নি। আবার বাছুন বা অন্য ফাইল দিন।" }));
    } finally {
      setOpeningPdf(false);
    }
  }

  function updateExplanation(id:string,patch:Partial<ExtractedReportField>){
    setTextChecked(false);setConfirmed(false);
    setExplanationFields(current=>current.map(field=>field.id===id?{...field,...patch,reviewStatus:"pending",correctionHistory:[...(field.correctionHistory??[]),...Object.entries(patch).map(([property,next])=>({property,before:String(field[property as keyof ExtractedReportField]??""),after:String(next??""),at:new Date().toISOString()}))]}:field));
    if(id===fieldId){if(patch.value!==undefined)setValue(patch.value);if(patch.unit!==undefined)setUnit(patch.unit);snapshot.current=undefined;reviewId.current=undefined;}
  }
  function checkExplanation(field:ExtractedReportField){
    const issues=explanationIssues(field);if(issues.length){setFeedback(issues.join(" "));return;}
    setExplanationFields(current=>current.map(item=>item.id===field.id?{...item,reviewStatus:"verified"}:item));
    if(field.id===fieldId){setValue(field.value);setUnit(field.unit);setConfirmed(false);}
  }
  function openReview(report: ExtractedReport, file?: File) {
    if (!file) return;
    setValidationAttempted(false);
    setShowUpload(false);setSourceLocation(undefined);
    setExplanationFields(reportObservations(report).map(field=>({...field,reviewStatus:"pending"})));
    setReviewedText(report.reviewText ?? report.rawText ?? ""); setTextChecked(false);setDocumentStage("verify");
    const supported = report.fields.filter((field) =>
      isHemoglobinLabel(field.label),
    );

    setReviewStage("check");
    setDraft({ report, source: file, reportId: crypto.randomUUID() });

    // Prefer the readable hemoglobin row over an unreadable duplicate, and
    // prefill the save form from it (corrections sync via updateExplanation).
    const chosen = supported.find((field) => field.parsingReliability === "recognized" && field.value.trim())
      ?? (supported.length === 1 ? supported[0] : undefined);
    setFieldId(chosen?.id ?? "");
    setValue(chosen?.parsingReliability === "recognized" ? chosen.value : "");
    setUnit(chosen?.unit ?? "");
    const printedDate = [report.observedAt, ...(report.rawText ?? "").match(/\b20\d{2}-\d{2}-\d{2}\b/g) ?? []]
      .find((candidate) => candidate && validDate(candidate) && candidate <= dhakaToday());
    setDate(printedDate ?? "");
    setConfirmed(false);
    setFeedback("");
    setSaved(false);
    setLocked(false);
    setRejected(false);
    snapshot.current = undefined;
    reviewId.current = undefined;
    requestAnimationFrame(() => reviewFocus.current?.focus());
  }

  const supported = draft?.report.fields.filter(original=>accountSaveEligible(original,explanationFields.find(reviewed=>reviewed.id===original.id)))??[];
  const field:ExtractedReportField|undefined=supported.find(item=>item.id===fieldId);
  const pdfSource=draft&&/\.pdf$/i.test(draft.source.name);

  async function save() {
    if (!savingAvailable || pending.current || !draft || !field || saved) return;
    if (!snapshot.current) {

      if (
        !pregnancyId ||
        !confirmed ||
        !validDate(date) ||
        date >
          new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Dhaka",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date()) ||
        !/^[0-9]{1,3}(\.[0-9]{1,2})?$/.test(value) ||
        unit.trim() !== "g/dL" ||
        !draft.report.sourceFileId
      ) {
        setFeedback(
          t({ en: "Check the pregnancy, printed value, g/dL unit and date, then confirm your review.", bn: "গর্ভকাল, ছাপানো মান, g/dL একক ও তারিখ দেখে নিন, তারপর আপনার যাচাই নিশ্চিত করুন।" }),
        );
        requestAnimationFrame(() => feedbackFocus.current?.focus());

        return;
      }
      snapshot.current = JSON.stringify({

        reportId: draft.reportId,
        pregnancyId,
        sourceSha256: draft.report.sourceFileId,
        rawLabel: field.label,
        rawValue: field.rawValue ?? field.value,
        rawUnit: field.unit,
        reviewedValue: value,
        reviewedUnit: "g/dL",
        observedOn: date,
        fieldId: crypto.randomUUID(),
        decision: "verified",
      });
      setLocked(true);
    }

    pending.current = true; setSaving(true); setFeedback(t({ bn: "সংরক্ষণ করা হচ্ছে…", en: "Saving reviewed measurement…" }));

    try {
      const post = (url: string, body: unknown) => fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const review = JSON.parse(snapshot.current ?? "{}") as { fieldId: string };
      // Stage 1: the server records the mother's explicit verification. Stage 2 commits only what the server approved.
      if (!reviewId.current) {
        const response = await post("/api/reports/reviews", review);
        const data = (await response.json().catch(() => ({}))) as { reviewId?: string; code?: string };
        if (!response.ok || !data.reviewId) {
          if (response.status === 400 || response.status === 409) {
            if (response.status === 400) { snapshot.current = undefined; setLocked(false); }
            setFeedback(response.status === 409
              ? t({ en: "This report field already has a different saved review decision, so it cannot be changed. Nothing new was saved. Choose another image to start again.", bn: "এই রিপোর্টের ঘরে আগে থেকেই ভিন্ন একটি যাচাইয়ের সিদ্ধান্ত সংরক্ষিত আছে, তাই বদলানো যায় না। নতুন কিছু সংরক্ষণ হয়নি। আবার শুরু করতে অন্য ছবি বেছে নিন।" })
              : t({ en: "Your review was not recorded. Check the value, unit and date, then try again.", bn: "আপনার যাচাই নথিভুক্ত হয়নি। মান, একক ও তারিখ দেখে আবার চেষ্টা করুন।" }));
          } else if (response.status === 401 || response.status === 403) {
            setFeedback(t({ en: "Your review was not recorded and nothing was saved. Sign in as the account owner and try again.", bn: "আপনার যাচাই নথিভুক্ত হয়নি এবং কিছুই সংরক্ষণ হয়নি। অ্যাকাউন্টের মালিক হিসেবে সাইন ইন করে আবার চেষ্টা করুন।" }));
          } else setFeedback(t({ en: "Your review could not be recorded. Nothing was saved. Retry to try the same review again.", bn: "আপনার যাচাই নথিভুক্ত করা যায়নি। কিছুই সংরক্ষণ হয়নি। একই যাচাই আবার চেষ্টা করুন।" }));
          return;
        }
        reviewId.current = data.reviewId;
      }
      const response = await post("/api/reports/commit", { reviewId: reviewId.current, fieldId: review.fieldId, confirmSave: true });
      const receipt = response.ok ? await response.json().catch(() => null) : null;
      if (receipt?.saved === true && typeof receipt.observationId === "string" && receipt.observationId) {
        setSaved(true);
        setFeedback(
          t({ en: "Saved to your account (not only this device). This measurement was reviewed by you, not a clinician. Open Jibonrekha to see it.", bn: "আপনার অ্যাকাউন্টে সংরক্ষিত হয়েছে (শুধু এই ডিভাইসে নয়)। এই মাপ আপনি নিজে যাচাই করেছেন, কোনো চিকিৎসক নন। দেখতে জীবনরেখা খুলুন।" }),
        );
      } else if (response.status === 400) {
        setFeedback(t({ en: "Your review is recorded, but this field cannot be saved to the account. Only hemoglobin in g/dL can be saved. Nothing was saved.", bn: "আপনার যাচাই নথিভুক্ত হয়েছে, কিন্তু এই ঘর অ্যাকাউন্টে সংরক্ষণ করা যায় না। শুধু g/dL এককে হিমোগ্লোবিন সংরক্ষণ করা যায়। কিছুই সংরক্ষণ হয়নি।" }));
      } else {
        setFeedback(
          t({ en: "Your review is recorded, but the account save could not be confirmed. Retry to check the same save.", bn: "আপনার যাচাই নথিভুক্ত হয়েছে, কিন্তু অ্যাকাউন্টে সংরক্ষণ নিশ্চিত হয়নি। একই সংরক্ষণ আবার চেষ্টা করুন।" }),
        );
      }
    } catch {
      setFeedback(
        t({ en: "Save could not be confirmed. Check your connection and retry the same save.", bn: "সংরক্ষণ নিশ্চিত হয়নি। সংযোগ দেখে একই সংরক্ষণ আবার চেষ্টা করুন।" }),
      );
    } finally {
      pending.current = false;
      setSaving(false);
      requestAnimationFrame(() => feedbackFocus.current?.focus());
    }
  }

  // Records "rejected" on the server so the value can never be committed later. Nothing is saved to health records.
  async function reject() {
    if (pending.current || !draft || !field || !pregnancyId || !draft.report.sourceFileId) {
      setFeedback(t({ en: "Choose the pregnancy record first, then you can record that you do not want to save this value.", bn: "আগে গর্ভকাল বেছে নিন, তারপর এই মান সংরক্ষণ করতে চান না বলে নথিভুক্ত করতে পারবেন।" }));
      return;
    }
    pending.current = true; setSaving(true);
    try {
      const response = await fetch("/api/reports/reviews", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        reportId: draft.reportId, pregnancyId, fieldId: crypto.randomUUID(), sourceSha256: draft.report.sourceFileId,
        rawLabel: field.label, rawValue: field.rawValue ?? field.value, rawUnit: field.unit,
        reviewedValue: value, reviewedUnit: unit, observedOn: date || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date()), decision: "rejected" }) });
      if (response.ok) { setLocked(true); setSaved(true); setRejected(true); setFeedback(t({ en: "Recorded as not saved. This value will not be added to your account or Jibonrekha.", bn: "সংরক্ষণ হবে না বলে নথিভুক্ত হয়েছে। এই মান আপনার অ্যাকাউন্টে বা জীবনরেখায় যোগ হবে না।" })); }
      else setFeedback(t({ en: "Your decision could not be recorded. Nothing was saved. You can try again.", bn: "আপনার সিদ্ধান্ত নথিভুক্ত করা যায়নি। কিছুই সংরক্ষণ হয়নি। আবার চেষ্টা করতে পারেন।" }));
    } catch { setFeedback(t({ en: "Your decision could not be recorded. Check your connection. Nothing was saved.", bn: "আপনার সিদ্ধান্ত নথিভুক্ত করা যায়নি। সংযোগ দেখুন। কিছুই সংরক্ষণ হয়নি।" })); }
    finally { pending.current = false; setSaving(false); requestAnimationFrame(() => feedbackFocus.current?.focus()); }
  }

  const control =
    "min-h-12 w-full rounded-field border border-pro-control-border bg-pro-bg px-3 text-pro-text focus-visible:outline-3 focus-visible:outline-pro-focus";

  return (
    <div data-review-stage={saved ? "done" : reviewStage} data-document-stage={documentStage} className={workspace.account+" account-report grid w-full min-w-0 gap-6 py-6 text-pro-text [overflow-wrap:anywhere]"}>
      <header className="grid gap-5 border-b border-pro-border pb-6">
        <div className={documentStage === "understand" ? "hidden" : "grid gap-2"}>
          <h2 ref={uploadFocus} tabIndex={-1} className="text-2xl font-semibold sm:text-3xl">
            {t({ en: "Check your medical report", bn: "রিপোর্ট যাচাই" })}
          </h2>
          <p className="max-w-[65ch] text-pro-muted">
            {t({ en: "You don't need to know medical words. We guide you through each step, and nothing is saved unless you choose to save it.", bn: "চিকিৎসার শব্দ জানা লাগবে না। প্রতিটি ধাপে আমরা পথ দেখাব, আর আপনি না চাইলে কিছুই সংরক্ষণ হবে না।" })}
          </p>
        </div>
        <ReportSteps current={documentStage==="understand"?3:rejected ? 2 : saved || summaryStage === "saved" ? 4 : reviewStage === "save" ? 3 : draft || summaryStage === "read" ? 2 : summaryStage === "reading" ? 1 : 0} />

      </header>
      {!draft && sampleDraft && <button className="pro-btn pro-btn-secondary" onClick={() => void openSavedSample()}>{t({ en: "Review my saved fictional sample", bn: "অ্যাকাউন্টে রাখা কৃত্রিম নমুনা যাচাই করুন" })}</button>}
      {!draft && feedback && <p role="alert">{feedback}</p>}
      {!draft && summaryStage === "start" && <label className="grid gap-2 font-semibold">
        {t({ en: "Open a PDF to enter a value by hand", bn: "মান নিজে লিখতে PDF খুলুন" })}
        <input type="file" accept=".pdf,application/pdf" className={control} disabled={openingPdf} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void openPdf(file);
        }} />
        {openingPdf && <span role="status">{t({ en: "Opening PDF…", bn: "PDF খোলা হচ্ছে…" })}</span>}
      </label>}
      {draft&&(showUpload||documentStage==="understand")&&<button type="button" className="min-h-12 justify-self-start rounded-control border border-pro-control-border px-4" onClick={()=>documentStage==="understand"?goDocument("verify"):goDocument(documentStage,false)}>{documentStage==="understand"?t({en:"Back to verify",bn:"যাচাইয়ে ফিরুন"}):t({en:"Resume verification",bn:"যাচাইয়ে ফিরুন"})}</button>}
      <div hidden={Boolean(draft)&&!showUpload}><ImageMedicalEntry reference active={!draft||showUpload} onDraft={openReview} onManualFile={openManual} showProgress={false} onStage={(stage) => { setSummaryStage(stage); if (stage === "reading") setFeedback(""); }} renderSave={(rawText) => <SaveReportSummary rawText={rawText} pregnancies={pregnancies} onSaved={() => setSummaryStage("saved")} />} /></div>
      {draft && !showUpload && (
        <section
          className={workspace.workspace}
          aria-labelledby={documentStage==="understand"?undefined:"account-report-heading"}
          aria-label={documentStage==="understand"?t({en:"Report explanation workspace",bn:"রিপোর্টের ব্যাখ্যা"}):undefined}
        >
          <div className={documentStage === "understand" ? "hidden" : "grid gap-2 lg:col-span-2"}>
          <h3
            id="account-report-heading"
            ref={reviewFocus}
            tabIndex={-1}
            className="text-2xl font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus"
          >
            {saved && !rejected ? t({ en: "Saved", bn: "সংরক্ষিত হয়েছে" }) : reviewStage === "save" ? t({en:"Keep this in your account?",bn:"অ্যাকাউন্টে রাখবেন?"}) : draft.report.inputMethod === "manual" ? t({ en: "Type the value from your report", bn: "রিপোর্ট দেখে মানটি লিখুন" }) : t({ en: "Check what was read", bn: "কাগজের সঙ্গে মিলিয়ে নিন" })}
          </h3>
          {!saved && <p className="max-w-[70ch] text-pro-muted">
            {t({ en: "Compare the results with the original. Correct a value if needed, and check uncertain items separately.", bn: "মূল রিপোর্টের সঙ্গে ফল মিলিয়ে নিন। প্রয়োজনে মান সংশোধন করুন; অনিশ্চিত ফল আলাদা করে যাচাই করুন।" })}
          </p>}
          </div>
          <div hidden={reviewStage === "save" || saved} id="account-source" tabIndex={-1} className={workspace.source+" report-source grid min-w-0 gap-4"}>
          {draft.report.inputMethod === "manual" && <p className="rounded-field border border-pro-warning bg-pro-warning-soft p-4">{t({ en: "This value was entered manually. Compare it with the source image before confirming.", bn: "মানটি হাতে দেওয়া হয়েছে। নিশ্চিত করার আগে মূল ছবির সঙ্গে মিলিয়ে নিন।" })}</p>}
          <SourcePreview language={language} reference onReturn={sourceReturn?()=>document.getElementById(sourceReturn)?.focus():undefined} source={draft.source} location={sourceLocation} fields={explanationFields} expanded />
          </div>
          {draft.report.rawText && <div className="report-fields grid min-w-0 gap-4 rounded-card border border-pro-border bg-pro-elevated p-4 sm:p-6">
            {documentStage==="verify"?<>
              {explanationFields.length>0?<ExtractedResultsReview fields={explanationFields} language={language} onUpdate={updateExplanation} onSource={field=>{setSourceLocation(field.sourceLocation?{...field.sourceLocation,box:field.sourceLocation.box?{...field.sourceLocation.box}:undefined}:undefined);setSourceReturn("source-"+field.id);document.getElementById("account-source")?.focus();}} onVerify={checkExplanation} onExclude={field=>setExplanationFields(current=>current.map(item=>item.id===field.id?{...item,reviewStatus:item.reviewStatus==="rejected"?"pending":"rejected"}:item))} />:<DocumentTextReview compact text={reviewedText} checked={textChecked} onChange={text=>{setReviewedText(text);setTextChecked(false);setExplanationFields(current=>applyReviewedText(current,text));}} onChecked={setTextChecked} evidence={draft.report.ocrEvidence} language={language} />}
              {explanationFields.length>0&&<DocumentTextReview compact omitLabels={explanationFields.map(field=>field.label)} text={reviewedText} checked={textChecked} onChange={text=>{setReviewedText(text);setTextChecked(false);setExplanationFields(current=>applyReviewedText(current,text));}} onChecked={setTextChecked} evidence={draft.report.ocrEvidence} language={language}/>}
              <label className="flex min-h-12 gap-3"><input type="checkbox" checked={textChecked} onChange={event=>{setTextChecked(event.target.checked);setExplanationFields(current=>current.map(field=>canConfirmTogether(field,current)?{...field,reviewStatus:event.target.checked?"verified":"pending"}:field));}}/>{t({en:"I checked the readable results against the original. Uncertain items remain for individual review.",bn:"মূল রিপোর্টের সঙ্গে পড়া যায় এমন ফল মিলিয়েছি। অনিশ্চিত ফল আলাদাভাবে যাচাই বাকি থাকবে।"})}</label>
              <details><summary className="min-h-12 cursor-pointer">{t({en:"Advanced controls",bn:"উন্নত নিয়ন্ত্রণ"})}</summary><p>{t({en:"Original OCR diagnostics may contain broken words and administrative details. They are not findings.",bn:"মূল OCR-এ ভাঙা শব্দ বা প্রশাসনিক তথ্য থাকতে পারে। এগুলো ফল নয়।"})}</p><pre className="whitespace-pre-wrap">{draft.report.rawText}</pre><DocumentTextReview editingOnly text={reviewedText} checked={textChecked} onChange={text=>{setReviewedText(text);setTextChecked(false);setExplanationFields(current=>applyReviewedText(current,text));}} onChecked={setTextChecked} evidence={draft.report.ocrEvidence} language={language} /></details>
              <div className={workspace.navigation}><button type="button" className="min-h-12 rounded-control border border-pro-control-border px-4" onClick={()=>goDocument("verify",true)}>{t({en:"Back to upload",bn:"আপলোডে ফিরুন"})}</button>              <button type="button" className={workspace.primaryAction} disabled={!explanationFields.some(field=>field.reviewStatus==="verified"&&explanationIssues(field).length===0)} onClick={()=>goDocument("understand")}>{t({en:"Understand report",bn:"রিপোর্ট বুঝুন"})}</button></div>
            </>:<><ReportUnderstanding fields={explanationRows(explanationFields)} documentText={textChecked?reviewedText:undefined} originalDocumentText={draft.report.reviewText??draft.report.rawText} documentEvidence={draft.report.ocrEvidence} language={language} /></>}
          </div>}
          <details open={!draft.report.rawText||undefined} hidden={!savingAvailable||Boolean(draft.report.rawText)&&(documentStage!=="understand"||!supported.length)} className="report-fields grid min-w-0 gap-5 lg:col-span-2 rounded-card border border-pro-border bg-pro-elevated p-4 sm:p-6"><summary className="min-h-12 cursor-pointer font-semibold">{t({en:"Save supported hemoglobin (optional)",bn:"হিমোগ্লোবিন সংরক্ষণ (ঐচ্ছিক)"})}</summary>
          {!(saved && !rejected) && <p className="border-b border-pro-border pb-4 font-semibold text-pro-primary">{t({ en: "Your review · nothing saves until you confirm", bn: "আপনার যাচাই · নিশ্চিত না করা পর্যন্ত সংরক্ষণ হবে না" })}</p>}
          {saved && !rejected && <div className="grid gap-4 rounded-card border-2 border-pro-success bg-pro-success-soft p-5">
            <p className="flex items-center gap-3 text-xl font-semibold"><CircleCheckBig aria-hidden="true" className="size-7 shrink-0 text-pro-success" />{t({ en: "Saved to your pregnancy record", bn: "আপনার গর্ভকালের রেকর্ডে সংরক্ষিত হয়েছে" })}</p>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div><dt className="text-sm text-pro-muted">{t({ en: "Hemoglobin", bn: "হিমোগ্লোবিন" })}</dt><dd className="text-lg font-semibold tabular-nums">{value} {unit}</dd></div>
              <div><dt className="text-sm text-pro-muted">{t({ en: "Test date", bn: "পরীক্ষার তারিখ" })}</dt><dd className="text-lg font-semibold tabular-nums">{date}</dd></div>
            </dl>
            <p className="text-pro-muted">{t({ en: "You checked this value yourself. A doctor has not reviewed it.", bn: "এই মান আপনি নিজে মিলিয়েছেন। কোনো চিকিৎসক এটি পর্যালোচনা করেননি।" })}</p>
            <Link href="/app/jibonrekha" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-pro-primary px-5 py-3 font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus sm:w-fit">{t({ en: "See it in Jibonrekha", bn: "জীবনরেখায় দেখুন" })}<ArrowRight aria-hidden="true" className="size-4" /></Link>
          </div>}
          {saved && !rejected ? null : !supported.length ? (
            <p role="status">
              {t({ en: "No supported hemoglobin field found. Nothing can be saved to the account.", bn: "সমর্থিত কোনো হিমোগ্লোবিনের ঘর পাওয়া যায়নি। অ্যাকাউন্টে কিছু সংরক্ষণ করা যাবে না।" })}
            </p>
          ) : (
            <>
              {supported.length > 1 && (
                <label className="grid gap-2">

                  {t({ en: "Hemoglobin field to review", bn: "যে হিমোগ্লোবিনের মান যাচাই করবেন" })}

                  <select
                    className={control}
                    value={fieldId}
                    disabled={locked || saved}
                    onChange={(event) => {
                      const selected = supported.find(
                        (item) => item.id === event.target.value,
                      );
                      setFieldId(event.target.value);
                      setValue(
                        selected?.parsingReliability === "recognized"
                          ? selected.value
                          : "",
                      );
                      setUnit(selected?.unit ?? "");
                      setConfirmed(false);
                    }}
                  >

                    <option value="">{t({ en: "Choose a field", bn: "একটি মান বেছে নিন" })}</option>

                    {supported.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label} · {item.value} {item.unit}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {field && (
                <>
                  <div hidden={reviewStage !== "check"} className="check-fields grid gap-4">
                  {field.parsingReliability !== "recognized" && (
                    <p className="font-semibold">
                      {draft.report.inputMethod === "manual" ? t({ en: "Enter the hemoglobin value printed on this image.", bn: "এই ছবিতে ছাপানো হিমোগ্লোবিনের মান লিখুন।" }) : t({ en: "The extracted digits are unclear. Enter the printed value from the image.", bn: "পড়া সংখ্যাগুলো অস্পষ্ট। ছবি থেকে ছাপানো মানটি লিখুন।" })}
                    </p>
                  )}
                  <p className="rounded-field bg-pro-surface p-3">
                    {field.rawValue ? t({ en: `Read from your photo: “${field.rawValue} ${field.unit}”. If it is different on paper, correct it below.`, bn: `আপনার ছবি থেকে পড়া: “${field.rawValue} ${field.unit}”। কাগজে অন্যরকম লেখা থাকলে নিচে ঠিক করে দিন।` }) : t({ en: "Nothing was read from the photo for this value. Type it from your report.", bn: "এই মানের জন্য ছবি থেকে কিছু পড়া যায়নি। রিপোর্ট দেখে লিখুন।" })}
                  </p>
                  <ReadAloudButton sensitive language={language === "bn" ? "bn" : "en"} label={t({ en: "Read this value aloud", bn: "এই মান পড়ে শোনান" })} text={t({
                    en: `Hemoglobin, as you have entered it: ${value || "not entered yet"} ${unit}. Original text read from the image: ${field.rawValue || "nothing"}. Check it against the printed report before you save.`,
                    bn: `হিমোগ্লোবিন, আপনার লেখা মান: ${value || "এখনো লেখা হয়নি"} ${unit}। ছবি থেকে পড়া মূল লেখা: ${field.rawValue || "কিছু নেই"}। সংরক্ষণের আগে ছাপানো রিপোর্টের সঙ্গে মিলিয়ে নিন।` })} />

                  <Part letter={t({ en: "A", bn: "ক" })} title={t({ en: "Hemoglobin value and unit", bn: "হিমোগ্লোবিনের মান ও একক" })} hint={t({ en: "Copy the number and unit (for example g/dL) exactly as printed.", bn: "ছাপা সংখ্যা ও একক (যেমন g/dL) হুবহু লিখুন।" })} />
                  <label className="grid gap-2 font-semibold">

                    {t({ en: "Hemoglobin value from report", bn: "রিপোর্টে লেখা হিমোগ্লোবিনের মান" })}

                    <input
                      className={control}
                      value={value}
                      aria-invalid={invalidValue || undefined}
                      aria-describedby={invalidValue ? "account-report-feedback" : undefined}
                      disabled={locked || saved}
                      onChange={(event) => {
                        setValue(event.target.value);
                        setConfirmed(false);
                      }}
                      inputMode="decimal"
                    />
                  </label>
                  <details className="sm:col-span-2"><summary className="tool">{t({en:"Voice entry",bn:"মুখে বলুন"})}</summary>
                    <VoiceDictationButton language={language === "bn" ? "bn" : "en"} value={value} maxLength={32} onChange={next => { setValue(next); setConfirmed(false); }} />
                    <p className="mt-1 text-sm text-pro-muted">{t({ en: "Voice input is an unverified draft. Check the printed report and confirm the value and unit before saving.", bn: "কণ্ঠে লেখা তথ্য যাচাইহীন খসড়া। সংরক্ষণের আগে ছাপানো রিপোর্টের সঙ্গে মান ও একক মিলিয়ে নিশ্চিত করুন।" })}</p>
                  </details>
                  <label className="grid gap-2 font-semibold">

                    {t({ en: "Printed unit", bn: "রিপোর্টে লেখা একক" })}

                    <input
                      className={control}
                      value={unit}
                      aria-invalid={invalidUnit || undefined}
                      aria-describedby={invalidUnit ? "account-report-feedback" : undefined}
                      disabled={locked || saved}
                      onChange={(event) => {
                        setUnit(event.target.value);
                        setConfirmed(false);
                      }}
                    />
                  </label>
                  <Part letter={t({ en: "B", bn: "খ" })} title={t({ en: "Date of the test", bn: "পরীক্ষার তারিখ" })} hint={t({ en: "The date printed on the report, not today's date.", bn: "রিপোর্টে ছাপা তারিখ, আজকের তারিখ নয়।" })} />
                  {language === "bn" ? <fieldset className="sm:col-span-2" disabled={locked || saved}><DateField name="observedOn" label="তথ্যের তারিখ" value={date} max={dhakaToday()} invalid={invalidDate} describedBy={invalidDate ? "account-report-feedback" : "account-report-date-hint"} onChange={(next) => { setDate(next); setConfirmed(false); }} /></fieldset> : <label className="grid gap-2 font-semibold sm:col-span-2">

                    {t({ en: "Observation date", bn: "তথ্যের তারিখ" })}

                    <input
                      className={control}
                      type="date"
                      value={date}
                      disabled={locked || saved}
                      aria-invalid={invalidDate || undefined}
                      aria-describedby={invalidDate ? "account-report-date-hint account-report-feedback" : "account-report-date-hint"}
                      onChange={(event) => {
                        setDate(event.target.value);
                        setConfirmed(false);
                      }}
                    />
                  </label>}
                  <p id="account-report-date-hint" className="-mt-2 text-pro-muted sm:col-span-2">

                    {t({ en: "If you can’t verify the date, leave this review unsaved.", bn: "তারিখ মিলিয়ে দেখতে না পারলে এই তথ্য সংরক্ষণ করবেন না।" })}
                  </p>
                  <button type="button" className="btn s" onClick={() => { setFeedback(""); setReviewStage("save"); requestAnimationFrame(() => reviewFocus.current?.focus()); }}>{t({en:"Do not save this value",bn:"রাখব না"})}</button>
                  <button type="button" className="btn p lg" onClick={() => {
                    setValidationAttempted(true);
                    if (!validDate(date) || date > dhakaToday() || !/^[0-9]{1,3}(\.[0-9]{1,2})?$/.test(value) || unit.trim() !== "g/dL") { setFeedback(t({en:"Check the printed value, g/dL unit and test date.",bn:"ছাপা মান, g/dL একক ও তারিখ মিলিয়ে নিন।"})); requestAnimationFrame(() => document.querySelector<HTMLElement>('.account-report [aria-invalid="true"]')?.focus()); return; }
                    setFeedback(""); setReviewStage("save"); requestAnimationFrame(() => reviewFocus.current?.focus());
                  }}>{t({en:"Continue to save",bn:"মিলেছে, পরের ধাপ"})}<ArrowRight /></button>
                  </div>
                  <div hidden={reviewStage !== "save"} className="save-fields grid gap-4">
                  <div className="keepcard"><span className="small muted">{t({en:"What will be saved",bn:"যা রাখা হবে"})}</span><div className="keepval"><b>{value}</b><span>{unit} · {t({en:"Hemoglobin",bn:"হিমোগ্লোবিন"})}</span></div><div className="prov"><span className="tag">{date}</span><span className="tag hl">{draft.report.inputMethod === "manual" ? t({en:"Typed by you",bn:"নিজে লেখা"}) : t({en:"Read from photo",bn:"ছবি থেকে পড়া"})}</span><span className="tag ok">{t({en:"Reviewed by you",bn:"আপনি মিলিয়েছেন"})}</span></div></div>
                  <Part letter={t({ en: "C", bn: "গ" })} title={t({ en: "Where to keep it", bn: "কোথায় রাখবেন" })} hint={t({ en: "Choose the pregnancy this report belongs to.", bn: "রিপোর্টটি কোন গর্ভকালের, তা বেছে নিন।" })} />
                  <label className="grid gap-2 font-semibold sm:col-span-2">
                    {t({ en: "Pregnancy record", bn: "গর্ভকালের রেকর্ড" })}

                    <select
                      className={control}
                      value={pregnancyId}
                      disabled={locked || saved}
                      onChange={(event) => {
                        setPregnancyId(event.target.value);
                        setConfirmed(false);
                      }}
                    >

                      <option value="">{t({ en: "Choose a record", bn: "একটি রেকর্ড বেছে নিন" })}</option>

                      {pregnancies.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Part letter={t({ en: "D", bn: "ঘ" })} title={t({ en: "Confirm and save", bn: "নিশ্চিত করে সংরক্ষণ করুন" })} hint={t({ en: "Tick only if everything above matches your paper report.", bn: "ওপরের সব কাগজের রিপোর্টের সঙ্গে মিললে তবেই টিক দিন।" })} />
                  <label className="flex min-h-12 items-start gap-3 rounded-field bg-pro-surface p-3">
                    <input
                      className="mt-1 size-5 shrink-0"
                      type="checkbox"
                      checked={confirmed}
                      disabled={locked || saved}
                      onChange={(event) => setConfirmed(event.target.checked)}
                    />

                    {t({ en: "I checked the value I entered, its unit and the date against the report and chose the correct pregnancy record.", bn: "রিপোর্টের সঙ্গে মান, একক ও তারিখ মিলিয়েছি এবং সঠিক গর্ভকালের রেকর্ড বেছে নিয়েছি।" })}

                  </label>
                  {!saved && !locked && (
                    <button type="button" disabled={saving} onClick={() => void reject()} className="min-h-12 text-left text-pro-primary underline disabled:opacity-60">
                      {t({ en: "Do not save this value (record that I rejected it)", bn: "এই মান সংরক্ষণ করব না (আমি বাতিল করেছি বলে নথিভুক্ত করুন)" })}
                    </button>
                  )}
                  {!saved && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void save()}
                      className="min-h-12 rounded-control bg-pro-primary px-4 py-3 font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:opacity-60"
                    >
                      {saving
                        ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" })
                        : locked

                          ? t({ en: "Retry account save", bn: "আবার সংরক্ষণ চেষ্টা করুন" })

                          : t({ en: "Save reviewed hemoglobin", bn: "যাচাই করা হিমোগ্লোবিন সংরক্ষণ করুন" })}
                    </button>
                  )}
                  <button type="button" className="btn g" disabled={saving || locked} onClick={() => setReviewStage("check")}>{t({en:"Return to values",bn:"মানে ফিরে যান"})}</button>
                  </div>
                </>
              )}
            </>
          )}
          <p id="account-report-feedback" ref={feedbackFocus} tabIndex={-1} role="status" aria-atomic="true" className={`${feedback ? "rounded-field border p-4 " + (saved ? "border-pro-success bg-pro-success-soft" : "border-pro-info bg-pro-info-soft") : ""} focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus`}>
            {feedback}
          </p>
          {saved && !rejected && <Link href="/app/bujhi/library" className="inline-flex min-h-12 items-center text-pro-primary underline">
            {t({ en: "Saved in your library — open My reports and measurements", bn: "আপনার লাইব্রেরিতে সংরক্ষিত — আমার রিপোর্ট ও মাপ খুলুন" })}
          </Link>}
          <Link href={`/ask?q=${encodeURIComponent(educationTopics.ironFolate.en)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center text-pro-primary underline">
            {t({ en: "Read general education about iron and folic acid (opens a new tab)", bn: "আয়রন ও ফলিক অ্যাসিড নিয়ে সাধারণ শিক্ষামূলক তথ্য পড়ুন (নতুন ট্যাবে খুলবে)" })}
          </Link>
          <div className="flex flex-wrap gap-x-5">
            <button
              type="button"
              disabled={saving}
              className="min-h-12 text-pro-primary underline disabled:opacity-60"
              onClick={() => {
                setDraft(undefined);
                setSaved(false); setRejected(false); setConfirmed(false); setReviewStage("check"); setSummaryStage("start");
                requestAnimationFrame(() => uploadFocus.current?.focus());
              }}
            >
              <RotateCcw aria-hidden="true" className="mr-2 inline size-4" />{saved || pdfSource ? t({ en: "Check another report", bn: "আরেকটি রিপোর্ট যাচাই করুন" }) : t({ en: "Start again with another photo", bn: "অন্য ছবি দিয়ে আবার শুরু করুন" })}
            </button>
            
          </div>
          </details>
        </section>
      )}
    </div>
  );

}
