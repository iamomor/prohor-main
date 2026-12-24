"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Camera, Check, Info, Pencil, RotateCcw, Upload } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { validateReportFile, type ReportMediaKind } from "./upload-validation";
import { inspectPhoto, preparePhoto, type PhotoAdjustment, type PhotoQuality } from "./image-preprocess";

const subscribeReady=()=>()=>{};
const clientReady=()=>true;
const serverReady=()=>false;
const digit = (n: number, language: string) => language === "bn" ? String(n).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(n);
const focus = "focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-pro-focus";
const accept = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

type Copy = { en: string; bn: string };
type SelectedMedia = { file: File; kind: ReportMediaKind; url: string };

/** One numbered sub-step. The number is a visual aid; the heading carries the meaning for screen readers. */
function SubStep({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  const { language } = useLanguage();
  return <li className="grid min-w-0 grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-3">
    <span aria-hidden="true" className={`grid size-9 place-items-center rounded-pill text-sm font-bold ${done ? "bg-pro-primary text-pro-on-primary" : "border-2 border-pro-control-border bg-pro-bg text-pro-text"}`}>{done ? <Check className="size-5" /> : digit(n, language)}</span>
    <h4 className="min-h-9 self-center text-lg font-semibold leading-snug">{title}{done && <span className="sr-only"> ✓</span>}</h4>
    <div className="col-span-2 grid min-w-0 gap-3 sm:col-span-1 sm:col-start-2">{children}</div>
  </li>;
}

export function ReportUpload({ onContinue, consent, onConsentChange, continueLabel, reference = false }: {
  reference?: boolean;
  onContinue: (file: File, kind: ReportMediaKind, processed: File) => void;
  consent: boolean;
  onConsentChange: (next: boolean) => void;
  continueLabel?: string;
}) {
  const { t, language } = useLanguage();
  const interactive=useSyncExternalStore(subscribeReady,clientReady,serverReady);
  const id = useId();
  const [selected, setSelected] = useState<SelectedMedia | null>(null);
  const [quality, setQuality] = useState<PhotoQuality | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [adjustment, setAdjustment] = useState<PhotoAdjustment>({ turns: 0, crop: false });
  const [processed, setProcessed] = useState<File | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [error, setError] = useState<Copy | null>(null);
  const [validating, setValidating] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [message, setMessage] = useState<Copy | null>(null);
  const activeUrl = useRef<string | null>(null);
  const adjustedUrl = useRef<string | null>(null);
  const request = useRef(0);
  const cameraInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const galleryButton = useRef<HTMLButtonElement>(null);
  const sent=useRef<File|null>(null);
  const continueRef=useRef(onContinue);
  useEffect(()=>{continueRef.current=onContinue;},[onContinue]);
  useEffect(()=>{
    if(selected&&previewReady&&consent&&!validating&&!adjusting&&!error&&sent.current!==selected.file){
      sent.current=selected.file;continueRef.current(selected.file,selected.kind,processed??selected.file);
    }
  },[selected,previewReady,consent,validating,adjusting,error,processed]);

  useEffect(() => () => {
    request.current++;
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    if (adjustedUrl.current) URL.revokeObjectURL(adjustedUrl.current);
  }, []);

  function clearPreview() {
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    activeUrl.current = null;
    if (adjustedUrl.current) URL.revokeObjectURL(adjustedUrl.current);
    adjustedUrl.current = null;
    setProcessedUrl(null); setProcessed(null); setQuality(null); setAcknowledged(false);
    setAdjusting(false);
    setAdjustment({ turns: 0, crop: false });
    setSelected(null);
    setPreviewReady(false);
  }
  async function choose(event: ChangeEvent<HTMLInputElement>, kind: ReportMediaKind) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = ""; // Allow choosing the same file again after removal or an error.
    if (!file) return;
    const current = ++request.current;
    clearPreview();
    setError(null);
    setValidating(true);
    setMessage({ en: "Checking your photo…", bn: "আপনার ছবিটি দেখা হচ্ছে…" });
    try {
      const problem = await validateReportFile(file, kind);
      if (current !== request.current) return;
      if (problem) { setError(problem); setMessage(null); return; }
      const assessment = await inspectPhoto(file);
      if (current !== request.current) return;
      const url = URL.createObjectURL(file);
      activeUrl.current = url;
      setSelected({ file, kind, url });
      setQuality(assessment);
      setMessage({ en: "Loading your photo…", bn: "ছবিটি দেখানো হচ্ছে…" });
    } catch {
      if (current === request.current) { setError({ en: "This photo cannot be processed. It may be damaged, unsupported by this browser, or too large to decode. Choose another JPG, PNG or WebP photo.", bn: "ছবিটি প্রক্রিয়া করা যাচ্ছে না। এটি নষ্ট, এই ব্রাউজারে অসমর্থিত, অথবা খোলার জন্য খুব বড় হতে পারে। অন্য JPG, PNG বা WebP ছবি বাছুন।" }); setMessage(null); }
    } finally {
      if (current === request.current) setValidating(false);
    }
  }
  function remove() {
    sent.current=null;
    request.current++;
    clearPreview();
    setError(null);
    setValidating(false);
    setMessage({ en: "Photo removed. Nothing was saved or sent.", bn: "ছবিটি সরানো হয়েছে। কিছু সংরক্ষণ বা পাঠানো হয়নি।" });
    requestAnimationFrame(() => galleryButton.current?.focus());
  }
  function previewFailed() {
    setPreviewReady(false);
    setError({ en: "Your browser could not show this photo. It may be damaged. Remove it and choose another photo.", bn: "ব্রাউজার ছবিটি দেখাতে পারেনি। ছবিটি নষ্ট হতে পারে। এটি সরিয়ে অন্য একটি ছবি বাছুন।" });
    setMessage(null);
  }
  function ready() {
    setPreviewReady(true);
    setError(null);
    setMessage({ en: "Photo added.", bn: "ছবি যোগ হয়েছে।" });
  }

  async function changeAdjustment(next: PhotoAdjustment) {
    if (!selected || adjusting) return;
    const current = ++request.current;
    setAdjusting(true); setError(null);
    setMessage({ en: "Updating the preview…", bn: "প্রিভিউ বদলানো হচ্ছে…" });
    try {
      const file = await preparePhoto(selected.file, next);
      if (current !== request.current) return;
      if (adjustedUrl.current) URL.revokeObjectURL(adjustedUrl.current);
      const url = file === selected.file ? null : URL.createObjectURL(file);
      adjustedUrl.current = url; setProcessedUrl(url);
      setProcessed(file); setAdjustment(next);
      setMessage({ en: "Preview updated. Your original photo is kept.", bn: "প্রিভিউ বদলেছে। আসল ছবিটি রাখা আছে।" });
    } catch {
      if (current === request.current) setError({ en: "This adjustment could not be made. Reset or choose another photo.", bn: "ছবিটি এভাবে বদলানো যায়নি। আগের অবস্থায় ফিরুন অথবা অন্য ছবি বাছুন।" });
    } finally { if (current === request.current) setAdjusting(false); }
  }

  const concerns = quality?.concerns ?? [];
  const qualityWarning = concerns.length > 0;
  const qualityMessage: Copy = concerns.includes("dark") ? { en: "The photo looks dark. Try again in better light if the writing is hard to read.", bn: "ছবিটি অন্ধকার দেখাচ্ছে। লেখা পড়তে অসুবিধা হলে ভালো আলোতে আবার তুলুন।" }
    : concerns.includes("bright") ? { en: "The photo looks very bright. Check that the writing is visible.", bn: "ছবিটি খুব উজ্জ্বল দেখাচ্ছে। লেখা দেখা যাচ্ছে কি না দেখুন।" }
    : concerns.includes("resolution") ? { en: "Some writing may be difficult to read because this photo is small.", bn: "ছবিটি ছোট হওয়ায় কিছু লেখা অস্পষ্ট হতে পারে।" }
    : concerns.includes("blur") ? { en: "Some writing may be blurry. Check the numbers before continuing.", bn: "কিছু লেখা ঝাপসা হতে পারে। এগোনোর আগে সংখ্যাগুলো দেখুন।" }
    : { en: "Some writing may be difficult to read. Check the photo before continuing.", bn: "ছবির কিছু লেখা অস্পষ্ট হতে পারে। এগোনোর আগে ছবিটি দেখুন।" };
  const qualityControls = selected && quality && <details className="grid gap-3"><summary className="min-h-12 cursor-pointer py-3 font-semibold">{t({en:"Photo adjustments and quality",bn:"ছবি ঠিক করা ও মান যাচাই"})}</summary>
    <p role="status" className="font-semibold">{t(qualityWarning ? { en: "Image may be difficult to read", bn: "ছবিটি পড়তে অসুবিধা হতে পারে" } : { en: "Image ready for review", bn: "ছবিটি পর্যালোচনার জন্য প্রস্তুত" })}</p>
    {qualityWarning && <><p>{t(qualityMessage)}</p><label className="flex items-start gap-2"><input type="checkbox" checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} />{t({ en: "I checked the photo and want to continue", bn: "ছবিটি দেখে এগোতে চাই" })}</label></>}
    <div role="group" aria-label={t({ en: "Adjust photo", bn: "ছবি ঠিক করুন" })} className="flex flex-wrap gap-2">
      <button type="button" disabled={adjusting} className={`min-h-12 rounded-control border border-pro-control-border px-3 ${focus}`} onClick={() => void changeAdjustment({ ...adjustment, turns: (adjustment.turns + 3) % 4 })}>{t({ en: "Rotate left", bn: "বাঁয়ে ঘোরান" })}</button>
      <button type="button" disabled={adjusting} className={`min-h-12 rounded-control border border-pro-control-border px-3 ${focus}`} onClick={() => void changeAdjustment({ ...adjustment, turns: (adjustment.turns + 1) % 4 })}>{t({ en: "Rotate right", bn: "ডানে ঘোরান" })}</button>
      <button type="button" disabled={adjusting || adjustment.crop} className={`min-h-12 rounded-control border border-pro-control-border px-3 ${focus}`} onClick={() => void changeAdjustment({ ...adjustment, crop: true })}>{t({ en: "Crop edges", bn: "ধার কেটে নিন" })}</button>
      <button type="button" disabled={adjusting || (!adjustment.turns && !adjustment.crop)} className={`min-h-12 rounded-control border border-pro-control-border px-3 ${focus}`} onClick={() => void changeAdjustment({ turns: 0, crop: false })}>{t({ en: "Restore original", bn: "আসল ছবি ফিরিয়ে আনুন" })}</button>
    </div>
    <p className="text-sm text-pro-muted">{t({ en: "Crop edges removes 5% from each side for reading only. Check that dates, units and notes remain visible. The original stays available during review; adjusted text has no source highlight.", bn: "ধার কাটলে পড়ার ছবির চার দিক থেকে ৫% বাদ যায়। তারিখ, একক ও নোট আছে কি না দেখুন। পর্যালোচনায় আসল ছবি থাকবে; বদলানো ছবির লেখার অবস্থান চিহ্নিত করা হবে না।" })}</p>
    <div className="flex flex-wrap gap-2"><button type="button" className={`min-h-12 rounded-control border border-pro-control-border px-3 ${focus}`} onClick={() => photoInput.current?.click()}>{t({ en: "Replace photo", bn: "অন্য ছবি বাছুন" })}</button><button type="button" className={`min-h-12 rounded-control border border-pro-control-border px-3 ${focus}`} onClick={() => cameraInput.current?.click()}>{t({ en: "Retake photo", bn: "আবার ছবি তুলুন" })}</button></div>
  </details>;

  const hasPhoto = Boolean(selected && previewReady && !error);
  const canRead = hasPhoto && consent && !validating && !adjusting;
  // Say exactly what is still missing, right under the button, instead of a far-away error after a click.
  const blocker: Copy | null = !hasPhoto
    ? { en: "First add a photo of your report (step 1).", bn: "প্রথমে রিপোর্টের একটি ছবি দিন (ধাপ ১)।" }
    : qualityWarning && !acknowledged
      ? { en: "Check the photo quality note before continuing.", bn: "এগোনোর আগে ছবির মানের বার্তাটি দেখুন।" }
    : !consent
      ? { en: "Tick the box in step 2 to continue.", bn: "চালিয়ে যেতে ধাপ ২-এর বাক্সে টিক দিন।" }
      : null;

  const tile = `grid min-h-28 w-full min-w-0 content-center justify-items-center gap-1.5 rounded-card border-2 border-dashed border-pro-control-border bg-pro-bg p-4 text-center transition-colors duration-200 hover:border-pro-primary hover:bg-pro-surface motion-reduce:transition-none ${focus}`;

  if (reference) return <section aria-labelledby={`${id}-heading`}>
    <h1 tabIndex={-1} className="q-title" id={`${id}-heading`}>{t({ en: "Add your report", bn: "আপনার রিপোর্ট দিন" })}</h1>
    <p className="q-help">{t({ en: "Start with a report image or PDF. Use the multi-page option below for several pages.", bn: "রিপোর্টের ছবি বা PDF দিয়ে শুরু করুন। একাধিক পৃষ্ঠার জন্য নিচের বিকল্পটি ব্যবহার করুন।" })}</p>
    <div className="stack">
      {selected ? <div className="chosen">
        <Image unoptimized width={48} height={64} className="thumb object-cover" src={processedUrl ?? selected.url} alt={t({ en: "Preview of the report photo", bn: "রিপোর্টের ছবির প্রিভিউ" })} onLoad={ready} onError={previewFailed} />
        <div><b>{selected.file.name}</b><small>{(selected.file.size / 1024).toFixed(0)} KB · {t({ en: "Stays on this device", bn: "এই ফোনেই থাকে, কোথাও পাঠানো হয় না" })}</small></div>
        <button type="button" className="btn s" onClick={remove}><RotateCcw />{t({ en: "Another photo", bn: "অন্য ছবি" })}</button>
      </div> : <>
        <div className="picks">
          <button type="button" disabled={!interactive} className="pick" onClick={() => cameraInput.current?.click()}><span className="tile"><Camera /></span><b>{t({ en: "Take a photo", bn: "ছবি তুলুন" })}</b><small>{t({ en: "Opens your phone camera", bn: "ফোনের ক্যামেরা খুলবে" })}</small></button>
          <button ref={galleryButton} type="button" disabled={!interactive} className="pick" onClick={() => photoInput.current?.click()}><span className="tile"><Upload /></span><b>{t({ en: "Choose from gallery", bn: "গ্যালারি থেকে বাছুন" })}</b><small>{t({ en: "An existing photo or file", bn: "আগে তোলা ছবি বা ফাইল" })}</small></button>
        </div>
        <p className="small muted">{t({ en: "JPG, PNG or WebP · up to 10 MiB · one page at a time.", bn: "JPG, PNG বা WebP · সর্বোচ্চ ১০ MB · একবারে এক পাতা। আসল রিপোর্ট না দিয়ে আগে চেষ্টা করতে চাইলে" })} <a className="link" download href="/bujhi/prohor-synthetic-lab-v1.png">{t({ en: "Download a sample report", bn: "নমুনা রিপোর্ট নিন" })}</a></p>
      </>}
      {qualityControls}
      <input disabled={!interactive} id="bujhi-photo-camera" ref={cameraInput} type="file" hidden accept={accept} capture="environment" onChange={event => void choose(event, "photo")} />
      <input disabled={!interactive} id="bujhi-photo-gallery" ref={photoInput} type="file" hidden accept={accept} onChange={event => void choose(event, "photo")} />
      <label className="perm"><input type="checkbox" disabled={!interactive} checked={consent} onChange={event => onConsentChange(event.target.checked)} /><span>{t({ en: "I agree to download the report reader to this device", bn: "রিপোর্ট রিডার এই ফোনে নামাতে রাজি" })}<small>{t({ en: "Internet is needed for the first download. Photos are read on this device.", bn: "প্রথমবার ইন্টারনেট লাগবে। এরপর ছবি এই ফোনেই পড়া হয়।" })}</small></span></label>
      <details className="tips"><summary><Info aria-hidden="true" />{t({ en: "Three tips for a clear photo", bn: "পরিষ্কার ছবির জন্য তিনটি কথা" })}</summary><ul><li>{t({en:"Lay the report flat in good light.",bn:"রিপোর্ট সমতলে, ভালো আলোতে রাখুন।"})}</li><li>{t({en:"Fit the whole page in the photo. Avoid shadows and glare.",bn:"পুরো পাতা ছবিতে রাখুন। ছায়া বা আলোর ঝলক এড়িয়ে চলুন।"})}</li><li>{t({en:"Take one page at a time.",bn:"একবারে এক পাতার ছবি দিন।"})}</li></ul></details>
      {error && <p role="alert" className="err">{t(error)}</p>}
      <p role="status" className="sr-only">{message ? t(message) : ""}</p>
    </div>
      <div className="flow-nav"><a className="btn g" href="#hub"><ArrowLeft />{t({ en: "Back", bn: "ফিরে যান" })}</a><div className="row"><a className="btn g" href="#manual"><Pencil />{t({ en: "Enter without a photo", bn: "ছবি ছাড়া নিজে লিখব" })}</a><button type="button" className="btn p lg" disabled={!canRead} onClick={() => { if (selected && canRead) onContinue(selected.file, selected.kind, processed ?? selected.file); }}>{continueLabel ?? t({ en: "Read my report", bn: "রিপোর্ট পড়ুন" })}<ArrowRight /></button></div></div>
    {selected && blocker && <p className="small muted" style={{textAlign:"right",marginTop:".5rem"}}>{t(blocker)}</p>}
  </section>;

  return <section aria-labelledby={`${id}-heading`} className="grid min-w-0 gap-5">
    <h3 id={`${id}-heading`} className="sr-only">{t({ en: "Choose a photo", bn: "ছবি বাছুন" })}</h3>
    <ol className="grid min-w-0 gap-7" lang={language}>
      <SubStep n={1} done={hasPhoto} title={hasPhoto ? t({ en: "Check it is the right page", bn: "সঠিক পাতা কি না দেখে নিন" }) : t({ en: "Add a photo of your report", bn: "রিপোর্টের ছবি দিন" })}>
        {!selected && <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <button type="button" className={tile} onClick={() => cameraInput.current?.click()}>
              <Camera aria-hidden="true" className="size-7 text-pro-primary" />
              <span className="font-semibold">{t({ en: "Take a photo", bn: "ছবি তুলুন" })}</span>
              <span className="text-sm text-pro-muted">{t({ en: "Opens your phone camera", bn: "ফোনের ক্যামেরা খুলবে" })}</span>
            </button>
            <button ref={galleryButton} type="button" className={tile} onClick={() => photoInput.current?.click()} aria-describedby={`${id}-photo-hint`}>
              <Upload aria-hidden="true" className="size-7 text-pro-primary" />
              <span className="font-semibold">{t({ en: "Choose from gallery or files", bn: "গ্যালারি বা ফাইল থেকে বাছুন" })}</span>
              <span className="text-sm text-pro-muted">{t({ en: "A photo already on your device", bn: "আগে থেকে রাখা ছবি" })}</span>
            </button>
          </div>
          <p id={`${id}-photo-hint`} className="text-sm text-pro-muted">{t({ en: "JPG, PNG or WebP, up to 10 MB. One page at a time. The photo stays on this device.", bn: "JPG, PNG বা WebP, সর্বোচ্চ ১০ MB। একবারে এক পাতা। ছবিটি এই ডিভাইসেই থাকে।" })}</p>
        </>}
        <input disabled={!interactive} id="bujhi-photo-camera" ref={cameraInput} type="file" hidden capture="environment" accept={accept} onChange={(event) => void choose(event, "photo")} />
        <input disabled={!interactive} id="bujhi-photo-gallery" ref={photoInput} type="file" hidden accept={accept} aria-label={t({ en: "Choose a report photo", bn: "রিপোর্টের ছবি বাছুন" })} onChange={(event) => void choose(event, "photo")} />
        {selected && <figure className="grid min-w-0 gap-3 rounded-card border border-pro-border bg-pro-bg p-3 sm:p-4">
          {/* Blob URLs stay in the browser; no image optimization request is needed. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={processedUrl ?? selected.url} src={processedUrl ?? selected.url} alt={t({ en: "Preview of the report photo you chose", bn: "আপনার বাছাই করা রিপোর্টের ছবির প্রিভিউ" })} className="h-auto max-h-80 w-full min-w-0 rounded-field bg-pro-surface object-contain" onLoad={ready} onError={previewFailed} />
          <figcaption className="grid gap-2">
            <span className="text-sm text-pro-muted [overflow-wrap:anywhere]">{selected.file.name}</span>
            <span>{t({ en: "Can you read the words and numbers clearly? If not, take a new photo in better light.", bn: "লেখা ও সংখ্যা কি পরিষ্কার পড়া যাচ্ছে? না গেলে ভালো আলোতে নতুন ছবি তুলুন।" })}</span>
            <button type="button" onClick={remove} className={`min-h-12 justify-self-start rounded-control px-1 font-semibold text-pro-primary underline underline-offset-4 ${focus}`}>{t({ en: "Remove and choose another photo", bn: "ছবিটি সরিয়ে অন্য ছবি বাছুন" })}</button>
          </figcaption>
        </figure>}
        {qualityControls}
        <p role="status" aria-atomic="true" className="text-sm text-pro-muted empty:hidden">{message ? t(message) : ""}</p>
        <p role="alert" className="font-semibold text-pro-danger empty:hidden">{error ? t(error) : ""}</p>
      </SubStep>

      <SubStep n={2} done={consent} title={t({ en: "Allow the report reader", bn: "রিপোর্ট রিডার চালুর অনুমতি দিন" })}>
        <label className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-field border-2 p-4 transition-colors duration-200 motion-reduce:transition-none ${consent ? "border-pro-primary bg-pro-surface" : "border-pro-control-border bg-pro-bg"}`}>
          <input className="mt-1 size-5 shrink-0 accent-pro-primary" type="checkbox" disabled={!interactive} checked={consent} onChange={(event) => onConsentChange(event.target.checked)} aria-describedby={`${id}-consent-hint`} />
          <span className="grid gap-1">
            <span className="font-semibold">{t({ en: "I agree to download the report reader to this device", bn: "রিপোর্ট রিডারটি এই ডিভাইসে ডাউনলোড করতে আমি রাজি" })}</span>
            <span id={`${id}-consent-hint`} className="text-pro-muted">{t({ en: "It needs internet once. Your photo is read on this device and is not sent anywhere.", bn: "একবার ইন্টারনেট লাগবে। আপনার ছবি এই ডিভাইসেই পড়া হয়, কোথাও পাঠানো হয় না।" })}</span>
          </span>
        </label>
      </SubStep>

      <li aria-live="polite">{t({en:"Reading starts automatically once a photo and consent are ready. You can stop at any time.",bn:"ছবি ও সম্মতি পাওয়া গেলে পড়া নিজে থেকে শুরু হবে। যেকোনো সময় থামাতে পারবেন।"})}</li>

    </ol>
  </section>;
}
