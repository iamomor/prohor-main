"use client";

import Link from "next/link";
import { KitImageInput, useKitPhotoSession, emptyKitPhotoSession } from "./KitImageInput";
import { AccountKit } from "./AccountKit";
import { ArrowRight, BookOpen, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AccessPreferencesControl } from "@/components/accessibility/AccessPreferencesControl";
import { demoUser, getDemoWorkspace, saveDemoObservation } from "@/features/jibonrekha/demo-health";
import { DateField } from "@/features/jibonrekha/DateField";
import "./bujhi.css";
import "./bujhi-reference.css";
import { calendarDate, dhakaToday } from "@/features/jibonrekha/records-model";
import { explainKit, retestWindow, type KitPick, type Timing, type Window } from "./kit-result";

type Step = "timing" | "urgent" | "start" | "context" | "reading" | "mark" | "result" | "guide" | "states" | "text" | "note" | "saved";
type KitType = "strip" | "digital";
const primary = "inline-flex min-h-12 max-w-full items-center justify-center rounded-field bg-pro-primary px-5 py-3 text-center font-semibold text-pro-on-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus disabled:opacity-55";
const secondary = "inline-flex min-h-12 max-w-full items-center justify-center rounded-field border border-pro-control-border bg-pro-elevated px-5 py-3 text-center font-semibold text-pro-primary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus";
const card = "rounded-card border border-pro-border bg-pro-elevated p-5 sm:p-6";
const actions = "flex flex-wrap items-center justify-between gap-3 border-t border-pro-border pt-4";
const field = "min-h-12 w-full rounded-field border border-pro-control-border bg-pro-bg px-3 py-2 text-pro-text focus-visible:outline-3 focus-visible:outline-pro-focus";
const sourceTest = "https://www.nhs.uk/pregnancy/trying-for-a-baby/doing-a-pregnancy-test/";
const sourceUrgent = "https://www.nhs.uk/conditions/ectopic-pregnancy/symptoms/";
const sourceRepeat = "https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/pregnancy-test-beta-hcg/";

const stripChoices: { id: KitPick; title: string; detail: string }[] = [
  { id: "two", title: "C ও T—দুটি রেখা", detail: "নির্দেশনার সময়ের মধ্যে দুটি রেখা দেখেছি" },
  { id: "faint", title: "C ও ফিকে T রেখা", detail: "T রেখাটি হালকা বা অস্পষ্ট" },
  { id: "one", title: "শুধু C রেখা", detail: "T রেখা দেখিনি" },
  { id: "none", title: "C রেখা নেই", detail: "T থাকুক বা না থাকুক, C নেই" },
  { id: "unsure", title: "নিশ্চিত নই", detail: "রেখা বা অক্ষর স্পষ্ট বোঝা যাচ্ছে না" },
];
const digitalChoices: { id: KitPick; title: string; detail: string }[] = [
  { id: "dpos", title: "Pregnant লেখা", detail: "ডিজিটাল পর্দায় এভাবেই লেখা আছে" },
  { id: "dneg", title: "Not pregnant লেখা", detail: "ডিজিটাল পর্দায় এভাবেই লেখা আছে" },
  { id: "unsure", title: "নিশ্চিত নই", detail: "লেখা দেখা যাচ্ছে না বা বুঝতে পারছি না" },
];
const pickText: Record<KitPick, string> = {
  two: "C ও T—দুটি রেখা", faint: "C ও ফিকে T রেখা", one: "শুধু C রেখা", none: "C রেখা নেই",
  dpos: "ডিজিটালে Pregnant লেখা", dneg: "ডিজিটালে Not pregnant লেখা", unsure: "চিহ্ন স্পষ্ট নয়",
};

/** One radio row: selected state = thicker border + tint (never colour alone), whole row is the hit area. */
function Choice({ name, checked, onChange, title, detail, drawing }: { name: string; checked: boolean; onChange: () => void; title: string; detail?: string; drawing?: KitPick }) {
  return <label className={`flex min-h-14 ${detail ? "items-start" : "items-center"} gap-3 rounded-field p-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-pro-focus ${checked ? "border-2 border-pro-primary bg-pro-surface-2" : "border border-pro-control-border bg-pro-elevated hover:bg-pro-surface"}`}>
    <input type="radio" name={name} checked={checked} onChange={onChange} className={`size-6 shrink-0 accent-pro-primary ${detail ? "mt-0.5" : ""}`} />
    {drawing && <KitSketch pick={drawing} />}<span className="min-w-0"><span className="block font-semibold">{title}</span>{detail && <span className="block text-sm text-pro-muted">{detail}</span>}</span>
  </label>;
}

