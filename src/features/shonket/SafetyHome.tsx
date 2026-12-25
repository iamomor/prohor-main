"use client";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, Check, HeartHandshake, MessageSquareHeart, PenLine, Phone, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ReadAloudButton, useAdaptPreferences } from "@/features/adapt";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import styles from "./shonket.module.css";
import { EmergencyActions } from "./EmergencyActions";
import { useLanguageSync } from "./care/CareFrame";
import { ModuleFeatureOverview } from "@/components/product/ModuleFeatureOverview";
import { ShonketHeroArt, SvcVisual } from "./ShonketArt";
import { useSafetyBase } from "./safety-base";
import { topicContent } from "./topic-content";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";

/** Listen for the reviewed card text, shown only when she chose "Show Listen buttons"; it never plays by itself. */
function Listen({ parts }: { parts: string[] }) {
  const { prefs } = useAdaptPreferences();
  const { language } = useLanguage();
  if (prefs.readAloud === false) return null;
  return <ReadAloudButton compact text={parts.join(" ")} language={language} label={language === "bn" ? "এই অংশ শুনুন" : "Listen to this part"} />;
}

const CHAPTERS = [
  { n: { en: "1", bn: "১" }, title: { en: "Help right now", bn: "এখনই সাহায্য" }, sub: { en: "999, contact, nearby care", bn: "৯৯৯, যোগাযোগ, কাছের সেবা" }, Icon: Phone },
  { n: { en: "2", bn: "২" }, title: { en: "Direct services", bn: "সরাসরি সেবা" }, sub: { en: "999 and 16263 in detail", bn: "৯৯৯ ও ১৬২৬৩ বিস্তারিত" }, Icon: ShieldCheck },
  { n: { en: "3", bn: "৩" }, title: { en: "What would help", bn: "কী সহায়ক হবে" }, sub: { en: "Message, information, first day", bn: "বার্তা, তথ্য, প্রথম দিন" }, Icon: HeartHandshake },
  { n: { en: "4", bn: "৪" }, title: { en: "Ways to communicate", bn: "যোগাযোগের উপায়" }, sub: { en: "Pictures, braille, sign & writing", bn: "ছবি, ব্রেইল, ইশারা ও লেখা" }, Icon: MessageSquareHeart },
] as const;

