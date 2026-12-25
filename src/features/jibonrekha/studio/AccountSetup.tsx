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
import { useL } from "../use-l";

const stages = [
  ["pregnancy", Baby, "I am pregnant", "আমি গর্ভবতী", "See your baby's growth week by week", "শিশুর বৃদ্ধি সপ্তাহে সপ্তাহে দেখুন"],
  ["baby", Milk, "My baby is born", "আমার শিশু জন্মেছে", "Your own recovery and your baby's care", "নিজের সেরে ওঠা আর শিশুর যত্ন"],
  ["pre", Heart, "I am thinking of having a baby", "শিশু নেওয়ার কথা ভাবছি", "Take care of your own body", "নিজের শরীরের খেয়াল রাখুন"],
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
  const L = useL();
  const num = (n: number) => new Intl.NumberFormat(L.bn ? "bn-BD" : "en-GB").format(n);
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
  const titles = [L("Which time are you in now?", "আপনি এখন কোন সময়ে আছেন?"), path === "pregnancy" ? L("Do you know when your baby will come?", "শিশু কবে আসবে, জানেন?") : L("Tell us about your baby", "শিশুর কথা বলুন"),
    L("Will you bring in phone or watch records automatically?", "ফোন বা ঘড়ির হিসাব নিজে থেকে আনবেন?"), previewWeek !== null ? L("This is your baby, this week", "এই আপনার শিশু, এই সপ্তাহে") : L("All ready", "সব তৈরি")];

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
  }}><ArrowLeft size={19} aria-hidden="true" />{L("Back", "পেছনে")}</button>;

  return <section className="jr-setup" aria-labelledby="jr-setup-title">
    <div className="jr-setup-dots" aria-hidden="true">{[0, 1, 2, 3].map(index => <i key={index} data-reached={index <= step} />)}</div>
    <p className="text-sm font-semibold text-pro-muted">{L(`Step ${num(step + 1)}/4`, `ধাপ ${number.format(step + 1)}/৪`)}</p>
    <h1 id="jr-setup-title" ref={heading} tabIndex={-1}>{titles[step]}</h1>
    {step === 0 && <>
      <div className="flex flex-wrap items-center gap-2 text-pro-muted"><p>{L("Choose one. It can be changed later.", "একটা বেছে নিন। পরে বদলানো যায়।")}</p><ReadAloudButton compact language={L.bn ? "bn" : "en"} label={L("Listen", "শুনুন")} text={L("Which time are you in now? I am pregnant, my baby is born, or I am thinking of having a baby. Choose one.", "আপনি এখন কোন সময়ে আছেন? আমি গর্ভবতী, আমার শিশু জন্মেছে, অথবা শিশু নেওয়ার কথা ভাবছি। একটা বেছে নিন।")} /></div>
      <div className="jr-setup-choices">
        {stages.map(([value, Icon, titleEn, titleBn, hintEn, hintBn]) => <button key={value} type="button" className="jr-action-row" onClick={() => {
          setPath(value);
          if (draft?.type !== value) setDraft(null);
          go(value === "pre" ? 2 : 1);
        }}><span className="jr-row-icon"><Icon size={31} aria-hidden="true" /></span><span><b>{L(titleEn, titleBn)}</b><small>{L(hintEn, hintBn)}</small></span></button>)}
      </div>
      <button type="button" onClick={() => onDone()} className={`${ui.link} w-fit`}>{L("I do not want to say now", "এখন বলতে চাই না")}</button>
    </>}
    <div hidden={step !== 1 || path !== "pregnancy"}>
      <p className="mb-4 text-pro-muted">{L("Whatever you know is enough.", "যেটা জানেন, সেটা দিলেই হবে।")}</p>
      <PregnancySetup wizard today={today} busy={busy} onBack={() => go(0)} onBirth={() => { setPath("baby"); go(1); }}
        onSave={(_, record) => { setDraft({ type: "pregnancy", record }); go(2); }} />
    </div>
    <div hidden={step !== 1 || path !== "baby"}>
      <form className="grid gap-4" onSubmit={event => {
        event.preventDefault();
        if (!birthDate || birthDate > today) return;
        const label = String(new FormData(event.currentTarget).get("label") ?? "").trim() || L("My baby", "আমার শিশু");
        setDraft({ type: "baby", record: { label, birthDate, pregnancyId: null } });
        go(2);
      }}>
        <label className={ui.field}>{L("Baby's name (optional)", "শিশুর নাম (না দিলেও হবে)")}<input name="label" maxLength={100} placeholder={L("For example: Muna", "যেমন: মুনা")} className={ui.input} /></label>
        <label className={ui.field}>{L("Date of birth", "জন্মের তারিখ")}
          <input type="date" className={ui.input} max={today} required aria-invalid={birthDate > today || undefined} aria-describedby={birthDate > today ? "jr-setup-birth-date-error" : undefined} value={birthDate} onChange={event => setBirthDate(event.target.value)} />
        </label>
        {birthDate > today && <p id="jr-setup-birth-date-error" role="status" className="text-pro-danger">{L("Give a date of birth today or before today.", "জন্মের তারিখ আজ বা তার আগে দিন।")}</p>}
        <p className="text-sm text-pro-muted">{L("If twins, you can add another later.", "যমজ হলে পরে আরেকজন যোগ করতে পারবেন।")}</p>
        <div className="flex flex-wrap gap-3">{back}<button type="submit" disabled={!birthDate || busy} className={`${ui.primary} jr-clay-button`}>{L("Continue →", "এগিয়ে যান →")}</button></div>
      </form>
    </div>
    {step === 2 && <>
      <p className="text-pro-muted">{L("If you connect Google Health, sleep, walking, heart rate and weight will come in by themselves every day. You will not have to write them.", "Google Health যুক্ত করলে ঘুম, হাঁটা, হৃদস্পন্দন আর ওজন প্রতিদিন নিজে আসবে। আপনাকে লিখতে হবে না।")}</p>
      <ul className="grid gap-2">{(L.bn ? ["শুধু পড়া হয়, আপনার ফোনে কিছু বদলায় না", "কাউকে পাঠানো হয় না", "যখন খুশি বন্ধ করা যায়"] : ["Only read; nothing on your phone changes", "Not sent to anyone", "Can be turned off whenever you wish"]).map(text =>
        <li key={text} className="flex items-start gap-2"><Check size={18} className="mt-0.5 shrink-0 text-pro-success" aria-hidden="true" />{text}</li>)}</ul>
      <div className="jr-setup-choices jr-setup-google-choices">
        <button type="button" className="jr-action-row" disabled={busy} aria-expanded={showConnect} onClick={() => setShowConnect(value => !value)}>
          <span className="jr-row-icon"><Watch size={22} aria-hidden="true" /></span><span><b>{L("Yes, connect Google Health", "হ্যাঁ, Google Health যুক্ত করুন")}</b><small>{google ? L("It will take a minute", "এক মিনিট লাগবে") : L("Google Health is not enabled in this environment", "Google Health এই পরিবেশে চালু নেই")}</small></span>
        </button>
        {smartwatch && <button type="button" className="jr-action-row" disabled={busy} onClick={() => void saveDraft().then(saved => { if (saved) onDone("wellbeing"); })}>
          <span className="jr-row-icon"><Watch size={22} aria-hidden="true" /></span><b>{L("Connect a smartwatch", "স্মার্টওয়াচ সংযোগ করুন")}</b>
        </button>}
        <button type="button" className="jr-action-row" disabled={busy} onClick={() => go(3)}>
          <span className="jr-row-icon"><PenLine size={22} aria-hidden="true" /></span><span><b>{resumed ? L("Continue", "এগিয়ে যান") : L("Not now, I will write it myself", "এখন না, নিজে লিখব")}</b><small>{L("Can be connected later from the 'Health' page", "পরে ‘স্বাস্থ্য’ পাতা থেকে যুক্ত করা যাবে")}</small></span>
        </button>
      </div>
      {!google && showConnect && <p role="status">{L("Google Health cannot be connected now. You can write sleep and steps yourself.", "Google Health এখন যুক্ত করা যাচ্ছে না। ঘুম ও পদক্ষেপ নিজে লিখে রাখতে পারেন।")}</p>}
      {google && showConnect && <div className="jr-google-card grid gap-3">
        {!stored && draft && <p className="text-sm text-pro-muted">{L("Before going to Google, the information you gave will be saved in your account.", "Google-এ যাওয়ার আগে আপনার দেওয়া তথ্য অ্যাকাউন্টে সংরক্ষণ হবে।")}</p>}
        <ConnectedWellbeing {...google} beforeAuthorize={async () => {
          if (!await saveDraft()) { heading.current?.scrollIntoView({ block: "start" }); return false; }
          onAuthorize();
          return true;
        }} />
      </div>}
      {!stored && back}
    </>}
    {step === 3 && <>
      <p className="text-pro-muted">{previewWeek === null ? L("From now you will find everything on today's page.", "এখন থেকে আজকের পাতায় সব পাবেন।") : L("Drag with your finger to turn it. It will change every week.", "আঙুল দিয়ে টেনে ঘোরান। প্রতি সপ্তাহে বদলাবে।")}</p>
      {previewWeek !== null && <BabyStage week={previewWeek} action={<button type="button" className="jr-stage-primary" disabled={busy} onClick={() => void saveDraft().then(saved => { if (saved) onDone("journey"); })}><Baby size={19} aria-hidden="true" />{L("See it bigger", "বড় করে দেখুন")}</button>} />}
      <div className="jr-setup-finish flex flex-wrap gap-3">{!stored && back}<button type="button" disabled={busy} className={`${ui.primary} jr-clay-button flex-1`}
        onClick={() => void saveDraft().then(saved => { if (saved) onDone(); })}><Check size={20} aria-hidden="true" />{busy ? L("Saving…", "সংরক্ষণ হচ্ছে…") : L("Start", "শুরু করুন")}</button></div>
    </>}
  </section>;
}
