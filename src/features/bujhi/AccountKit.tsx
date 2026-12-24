"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Clock, FileText, FlaskConical, HandHeart, Info, Pencil, Phone, RotateCcw, TriangleAlert } from "./BujhiIcons";
import { AppDialog } from "@/components/ui/AppDialog";
import { DateField } from "@/features/jibonrekha/DateField";
import { dhakaToday, calendarDate } from "@/features/jibonrekha/records-model";
import { explainKit, retestWindow, type KitPick, type Timing, type Window } from "./kit-result";
import { kitCautionCopy, kitResultCopy } from "./kit-copy";
import { KitImageInput, useKitPhotoSession, emptyKitPhotoSession } from "./KitImageInput";
import { KitPhotoWorkspace } from "./KitPhotoWorkspace";
import { useLanguage } from "@/i18n/use-language";
import "./bujhi.css";
import "./bujhi-reference.css";

const digits = (n: number) => String(n).replace(/[0-9]/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]);
const names: Record<KitPick, string> = {
  two: "C ও T—দুটি রেখা", faint: "C ও ফিকে T রেখা", one: "শুধু C রেখা", none: "C রেখা নেই",
  unsure: "চিহ্ন স্পষ্ট নয়", dpos: "ডিজিটালে Pregnant লেখা", dneg: "ডিজিটালে Not pregnant লেখা",
};

export function KitDrawing({ pick, digital = false }: { pick: KitPick; digital?: boolean }) {
  if (digital && pick === "unsure") return <span className="lcd q" aria-hidden="true">? ? ?</span>;
  if (pick === "dpos" || pick === "dneg") return <span className="lcd" aria-hidden="true" lang="en">{pick === "dpos" ? "Pregnant" : "Not pregnant"}</span>;
  const control = pick === "none" ? "" : pick === "unsure" ? "x" : "l";
  const test = pick === "two" ? "l" : pick === "faint" ? "f" : pick === "none" || pick === "unsure" ? "x" : "";
  return <span className="strip" aria-hidden="true"><span className="win"><i className={control} /><i className={test} /></span><span className="ct"><span>C</span><span>T</span></span></span>;
}

function Choice({ name, value, checked, onSelect, title, detail, icon }: {
  name: string; value: string; checked: boolean; onSelect: () => void; title: string; detail?: string; icon: ReactNode;
}) {
  return <label className="choice">
    <input type="radio" name={name} value={value} checked={checked} onChange={onSelect} />
    <span className="tile sm" aria-hidden="true">{icon}</span>
    <span><b>{title}</b>{detail && <small>{detail}</small>}</span>
    <span className="tick" aria-hidden="true"><Check /></span>
  </label>;
}

