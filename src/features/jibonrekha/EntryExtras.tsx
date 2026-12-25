"use client";

// Round-2 slice B panels, rendered inside the existing লিখুন dialog pattern
// (AppDialog.jr-write-dialog in AccountRecords). Every visual element reuses
// an existing Jibonrekha class: ui.* pills/inputs/fields from jibonrekha-ui,
// jr-action-row rows, jr-track-tile tap tile, jr-history-list-item list rows,
// jr-week-card card, and the danger box classes from AccountRecords' error
// feedback. No new colours, radii, spacing or typography are introduced.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Baby, FileText, Mail, ShieldCheck, Thermometer } from "lucide-react";
import { ReadAloudButton } from "@/features/adapt";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";
import {
  checkDocument, documentDisplayName, kickDurationLabel, kickNoteText,
  symptomNoteText, symptomOptions, weeklyLetterCard, type SymptomOption,
} from "./entry-extras";

/** Existing urgent-guidance pattern: Shonket's ৯৯৯ copy style, no triage. */
function UrgentGuidance({ text }: { text: string }) {
  const L = useL();
  return <div className="grid gap-3 rounded-field border border-pro-danger bg-pro-danger-soft p-4" role="alert">
    <p className="font-semibold text-pro-danger">{text}</p>
    <div className="flex flex-wrap items-center gap-3">
      <a href="tel:999" className={`${ui.danger} ${ui.small}`}>{L("Call 999 (emergency)", "৯৯৯-এ কল করুন (জরুরি)")}</a>
      <Link href="/app/safety" className={ui.link}><ShieldCheck className="size-4" aria-hidden="true" />{L("See warning signs", "বিপদচিহ্ন দেখুন")}</Link>
    </div>
  </div>;
}

/* ---------------- Kick counter ---------------- */

export function KickCounterPanel({ busy, onSaveNote, onDone }: {
  busy: boolean;
  onSaveNote: (text: string) => Promise<boolean>;
  onDone: () => void;
}) {
  const L = useL();
  const [count, setCount] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [saved, setSaved] = useState(false);
  const number = new Intl.NumberFormat(L.bn ? "bn-BD" : "en");

  useEffect(() => {
    if (startedAt === null || saved) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [startedAt, saved]);

  const session = { count, durationSeconds: elapsed };
  return <div className="grid gap-4">
    <p className="text-pro-muted">{L(
      "Tap once each time you feel your baby move. There is no target number here, and this count cannot tell whether your baby is well.",
      "শিশুর নড়াচড়া টের পেলেই একবার চাপুন। এখানে কোনো লক্ষ্য-সংখ্যা নেই, আর এই গোনা দিয়ে শিশু ভালো আছে কি না বোঝা যায় না।")}</p>
    <button type="button" className={`jr-track-tile${count ? " has" : ""}`} disabled={busy || saved}
      aria-label={L("Count one movement", "একটি নড়াচড়া গুনুন")}
      onClick={() => { if (startedAt === null) setStartedAt(Date.now()); setCount(value => Math.min(999, value + 1)); }}>
      <b><Baby className="size-5" aria-hidden="true" /> {L("Baby movements", "শিশুর নড়াচড়া")}</b>
      <span aria-live="polite">{number.format(count)} {L("movements", "বার")} · {kickDurationLabel(session, L.bn)}</span>
      <span className="jr-track-add">+ {L("Tap for each movement", "প্রতিটি নড়াচড়ায় চাপুন")}</span>
    </button>
    <UrgentGuidance text={L(
      "If movements are clearly less than your baby's usual pattern, stop, or feel different, do not wait at home — contact your maternity care centre or call 999.",
      "শিশুর নিজের স্বাভাবিক ধারা থেকে নড়াচড়া স্পষ্ট কমে গেলে, বন্ধ হলে বা ধরন বদলালে বাসায় অপেক্ষা করবেন না — মাতৃসেবা কেন্দ্রে যোগাযোগ করুন বা ৯৯৯-এ কল করুন।")} />
    {saved
      ? <p role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-4">{L("Saved to your notes. It was not sent to anyone.", "আপনার নোটে সংরক্ষিত হয়েছে। কাউকে পাঠানো হয়নি।")}</p>
      : <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy || startedAt === null} className={ui.primary}
            onClick={() => { void onSaveNote(kickNoteText(session, L.bn)).then(ok => { if (ok) setSaved(true); }); }}>
            {busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : L("Save count", "গোনা সংরক্ষণ করুন")}
          </button>
          <button type="button" disabled={busy} className={ui.secondary}
            onClick={() => { setCount(0); setStartedAt(null); setElapsed(0); }}>{L("Start again", "আবার শুরু করুন")}</button>
          <button type="button" disabled={busy} className={ui.link} onClick={onDone}>{L("Cancel", "বাতিল")}</button>
        </div>}
    {saved && <button type="button" className={`${ui.secondary} w-fit`} onClick={onDone}>{L("Close", "বন্ধ করুন")}</button>}
  </div>;
}

