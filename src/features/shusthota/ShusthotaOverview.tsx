"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { localDateIn } from "@/features/jibonrekha/day-status";
import { loadWellnessEntries, ShusthotaApiError, type WellnessHistoryEntry } from "./api";
import { ageWords, temperatureC } from "./format";
import { districtCentres } from "./weather/districts";
import { useLanguage } from "@/i18n/use-language";
import { CalmSupport } from "./CalmSupport";
import { CheckIn, type RecordedCheckIn } from "./CheckIn";
import { DiaryPage } from "./DiaryPage";
import { FoodMovement } from "./FoodMovement";
import { LookingBack } from "./LookingBack";
import { ShareSupport } from "./ShareSupport";
import { ShusthotaRail } from "./ShusthotaRail";
import { GroupHeading } from "./V6Ui";
import { WaterHabits } from "./WaterHabits";
import { OutsideToday, type OutsideSummary } from "./weather/OutsideToday";
import { useLifeStage } from "./useLifeStage";
import { greetingAt } from "./greeting";
import { loadMe } from "./me";
import { DemoDataBar } from "./demo/DemoDataBar";
import "./shusthota-v6.css";

/** Shusthota page (v6 design): check-in, water, outside, diary, looking back, calm, food and movement, sharing. Manual paths always work; AI parts are labelled demos. */
const stageLabel = {
  before_pregnancy: { en: "Before pregnancy", bn: "গর্ভধারণের আগে" },
  pregnancy: { en: "During pregnancy", bn: "গর্ভকালে" },
  after_birth: { en: "After birth", bn: "সন্তান জন্মের পরে" },
} as const;
const moodWords: Record<string, { en: string; bn: string }> = {
  comfortable: { en: "Comfortable", bn: "স্বস্তিতে" }, mixed: { en: "Mixed", bn: "মিশ্র" },
  difficult: { en: "Difficult", bn: "কঠিন" }, prefer_not_to_say: { en: "Prefer not to say", bn: "বলতে চাই না" },
};

const greeting = greetingAt;
function useFirstName() {
  const [name, setName] = useState("");
  useEffect(() => {
    void loadMe().then(me => {
      setName(me.displayName.trim().split(/\s+/)[0] ?? "");
    }).catch(() => { /* greeting without a name */ });
  }, []);
  return name;
}

/**
 * Below-the-fold sections mount (and fetch) only when she scrolls near
 * them, so first paint is not competing with ~5 extra API round-trips
 * for food/share data she has not reached yet. A timeout fallback mounts
 * them anyway, so nothing can stay hidden if observation never fires.
 */
function DeferredSection({ children, anchorId }: { children: ReactNode; anchorId?: string }) {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // A #share deep link / anchor tap must mount the section now, not land on
  // the empty placeholder and wait for scroll proximity (the anchor fault:
  // the id existed before mount, so the jump "worked" but showed nothing).
  useEffect(() => {
    if (!anchorId) return;
    const wanted = () => window.location.hash === `#${anchorId}`;
    const frame = window.requestAnimationFrame(() => { if (wanted()) setShow(true); });
    const onHash = () => { if (wanted()) setShow(true); };
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.(`a[href="#${anchorId}"]`);
      if (link) setShow(true);
    };
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => { window.cancelAnimationFrame(frame); window.removeEventListener("hashchange", onHash); document.removeEventListener("click", onClick); };
  }, [anchorId]);
  // Once mounted for a hash that names it, land on the real section (the
  // placeholder jump happened before its height existed).
  useEffect(() => {
    if (!show || !anchorId || window.location.hash !== `#${anchorId}`) return;
    document.getElementById(anchorId)?.scrollIntoView();
  }, [show, anchorId]);
  useEffect(() => {
    if (show) return;
    const node = ref.current;
    const timer = window.setTimeout(() => setShow(true), 3000);
    if (!node || typeof IntersectionObserver === "undefined") {
      return () => window.clearTimeout(timer);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setShow(true);
    }, { rootMargin: "600px 0px" });
    observer.observe(node);
    return () => { observer.disconnect(); window.clearTimeout(timer); };
  }, [show]);
  // Eager anchor target: #share exists before the deferred section mounts,
  // so the anchor link lands here instead of doing nothing; the id moves
  // to the real section once it mounts (never duplicated).
  return <div ref={ref} id={show ? undefined : anchorId} style={anchorId ? { scrollMarginTop: 96 } : undefined}>{show ? children : null}</div>;
}

