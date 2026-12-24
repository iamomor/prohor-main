"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import type { OutdoorResponse } from "@/lib/contracts/outdoor";
import { outdoorExplanationResponse, publishedOutdoorTemplates, type OutdoorFact } from "@/lib/contracts/shusthota-outdoor";
import { isStale, isTodayInDhaka } from "./outdoor";
import { AiBadge } from "../V6Ui";
import { logAiDemo, setAiFeature, syncAiConsent, useAiDemo } from "../ai-demo-store";

const definitions = {
  current_temperature: {
    en: "Air temperature and feels-like temperature are two different readings. Feels-like is the provider's estimate of how outdoor conditions feel.",
    bn: "বাতাসের তাপমাত্রা আর অনুভূত তাপমাত্রা আলাদা। অনুভূত তাপমাত্রা হলো বাইরের অবস্থা কেমন লাগতে পারে তার একটি মডেলভিত্তিক অনুমান।",
  },
  today_peak: {
    en: "Today’s highest feels-like temperature is the provider's modeled maximum for this day in Bangladesh time.",
    bn: "আজকের সর্বোচ্চ অনুভূত তাপমাত্রা হলো বাংলাদেশ সময়ে এই দিনের জন্য মডেলের সর্বোচ্চ অনুমান।",
  },
  us_aqi: {
    en: "US AQI is an index for reporting air quality. The higher the number, the worse the air.",
    bn: "বাতাসের মান (US AQI) বাতাস কতটা খারাপ তা জানানোর একটি সূচক। সংখ্যা যত বেশি, বাতাস তত খারাপ।",
  },
  pm25: {
    en: "PM2.5 describes fine particles in air. This reading is a concentration in micrograms per cubic metre.",
    bn: "PM2.5 বাতাসের সূক্ষ্ম কণা বোঝায়। এর ঘনত্ব প্রতি ঘনমিটারে মাইক্রোগ্রাম এককে দেওয়া হয়।",
  },
} as const;

export function OutdoorExplanation({ data, now }: { data: OutdoorResponse | null; now: number }) {
  const { language } = useLanguage();
  const facts: OutdoorFact[] = [];
  if (data?.weather && !isStale(data.weather.observedAt, now)) {
    facts.push("current_temperature");
    if (isTodayInDhaka(data.weather.observedAt, now)) facts.push("today_peak");
  }
  if (data?.air && !isStale(data.air.observedAt, now)) facts.push("us_aqi", "pm25");
  // No reviewed outdoor template is published yet, so Gemini only picks which
  // fixed plain definition to show first (the route's highlight path). The
  // measurement *types* sent are the ones actually on screen — never values,
  // district or location — so they are not dressed up as a synthetic example.
  const demo = publishedOutdoorTemplates({ language, facts }).length === 0;
  return <ExplanationControl key={`${language}:${data?.district}:${data?.weather?.observedAt}:${data?.air?.observedAt}:${facts.join(",")}`}
    facts={facts} demo={demo} />;
}

/**
 * Deterministic plain-language definition of a reading (air quality first).
 * Shown whenever the Gemini explanation is off, missing data, or
 * unavailable, so she is never left with a bare "no explanation".
 * Labelled as not AI.
 */
export function PlainExplanation({ facts }: { facts: OutdoorFact[] }) {
  const { t } = useLanguage();
  const fact = facts.includes("us_aqi") ? "us_aqi" : facts.find(item => item in definitions);
  if (!fact) return null;
  return <p className="sm mu" style={{ marginTop: 6 }}>
    <span className="xs mu">{t({ en: "Plain explanation (not AI): ", bn: "সহজ ব্যাখ্যা (এআই নয়): " })}</span>
    {t(definitions[fact])}
  </p>;
}