function Question({ legend, hint, children }: { legend: string; hint?: string; children: React.ReactNode }) {
  return <fieldset className="grid min-w-0 gap-3"><legend className="mb-1 text-lg font-semibold">{legend}</legend>{hint && <p className="-mt-1 text-sm text-pro-muted">{hint}</p>}{children}</fieldset>;
}

function KitSketch({ pick }: { pick: KitPick }) {
  if (pick === "dpos" || pick === "dneg") return <div role="img" aria-label={pickText[pick]} className="flex min-h-20 items-center justify-center rounded-field border-2 border-pro-control-border bg-pro-bg px-4 font-semibold" lang="en">{pick === "dpos" ? "Pregnant" : "Not pregnant"}</div>;
  return <div role="img" aria-label={pickText[pick]} className="flex min-h-20 max-w-48 items-center justify-center gap-8 rounded-field border-2 border-pro-control-border bg-pro-bg px-4 text-pro-primary">
    <span className="grid justify-items-center gap-1"><span className={`h-9 w-1 border-l-4 ${pick === "none" || pick === "unsure" ? "border-dashed opacity-35" : "border-solid"}`} /><span className="text-xs font-semibold">C</span></span>
    <span className="grid justify-items-center gap-1"><span className={`h-9 w-1 border-l-4 ${pick === "faint" ? "border-dashed" : "border-solid"} ${pick === "two" || pick === "faint" ? "" : "opacity-20"}`} /><span className="text-xs font-semibold">T</span></span>
  </div>;
}

function UrgentHelp({ prominent = false }: { prominent?: boolean }) {
  return <aside aria-label="জরুরি লক্ষণ ও সাহায্য" className={`grid min-w-0 gap-3 rounded-card border p-5 [overflow-wrap:anywhere] ${prominent ? "border-pro-danger bg-pro-danger-soft" : "border-pro-border bg-pro-elevated"}`}>
    <h2 className="flex items-start gap-2 text-lg font-semibold"><TriangleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-pro-danger" />জরুরি লক্ষণ থাকলে অপেক্ষা করবেন না</h2>
    <p>এক পাশে তীব্র তলপেট ব্যথা, বেশি রক্তপাত, অজ্ঞান লাগা বা অজ্ঞান হওয়া, অথবা কাঁধের আগায় ব্যথা থাকলে কিটের ফল যা-ই দেখাক, দ্রুত জরুরি চিকিৎসা নিন।</p>
    <div className="flex flex-wrap gap-2"><a href="tel:999" className={`${secondary} w-full`}>বাংলাদেশে জরুরি সেবা ৯৯৯</a><Link href="/safety" className="inline-flex min-h-11 items-center font-semibold text-pro-primary underline">সহায়তার তথ্য</Link></div>
    <p className="text-sm">বাংলাদেশের বাইরে থাকলে স্থানীয় জরুরি নম্বরে কল করুন।</p>
    <a href={sourceUrgent} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-fit items-center text-sm text-pro-primary underline">NHS · জরুরি লক্ষণের উৎস</a>
  </aside>;
}

const stepNames = ["কিট", "সময় ও লক্ষণ", "যা দেখেছেন", "পরের কাজ"];
const stepIndex = (step: Step) => step === "context" ? 0 : step === "reading" ? 1 : step === "mark" ? 2 : step === "result" || step === "note" || step === "saved" ? 3 : -1;

/** Step count in words (never only bars or colour); names show from sm up, the current one always shows. */
function Progress({ step, onRestart }: { step: Step; onRestart: () => void }) {
  const index = stepIndex(step);
  return <div className="grid gap-3">
    <div className="flex items-center justify-between gap-3"><p className="font-semibold text-pro-muted">ধাপ {["১", "২", "৩", "৪"][index]} / ৪ · {stepNames[index]}</p><button type="button" onClick={onRestart} className="min-h-11 rounded-field px-2 font-semibold text-pro-primary underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">আবার শুরু</button></div>
    <ol aria-label="কিট বোঝার ধাপ" className="grid grid-cols-4 gap-2 text-sm font-semibold">
      {stepNames.map((name, at) => <li key={name} aria-current={index === at ? "step" : undefined} className={`grid gap-1.5 ${at <= index ? "text-pro-text" : "text-pro-muted"}`}><span aria-hidden="true" className={`h-1.5 rounded-pill ${at <= index ? "bg-pro-primary" : "bg-pro-control-border/40"}`} /><span className={index === at ? "" : "sr-only sm:not-sr-only"}>{name}</span></li>)}
    </ol>
  </div>;
}

export function KitExperience({ mode = "demo" }: { mode?: "demo" | "account" }) {
  return mode === "account" ? <AccountKit /> : <DemoKitExperience mode={mode} />;
}

