"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, Baby, Check, ChevronLeft, ChevronRight, FileText, Gauge, Heart, Lock, Maximize2, MessageCircle, Moon, NotebookPen, Pill, RotateCcw, RotateCw, Scale, Shield, Stethoscope, Users, Volume2, Watch, X, ZoomIn, ZoomOut } from "lucide-react";
import { BabyGrowthVisual } from "../BabyGrowthVisual";
import { useL } from "../use-l";

export const bnNum = (n: number, bn = true) => new Intl.NumberFormat(bn ? "bn-BD" : "en").format(n);

export function Speak({ text, label }: { text: string; label?: string }) {
  const t = useL();
  const [live, setLive] = useState("");
  const [speaking, setSpeaking] = useState(false);
  return <>
    <button type="button" className="speak" aria-pressed={speaking} onClick={() => {
      if (!("speechSynthesis" in window)) { setLive(t("Listening is not available on this device.", "এই ডিভাইসে শোনা যাচ্ছে না।")); return; }
      if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return; }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = t.bn ? "bn-BD" : "en";
      u.rate = 0.9;
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(u);
    }}><Volume2 className="i" aria-hidden="true" />{speaking ? t("Stop", "থামুন") : label ?? t("Listen", "শুনুন")}</button>
    <span className="sr" role="status">{live}</span>
  </>;
}

export function ModRow() {
  const t = useL();
  return <div className="modrow">
    <Link href="/app" className="link"><ChevronLeft className="i" aria-hidden="true" />{t("Home", "হোম")}</Link>
    <span className="modpill"><Activity className="i" aria-hidden="true" /><span lang="en">Jibonrekha</span><em>· {t("My pregnancy", "আমার গর্ভাবস্থা")}</em></span>
  </div>;
}

export function Trimline({ weeks, days }: { weeks: number; days: number }) {
  const t = useL();
  const pct = Math.min(100, Math.max(0, ((weeks * 7 + days) / 280) * 100));
  const cur = weeks < 14 ? 0 : weeks < 28 ? 1 : 2;
  const labels = [t("1st trimester", "১ম ত্রৈমাসিক"), t("2nd trimester", "২য় ত্রৈমাসিক"), t("3rd trimester", "৩য় ত্রৈমাসিক")];
  return <div className="trimline" aria-hidden="true">
    <div className="bar"><span className="fill" style={{ width: `${pct}%` }} /><i /><i /><i /></div>
    <div className="lab">{labels.map((l, i) => <span key={l}>{i === cur ? <b>{l} · {t("now", "এখন")}</b> : l}</span>)}</div>
  </div>;
}