export function SafetyHome() {
  useLanguageSync();
  const { language, t } = useLanguage();
  const c = translations.shonket.home;
  const base = useSafetyBase();
  // "All warning signs" goes to her stage topic inside the mother app
  // (postpartum for S4/S5, labour for S3); public/unknown stage keeps the
  // browse index, never a pregnancy topic by default.
  const derivedStage = useMotherhoodStage(base.startsWith("/app/"))?.stage ?? null;
  const warningTopic =
    derivedStage === "postpartum_recovery" || derivedStage === "early_motherhood"
      ? "postpartum"
      : derivedStage === "birth_preparation"
        ? "labour-and-childbirth"
        : derivedStage === "early_pregnancy" || derivedStage === "pregnancy_continuity"
          ? "pregnancy"
          : null;
  // Danger panel follows her stage topic (postpartum signs first for
  // S4/S5, pregnancy/labour danger signs before birth); existing reviewed
  // groups only, reordered — no new clinical content. Unknown/planning
  // keeps the previous pregnancy panel.
  const dangerTopic = topicContent[warningTopic ?? "pregnancy"];
  const dangerGroup = dangerTopic.groups.find((group) => group.urgency === "now") ?? dangerTopic.groups[0];
  const toolsHref = base === "/app/safety" ? "/app/accessibility" : "/accessibility";
  const [chapter, setChapter] = useState(0);
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [indicator, setIndicator] = useState({ x: 0, y: 0, w: 0, h: 0, ready: false });
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = useCallback((next: number) => {
    setChapter(next);
    setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
  }, []);

  const measure = useCallback(() => {
    const tab = tabRefs.current[chapter];
    if (tab) setIndicator({ x: tab.offsetLeft, y: tab.offsetTop, w: tab.offsetWidth, h: tab.offsetHeight, ready: true });
  }, [chapter]);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, language]);

  function onKeyDown(event: KeyboardEvent) {
    const last = CHAPTERS.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = chapter === last ? 0 : chapter + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = chapter === 0 ? last : chapter - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next !== null) { event.preventDefault(); select(next); tabRefs.current[next]?.focus(); }
  }

  const bn = language === "bn";
  const count = (n: number) => (bn ? n.toLocaleString("bn-BD") : String(n));

  return (
    <div className={styles.sot} lang={language}>
      <header className={styles.sotHero}>
        <div className={styles.sotHeroText}>
          <p className={styles.sotEyebrow}>{t(c.eyebrow)}</p>
          <h1 id="shonket-screen-title" tabIndex={-1} className={styles.sotTitle}>
            <span className={styles.sotTitleWrap}>{t(c.title)}
              <svg viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true"><path d="M2 7 C 50 2, 120 9, 198 4" fill="none" stroke="var(--sot-gold)" strokeWidth="4" strokeLinecap="round" /></svg>
            </span>
          </h1>
          <p className={styles.sotLead}>{t(c.lead)}</p>
          <p className={styles.sotNote}><span className={styles.sotTick}><Check size={15} aria-hidden="true" /></span> {t(c.choiceNote)}</p>
        </div>
        <div className={styles.sotHeroArt}><ShonketHeroArt /></div>
      </header>

      <section aria-labelledby="shonket-danger-now" className={styles.sotPanel}>
        <p className={styles.sotEyebrow}>{t({ en: "Danger signs — act now", bn: "বিপদের লক্ষণ — এখনই ব্যবস্থা নিন" })}</p>
        <h2 id="shonket-danger-now" className={styles.sotH2}>{t(dangerGroup.title)}</h2>
        <ul>
          {dangerGroup.items.map(item => <li key={item.en}>{t(item)}</li>)}
        </ul>
        <p><a className="pro-btn pro-btn-primary" href="tel:999">{t({ en: "Call 999 now", bn: "এখনই ৯৯৯-এ কল করুন" })}</a>{" "}
        <Link href={warningTopic ? `${base}/information/${warningTopic}` : `${base}/information`}>{t({ en: "All warning signs and sources", bn: "সব সতর্কতার লক্ষণ ও উৎস" })}</Link></p>
        <p className={styles.sotSub}>{t({ en: "WHO guide, clinician review pending. One tap opens your dialer — PROHOR does not dispatch help.", bn: "ডব্লিউএইচও নির্দেশিকা, চিকিৎসকের পর্যালোচনা বাকি। একবার চাপলে ডায়ালার খুলবে — প্রহর সাহায্য পাঠায় না।" })}</p>
      </section>

      <div className={styles.sotRailHead}>
        <span>{t({ en: "Choose a chapter", bn: "অধ্যায় বেছে নিন" })}</span>
        <span>{count(chapter + 1)}/{count(CHAPTERS.length)}</span>
      </div>
      <div className={styles.sotProgress} aria-hidden="true"><i style={{ width: `${((chapter + 1) / CHAPTERS.length) * 100}%` }} /></div>
      <div className={styles.sotRail} role="tablist" aria-label={t({ en: "Safety chapters", bn: "সতর্কতার অধ্যায়" })} onKeyDown={onKeyDown}>
        {indicator.ready && <span className={styles.sotIndicator} aria-hidden="true" style={{ left: indicator.x, top: indicator.y, width: indicator.w, height: indicator.h }} />}
        {CHAPTERS.map(({ n, title, sub, Icon }, i) => (
          <button key={title.en} ref={(el) => { tabRefs.current[i] = el; }} type="button" role="tab"
            id={`sot-tab-${i}`} aria-selected={chapter === i} aria-controls={`sot-panel-${i}`}
            tabIndex={chapter === i ? 0 : -1} className={styles.sotRailBtn} onClick={() => select(i)}>
            <span className={styles.sotRic}><Icon size={22} aria-hidden="true" /></span>
            <span className={styles.sotRailNum}>{t(n)}</span>
            {visited.has(i) && i !== chapter && <span className={styles.sotVisited} aria-hidden="true">✓</span>}
            <b>{t(title)}</b>
            <small>{t(sub)}</small>
          </button>
        ))}
      </div>

      <section id="sot-panel-0" role="tabpanel" aria-labelledby="sot-tab-0" hidden={chapter !== 0} className={styles.sotPanel}>
        <EmergencyActions />
      </section>

      <section id="sot-panel-1" role="tabpanel" aria-labelledby="sot-tab-1" hidden={chapter !== 1} className={styles.sotPanel}>
        <p className={styles.sotEyebrow}>{t(c.servicesEyebrow)}</p>
        <h2 className={styles.sotH2}>{t(c.servicesTitle)}</h2>
        <p className={styles.sotSub}>{t(c.servicesLead)}</p>
        <div className={styles.sotListenBar}>
          <span className={styles.sotEq} aria-hidden="true"><i /><i /><i /><i /></span>
          <strong>{t({ en: "Listen aloud", bn: "পড়ে শুনুন" })}</strong>
          <span>{t({ en: "Each part has its own listen button, with voice and speed under reading options.", bn: "প্রতিটি অংশের নিজের শুনুন বোতাম আছে; কণ্ঠ ও গতি পড়ার বিকল্পে।" })}</span>
        </div>

        <article className={styles.sotSvc}>
          <div>
            <p className={styles.sotKind}>{t(c.emergencyKind)}</p>
            <h3>{t(c.emergencyName)}</h3>
            <a className={styles.sotSvcNum} href="tel:999" aria-label={t(c.emergencyCallLabel)}>{t({ en: "999", bn: "৯৯৯" })}</a>
            <p>{t(c.emergencyDescription)}</p>
            <p>{t(c.emergencyBangla)}</p>
            <p className={styles.sotCaveat}>{t(c.emergencyCaveat)}</p>
            <div className={styles.sotSvcLinks}>
              <a href="tel:999" className={styles.sotCallBtn}><Phone size={17} aria-hidden="true" /> {t(c.call999)}</a>
              <Listen parts={[t(c.emergencyName), t(c.emergencyDescription), t(c.emergencyBangla), t(c.emergencyCaveat)]} />
              <a className={styles.sotLink} href="https://bangladesh.gov.bd/pages/static-pages/69a55ba386514399668e4e89" target="_blank" rel="noreferrer">{t(c.officialDirectory)} <ArrowRight size={15} aria-hidden="true" /></a>
            </div>
            <p className={styles.sotDisc}>{t(c.emergencyChecked)}</p>
          </div>
          <div className={styles.sotSvcVisual}><SvcVisual kind="phone" /></div>
        </article>

        <article className={styles.sotSvc}>
          <div>
            <p className={styles.sotKind}>{t(c.healthKind)}</p>
            <h3>{t(c.healthName)}</h3>
            <a className={`${styles.sotSvcNum} ${styles.sotSvcNumCalm}`} href="tel:16263" aria-label={t(c.healthCallLabel)}>{t({ en: "16263", bn: "১৬২৬৩" })}</a>
            <p>{t(c.healthDescription)}</p>
            <p>{t(c.healthBangla)}</p>
            <p className={styles.sotCaveat}>{t(c.healthCaveat)}</p>
            <div className={styles.sotSvcLinks}>
              <a href="tel:16263" className={`${styles.sotCallBtn} ${styles.sotCallBtnCalm}`}><Phone size={17} aria-hidden="true" /> {t(c.call16263)}</a>
              <Listen parts={[t(c.healthName), t(c.healthDescription), t(c.healthBangla), t(c.healthCaveat)]} />
              <a className={styles.sotLink} href="https://16263.dghs.gov.bd/" target="_blank" rel="noreferrer">{t(c.dghsWebsite)} <ArrowRight size={15} aria-hidden="true" /></a>
            </div>
            <p className={styles.sotDisc}>{t(c.healthChecked)}</p>
          </div>
          <div className={styles.sotSvcVisual}><SvcVisual kind="clinician" /></div>
        </article>
        <p className={styles.sotFoot}>{t(translations.shonket.emergency.helpWithoutAi)} {t(c.dispatchDisclosure)}</p>
      </section>

      <section id="sot-panel-2" role="tabpanel" aria-labelledby="sot-tab-2" hidden={chapter !== 2} className={styles.sotPanel}>
        <p className={styles.sotEyebrow}>{t(c.startEyebrow)}</p>
        <h2 className={styles.sotH2}>{t(c.choicesTitle)}</h2>
        <p className={styles.sotSub}>{t(c.choicesLead)}</p>

        <Link href={base.startsWith("/app/") ? "/app/care/new" : "/sign-in?next=/app/care/new"} className={styles.sotPath}>
          <span className={styles.sotPathNum}>{count(1).padStart(2, bn ? "০" : "0")}</span>
          <span className={styles.sotPathVisual}><SvcVisual kind="envelope" /></span>
          <span className={styles.sotGrow}>
            <span className={styles.sotKicker}>{t(c.humanKicker)}</span>
            <h3>{t(c.prepareMessage)}</h3>
            <p>{t(c.prepareDescription)}</p>
            <p><strong>{t(c.startMessage)}</strong>{!base.startsWith("/app/") && <> · {t({ en: "Sign-in needed; you will come straight back to the message page.", bn: "সাইন ইন লাগবে; তারপর সরাসরি বার্তার পাতায় ফিরে আসবেন।" })}</>}</p>
          </span>
          <span className={styles.sotLeader} aria-hidden="true" />
          <span className={styles.sotArr} aria-hidden="true">→</span>
        </Link>

        <Link href={`${base}/information`} className={styles.sotPath}>
          <span className={styles.sotPathNum}>{count(2).padStart(2, bn ? "০" : "0")}</span>
          <span className={styles.sotPathVisual}><SvcVisual kind="book" /></span>
          <span className={styles.sotGrow}>
            <span className={styles.sotKicker}>{t(c.reviewedKicker)}</span>
            <h3>{t(c.explore)}</h3>
            <p>{t(c.exploreDescription)}</p>
            <p><strong>{t(c.visitInformation)}</strong></p>
          </span>
          <span className={styles.sotLeader} aria-hidden="true" />
          <span className={styles.sotArr} aria-hidden="true">→</span>
        </Link>

        <Link href={`${base}/first-24-hours`} className={styles.sotPath}>
          <span className={styles.sotPathNum}>{count(3).padStart(2, bn ? "০" : "0")}</span>
          <span className={styles.sotPathVisual}><SvcVisual kind="clock" /></span>
          <span className={styles.sotGrow}>
            <span className={styles.sotKicker}>{t({ en: "After birth", bn: "জন্মের পর" })}</span>
            <h3>{t({ en: "The first 24 hours", bn: "প্রথম ২৪ ঘণ্টা" })}</h3>
            <p>{t({ en: "One screen for the family: the signs to watch, where to go, who drives, who gives blood, and Call 999.", bn: "পরিবারের জন্য একটি পাতা: কোন লক্ষণ দেখবেন, কোথায় যাবেন, কে নিয়ে যাবেন, কে রক্ত দেবেন, আর ৯৯৯-এ কল।" })}</p>
            <p><strong>{t({ en: "Open the first 24 hours", bn: "প্রথম ২৪ ঘণ্টা খুলুন" })}</strong></p>
          </span>
          <span className={styles.sotLeader} aria-hidden="true" />
          <span className={styles.sotArr} aria-hidden="true">→</span>
        </Link>

        <section className={styles.sotTrust} aria-label={t(c.trustLabel)}>
          <div><b>{t(c.reviewedContent)}</b><span>{t(c.shownAfterReview)}</span></div>
          <div><b>{t(c.yourWords)}</b><span>{t(c.notSent)}</span></div>
        </section>
        <p className={styles.sotFoot}>{t(c.preview)}</p>
      </section>

      <section id="sot-panel-3" role="tabpanel" aria-labelledby="sot-tab-3" hidden={chapter !== 3} className={styles.sotPanel}>
        <h2 className={styles.sotH2}>{t({ en: "Ways to communicate", bn: "যোগাযোগের উপায়" })}</h2>
        <p className={styles.sotSub}>{t({ en: "Say it the way that suits you.", bn: "যেভাবে আপনার সুবিধা, সেভাবেই বলুন।" })} <Link href={toolsHref} className="font-semibold underline">{t({ en: "Open these tools on the Accessibility page", bn: "সহজে ব্যবহার পাতায় এই টুলগুলো খুলুন" })}</Link></p>
        <div className={styles.sotDock}>
          <div>
            <span className={styles.sotDockIc}><MessageSquareHeart size={44} aria-hidden="true" /></span>
            <b>{t({ en: "Communication tools", bn: "যোগাযোগের সহায়ক টুল" })}</b>
            <span>{t({ en: "Tap pictures to build a sentence, then listen or keep it for a message.", bn: "ছবি ছুঁয়ে বাক্য বানান, তারপর শুনুন বা বার্তায় রাখুন।" })}</span>
          </div>
          <div>
            <span className={styles.sotDockIc}><ShieldCheck size={44} aria-hidden="true" /></span>
            <b>{t({ en: "Braille input and reading", bn: "ব্রেইল লেখা ও পড়া" })}</b>
            <span>{t({ en: "Meaningful navigation with a screen reader and braille display.", bn: "স্ক্রিন রিডার ও ব্রেইল ডিসপ্লের সঙ্গে অর্থবহ নেভিগেশন।" })}</span>
          </div>
          <div>
            <span className={styles.sotDockIc}><PenLine size={44} aria-hidden="true" /></span>
            <b>{t({ en: "Sign and written support", bn: "ইশারা ও লিখিত সহায়তা" })}</b>
            <span>{t({ en: "Human-made Bangla sign language video is planned; written phrases work now.", bn: "মানুষের তৈরি বাংলা ইশারা ভাষার ভিডিও পরিকল্পনায়; লিখিত বাক্য এখনই কাজ করে।" })}</span>
          </div>
        </div>
        <ModuleFeatureOverview module="shonket" />
        <p className={styles.sotFoot}>{t(translations.shonket.offline.safety)}</p>
      </section>
    </div>
  );
}
