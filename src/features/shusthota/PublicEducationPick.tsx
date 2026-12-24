"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { shusthotaEducationResponse, type EducationFocus } from "@/lib/contracts/shusthota-education";
import { logAiDemo, setAiFeature, syncAiConsent, useAiDemo } from "./ai-demo-store";
import type { FoodStage } from "./nutrition";
import { publicEducationOptions } from "./public-education";
import { AiBadge } from "./V6Ui";
import { busyWaitWords } from "./format";
import { SpeakButton } from "./voice/SpeakButton";

type Match = ReturnType<typeof publicEducationOptions>[number];

/**
 * Topics that fit her life stage, mirroring foodFor() in nutrition.ts: food
 * guidance exists only where reviewed passages exist for the stage, and the
 * movement topics are pregnancy / pregnancy-or-after-birth framed. The stage
 * itself stays on this device; only the focus and language are sent, and a
 * Gemini pick outside the stage list is not shown.
 */
const stageTopics: Record<"food" | "movement", Record<FoodStage, readonly string[]>> = {
  food: {
    before_pregnancy: [],
    pregnancy: ["nutrition", "balancedMeals", "foodSafety", "ironFolate"],
    after_birth: ["breastfeeding"],
  },
  movement: {
    before_pregnancy: [],
    pregnancy: ["exercise", "everydayWellbeing"],
    after_birth: ["everydayWellbeing"],
  },
};

// Chip/category picks repeat (ঘুম → শ্বাস → ঘুম): cache this visit's model
// pick per category+language so repeats never burn the rate limit or quota.
// Consent is still checked by callers before this runs; toggling AI off
// clears results in the UI and this cache is never consulted while off.
const pickCache = new Map<string, { kind: "model"; match: Match }>();

export async function selectPublicEducation(
  focus: EducationFocus, language: "bn" | "en", signal: AbortSignal,
  allowedTopics?: readonly string[],
  purpose: "stage" | "finder" = "stage",
) {
  const cacheKey = `${purpose}:${focus}:${language}:${allowedTopics?.join(",") ?? ""}`;
  const cached = pickCache.get(cacheKey);
  if (cached) return cached;
  // No reviewed topic exists for this focus yet (e.g. breathing): say so
  // on-device instead of spending a rate-limited AI call that could only
  // return no_match or an off-topic substitute. Callers fall back to the
  // labelled sample guide for the category.
  if (publicEducationOptions(focus, language).length === 0) return { kind: "none" } as const;
  logAiDemo(
    language === "bn" ? "জনশিক্ষা বাছাই" : "Public education pick",
    language === "bn"
      ? `বিভাগ (${focus}) ও ভাষা; আপনার লেখা বা ধাপ পাঠানো হয়নি`
      : `Category (${focus}) and language; not your words or life stage`,
  );
  const response = await fetch("/api/ai/shusthota-education", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ focus, language, purpose }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });
  const result = shusthotaEducationResponse.parse(await response.json());
  // Honest, distinct outcomes: consent off is her choice to change; the
  // server AI switch being off is ours; busy is a wait-and-retry. A bare
  // 403 without the consent_off reason is never blamed on her setting.
  if (result.mode === "forbidden" && result.reason === "consent_off") return { kind: "consent_off" } as const;
  if (result.mode === "off") return { kind: "service_off" } as const;
  if (response.status === 429 || result.mode === "busy") {
    const retryAfter = Number(response.headers.get("Retry-After"));
    return { kind: "busy", retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined } as const;
  }
  if (response.ok && result.mode === "model") {
    if (allowedTopics && !allowedTopics.includes(result.topic)) return { kind: "none" } as const;
    const match = publicEducationOptions(focus, language).find(item => item.topic === result.topic);
    if (match) { const hit = { kind: "model", match } as const; pickCache.set(cacheKey, hit); return hit; }
  }
  return { kind: result.mode === "no_match" ? "none" : "unavailable" } as const;
}

export function SelectedPublicEducation({ match, showExcerpt = true }: { match: Match; showExcerpt?: boolean }) {
  const { t } = useLanguage();
  return <div className="sm" style={{ marginTop: 8 }}>
    <AiBadge>{t({ en: "Selected by AI", bn: "এআই বেছে দিয়েছে" })}</AiBadge>
    <p><b>{match.question}</b></p>
    <SpeakButton text={`${match.question} ${match.text}`} allowHosted label={t({ en: "Read this aloud", bn: "এটি পড়ে শোনান" })} />
    {showExcerpt && <details className="more">
      <summary>{t({ en: "Read the source excerpt", bn: "উৎসের অংশ পড়ুন" })}</summary>
      <div><p>{match.text}</p></div>
    </details>}
    <p className="xs mu"><a href={match.source.url}>{match.source.publisher} · {match.source.title}</a></p>
    <a className="link sm" href={`/app/ask?q=${encodeURIComponent(match.question)}`}>
      {t({ en: "Open this topic in Barta", bn: "বিষয়টি বার্তায় খুলুন" })}
    </a>
  </div>;
}

export function PublicEducationPick({ focus, stage }: { focus: "food" | "movement"; stage?: FoodStage }) {
  const { language } = useLanguage();
  return <EducationControl key={`${language}:${stage ?? "any"}`} focus={focus} stage={stage} />;
}