function ExplanationControl({ facts, demo }: { facts: OutdoorFact[]; demo: boolean }) {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const [status, setStatus] = useState<"idle" | "loading" | "unavailable" | "consent_off" | "busy" | "service_off" | "sync_failed">("idle");
  const [templateId, setTemplateId] = useState("");
  const [highlight, setHighlight] = useState<OutdoorFact | null>(null);
  const controller = useRef<AbortController | null>(null);
  const template = publishedOutdoorTemplates({ language, facts }).find(option => option.id === templateId);
  useEffect(() => () => controller.current?.abort(), []);
  // Turning the explanation AI off stops any pending request and clears its
  // result. Aborting is external cleanup (effect); clearing state adjusts
  // during render when the toggle changes, per React's recommended pattern.
  useEffect(() => {
    if (!ai.enabled.outdoor) controller.current?.abort();
  }, [ai.enabled.outdoor]);
  const [prevOutdoorEnabled, setPrevOutdoorEnabled] = useState(ai.enabled.outdoor);
  if (ai.enabled.outdoor !== prevOutdoorEnabled) {
    setPrevOutdoorEnabled(ai.enabled.outdoor);
    if (!ai.enabled.outdoor) {
      setStatus("idle");
      setTemplateId("");
      setHighlight(null);
    }
  }

  async function explain() {
    if (!ai.enabled.outdoor) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setStatus("loading");
    setTemplateId("");
    setHighlight(null);
    logAiDemo(
      t({ en: "Explain outdoor numbers", bn: "বাইরের সংখ্যার ব্যাখ্যা" }),
      t({ en: "Measurement types and language only; no values, district or location", bn: "শুধু পরিমাপের ধরন ও ভাষা; কোনো মান, জেলা বা অবস্থান নয়" }),
    );
    try {
      if (!(await syncAiConsent())) { if (!next.signal.aborted) setStatus("sync_failed"); return; }
      const response = await fetch("/api/ai/shusthota-outdoor", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, facts, ...(demo ? { demo: true } : {}) }),
        signal: AbortSignal.any([next.signal, AbortSignal.timeout(6000)]),
      });
      const result = outdoorExplanationResponse.parse(await response.json());
      if (next.signal.aborted) return;
      if (response.ok && !demo && result.mode === "selected" &&
          publishedOutdoorTemplates({ language, facts }).some(option => option.id === result.templateId)) {
        setTemplateId(result.templateId);
        setStatus("idle");
      } else if (response.ok && demo && result.mode === "highlight" && facts.includes(result.fact)) {
        setHighlight(result.fact);
        setStatus("idle");
      } else if (result.mode === "off") setStatus("service_off");
      else if (result.mode === "forbidden" && result.reason === "consent_off") setStatus("consent_off");
      else if (response.status === 429 || result.mode === "busy") setStatus("busy");
      else setStatus("unavailable");
    } catch {
      if (!next.signal.aborted) { setTemplateId(""); setStatus("unavailable"); }
    }
  }

  const plainFallback = <PlainExplanation facts={facts} />;
  if (!ai.enabled.outdoor) {
    return <div className="sm">
      <p className="sm mu">{t({ en: "AI explanation is turned off. The numbers above are still correct and sourced.", bn: "এআই ব্যাখ্যা বন্ধ আছে। ওপরের সংখ্যাগুলো ঠিকই আছে ও উৎসসহ।" })}</p>
      {plainFallback}
      <button type="button" className="link plain xs" onClick={() => setAiFeature("outdoor", true)}>{t({ en: "Turn AI explanation on", bn: "এআই ব্যাখ্যা চালু করুন" })}</button>
    </div>;
  }
  return <div className="sm">
    <button type="button" className="btn" disabled={status === "loading"}
      onClick={() => void explain()}>{t({ en: "Explain a reading with AI", bn: "এআই দিয়ে একটি পরিমাপ বুঝুন" })}</button>
    <p className="xs mu" style={{ marginTop: 4 }}>{t({ en: "Only measurement types and language are sent — no values, district or location. The explanation wording is fixed sample wording, awaiting review.", bn: "শুধু পরিমাপের ধরন ও ভাষা পাঠানো হয় — কোনো মান, জেলা বা অবস্থান নয়। ব্যাখ্যার লেখা নির্দিষ্ট নমুনা লেখা, যাচাই বাকি।" })}</p>
    <div role="status" style={{ marginTop: 6 }}>
      {status === "loading" && t({ en: "Looking for an explanation…", bn: "ব্যাখ্যা খোঁজা হচ্ছে…" })}
      {status === "unavailable" && <>{t({ en: "The AI explanation is not available right now.", bn: "এআই ব্যাখ্যা এখন পাওয়া যাচ্ছে না।" })}{plainFallback}</>}
      {status === "consent_off" && <>{t({ en: "This AI feature is turned off in your account, so nothing was sent. Turn it off and on here, or check AI settings.", bn: "এই এআই সুবিধা আপনার অ্যাকাউন্টে বন্ধ আছে, তাই কিছু পাঠানো হয়নি। এখানে বন্ধ করে আবার চালু করুন, অথবা এআই সেটিংস দেখুন।" })}{plainFallback}</>}
      {status === "busy" && <>{t({ en: "That was a lot of requests at once. Please wait a minute and try again.", bn: "একটু বেশি অনুরোধ হয়ে গেছে। এক মিনিট অপেক্ষা করে আবার চেষ্টা করুন।" })}{plainFallback}</>}
      {status === "service_off" && <>{t({ en: "Your AI choice is on, but the AI service is switched off on our server right now, so nothing was sent.", bn: "আপনার এআই পছন্দ চালু আছে, কিন্তু আমাদের সার্ভারে এআই সেবা এখন বন্ধ, তাই কিছু পাঠানো হয়নি।" })}{plainFallback}</>}
      {status === "sync_failed" && <>{t({ en: "Your AI choice could not be saved to your account, so nothing was sent. Check your connection and try again.", bn: "আপনার এআই পছন্দ অ্যাকাউন্টে রাখা যায়নি, তাই কিছু পাঠানো হয়নি। সংযোগ দেখে আবার চেষ্টা করুন।" })}{plainFallback}</>}
      {(highlight || template) && <><AiBadge>{demo
        ? t({ en: "Picked by AI · sample wording, awaiting review", bn: "এআই বেছে দিয়েছে · নমুনা লেখা, যাচাই বাকি" })
        : t({ en: "Selected by AI", bn: "এআই বেছে দিয়েছে" })}</AiBadge>
        <p>{template?.text ?? (highlight ? t(definitions[highlight]) : "")}</p>
        {template && <p className="xs mu">{template.sourceReference}</p>}</>}
    </div>
  </div>;
}
