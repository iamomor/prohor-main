"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Download, Info, Keyboard, Lightbulb, RotateCcw, ShieldCheck, SearchX, X } from "lucide-react";

import { useLanguage } from "@/i18n/use-language";
import { ReportUpload } from "./ReportUpload";
import { DocumentCapture } from "./DocumentCapture";
import { ReportOverviewCard } from "./ReportOverviewCard";
import { recognizeReportImage } from "./ocr-service";
import { WorkflowProgress } from "./WorkflowProgress";
import type { ExtractedReport } from "./types";

import { understandDocument } from "./document-understanding";
import processing from "./report-processing.module.css";
type Copy = { en: string; bn: string };
const focus = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus";

export function ImageMedicalEntry({ onDraft, active = true, onManual, onManualFile, showProgress = true, renderSave, onStage, reference = false }: { reference?: boolean; renderSave?: (rawText: string) => ReactNode; onStage?: (stage: "reading" | "read" | "start") => void; showProgress?: boolean; active?: boolean; onDraft: (report: ExtractedReport, source?: File) => void; onManual?: () => void; onManualFile?: (file: File) => void }) {
  const { t, language } = useLanguage();
  const [fallbackFile, setFallbackFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Copy | null>(null), [error, setError] = useState<Copy | null>(null);
  const [readText, setReadText] = useState(""), [nothingRead, setNothingRead] = useState(false), [uploadKey, setUploadKey] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const lastScan=useRef<{file:File;processed:File}|undefined>(undefined);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const processingHeading=useRef<HTMLHeadingElement>(null);
  const watchdog=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>{if(busy)processingHeading.current?.focus();},[busy]);
  useEffect(() => () => {controller.current?.abort();clearTimeout(watchdog.current);}, []);
  useEffect(() => {
    if (!active) {
      controller.current?.abort();clearTimeout(watchdog.current);
      void Promise.resolve().then(() => { setBusy(false); setStatus(null); });
    }
  }, [active]);

  async function scan(file: File, processed: File = file) {
    if (!consent || busy) return; // The button explains what is missing; it stays disabled until both are done.
    lastScan.current={file,processed};
    const signal = new AbortController(); controller.current = signal;
    onStage?.("reading"); setBusy(true); setError(null); setNothingRead(false); setReadText(""); setFallbackFile(file);
    setStatus({ en: "Getting the reader ready…", bn: "রিডার প্রস্তুত করা হচ্ছে…" });
    watchdog.current=setTimeout(()=>{if(controller.current!==signal||signal.signal.aborted)return;signal.abort();setBusy(false);onStage?.("start");setError({en:"Reading took too long. Retry this report or choose a clearer image. Nothing was saved.",bn:"পড়তে বেশি সময় লেগেছে। আবার চেষ্টা করুন বা পরিষ্কার ছবি দিন। কিছু সংরক্ষণ হয়নি।"});setStatus(null);},180000);
    try {
      const draft = await recognizeReportImage(processed, (message) => { if (signal.signal.aborted||controller.current!==signal) return; setStatus(message === "matching results" ? { en: "Sorting what was found…", bn: "যা পাওয়া গেছে তা সাজানো হচ্ছে…" } : message === "checking values" ? {en:"Checking the extracted numbers…",bn:"পড়া সংখ্যাগুলো মিলিয়ে দেখা হচ্ছে…"} : message === "recognizing text" ? { en: "Reading the words in your photo…", bn: "ছবির লেখা পড়া হচ্ছে…" } : { en: "Getting the reader ready…", bn: "রিডার প্রস্তুত করা হচ্ছে…" }); }, signal.signal, file);
      if (signal.signal.aborted || controller.current !== signal) return;
      const noReadableContent = !draft.fields.length && !understandDocument(draft.rawText ?? "").readable;
      if (noReadableContent) {
        setNothingRead(true); setReadText((draft.rawText ?? "").trim()); onStage?.("read");
        setStatus({ en: "Reading finished. No reliable text was recovered. Try another photo or type the information.", bn: "পড়া শেষ। নির্ভরযোগ্য লেখা পাওয়া যায়নি। অন্য ছবি দিন বা নিজে তথ্য লিখুন।" });
        requestAnimationFrame(() => resultHeading.current?.focus());
      } else {
        setStatus({ en: "Reading finished. Now compare what was found with your paper report.", bn: "পড়া শেষ। এবার যা পাওয়া গেছে তা কাগজের রিপোর্টের সঙ্গে মিলিয়ে নিন।" });
        onDraft(draft, file);
      }
    } catch {
      if (!signal.signal.aborted&&controller.current===signal) {
        onStage?.("start");
        setError({ en: "The photo could not be read. Check your internet and try again, or type the value from your report yourself.", bn: "ছবিটি পড়া যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন, অথবা রিপোর্ট দেখে নিজে মান লিখুন।" });
        setStatus(null);
        requestAnimationFrame(() => resultHeading.current?.focus());
      }
    } finally { if(controller.current===signal){clearTimeout(watchdog.current);if(!signal.signal.aborted)setBusy(false);} }
  }
  function cancel() { onStage?.("start"); controller.current?.abort(); clearTimeout(watchdog.current); setBusy(false); setStatus({ en: "Stopped. Nothing is saved.", bn: "থামানো হয়েছে। কিছু সংরক্ষণ হয়নি।" }); }
  function startOver() {controller.current?.abort();clearTimeout(watchdog.current); onStage?.("start"); setNothingRead(false); setError(null); setReadText(""); setFallbackFile(null); setStatus(null); setUploadKey((key) => key + 1); }

  const showResult = !busy && (nothingRead || Boolean(error));
  const secondary = `inline-flex min-h-12 items-center justify-center gap-2 rounded-control border-2 border-pro-primary px-5 py-3 font-semibold text-pro-primary ${focus}`;
  const primary = `inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-pro-primary px-5 py-3 font-semibold text-pro-on-primary ${focus}`;

  return <section data-reference={reference || undefined} className="grid min-w-0 gap-6" data-testid="bujhi-image-entry" aria-label={t({ en: "Add a report photo", bn: "রিপোর্টের ছবি দিন" })}>
    {showProgress && <WorkflowProgress current="add" language={language} />}

    {/* Step 1 — choose, allow, read. Hidden (not unmounted) while reading so the chosen photo is kept. */}
    <div hidden={busy || showResult} className="min-w-0">
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-8">
        <div className="grid min-w-0 gap-6">
          <div className="flex min-w-0 items-start gap-3 rounded-card border border-pro-info bg-pro-info-soft p-4">
            <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div className="grid min-w-0 gap-1">
              <p>{t({ en: "Reads printed report text locally in English and Bangla. Review any uncertain information. Use synthetic examples in this demo.", bn: "ছাপা রিপোর্টের বাংলা ও ইংরেজি লেখা এই ডিভাইসে পড়া হয়। অনিশ্চিত তথ্য যাচাই করুন। ডেমোতে কৃত্রিম নমুনা দিন।" })}</p>
              <a href="/bujhi/prohor-synthetic-lab-v1.png" download className={`inline-flex min-h-12 w-fit items-center gap-2 font-semibold text-pro-primary underline underline-offset-4 ${focus}`}><Download aria-hidden="true" className="size-4 shrink-0" />{t({ en: "Download a sample report to try", bn: "চেষ্টা করতে নমুনা রিপোর্ট ডাউনলোড করুন" })}</a>
            </div>
          </div>
          <fieldset disabled={busy} className="min-w-0">
            <legend className="sr-only">{t({ en: "Choose a report photo", bn: "রিপোর্টের ছবি বাছুন" })}</legend>
            <ReportUpload reference={reference} key={uploadKey} consent={consent} onConsentChange={setConsent} onContinue={(file, _kind, processed) => void scan(file, processed)} />
            <DocumentCapture active={active} />
          </fieldset>
          {onManual && <button type="button" onClick={onManual} className={`min-h-12 justify-self-start rounded-control px-1 font-semibold text-pro-primary underline underline-offset-4 ${focus}`}>{t({ en: "No photo? Type the values yourself", bn: "ছবি নেই? নিজে মান লিখুন" })}</button>}
        </div>
        <aside className="grid min-w-0 gap-5 rounded-card border border-pro-border bg-pro-surface p-5 sm:p-6 lg:sticky lg:top-24" aria-label={t({ en: "Photo tips and privacy", bn: "ছবির পরামর্শ ও গোপনীয়তা" })}>
          <div className="grid gap-3">
            <h3 className="flex items-center gap-2 text-lg font-semibold"><Lightbulb aria-hidden="true" className="size-5 shrink-0 text-pro-primary" />{t({ en: "Tips for a clear photo", bn: "পরিষ্কার ছবির জন্য টিপস" })}</h3>
            <ul className="list-disc space-y-2 pl-5 text-pro-muted">
              <li>{t({ en: "Lay the report flat in good light.", bn: "রিপোর্ট সমতলে, ভালো আলোতে রাখুন।" })}</li>
              <li>{t({ en: "Fit the whole page in the photo. Avoid shadows and glare.", bn: "পুরো পাতা ছবিতে রাখুন। ছায়া বা আলোর ঝলক এড়িয়ে চলুন।" })}</li>
              <li>{t({ en: "Take one page at a time.", bn: "একবারে এক পাতার ছবি দিন।" })}</li>
            </ul>
          </div>
          <div className="grid gap-3 border-t border-pro-border pt-5">
            <h3 className="font-semibold">{t({ en: "What happens next", bn: "এরপর কী হবে" })}</h3>
            <ol className="list-decimal space-y-2 pl-5 text-pro-muted">
              <li>{t({ en: "We show what was read next to your photo.", bn: "ছবির পাশে দেখানো হবে কী পড়া গেছে।" })}</li>
              <li>{t({ en: "You compare it with the paper and fix any mistake.", bn: "আপনি কাগজের সঙ্গে মিলিয়ে ভুল থাকলে ঠিক করবেন।" })}</li>
              <li>{t({ en: "You decide whether to save it.", bn: "সংরক্ষণ করবেন কি না, সেটা আপনিই ঠিক করবেন।" })}</li>
            </ol>
          </div>
          <p className="flex items-start gap-2 border-t border-pro-border pt-5 text-pro-muted"><ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" /><span>{t({ en: "Nothing is saved without your check. This is not a doctor's review.", bn: "আপনার যাচাই ছাড়া কিছু সংরক্ষণ হয় না। এটি চিকিৎসকের পর্যালোচনা নয়।" })}</span></p>
        </aside>
      </div>
    </div>

    {busy && <div className={processing.processing} aria-busy="true">
      {reference?<h1 ref={processingHeading} tabIndex={-1} className="q-title">{t({en:"Reading your report…",bn:"রিপোর্ট পড়া হচ্ছে…"})}</h1>:<h3 ref={processingHeading} tabIndex={-1} className="text-xl font-semibold">{t({en:"Reading your report…",bn:"রিপোর্ট পড়া হচ্ছে…"})}</h3>}
      <p>{t({en:"Reading on this device. The first run can take a moment.",bn:"এই ডিভাইসেই পড়া হচ্ছে। প্রথমবার একটু সময় লাগতে পারে।"})}</p>
      <div className={processing.reading}><div className={"scan "+processing.illustration} aria-hidden="true">{[1,2,3,4,5,6].map(n=><i key={n}/>)}</div><progress className={processing.progress} aria-label={t({en:"Reading progress",bn:"পড়ার অগ্রগতি"})}/><p className={processing.status} role="status">{status?t(status):""}</p></div>
      <button type="button" className={processing.cancel} onClick={cancel}><X aria-hidden="true"/>{t({en:"Stop reading",bn:"বাতিল করুন"})}</button>
    </div>}

    {showResult && <div className="grid min-w-0 gap-6 rounded-card border border-pro-border bg-pro-elevated p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <SearchX aria-hidden="true" className="mt-1 size-6 shrink-0 text-pro-primary" />
        <div className="grid gap-2">
          <h3 ref={resultHeading} tabIndex={-1} className={`text-xl font-semibold ${focus}`}>{error ? t({ en: "The photo could not be read", bn: "ছবিটি পড়া যায়নি" }) : t({ en: "No reliable document text was found", bn: "নথির নির্ভরযোগ্য লেখা পাওয়া যায়নি" })}</h3>
          <p className="max-w-[65ch] text-pro-muted">{error ? t(error) : t({ en: "No explanation has been generated because the text is unreadable. Try a clearer photo, or type what the source says. Saving support is separate from explanation.", bn: "লেখা পড়া যায়নি বলে ব্যাখ্যা তৈরি করা হয়নি। আরও পরিষ্কার ছবি দিন বা মূল নথি দেখে নিজে লিখুন। সংরক্ষণ ও ব্যাখ্যার সুবিধা আলাদা।" })}</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {error&&fallbackFile&&<button type="button" className={secondary} onClick={()=>{if(lastScan.current)void scan(lastScan.current.file,lastScan.current.processed);}}>{t({en:"Retry reading this report",bn:"এই রিপোর্ট আবার পড়ুন"})}</button>}
        {onManualFile && fallbackFile && <button type="button" onClick={() => onManualFile(fallbackFile)} className={primary}><Keyboard aria-hidden="true" className="size-5 shrink-0" />{t({ en: "Type the hemoglobin value myself", bn: "নিজে হিমোগ্লোবিনের মান লিখব" })}</button>}
        {onManual && <button type="button" onClick={onManual} className={primary}><Keyboard aria-hidden="true" className="size-5 shrink-0" />{t({ en: "Type the values myself", bn: "নিজে মান লিখব" })}</button>}
        <button type="button" onClick={startOver} className={secondary}><RotateCcw aria-hidden="true" className="size-5 shrink-0" />{t({ en: "Try another photo", bn: "অন্য ছবি দিন" })}</button>
      </div>
      {readText && <details className="min-w-0 border-t border-pro-border pt-4"><summary className="min-h-12 cursor-pointer font-semibold">{t({en:"Advanced source review",bn:"উন্নত উৎস পর্যালোচনা"})}</summary><p>{t({en:"Unreliable OCR is retained for comparison, not used as a finding.",bn:"অনির্ভরযোগ্য OCR মিলিয়ে দেখার জন্য রাখা আছে; ফল হিসেবে ব্যবহার হয়নি।"})}</p><ReportOverviewCard rawText={readText}/>{renderSave?.(readText)}</details>}
      {nothingRead && <details className="rounded-field border border-pro-border bg-pro-bg px-4">
        <summary className={`min-h-12 cursor-pointer py-3 font-semibold text-pro-primary ${focus}`}>{t({ en: "Why wasn't a value found?", bn: "কেন মান পাওয়া যায়নি?" })}</summary>
        <ul className="list-disc space-y-2 pb-4 pl-5 text-pro-muted">
          <li>{t({ en: "The reader understands a few blood-test results printed in English, such as hemoglobin or glucose.", bn: "রিডারটি ইংরেজিতে ছাপা কয়েকটি রক্তপরীক্ষার ফল বুঝতে পারে, যেমন হিমোগ্লোবিন বা গ্লুকোজ।" })}</li>
          <li>{t({ en: "Tables of visits, referrals or checklists can be explained, but not saved yet.", bn: "ভিজিট, রেফারেল বা চেকলিস্টের টেবিল বোঝানো যায়, কিন্তু এখনো সংরক্ষণ করা যায় না।" })}</li>
          <li>{t({ en: "A blurry, tilted or dark photo may not be read. Try a flat photo in good light.", bn: "ঝাপসা, বাঁকা বা অন্ধকার ছবি পড়া না-ও যেতে পারে। সমতলে রেখে ভালো আলোতে তোলা ছবি দিন।" })}</li>
        </ul>
      </details>}
    </div>}

    <p role="status" aria-atomic="true" className="sr-only">{status ? t(status) : ""}</p>
    {!busy&&status?.en.startsWith("Stopped")&&fallbackFile&&<button type="button" className={secondary} onClick={()=>{if(lastScan.current)void scan(lastScan.current.file,lastScan.current.processed);}}>{t({en:"Retry reading this report",bn:"এই রিপোর্ট আবার পড়ুন"})}</button>}
  </section>;
}
