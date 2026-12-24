"use client";

import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import { clearAiLog, setAiFeature, useAiDemo, type AiFeature } from "./ai-demo-store";
import { StatusLabel, Toggle } from "./V6Ui";
import "./shusthota-v6.css";

/** Settings › AI and privacy (v6). Choices are saved to her account and enforced server-side. */
type Words = { en: string; bn: string };
type Row = { feature?: AiFeature; kind: "working" | "prototype" | "future"; title: Words; sends: Words; never: Words; locked?: boolean };
const shusthota: Row[] = [
  { feature: "reflection", kind: "prototype", title: { en: "Weekly reflection", bn: "সাপ্তাহিক প্রতিফলন" }, sends: { en: "Only fixed synthetic facts when you run the demo.", bn: "ডেমো চালালে শুধু নির্ধারিত কৃত্রিম তথ্য।" }, never: { en: "Your notes, diary, water amounts, names.", bn: "আপনার নোট, ডায়েরি, পানির পরিমাণ, নাম।" } },
  { feature: "finder", kind: "prototype", title: { en: "Find calming guides", bn: "শান্ত থাকার গাইড খোঁজা" }, sends: { en: "A guide category and language only. Typed text stays on this device. No reviewed calm guide is published yet, so AI (Gemini first, a free OpenRouter model only if Gemini is unavailable) picks from approved public information and the sample guides (awaiting review) stay open without AI.", bn: "শুধু গাইডের বিভাগ ও ভাষা। টাইপ করা লেখা ডিভাইসেই থাকে। যাচাই করা শান্ত গাইড এখনও প্রকাশিত হয়নি, তাই এআই (প্রথমে Gemini, Gemini না পাওয়া গেলেই কেবল ফ্রি OpenRouter মডেল) অনুমোদিত জনতথ্য থেকে বেছে দেয়, আর নমুনা গাইডগুলো (যাচাই বাকি) এআই ছাড়াই খোলা থাকে।" }, never: { en: "Check-ins, diary, who you are.", bn: "খোঁজখবর, ডায়েরি, আপনার পরিচয়।" } },
  { feature: "outdoor", kind: "prototype", title: { en: "Explain outdoor numbers", bn: "বাইরের সংখ্যার ব্যাখ্যা" }, sends: { en: "Measurement types only (for example: feels-like temperature, air quality) and language — no values. AI (Gemini first, a free OpenRouter model only if Gemini is unavailable) picks which plain explanation to show first; the explanation wording is fixed, sample wording awaiting review.", bn: "শুধু পরিমাপের ধরন (যেমন: অনুভূত তাপমাত্রা, বাতাসের মান) ও ভাষা — কোনো মান নয়। কোন সহজ ব্যাখ্যাটি আগে দেখানো হবে তা এআই বেছে দেয় (প্রথমে Gemini, Gemini না পাওয়া গেলেই কেবল ফ্রি OpenRouter মডেল); ব্যাখ্যার লেখা নির্দিষ্ট, নমুনা লেখা যাচাই বাকি।" }, never: { en: "Your name, district, exact location or the numbers themselves.", bn: "আপনার নাম, জেলা, সঠিক অবস্থান বা সংখ্যাগুলো নিজে।" } },
];
const others: Row[] = [
  { feature: "stage", kind: "working", title: { en: "Food and movement information pick", bn: "খাবার ও নড়াচড়ার তথ্য বাছাই" }, sends: { en: "A topic category (food or movement) and language only. Your life stage is NOT sent — it stays on this device and only filters which topics may be shown.", bn: "শুধু বিষয়ের বিভাগ (খাবার বা নড়াচড়া) ও ভাষা। আপনার জীবনের ধাপ পাঠানো হয় না — তা এই ডিভাইসেই থাকে, শুধু কোন বিষয় দেখানো যাবে তা ছাঁটাই করে।" }, never: { en: "Your life stage, check-ins, diary.", bn: "আপনার জীবনের ধাপ, খোঁজখবর, ডায়েরি।" } },
  { feature: "voice", kind: "working", title: { en: "Voice: speak instead of typing, and read-aloud", bn: "ভয়েস: লেখার বদলে বলা, আর পড়ে শোনানো" }, sends: { en: "Off by default. When on: speech you record is sent to an outside transcription service to become text, and your browser's own recogniser may send audio to its own service. Text you press Listen on may be sent to an outside voice service to be read aloud (published content only).", bn: "আগে থেকে বন্ধ থাকে। চালু থাকলে: আপনার রেকর্ড করা কথা লেখায় রূপান্তরের জন্য বাইরের সেবায় পাঠানো হয়, আর ব্রাউজারের নিজের শনাক্তকারী অডিও নিজের সেবায় পাঠাতে পারে। ‘শুনুন’ চাপলে সেই লেখা পড়ে শোনানোর জন্য বাইরের ভয়েস সেবায় যেতে পারে (শুধু প্রকাশিত তথ্য)।" }, never: { en: "Anything you did not say or press Listen on. Your diary is never sent out to be read aloud.", bn: "আপনি যা বলেননি বা ‘শুনুন’ চাপেননি, তা নয়। আপনার ডায়েরি পড়ে শোনানোর জন্য কখনো বাইরে পাঠানো হয় না।" } },
];
const locked: Row[] = [
  { kind: "working", locked: true, title: { en: "Private diary", bn: "ব্যক্তিগত ডায়েরি" }, sends: { en: "Nothing, ever.", bn: "কখনোই কিছু নয়।" }, never: { en: "Locked off. It cannot be turned on.", bn: "বন্ধ করা আছে। চালু করা যায় না।" } },
  { kind: "future", locked: true, title: { en: "Body warning signs (Shonket)", bn: "শরীরের সতর্ক লক্ষণ (সংকেত)" }, sends: { en: "Nothing. Safety checks run on fixed rules.", bn: "কিছুই নয়। নিরাপত্তা যাচাই নির্দিষ্ট নিয়মে চলে।" }, never: { en: "Locked off.", bn: "বন্ধ করা আছে।" } },
];