export function StageCard({ week, mine = true, big = false, title, description, onBig }: {
  week: number; mine?: boolean; big?: boolean; title: string; description: string; onBig?: () => void;
}) {
  const t = useL();
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const card = useRef<HTMLElement>(null);
  const turn = (d: number) => setRotation(v => Math.max(-60, Math.min(60, v + d)));
  function drag(e: React.PointerEvent<HTMLDivElement>) {
    const x = e.clientX, r = rotation, el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => setRotation(Math.max(-60, Math.min(60, r + (m.clientX - x) * 0.5)));
    const end = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  }
  return <section ref={card} className="stage-card" aria-label={t(`Educational picture for week ${week}. ${description}`, `সপ্তাহ ${bnNum(week)}-এর শিক্ষামূলক ছবি। ${description}`)}>
    <div className="stage-top">
      <span className="glass">{mine ? t(`Your week · ${week}`, `আপনার সপ্তাহ · ${bnNum(week)}`) : t(`Viewing · ${week}`, `দেখছেন · ${bnNum(week)}`)}</span>
      <span className="glass">✋ {t("Drag to turn", "টেনে ঘোরান")}</span>
    </div>
    <div className="stage" role="group" tabIndex={0}
      aria-label={t("Baby picture. Left and right arrow keys turn it.", "শিশুর ছবি। বাম-ডান তীর চাপলে ঘোরে।")}
      onKeyDown={e => { if (e.key === "ArrowLeft") turn(-15); if (e.key === "ArrowRight") turn(15); }}
      onPointerDown={drag} style={{ touchAction: "none", cursor: "grab" }}>
      <div className="svgfb" style={{ transform: `perspective(900px) rotateY(${rotation}deg) scale(${zoom})`, transition: "transform .25s" }}>
        <BabyGrowthVisual week={Math.min(41, Math.max(1, week))} label="" />
      </div>
    </div>
    <div className="stage-bot">
      <p className="t">{title}</p>
      <p>{description}</p>
      <div className="ctrls">
        {!big && onBig && <button type="button" className="ctrl solid" onClick={onBig}><Baby className="i" aria-hidden="true" />{t("View larger", "বড় করে দেখুন")}</button>}
        <button type="button" className="ctrl" aria-label={t("Turn left", "বাঁয়ে ঘোরান")} onClick={() => turn(-25)}><RotateCcw className="i" aria-hidden="true" /></button>
        <button type="button" className="ctrl" aria-label={t("Turn right", "ডানে ঘোরান")} onClick={() => turn(25)}><RotateCw className="i" aria-hidden="true" /></button>
        <button type="button" className="ctrl" aria-label={t("Zoom in", "কাছে আনুন")} onClick={() => setZoom(z => Math.min(1.6, z + 0.15))}><ZoomIn className="i" aria-hidden="true" /></button>
        <button type="button" className="ctrl" aria-label={t("Zoom out", "দূরে নিন")} onClick={() => setZoom(z => Math.max(0.7, z - 0.15))}><ZoomOut className="i" aria-hidden="true" /></button>
        {big && <button type="button" className="ctrl" onClick={() => { void card.current?.requestFullscreen?.().catch(() => {}); }}><Maximize2 className="i" aria-hidden="true" />{t("Full screen", "পুরো পর্দা")}</button>}
        <Speak text={description} />
      </div>
      <p className="note3d">{t("Educational sample. Not an ultrasound or a real picture of your baby. No clinically reviewed 3D model is available yet, so a 2D illustration is shown.", "শিক্ষামূলক নমুনা। আল্ট্রাসাউন্ড বা আপনার শিশুর আসল ছবি নয়। চিকিৎসকের যাচাই করা ৩ডি মডেল এখনো নেই, তাই ২ডি চিত্রণ দেখানো হচ্ছে।")}</p>
    </div>
  </section>;
}

export type GhState = "checking" | "off" | "on" | "partial" | "error" | "unconfigured";
export function RailV4({ ghState, ghLabel, onHealth }: { ghState: GhState; ghLabel: string; onHealth: () => void }) {
  const ghConnected = ghState === "on" || ghState === "partial";
  const t = useL();
  const doors = [
    ["/app/safety", Shield, t("Shonket", "সংকেত"), t("Warning signs and urgent help", "বিপদচিহ্ন ও জরুরি")],
    ["/app/bujhi", FileText, t("Bujhi", "বুঝি"), t("Understand reports", "রিপোর্ট বুঝুন")],
    ["/app/bondhon", Users, t("Bondhon", "বন্ধন"), t("Family and health workers", "পরিবার ও স্বাস্থ্যকর্মী")],
    ["/app/ask", MessageCircle, t("Barta", "বার্তা"), t("Ask a question", "প্রশ্ন জিজ্ঞাসা")],
  ] as const;
  return <>
    <div className="rc">
      <h3>Google Health</h3>
      <p><span className={`state ${ghState === "on" ? "ok" : ""}`}><i aria-hidden="true" />{ghState === "on" ? t("Connected", "যুক্ত") : ghState === "partial" ? t("Partly connected", "আংশিক যুক্ত") : ghState === "checking" ? t("Checking…", "দেখা হচ্ছে…") : ghState === "error" ? t("Reconnect needed", "আবার যুক্ত করা দরকার") : t("Not connected", "যুক্ত নয়")}</span></p>
      <p className="muted">{ghLabel || t("Sleep, walking and heart rate will come by themselves.", "ঘুম, হাঁটা আর হৃদস্পন্দন নিজে থেকে আসবে।")}</p>
      {ghConnected
        ? <button type="button" className="link" onClick={onHealth}>{t("Seven-day account", "সাত দিনের হিসাব")} ›</button>
        : <button type="button" className="btn sm" onClick={onHealth}>{ghState === "error" ? t("Reconnect", "আবার যুক্ত করুন") : t("Connect", "যুক্ত করুন")}</button>}
    </div>
    <div className="rc">
      <h3>{t("Connected in PROHOR", "প্রহরে যুক্ত")}</h3>
      {doors.map(([href, Icon, name, hint]) => <Link key={href} href={href} className="go">
        <span className="ic"><Icon className="i" aria-hidden="true" /></span>
        <span>{name}<small>{hint}</small></span>
        <ChevronRight className="i" aria-hidden="true" />
      </Link>)}
    </div>
    <div className="rc">
      <h3>{t("Never shared from here", "এখান থেকে কখনও শেয়ার হয় না")}</h3>
      {[t("Your diary", "আপনার ডায়েরি"), t("AI conversations", "এআই কথোপকথন"), t("Original files", "মূল ফাইল")].map(x =>
        <p key={x} className="lockrow"><Lock className="i" aria-hidden="true" />{x}</p>)}
    </div>
  </>;
}