/* ---------------- Symptom entry ---------------- */

export function SymptomPanel({ busy, onSaveNote, onDone }: {
  busy: boolean;
  onSaveNote: (text: string) => Promise<boolean>;
  onDone: () => void;
}) {
  const L = useL();
  const options = symptomOptions();
  const [selected, setSelected] = useState<SymptomOption | null>(null);
  const [ownNote, setOwnNote] = useState("");
  const [saved, setSaved] = useState(false);
  const own: SymptomOption = { id: "own-words", label: { en: "Something else, in my own words", bn: "অন্য কিছু, নিজের ভাষায়" }, urgency: "own", groupTitle: null, cite: null };

  return <div className="grid gap-4">
    <p className="text-pro-muted">{L(
      "Choose what you are feeling, or write it in your own words. This only saves a note — it does not diagnose or decide how urgent anything is.",
      "যা অনুভব করছেন বেছে নিন, অথবা নিজের ভাষায় লিখুন। এটি শুধু নোট রাখে — রোগনির্ণয় করে না, কতটা জরুরি তাও ঠিক করে না।")}</p>
    <div className="jr-write-options" role="group" aria-label={L("Symptoms", "লক্ষণ")}>
      {[...options, own].map(option => <button key={option.id} type="button" className="jr-action-row"
        aria-pressed={selected?.id === option.id} disabled={busy || saved}
        onClick={() => setSelected(option)}>
        <span className="jr-row-icon"><Thermometer size={20} aria-hidden="true" /></span>
        <span><b>{L(option.label.en, option.label.bn)}</b>
          {selected?.id === option.id && <small>{L("Chosen", "বেছে নেওয়া হয়েছে")}</small>}</span>
      </button>)}
    </div>
    {selected && selected.urgency !== "own" && selected.groupTitle && <UrgentGuidance
      text={L(selected.groupTitle.en, selected.groupTitle.bn)} />}
    <label className={ui.field}>{L("Your note (optional)", "আপনার নোট (ঐচ্ছিক)")}
      <span className={ui.hint}>{L("When it started, how it feels — in your own words.", "কবে থেকে, কেমন লাগছে — নিজের ভাষায়।")}</span>
      <textarea value={ownNote} onChange={event => setOwnNote(event.target.value)} maxLength={1500}
        disabled={busy || saved} className={`${ui.input} min-h-24`} />
    </label>
    {saved
      ? <><p role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-4">{L("Saved to your notes. It was not sent to anyone.", "আপনার নোটে সংরক্ষিত হয়েছে। কাউকে পাঠানো হয়নি।")}</p>
          <button type="button" className={`${ui.secondary} w-fit`} onClick={onDone}>{L("Close", "বন্ধ করুন")}</button></>
      : <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy || !selected || (selected.urgency === "own" && !ownNote.trim())} className={ui.primary}
            onClick={() => { if (selected) void onSaveNote(symptomNoteText(selected, ownNote, L.bn)).then(ok => { if (ok) setSaved(true); }); }}>
            {busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : L("Save note", "নোট রাখুন")}
          </button>
          <button type="button" disabled={busy} className={ui.link} onClick={onDone}>{L("Cancel", "বাতিল")}</button>
        </div>}
  </div>;
}

