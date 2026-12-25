"use client";

/**
 * Adapt page — pixel port of prohor-adapt-redesign-v3.html (phase 2):
 * home link, hero with tappable Listen picture, six chapter cards,
 * chapter body + right rail (live sample, setting-changed undo, urgent
 * help). Every control writes to the real preference store; account
 * sync, wallet, access card and the talking board keep their logic.
 * Sidebar, header chrome and the communication-tools bar below this
 * component are untouched.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { useLanguage } from "@/i18n/use-language";
import { dispatchAacInsert } from "../lib/aac-events";
import type { ProhorAccessPreferences } from "../types/adapt.types";
import type { ReadingPreferences } from "../types/adapt.types";
import { AccessPresets } from "./AccessPresets";
import { TalkSetup } from "./TalkSetup";
import {
  AdaptListeningChapter,
  AdaptNavigationChapter,
  AdaptReadingChapter,
  AdaptRestoreSection,
} from "./AdaptSettingsPanel";
import { AACComposer } from "./AACComposer";
import { ContextWalletPanel } from "./ContextWalletPanel";
import { AccessCardBuilder } from "./AccessCardBuilder";
import { CloudSyncSection } from "./CloudSyncSection";
import { AdaptHeroArt } from "./AdaptHeroArt";
import "./adapt.css";

const CHAPTERS = [
  { icon: "⚡", bn: "শুরু করুন", en: "Start" },
  { icon: "👁", bn: "দেখা ও পড়া", en: "See & read" },
  { icon: "🔊", bn: "শোনা ও বলা", en: "Listen & talk" },
  { icon: "✋", bn: "চলাফেরা ও নড়াচড়া", en: "Move & touch" },
  { icon: "🪪", bn: "আমার তথ্য ও কার্ড", en: "My info & card" },
  { icon: "↺", bn: "অ্যাকাউন্ট ও ফেরত", en: "Account & reset" },
] as const;

type Snapshot = { prefs: ProhorAccessPreferences; reading: ReadingPreferences };

export function AdaptPage() {
  const { prefs, reading, setPrefs, updateReading } = useAdaptPreferences();
  const { language } = useLanguage();
  const bn = language === "bn";
  const pathname = usePathname() ?? "";
  const homeHref = pathname.startsWith("/app") ? "/app" : "/";
  const [chapter, setChapter] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listen = prefs.readAloud !== false;

  /* Setting-changed undo (prototype right rail): remember the snapshot
     from before the last preference change made on this page. Tracking
     arms on the first interaction so hydration / cross-tab writes do
     not produce a spurious "Setting changed" box. */
  const [undo, setUndo] = useState<Snapshot | null>(null);
  const prevRef = useRef<Snapshot | null>(null);
  const armedRef = useRef(false);
  const suppressRef = useRef(false);
  useEffect(() => {
    const arm = () => { armedRef.current = true; };
    window.addEventListener("pointerdown", arm, true);
    window.addEventListener("keydown", arm, true);
    return () => {
      window.removeEventListener("pointerdown", arm, true);
      window.removeEventListener("keydown", arm, true);
    };
  }, []);
  useEffect(() => {
    const current: Snapshot = { prefs, reading };
    const prev = prevRef.current;
    prevRef.current = current;
    if (!prev || suppressRef.current) return;
    if (JSON.stringify(prev) === JSON.stringify(current)) return;
    if (armedRef.current) setUndo(prev);
  }, [prefs, reading]);
  function undoChange() {
    if (!undo) return;
    suppressRef.current = true;
    setPrefs(undo.prefs);
    (Object.keys(undo.reading) as (keyof ReadingPreferences)[]).forEach((key) => {
      if (reading[key] !== undo.reading[key]) updateReading(key, undo.reading[key] as never);
    });
    setUndo(null);
    window.setTimeout(() => { suppressRef.current = false; }, 400);
  }

  // Deep links (e.g. /accessibility#context-wallet) open their chapter.
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === "#context-wallet") setChapter(4);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  function go(next: number) {
    setChapter(next);
    const reduced =
      prefs.reducedMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  }

  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? CHAPTERS.length - 1
          : event.key === "ArrowDown" || event.key === "ArrowRight"
            ? (chapter + 1) % CHAPTERS.length
            : (chapter - 1 + CHAPTERS.length) % CHAPTERS.length;
    setChapter(next);
    tabRefs.current[next]?.focus();
  }

  function speakSample() {
    if (prefs.quietMode) return;
    try {
      const utterance = new SpeechSynthesisUtterance(
        bn
          ? "আজকের খোঁজ। যন্ত্রে দেখানো দুটি সংখ্যা লিখুন।"
          : "Today’s check-in. Write the two numbers your machine shows.",
      );
      utterance.lang = bn ? "bn-BD" : "en-US";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech unavailable on this device; the preview text remains.
    }
  }

  const stateClasses = [
    "adapt-page",
    `density-${reading.density}`,
    reading.textSpacing === "relaxed" ? "relaxed" : "",
    prefs.focusedView ? "focused" : "",
    prefs.screenReaderSummaries ? "summaries" : "",
    prefs.simplifiedLayout ? "simpler" : "",
    prefs.largeControls ? "large-ctl" : "",
    prefs.reducedMotion ? "no-motion" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const panels = [
    <>
      <AccessPresets />
      <TalkSetup />
    </>,
    <AdaptReadingChapter key="reading" />,
    <>
      <AdaptListeningChapter />
      <div id="talking-board"><AACComposer
        adaptBoard
        initialLanguage={bn ? "bn" : "en"}
        onInsert={dispatchAacInsert}
        targetLabel={bn ? "বার্তার জন্য রাখুন" : "Keep for Barta"}
      /></div>
    </>,
    <AdaptNavigationChapter key="nav" />,
    <>
      <ContextWalletPanel />
      <AccessCardBuilder />
    </>,
    <>
      <CloudSyncSection adapt />
      <AdaptRestoreSection />
    </>,
  ];

  return (
    <div className={stateClasses}>
      <div className="wrap">
        <Link href={homeHref} className="home-link" lang={language}>
          {bn ? "← প্রথম পাতা" : "← Home"}
        </Link>
        <div className="hero">
          <div className="hero-text">
            <h1 lang={language}>{bn ? "প্রহর নিজের মতো সাজান" : "Make PROHOR yours"}</h1>
            <p className="lede" lang={language}>
              {bn
                ? "কীভাবে দেখবেন, শুনবেন আর ছোঁবেন — বদলে নিন। আপনার সব সেবা একই থাকবে, কাউকে জানানো হবে না।"
                : "Change how you see, hear and tap. All your care stays the same, and nobody is told."}
            </p>
          </div>
          <AdaptHeroArt />
        </div>

        <div
          role="tablist"
          aria-label={bn ? "ধাপ বেছে নিন" : "Choose a step"}
          onKeyDown={onTabKey}
          className="tabs"
        >
          {CHAPTERS.map((c, i) => (
            <button
              key={c.en}
              type="button"
              role="tab"
              id={`adapt-tab-${i}`}
              ref={(el) => { tabRefs.current[i] = el; }}
              aria-selected={chapter === i}
              aria-controls={`adapt-panel-${i}`}
              tabIndex={chapter === i ? 0 : -1}
              onClick={() => go(i)}
            >
              <i aria-hidden="true">{c.icon}</i>
              <b lang={language}>{i + 1}. {bn ? c.bn : c.en}</b>
              <small lang={bn ? "en" : "bn"}>{bn ? c.en : c.bn}</small>
            </button>
          ))}
        </div>

        <div className="cols">
          <div>
            {panels.map((panel, i) => (
              <div
                key={CHAPTERS[i].en}
                role="tabpanel"
                id={`adapt-panel-${i}`}
                aria-labelledby={`adapt-tab-${i}`}
                className="panel"
                hidden={chapter !== i}
              >
                {panel}
                {i < CHAPTERS.length - 1 && (
                  <button
                    type="button"
                    className="next"
                    lang={language}
                    onClick={() => {
                      go(i + 1);
                      tabRefs.current[i + 1]?.focus({ preventScroll: true });
                    }}
                  >
                    <span>
                      <small>{bn ? "পরের ধাপ" : "Next step"}</small>
                      <b>{bn ? CHAPTERS[i + 1].bn : CHAPTERS[i + 1].en}</b>
                    </span>
                    <span aria-hidden="true">→</span>
                  </button>
                )}
              </div>
            ))}
          </div>

          <aside className="rail" aria-label={bn ? "নমুনা ও সাহায্য" : "Live sample and help"}>
            <div
              className={prefs.visualAlerts ? "box preview alertedge" : "box preview"}
              aria-label={bn ? "নমুনা" : "Live sample"}
            >
              <small lang={language}>
                {bn ? "নমুনা · কিছু সংরক্ষণ বা পাঠানো হয় না" : "Live sample · nothing is saved or sent"}
              </small>
              <p className="summaryline" lang={language}>
                <b>{bn ? "সারাংশ:" : "Summary:"}</b>{" "}
                {bn ? "রক্তচাপ লিখুন, কেমন লাগছে বলুন।" : "write blood pressure, say how you feel."}
              </p>
              <h3 lang={language}>{bn ? "আজকের খোঁজ" : "Today’s check-in"}</h3>
              <p lang={language}>
                {bn
                  ? "যন্ত্রে দেখানো দুটি সংখ্যা লিখুন।"
                  : "Write the two numbers your machine shows."}
              </p>
              <p className="deco" lang={language}>
                {bn ? "🌿 সাজসজ্জার অংশ" : "🌿 A decorative part"}
              </p>
              {prefs.visualAlerts && (
                <p className="warn" lang={language}>
                  <b>{bn ? "⚠ মনে করিয়ে দিচ্ছি: এই সংকেত চোখে দেখার।" : "⚠ Reminder: this notice is visual."}</b>
                </p>
              )}
              <div className="acts">
                <button type="button" className="btn" lang={language}>{bn ? "লিখুন" : "Write"}</button>
                {listen && (
                  <button type="button" className="btn ghost listen" onClick={speakSample} lang={language}>
                    {bn ? "শুনুন" : "Listen"}
                  </button>
                )}
              </div>
              {prefs.quietMode && (
                <p className="devonly" lang={language}>{bn ? "শব্দ বন্ধ রাখা আছে" : "Sounds kept off"}</p>
              )}
            </div>

            {undo && (
              <div className="box" role="status">
                <b lang={language}>{bn ? "সেটিং বদলেছে" : "Setting changed"}</b>
                <div className="acts">
                  <button type="button" className="btn ghost" onClick={undoChange} lang={language}>
                    {bn ? "ফিরিয়ে আনুন" : "Undo"}
                  </button>
                </div>
              </div>
            )}

            <div className="box help">
              <span className="help-title" lang={language}>{bn ? "জরুরি সাহায্য দরকার?" : "Need urgent help?"}</span>
              <p lang={language}>
                {bn ? "আগে সেটিংস শেষ করার দরকার নেই।" : "You do not need to finish settings first."}
              </p>
              <a className="btn" href="tel:999" lang={language}>{bn ? "৯৯৯-এ কল করুন" : "Call 999"}</a>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