export function ShusthotaOverview({ demoAccount, showcaseAccount, renderedAt }: {
  demoAccount: boolean;
  showcaseAccount: boolean;
  renderedAt: number;
}) {
  const { language, t } = useLanguage();
  const [seedRevision, setSeedRevision] = useState(0);
  const stage = useLifeStage(seedRevision);
  const [revision, setRevision] = useState(0);
  // Today's saved check-in fields, kept whole so the check-in form can
  // reflect the saved mood/energy/activity/rest, not just the rail's mood
  // word. This is the latest entry exactly as saved: a field she cleared in
  // that entry stays cleared, never resurrected from an earlier entry.
  const [todayEntry, setTodayEntry] = useState<Pick<WellnessHistoryEntry, "mood" | "energy" | "activity_note" | "rest_note"> | null>(null);
  // Whether today's entry is actually known yet. "loading" and "failed" must
  // never look like "no entry today": CheckIn disables Save/Clear while
  // loading and always confirms a clear unless the load succeeded.
  const [todayState, setTodayState] = useState<"loading" | "loaded" | "failed">("loading");
  // Only a real 401 earns the signed-out banner; other failures keep their
  // own honest "could not load" wording and never claim she is signed out.
  const [signedOut, setSignedOut] = useState(false);
  const mood = todayEntry?.mood ?? null;
  const [water, setWater] = useState<{ ml: number | null; done: number | null; total: number }>({ ml: null, done: null, total: 0 });
  const [outside, setOutside] = useState<OutsideSummary | null>(null);
  // Null until ShareSupport knows: the rail shows "—", not a false 0.
  const [shares, setShares] = useState<number | null>(null);
  const bump = useCallback(() => setRevision(value => value + 1), []);
  // A confirmed clear/save updates today's entry (and so the rail summary)
  // immediately instead of waiting for the history reload, which can fail
  // or race and leave the old mood on screen until a page reload. The epoch
  // stops a history load that started before the clear/save from writing
  // its stale result over the confirmed state; the bump below still
  // reloads history for the calendar and day detail.
  const checkInEpoch = useRef(0);
  const handleCleared = useCallback(() => {
    checkInEpoch.current += 1;
    // Rail feeling clears in this same render (todayEntry is its source);
    // LookingBack drops today's check-in items immediately and refetches,
    // so history never lags behind a confirmed clear until a reload.
    setTodayEntry(null);
    try { window.dispatchEvent(new CustomEvent("prohor-shusthota-checkin-changed", { detail: { cleared: true } })); } catch { /* no window */ }
    // The server confirmed the clear, so today's state is known again.
    setTodayState("loaded");
    bump();
  }, [bump]);
  const handleSaved = useCallback((saved: RecordedCheckIn) => {
    checkInEpoch.current += 1;
    setTodayState("loaded");
    try { window.dispatchEvent(new CustomEvent("prohor-shusthota-checkin-changed", { detail: { cleared: false, saved: { mood: saved.mood, energy: saved.energy } } })); } catch { /* no window */ }
    // Replace, never merge: the just-saved entry is today's state, so a
    // field she cleared in it (null) stays cleared instead of the previous
    // entry's value reappearing in the form and rail.
    const entry = {
      mood: saved.mood, energy: saved.energy,
      activity_note: saved.activityNote, rest_note: saved.restNote,
    };
    setTodayEntry(entry.mood || entry.energy || entry.activity_note || entry.rest_note ? entry : null);
    bump();
  }, [bump]);
  const name = useFirstName();
  // This page takes no query parameters: unknown ones are removed from the
  // address bar instead of being silently ignored (they can carry tracking
  // or personal values into screenshots and shared links).
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
    }
  }, []);
  const [nowMs, setNowMs] = useState(renderedAt);
  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    tick();
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const locale = language === "bn" ? "bn-BD-u-nu-beng" : "en-BD";
  useEffect(() => {
    const request = new AbortController();
    const epoch = checkInEpoch.current;
    void loadWellnessEntries(request.signal).then(entries => {
      if (request.signal.aborted || epoch !== checkInEpoch.current) return;
      const today = localDateIn(Date.now());
      // Entries arrive newest first: today's state is the latest entry
      // exactly as saved. Taking the newest non-null value per field would
      // resurrect answers she cleared in a later save.
      const latest = entries.find(entry => localDateIn(new Date(entry.occurred_at)) === today);
      const entry = latest ? {
        mood: latest.mood, energy: latest.energy,
        activity_note: latest.activity_note, rest_note: latest.rest_note,
      } : null;
      setTodayEntry(entry && (entry.mood || entry.energy || entry.activity_note || entry.rest_note) ? entry : null);
      setTodayState("loaded");
      setSignedOut(false);
    }).catch((error: unknown) => {
      if (error instanceof ShusthotaApiError && error.status === 401) setSignedOut(true);
      if (request.signal.aborted || epoch !== checkInEpoch.current) return;
      // Keep the last known entry: a failed refresh must not blank a saved
      // check-in. But if nothing was ever loaded, say so — a failed first
      // load is "unknown", not "no entry today".
      setTodayState(previous => (previous === "loaded" ? "loaded" : "failed"));
    });
    return () => request.abort();
  }, [revision]);
  const moodText = mood && moodWords[mood] ? t(moodWords[mood]) : null;

  return (
    <div className="sv6" lang={language}>
      {/* Bottom safe spacing: the fixed communication bar must never cover
          the last content on this long page. */}
      <div className="page">
      <div className="ph">
        <div><p className="mod">{t({ en: "Wellbeing & diary · Shusthota", bn: "সুস্থতা ও ডায়েরি" })}</p><h1>{t(greeting(nowMs))}{name ? `, ${name}` : ""}</h1><p className="pur">{t({ en: "A quiet place to notice how today feels. Everything here is optional.", bn: "আজ কেমন লাগছে তা খেয়াল করার একটি শান্ত জায়গা। এখানে সবকিছুই ঐচ্ছিক।" })}</p></div>
      </div>
      <nav className="ctx" aria-label={t({ en: "Connected facts", bn: "যুক্ত তথ্য" })}>
        <Link href="/app/jibonrekha">{stage.loaded
          ? <><b>{stage.week ? `${t({ en: "Week", bn: "সপ্তাহ" })} ${stage.week.toLocaleString(locale)} · ` : ""}{t(stage.motherhoodLabel ?? stageLabel[stage.stage])}</b> <span>· {t({ en: "Jibonrekha", bn: "জীবনরেখা" })}</span></>
          : <span role="status" aria-label={t({ en: "Loading your stage…", bn: "আপনার ধাপ আনা হচ্ছে…" })}><span className="wh-skeleton wh-skeleton-chip" aria-hidden="true" /></span>}</Link>
        {outside && (outside.feels !== null || outside.aqi !== null) && <a href="#outside"><b>{language === "bn" ? districtCentres[outside.district].bn : outside.district}{outside.feels !== null ? ` ${temperatureC(outside.feels, language)}` : ""}{outside.aqi !== null ? `, ${t({ en: "air", bn: "বায়ু" })} ${outside.aqi.toLocaleString(locale)}` : ""}</b> <span>· {t({ en: "outside today", bn: "আজ বাইরে" })}{outside.observedAt ? ` · ${t(ageWords(outside.observedAt, nowMs))}` : ""}</span></a>}
        {demoAccount && <span className="tag w secondary">{t({ en: "Test records only", bn: "শুধু পরীক্ষামূলক রেকর্ড" })}</span>}
      </nav>
      {signedOut && (
        <p className="note w" role="alert" style={{ marginTop: 14 }}>
          {t({ en: "You are signed out, so your Shusthota records cannot load or save right now. Anything you type on this page stays on this page until you sign in again. ", bn: "আপনি সাইন আউট হয়ে গেছেন, তাই এখন আপনার সুস্থতার রেকর্ড আনা বা সংরক্ষণ করা যাচ্ছে না। এই পাতায় যা লিখবেন তা আবার সাইন ইন না করা পর্যন্ত এই পাতাতেই থাকবে। " })}
          <Link href="/sign-in">{t({ en: "Sign in again", bn: "আবার সাইন ইন করুন" })}</Link>
        </p>
      )}
      {stage.loaded && !stage.fromRecords && (
        <p className="xs mu" style={{ marginTop: 10 }}>{t({
          en: "The stage shown above is a general starting point, not taken from your records. You can change it below, and adding your dates in Jibonrekha will set it from your own record.",
          bn: "ওপরে দেখানো ধাপটি একটি সাধারণ শুরু মাত্র, আপনার রেকর্ড থেকে নেওয়া নয়। নিচে এটি বদলাতে পারবেন, আর জীবনরেখায় আপনার তারিখ যোগ করলে ধাপটি আপনার নিজের রেকর্ড থেকে ঠিক হবে।",
        })}</p>
      )}
      {demoAccount && <DemoDataBar showcaseAccount={showcaseAccount} onSeeded={() => { bump(); setSeedRevision(value => value + 1); }} />}
      <div className="body">
        <div>
          <GroupHeading title={t({ en: "Today", bn: "আজ" })} hint={t({ en: "check in, water, outside, a page for yourself", bn: "খোঁজখবর, পানি, বাইরের অবস্থা, নিজের জন্য একটি পাতা" })} />
          <CheckIn stage={stage.stage} onSaved={handleSaved} onCleared={handleCleared} recordedMood={moodText}
            recordedLoaded={todayState === "loaded"} recordedLoadFailed={todayState === "failed"} demoAccount={demoAccount}
            recorded={todayEntry ? { mood: todayEntry.mood, energy: todayEntry.energy, activityNote: todayEntry.activity_note, restNote: todayEntry.rest_note } : null} />
          <WaterHabits refreshVersion={seedRevision} onSaved={bump} onToday={setWater}><OutsideToday onSummary={setOutside} /></WaterHabits>
          <DiaryPage refreshVersion={seedRevision} renderedAt={renderedAt} />
          <GroupHeading title={t({ en: "My reflections", bn: "আমার প্রতিফলন" })} hint={t({ en: "your history and an optional reflection", bn: "আপনার ইতিহাস ও ঐচ্ছিক প্রতিফলন" })} />
          <LookingBack refreshVersion={revision} renderedAt={renderedAt} />
          <GroupHeading title={t({ en: "Calm and support", bn: "শান্ত থাকা ও সহায়তা" })} hint={t({ en: "quiet guides and information — some samples still awaiting review", bn: "শান্ত গাইড ও তথ্য — কিছু নমুনা এখনও পর্যালোচনার অপেক্ষায়" })} />
          <CalmSupport onCount={bump} />
          <DeferredSection><FoodMovement stage={stage.stage} stageLoaded={stage.loaded} fromRecords={stage.fromRecords} refreshVersion={seedRevision} onSaved={bump} /></DeferredSection>
          <GroupHeading title={t({ en: "Preferences and privacy", bn: "পছন্দ ও গোপনীয়তা" })} hint={t({ en: "sharing and reminders", bn: "শেয়ার ও রিমাইন্ডার" })} />
          <DeferredSection anchorId="share"><ShareSupport onShares={setShares} /></DeferredSection>
          <p className="xs mu" style={{ marginTop: 28 }}>{t({ en: "Your diary is never sent to AI, Barta or providers. Control every AI feature in ", bn: "আপনার ডায়েরি কখনো এআই, বার্তা বা সেবাদাতার কাছে যায় না। সব এআই সুবিধা নিয়ন্ত্রণ করুন " })}<Link href="/app/account#ai">{t({ en: "Settings › AI and privacy", bn: "সেটিংস › এআই ও গোপনীয়তা" })}</Link>.</p>
        </div>
        {/* The rail uses the same loaded/null state as the main column:
            until today's entry, sharing and stage are known it shows "—",
            never a false "Not said" or 0. */}
        <ShusthotaRail today={{ mood: moodText, moodKnown: todayState === "loaded", ml: water.ml, done: water.done, total: water.total, shares, week: stage.loaded ? stage.week : null }} hot={todayState === "loaded" && mood === "difficult"} />
      </div>
      </div>
    </div>
  );
}
