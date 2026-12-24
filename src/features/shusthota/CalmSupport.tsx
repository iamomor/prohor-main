"use client";

import { useEffect, useRef, useState } from "react";
import { SpeakButton } from "./voice/SpeakButton";
import { getBartaSafetyResponse } from "@/features/barta/safety-gate";
import { calmMatchReasons, calmSearchResponse } from "@/lib/contracts/shusthota-calm";
import { calmOption, eligibleCalmOptions, syntheticCalmOptions } from "./calm-catalog";
import { CalmRecording } from "./CalmRecording";
import { SelectedPublicEducation, selectPublicEducation } from "./PublicEducationPick";
import { useLanguage } from "@/i18n/use-language";
import { logAiDemo, setAiFeature, syncAiConsent, useAiDemo, waitForAiConsentLoaded } from "./ai-demo-store";
import type { EducationFocus } from "@/lib/contracts/shusthota-education";
import { choices } from "./FiveMinutes";
import { getPublishedReviewedResources, resourceCategories, type ResourceCategory } from "./reviewed-content";
import { AiBadge, bdDigits } from "./V6Ui";
import { busyWaitWords, graphemePreview } from "./format";
import { subscribeDeviceOwner } from "./device-prefs";
import { CALM_COUNT_CHANGED, calmSessionsThisWeek, noteCalmSession } from "./weekly-recap";

/** v6 "Five minutes for me": breathing player, the demo guide finder, and the reviewed-guide browser. */
type Words = { en: string; bn: string };
type Sample = { id: string; title: Words; topic: string; kind: "Audio" | "Read"; minutes: number; category: ResourceCategory; guide: string };
const categoryLabel: Record<ResourceCategory | "all", Words> = {
  all: { en: "All", bn: "সব" }, breathing: { en: "Breathing", bn: "শ্বাস" }, gentle_rest: { en: "Rest", bn: "বিশ্রাম" },
  mindful_calm: { en: "Mindful", bn: "মনোযোগ" }, body_awareness: { en: "Body", bn: "শরীর" },
};
// Sample guides for the finder demo. They reuse the existing draft calm scripts, are labelled Sample, and are not clinician-reviewed.
const samples: Sample[] = [
  { id: "S1", title: { en: "Slow breathing", bn: "ধীরে শ্বাস" }, topic: "breath", kind: "Audio", minutes: 4, category: "breathing", guide: "breathing" },
  { id: "S2", title: { en: "Sleep wind-down", bn: "ঘুমের আগে" }, topic: "sleep", kind: "Audio", minutes: 5, category: "gentle_rest", guide: "sleep" },
  { id: "S3", title: { en: "Body rest", bn: "শরীরের বিশ্রাম" }, topic: "tired", kind: "Read", minutes: 2, category: "body_awareness", guide: "rest" },
  { id: "S4", title: { en: "Quiet reflection", bn: "নীরব প্রার্থনা বা ভাবনা" }, topic: "low", kind: "Read", minutes: 3, category: "mindful_calm", guide: "quiet" },
];

/**
 * On-device word matching (Bangla / Banglish / English). Her words never
 * leave the device: a match yields only a guide category (which sample
 * guide to fall back to) and a fixed education focus id for the reviewed
 * catalog pick. A null focus means no reviewed topic honestly fits those
 * words (generic pain/tension), so the sample guide is shown without
 * spending an AI call on an off-topic substitute.
 * Latin/Banglish terms match whole words only, so "feedback" is not "back"
 * and "painting" is not "pain". Bangla terms match as stems, because
 * suffixes attach directly (ঘুমের, ব্যথায়, পিঠে).
 */
type FinderMatch = { category: ResourceCategory; focus: EducationFocus | null };
type Matcher = FinderMatch & { words: string[]; phrases: string[]; bangla: string[]; weight?: number };
const matchers: Matcher[] = [
  { category: "breathing", focus: "breathing", words: ["breath", "breathing", "breathe", "anxious", "anxiety", "restless", "uneasy", "shash", "shwas", "osthir", "ghabra", "ghabre"], phrases: [], bangla: ["শ্বাস", "অস্থির", "ঘাবড়"] },
  { category: "gentle_rest", focus: "gentle_rest", words: ["sleep", "sleeping", "sleepless", "insomnia", "ghum", "night", "tonight", "raat"], phrases: ["ghum asche na", "ghum ashena", "ghum hoyna", "ghum hocche na", "ghum parina"], bangla: ["ঘুম", "অনিদ্রা", "রাত", "জেগে"] },
  // Site-specific terms count double: "pain in my back" is back pain,
  // not generic pain, wherever the words fall in the sentence.
  { category: "body_awareness", focus: "back_pain", weight: 2, words: ["back", "backache", "pith", "kamar", "komor"], phrases: ["back pain", "pith betha", "pithe betha", "kamar betha", "komore betha"], bangla: ["পিঠ", "কোমর"] },
  { category: "body_awareness", focus: "body_awareness", words: ["tired", "exhausted", "klanto", "rest", "bishram"], phrases: ["body rest", "shorirer bishram", "sorirer bishram"], bangla: ["ক্লান্ত", "বিশ্রাম", "অবসন্ন"] },
  { category: "body_awareness", focus: null, words: ["pain", "pains", "painful", "betha", "tense"], phrases: [], bangla: ["ব্যথা"] },
  { category: "mindful_calm", focus: "mindful_calm", words: ["sad", "low", "worried", "worry", "chinta", "tension"], phrases: ["mon kharap", "mon valo na", "mon bhalo na", "kharap lagche"], bangla: ["মন খারাপ", "খারাপ লাগছে", "চিন্তা"] },
];

