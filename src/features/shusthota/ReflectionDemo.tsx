"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { reflectionDemoResponse } from "@/lib/contracts/shusthota-reflection";
import { reflectionMetrics, syntheticReflectionFacts, type ReflectionFact } from "./wellness-reflection";
import { logAiDemo, setAiFeature, syncAiConsent, useAiDemo } from "./ai-demo-store";

const reflectionMetricLabels = {
  mood: { en: "Mood", bn: "মন" },
  energy: { en: "Energy", bn: "শক্তি" },
  water: { en: "Recorded water", bn: "নথিভুক্ত পানি" },
};
const reflectionAnswers: Record<string, { en: string; bn: string }> = {
  comfortable: { en: "Comfortable", bn: "স্বস্তিতে" }, mixed: { en: "Mixed", bn: "মিশ্র" },
  difficult: { en: "Difficult", bn: "কঠিন" }, prefer_not_to_say: { en: "Prefer not to say", bn: "বলতে চাই না" },
  low: { en: "Low", bn: "কম" }, medium: { en: "Medium", bn: "মাঝারি" }, high: { en: "High", bn: "বেশি" },
};

const example = reflectionMetrics.flatMap(metric => syntheticReflectionFacts.filter(fact => fact.metric === metric).slice(0, 1));

export function ReflectionDemo() {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-GB";
  const [status, setStatus] = useState<"idle" | "loading" | "cancelled" | "off" | "consent_off" | "busy" | "unavailable" | "demo">("idle");
  const [selected, setSelected] = useState<ReflectionFact[]>([]);
  const pending = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!ai.enabled.reflection && pending.current) {
      pending.current.abort();
      pending.current = null;
      setStatus("idle");
    }
  }, [ai.enabled.reflection]);

  function cancel() {
    if (!pending.current) return;
    pending.current.abort();
    pending.current = null;
    setStatus("cancelled");
  }

  async function run() {
    if (!ai.enabled.reflection || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setSelected([]);
    setStatus("loading");
    logAiDemo(
      t({ en: "Weekly reflection", bn: "সাপ্তাহিক প্রতিফলন" }),
      t({ en: "Only fixed synthetic facts; none of your entries", bn: "শুধু নির্ধারিত কৃত্রিম তথ্য; আপনার কোনো এন্ট্রি নয়" }),
    );
    try {
      if (!(await syncAiConsent())) { if (!controller.signal.aborted) setStatus("unavailable"); return; }
      const response = await fetch("/api/ai/shusthota-reflection-demo", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: "{}",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
      });
      const result = reflectionDemoResponse.parse(await response.json());
      if (controller.signal.aborted) return;
      if (response.ok && result.mode === "demo") {
        const facts = result.items.flatMap(({ factId, templateId }) =>
          syntheticReflectionFacts.filter(fact => fact.id === factId && fact.templateId === templateId));
        setSelected(facts);
        setStatus("demo");
      } else if (result.mode === "forbidden" && result.reason === "consent_off") setStatus("consent_off");
      else if (response.status === 429 || result.mode === "busy") setStatus("busy");
      else setStatus(result.mode === "off" ? "off" : "unavailable");
    } catch {
      if (!controller.signal.aborted) setStatus("unavailable");
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        if (document.activeElement === cancelButton.current) trigger.current?.focus();
      }
    }
  }

  return (
    <div className="reflection-demo">
      <div data-reflection-mode={status === "demo" ? "demo" : status === "off" ? "off" : "sample"}>
        <p>{t({ en: "The demo sends fixed synthetic facts to AI (Gemini, or a free OpenRouter model if Gemini is unavailable), which can choose and order up to three. None of your entries are sent.", bn: "ডেমো নির্ধারিত কৃত্রিম তথ্য এআই-তে পাঠায় (Gemini, বা Gemini না পাওয়া গেলে ফ্রি OpenRouter মডেল)। সেখান থেকে সর্বোচ্চ তিনটি তথ্য বেছে সাজানো যায়। আপনার কোনো এন্ট্রি পাঠানো হয় না।" })}</p>
        {!ai.consentLoaded && <p className="sm mu" role="status">{t({ en: "Loading your AI choice…", bn: "আপনার এআই বাছাই আনা হচ্ছে…" })}</p>}
        {ai.consentLoaded && !ai.enabled.reflection && <p className="sm mu">{t({ en: "The AI demo is turned off. The fixed example is below. ", bn: "এআই ডেমো বন্ধ আছে। নিচে নির্ধারিত উদাহরণ দেখুন। " })}
          <button type="button" className="link plain xs" onClick={() => setAiFeature("reflection", true)}>{t({ en: "Turn it on", bn: "চালু করুন" })}</button></p>}
        <div className="row">
          <button type="button" ref={trigger} className="btn" aria-disabled={status === "loading" || !ai.enabled.reflection} onClick={() => void run()}>
            {t({ en: "Arrange sample with AI", bn: "এআই দিয়ে নমুনা সাজান" })}
          </button>
          {status === "loading" && <button type="button" ref={cancelButton} className="btn" onClick={() => { cancel(); trigger.current?.focus(); }}>
            {t({ en: "Cancel demo", bn: "ডেমো বাতিল করুন" })}
          </button>}
        </div>
        <div role="status" className="sm mu">
          {status === "loading" && t({ en: "Arranging the synthetic example…", bn: "কৃত্রিম উদাহরণ সাজানো হচ্ছে…" })}
          {status === "off" && t({ en: "AI demo is off. The fixed example is below.", bn: "এআই ডেমো বন্ধ। নিচে নির্ধারিত উদাহরণ দেখুন।" })}
          {status === "consent_off" && <>{t({ en: "This AI choice is turned off in your settings, so the demo was not sent to AI. The fixed example is below. ", bn: "আপনার সেটিংসে এই এআই পছন্দ বন্ধ আছে, তাই ডেমো এআই-তে পাঠানো হয়নি। নিচে নির্ধারিত উদাহরণ দেখুন। " })}
            <button type="button" className="link plain xs" onClick={() => setAiFeature("reflection", true)}>{t({ en: "Turn it on", bn: "চালু করুন" })}</button></>}
          {status === "busy" && t({ en: "AI is busy right now (too many requests). Wait a little, then try again. The fixed example is below.", bn: "এআই এখন ব্যস্ত (অনেক অনুরোধ এসেছে)। একটু অপেক্ষা করে আবার চেষ্টা করুন। নিচে নির্ধারিত উদাহরণ দেখুন।" })}
          {status === "unavailable" && t({ en: "AI demo is unavailable right now. The fixed example is below.", bn: "এআই ডেমো এখন পাওয়া যাচ্ছে না। নিচে নির্ধারিত উদাহরণ দেখুন।" })}
          {status === "cancelled" && t({ en: "Demo cancelled.", bn: "ডেমো বাতিল হয়েছে।" })}
          {status === "demo" && t({ en: "The AI demo is ready.", bn: "এআই ডেমো প্রস্তুত।" })}
        </div>
        <h4>{status === "demo" ? t({ en: "Arranged by AI · sample data", bn: "এআই সাজিয়েছে · নমুনা তথ্য" }) : t({ en: "Fixed example · synthetic data", bn: "নির্ধারিত উদাহরণ · কৃত্রিম তথ্য" })}</h4>
        <ul>{(status === "demo" ? selected : example).map(fact => {
          const numerator = fact.numerator.toLocaleString(locale);
          const denominator = fact.denominator.toLocaleString(locale);
          const answer = fact.unit === "days" ? t(reflectionAnswers[fact.id.split("-")[2]]) : "";
          return <li key={fact.id}>
            <b>{t(reflectionMetricLabels[fact.metric])}</b>{" "}
            {fact.unit === "mL" ? t({ en: `${numerator} mL across ${denominator} days with an entry`, bn: `${denominator} দিনে ${numerator} মি.লি. এন্ট্রি` }) :
              t({ en: `${answer} on ${numerator} of ${denominator} days answered`, bn: `উত্তর দেওয়া ${denominator} দিনের মধ্যে ${numerator} দিন ${answer}` })}
          </li>;
        })}</ul>
      </div>
    </div>
  );
}
