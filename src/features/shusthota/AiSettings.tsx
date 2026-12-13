"use client";

import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import { clearAiLog, setAiFeature, useAiDemo, type AiFeature } from "./ai-demo-store";
import { StatusLabel, Toggle } from "./V6Ui";
import "./shusthota-v6.css";

/** Settings › AI and privacy (v6). Shusthota preferences are saved on this device. */
type Words = { en: string; bn: string };
type Row = { feature?: AiFeature; kind: "working" | "prototype" | "future"; title: Words; sends: Words; never: Words; locked?: boolean };
const shusthota: Row[] = [
  { feature: "reflection", kind: "prototype", title: { en: "Weekly reflection", bn: "সাপ্তাহিক প্রতিফলন" }, sends: { en: "Only fixed synthetic facts when you run the demo.", bn: "ডেমো চালালে শুধু নির্ধারিত কৃত্রিম তথ্য।" }, never: { en: "Your notes, diary, water amounts, names.", bn: "আপনার নোট, ডায়েরি, পানির পরিমাণ, নাম।" } },
  { feature: "finder", kind: "prototype", title: { en: "Find calming guides", bn: "শান্ত থাকার গাইড খোঁজা" }, sends: { en: "A guide category, format and language. Typed text stays on this device.", bn: "গাইডের বিভাগ, ধরন ও ভাষা। টাইপ করা লেখা ডিভাইসেই থাকে।" }, never: { en: "Check-ins, diary, who you are.", bn: "খোঁজখবর, ডায়েরি, আপনার পরিচয়।" } },
  { feature: "outdoor", kind: "prototype", title: { en: "Explain outdoor numbers", bn: "বাইরের সংখ্যার ব্যাখ্যা" }, sends: { en: "Measurement types from a fixed example or public readings.", bn: "নির্ধারিত উদাহরণ বা জনসাধারণের পরিমাপের ধরন।" }, never: { en: "Your name, district or exact location.", bn: "আপনার নাম, জেলা বা সঠিক অবস্থান।" } },
];
const others: Row[] = [
  { feature: "stage", kind: "working", title: { en: "Barta: suggestions for your stage", bn: "বার্তা: আপনার ধাপের পরামর্শ" }, sends: { en: "Your life stage only.", bn: "শুধু আপনার জীবনের ধাপ।" }, never: { en: "Check-ins, diary.", bn: "খোঁজখবর, ডায়েরি।" } },
  { feature: "voice", kind: "working", title: { en: "Voice commands", bn: "ভয়েস কমান্ড" }, sends: { en: "Only what you say to the assistant.", bn: "শুধু আপনি সহকারীকে যা বলেন।" }, never: { en: "Anything you did not say aloud.", bn: "আপনি জোরে না বললে কিছুই নয়।" } },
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
      <span><b>{t(row.title)}</b> <StatusLabel kind={row.kind} /><br />
        <span className="sm"><b>{t({ en: "Sends:", bn: "পাঠায়:" })}</b> {t(row.sends)}</span><br />
        <span className="sm mu"><b>{t({ en: "Never sends:", bn: "কখনো পাঠায় না:" })}</b> {t(row.never)}</span></span>
      {row.locked ? <span className="tag">🔒 {t({ en: "Locked", bn: "বন্ধ" })}</span> : row.feature && <Toggle on={ai.enabled[row.feature]} label={t(row.title)} onChange={on => setAiFeature(row.feature as AiFeature, on)} />}
    </div>
  ));
  return (
    <div className="sv6" lang={language}>
      <header className="hello"><div>{!embedded && <p className="src">{t({ en: "Settings", bn: "সেটিংস" })}</p>}<h2 style={{ fontSize: "1.6em" }}>{t({ en: "AI and privacy", bn: "এআই ও গোপনীয়তা" })}</h2>
        <p className="mu">{t({ en: "Every AI feature is optional and off or on here. Prototypes may use synthetic examples or select from published public content. ", bn: "প্রতিটি এআই সুবিধা ঐচ্ছিক, এখানে চালু বা বন্ধ করুন। প্রোটোটাইপে কৃত্রিম উদাহরণ বা প্রকাশিত জনসাধারণের তথ্য ব্যবহার করা হতে পারে। " })}<Link href="/app/shusthota">{t({ en: "Open Shusthota", bn: "সুস্থতা খুলুন" })}</Link></p></div></header>
      <section className="sec"><div className="sh"><h2>Shusthota</h2></div>{render(shusthota)}</section>
      <section className="sec"><div className="sh"><h2>{t({ en: "Other modules", bn: "অন্যান্য মডিউল" })}</h2></div>{render(others)}</section>
      <section className="sec"><div className="sh"><h2>{t({ en: "Never used by AI", bn: "এআই কখনো ব্যবহার করে না" })}</h2></div>{render(locked)}</section>
      <section className="sec"><div className="sh"><h2>{t({ en: "What AI received today", bn: "আজ এআই যা পেয়েছে" })}</h2><button type="button" className="btn" onClick={clearAiLog}>{t({ en: "Clear this list", bn: "এই তালিকা মুছুন" })}</button></div>
        {ai.log.length === 0 ? <p className="sm mu">{t({ en: "Nothing yet.", bn: "এখনও কিছু নেই।" })}</p> : ai.log.map(entry => <div className="tick" key={`${entry.at}-${entry.text}`} style={{ gridTemplateColumns: "6em minmax(0,1fr)" }}><time className="sm mu" dateTime={new Date(entry.at).toISOString()}>{new Date(entry.at).toLocaleTimeString(language === "bn" ? "bn-BD" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</time><span className="sm"><b>{entry.area}</b> · {entry.text}</span></div>)}
        <p className="xs mu" style={{ marginTop: 8 }}><StatusLabel kind="working" /> {t({ en: "built and live", bn: "তৈরি ও চালু" })} · <StatusLabel kind="prototype" /> {t({ en: "limited preview", bn: "সীমিত প্রিভিউ" })} · <StatusLabel kind="future" /> {t({ en: "not built", bn: "তৈরি হয়নি" })}</p></section>
    </div>
  );
}