export type AddKind = "bp" | "weight" | "measure" | "note" | "visit" | "medicine" | "sleep" | "steps" | "baby-feed" | "baby-sleep" | "baby-diaper" | "baby-growth" | "baby-vaccine" | "baby-milestone";
export function AddSheet({ open, onClose, onPick, afterBirth }: { open: boolean; onClose: () => void; onPick: (k: AddKind) => void; afterBirth: boolean }) {
  const t = useL();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  const items: [AddKind, typeof Gauge, string, string][] = [
    ["bp", Gauge, t("Blood pressure", "রক্তচাপ"), t("What the machine shows", "মেশিনে যা দেখায়")],
    ["weight", Scale, t("Weight", "ওজন"), t("In kg", "কেজিতে")],
    ["measure", Activity, t("Other measurement", "অন্য মাপ"), t("Temperature, hemoglobin, glucose…", "তাপমাত্রা, হিমোগ্লোবিন, গ্লুকোজ…")],
    ["note", NotebookPen, t("Note", "নোট"), t("How you feel, symptoms", "কেমন লাগছে, উপসর্গ")],
    ["medicine", Pill, t("Medicine", "ওষুধ"), t("What you are taking", "কী খাচ্ছেন")],
    ["visit", Stethoscope, t("Doctor visit", "ডাক্তার দেখানো"), t("A visit that happened", "যে ভিজিট হয়ে গেছে")],
    ["sleep", Moon, t("Sleep", "ঘুম"), t("How long you slept", "কতক্ষণ ঘুমিয়েছেন")],
    ["steps", Activity, t("Walking", "হাঁটা"), t("Steps today", "আজকের ধাপ")],
    ...(afterBirth ? ([
      ["baby-feed", Baby, t("Baby feeding", "শিশুকে খাওয়ানো"), t("Minutes or mL", "মিনিট বা মি.লি.")],
      ["baby-sleep", Moon, t("Baby sleep", "শিশুর ঘুম"), t("How long baby slept", "শিশু কতক্ষণ ঘুমিয়েছে")],
      ["baby-diaper", Baby, t("Diapers", "ডায়াপার"), t("Wet or dirty count", "ভেজা বা ময়লা সংখ্যা")],
      ["baby-growth", Scale, t("Baby growth", "শিশুর বৃদ্ধি"), t("Weight, length, head", "ওজন, লম্বা, মাথা")],
      ["baby-vaccine", Shield, t("Vaccine", "টিকা"), t("Given, missed or unknown", "দেওয়া, বাদ বা জানা নেই")],
      ["baby-milestone", Heart, t("Milestone", "মাইলফলক"), t("Something new baby did", "শিশুর নতুন কিছু")],
    ] as [AddKind, typeof Gauge, string, string][]) : []),
  ];
  return <dialog ref={ref} className="sheet" aria-labelledby="jr4-add-title" onClose={onClose} onCancel={onClose}>
    <div className="sheet-h"><div><h2 id="jr4-add-title">{t("What will you write?", "কী লিখবেন?")}</h2>
      <p className="muted">{t("It stays in your account. Nothing is sent to anyone.", "আপনার অ্যাকাউন্টেই থাকবে। কাউকে পাঠানো হয় না।")}</p></div>
      <button type="button" className="x" aria-label={t("Close", "বন্ধ করুন")} onClick={onClose}><X className="i" aria-hidden="true" /></button></div>
    <div className="pick">
      {items.map(([kind, Icon, title, hint]) => <button key={kind} type="button" onClick={() => { onClose(); onPick(kind); }}>
        <Icon className="i" aria-hidden="true" />{title}<small>{hint}</small></button>)}
    </div>
  </dialog>;
}

