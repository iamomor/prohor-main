"use client";
import { ArrowLeft, BookOpenText, HeartHandshake, Info, Phone } from "lucide-react";
import Link from "next/link";
import { educationTopics } from "@/features/barta/education-topics";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import styles from "./shonket.module.css";
import { useSafetyBase } from "./safety-base";
import { SOURCE, orderedTopicGroups, topicContent } from "./topic-content";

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
  const content = topicContent[slug];
  const groups = orderedTopicGroups(slug);
  const mental = slug === "perinatal-mental-health";
  const signedInShell = base.startsWith("/app/");
  // Asking a person needs an account; say so before the tap and keep the
  // destination (/app/care/new) through sign-in instead of landing on /app.
  const askHref = signedInShell ? "/app/care/new" : "/sign-in?next=/app/care/new";
  const askLabel = signedInShell
    ? t(copy.emergency.askPerson)
    : t({ en: "Ask a person for help (sign-in needed)", bn: "কোনো মানুষের সাহায্য চান (সাইন ইন লাগবে)" });

  const callBlock = (
    <section aria-labelledby="warning-actions-title" className={styles.sotPanel}>
      <h2 id="warning-actions-title" className={styles.sotH2}>{t(copy.emergency.rightNow)}</h2>
      <a className={styles.sotCall999} href="tel:999" aria-label={t(copy.emergency.callNow)}>
        <span className={styles.sotBig999} aria-hidden="true">{t({ en: "999", bn: "৯৯৯" })}</span>
        <span className={styles.sotCall999Text}>{t(copy.emergency.callNow)}</span>
        <Phone size={30} aria-hidden="true" />
      </a>
      <div className={styles.sotChips}>
        {mental && <a className={styles.sotChip} href="tel:16263"><Phone size={18} aria-hidden="true" /> {t({ en: "Advice line 16263", bn: "পরামর্শের লাইন ১৬২৬৩" })}</a>}
        <Link className={styles.sotChip} href={askHref}><HeartHandshake size={18} aria-hidden="true" /> {askLabel}</Link>
        <Link className={styles.sotChip} href={`${signedInShell ? "/app/ask" : "/ask"}?q=${encodeURIComponent(topic?.question ?? "")}`}><BookOpenText size={18} aria-hidden="true" /> {t(copy.emergency.readBarta)}</Link>
      </div>
      {!signedInShell && <p className={styles.sotLead}>{t({
        en: "Reading these signs needs no sign-in. Sending a message to a person does; after signing in you will come straight back to the message page.",
        bn: "এই লক্ষণগুলো পড়তে সাইন ইন লাগে না। কোনো মানুষকে বার্তা পাঠাতে লাগে; সাইন ইনের পর সরাসরি বার্তার পাতায় ফিরে আসবেন।",
      })}</p>}
    </section>
  );

  return <div className={styles.sot} lang={language}>
    <nav className={styles.sotCrumb} aria-label={t(copy.nav.breadcrumb)}>
      <Link href={base}>{t(copy.nav.shonketHome)}</Link><span aria-hidden="true">/</span>
      <Link href={`${base}/information`}>{t(copy.nav.safetyInformation)}</Link><span aria-hidden="true">/</span>
      <span aria-current="page">{topic ? t(copy.warningList[topic.title]) : t(copy.detail.fallbackTitle)}</span>
    </nav>
    {/* Mental-health crisis help sits at the very top, before any reading. */}
    {mental && callBlock}
    <header>
      <p className={styles.sotEyebrow}>{t(copy.detail.eyebrow)}</p>
      <h1 id="shonket-screen-title" tabIndex={-1} className={styles.sotTitle}>{topic ? t(copy.warningList[topic.title]) : t(copy.detail.fallbackTitle)}</h1>
      <p className={styles.sotLead}>{content ? t(content.intro) : t(copy.warningList.clinicianUnavailable)}</p>
    </header>

    {!mental && callBlock}

    {content ? <article className={styles.sotWait}>
      <p className={styles.sotEyebrow}>{t(copy.detail.pending)}</p>
      <h2>{t(copy.detail.draftTitle)}</h2>
      <p>{t(copy.detail.draftNotice)}</p>
      {groups.map(group => (
        <section key={group.id} aria-label={t(group.title)}>
          <h3>{t(group.title)}</h3>
          <ul>{group.items.map(item => <li key={item.en}>{t(item)}</li>)}</ul>
          <p>{t(copy.detail.citedFrom)} <a href={SOURCE.url} target="_blank" rel="noreferrer">{group.cite}</a></p>
        </section>
      ))}
      <p>{t(copy.detail.citedFrom)} {SOURCE.title} — {SOURCE.org} ({SOURCE.year}), {t(copy.detail.checkedOn)} {SOURCE.checked}. <a href={SOURCE.url} target="_blank" rel="noreferrer">{t(copy.detail.source)}</a></p>
      <p>{t(copy.detail.notReviewed)}</p>
      <p>{t(copy.detail.lead)}</p>
    </article> : <article className={styles.sotWait}>
      <p className={styles.sotEyebrow}>{t(copy.detail.pending)}</p>
      <h2>{t(copy.detail.waiting)}</h2>
      <p>{t(copy.detail.waitingDescription)}</p>
      <p>{t(copy.detail.unavailableState)}</p>
    </article>}

    <div className={styles.sotNotice}><Info size={18} aria-hidden="true" /><p>{t(copy.emergency.immediate)}</p></div>
    <Link href={`${base}/information`} className={styles.sotLink}><ArrowLeft size={16} aria-hidden="true" /> {t(copy.detail.back)}</Link>
  </div>;
}