/* ---------------- Document upload ---------------- */

type DocumentRow = { path: string; name: string; createdAt: string | null; size: number | null };

export function DocumentPanel({ onDone }: { onDone: () => void }) {
  const L = useL();
  const [documents, setDocuments] = useState<DocumentRow[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const notEnabled = L(
    "Document storage is not switched on yet, so nothing was saved. Your file stays with you — please keep the original report safe.",
    "ডকুমেন্ট রাখার ব্যবস্থা এখনো চালু হয়নি, তাই কিছু সংরক্ষণ হয়নি। ফাইলটি আপনার কাছেই আছে — মূল রিপোর্টটি যত্নে রাখুন।");

  const bangla = L.bn;
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/jibonrekha/documents", { cache: "no-store" });
      const result = await response.json().catch(() => null) as { documents?: DocumentRow[]; code?: string } | null;
      if (response.ok && result?.documents) { setDocuments(result.documents); setUnavailable(false); return; }
      if (result?.code === "not-enabled") { setUnavailable(true); setDocuments([]); return; }
      throw new Error("load failed");
    } catch { setError(bangla ? "আপনার ডকুমেন্ট আনা যায়নি। আবার চেষ্টা করুন।" : "Your documents could not be loaded. Try again."); }
  }, [bangla]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function upload(file: File) {
    const check = checkDocument(file);
    if (!check.ok) {
      setError(check.reason === "too-large"
        ? L("That file is larger than 10 MB. Nothing was saved.", "ফাইলটি ১০ মেগাবাইটের বড়। কিছু সংরক্ষণ হয়নি।")
        : L("Choose a PDF or a photo (JPG, PNG, WebP or HEIC). Nothing was saved.", "PDF অথবা ছবি (JPG, PNG, WebP বা HEIC) বেছে নিন। কিছু সংরক্ষণ হয়নি।"));
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/jibonrekha/documents", { method: "POST", body });
      const result = await response.json().catch(() => null) as { saved?: boolean; code?: string } | null;
      if (response.ok && result?.saved) {
        setMessage(L("Saved to your account. It was not sent to anyone.", "আপনার অ্যাকাউন্টে সংরক্ষিত হয়েছে। কাউকে পাঠানো হয়নি।"));
        await load();
      } else if (result?.code === "not-enabled") { setUnavailable(true); setError(notEnabled); }
      else setError(L("Nothing was saved. Check the file and try again.", "কিছু সংরক্ষণ হয়নি। ফাইলটি দেখে আবার চেষ্টা করুন।"));
    } catch { setError(L("Saving was not confirmed. Check your connection and try again.", "সংরক্ষণ নিশ্চিত হয়নি। সংযোগ দেখে আবার চেষ্টা করুন।")); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }

  async function remove(path: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/jibonrekha/documents", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }),
      });
      if (response.ok) { setMessage(L("Document deleted.", "ডকুমেন্টটি মুছে ফেলা হয়েছে।")); await load(); }
      else setError(L("The document could not be deleted. Try again.", "ডকুমেন্টটি মোছা যায়নি। আবার চেষ্টা করুন।"));
    } catch { setError(L("The document could not be deleted. Try again.", "ডকুমেন্টটি মোছা যায়নি। আবার চেষ্টা করুন।")); }
    finally { setBusy(false); }
  }

  return <div className="grid gap-4">
    <p className="text-pro-muted">{L(
      "Keep a report or document in your own account. Only you can open it here; nothing is sent to anyone.",
      "রিপোর্ট বা ডকুমেন্ট নিজের অ্যাকাউন্টে রাখুন। এখানে শুধু আপনিই খুলতে পারবেন; কাউকে কিছু পাঠানো হয় না।")}</p>
    {unavailable && <p role="alert" className="rounded-field border border-pro-warning bg-pro-warning-soft p-4">{notEnabled}</p>}
    <label className={ui.field}>{L("Report or document file", "রিপোর্ট বা ডকুমেন্টের ফাইল")}
      <span className={ui.hint}>{L("PDF or photo, up to 10 MB.", "PDF অথবা ছবি, সর্বোচ্চ ১০ মেগাবাইট।")}</span>
      <input ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"
        disabled={busy} className={ui.input}
        onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    </label>
    {busy && <p role="status">{L("Working…", "কাজ চলছে…")}</p>}
    {error && <p role="alert" className="font-semibold text-pro-danger">{error}</p>}
    {message && <p role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-4">{message}</p>}
    {documents !== null && !unavailable && <section className="grid gap-2" aria-label={L("Your documents", "আপনার ডকুমেন্ট")}>
      <h3 className="text-lg font-semibold">{L("Your documents", "আপনার ডকুমেন্ট")}</h3>
      {documents.length ? <ul>{documents.map(doc => <li key={doc.path} className="jr-history-list-item">
        <p className="flex items-center gap-2 font-semibold [overflow-wrap:anywhere]"><FileText className="size-4 shrink-0" aria-hidden="true" />{doc.name || documentDisplayName(doc.path)}</p>
        {doc.createdAt && <p className="text-sm text-pro-muted">{new Intl.DateTimeFormat(L.bn ? "bn-BD" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(new Date(doc.createdAt))} · {L("only in your account", "শুধু আপনার অ্যাকাউন্টে")}</p>}
        <button type="button" disabled={busy} className={`${ui.link} w-fit`} onClick={() => void remove(doc.path)}>
          {L("Delete document", "ডকুমেন্ট মুছে ফেলুন")}<span className="sr-only"> · {doc.name}</span>
        </button>
      </li>)}</ul>
      : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">{L("No documents yet.", "এখনও কোনো ডকুমেন্ট নেই।")}</p>}
    </section>}
    <button type="button" disabled={busy} className={`${ui.secondary} w-fit`} onClick={onDone}>{L("Close", "বন্ধ করুন")}</button>
  </div>;
}

/* ---------------- Weekly letter card (journey area) ---------------- */

export function WeeklyLetterCard({ week, nextVisit, savedQuestion, asOf }: {
  week: number;
  nextVisit: { date: string; title: string } | null;
  savedQuestion: string | null;
  asOf: string;
}) {
  const L = useL();
  const letter = weeklyLetterCard({ week, nextVisit, savedQuestion, asOf, hideSize: false });
  if (!letter) return null;
  const lines = L.bn ? letter.lines.bn : letter.lines.en ?? letter.lines.bn;
  const linesLang = !L.bn && letter.lines.en ? "en" : "bn";
  return <section className="jr-week-card grid gap-2" aria-labelledby="jr-weekly-letter-title" data-weekly-letter>
    <h2 id="jr-weekly-letter-title" className="flex items-center gap-2 text-xl font-semibold">
      <Mail className="size-5 text-pro-primary" aria-hidden="true" />{L("Weekly letter", "সাপ্তাহিক চিঠি")}
    </h2>
    <div className="grid gap-2" lang={linesLang}>{lines.map(line => <p key={line}>{line}</p>)}</div>
    {letter.savedQuestion && <p>{L("Your saved question:", "আপনার রাখা প্রশ্ন:")} <q>{letter.savedQuestion}</q></p>}
    <div><ReadAloudButton sensitive text={[...lines, letter.savedQuestion ?? ""].join(" ")}
      language={linesLang} label={L("Listen to the letter", "চিঠিটি শুনুন")} /></div>
    <p className="text-sm text-pro-muted" lang={linesLang}>{linesLang === "bn"
      ? "নিয়মে লেখা, এআই নয়। আকারের তুলনা শুধু আন্দাজ, চিকিৎসকের যাচাই বাকি।"
      : "Written from fixed templates, not AI. The size comparison is only a rough idea; clinician review is pending."}</p>
  </section>;
}