export function GhInline({ ghState, onHealth }: { ghState: GhState; onHealth: () => void }) {
  const t = useL();
  const [how, setHow] = useState(false);
  if (ghState === "on" || ghState === "checking" || ghState === "unconfigured") return null;
  const partial = ghState === "partial", error = ghState === "error";
  return <div className="gh-inline">
    <span className="ic"><Watch className="i" aria-hidden="true" /></span>
    <div><b>{partial ? t("Only some Google Health data is coming", "Google Health-এর কিছু তথ্য আসছে") : error ? t("Google Health stopped sharing", "Google Health তথ্য দেওয়া বন্ধ করেছে") : t("Let sleep and walking come by themselves", "ঘুম আর হাঁটা নিজে থেকে আসুক")}</b>
      <p className="small">{partial ? t("Give the remaining permissions so sleep, walking and heart rate all come.", "বাকি অনুমতি দিলে ঘুম, হাঁটা আর হৃদস্পন্দন সব আসবে।") : error ? t("Connect again to resume. Your imported records are kept.", "আবার যুক্ত করলে আবার আসবে। আগের তথ্য রয়ে গেছে।") : t("If your phone or watch has Google Health, you will not have to write every day.", "ফোন বা ঘড়িতে Google Health থাকলে প্রতিদিন লিখতে হবে না।")}</p>
      {how && <p className="small">{t("Only read; nothing on your phone changes. Not sent to anyone. Can be stopped any time from the Health page.", "শুধু পড়া হয়, আপনার ফোনে কিছু বদলায় না। কাউকে পাঠানো হয় না। স্বাস্থ্য পাতা থেকে যখন খুশি বন্ধ করা যায়।")}</p>}</div>
    <div className="acts">
      <button type="button" className="btn sm" onClick={onHealth}>{partial ? t("Give permission", "অনুমতি দিন") : error ? t("Reconnect Google Health", "আবার যুক্ত করুন") : t("Connect Google Health", "Google Health যুক্ত করুন")}</button>
      <button type="button" className="btn quiet sm" aria-expanded={how} onClick={() => setHow(v => !v)}>{t("How it works", "কীভাবে কাজ করে")}</button>
    </div>
  </div>;
}

export function Todo({ bpDone, bpValue, mood, onBp, moodNode, topic }: {
  bpDone: boolean; bpValue: string | null; mood: string | null; onBp: () => void; moodNode: ReactNode; topic: string | null;
}) {
  const t = useL();
  const done = Number(bpDone) + Number(Boolean(mood));
  return <section aria-labelledby="jr4-todo">
    <div className="sec-h"><h2 id="jr4-todo">{t("What to do today", "আজ যা করবেন")}</h2>
      <span className="muted">{t(`${done} done`, `${bnNum(done)}টি হয়েছে`)}</span></div>
    <div className="todo">
      <div className={`it ${bpDone ? "done" : ""}`}>
        <span className="ic">{bpDone ? <Check className="i" aria-hidden="true" /> : <Gauge className="i" aria-hidden="true" />}</span>
        <div><b>{t("Write blood pressure", "রক্তচাপ লিখুন")}</b>
          <small>{bpDone ? t(`Written · ${bpValue}`, `লেখা হয়েছে · ${bpValue}`) : t("Just write what the machine shows", "মেশিনে যা দেখায়, তা লিখলেই হবে")}</small></div>
        {bpDone ? <span className="chip ok">✓ {t("Done", "হয়েছে")}</span>
          : <button type="button" className="btn clay sm" onClick={onBp}>{t("Write", "লিখুন")}</button>}
      </div>
      <div className={`it ${mood ? "done" : ""}`}>
        <span className="ic">{mood ? <Check className="i" aria-hidden="true" /> : <Heart className="i" aria-hidden="true" />}</span>
        <div><b>{t("How is your mood?", "মন কেমন আছে?")}</b>
          <small>{mood ? t(`You chose: ${mood} · only you will see it`, `বেছেছেন: ${mood} · শুধু আপনি দেখবেন`) : t("Choose one. It is not sent to anyone.", "একটা বেছে নিন। কাউকে পাঠানো হয় না।")}</small>
          {moodNode}</div><span />
      </div>
      <div className="it">
        <span className="ic"><Moon className="i" aria-hidden="true" /></span>
        <div><b>{t("Listen to this week", "এই সপ্তাহের কথা শুনুন")}</b>
          <small>{topic ?? t("This week's care and development", "এই সপ্তাহের যত্ন ও বিকাশ")}</small></div>
        <Speak text={topic ? t(`Discuss with your doctor this week: ${topic}`, `এই সপ্তাহে ডাক্তারের সঙ্গে আলোচনা: ${topic}`) : t("This week's care and development", "এই সপ্তাহের যত্ন ও বিকাশ")} />
      </div>
    </div>
  </section>;
}


