"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import { shusthotaEducationResponse, type EducationFocus } from "@/lib/contracts/shusthota-education";
import { publicEducationOptions } from "./public-education";
import { AiBadge } from "./V6Ui";

type Match = ReturnType<typeof publicEducationOptions>[number];

export async function selectPublicEducation(focus: EducationFocus, language: "bn" | "en", signal: AbortSignal) {
  const response = await fetch("/api/ai/shusthota-education", {
    method: "POST", credentials: "omit", cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ focus, language }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });
  const result = shusthotaEducationResponse.parse(await response.json());
  if (response.ok && result.mode === "model") {
    const match = publicEducationOptions(focus, language).find(item => item.topic === result.topic);
    if (match) return { kind: "model", match } as const;
  }
  return { kind: result.mode === "no_match" ? "none" : "unavailable" } as const;
}

export function SelectedPublicEducation({ match, showExcerpt = true }: { match: Match; showExcerpt?: boolean }) {
  const { t } = useLanguage();
  return <div className="sm" style={{ marginTop: 8 }}>
    <AiBadge>{t({ en: "Selected by Gemini", bn: "Gemini বেছে দিয়েছে" })}</AiBadge>
    <p><b>{match.question}</b></p>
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

export function PublicEducationPick({ focus }: { focus: "food" | "movement" }) {
  const { language } = useLanguage();
  return <EducationControl key={language} focus={focus} />;
}

function EducationControl({ focus }: { focus: "food" | "movement" }) {
  const { language, t } = useLanguage();
  const request = useRef<AbortController | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof selectPublicEducation>> | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => () => request.current?.abort(), []);

  async function run() {
    request.current?.abort();
    const next = new AbortController();
    request.current = next;
    setResult(null);
    setLoading(true);
    try {
      const match = await selectPublicEducation(focus, language, next.signal);
      if (!next.signal.aborted) setResult(match);
    } catch {
      if (!next.signal.aborted) setResult({ kind: "unavailable" });
    } finally {
      if (!next.signal.aborted) setLoading(false);
    }
  }

  return <div className="sm">
    <button type="button" className="link plain sm" disabled={loading} onClick={() => void run()}>
      {focus === "food" ? t({ en: "Find food information with Gemini", bn: "Gemini দিয়ে খাবারের তথ্য খুঁজুন" }) :
        t({ en: "Find movement information with Gemini", bn: "Gemini দিয়ে নড়াচড়ার তথ্য খুঁজুন" })}
    </button>
    <div role="status">
      {loading && t({ en: "Looking in Barta’s published sources…", bn: "বার্তার প্রকাশিত উৎসে খোঁজা হচ্ছে…" })}
      {result?.kind === "none" && t({ en: "No approved topic matched.", bn: "অনুমোদিত কোনো বিষয় মেলেনি।" })}
      {result?.kind === "unavailable" && t({ en: "Gemini is unavailable. You can still open Barta.", bn: "Gemini এখন পাওয়া যাচ্ছে না। বার্তা খুলতে পারেন।" })}
      {result?.kind === "model" && <SelectedPublicEducation match={result.match} showExcerpt={focus === "food"} />}
    </div>
  </div>;
}
