"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Camera, Check, ChevronRight, Clock, EyeOff, FileText, FlaskConical, FolderOpen, LockKeyhole, Pencil, Route, Search, TriangleAlert, type LucideIcon } from "./BujhiIcons";
import { useLanguage } from "@/i18n/use-language";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";
import { MedicalEntry } from "./MedicalEntry";
import { demoPaths } from "./demo-paths";
import { glossary } from "./glossary";
import "./bujhi.css";
import "./bujhi-reference.css";

function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function Path({ href, icon: Icon, title, detail, kind = "", badge }: { href: string; icon: LucideIcon; title: string; detail: string; kind?: string; badge?: string }) {
  const Anchor = href.startsWith("#") ? "a" : Link;
  return <Anchor className="path" href={href}><span aria-hidden="true" className={`tile ${kind}`}><Icon /></span><div><b>{title}</b><small>{detail}</small></div>{badge && <span className="tag">{badge}</span>}<ChevronRight className="chev" aria-hidden="true" /></Anchor>;
}

function Term({ entry, showLocationLabel = false }: { entry: (typeof glossary)[number]; showLocationLabel?: boolean }) {
  const [abbr, name, meaning, where] = entry;
  return <article className="term" lang="bn"><div className="t">{abbr && <span className="ab" lang="en">{abbr}</span>}<b>{name}</b></div><p>{meaning}</p><span className="where"><FileText aria-hidden="true" /> {showLocationLabel ? "রিপোর্টে পাবেন: " : ""}{where}</span></article>;
}