export function Onboarding({ onPregnancy, onBaby, onPre, onHealth, startStep = 1 }: {
  onPregnancy: () => void; onBaby: () => void; onPre: () => void; onHealth: () => void; startStep?: 1 | 3;
}) {
  const t = useL();
  const [step, setStep] = useState(startStep);
  if (step === 3) return <div className="onb">
    <div className="steps-dots" aria-hidden="true"><i className="on" /><i className="on" /><i className="on" /><i /></div>
    <p className="small muted">{t("Step 3/4", "ধাপ ৩/৪")}</p>
    <h2>{t("Bring phone or watch accounts by themselves?", "ফোন বা ঘড়ির হিসাব নিজে থেকে আনবেন?")}</h2>
    <p className="lede">{t("Connect Google Health and sleep, walking, heart rate and weight come every day. You do not have to write them.", "Google Health যুক্ত করলে ঘুম, হাঁটা, হৃদস্পন্দন আর ওজন প্রতিদিন নিজে আসে। আপনাকে লিখতে হয় না।")}</p>
    <ul className="promise">
      <li><Check className="i" aria-hidden="true" />{t("Only read; nothing on your phone changes", "শুধু পড়া হয়, আপনার ফোনে কিছু বদলায় না")}</li>
      <li><Check className="i" aria-hidden="true" />{t("Not sent to anyone", "কাউকে পাঠানো হয় না")}</li>
      <li><Check className="i" aria-hidden="true" />{t("Can be stopped any time", "যখন খুশি বন্ধ করা যায়")}</li>
    </ul>
    <div className="choice">
      <button type="button" onClick={onHealth}><span className="ic"><Watch className="i" aria-hidden="true" /></span>
        <span>{t("Yes, connect Google Health", "হ্যাঁ, Google Health যুক্ত করুন")}<small>{t("Takes a minute", "এক মিনিট লাগবে")}</small></span></button>
      <button type="button" onClick={onPre}><span className="ic"><NotebookPen className="i" aria-hidden="true" /></span>
        <span>{t("Not now, I will write myself", "এখন না, নিজে লিখব")}<small>{t("Later from the Health page", "পরে \"স্বাস্থ্য\" পাতা থেকে যুক্ত করা যাবে")}</small></span></button>
    </div>
    {startStep === 1 && <button type="button" className="btn quiet" onClick={() => setStep(1)}>‹ {t("Back", "পেছনে")}</button>}
  </div>;
  return <div className="onb">
    <div className="steps-dots" aria-hidden="true"><i className="on" /><i /><i /><i /></div>
    <p className="small muted">{t("Step 1/4", "ধাপ ১/৪")}</p>
    <h2>{t("Where are you now?", "আপনি এখন কোন সময়ে আছেন?")} <Speak text={t("Where are you now? I am pregnant. My baby has been born. I am thinking of having a baby.", "আপনি এখন কোন সময়ে আছেন? আমি গর্ভবতী। আমার শিশু জন্মেছে। শিশু নেওয়ার কথা ভাবছি।")} /></h2>
    <p className="lede">{t("Choose one. It can be changed later.", "একটা বেছে নিন। পরে বদলানো যায়।")}</p>
    <div className="choice">
      <button type="button" onClick={onPregnancy}><span className="ic"><Baby className="i" aria-hidden="true" /></span>
        <span>{t("I am pregnant", "আমি গর্ভবতী")}<small>{t("See baby's growth week by week", "শিশুর বৃদ্ধি সপ্তাহে সপ্তাহে দেখুন")}</small></span></button>
      <button type="button" onClick={onBaby}><span className="ic"><Heart className="i" aria-hidden="true" /></span>
        <span>{t("My baby has been born", "আমার শিশু জন্মেছে")}<small>{t("Your recovery and baby's care", "নিজের সেরে ওঠা আর শিশুর যত্ন")}</small></span></button>
      <button type="button" onClick={() => setStep(3)}><span className="ic"><Heart className="i" aria-hidden="true" /></span>
        <span>{t("Thinking of having a baby", "শিশু নেওয়ার কথা ভাবছি")}<small>{t("Take care of your own body", "নিজের শরীরের খেয়াল রাখুন")}</small></span></button>
    </div>
  </div>;
}
