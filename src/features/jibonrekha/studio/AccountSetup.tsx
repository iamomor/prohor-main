"use client";

import { useRef, useState } from "react";
import { ArrowLeft, Check, PenLine, Watch } from "lucide-react";
import { Baby, Milk, Heart } from "./PrototypeIcons";
import { ReadAloudButton } from "@/features/adapt";
import { accountJourney } from "../account-journey";
import { ConnectedWellbeing } from "../google-health/ConnectedWellbeing";
import { ui } from "../jibonrekha-ui";
import { BabyStage } from "./BabyStage";
import { PregnancySetup } from "./PregnancySetup";

const stages = [
  ["pregnancy", Baby, "আমি গর্ভবতী", "শিশুর বৃদ্ধি সপ্তাহে সপ্তাহে দেখুন"],
  ["baby", Milk, "আমার শিশু জন্মেছে", "নিজের সেরে ওঠা আর শিশুর যত্ন"],
  ["pre", Heart, "শিশু নেওয়ার কথা ভাবছি", "নিজের শরীরের খেয়াল রাখুন"],
] as const;
type Path = (typeof stages)[number][0];
export type SetupRecord =
  | { type: "pregnancy"; record: { label: string; estimatedDueDate: string | null; lastMenstrualPeriodDate: string | null } }
  | { type: "baby"; record: { label: string; birthDate: string; pregnancyId: null } };
const number = new Intl.NumberFormat("bn-BD");