function DemoKitExperience({ mode }: { mode: "demo" | "account" }) {
  const photoSession = useKitPhotoSession();
  const [step, setStep] = useState<Step>(mode === "account" ? "context" : "start");
  const [kitType, setKitType] = useState<KitType | "">("");
  const [timing, setTiming] = useState<Timing | "">("");
  const [window, setWindow] = useState<Window | "">("");
  const [urgent, setUrgent] = useState<boolean | null>(null);
  const [pick, setPick] = useState<KitPick | "">("");
  const [testDate, setTestDate] = useState("");
  const [episodeId, setEpisodeId] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [workspace, setWorkspace] = useState<ReturnType<typeof getDemoWorkspace> | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(true);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    globalThis.addEventListener("online", update); globalThis.addEventListener("offline", update);
    const initial = globalThis.setTimeout(() => { update(); if (mode === "demo") { try { setWorkspace(getDemoWorkspace()); } catch { setError("ডেমো রেকর্ড পড়া যায়নি। আগের তথ্য বদলানো হয়নি।"); } } }, 0);
    return () => { globalThis.clearTimeout(initial); globalThis.removeEventListener("online", update); globalThis.removeEventListener("offline", update); };
  }, [mode]);

  function go(next: Step) { setError(""); setNotice(""); setStep(next); requestAnimationFrame(() => heading.current?.focus()); }
  function restart() { photoSession[1](emptyKitPhotoSession()); setKitType(""); setTiming(""); setWindow(""); setUrgent(null); setPick(""); setTestDate(""); setEpisodeId(""); setAgreed(false); go("start"); }
  const result = kitType && timing && window && (pick || urgent) ? explainKit({ pick: pick || "unsure", timing, window, urgentSymptoms: urgent === true }) : null;
  const showPlan = result && !result.urgentFirst && result.retest && result.key !== "invalid" && result.key !== "unclear";
  const plan = showPlan && calendarDate(testDate) ? retestWindow(new Date(`${testDate}T12:00:00`), result.retest!.afterHours) : null;
  const format = (date: Date) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium" }).format(date);

  function saveNote() {
    if (mode !== "demo" || !workspace || !result || result.urgentFirst || !pick || !agreed || !episodeId || !calendarDate(testDate) || testDate > dhakaToday()) {
      setError("তারিখ, গর্ভকাল ও সম্মতি মিলিয়ে দেখুন। ভবিষ্যতের তারিখ বা অসম্পূর্ণ তথ্য সংরক্ষণ হবে না।"); return;
    }
    if (!workspace.episodes.some(item => item.id === episodeId)) { setError("গর্ভকালটি পাওয়া যায়নি। আবার বেছে নিন।"); return; }
    try {
      saveDemoObservation({ id: crypto.randomUUID(), pregnancyId: episodeId, recordType: "mother", recordId: workspace.profile.id,
        label: "ঘরে করা pregnancy kit — নিজের নোট", value: `কিটে দেখা: ${pickText[pick]}; ${window === "in" ? "নির্দেশনার সময়ের মধ্যে পড়া" : window === "late" ? "নির্দেশনার সময়ের পরে পড়া" : "পড়ার সময় নিশ্চিত নয়"}.`, unit: "", observedAt: testDate,
        source: "self_reported", category: "general_notes", notes: "নিজের বলা তথ্য; ছবি বা চিকিৎসকের নিশ্চিতকরণ নয়।", enteredBy: demoUser.id });
      go("saved"); setNotice("এই ডিভাইসের বিস্তারিত জীবনরেখা ডেমোতে নিজের নোট হিসেবে সংরক্ষিত। সার্ভারে বা কাউকে পাঠানো হয়নি।");
    } catch { setError("সংরক্ষণ নিশ্চিত হয়নি। আপনার বাছাইগুলো এই পাতায় আছে; আবার চেষ্টা করুন।"); }
  }

  const questions: Step[] = ["context", "timing", "reading", "urgent", "mark"];
  const questionIndex = questions.indexOf(step);
  const title: Record<Step, string> = { timing: "মাসিকের সময় কোথায়?", urgent: "এখন কি এর কোনোটি হচ্ছে?", start: "কিটের ফল বুঝি", context: mode === "account" ? "কোন ধরনের কিট?" : "কোন কিট, কখন পরীক্ষা?", reading: mode === "account" ? "কখন ফল দেখেছেন?" : "কখন পড়েছেন, কোনো জরুরি লক্ষণ আছে?", mark: "কিটে কী দেখেছেন?", result: "আপনি যা দেখেছেন", guide: "কিট বোঝার ছোট গাইড", states: "সব অবস্থার ব্যাখ্যা", text: "লেখায় কিটের চিহ্ন", note: "নিজের নোট রাখবেন?", saved: "নোট রাখার ফল" };
  return <div lang="bn" className={mode === "demo" ? "min-h-dvh bg-pro-bg text-pro-text" : "bujhi-ui kit-screen text-pro-text"}>
    {mode === "demo" && <header className="border-b border-pro-border px-4 py-3"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2 font-semibold"><Link href="/" className="text-lg text-pro-primary">প্রহর</Link><span className="border-l border-pro-border pl-2">বুঝি · কিট</span></div><div className="flex flex-wrap items-center gap-2"><AccessPreferencesControl compact /><Link href="/safety" className={`${secondary} text-sm`}>জরুরি সহায়তা</Link></div></div></header>}
    {mode === "demo" && <p className="border-b border-pro-info bg-pro-info-soft px-4 py-2 text-center text-sm font-semibold text-pro-info">কাল্পনিক ডেমো · এখানে আসল রোগীর তথ্য লিখবেন না</p>}
    <div className={mode === "demo" ? "mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 pb-20 sm:px-6" : "mx-auto grid w-full max-w-6xl gap-6 pb-10"}>
      {mode === "demo" && <nav aria-label="বুঝি-তে ফিরে যান"><Link href="/demo/bujhi" className="inline-flex min-h-11 items-center font-semibold text-pro-primary underline">← রিপোর্ট বুঝি</Link></nav>}
      <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-5">
        {mode === "account" && questionIndex >= 0 ? <div className="flow-top"><div className="prog" aria-hidden="true">{questions.map((key, i) => <i key={key} className={i <= questionIndex ? "on" : ""} />)}</div><span>প্রশ্ন {["১","২","৩","৪","৫"][questionIndex]} / ৫</span></div> : stepIndex(step) >= 0 ? <Progress step={step} onRestart={restart} /> : step !== "start" && <div className="flex justify-end"><button type="button" onClick={restart} className="min-h-11 rounded-field px-2 font-semibold text-pro-primary underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">আবার শুরু</button></div>}
        {step !== "start" && <header className="grid gap-1"><p className="font-semibold text-pro-primary">বুঝি · ঘরে করা pregnancy kit</p><h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold leading-tight">{title[step]}</h1></header>}
        {!online && <p role="status" className="rounded-field border border-pro-warning bg-pro-warning-soft p-4 text-pro-warning">ইন্টারনেট নেই। নির্দেশনা পড়া যায়; ডেমো নোট শুধু এই ডিভাইসে রাখা যায়। কোনো reminder পাঠানো হবে না।</p>}
        {error && <p role="alert" className="rounded-field border border-pro-danger bg-pro-danger-soft p-4 text-pro-danger">{error}</p>}
        {notice && <p role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-4 text-pro-success">{notice}</p>}

        {step === "start" && <><section className="grid gap-5 rounded-hero border border-pro-border bg-pro-surface p-5 sm:p-8"><p className="font-semibold text-pro-primary">বুঝি · ঘরে করা pregnancy kit</p><h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold leading-tight">{title[step]}</h1><p className="max-w-[60ch] text-lg">আপনার কিটে যা দেখছেন, কয়েকটি ছোট প্রশ্নে মিলিয়ে নিন। এখানে ছবি লাগে না; কোনো ফল নিজে থেকে রেকর্ডে যাবে না।</p><ol className="grid gap-3 border-y border-pro-border py-5 sm:grid-cols-3" aria-label="যেভাবে কাজ করে">{["কিট ও সময় জানান", "যা দেখছেন মিলিয়ে নিন", "পরের কাজ জানুন"].map((label, index) => <li key={label} className="flex items-start gap-2"><span className="grid size-7 shrink-0 place-items-center rounded-pill bg-pro-elevated text-sm font-semibold text-pro-primary">{["১", "২", "৩"][index]}</span><span>{label}</span></li>)}</ol><button type="button" onClick={() => go("context")} className={`${primary} gap-3 sm:w-fit sm:min-w-48`}>শুরু করি<ArrowRight className="size-4" aria-hidden="true" /></button></section><nav aria-label="আরও জানুন" className="grid gap-2"><h2 className="text-base font-semibold text-pro-muted">শুরুর আগে দেখতে পারেন</h2><div className="flex flex-wrap gap-x-5 gap-y-1"><button type="button" onClick={() => go("guide")} className="inline-flex min-h-12 items-center gap-2 rounded-field font-semibold text-pro-primary underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-pro-focus">কিট বোঝার গাইড</button><button type="button" onClick={() => go("text")} className="inline-flex min-h-12 items-center gap-2 rounded-field font-semibold text-pro-primary underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-pro-focus">সব চিহ্ন লেখায়</button><button type="button" onClick={() => go("states")} className="inline-flex min-h-12 items-center gap-2 rounded-field font-semibold text-pro-primary underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-pro-focus">সব অবস্থা</button></div></nav></>}

        {(step === "context" || step === "timing") && <div className={`${card} grid gap-6`}>{step === "context" && <Question legend="কিটের ধরন">{([{ id: "strip", label: "রেখা দেখা যায় (C / T)" }, { id: "digital", label: "পর্দায় লেখা দেখা যায়" }] as const).map(option => <Choice key={option.id} name="kit-type" checked={kitType === option.id} onChange={() => { setKitType(option.id); setPick(""); }} title={option.label} />)}</Question>}{(mode === "demo" || step === "timing") && <Question legend="মাসিকের তুলনায় কখন পরীক্ষা করেছেন?">{([{ id: "after", label: "মাসিকের নির্ধারিত দিন পেরিয়েছে" }, { id: "before", label: "নির্ধারিত দিনের আগে" }, { id: "irreg", label: "তারিখ জানা নেই বা মাসিক অনিয়মিত" }] as const).map(option => <Choice key={option.id} name="kit-timing" checked={timing === option.id} onChange={() => setTiming(option.id)} title={option.label} />)}</Question>}<div className={actions}><button type="button" onClick={() => go(step === "timing" ? "context" : mode === "account" ? "start" : "start")} className={secondary}>পেছনে</button><button type="button" onClick={() => mode === "account" && step === "context" ? (kitType ? go("timing") : setError("একটি উত্তর বেছে নিন।")) : kitType && timing ? go("reading") : setError("কিটের ধরন ও সময়—দুটিই বেছে নিন।")} className={`${primary} min-w-44`}>পরের ধাপ</button></div></div>}

        {(step === "reading" || step === "urgent") && <><div className={`${card} grid gap-6`}>{step === "reading" && <Question legend="নির্দেশনায় যে সময় লেখা আছে, তার মধ্যে ফল পড়েছেন?">{([{ id: "in", label: "হ্যাঁ, নির্দিষ্ট সময়ের মধ্যে" }, { id: "late", label: "না, সময় পেরোনোর পরে" }, { id: "na", label: "নিশ্চিত নই" }] as const).map(option => <Choice key={option.id} name="read-window" checked={window === option.id} onChange={() => setWindow(option.id)} title={option.label} />)}</Question>}{(mode === "demo" || step === "urgent") && <Question legend="এখন কি জরুরি লক্ষণ আছে?" hint="এক পাশে তীব্র তলপেট ব্যথা, বেশি রক্তপাত, অজ্ঞান লাগা বা কাঁধের আগায় ব্যথা।">{[{ value: true, label: "হ্যাঁ, এর একটি আছে" }, { value: false, label: "না, এখন নেই" }].map(option => <Choice key={String(option.value)} name="urgent" checked={urgent === option.value} onChange={() => setUrgent(option.value)} title={option.label} />)}</Question>}<div className={actions}><button type="button" onClick={() => go(step === "urgent" ? "reading" : mode === "account" ? "timing" : "context")} className={secondary}>পেছনে</button><button type="button" onClick={() => mode === "account" && step === "reading" ? (window ? go("urgent") : setError("একটি উত্তর বেছে নিন।")) : window && urgent !== null ? go(urgent ? "result" : "mark") : setError("পড়ার সময় ও জরুরি লক্ষণের প্রশ্ন—দুটির উত্তর দিন।")} className={`${primary} min-w-44`}>পরের ধাপ</button></div></div></>}

        {step === "mark" && <><div className={`${card} grid gap-5`}><p>ছবির রং বা গাঢ়ত্ব দেখে অ্যাপ সিদ্ধান্ত নেয় না। আপনার কিটের নির্দেশনার সঙ্গে মিলিয়ে বেছে নিন।</p><KitImageInput session={photoSession} /><Question legend="আপনি যা দেখেছেন">{(kitType === "digital" ? digitalChoices : stripChoices).map(option => <Choice key={option.id} name="kit-pick" checked={pick === option.id} onChange={() => setPick(option.id)} title={option.title} detail={option.detail} drawing={mode === "account" ? option.id : undefined} />)}</Question><div className={actions}><button type="button" onClick={() => go(mode === "account" ? "urgent" : "reading")} className={secondary}>পেছনে</button><button type="button" onClick={() => pick ? go("result") : setError("কিটে যা দেখেছেন সেটি বেছে নিন।")} className={`${primary} min-w-44`}>পরের কাজ দেখুন</button></div></div></>}

        {step === "result" && result && <>{result.urgentFirst ? <><p role="status" className="rounded-field border border-pro-danger bg-pro-danger-soft p-4 font-semibold text-pro-danger">জরুরি লক্ষণের কথা বলেছেন। কিটের চিহ্নের জন্য অপেক্ষা করবেন না।</p><UrgentHelp prominent /><button type="button" onClick={() => go("reading")} className={secondary}>উত্তর বদলাব</button></> : <><div className={`${card} grid gap-4`}><p className="font-semibold text-pro-primary">আপনার বলা তথ্য · চিকিৎসকের নিশ্চিতকরণ নয়</p>{pick && <KitSketch pick={pick} />}<h2 className="text-2xl font-semibold">কিটে দেখা: {pick && pickText[pick]}</h2>{result.key === "invalid" ? <p>C রেখা না থাকলে স্ট্রিপের ফল ব্যবহার করবেন না। নতুন কিট নিয়ে তার নির্দেশনা মেনে আবার পরীক্ষা করুন।</p> : result.key === "unclear" ? <p>চিহ্ন পরিষ্কার না হলে অনুমান করবেন না। নতুন কিটের নির্দেশনা মেনে আবার দেখুন, অথবা স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন।</p> : result.key === "positive" || result.key === "faint" ? <p>নির্দেশনার সময়ের মধ্যে এই চিহ্ন দেখা গেলে স্বাস্থ্যকর্মীর সঙ্গে নিশ্চিত করুন। শুধু এই পর্দা থেকে গর্ভাবস্থা বা তার অবস্থান নির্ণয় করা যায় না।</p> : <p>শুধু C রেখা বা “Not pregnant” দেখা গেছে। খুব আগে পরীক্ষা করলে এই ফল দিয়ে সম্ভাবনা পুরোপুরি বাদ দেওয়া যায় না।</p>}{result.caution === "late_read" && <p className="rounded-field border border-pro-warning bg-pro-warning-soft p-3 font-semibold">সময় পার হওয়ার পরে দেখা চিহ্ন ধরে সিদ্ধান্ত নেবেন না। নতুন কিটের নির্দেশনা মেনে আবার পরীক্ষা করুন।</p>}{result.caution === "no_window" && <p className="rounded-field border border-pro-warning bg-pro-warning-soft p-3 font-semibold">কখন পড়েছেন নিশ্চিত না হলে চিহ্নের অর্থ নিশ্চিত নয়। নতুন কিট ব্যবহার করুন।</p>}{result.caution === "too_early" && <p>নির্ধারিত দিনের আগে পরীক্ষা করেছেন; কয়েক দিন পর আবার দেখার কথা ভাবুন।</p>}{result.caution === "irregular" && <p>মাসিক অনিয়মিত হলে সময় ধরে বোঝা কঠিন। শেষ অনিরাপদ সহবাসের অন্তত ২১ দিন পর পরীক্ষার সময় সম্পর্কে NHS-এর নির্দেশনা দেখুন।</p>}</div><section className={`${card} grid gap-3`}><h2 className="text-xl font-semibold">এখন কী করতে পারেন</h2><ol className="list-decimal space-y-2 pl-5"><li>কিটের নিজস্ব নির্দেশনায় পড়ার সময় ও চিহ্ন মিলিয়ে নিন।</li><li>{result.key === "invalid" || result.key === "unclear" || result.caution === "late_read" || result.caution === "no_window" ? "নতুন কিটে আবার পরীক্ষা করুন; চিহ্ন অস্পষ্ট থাকলে স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন।" : result.key === "negative" || result.key === "faint" ? "প্রয়োজনে কয়েক দিন পরে নতুন কিটে আবার পরীক্ষা করুন।" : "ফল নিয়ে স্বাস্থ্যকর্মীর সঙ্গে নিশ্চিত করুন।"}</li><li>ব্যথা, রক্তপাত বা অজ্ঞান লাগলে ফলের অপেক্ষা না করে সাহায্য নিন।</li></ol>{showPlan && <div className="rounded-field bg-pro-surface p-4"><h3 className="font-semibold">আবার পরীক্ষার সময় ভাবুন</h3><p className="text-sm">৪৮–৭২ ঘণ্টা একটি তথ্যভিত্তিক উদাহরণ; কিটের নির্দেশনা ও স্বাস্থ্যকর্মীর পরামর্শ আগে মানুন। কোনো reminder সেট হবে না।</p>{mode === "demo" ? <label className="grid gap-2 font-semibold">কিট ব্যবহারের তারিখ<input type="date" value={testDate} max={dhakaToday()} onChange={event => setTestDate(event.target.value)} className={field} /></label> : <DateField name="testDate" label="কিট ব্যবহারের তারিখ" value={testDate} max={dhakaToday()} onChange={setTestDate} />}{plan && <p role="status" className="mt-2">সম্ভাব্য সময়: {format(plan.earliest)} থেকে {format(plan.latest)}। এটি শুধু এই পাতায় দেখানো হচ্ছে।</p>}</div>}<a href={sourceTest} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-fit items-center text-sm text-pro-primary underline">NHS · পরীক্ষার তথ্য</a>{showPlan && <a href={sourceRepeat} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-fit items-center text-sm text-pro-primary underline">NHS Gloucestershire · আবার পরীক্ষার সময়</a>}</section><div className="flex flex-wrap gap-2">{mode === "demo" && <button type="button" onClick={() => go("note")} className={primary}>ইচ্ছে হলে নিজের নোট রাখি</button>}<button type="button" onClick={() => go("mark")} className={secondary}>চিহ্ন বদলাই</button><button type="button" onClick={() => go("guide")} className="inline-flex min-h-12 items-center gap-2 rounded-field font-semibold text-pro-primary underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-pro-focus">কিটের গাইড</button></div>{mode === "account" && <div className={card}><p>এই পথ অ্যাকাউন্টে কিটের ফল সংরক্ষণ করে না। ইচ্ছে হলে নিজের রেকর্ডে আলাদা নোট লিখতে পারেন।</p><Link href="/app/jibonrekha" className={`${secondary} mt-3`}>জীবনরেখায় যান</Link></div>}</>}</>}

        {step === "note" && <><p>এটি বাধ্যতামূলক নয়। শুধু আপনার বাছা চিহ্নের একটি <strong>নিজের বলা নোট</strong> ডেমো রেকর্ডে যাবে; কোনো ছবি, diagnosis বা reminder যাবে না।</p><div className={`${card} grid gap-3`}><h2 className="text-xl font-semibold">ঠিক যা রাখা হবে</h2><p>কিটে দেখা: {pick && pickText[pick]}; {window === "in" ? "নির্দেশনার সময়ের মধ্যে পড়া" : window === "late" ? "নির্দেশনার সময়ের পরে পড়া" : "পড়ার সময় নিশ্চিত নয়"}।</p><p>উৎস: নিজের বলা তথ্য · চিকিৎসক নিশ্চিত করেননি · শুধু এই ডিভাইসে।</p></div><label className="grid gap-2 font-semibold">কিট ব্যবহারের সঠিক তারিখ<input type="date" value={testDate} max={dhakaToday()} onChange={event => setTestDate(event.target.value)} className={field} /></label><label className="grid gap-2 font-semibold">কোন গর্ভকালের সঙ্গে নোট রাখবেন?<select value={episodeId} onChange={event => setEpisodeId(event.target.value)} className={field}><option value="">বেছে নিন</option>{workspace?.episodes.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><p className="text-sm text-pro-muted">এই ডেমো রেকর্ডে বর্তমান বা অতীত গর্ভকাল থাকতে পারে; সঠিকটি নিজে বেছে নিন। নতুন গর্ভাবস্থা এখানে তৈরি হচ্ছে না।</p><label className={`${card} flex items-start gap-3 font-semibold`}><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} className="mt-1 size-6 shrink-0" />আমি দেখেছি। এই কাল্পনিক তথ্য শুধু এই ডিভাইসের ডেমো রেকর্ডে রাখতে চাই।</label><div className="flex flex-wrap gap-2"><button type="button" onClick={saveNote} disabled={!agreed} className={primary}>নিজের নোট রাখুন</button><button type="button" onClick={() => go("result")} className={secondary}>নোট রাখব না</button></div></>}

        {step === "saved" && <><p role="status" className="rounded-field border border-pro-success bg-pro-success-soft p-5 font-semibold text-pro-success">{notice || "এই ডিভাইসে নিজের নোট সংরক্ষিত। কাউকে পাঠানো হয়নি।"}</p><Link href="/demo/jibonrekha/records" className={primary}>জীবনরেখার বিস্তারিত নথিতে দেখুন</Link><button type="button" onClick={restart} className={secondary}>আরেকটি কিটের চিহ্ন বুঝি</button></>}

        {step === "guide" && <><p>এই গাইড তথ্য বোঝার জন্য। নিজের কিটের প্যাকেটের নির্দেশনাই চিহ্ন ও পড়ার সময় ঠিক করে।</p><section className={`${card} grid gap-4`}><h2 className="text-xl font-semibold">রেখাযুক্ত স্ট্রিপ</h2><div className="grid gap-3 sm:grid-cols-2">{stripChoices.map(option => <div key={option.id} className="rounded-field bg-pro-surface p-3"><KitSketch pick={option.id} /><h3 className="mt-2 font-semibold">{option.title}</h3><p>{option.detail}</p></div>)}</div></section><section className={`${card} grid gap-3`}><h2 className="text-xl font-semibold">ডিজিটাল কিট</h2><p>পর্দায় লেখা হুবহু পড়ুন। লেখা পরিষ্কার না হলে অনুমান করবেন না।</p><div className="grid gap-3 sm:grid-cols-2"><KitSketch pick="dpos" /><KitSketch pick="dneg" /></div></section><section className={`${card} grid gap-2`}><h2 className="text-xl font-semibold">কেন বিভ্রান্তি হতে পারে?</h2><p>খুব আগে পরীক্ষা করলে বা কিটের নির্দেশনার সময় না মেনে পড়লে ফল বোঝা কঠিন হতে পারে। C রেখা না থাকলে নতুন কিট নিন।</p><a href={sourceTest} target="_blank" rel="noreferrer" className="inline-flex min-h-11 w-fit items-center text-sm text-pro-primary underline">NHS · পরীক্ষার তথ্য</a></section><button type="button" onClick={() => go(kitType ? "context" : "start")} className={primary}>কিট মিলিয়ে দেখি</button></>}

        {step === "text" && <><p>চিত্র ছাড়াই সব চিহ্ন ও করণীয় এখানে লেখা আছে। ফল বোঝার জন্য ছবি দেখা বা রং আলাদা করতে হবে না।</p><dl className={`${card} grid gap-3`}>{[...stripChoices, ...digitalChoices.filter(item => item.id !== "unsure")].map(option => <div key={option.id} className="border-b border-pro-border pb-3"><dt className="font-semibold">{option.title}</dt><dd>{option.detail}</dd></div>)}</dl><button type="button" onClick={() => go("context")} className={primary}>প্রশ্ন শুরু করি</button></>}

        {step === "states" && <><p>প্রতিটি সম্ভাব্য অবস্থায় কী হবে, সংক্ষেপে দেখুন। এগুলো আপনার ফলের দাবি নয়।</p>{[["সময় পেরিয়ে পড়া", "পরের চিহ্নকে নিশ্চিত ধরা হবে না; নতুন কিটে আবার দেখুন।"], ["C রেখা নেই", "স্ট্রিপের ফল ব্যবহার করবেন না; নতুন কিট নিন।"], ["চিহ্ন অস্পষ্ট", "অনুমান না করে নতুন কিট বা স্বাস্থ্যকর্মীর সাহায্য নিন।"], ["জরুরি লক্ষণ", "কিটের ফল যাই হোক, জরুরি চিকিৎসার পথ আগে দেখানো হবে।"], ["ইন্টারনেট নেই", "এই গাইড দেখা যাবে; কোনো সার্ভার sync বা reminder-এর দাবি নেই।"], ["নোট রাখা যায়নি", "বাছাই পাতায় থাকবে; আগের রেকর্ড বদলাবে না।"], ["অ্যাকাউন্টে সংরক্ষণ", "এই নতুন পথ এখন অ্যাকাউন্টে কিটের নোট সংরক্ষণ করে না।"]].map(([name, detail]) => <section key={name} className={card}><h2 className="font-semibold">{name}</h2><p className="mt-1">{detail}</p></section>)}<button type="button" onClick={() => go("context")} className={primary}>প্রশ্ন শুরু করি</button></>}

        <p className="border-t border-pro-border pt-4 text-sm text-pro-muted">এটি তথ্যভিত্তিক সহায়তা; কিটের ছবি পড়া, গর্ভাবস্থা নির্ণয়, চিকিৎসক নিশ্চিতকরণ বা স্বয়ংক্রিয় reminder নয়।</p>
        </div>
        <div className="grid min-w-0 gap-4">
          {!(step === "result" && result?.urgentFirst) && <UrgentHelp />}
          <aside className="grid gap-3 rounded-card border border-pro-border bg-pro-surface p-5" aria-label="আপনার তথ্যের নিয়ন্ত্রণ">
            <ShieldCheck aria-hidden="true" className="size-6 text-pro-primary" />
            <h2 className="text-lg font-semibold">আপনার তথ্য, আপনার সিদ্ধান্ত</h2>
            <p className="text-pro-muted">এই প্রশ্নগুলোর উত্তর নিজে থেকে কোথাও সংরক্ষিত বা কাউকে পাঠানো হয় না।</p>
            {step !== "start" && step !== "result" && step !== "guide" && <button type="button" onClick={() => go("guide")} className="inline-flex min-h-12 items-center gap-2 text-left font-semibold text-pro-primary underline"><BookOpen aria-hidden="true" className="size-5 shrink-0" />কিটের গাইড</button>}
          </aside>
        </div>
      </div>
    </div>
  </div>;
}
