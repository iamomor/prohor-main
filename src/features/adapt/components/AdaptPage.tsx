"use client";

/**
 * Adapt page — exact port of the approved prototype
 * (prohor-adapt-prototype.html): cartoon hero with tappable Listen switch,
 * live নমুনা preview, six chapters, hairlines + whitespace, no stacked
 * boxes. Every control writes to the real preference store; account sync,
 * wallet, access card and the talking board keep their existing logic.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useAdaptPreferences } from "../hooks/useAdaptPreferences";
import { useLanguage } from "@/i18n/use-language";
import { dispatchAacInsert } from "../lib/aac-events";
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
  { n: "১", bn: "শুরু করুন", en: "Start", subBn: "একসঙ্গে সাজানো", subEn: "Bundles & your words" },
  { n: "২", bn: "দেখা ও পড়া", en: "See & read", subBn: "লেখা, রং, ফাঁক", subEn: "Text, colour, space" },
  { n: "৩", bn: "শোনা ও বলা", en: "Listen & talk", subBn: "কণ্ঠ, ভাষা, কথা বলার বোর্ড", subEn: "Voice, language, talking board" },
  { n: "৪", bn: "চলাফেরা ও নড়াচড়া", en: "Move around", subBn: "কিবোর্ড, গতি, ছোঁয়া", subEn: "Keyboard, motion, touch" },
  { n: "৫", bn: "আমার তথ্য ও কার্ড", en: "My info & card", subBn: "গোপনীয়তা, সাক্ষাৎ কার্ড", subEn: "Privacy, visit card" },
  { n: "৬", bn: "অ্যাকাউন্ট ও ফেরত", en: "Account & reset", subBn: "সেভ, আগের মতো", subEn: "Save, restore" },
] as const;

/* Small hand-drawn line icons for the chapter rail (no emoji). */
const CHAPTER_ICONS = [
  // bundle / sparkles
  <><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /><circle cx="12" cy="12" r="3.2" /></>,
  // eye
  <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  // ear / sound
  <><path d="M6 10v4M10 7v10M14 4.5v15M18 8v8" /></>,
  // move / arrows
  <><path d="M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" /></>,
  // id card
  <><rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="8.5" cy="11" r="2" /><path d="M5.8 16.5c.6-1.4 1.5-2 2.7-2s2.1.6 2.7 2M14.5 9.5h4M14.5 13h4" /></>,
  // account / restore
  <><circle cx="12" cy="8" r="3.4" /><path d="M4.5 20c1.2-3.4 4-5 7.5-5s6.3 1.6 7.5 5" /></>,
];