export function AiSettings({ embedded = false }: { embedded?: boolean }) {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const render = (rows: Row[]) => rows.map(row => (
    <div className="sw" key={row.title.en} style={{ alignItems: "flex-start" }}>
      <span><b>{t(row.title)}</b>{!row.locked && <> <StatusLabel kind={row.kind} /></>}<br />
        <span className="sm"><b>{t({ en: "Sends:", bn: "পাঠায়:" })}</b> {t(row.sends)}</span><br />
        <span className="sm mu"><b>{t({ en: "Never sends:", bn: "কখনো পাঠায় না:" })}</b> {t(row.never)}</span></span>
      {row.locked ? <span className="tag">🔒 {t({ en: "Locked", bn: "বন্ধ" })}</span> : row.feature && (!ai.consentLoaded
        ? <span className="sm mu" role="status">{t({ en: "Loading your choice…", bn: "আপনার বাছাই আনা হচ্ছে…" })}</span>
        : <Toggle on={ai.enabled[row.feature]} label={t(row.title)} onChange={on => setAiFeature(row.feature as AiFeature, on)} />)}
    </div>
  ));
  return (
    <div className="sv6" lang={language}>
      <header className="hello"><div>{!embedded && <p className="src">{t({ en: "Settings", bn: "সেটিংস" })}</p>}<h2 style={{ fontSize: "1.6em" }}>{t({ en: "AI and privacy", bn: "এআই ও গোপনীয়তা" })}</h2>
        <p className="mu">{t({ en: "Every AI feature is optional and starts off. Your choice is saved to your account: when a feature is off, the server refuses it too, on every device. Prototypes may use synthetic examples or select from published public content. ", bn: "প্রতিটি এআই সুবিধা ঐচ্ছিক ও আগে থেকে বন্ধ থাকে। আপনার বাছাই অ্যাকাউন্টে সংরক্ষিত হয়: কোনো সুবিধা বন্ধ থাকলে সার্ভারও তা আটকে দেয়, সব ডিভাইসে। প্রোটোটাইপে কৃত্রিম উদাহরণ বা প্রকাশিত জনসাধারণের তথ্য ব্যবহার করা হতে পারে। " })}<Link href="/app/shusthota">{t({ en: "Open Shusthota", bn: "সুস্থতা খুলুন" })}</Link></p></div></header>
      {ai.consentSync === "failed" && <p className="note w" role="alert">{t({ en: "Your last AI choice could not be saved to your account, so the server may still use the older choice. Check your connection and toggle it again.", bn: "আপনার শেষ এআই বাছাই অ্যাকাউন্টে রাখা যায়নি, তাই সার্ভার হয়তো আগের বাছাইই ব্যবহার করবে। সংযোগ দেখে আবার বদলে দিন।" })}</p>}
      {ai.consentSync === "saving" && <p className="sm mu" role="status">{t({ en: "Saving your AI choice to your account…", bn: "আপনার এআই বাছাই অ্যাকাউন্টে রাখা হচ্ছে…" })}</p>}
      <section className="sec"><div className="sh"><h2>{t({ en: "Shusthota", bn: "সুস্থতা" })}</h2></div>{render(shusthota)}</section>
      <section className="sec"><div className="sh"><h2>{t({ en: "Other modules", bn: "অন্যান্য মডিউল" })}</h2></div>{render(others)}</section>
      <section className="sec"><div className="sh"><h2>{t({ en: "Never used by AI", bn: "এআই কখনো ব্যবহার করে না" })}</h2></div>{render(locked)}</section>
      <section className="sec"><div className="sh"><h2>{t({ en: "What AI received today", bn: "আজ এআই যা পেয়েছে" })}</h2><button type="button" className="btn" onClick={clearAiLog}>{t({ en: "Clear this list", bn: "এই তালিকা মুছুন" })}</button></div>
        {ai.log.length === 0 ? <p className="sm mu">{t({ en: "Nothing yet on this device. This list is kept only here, for this visit.", bn: "এই ডিভাইসে এখনও কিছু নেই। এই তালিকা শুধু এখানেই, এইবারের জন্য থাকে।" })}</p> : ai.log.map(entry => <div className="tick" key={`${entry.at}-${entry.text}`} style={{ gridTemplateColumns: "6em minmax(0,1fr)" }}><time className="sm mu" dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleTimeString(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD", { hour: "2-digit", minute: "2-digit" })}</time><span className="sm"><b>{entry.area}</b> · {entry.text}</span></div>)}
        <p className="xs mu" style={{ marginTop: 8 }}><StatusLabel kind="working" /> {t({ en: "built and available to turn on", bn: "তৈরি, চাইলে চালু করা যায়" })} · <StatusLabel kind="prototype" /> {t({ en: "limited preview", bn: "সীমিত প্রিভিউ" })} · <StatusLabel kind="future" /> {t({ en: "not built", bn: "তৈরি হয়নি" })}</p></section>
    </div>
  );
}