/**
 * Rank finder matches for her words, on-device. Each distinct matched term
 * scores (a phrase scores double); ties go to the match she mentioned
 * first, so "back pain, cannot sleep" and "cannot sleep, back pain" can
 * legitimately lead with different guides.
 */
function rankedMatches(query: string): FinderMatch[] {
  const lower = query.toLowerCase();
  const tokens = [...lower.matchAll(/[a-z]+/g)].map(match => ({ word: match[0], at: match.index ?? 0 }));
  return matchers
    .map(matcher => {
      let score = 0;
      let firstAt = Number.POSITIVE_INFINITY;
      for (const word of matcher.words) {
        const hit = tokens.find(token => token.word === word);
        if (hit) { score += matcher.weight ?? 1; firstAt = Math.min(firstAt, hit.at); }
      }
      for (const phrase of matcher.phrases) {
        const hit = new RegExp(`\\b${phrase.replace(/\s+/g, "\\s+")}\\b`).exec(lower);
        if (hit) { score += 2; firstAt = Math.min(firstAt, hit.index); }
      }
      for (const term of matcher.bangla) {
        const at = query.indexOf(term);
        if (at >= 0) { score += (term.includes(" ") ? 2 : 1) * (matcher.weight ?? 1); firstAt = Math.min(firstAt, at); }
      }
      return { category: matcher.category, focus: matcher.focus, score, firstAt };
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.firstAt - b.firstAt)
    .map(({ category, focus }) => ({ category, focus }));
}
const topics: { id: string; label: Words; focus: EducationFocus }[] = [
  { id: "sleep", label: { en: "Sleep", bn: "ঘুম" }, focus: "gentle_rest" }, { id: "breath", label: { en: "Breathing", bn: "শ্বাস" }, focus: "breathing" },
  { id: "tired", label: { en: "Body rest", bn: "শরীরের বিশ্রাম" }, focus: "body_awareness" }, { id: "low", label: { en: "Feeling low", bn: "মন খারাপ" }, focus: "mindful_calm" },
];
const topicCategories: Record<string, ResourceCategory> = {
  sleep: "gentle_rest", breath: "breathing", tired: "body_awareness", low: "mindful_calm",
};
const tryWords = ["ঘুম আসছে না", "mon kharap", "I feel restless", "back pain"];

export function CalmSupport({ onCount }: { onCount?: () => void }) {
  const { language, t } = useLanguage();
  const ai = useAiDemo();
  const w = (words: Words) => t(words);
  const [gi, setGi] = useState(0);
  const [step, setStep] = useState(-1);
  const [count, setCount] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<string | null>(null);
  const [result, setResult] = useState<{
    kind: "stop" | "empty" | "none" | "sample" | "off" | "loading" | "unavailable" | "model" | "demo" | "education";
    id?: string; language?: string; query?: string; topic?: string | null;
    // Why the AI pick did not run, shown honestly above the sample guide.
    notice?: "consent_off" | "busy" | "service_off" | "sync_failed";
    retryAfter?: number; demo?: boolean;
    match?: Extract<Awaited<ReturnType<typeof selectPublicEducation>>, { kind: "model" }>["match"];
  } | null>(null);
  const pending = useRef<AbortController | null>(null);
  // Sequence token: only the newest finder run may write a result, however
  // its consent/sync/network awaits interleave with an older run's.
  const finderSeq = useRef(0);
  // Abort a pending search on language change or when the finder is turned
  // off — and clear its loading result, or Find/chips stay disabled forever
  // behind a result in the old language. Not when a one-tap search turns
  // it on, or that search would abort itself.
  const prevLanguage = useRef(language);
  useEffect(() => {
    if (prevLanguage.current === language) return;
    prevLanguage.current = language;
    finderSeq.current += 1;
    pending.current?.abort();
    pending.current = null;
    queueMicrotask(() => setResult(null));
  }, [language]);
  useEffect(() => {
    if (ai.consentLoaded && !ai.enabled.finder) {
      finderSeq.current += 1;
      pending.current?.abort();
      pending.current = null;
      queueMicrotask(() => setResult(current => (current?.kind === "loading" ? null : current)));
    }
  }, [ai.consentLoaded, ai.enabled.finder]);
  const [browseOpen, setBrowseOpen] = useState(false);
  // Completed guide kept as structured words, so switching language
  // re-renders its name instead of leaving the old language behind.
  const [completed, setCompleted] = useState<{ words: Words } | { title: string; id?: string } | null>(null);
  // A switch she has asked for while a guide is in progress, held until
  // she confirms: a built-in guide to begin/select, or a published guide
  // to open and start. Cancelling keeps her place exactly as it was.
  const [pendingGuide, setPendingGuide] = useState<
    | { kind: "begin"; id: string }
    | { kind: "select"; id: string }
    | { kind: "published"; id: string }
    | null>(null);
  const [openPublished, setOpenPublished] = useState<string | null>(null);
  // A session counts only after real time with the guide, so
  // Start -> Finish tapping cannot farm the weekly count.
  const guideStartedAt = useRef<number | null>(null);
  const [tooSoon, setTooSoon] = useState(false);
  const MIN_SESSION_MS = 60_000;
  const [startedPublished, setStartedPublished] = useState<string | null>(null);
  const [category, setCategory] = useState<ResourceCategory | "all">("all");
  useEffect(() => {
    const read = () => setCount(calmSessionsThisWeek());
    void Promise.resolve().then(read);
    // The count is namespaced per user; re-read once identity is verified,
    // and whenever a session is counted anywhere on the page.
    const offOwner = subscribeDeviceOwner(read);
    window.addEventListener(CALM_COUNT_CHANGED, read);
    return () => { offOwner(); window.removeEventListener(CALM_COUNT_CHANGED, read); };
  }, []);
  // Bring the switch warning into view wherever she tapped from (guide
  // list, finder result or browse list far below the player).
  useEffect(() => {
    if (pendingGuide) {
      const warning = document.getElementById("calm-switch-warning");
      warning?.scrollIntoView({ behavior: "auto", block: "center" });
      warning?.focus({ preventScroll: true });
    }
  }, [pendingGuide]);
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
  // Until account consent resolves the finder is "loading", never OFF:
  // the pre-load default is false even for a mother who turned it on.
  const finderOn = ai.consentLoaded && ai.enabled.finder;
  const searching = result?.kind === "loading";
  const guide = choices[gi];
  const published = getPublishedReviewedResources(language === "bn" ? "bn" : "en");
  const selected = result?.kind === "model" && result.language === language ? published.find(item => item.id === result.id) : null;
  const sample = result?.kind === "demo" && result.language === language
    ? syntheticCalmOptions.find(item => item.id === result.id)
    : null;
  const fallbackSample = result?.kind === "sample" && result.language === language
    ? samples.find(item => item.id === result.id)
    : null;
  const shownPublished = category === "all" ? published : published.filter(item => item.category === category);
  const fmtDate = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }).format(date);
  };
  const shownSamples = category === "all" ? samples : samples.filter(item => item.category === category);

  // A guide is in progress from the moment she begins it (first step
  // included) or starts a published guide, until she finishes or closes
  // it. Every switch path — guide list, finder/sample Start, published
  // Start — asks before abandoning that place.
  const guideInProgress = step >= 0 || startedPublished !== null;
  function startGuide(guideId: string, confirmed = false) {
    const index = choices.findIndex(entry => entry.id === guideId);
    if (index < 0) return;
    // Re-tapping the guide she is already in keeps her place.
    if (!confirmed && step >= 0 && index === gi && !startedPublished) { setPendingGuide(null); return; }
    if (!confirmed && guideInProgress) {
      setPendingGuide({ kind: "begin", id: guideId });
      return;
    }
    setPendingGuide(null);
    setStartedPublished(null);
    setCompleted(null);
    setTooSoon(false);
    guideStartedAt.current = Date.now();
    setGi(index);
    setStep(0);
    document.getElementById("calm")?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  function selectGuide(guideId: string, confirmed = false) {
    const index = choices.findIndex(entry => entry.id === guideId);
    if (index < 0) return;
    if (!confirmed && step >= 0 && index === gi && !startedPublished) { setPendingGuide(null); return; }
    if (!confirmed && guideInProgress) {
      setPendingGuide({ kind: "select", id: guideId });
      return;
    }
    setPendingGuide(null);
    setStartedPublished(null);
    setCompleted(null);
    setGi(index);
    setStep(-1);
  }
  function startPublished(guideId: string, confirmed = false) {
    if (!confirmed && guideInProgress && startedPublished !== guideId) {
      setPendingGuide({ kind: "published", id: guideId });
      return;
    }
    setPendingGuide(null);
    setStep(-1);
    setCompleted(null);
    setTooSoon(false);
    guideStartedAt.current = Date.now();
    setOpenPublished(guideId);
    setStartedPublished(guideId);
  }
  function confirmPendingGuide() {
    if (!pendingGuide) return;
    if (pendingGuide.kind === "begin") startGuide(pendingGuide.id, true);
    else if (pendingGuide.kind === "select") selectGuide(pendingGuide.id, true);
    else startPublished(pendingGuide.id, true);
  }
  function next() {
    if (step < 0) { setCompleted(null); setPendingGuide(null); setTooSoon(false); guideStartedAt.current = Date.now(); setStep(0); return; }
    if (step < guide.steps.length - 1) { setStep(step + 1); return; }
    if (guideStartedAt.current !== null && Date.now() - guideStartedAt.current < MIN_SESSION_MS) { setTooSoon(true); return; }
    setTooSoon(false);
    guideStartedAt.current = null;
    setCount(noteCalmSession());
    onCount?.();
    setStep(-1);
    setCompleted({ words: guide.label });
  }
  // Stop resets without counting: only Finish counts a calm session.
  function stopGuide() {
    setStep(-1);
    setStartedPublished(null);
    setPendingGuide(null);
    setCompleted(null);
  }
  function finishPublished(title: string, id?: string) {
    // eslint-disable-next-line react-hooks/purity -- event handler, not render: dwell check needs the clock
    if (guideStartedAt.current !== null && Date.now() - guideStartedAt.current < MIN_SESSION_MS) { setTooSoon(true); return; }
    setTooSoon(false);
    guideStartedAt.current = null;
    setCount(noteCalmSession());
    onCount?.();
    setStartedPublished(null);
    setCompleted({ title, id });
  }
  async function runFinder(text: string, fromTopic: string | null, demo = false, enableFirst = false) {
    const seq = ++finderSeq.current;
    const stale = () => seq !== finderSeq.current;
    pending.current?.abort();
    const q = text.trim();
    if (!demo && !q && !fromTopic) { setResult({ kind: "empty" }); return; }
    const lang = language === "bn" ? "bn" : "en";
    if (!demo && !fromTopic && getBartaSafetyResponse(q, lang)) { setResult({ kind: "stop" }); return; }
    let finderEnabled = ai.enabled.finder;
    if (!ai.consentLoaded) {
      // Her saved choice is still loading: show searching, never a false
      // "finder is off", then act on the settled consent.
      setResult({ kind: "loading", language });
      finderEnabled = (await waitForAiConsentLoaded()).enabled.finder;
      if (stale()) return;
    }
    if (!finderEnabled && !enableFirst) { setResult({ kind: "off", query: q, topic: fromTopic }); setBrowseOpen(true); return; }
    if (!finderEnabled && enableFirst) {
      const confirmed = await setAiFeature("finder", true);
      if (stale()) return;
      if (!confirmed) { setResult({ kind: "sample", id: samples[0].id, language, notice: "sync_failed", query: q, topic: fromTopic }); setBrowseOpen(true); return; }
      finderEnabled = true;
    }
    // The query stays on-device. Only a fixed category/focus and language can leave the browser.
    const match: FinderMatch | undefined = demo ? undefined
      : fromTopic ? { category: topicCategories[fromTopic], focus: topics.find(item => item.id === fromTopic)?.focus ?? null }
      : rankedMatches(q)[0];
    const category = demo ? undefined : match?.category;
    const focus = match?.focus ?? null;
    const preference = "quiet_reading";
    const options = eligibleCalmOptions(demo ? syntheticCalmOptions : published.map(calmOption), lang, preference, category);
    if ((!demo && !category) || (demo && !options.length)) { setResult({ kind: "none" }); setBrowseOpen(true); return; }
    const controller = new AbortController();
    pending.current = controller;
    setResult({ kind: "loading", language });
    // Every AI failure (network, parse, off/busy/forbidden, no match) lands on
    // the matching labelled sample guide instead of a dead end. The synthetic
    // demo has no category, so it falls back to the first sample guide.
    const fallBackToSample = (notice?: "consent_off" | "busy" | "service_off" | "sync_failed", retryAfter?: number) => {
      const fallback = (category ? samples.find(item => item.category === category) : undefined) ?? samples[0];
      setResult({ kind: "sample", id: fallback.id, language, notice, retryAfter, query: q, topic: fromTopic, demo });
      setBrowseOpen(true);
    };
    // No reviewed topic honestly fits these words: the labelled sample
    // guide for the category, without an AI call or a consent sync.
    if (!demo && category && !options.length && !focus) { fallBackToSample(); return; }
    // Her toggle must be confirmed on her account before the search it was
    // made for, or the server gate rightly says consent is still off.
    if (!(await syncAiConsent())) { if (!stale()) fallBackToSample("sync_failed"); return; }
    if (stale() || controller.signal.aborted) return;
    try {
      if (!demo && category && !options.length) {
        const outcome = await selectPublicEducation(focus as EducationFocus, lang, controller.signal, undefined, "finder");
        if (stale() || controller.signal.aborted) return;
        if (outcome.kind === "model") {
          setResult({ kind: "education", match: outcome.match, language });
        } else {
          fallBackToSample(
            outcome.kind === "consent_off" || outcome.kind === "busy" || outcome.kind === "service_off" ? outcome.kind : undefined,
            outcome.kind === "busy" ? outcome.retryAfter : undefined,
          );
        }
        return;
      }
      logAiDemo(
        t({ en: "Find calming guides", bn: "শান্ত থাকার গাইড খোঁজা" }),
        demo
          ? t({ en: "Synthetic example guides, format and language; not your words", bn: "কৃত্রিম উদাহরণ গাইড, ধরন ও ভাষা; আপনার লেখা নয়" })
          : t({ en: `Guide category (${category}), format and language; not your words`, bn: `গাইডের বিভাগ (${category}), ধরন ও ভাষা; আপনার লেখা নয়` }),
      );
      const response = await fetch("/api/ai/shusthota-calm", {
        method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang, preference, category, purpose: "finder", ...(demo ? { demo: true } : {}) }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
      });
      const match = calmSearchResponse.parse(await response.json());
      if (stale() || controller.signal.aborted) return;
      if (response.ok && match.mode === (demo ? "demo" : "model") && "resourceId" in match &&
          match.reason === calmMatchReasons[preference] && options.some(option => option.id === match.resourceId)) {
        setResult({ kind: match.mode, id: match.resourceId, language });
      } else if (match.mode === "off") {
        fallBackToSample("service_off");
      } else if (match.mode === "forbidden" && "reason" in match && match.reason === "consent_off") {
        fallBackToSample("consent_off");
      } else if (response.status === 429 || match.mode === "busy") {
        const retryAfter = Number(response.headers.get("Retry-After"));
        fallBackToSample("busy", Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
      } else {
        fallBackToSample();
      }
    } catch {
      if (!stale() && !controller.signal.aborted) fallBackToSample();
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  return (
    <section className="sec" id="calm" lang={language}>
      <div className="sh"><div><h2>{t({ en: "Five minutes for me", bn: "পাঁচ মিনিট নিজের জন্য" })}</h2><p>{t({ en: "Stop any time. Nothing to count or hold.", bn: "যেকোনো সময় থামুন। গোনার বা ধরে রাখার কিছু নেই।" })}</p></div>
        <span className="src" aria-live="polite">{count === null ? t({ en: "Loading this week's count…", bn: "এই সপ্তাহের হিসাব আনা হচ্ছে…" }) : `${count.toLocaleString(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD")} ${count === 1 ? t({ en: "time", bn: "বার" }) : t({ en: "times", bn: "বার" })} ${t({ en: "this week", bn: "এই সপ্তাহে" })}`}</span></div>
      <div className="player">
        <div className={`breath${step >= 0 ? " go" : ""}`} aria-hidden="true" style={{ textAlign: "center", padding: 12 }}>{guide.id !== "breathing" ? w(guide.label) : step < 0 ? t({ en: "breathe", bn: "শ্বাস" }) : inhale ? t({ en: "breathe in", bn: "শ্বাস নিন" }) : t({ en: "breathe out", bn: "শ্বাস ছাড়ুন" })}</div>
        <div>
          <p className="mu sm">{w(guide.label)}{step >= 0 && ` · ${t({ en: "step", bn: "ধাপ" })} ${(step + 1).toLocaleString(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD")}/${guide.steps.length.toLocaleString(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD")}`}</p>
          <p className="stepline" aria-live="polite">{step < 0 ? t({ en: "When you are ready, press Begin.", bn: "প্রস্তুত হলে ‘শুরু করুন’ চাপুন।" }) : w(guide.steps[step])}</p>
          <div className="row">
            <button type="button" className="btn p" onClick={next}>{step < 0 ? t({ en: "Begin", bn: "শুরু করুন" }) : step === guide.steps.length - 1 ? t({ en: "Finish", bn: "শেষ করুন" }) : t({ en: "Next", bn: "পরের ধাপ" })}</button>
            <SpeakButton key={guide.id + language} text={guide.steps.map(w).join(" ")} label={t({ en: "Read it to me slowly", bn: "ধীরে পড়ে শোনান" })} showRate />
            {step >= 0 && <button type="button" className="btn" onClick={stopGuide}>{t({ en: "Stop", bn: "থামুন" })}</button>}
          </div>
          {step >= 0 && <p className="xs mu">{t({ en: "Stopping does not count this time. Only pressing Finish counts it, on this device.", bn: "থামলে এইবার হিসাব হবে না। শুধু ‘শেষ করুন’ চাপলেই হিসাব হয়, এই ডিভাইসে।" })}</p>}
        </div>
      </div>
      {tooSoon && <p className="note" role="status" style={{ marginTop: 10 }}>{t({ en: "Take a little time with the guide first — it counts after about a minute, so the weekly count stays honest. Press Finish when you are done.", bn: "আগে গাইডটির সঙ্গে একটু সময় নিন — প্রায় এক মিনিট পর এটি হিসাব হয়, যাতে সাপ্তাহিক হিসাব সৎ থাকে। শেষ হলে ‘শেষ করুন’ চাপুন।" })}</p>}
      {completed && <p className="note" role="status" style={{ marginTop: 10 }}>{t({ en: `Well done — you finished “${"words" in completed ? completed.words.en : published.find(item => item.id === completed.id)?.title ?? completed.title}”. This is counted only on this device (this week's count above); it does not appear in the calendar day detail and is not sent anywhere.`, bn: `ভালো করেছেন — “${"words" in completed ? completed.words.bn : published.find(item => item.id === completed.id)?.title ?? completed.title}” শেষ করেছেন। এই হিসাব শুধু এই ডিভাইসেই থাকে (উপরে এই সপ্তাহের সংখ্যা); ক্যালেন্ডারের দিনের বিবরণে এটি দেখায় না এবং কোথাও পাঠানো হয় না।` })}</p>}
      {pendingGuide && <p className="note w" role="alertdialog" tabIndex={-1} aria-label={t({ en: "Switch guide?", bn: "গাইড বদলাবেন?" })} id="calm-switch-warning" style={{ marginTop: 10 }}>{t({ en: "You are part-way through this guide. Switching now loses your place. ", bn: "আপনি এই গাইডের মাঝপথে আছেন। এখন বদলালে এই জায়গাটা হারিয়ে যাবে। " })}
        <button type="button" className="link plain sm" style={{ minHeight: 44, paddingInline: 8 }} onClick={confirmPendingGuide}>{t({ en: "Switch anyway", bn: "তবু বদলান" })}</button>{" "}
        <button type="button" className="link plain sm" style={{ minHeight: 44, paddingInline: 8 }} onClick={() => setPendingGuide(null)}>{t({ en: "Stay with this guide", bn: "এই গাইডেই থাকুন" })}</button></p>}
      <div className="guides" role="group" aria-label={t({ en: "Choose a guide", bn: "একটি গাইড বেছে নিন" })}>
        {choices.map((item, index) => (
          <button key={item.id} type="button" className="guide" aria-pressed={gi === index} onClick={() => selectGuide(item.id)}>
            <i aria-hidden="true">▶</i><span><b>{w(item.label)}</b><small>{item.steps.length.toLocaleString(language === "bn" ? "bn-BD-u-nu-beng" : "en-BD")} {t({ en: "steps", bn: "ধাপ" })}</small></span>
          </button>
        ))}
      </div>
      <p className="xs mu" style={{ marginTop: 8 }}>{t({ en: "Nothing is recorded unless you finish a guide; then only that count stays on this device. Draft wording, awaiting review.", bn: "গাইড শেষ না করলে কিছুই নথিভুক্ত হয় না; শেষ করলে শুধু সেই হিসাব এই ডিভাইসে থাকে। খসড়া লেখা, যাচাই বাকি।" })}</p>
      <p className="sm" style={{ marginTop: 8 }}>{t({ en: "Want to record your own words calmly? ", bn: "নিজের কথা শান্তভাবে রেকর্ড করতে চান? " })}<a className="link plain" href="#diary">{t({ en: "Calm recording · say it in your diary", bn: "শান্ত রেকর্ডিং · ডায়েরিতে বলে লিখুন" })}</a></p>

      <div className="finder">
        <div className="row sb"><h3>{t({ en: "Find something that may help", bn: "কাজে লাগতে পারে এমন কিছু খুঁজুন" })}</h3><span><AiBadge>{t({ en: "Find with AI", bn: "এআই দিয়ে খুঁজুন" })}</AiBadge></span></div>
        <p className="sm mu">{t({ en: "Pick a topic or write in Bangla, Banglish or English. Search can send only a guide category and language. Your words stay on this device. ", bn: "একটি বিষয় বেছে নিন বা বাংলা, বাংলিশ অথবা ইংরেজিতে লিখুন। অনুসন্ধানে শুধু গাইডের বিভাগ ও ভাষা পাঠানো যেতে পারে। আপনার লেখা এই ডিভাইসেই থাকে। " })}
          {!ai.consentLoaded
            ? <span className="xs mu" role="status" id="finder-loading">{t({ en: "Loading your AI choice…", bn: "আপনার এআই বাছাই আনা হচ্ছে…" })}</span>
            : <button type="button" className="btn" aria-pressed={finderOn} style={{ minHeight: 44, marginTop: 6 }} onClick={() => { finderSeq.current += 1; pending.current?.abort(); pending.current = null; setResult(null); void setAiFeature("finder", !finderOn); }}>{finderOn ? t({ en: "AI search: On — turn off", bn: "এআই খোঁজা: চালু — বন্ধ করুন" }) : t({ en: "AI search: Off — turn on", bn: "এআই খোঁজা: বন্ধ — চালু করুন" })}</button>}</p>
        <form className="row" style={{ marginTop: 8 }} onSubmit={event => { event.preventDefault(); setTopic(null); void runFinder(query, null); }}>
          <input maxLength={160} value={query} aria-busy={searching || undefined} aria-label={t({ en: "What would help right now?", bn: "এখন কী কাজে লাগবে?" })} placeholder="e.g. ঘুম আসছে না, mon kharap, restless" style={{ flex: 1 }} onChange={event => { setQuery(event.target.value); setTopic(null);
            // Editing the words cancels a search for the old words: its
            // result must never land next to the new query.
            finderSeq.current += 1; pending.current?.abort(); pending.current = null;
            setResult(current => (current?.kind === "loading" || current?.kind === "empty" || current?.kind === "stop" || current?.kind === "none" ? null : current)); }} />
          <button type="submit" className="btn p" disabled={searching || !ai.consentLoaded} aria-busy={searching || undefined} aria-describedby={!ai.consentLoaded ? "finder-loading" : undefined}>{searching ? t({ en: "Looking…", bn: "খোঁজা হচ্ছে…" }) : t({ en: "Find", bn: "খুঁজুন" })}</button>
        </form>
        <div className="opts" role="group" aria-label={t({ en: "Topic", bn: "বিষয়" })} style={{ marginTop: 4 }}>
          {topics.map(item => { const searching = result?.kind === "loading" && topic === item.id; return <button key={item.id} type="button" className="opt topic-chip" aria-pressed={topic === item.id} aria-busy={searching || undefined} disabled={result?.kind === "loading" || !ai.consentLoaded} aria-describedby={!ai.consentLoaded ? "finder-loading" : undefined} onClick={() => { setTopic(item.id); setQuery(""); void runFinder(item.id, item.id); }}>{searching ? t({ en: "Looking…", bn: "খোঁজা হচ্ছে…" }) : w(item.label)}</button>; })}
        </div>
        {ai.consentLoaded && !ai.enabled.finder && <p className="xs mu" style={{ marginTop: 4 }}>{t({ en: "AI search is off, so Find will ask before turning it on. Only a guide category and language are sent, never your words. All guides below work without AI.", bn: "এআই খোঁজা বন্ধ আছে, তাই ‘খুঁজুন’ চাপলে চালু করার আগে জিজ্ঞাসা করা হবে। শুধু গাইডের বিভাগ ও ভাষা পাঠানো হয়, আপনার লেখা কখনো নয়। নিচের সব গাইড এআই ছাড়াই চলে।" })}</p>}
        <p className="xs mu" style={{ marginTop: 4 }}>{t({ en: "Or try: ", bn: "অথবা চেষ্টা করুন: " })}{tryWords.map((word, index) => <span key={word}>{index > 0 && " · "}<button type="button" className="link plain xs" style={{ minHeight: 44 }} disabled={searching || !ai.consentLoaded} aria-describedby={!ai.consentLoaded ? "finder-loading" : undefined} onClick={() => { setQuery(word); setTopic(null); void runFinder(word, null); }}>{word}</button></span>)}</p>
        <div aria-live="polite">
          {result?.kind === "stop" && <p className="note w" style={{ marginTop: 12 }}>{t({ en: "This search only finds guides. For a health question, see ", bn: "এই অনুসন্ধান শুধু গাইড খুঁজে দেয়। স্বাস্থ্যসংক্রান্ত প্রশ্নে দেখুন " })}<a href="/app/safety">{t({ en: "Safety and support", bn: "নিরাপত্তা ও সহায়তা" })}</a>.</p>}
          {result?.kind === "off" && !finderOn && <p className="note" style={{ marginTop: 12 }}>{t({ en: "The finder is turned off. ", bn: "খোঁজা বন্ধ আছে। " })}<button type="button" className="btn" aria-pressed={false} onClick={() => void runFinder(result.query ?? query, result.topic ?? null, false, true)}>{t({ en: "Turn it on and search", bn: "চালু করে খুঁজুন" })}</button> {published.length > 0
            ? t({ en: "All reviewed guides are open below.", bn: "সব যাচাই করা গাইড নিচে খোলা আছে।" })
            : t({ en: "All guides are open below; the sample guides are still awaiting review.", bn: "সব গাইড নিচে খোলা আছে; নমুনা গাইডগুলোর যাচাই এখনও বাকি।" })}</p>}
          {result?.kind === "empty" && <p className="note" role="alert" style={{ marginTop: 12 }}>{t({ en: "Write a word or pick a topic first, then press Find.", bn: "আগে একটি শব্দ লিখুন বা একটি বিষয় বেছে নিন, তারপর ‘খুঁজুন’ চাপুন।" })}</p>}
          {result?.kind === "none" && <p className="sm mu" style={{ marginTop: 12 }}>{t({ en: "We could not match those words to a guide category. Browse all guides below, or ", bn: "আপনার লেখা থেকে গাইডের বিভাগ বোঝা যায়নি। নিচে সব গাইড দেখুন, অথবা " })}<a href="/app/ask">{t({ en: "ask in Barta", bn: "বার্তায় জিজ্ঞাসা করুন" })}</a>.</p>}
          {finderOn && fallbackSample && result?.notice === "consent_off" && <p className="note" style={{ marginTop: 12 }}>{t({ en: "AI search is on here, but the server has not confirmed that choice yet, so the search was not sent to AI. The sample guide below still works. ", bn: "এখানে এআই খোঁজা চালু আছে, কিন্তু সার্ভার এখনও সেই বাছাই নিশ্চিত করেনি, তাই অনুসন্ধান এআই-তে পাঠানো হয়নি। নিচের নমুনা গাইডটি ঠিকই চলবে। " })}<button type="button" className="btn" onClick={() => void runFinder(result.query ?? query, result.topic ?? null, result.demo ?? false)}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
          {finderOn && fallbackSample && result?.notice === "busy" && <p className="note" style={{ marginTop: 12 }}>{t({ en: "AI is busy right now (too many requests). ", bn: "এআই এখন ব্যস্ত (অনেক অনুরোধ এসেছে)। " })}{t(busyWaitWords(result.retryAfter))}{t({ en: " The sample guide below still works. ", bn: " নিচের নমুনা গাইডটি ঠিকই চলবে। " })}
            <button type="button" className="link plain xs" onClick={() => void runFinder(result.query ?? query, result.topic ?? null, result.demo ?? false)}>{t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}</button></p>}
          {finderOn && fallbackSample && result?.notice === "service_off" && <p className="note" style={{ marginTop: 12 }}>{t({ en: "Your AI choice is on, but the AI service is switched off on our server right now, so nothing was sent. The sample guide below still works without AI.", bn: "আপনার এআই পছন্দ চালু আছে, কিন্তু আমাদের সার্ভারে এআই সেবা এখন বন্ধ, তাই কিছু পাঠানো হয়নি। নিচের নমুনা গাইডটি এআই ছাড়াই চলবে।" })}</p>}
          {finderOn && fallbackSample && result?.notice === "sync_failed" && <p className="note" style={{ marginTop: 12 }}>{t({ en: "Your AI choice could not be saved to your account, so nothing was sent. Check your connection and try again. The sample guide below still works without AI.", bn: "আপনার এআই পছন্দ অ্যাকাউন্টে রাখা যায়নি, তাই কিছু পাঠানো হয়নি। সংযোগ দেখে আবার চেষ্টা করুন। নিচের নমুনা গাইডটি এআই ছাড়াই চলবে।" })}</p>}
          {finderOn && fallbackSample && <div className="res">
            <span><b>{w(fallbackSample.title)}</b><br />
              <span className="xs mu">{t({ en: "This sample guide matches what you wrote, and you can start it now. A reviewed guide for this is not available yet, so treat it as a gentle sample only — draft wording, awaiting review, not medical advice. All guides are open below, and health questions belong in Barta.", bn: "এই নমুনা গাইডটি আপনার লেখার সঙ্গে মিলেছে, এখনই শুরু করতে পারেন। এর জন্য যাচাই করা গাইড এখনও নেই, তাই এটিকে শুধু একটি হালকা নমুনা হিসেবে নিন — খসড়া লেখা, যাচাই বাকি, চিকিৎসা-পরামর্শ নয়। সব গাইড নিচে খোলা আছে, আর স্বাস্থ্যের প্রশ্ন বার্তায় করুন।" })}</span></span>
            <button type="button" className="btn" onClick={() => startGuide(fallbackSample.guide)}>{t({ en: "Start", bn: "শুরু করুন" })}</button>
          </div>}
          {result?.kind === "loading" && result.language === language && <p className="sm" style={{ marginTop: 12 }}>{t({ en: "Looking for a guide…", bn: "গাইড খোঁজা হচ্ছে…" })}</p>}
          {finderOn && result?.kind === "unavailable" && <p className="sm mu" style={{ marginTop: 12 }}>{t({ en: "AI search is unavailable. Browse the categories below.", bn: "এআই অনুসন্ধান পাওয়া যাচ্ছে না। নিচের বিভাগগুলো দেখুন।" })}</p>}
          {finderOn && sample && <div className="res">
            <span><b>{w(categoryLabel[sample.category])}</b><br />
              <span className="xs mu">{t({ en: "Synthetic example selected by AI", bn: "এআই-এর বাছাই করা কৃত্রিম উদাহরণ" })}</span></span>
          </div>}
          {finderOn && result?.kind === "education" && result.language === language && result.match &&
            <SelectedPublicEducation match={result.match} />}
          {finderOn && selected && <article className="res">
            <h4>{selected.title}</h4><p className="sm">{selected.body}</p>
            <p className="xs mu">{t({ en: "AI selected this reviewed guide for your category and language.", bn: "এআই আপনার বিভাগ ও ভাষার জন্য এই যাচাই করা গাইডটি বেছে দিয়েছে।" })} · {selected.sourceReference} · {selected.review.reviewerRole} · {fmtDate(selected.review.reviewedAt)}</p>
            {selected.audio ? <CalmRecording recording={selected.audio} /> : <SpeakButton text={selected.body} allowHosted />}
          </article>}
          {finderOn && <button type="button" className="link plain xs" disabled={searching} onClick={() => void runFinder("", null, true)}>{t({ en: "Try with synthetic examples", bn: "কৃত্রিম উদাহরণ দিয়ে দেখুন" })}</button>}
        </div>
      </div>

      <details className="fold" style={{ marginTop: 18 }} open={browseOpen} onToggle={event => setBrowseOpen(event.currentTarget.open)}>
        <summary>{published.length > 0 && samples.length === 0
          ? t({ en: "Browse all reviewed guides · works without AI", bn: "সব যাচাই করা গাইড দেখুন · এআই ছাড়াই চলে" })
          : published.length > 0
            ? t({ en: "Browse all guides · reviewed and sample (awaiting review) · works without AI", bn: "সব গাইড দেখুন · যাচাই করা ও নমুনা (যাচাই বাকি) · এআই ছাড়াই চলে" })
            : t({ en: "Browse all guides · sample guides awaiting review · works without AI", bn: "সব গাইড দেখুন · নমুনা গাইড যাচাই বাকি · এআই ছাড়াই চলে" })}</summary>
        <div>
          <div className="opts" role="group" aria-label={t({ en: "Category", bn: "বিভাগ" })}>
            {(["all", ...resourceCategories] as const).map(item => <button key={item} type="button" className="opt" aria-pressed={category === item} onClick={() => setCategory(item)}>{w(categoryLabel[item])}</button>)}
          </div>
          <div>
            {shownPublished.map(item => <div className="tick" key={item.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <span><b>{item.title}</b><br /><span className="xs mu">{item.review.reviewerRole} · v{bdDigits(item.contentVersion, language)}</span>
                <details className="more"><summary>{t({ en: "Who reviewed this", bn: "কারা যাচাই করেছেন" })}</summary><div>{item.review.reviewerRole} · {fmtDate(item.review.reviewedAt)} · {item.sourceReference}</div></details>
                {openPublished === item.id ? <>
                  <span className="sm" style={{ display: "block", whiteSpace: "pre-line" }}>{item.body}</span>
                  <span className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    {item.audio ? <CalmRecording recording={item.audio} /> : <SpeakButton text={item.body} allowHosted label={t({ en: "Listen to the full guide", bn: "পুরো গাইড শুনুন" })} />}
                    {startedPublished === item.id
                      ? <button type="button" className="btn p" onClick={() => finishPublished(item.title, item.id)}>{t({ en: "Finish", bn: "শেষ করুন" })}</button>
                      : <button type="button" className="btn p" onClick={() => startPublished(item.id)}>{t({ en: "Start this guide", bn: "এই গাইড শুরু করুন" })}</button>}
                    <button type="button" className="btn" onClick={() => { setOpenPublished(null); if (startedPublished === item.id) stopGuide(); }}>{t({ en: "Close guide", bn: "গাইড বন্ধ করুন" })}</button>
                  </span>
                  {startedPublished === item.id && <span className="sm mu" role="status" style={{ display: "block", marginTop: 6 }}>{tooSoon
                      ? t({ en: "Take a little time with the guide first — it counts after about a minute. Press Finish when you are done.", bn: "আগে গাইডটির সঙ্গে একটু সময় নিন — প্রায় এক মিনিট পর এটি হিসাব হয়। শেষ হলে ‘শেষ করুন’ চাপুন।" })
                      : t({ en: "Take your time. Press Finish when you are done — it is counted only on this device.", bn: "সময় নিন। শেষ হলে ‘শেষ করুন’ চাপুন — হিসাব শুধু এই ডিভাইসেই থাকে।" })}</span>}
                </> : <>
                  <span className="sm">{graphemePreview(item.body, 160)}</span>
                  <span className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    <button type="button" className="btn" aria-expanded={false} onClick={() => { setCompleted(null); setOpenPublished(item.id); }}>{t({ en: "Read the full guide", bn: "পুরো গাইড পড়ুন" })}</button>
                    <button type="button" className="btn p" onClick={() => startPublished(item.id)}>{t({ en: "Start", bn: "শুরু করুন" })}</button>
                  </span>
                </>}</span>
              <span className="tag">{t({ en: "Reviewed", bn: "যাচাই করা" })}</span></div>)}
            {shownSamples.map(item => <div className="tick" key={item.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}>
              <span><b>{w(item.title)}</b><br /><span className="xs mu">{t({ en: "Sample guide · draft wording", bn: "নমুনা গাইড · খসড়া লেখা" })}</span>
                <details className="more"><summary>{t({ en: "Who reviewed this", bn: "কারা যাচাই করেছেন" })}</summary><div>{t({ en: "No one yet. A real guide shows the reviewer's role, approval date and source here. Never written by AI.", bn: "এখনও কেউ নন। প্রকৃত গাইডে এখানে যাচাইকারীর ভূমিকা, অনুমোদনের তারিখ ও উৎস দেখানো হবে। কখনো এআই লেখে না।" })}</div></details></span>
              <span className="row" style={{ gap: 8, justifyContent: "flex-end" }}><span className="tag w">{t({ en: "Sample · awaiting review", bn: "নমুনা · যাচাই বাকি" })}</span><button type="button" className="btn" onClick={() => startGuide(item.guide)}>{t({ en: "Start", bn: "শুরু করুন" })}</button></span></div>)}
            {shownPublished.length === 0 && shownSamples.length === 0 && <p className="sm mu" style={{ marginTop: 8 }}>{t({ en: "No reviewed guides in this category yet.", bn: "এই বিভাগে এখনও যাচাই করা গাইড নেই।" })}</p>}
          </div>
          <p className="src" style={{ marginTop: 8 }}>{t({ en: "A guide is shown as advice only after a named, qualified reviewer approves it. Educational only.", bn: "নামধারী, যোগ্য যাচাইকারী অনুমোদন দিলেই কেবল গাইড পরামর্শ হিসেবে দেখানো হয়। শুধু শিক্ষামূলক।" })}</p>
        </div>
      </details>
    </section>
  );
}