export function AccountSetup({ today, busy, week, google, smartwatch, resumed, onSave, onAuthorize, onDone }: {
  today: string;
  busy: boolean;
  week: number | null;
  google?: { automatic: boolean; initialResult?: string };
  smartwatch: boolean;
  resumed: boolean;
  onSave: (draft: SetupRecord) => Promise<boolean>;
  onAuthorize: () => void;
  onDone: (area?: "today" | "journey" | "wellbeing") => void;
}) {
  const [step, setStep] = useState(resumed ? 2 : 0);
  const [path, setPath] = useState<Path>(week !== null ? "pregnancy" : "pre");
  const [draft, setDraft] = useState<SetupRecord | null>(null);
  const [birthDate, setBirthDate] = useState("");
  const [showConnect, setShowConnect] = useState(resumed);
  const [stored, setStored] = useState(resumed);
  const recording = useRef<Promise<boolean> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const preview = draft?.type === "pregnancy" ? accountJourney({
    estimated_due_date: draft.record.estimatedDueDate, last_menstrual_period_date: draft.record.lastMenstrualPeriodDate,
  }, today) : null;
  const previewWeek = preview?.weeks ?? week;
  const titles = ["আপনি এখন কোন সময়ে আছেন?", path === "pregnancy" ? "শিশু কবে আসবে, জানেন?" : "শিশুর কথা বলুন",
    "ফোন বা ঘড়ির হিসাব নিজে থেকে আনবেন?", previewWeek !== null ? "এই আপনার শিশু, এই সপ্তাহে" : "সব তৈরি"];

  function go(next: number) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function saveDraft() {
    if (stored || !draft) return true;
    recording.current ??= onSave(draft).then(saved => {
      if (saved) setStored(true);
      else recording.current = null;
      return saved;
    }, () => {
      recording.current = null;
      return false;
    });
    return recording.current;
  }

  const back = <button type="button" className={`${ui.link} w-fit`} disabled={busy} onClick={() => {
    if (step === 3) go(2);
    else if (step === 2) { setShowConnect(false); go(path === "pre" ? 0 : 1); }
    else go(0);
  }}><ArrowLeft size={19} aria-hidden="true" />পেছনে</button>;

  return <section className="jr-setup" aria-labelledby="jr-setup-title">
    <div className="jr-setup-dots" aria-hidden="true">{[0, 1, 2, 3].map(index => <i key={index} data-reached={index <= step} />)}</div>
    <p className="text-sm font-semibold text-pro-muted">ধাপ {number.format(step + 1)}/৪</p>
    <h1 id="jr-setup-title" ref={heading} tabIndex={-1}>{titles[step]}</h1>
    {step === 0 && <>
      <div className="flex flex-wrap items-center gap-2 text-pro-muted"><p>একটা বেছে নিন। পরে বদলানো যায়।</p><ReadAloudButton compact language="bn" label="শুনুন" text="আপনি এখন কোন সময়ে আছেন? আমি গর্ভবতী, আমার শিশু জন্মেছে, অথবা শিশু নেওয়ার কথা ভাবছি। একটা বেছে নিন।" /></div>
      <div className="jr-setup-choices">
        {stages.map(([value, Icon, title, hint]) => <button key={value} type="button" className="jr-action-row" onClick={() => {
          setPath(value);
          if (draft?.type !== value) setDraft(null);
          go(value === "pre" ? 2 : 1);
        }}><span className="jr-row-icon"><Icon size={31} aria-hidden="true" /></span><span><b>{title}</b><small>{hint}</small></span></button>)}
      </div>
      <button type="button" onClick={() => onDone()} className={`${ui.link} w-fit`}>এখন বলতে চাই না</button>
    </>}
    <div hidden={step !== 1 || path !== "pregnancy"}>
      <p className="mb-4 text-pro-muted">যেটা জানেন, সেটা দিলেই হবে।</p>
      <PregnancySetup wizard today={today} busy={busy} onBack={() => go(0)} onBirth={() => { setPath("baby"); go(1); }}
        onSave={(_, record) => { setDraft({ type: "pregnancy", record }); go(2); }} />
    </div>
    <div hidden={step !== 1 || path !== "baby"}>
      <form className="grid gap-4" onSubmit={event => {
        event.preventDefault();
        if (!birthDate || birthDate > today) return;
        const label = String(new FormData(event.currentTarget).get("label") ?? "").trim() || "আমার শিশু";
        setDraft({ type: "baby", record: { label, birthDate, pregnancyId: null } });
        go(2);
      }}>
        <label className={ui.field}>শিশুর নাম (না দিলেও হবে)<input name="label" maxLength={100} placeholder="যেমন: মুনা" className={ui.input} /></label>
        <label className={ui.field}>জন্মের তারিখ
          <input type="date" className={ui.input} max={today} required aria-invalid={birthDate > today || undefined} aria-describedby={birthDate > today ? "jr-setup-birth-date-error" : undefined} value={birthDate} onChange={event => setBirthDate(event.target.value)} />
        </label>
        {birthDate > today && <p id="jr-setup-birth-date-error" role="status" className="text-pro-danger">জন্মের তারিখ আজ বা তার আগে দিন।</p>}
        <p className="text-sm text-pro-muted">যমজ হলে পরে আরেকজন যোগ করতে পারবেন।</p>
        <div className="flex flex-wrap gap-3">{back}<button type="submit" disabled={!birthDate || busy} className={`${ui.primary} jr-clay-button`}>এগিয়ে যান →</button></div>
      </form>
    </div>
    {step === 2 && <>
      <p className="text-pro-muted">Google Health যুক্ত করলে ঘুম, হাঁটা, হৃদস্পন্দন আর ওজন প্রতিদিন নিজে আসবে। আপনাকে লিখতে হবে না।</p>
      <ul className="grid gap-2">{["শুধু পড়া হয়, আপনার ফোনে কিছু বদলায় না", "কাউকে পাঠানো হয় না", "যখন খুশি বন্ধ করা যায়"].map(text =>
        <li key={text} className="flex items-start gap-2"><Check size={18} className="mt-0.5 shrink-0 text-pro-success" aria-hidden="true" />{text}</li>)}</ul>
      <div className="jr-setup-choices jr-setup-google-choices">
        <button type="button" className="jr-action-row" disabled={busy} aria-expanded={showConnect} onClick={() => setShowConnect(value => !value)}>
          <span className="jr-row-icon"><Watch size={22} aria-hidden="true" /></span><span><b>হ্যাঁ, Google Health যুক্ত করুন</b><small>{google ? "এক মিনিট লাগবে" : "Google Health এই পরিবেশে চালু নেই"}</small></span>
        </button>
        {smartwatch && <button type="button" className="jr-action-row" disabled={busy} onClick={() => void saveDraft().then(saved => { if (saved) onDone("wellbeing"); })}>
          <span className="jr-row-icon"><Watch size={22} aria-hidden="true" /></span><b>স্মার্টওয়াচ সংযোগ করুন</b>
        </button>}
        <button type="button" className="jr-action-row" disabled={busy} onClick={() => go(3)}>
          <span className="jr-row-icon"><PenLine size={22} aria-hidden="true" /></span><span><b>{resumed ? "এগিয়ে যান" : "এখন না, নিজে লিখব"}</b><small>পরে ‘স্বাস্থ্য’ পাতা থেকে যুক্ত করা যাবে</small></span>
        </button>
      </div>
      {!google && showConnect && <p role="status">Google Health এখন যুক্ত করা যাচ্ছে না। ঘুম ও পদক্ষেপ নিজে লিখে রাখতে পারেন।</p>}
      {google && showConnect && <div className="jr-google-card grid gap-3">
        {!stored && draft && <p className="text-sm text-pro-muted">Google-এ যাওয়ার আগে আপনার দেওয়া তথ্য অ্যাকাউন্টে সংরক্ষণ হবে।</p>}
        <ConnectedWellbeing {...google} beforeAuthorize={async () => {
          if (!await saveDraft()) { heading.current?.scrollIntoView({ block: "start" }); return false; }
          onAuthorize();
          return true;
        }} />
      </div>}
      {!stored && back}
    </>}
    {step === 3 && <>
      <p className="text-pro-muted">{previewWeek === null ? "এখন থেকে আজকের পাতায় সব পাবেন।" : "আঙুল দিয়ে টেনে ঘোরান। প্রতি সপ্তাহে বদলাবে।"}</p>
      {previewWeek !== null && <BabyStage week={previewWeek} action={<button type="button" className="jr-stage-primary" disabled={busy} onClick={() => void saveDraft().then(saved => { if (saved) onDone("journey"); })}><Baby size={19} aria-hidden="true" />বড় করে দেখুন</button>} />}
      <div className="jr-setup-finish flex flex-wrap gap-3">{!stored && back}<button type="button" disabled={busy} className={`${ui.primary} jr-clay-button flex-1`}
        onClick={() => void saveDraft().then(saved => { if (saved) onDone(); })}><Check size={20} aria-hidden="true" />{busy ? "সংরক্ষণ হচ্ছে…" : "শুরু করুন"}</button></div>
    </>}
  </section>;
}
