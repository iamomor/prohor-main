"use client";

import { useEffect, useState } from "react";
import { SpeakButton } from "./voice/SpeakButton";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { useLanguage } from "@/i18n/use-language";
import { logAiDemo, setAiFeature, useAiDemo } from "./ai-demo-store";
import { choices } from "./FiveMinutes";
import { getPublishedReviewedResources, resourceCategories, type ResourceCategory } from "./reviewed-content";
import { AiBadge, StatusLabel } from "./V6Ui";
import { calmSessionsThisWeek, noteCalmSession } from "./weekly-recap";

/** v6 "Five minutes for me": breathing player, the demo guide finder, and the reviewed-guide browser. */
type Words = { en: string; bn: string };
type Sample = { id: string; title: Words; topic: string; kind: "Audio" | "Read"; minutes: number; category: ResourceCategory; guide: string; match: RegExp };
const categoryLabel: Record<ResourceCategory | "all", Words> = {
  all: { en: "All", bn: "সব" }, breathing: { en: "Breathing", bn: "শ্বাস" }, gentle_rest: { en: "Rest", bn: "বিশ্রাম" },
  mindful_calm: { en: "Mindful", bn: "মনোযোগ" }, body_awareness: { en: "Body", bn: "শরীর" },
};
// Sample guides for the finder demo. They reuse the existing draft calm scripts, are labelled Sample, and are not clinician-reviewed.
const samples: Sample[] = [
  { id: "S1", title: { en: "Slow breathing", bn: "ধীরে শ্বাস" }, topic: "breath", kind: "Audio", minutes: 4, category: "breathing", guide: "breathing", match: /breath|shash|শ্বাস|anxious|restless|অস্থির|ghabra|ঘাবড়/i },
  { id: "S2", title: { en: "Sleep wind-down", bn: "ঘুমের আগে" }, topic: "sleep", kind: "Audio", minutes: 5, category: "gentle_rest", guide: "sleep", match: /sleep|ghum|ঘুম|night|raat|রাত/i },
  { id: "S3", title: { en: "Body rest", bn: "শরীরের বিশ্রাম" }, topic: "tired", kind: "Read", minutes: 2, category: "body_awareness", guide: "rest", match: /tired|klanto|ক্লান্ত|tense|restless|body/i },
  { id: "S4", title: { en: "Quiet reflection", bn: "নীরব প্রার্থনা বা ভাবনা" }, topic: "low", kind: "Read", minutes: 3, category: "mindful_calm", guide: "quiet", match: /mon kharap|মন খারাপ|sad|low|worried|chinta|চিন্তা/i },
];
const topics = [
  { id: "sleep", label: { en: "Sleep", bn: "ঘুম" } }, { id: "breath", label: { en: "Breathing", bn: "শ্বাস" } },
  { id: "tired", label: { en: "Body rest", bn: "শরীরের বিশ্রাম" } }, { id: "low", label: { en: "Feeling low", bn: "মন খারাপ" } },
];
const tryWords = ["ঘুম আসছে না", "mon kharap", "I feel restless", "back pain"];