export function AccountKit() {
  const photoSession = useKitPhotoSession();
  const [manual,setManual]=useState(false);
  const {t}=useLanguage();
  const photoRoot=useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [guide, setGuide] = useState<"guide" | "text" | "states" | null>(null);
  const [guideTrigger, setGuideTrigger] = useState<HTMLButtonElement | null>(null);
  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<"strip" | "digital" | "">("");
  const [timing, setTiming] = useState<Timing | "">("");
  const [window, setWindow] = useState<Window | "">("");
  const [urgent, setUrgent] = useState<boolean | null>(null);
  const [pick, setPick] = useState<KitPick | "">("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(manual)heading.current?.focus();else photoRoot.current?.querySelector("h1")?.focus();},[manual]);
  const go = (next: number) => { setError(""); setStep(next); requestAnimationFrame(() => heading.current?.focus()); };
  const complete = [!!kind, !!timing, !!window, urgent !== null, !!pick][step - 1];
  function next() {
    if (!complete) { setError("একটি উত্তর বেছে নিন।"); return; }
    go(step === 4 && urgent ? 6 : step + 1);
  }
  function restart() {
    photoSession[1](emptyKitPhotoSession());
    setKind(""); setTiming(""); setWindow(""); setUrgent(null); setPick(""); setDate(""); go(1);
  }
  const outcome = kind && timing && window && (pick || urgent) ? explainKit({ pick: pick || "unsure", timing, window, urgentSymptoms: urgent === true }) : null;
  const plan = outcome && !outcome.urgentFirst && outcome.retest && !["invalid", "unclear"].includes(outcome.key);
  const dates = plan && calendarDate(date) ? retestWindow(new Date(date + "T12:00:00"), [48, 72]) : null;
  const format = (date: Date) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "long" }).format(date);
  const title = ["কোন ধরনের কিট?", "মাসিকের সময় কোথায়?", "কখন ফল দেখেছেন?", "এখন কি এর কোনোটি হচ্ছে?", kind === "digital" ? "পর্দায় কী লেখা?" : "জানালায় কী দেখছেন?"][step - 1];
  const help = [
    "প্যাকেটে বা কিটের গায়ে দেখুন।", "এতে বোঝা যায় পরীক্ষা খুব আগে হলো কি না।",
    "প্যাকেটে লেখা সময়, সাধারণত কয়েক মিনিট।",
    "এক পাশে তীব্র তলপেট ব্যথা, বেশি রক্তপাত, অজ্ঞান লাগা বা অজ্ঞান হওয়া, অথবা কাঁধের আগায় ব্যথা।",
    "ছবির পাশে লেখাও আছে। যেটা আপনার কিটের মতো, সেটা বাছুন।",
  ][step - 1];
  return <><div ref={photoRoot} hidden={manual}><KitPhotoWorkspace onManual={()=>setManual(true)} /></div><div hidden={!manual}><div className="bujhi-ui account-kit" lang="bn"><button type="button" className="btn s" onClick={()=>setManual(false)}>{t({en:"Back to photo assistance",bn:"ছবির সহায়তায় ফিরুন"})}</button><div className="focus-screen">
    {step < 6 && <>
      <div className="flow-top"><div className="prog" aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <i key={n} className={n <= step ? "on" : ""} />)}</div><span className="stepn">প্রশ্ন {digits(step)} / ৫</span></div>
      <fieldset>
        <legend className="sr-only">{title}</legend>
        <h1 className="q-title" ref={heading} tabIndex={-1}>{title}</h1><p className="q-help">{help}</p>
        {step === 5 && <KitImageInput session={photoSession} />}
        <div className={step === 5 ? "kitpic" : "choices"}>
          {step === 1 && <><Choice name="kit-type" value="strip" checked={kind === "strip"} onSelect={() => { setKind("strip"); setPick(""); }} title="রেখাযুক্ত স্ট্রিপ বা কার্ড" detail="C আর T লেখা জানালায় রেখা আসে" icon={<FlaskConical />} /><Choice name="kit-type" value="digital" checked={kind === "digital"} onSelect={() => { setKind("digital"); setPick(""); }} title="ডিজিটাল কিট" detail="পর্দায় লেখা আসে" icon={<FileText />} /></>}
          {step === 2 && ([["after", "মাসিকের নির্ধারিত দিন পেরিয়ে গেছে"], ["before", "তার আগেই পরীক্ষা করেছি"], ["irreg", "তারিখ জানি না, বা মাসিক অনিয়মিত"]] as const).map(([value, title]) => <Choice key={value} name="timing" value={value} checked={timing === value} onSelect={() => setTiming(value)} title={title} icon={<Clock />} />)}
          {step === 3 && ([["in", "নির্দেশনার সময়ের মধ্যে"], ["late", "সময় পেরিয়ে অনেক পরে"], ["na", "নিশ্চিত নই"]] as const).map(([value, title]) => <Choice key={value} name="read-window" value={value} checked={window === value} onSelect={() => setWindow(value)} title={title} icon={value === "in" ? <Check /> : <Clock />} />)}
          {step === 4 && <><Choice name="urgent" value="no" checked={urgent === false} onSelect={() => setUrgent(false)} title="না, এগুলোর কোনোটি নেই" icon={<Check />} /><Choice name="urgent" value="yes" checked={urgent === true} onSelect={() => setUrgent(true)} title="হ্যাঁ, একটি বা বেশি আছে" detail="কিটের ফল যা-ই হোক, আগে সাহায্য নিন" icon={<TriangleAlert />} /></>}
          {step === 5 && (kind === "digital" ? ["dpos", "dneg", "unsure"] : ["two", "faint", "one", "none", "unsure"]).map(value => {
            const option = value as KitPick;
            return <label className="kp" key={option}><input type="radio" name="kit-pick" checked={pick === option} onChange={() => setPick(option)} /><KitDrawing pick={option} digital={kind === "digital"} /><b>{option === "unsure" ? "নিশ্চিত নই" : option === "dpos" ? "Pregnant লেখা" : option === "dneg" ? "Not pregnant লেখা" : names[option]}</b><small>{option === "none" ? "C জায়গাতেও রেখা নেই" : option === "faint" ? "T রেখা হালকা" : option === "one" ? "T জায়গায় কিছু নেই" : option === "unsure" ? (kind === "digital" ? "লেখা দেখা যাচ্ছে না বা বুঝতে পারছি না" : "দেখে বোঝা যাচ্ছে না") : option === "two" ? "দুটি রেখাই দেখা যাচ্ছে" : "ডিজিটাল পর্দায় এভাবেই লেখা আছে"}</small></label>;
          })}
        </div>
      </fieldset>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="flow-nav"><button className="btn g" onClick={() => step === 1 ? router.push("/app/bujhi") : go(step - 1)}><ArrowLeft />{step === 1 ? "ফিরে যান" : "আগের প্রশ্ন"}</button><div className="row"><button className="btn p lg" aria-disabled={!complete} onClick={next}>{step === 5 ? "মানে দেখুন" : "পরের প্রশ্ন"}<ArrowRight /></button></div></div>
      <p className="safe-line"><TriangleAlert />ব্যথা বা রক্তপাত হলে <Link className="link" href="/safety">জরুরি সাহায্য</Link></p>
    </>}
    {step === 6 && outcome?.urgentFirst && <>
      <div className="result urgent-result" role="status"><span className="small">জরুরি</span><h1 className="h-l" ref={heading} tabIndex={-1}>কিটের চিহ্নের জন্য অপেক্ষা করবেন না</h1><p>আপনি জরুরি লক্ষণের কথা বলেছেন। এখনই সাহায্য নিন।</p><div className="row"><a className="btn d lg" href="tel:999"><Phone />৯৯৯-এ কল করুন</a><Link className="btn s" href="/safety">অন্য সাহায্য</Link></div></div>
      <div className="flow-nav"><button className="btn g" onClick={() => go(4)}><ArrowLeft />উত্তর বদলাব</button></div>
    </>}
    {step === 6 && outcome && !outcome.urgentFirst && pick && <>
      <div className={"result " + kitResultCopy[outcome.key][0]} role="status"><div className="saw"><KitDrawing pick={pick} digital={kind === "digital"} /><span>আপনি বলেছেন: <b>{names[pick]}</b></span></div><h1 className="h-l" ref={heading} tabIndex={-1}>{kitResultCopy[outcome.key][1]}</h1><p>{kitResultCopy[outcome.key][2]}</p>{outcome.caution && <div className="note w"><Clock /><span>{kitCautionCopy[outcome.caution]}</span></div>}</div>
      {plan && <section className="retest" style={{marginTop:"1rem"}} aria-labelledby="retest-title"><b id="retest-title">কবে আবার পরীক্ষা করবেন</b><div className="f" style={{maxWidth:300}}><DateField name="kitDate" label="যেদিন পরীক্ষা করেছেন" value={date} onChange={setDate} max={dhakaToday()} /></div>{dates ? <p className="window">আবার পরীক্ষা: <b>{format(dates.earliest)}</b> থেকে <b>{format(dates.latest)}</b></p> : <p className="small muted">তারিখ দিলে ৪৮–৭২ ঘণ্টা পরের দিন দুটি হিসাব করে দেখাব।</p>}<p className="small muted"><Info /> কোনো অ্যালার্ম বা রিমাইন্ডার তৈরি হয় না।</p></section>}
      <section className="sec" style={{marginTop:"2rem"}}><h2 className="h-m">এরপর</h2><div className="paths" style={{marginTop:".8rem"}}><Link className="path" href="/app/care"><span className="tile sm"><HandHeart /></span><div><b>স্বাস্থ্যকর্মীর সঙ্গে কথা বলুন</b><small>সংকেত থেকে একজন মানুষকে জানান</small></div><ChevronRight /></Link><Link className="path" href="/app/jibonrekha"><span className="tile sm"><Pencil /></span><div><b>নিজের জন্য নোট লিখুন</b><small>জীবনরেখায় আলাদা নোট · কিট নিজে কিছু রাখে না</small></div><ChevronRight /></Link></div><p className="small muted" style={{marginTop:".8rem"}}><a href="https://www.nhs.uk/pregnancy/trying-for-a-baby/doing-a-pregnancy-test/" target="_blank" rel="noreferrer">সূত্র: NHS · Doing a pregnancy test</a></p></section>
      <div className="flow-nav"><button className="btn g" onClick={() => go(5)}><ArrowLeft />চিহ্ন বদলাব</button><button className="btn s" onClick={restart}><RotateCcw />আবার শুরু</button></div>
    </>}
    <details className="kit-more"><summary>কিটের গাইড, সব চিহ্ন ও অবস্থার ব্যাখ্যা</summary><div className="row">
      {([["guide","কিট বোঝার গাইড"],["text","সব চিহ্ন লেখায়"],["states","সব অবস্থার ব্যাখ্যা"]] as const).map(([view,label]) => <button key={view} className="link" onClick={event => {setGuideTrigger(event.currentTarget);setGuide(view);}}>{label}</button>)}
    </div></details>
    {guide && <AppDialog open labelledBy="kit-guide-title" returnFocusTo={guideTrigger} onClose={() => setGuide(null)}>
      <div className="flex items-center justify-between gap-4"><h2 id="kit-guide-title" className="h-m">{guide === "text" ? "লেখায় কিটের চিহ্ন" : guide === "states" ? "সব অবস্থার ব্যাখ্যা" : "কিট বোঝার ছোট গাইড"}</h2><button className="btn s" onClick={() => setGuide(null)}>বন্ধ করুন</button></div>
      <p>কিটের নিজস্ব নির্দেশনায় পড়ার সময় ও চিহ্ন মিলিয়ে নিন। এই গাইড আপনার ফল নির্ণয় করে না।</p>
      {guide === "states" ? <dl className="grid gap-4 mt-4">{Object.entries(kitResultCopy).map(([key,copy]) => <div key={key}><dt className="font-semibold">{copy[1]}</dt><dd>{copy[2]}</dd></div>)}</dl> : <dl className="grid gap-4 mt-4">{(Object.keys(names) as KitPick[]).map(key => <div key={key} className="flex flex-wrap items-center gap-4">{guide === "guide" && <KitDrawing pick={key} />}<div><dt className="font-semibold">{names[key]}</dt><dd>{key === "none" ? "C রেখা না থাকলে নতুন কিট নিন।" : key === "unsure" ? "চিহ্ন অস্পষ্ট হলে অনুমান করবেন না।" : "নির্দেশনার সময়ের মধ্যে নিজের কিটের চিহ্ন মিলিয়ে নিন।"}</dd></div></div>)}</dl>}
      <div className="grid gap-2 mt-4"><a className="link" href="https://www.nhs.uk/pregnancy/trying-for-a-baby/doing-a-pregnancy-test/" target="_blank" rel="noreferrer">NHS · পরীক্ষার তথ্য</a><a className="link" href="https://www.nhs.uk/conditions/ectopic-pregnancy/symptoms/" target="_blank" rel="noreferrer">NHS · জরুরি লক্ষণের উৎস</a><a className="link" href="https://www.gloshospitals.nhs.uk/our-services/services-we-offer/pathology/tests-and-investigations/pregnancy-test-beta-hcg/" target="_blank" rel="noreferrer">NHS Gloucestershire · আবার পরীক্ষার সময়</a></div>
    </AppDialog>}
  </div></div></div></>;
}