export function BujhiTasks({ children, hasSample = false, openReport = false, motherRecords = false }: { children?: ReactNode; hasSample?: boolean; openReport?: boolean; motherRecords?: boolean }) {
  const { language } = useLanguage();
  const copy = (bn: string, en: string) => language === "bn" ? bn : en;
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => "");
  const view = hash === "#glossary" ? "glossary" : hash === "#lab" ? "lab" : hash === "#manual" ? "manual" : hash === "#report-review" || (!hash && openReport) ? "report" : "hub";
  const [stage, setStage] = useState("preg");
  // Default the manual pre/preg/post toggle from her own records (mother
  // shell only; the public demo never fetches). Once she touches the
  // toggle, her choice always wins. A suppressed stage or a failed read
  // keeps today's "preg" default; a known no-record result defaults "pre".
  const motherhood = useMotherhoodStage(motherRecords);
  const [stageTouched, setStageTouched] = useState(false);
  const recordStage = !motherhood ? null
    : motherhood.stage === "postpartum_recovery" || motherhood.stage === "early_motherhood" ? "post"
    : motherhood.stage ? "preg"
    : motherhood.suppressed ? null
    : "pre";
  const shownStage = stageTouched || !recordStage ? stage : recordStage;
  const [selected, setSelected] = useState(3);
  const [query, setQuery] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const reportFocus = useRef<HTMLDivElement>(null);
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current !== view) {
      if (view === "report") requestAnimationFrame(() => reportFocus.current?.querySelector<HTMLElement>("#account-report-heading, [data-reference] h1")?.focus());
      else heading.current?.focus();
    }
    lastView.current = view;
  }, [view]);
  const kit = shownStage === "pre";
  const kitUrl = "/app/bujhi/kit";
  const back = <a className="link back" href="#hub"><ArrowLeft />{copy("বুঝিতে ফিরুন", "Back to Bujhi")}</a>;
  const title = (bn: string, en: string) => <h1 className="h-xl" ref={heading} tabIndex={-1}>{copy(bn,en)}</h1>;
  return <div className="bujhi-ui">
    {view === "hub" && <section className="hub-grid"><div>
      <p className="eyeline">{copy("বুঝি · কাগজের ভাষা, সহজ করে", "Bujhi · Your report in plain language")}</p>
      {title("আজ কী বুঝতে চান?", "What would you like to understand today?")}
      <p className="lead">{copy("রিপোর্টের একটি ছবি দিন, বা কিটে যা দেখছেন বলুন। আমরা পড়ে দেখাব, আপনি মিলিয়ে নেবেন।", "Add a report photo or tell us what you see on your kit. Check what we read against the original.")}</p>
      <div className="stage" role="group" aria-label={copy("এখন কোন সময়", "Care stage")}>{[["pre","গর্ভধারণের আগে","Before pregnancy"],["preg","গর্ভাবস্থায়","During pregnancy"],["post","প্রসবের পরে ও শিশু","After birth and baby"]].map(([id,bn,en]) => <button key={id} aria-pressed={shownStage === id} onClick={() => { setStageTouched(true); setStage(id); }}>{copy(bn,en)}</button>)}</div>
      {hasSample && <a href="#report-review" className="resume"><FileText />{copy("অ্যাকাউন্টে রাখা কৃত্রিম নমুনা যাচাই করুন","Review my saved fictional sample")}<ArrowRight /></a>}
      <div className="paths">
        <a className="b-hero" href={kit ? kitUrl : "#report-review"}><div>
          <span className="kicker">{kit ? <FlaskConical /> : <Camera />}{kit ? copy("গর্ভধারণ হয়েছে কি না বুঝতে","Home pregnancy kit") : copy("সবচেয়ে বেশি ব্যবহার হয়","Medical report")}</span>
          <h2>{kit ? copy("কিটে যা দেখছেন, তা বলুন","What do you see on your kit?") : shownStage === "post" ? copy("প্রসবের পরের রক্তপরীক্ষা বুঝুন","Understand a blood test after birth") : copy("রিপোর্টের ছবি দিন, আমরা পড়ে দেখাব","Add a photo of your report")}</h2>
          <p>{kit ? copy("রেখাযুক্ত স্ট্রিপ বা ডিজিটাল কিট। পাঁচটি ছোট প্রশ্ন, তারপর সহজ ভাষায় মানে আর পরের কাজ।","Answer short questions about your strip or digital kit, then see the meaning and next steps.") : copy("ল্যাবের ছাপা রিপোর্টের এক পাতা। কোন লাইনে কী লেখা, তা দাগ দিয়ে দেখাব। আপনি কাগজের সঙ্গে মিলিয়ে ঠিক করবেন কী রাখবেন।","One page of a printed lab report. Compare the reading with your paper and choose what to save.")}</p>
          <div className="meta"><span><Clock />{kit ? copy("প্রায় ২ মিনিট","About 2 minutes") : copy("প্রায় ৩ মিনিট","About 3 minutes")}</span><span>{kit ? <EyeOff /> : <LockKeyhole />}{kit ? copy("ছবি লাগবে না","No photo needed") : copy("ছবি এই ফোনেই থাকে","Photo stays on your device")}</span><span>{kit ? <LockKeyhole /> : <Check />}{kit ? copy("কিছু রাখা হয় না","Nothing is saved") : copy("আপনার মিলানো ছাড়া কিছু রাখা হয় না","You decide what to save")}</span></div>
          <span className="go">{kit ? copy("কিটের ফল বুঝুন","Understand my kit") : copy("রিপোর্ট দিয়ে শুরু করুন","Start with a report")}<ArrowRight /></span></div>
          <div className={kit ? "art kit-hero-art" : "art"} aria-hidden="true">{kit ? <div className="kit-art"><span className="strip"><span className="win"><i className="l" /><i className="f" /></span><span className="ct"><span>C</span><span>T</span></span></span><span className="lcd">{copy("গর্ভবতী", "Pregnant")}</span></div> : <div className="sheetart">{copy("ল্যাব রিপোর্ট", "LAB REPORT")}<i className="m" /><i className="s" />{copy("হিমোগ্লোবিন", "Hemoglobin")} <b>11.4 g/dL</b><i /><i className="s" /><span className="lens"><Search /></span></div>}</div>
        </a>
        <Path href={kit ? "#report-review" : kitUrl} icon={kit ? FileText : FlaskConical} kind={kit ? "" : "k"} title={kit ? copy("রিপোর্টের ছবি বুঝুন","Understand a report photo") : copy("প্রেগন্যান্সি কিটের ফল বুঝুন","Understand a pregnancy kit result")} detail={kit ? copy("রক্তপরীক্ষার ছাপা রিপোর্ট · ছবি এই ফোনেই পড়া হয়","Printed report · read on your device") : copy("ছবি লাগবে না · কিছু রাখা হয় না · ২ মিনিট","No photo needed · no automatic save · 2 minutes")} />
        <Path href="/app/bujhi/library" icon={FolderOpen} title={copy("আমার রিপোর্ট ও মাপ","My reports and measurements")} detail={copy("যাচাই করা মাপ ও সংরক্ষণের সিদ্ধান্ত","Reviewed measurements and save decisions")} />
        <Path href="#glossary" icon={BookOpen} title={copy("রিপোর্টের শব্দের মানে","Report glossary")} detail={copy("ANC, EDD, Hb, BPD… সহজ বাংলায়","ANC, EDD, Hb, BPD… explained in Bangla")} />
        <Path href="/app/poth" icon={Route} badge={copy("পথ","Poth")} title={copy("ডাক্তারকে কী জিজ্ঞেস করবেন","Questions for your doctor")} detail={copy("পথ-এ ভিজিটের প্রস্তুতি নিন","Prepare for your visit in Poth")} />
      </div>
      <section className="sec"><div className="sec-h"><h2 className="h-m">{copy("রিপোর্টের কোন শব্দে আটকে গেছেন?","Which report term would you like to understand?")}</h2><a className="link" href="#glossary">{copy("সব শব্দ","All terms")}<ArrowRight /></a></div><div className="terms">{glossary.slice(0,7).map(([abbr],i) => <button key={abbr} aria-pressed={selected === i} onClick={() => setSelected(i)}>{abbr}</button>)}</div><Term entry={glossary[selected]} showLocationLabel /></section>
      <details className="caps"><summary><ChevronRight className="chev"/><b>{copy("বুঝি কী করে, কী করে না","What Bujhi can do")}</b></summary><ul>
        <li><span>{copy("রিপোর্টের ছবি এই ফোনেই পড়া হয়। মূল ছবি কোথাও রাখা হয় না।","Report photos are read on this device.")}</span><span className="tag ok">{copy("সব সময়","Always")}</span></li>
        <li><span>{copy("আপনি কাগজের সঙ্গে না মেলালে কিছুই রাখা হয় না।","Nothing is saved without your review.")}</span><span className="tag ok">{copy("সব সময়","Always")}</span></li>
        <li><span>{copy("অ্যাকাউন্টে এখন শুধু মায়ের হিমোগ্লোবিন (g/dL) রাখা যায়।","Only maternal hemoglobin (g/dL) can be saved to your account.")}</span><span className="tag hl">{copy("এখন","Now")}</span></li>
        <li><span>{copy("এটি রোগ নির্ণয় করে না, ভালো-খারাপ রায় দেয় না।","Bujhi does not diagnose conditions.")}</span><span className="tag demo">{copy("কখনো না","Never")}</span></li>
        <li><span>{copy("বিস্তারিত ANC ও স্ক্যান ফর্ম শুধু ডেমোতে, এই ব্রাউজারে থাকে।","Detailed ANC and scan forms are local demos.")}</span><a className="link" href="#lab">{copy("দেখুন","Explore")}</a></li>
      </ul></details>
      <p className="quiet-urgent"><TriangleAlert />{copy("জরুরি সাহায্যের জন্য রিপোর্ট পড়া শেষ হওয়ার অপেক্ষা করবেন না।","If you need urgent help, you can get it before finishing your report.")}<Link href="/safety" className="link">{copy("জরুরি সাহায্য","Urgent help")}</Link></p>
    </div><aside className="rail"><div><h2>{copy("ছবি ছাড়াও শুরু করা যায়","Start without a photo")}</h2>
      <a className="rl" href="#manual"><span className="ic"><Pencil /></span><div><b>{copy("কাগজ দেখে মান লিখুন","Enter values from paper")}</b><small>{copy("লোকাল ডেমো · হাতে লিখুন বা বলুন","Local demo · type or dictate")}</small></div><ChevronRight /></a>
      <Link className="rl" href="/demo/bujhi"><span className="ic"><FileText /></span><div><b>{copy("নমুনা রিপোর্টে চেষ্টা করুন","Try a sample report")}</b><small>{copy("আসল রিপোর্ট না দিয়ে পুরো ধাপ দেখুন","Try the steps with fictional data")}</small></div><ChevronRight /></Link></div>
      <div className="rcard"><b>{copy("কোন রিপোর্ট চলবে","Supported reports")}</b><ul className="specs"><li>{copy("ছাপা রক্তপরীক্ষা","Printed blood tests")}</li><li>{copy("হাতে লেখা কাগজ · মান নিজে লিখুন","Handwritten report · type the values")}</li><li>{copy("JPG, PNG বা WebP · ১০ MB পর্যন্ত · একবারে এক পাতা","JPG, PNG or WebP · up to 10 MiB · one page at a time")}</li></ul></div>
    </aside></section>}
    {view === "glossary" && <section><div className="eyeline">{copy("বুঝি · শব্দকোষ","Bujhi · Glossary")}</div><h1 className="h-l" ref={heading} tabIndex={-1} style={{marginTop:".3rem"}}>{copy("রিপোর্টের শব্দের মানে","Report glossary")}</h1><p className="lead">{copy("রিপোর্টে যে ছোট ইংরেজি শব্দ থাকে, সেগুলোর সহজ বাংলা। কোনো সংখ্যা ভালো না খারাপ, এখানে বলা হয় না।","Common report terms, explained in plain language.")}</p><label className="search"><Search /><span className="sr-only">{copy("শব্দ খুঁজুন","Search terms")}</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="যেমন EDD, রক্তচাপ, স্ক্যান" /></label><div className="gloss">{glossary.filter(g=>g.join(" ").toLowerCase().includes(query.trim().toLowerCase())).map(g=><Term key={g[1]} entry={g}/> )}</div>{!glossary.some(g=>g.join(" ").toLowerCase().includes(query.trim().toLowerCase())) && <p role="status">{copy("শব্দটি পাওয়া যায়নি।","No matching terms.")}</p>}</section>}
    {view === "lab" && <section>
      <div className="eyeline">বুঝি · ডেমো</div>
      <h1 className="h-l" ref={heading} tabIndex={-1} style={{marginTop:".3rem"}}>বিস্তারিত ফর্ম ও নমুনা</h1>
      <p className="lead">এগুলো এখনো পরীক্ষামূলক। তথ্য শুধু এই ব্রাউজারে থাকে, অ্যাকাউন্টে যায় না। মূল পথে মিশিয়ে না রেখে এক জায়গায় রাখা হলো।</p>
      <div className="note w" style={{margin:"1.2rem 0"}}><TriangleAlert /><span>সব ক্লিনিকের রিপোর্ট পড়া, নিজে থেকে ঝুঁকি ঠিক করা, বা এসব ঘর অ্যাকাউন্টে রাখা এখনো সম্ভব নয়।</span></div>
      <div className="labgrid">{demoPaths.map(([,name,url,items]) => <article className="lab" key={name}>
        <span className="tile sm"><FileText /></span><b>{name}</b><ul>{items.map(item => <li key={item}>{item}</li>)}</ul><Link className="link" href={url}>{url} <ArrowRight /></Link>
      </article>)}</div>
    </section>}
    {view === "manual" && <section>{back}{title("কাগজ দেখে মান লিখুন","Type values from your report")}<MedicalEntry initialMethod="manual" /></section>}
    <div ref={reportFocus} hidden={view !== "report"} className="report-screen">{view === "report" && <>{back}{title("রিপোর্টের ছবি বুঝুন","Understand a report photo")}</>}{children}</div>
  </div>;
}