export function CalmSupport({ onCount }: { onCount?: () => void }) {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const w = (words: Words) => t(words);
  const [gi, setGi] = useState(0);
  const [step, setStep] = useState(-1);
  const [count, setCount] = useState(0);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: "stop" | "none" | "off" | "hits"; hits: Sample[] } | null>(null);
  const [openCaption, setOpenCaption] = useState<string | null>(null);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [category, setCategory] = useState<ResourceCategory | "all">("all");
  useEffect(() => { void Promise.resolve().then(() => setCount(calmSessionsThisWeek())); }, []);
  // Breathing rhythm shown in words too (5 s in, 5 s out, matching the circle), so it works with reduced motion.
  const [inhale, setInhale] = useState(true);
  useEffect(() => {
    if (step < 0) return;
    let on = true;
    let timer = 0;
    const tick = (phaseIn: boolean) => { if (!on) return; setInhale(phaseIn); timer = window.setTimeout(() => tick(!phaseIn), 5000); };
    tick(true);
    return () => { on = false; window.clearTimeout(timer); };
  }, [step]);
  const guide = choices[gi];
  const published = getPublishedReviewedResources(language === "bn" ? "bn" : "en");
  const shownPublished = category === "all" ? published : published.filter(item => item.category === category);
  const shownSamples = category === "all" ? samples : samples.filter(item => item.category === category);

  function startGuide(guideId: string) {
    const index = choices.findIndex(entry => entry.id === guideId);
    if (index < 0) return;
    setGi(index);
    setStep(0);
    document.getElementById("calm")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function next() {
    if (step < guide.steps.length - 1) { setStep(step + 1); return; }
    noteCalmSession();
    setCount(calmSessionsThisWeek());
    onCount?.();
    setStep(-1);
  }
  function runFinder(text: string, fromTopic: string | null) {
    const q = text.trim();
    if (!q) return;
    setOpenCaption(null);
    // Body-symptom words stop here, on the device, before any AI. Typed text only: topic buttons are fixed choices.
    if (!fromTopic && getBartaSafetyResponse(q, language === "bn" ? "bn" : "en")) { setResult({ kind: "stop", hits: [] }); return; }
    if (!ai.enabled.finder) { setResult({ kind: "off", hits: [] }); setBrowseOpen(true); return; }
    const hits = fromTopic ? samples.filter(item => item.topic === fromTopic) : samples.filter(item => item.match.test(q));
    setResult({ kind: hits.length ? "hits" : "none", hits });
    if (!hits.length) setBrowseOpen(true);
    logAiDemo("Calm guides", `${fromTopic ? `topic “${fromTopic}”` : `“${q.slice(0, 40)}”`} · ${hits.length ? hits.map(item => item.id).join(", ") : "no guide ID"} · demo, no AI called`);
  }

  return (
    <section className="sec" id="calm" lang={language}>
      <div className="sh"><div><h2>{t({ en: "Five minutes for me", bn: "পাঁচ মিনিট নিজের জন্য" })}</h2><p>{t({ en: "Stop any time. Nothing to count or hold.", bn: "যেকোনো সময় থামুন। গোনার বা ধরে রাখার কিছু নেই।" })}</p></div>
        <span className="src" aria-live="polite">{count} {count === 1 ? t({ en: "time", bn: "বার" }) : t({ en: "times", bn: "বার" })} {t({ en: "this week", bn: "এই সপ্তাহে" })}</span></div>
      <div className="player">
        <div className={`breath${step >= 0 ? " go" : ""}`} aria-hidden="true">{step < 0 ? t({ en: "breathe", bn: "শ্বাস" }) : inhale ? t({ en: "breathe in", bn: "শ্বাস নিন" }) : t({ en: "breathe out", bn: "শ্বাস ছাড়ুন" })}</div>
        <div>
          <p className="mu sm">{w(guide.label)}{step >= 0 && ` · ${t({ en: "step", bn: "ধাপ" })} ${step + 1}/${guide.steps.length}`}</p>
          <p className="stepline" aria-live="polite">{step < 0 ? t({ en: "When you are ready, press Begin.", bn: "প্রস্তুত হলে ‘শুরু করুন’ চাপুন।" }) : w(guide.steps[step])}</p>
          <div className="row">
            <button type="button" className="btn p" onClick={next}>{step < 0 ? t({ en: "Begin", bn: "শুরু করুন" }) : step === guide.steps.length - 1 ? t({ en: "Finish", bn: "শেষ করুন" }) : t({ en: "Next", bn: "পরের ধাপ" })}</button>
            <SpeakButton text={guide.steps.map(w).join(" ")} label={t({ en: "Read it to me slowly", bn: "ধীরে পড়ে শোনান" })} showRate />
          </div>
        </div>
      </div>
      <div className="guides" role="group" aria-label={t({ en: "Choose a guide", bn: "একটি গাইড বেছে নিন" })}>
        {choices.map((item, index) => (
          <button key={item.id} type="button" className="guide" aria-pressed={gi === index} onClick={() => { setGi(index); setStep(-1); }}>
            <i>▶</i><span><b>{w(item.label)}</b><small>{item.steps.length} {t({ en: "steps", bn: "ধাপ" })}</small></span>
          </button>
        ))}
      </div>
      <p className="xs mu" style={{ marginTop: 8 }}>{t({ en: "Nothing is recorded except that you took a moment, on this device. Draft wording, awaiting review.", bn: "শুধু এটুকু এই ডিভাইসে থাকে যে আপনি একটু সময় নিয়েছেন। খসড়া লেখা, যাচাই বাকি।" })}</p>

      <div className="finder">
        <div className="row sb"><h3>{t({ en: "Find something that may help", bn: "কাজে লাগতে পারে এমন কিছু খুঁজুন" })}</h3><span><AiBadge>{t({ en: "AI · reviewed guides only", bn: "এআই · শুধু যাচাই করা গাইড" })}</AiBadge> <StatusLabel kind="prototype" /></span></div>
        <p className="sm mu">{t({ en: "Pick a topic or write in Bangla, Banglish or English. Only the topic or your words would be sent, never your check-ins or diary. ", bn: "একটি বিষয় বেছে নিন বা বাংলা, বাংলিশ অথবা ইংরেজিতে লিখুন। শুধু বিষয় বা আপনার লেখা যেত, আপনার খোঁজখবর বা ডায়েরি কখনো নয়। " })}
          <button type="button" className="link plain xs" style={{ minHeight: 28 }} onClick={() => { setAiFeature("finder", !ai.enabled.finder); setResult(null); }}>{ai.enabled.finder ? t({ en: "Turn AI search off", bn: "এআই খোঁজা বন্ধ করুন" }) : t({ en: "Turn AI search on", bn: "এআই খোঁজা চালু করুন" })}</button></p>
        <form className="row" style={{ marginTop: 8 }} onSubmit={event => { event.preventDefault(); setTopic(null); runFinder(query, null); }}>
          <input value={query} aria-label={t({ en: "What would help right now?", bn: "এখন কী কাজে লাগবে?" })} placeholder="e.g. ঘুম আসছে না, mon kharap, restless" style={{ flex: 1 }} onChange={event => setQuery(event.target.value)} />
          <button type="submit" className="btn p">{t({ en: "Find", bn: "খুঁজুন" })}</button>
        </form>
        <div className="opts" role="group" aria-label={t({ en: "Topic", bn: "বিষয়" })} style={{ marginTop: 4 }}>
          {topics.map(item => <button key={item.id} type="button" className="opt" aria-pressed={topic === item.id} onClick={() => { setTopic(item.id); setQuery(""); runFinder(item.id, item.id); }}>{w(item.label)}</button>)}
        </div>
        <p className="xs mu" style={{ marginTop: 4 }}>{t({ en: "Or try: ", bn: "অথবা চেষ্টা করুন: " })}{tryWords.map((word, index) => <span key={word}>{index > 0 && " · "}<button type="button" className="link plain xs" style={{ minHeight: 28 }} onClick={() => { setQuery(word); setTopic(null); runFinder(word, null); }}>{word}</button></span>)}</p>
        <div aria-live="polite">
          {result?.kind === "stop" && <p className="note w" style={{ marginTop: 12 }}>{t({ en: "This sounds like a body symptom. Calm guides cannot help with that. ", bn: "এটি শরীরের লক্ষণের মতো শোনাচ্ছে। শান্ত থাকার গাইড এতে সাহায্য করতে পারে না। " })}<a href="/safety">{t({ en: "Check warning signs", bn: "সতর্ক লক্ষণ দেখুন" })}</a> {t({ en: "or call ", bn: "অথবা ফোন করুন " })}<a href="tel:999">999</a>. {t({ en: "Checked on this page; not sent to AI.", bn: "এই পাতাতেই যাচাই হয়েছে; এআই-তে পাঠানো হয়নি।" })}</p>}
          {result?.kind === "off" && <p className="note" style={{ marginTop: 12 }}>{t({ en: "The finder is turned off. ", bn: "খোঁজা বন্ধ আছে। " })}<button type="button" className="link plain xs" onClick={() => setAiFeature("finder", true)}>{t({ en: "Turn it on", bn: "চালু করুন" })}</button> {t({ en: "All reviewed guides are open below.", bn: "সব যাচাই করা গাইড নিচে খোলা আছে।" })}</p>}
          {result?.kind === "none" && <p className="sm mu" style={{ marginTop: 12 }}>{t({ en: "No reviewed guide matches yet. Browse all guides below, or ", bn: "এখনও কোনো যাচাই করা গাইড মেলেনি। নিচে সব গাইড দেখুন, অথবা " })}<a href="/app/ask">{t({ en: "ask in Barta", bn: "বার্তায় জিজ্ঞাসা করুন" })}</a>.</p>}
          {result?.kind === "hits" && <>
            <p className="xs mu" style={{ marginTop: 12 }}>{t({ en: "Demo: a sample rule chose ", bn: "ডেমো: একটি নমুনা নিয়ম বেছেছে " })}{result.hits.map(item => item.id).join(", ")}. {t({ en: "These are sample guides, not clinician-reviewed. No AI was called.", bn: "এগুলো নমুনা গাইড, চিকিৎসক-যাচাই করা নয়। কোনো এআই ডাকা হয়নি।" })}</p>
            {result.hits.map(item => {
              const source = choices.find(entry => entry.id === item.guide);
              return <div className="res" key={item.id}>
                <span><b>{w(item.title)}</b> <StatusLabel kind="future">{t({ en: "Sample", bn: "নমুনা" })}</StatusLabel><br /><span className="xs mu">{item.kind === "Audio" ? t({ en: "Audio", bn: "অডিও" }) : t({ en: "Read", bn: "পড়া" })} · {item.minutes} {t({ en: "min", bn: "মি." })} · {t({ en: "not reviewed yet", bn: "এখনও যাচাই হয়নি" })}</span></span>
                <span className="row" style={{ gap: 6 }}><button type="button" className="btn p" onClick={() => startGuide(item.guide)}>{t({ en: "Start", bn: "শুরু করুন" })}</button><button type="button" className="btn" onClick={() => setOpenCaption(openCaption === item.id ? null : item.id)}>{openCaption === item.id ? t({ en: "Close", bn: "বন্ধ করুন" }) : t({ en: "Read", bn: "পড়ুন" })}</button></span>
                {openCaption === item.id && source && <p className="cap xs">{source.steps.map(w).join(" ")}</p>}
              </div>;
            })}
          </>}
        </div>
      </div>

      <details className="fold" style={{ marginTop: 18 }} open={browseOpen} onToggle={event => setBrowseOpen(event.currentTarget.open)}>
        <summary>{t({ en: "Browse all reviewed guides · works without AI", bn: "সব যাচাই করা গাইড দেখুন · এআই ছাড়াই চলে" })}</summary>
        <div>
          <div className="opts" role="group" aria-label={t({ en: "Category", bn: "বিভাগ" })}>
            {(["all", ...resourceCategories] as const).map(item => <button key={item} type="button" className="opt" aria-pressed={category === item} onClick={() => setCategory(item)}>{w(categoryLabel[item])}</button>)}
          </div>
          <div>
            {shownPublished.map(item => <div className="tick" key={item.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <span><b>{item.title}</b><br /><span className="xs mu">{item.review.reviewerRole} · v{item.contentVersion}</span>
                <details className="more"><summary>{t({ en: "Who reviewed this", bn: "কারা যাচাই করেছেন" })}</summary><div>{item.review.reviewerRole}, {item.review.reviewerId} · {item.review.reviewedAt.slice(0, 10)} · {item.sourceReference}</div></details>
                <span className="sm">{item.body.slice(0, 160)}</span></span>
              <span className="tag">{t({ en: "Reviewed", bn: "যাচাই করা" })}</span></div>)}
            {shownSamples.map(item => <div className="tick" key={item.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <span><b>{w(item.title)}</b><br /><span className="xs mu">{t({ en: "Sample guide · draft wording", bn: "নমুনা গাইড · খসড়া লেখা" })}</span>
                <details className="more"><summary>{t({ en: "Who reviewed this", bn: "কারা যাচাই করেছেন" })}</summary><div>{t({ en: "No one yet. A real guide shows the reviewer's name, role, ID, approval date and source here. Never written by AI.", bn: "এখনও কেউ নন। প্রকৃত গাইডে এখানে যাচাইকারীর নাম, ভূমিকা, আইডি, অনুমোদনের তারিখ ও উৎস দেখানো হবে। কখনো এআই লেখে না।" })}</div></details></span>
              <span className="row" style={{ gap: 8, justifyContent: "flex-end" }}><span className="tag w">{t({ en: "Sample · awaiting review", bn: "নমুনা · যাচাই বাকি" })}</span><button type="button" className="btn" onClick={() => startGuide(item.guide)}>{t({ en: "Start", bn: "শুরু করুন" })}</button></span></div>)}
            {shownPublished.length === 0 && shownSamples.length === 0 && <p className="sm mu" style={{ marginTop: 8 }}>{t({ en: "No reviewed guides in this category yet.", bn: "এই বিভাগে এখনও যাচাই করা গাইড নেই।" })}</p>}
          </div>
          <p className="src" style={{ marginTop: 8 }}>{t({ en: "A guide is shown as advice only after a named, qualified reviewer approves it. Educational only.", bn: "নামধারী, যোগ্য যাচাইকারী অনুমোদন দিলেই কেবল গাইড পরামর্শ হিসেবে দেখানো হয়। শুধু শিক্ষামূলক।" })}</p>
        </div>
      </details>
    </section>
  );
}