export function AdaptPage() {
  const { prefs, reading } = useAdaptPreferences();
  const { language } = useLanguage();
  const bn = language === "bn";
  const [chapter, setChapter] = useState(0);
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [indicator, setIndicator] = useState({ x: 0, y: 0, w: 0, h: 0, ready: false });
  const railRef = useRef<HTMLElement>(null);
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectChapter = useCallback((next: number) => {
    setChapter(next);
    setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
  }, []);

  // Sliding active indicator: measured from the active tab so it glides
  // between chapters (vertical rail on desktop, chip row on mobile).
  const measureIndicator = useCallback(() => {
    const tab = tabRefs.current[chapter];
    if (!tab) return;
    setIndicator({ x: tab.offsetLeft, y: tab.offsetTop, w: tab.offsetWidth, h: tab.offsetHeight, ready: true });
  }, [chapter]);

  useEffect(() => {
    measureIndicator();
    const list = tablistRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureIndicator);
    ro.observe(list);
    window.addEventListener("resize", measureIndicator);
    return () => { ro.disconnect(); window.removeEventListener("resize", measureIndicator); };
  }, [measureIndicator, language, reading.density, reading.font, prefs.largeControls]);
  const listen = prefs.readAloud !== false;

  // Deep links (e.g. /accessibility#context-wallet) open their chapter.
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === "#context-wallet") selectChapter(4);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [selectChapter]);

  function go(next: number) {
    selectChapter(next);
    const reduced =
      prefs.reducedMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    railRef.current?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "start",
    });
  }

  function onRailKey(event: KeyboardEvent<HTMLDivElement>) {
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
    selectChapter(next);
    document.getElementById(`adapt-tab-${next}`)?.focus();
  }

  function speakSample() {
    if (prefs.quietMode) return;
    try {
      const utterance = new SpeechSynthesisUtterance(
        bn
          ? "আজকের খোঁজ। আজ কেমন লাগছে? একটু পানি খান, বিশ্রাম নিন।"
          : "Today’s check-in. Write the two numbers your blood-pressure machine shows. Pick how you feel.",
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
      <AACComposer
        adaptBoard
        initialLanguage={bn ? "bn" : "en"}
        onInsert={dispatchAacInsert}
        targetLabel={bn ? "বার্তার জন্য রাখুন" : "Keep for Barta"}
      />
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
        <div className="hero">
          <div className="hero-text">
            <h1 lang={language}>{bn ? "প্রহর নিজের মতো সাজান" : "Make PROHOR yours"}</h1>
            <p className="lede" lang={language}>
              {bn
                ? "সব সুবিধা পাওয়া যাবে। এখানে যা বদলাবেন, তা শুধু দেখার ও ব্যবহারের ধরন বদলায় — আপনার স্বাস্থ্যসেবার অধিকার নয়। বদলালেই সঙ্গে সঙ্গে দেখতে পাবেন কেমন হলো।"
                : "Every feature stays available. What you change here changes how you read, see and interact — not what care you can access. Every change shows itself right away."}
            </p>
            <p className="lede lede-sample" lang={language}>
              {bn
                ? "নিচের নমুনাটা দেখুন — আপনার সাজানো অনুযায়ী প্রহরের পাতা এমন দেখাবে।"
                : "Watch the sample below — this is how PROHOR pages will look with your choices."}
            </p>
          </div>
          <AdaptHeroArt />
        </div>

        <div
          className={prefs.visualAlerts ? "preview alertedge" : "preview"}
          aria-label={bn ? "নমুনা" : "Sample"}
        >
          <div className="summaryline" lang={language}>
            {bn
              ? "সারাংশ: আজকের খোঁজ — রক্তচাপ লেখা, মন কেমন আছে জানানো।"
              : "Summary: today — write blood pressure, say how you feel."}
          </div>
          <div className="tag" lang={language}>
            {bn ? "নমুনা · এমন দেখাবে" : "Sample · this is how it will look"}
          </div>
          <h3 lang={language}>{bn ? "আজকের খোঁজ" : "Today’s check-in"}</h3>
          <p lang={language}>
            {bn
              ? "রক্তচাপ মেশিনে দেখানো দুটি মান লিখুন। মন কেমন আছে, একটা বেছে নিন — কাউকে পাঠানো হয় না।"
              : "Write the two numbers your blood-pressure machine shows. Pick how you feel — it is not sent to anyone."}
          </p>
          <p className="extra deco" lang={language}>
            {bn
              ? "সাজসজ্জার অংশ — মনোযোগী দৃশ্যে এটি লুকিয়ে যায়।"
              : "A decorative part — focused view hides this."}
          </p>
          {prefs.visualAlerts && (
            <p lang={language}>
              <b>
                {bn
                  ? "চোখে দেখার সংকেত চালু — শব্দের বদলে ধার ঘেঁষে লাল দাগ।"
                  : "Visual alerts on — a red edge instead of sound."}
              </b>
            </p>
          )}
          <div className="row">
            <button type="button" className="btn" lang={language}>{bn ? "লিখুন" : "Write"}</button>
            {listen && (
              <button type="button" className="btn ghost listen" onClick={speakSample} lang={language}>
                {bn ? "শুনুন" : "Listen"}
              </button>
            )}
            <span className="devonly" lang={language}>
              {prefs.quietMode ? (bn ? "শব্দ বন্ধ রাখা আছে" : "Sounds kept off") : ""}
            </span>
          </div>
        </div>

        <div className="chapters">
          <nav className="rail" aria-label={bn ? "অধ্যায়" : "Chapters"} ref={railRef}>
            <div className="rail-head" aria-hidden="true">
              <span lang={language}>{bn ? "অধ্যায় বেছে নিন" : "Choose a chapter"}</span>
              <span className="rail-count" lang={language}>{bn ? `অধ্যায় ${"১২৩৪৫৬"[chapter] ?? chapter + 1}/৬` : `Chapter ${chapter + 1}/6`}</span>
            </div>
            <div className="rail-progress" aria-hidden="true">
              <span style={{ transform: `scaleX(${visited.size / CHAPTERS.length})` }} />
            </div>
            <div role="tablist" aria-orientation="vertical" onKeyDown={onRailKey} ref={tablistRef} className="rail-list">
              <span
                className="rail-indicator"
                aria-hidden="true"
                style={{
                  width: indicator.w,
                  height: indicator.h,
                  transform: `translate(${indicator.x}px, ${indicator.y}px)`,
                  opacity: indicator.ready ? 1 : 0,
                }}
              />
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
                  data-visited={visited.has(i) && chapter !== i ? "" : undefined}
                >
                  <span className="rail-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" focusable="false">{CHAPTER_ICONS[i]}</svg>
                    {visited.has(i) && chapter !== i && <span className="rail-seen">✓</span>}
                  </span>
                  <span className="rail-copy">
                    <b lang={language}><span className="no" aria-hidden="true">{bn ? c.n : String(i + 1)}</span> {bn ? c.bn : c.en}</b>
                    <small lang={language}>{bn ? c.subBn : c.subEn}</small>
                  </span>
                  <span className="rail-arrow" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          </nav>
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
                {i < CHAPTERS.length - 1 && <button type="button" className="btn ghost" onClick={() => {
                  go(i + 1);
                  tabRefs.current[i + 1]?.focus({ preventScroll: true });
                }}>{bn ? `আরও নিচে আছে · পরের অধ্যায়: ${CHAPTERS[i + 1].bn}` : `More below · Next chapter: ${CHAPTERS[i + 1].en}`}</button>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
