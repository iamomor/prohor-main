"use client";
import { ArrowLeft, BookOpenText, HeartHandshake, Info, Phone } from "lucide-react";
import Link from "next/link";
import { educationTopics } from "@/features/barta/education-topics";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import styles from "./shonket.module.css";
import { useSafetyBase } from "./safety-base";

const topics = {
  pregnancy: { title: "pregnancy", question: educationTopics.warningSigns.en },
  "labour-and-childbirth": { title: "labour", question: educationTopics.birthPlan.en },
  postpartum: { title: "postpartum", question: educationTopics.postnatalVisits.en },
  "perinatal-mental-health": { title: "mental", question: educationTopics.mentalWellbeing.en },
} as const;

export function WarningDetail({ slug }: { slug: string }) {
  const { language, t } = useLanguage();
  const copy = translations.shonket;
  const base = useSafetyBase();
  const topic = topics[slug as keyof typeof topics];
  return <div className={styles.sot} lang={language}>
    <nav className={styles.sotCrumb} aria-label={t(copy.nav.breadcrumb)}>
      <Link href={base}>{t(copy.nav.shonketHome)}</Link><span aria-hidden="true">/</span>
      <Link href={`${base}/information`}>{t(copy.nav.safetyInformation)}</Link><span aria-hidden="true">/</span>
      <span aria-current="page">{topic ? t(copy.warningList[topic.title]) : t(copy.detail.fallbackTitle)}</span>
    </nav>
    <header>
      <p className={styles.sotEyebrow}>{t(copy.detail.eyebrow)}</p>
      <h1 id="shonket-screen-title" tabIndex={-1} className={styles.sotTitle}>{topic ? t(copy.warningList[topic.title]) : t(copy.detail.fallbackTitle)}</h1>
      <p className={styles.sotLead}>{t(copy.warningList.clinicianUnavailable)}</p>
    </header>

    <section aria-labelledby="warning-actions-title" className={styles.sotPanel}>
      <h2 id="warning-actions-title" className={styles.sotH2}>{t(copy.emergency.rightNow)}</h2>
      <a className={styles.sotCall999} href="tel:999" aria-label={t(copy.emergency.callNow)}>
        <span className={styles.sotBig999} aria-hidden="true">{t({ en: "999", bn: "৯৯৯" })}</span>
        <span className={styles.sotCall999Text}>{t(copy.emergency.callNow)}</span>
        <Phone size={30} aria-hidden="true" />
      </a>
      <div className={styles.sotChips}>
        <Link className={styles.sotChip} href="/app/care/new"><HeartHandshake size={18} aria-hidden="true" /> {t(copy.emergency.askPerson)}</Link>
        <Link className={styles.sotChip} href={`/ask?q=${encodeURIComponent(topic?.question ?? "")}`}><BookOpenText size={18} aria-hidden="true" /> {t(copy.emergency.readBarta)}</Link>
      </div>
    </section>

    <article className={styles.sotWait}>
      <p className={styles.sotEyebrow}>{t(copy.detail.pending)}</p>
      <h2>{t(copy.detail.waiting)}</h2>
      <p>{t(copy.detail.waitingDescription)}</p>
      <p>{t(copy.detail.lead)}</p>
      <p>{t(copy.detail.unavailableState)}</p>
    </article>

    <div className={styles.sotNotice}><Info size={18} aria-hidden="true" /><p>{t(copy.emergency.immediate)}</p></div>
    <Link href={`${base}/information`} className={styles.sotLink}><ArrowLeft size={16} aria-hidden="true" /> {t(copy.detail.back)}</Link>
  </div>;
}