function EducationControl({ focus, stage }: { focus: "food" | "movement"; stage?: FoodStage }) {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const request = useRef<AbortController | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof selectPublicEducation>> | { kind: "off" } | { kind: "sync_failed" } | { kind: "loading_choice" } | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  // Turning the stage AI off stops any pending pick and clears its result.
  // Aborting is external cleanup (effect); clearing state adjusts during
  // render when the toggle changes, per React's recommended pattern.
  useEffect(() => {
    if (ai.consentLoaded && !ai.enabled.stage) request.current?.abort();
  }, [ai.consentLoaded, ai.enabled.stage]);
  const [prevStageEnabled, setPrevStageEnabled] = useState(ai.enabled.stage);
  if (ai.enabled.stage !== prevStageEnabled) {
    setPrevStageEnabled(ai.enabled.stage);
    if (ai.consentLoaded && !ai.enabled.stage) {
      setLoading(false);
      setResult(current => (current && current.kind !== "off" ? null : current));
    }
  }

  async function run() {
    if (!ai.consentLoaded) { setResult({ kind: "loading_choice" }); return; }
    if (!ai.enabled.stage) { setResult({ kind: "off" }); return; }
    const allowed = stage ? stageTopics[focus][stage] : undefined;
    // No reviewed topic fits this stage: say so without calling Gemini.
    if (allowed && !publicEducationOptions(focus, language).some(item => allowed.includes(item.topic))) {
      setResult({ kind: "none" });
      return;
    }
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    setResult(null);
    setLoading(true);
    try {
      if (!(await syncAiConsent())) { if (!next.signal.aborted) setResult({ kind: "sync_failed" }); return; }
      const match = await selectPublicEducation(focus, language, next.signal, allowed);
      if (!next.signal.aborted) setResult(match);
    } catch {
      if (!next.signal.aborted) setResult({ kind: "unavailable" });
    } finally {
      if (!next.signal.aborted) setLoading(false);
    }
  }

  return <div className="sm">
    <button type="button" className="btn" aria-pressed={ai.consentLoaded ? ai.enabled.stage : undefined} disabled={loading || !ai.consentLoaded} aria-describedby={!ai.consentLoaded ? "stage-ai-loading" : undefined} onClick={() => void run()}>
      {focus === "food" ? t({ en: "Find food information with AI", bn: "এআই দিয়ে খাবারের তথ্য খুঁজুন" }) :
        t({ en: "Find movement information with AI", bn: "এআই দিয়ে নড়াচড়ার তথ্য খুঁজুন" })}
    </button>
    {!ai.consentLoaded && <span className="xs mu" role="status" id="stage-ai-loading">{t({ en: "Loading your AI choice…", bn: "আপনার এআই বাছাই আনা হচ্ছে…" })}</span>}
    <div role="status">
      {loading && t({ en: "Looking in Barta’s published sources…", bn: "বার্তার প্রকাশিত উৎসে খোঁজা হচ্ছে…" })}
      {result?.kind === "loading_choice" && t({ en: "Loading your AI choice… try again in a moment. The reviewed information above still works without AI.", bn: "আপনার এআই বাছাই আনা হচ্ছে… একটু পরে আবার চেষ্টা করুন। ওপরের যাচাই করা তথ্য এআই ছাড়াই চলবে।" })}
      {result?.kind === "off" && <>{t({ en: "Stage suggestions are turned off. ", bn: "ধাপ অনুযায়ী পরামর্শ বন্ধ আছে। " })}
        <button type="button" className="btn" aria-pressed={false} onClick={() => setAiFeature("stage", true)}>{t({ en: "Turn it on", bn: "চালু করুন" })}</button>
        {t({ en: " The reviewed information above still works without AI.", bn: " ওপরের যাচাই করা তথ্য এআই ছাড়াই চলবে।" })}</>}
      {result?.kind === "none" && t({ en: "No approved topic matched.", bn: "অনুমোদিত কোনো বিষয় মেলেনি।" })}
      {result?.kind === "consent_off" && <>{t({ en: "This AI choice is turned off in your settings, so nothing was sent. ", bn: "আপনার সেটিংসে এই এআই পছন্দ বন্ধ আছে, তাই কিছু পাঠানো হয়নি। " })}
        <button type="button" className="btn" aria-pressed={false} onClick={() => setAiFeature("stage", true)}>{t({ en: "Turn it on", bn: "চালু করুন" })}</button>
        {t({ en: " The reviewed information above still works without AI.", bn: " ওপরের যাচাই করা তথ্য এআই ছাড়াই চলবে।" })}</>}
      {result?.kind === "busy" && <>{t({ en: "AI is busy right now (too many requests). ", bn: "এআই এখন ব্যস্ত (অনেক অনুরোধ এসেছে)। " })}{t(busyWaitWords(result.retryAfter))}{t({ en: " The reviewed information above still works.", bn: " ওপরের যাচাই করা তথ্য ঠিকই চলবে।" })}</>}
      {result?.kind === "service_off" && t({ en: "Your AI choice is on, but the AI service is switched off on our server right now, so nothing was sent. The reviewed information above still works.", bn: "আপনার এআই পছন্দ চালু আছে, কিন্তু আমাদের সার্ভারে এআই সেবা এখন বন্ধ, তাই কিছু পাঠানো হয়নি। ওপরের যাচাই করা তথ্য ঠিকই চলবে।" })}
      {result?.kind === "sync_failed" && t({ en: "Your AI choice could not be saved to your account, so nothing was sent. Check your connection and try again.", bn: "আপনার এআই পছন্দ অ্যাকাউন্টে রাখা যায়নি, তাই কিছু পাঠানো হয়নি। সংযোগ দেখে আবার চেষ্টা করুন।" })}
      {result?.kind === "unavailable" && t({ en: "AI is unavailable right now. You can still open Barta.", bn: "এআই এখন পাওয়া যাচ্ছে না। বার্তা খুলতে পারেন।" })}
      {result?.kind === "model" && <SelectedPublicEducation match={result.match} />}
    </div>
  </div>;
}
