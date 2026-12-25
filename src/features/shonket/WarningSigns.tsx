"use client";
import { ArrowLeft, Baby, BookOpenText, Heart, HeartPulse, Info } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import { translations } from "@/i18n/translations";
import styles from "./shonket.module.css";
import { useSafetyBase } from "./safety-base";
import { useLanguageSync } from "./care/CareFrame";
import type { MotherhoodStage } from "@/features/jibonrekha/motherhood-stage";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";

const categories = [
  { slug: "pregnancy", title: "pregnancy", description: "pregnancyDescription", Icon: Baby },
  { slug: "labour-and-childbirth", title: "labour", description: "labourDescription", Icon: Heart },
  { slug: "postpartum", title: "postpartum", description: "postpartumDescription", Icon: BookOpenText },
  { slug: "perinatal-mental-health", title: "mental", description: "mentalDescription", Icon: HeartPulse },
] as const;

type CategorySlug = (typeof categories)[number]["slug"];

/**
 * Topic order by record-derived stage: the same four reviewed topics, most
 * relevant first. No newborn topic exists, so early motherhood leads with
 * postpartum and mental health rather than invented content.
 */
const stageCategoryOrder: Record<MotherhoodStage, readonly CategorySlug[]> = {
  early_pregnancy: ["pregnancy", "labour-and-childbirth", "postpartum", "perinatal-mental-health"],
  pregnancy_continuity: ["pregnancy", "labour-and-childbirth", "postpartum", "perinatal-mental-health"],
  birth_preparation: ["labour-and-childbirth", "pregnancy", "postpartum", "perinatal-mental-health"],
  postpartum_recovery: ["postpartum", "perinatal-mental-health", "pregnancy", "labour-and-childbirth"],
  early_motherhood: ["postpartum", "perinatal-mental-health", "pregnancy", "labour-and-childbirth"],
};

export function WarningSigns() {
  useLanguageSync();
  const { language, t } = useLanguage();
  const copy = translations.shonket;
  const base = useSafetyBase();
  const bn = language === "bn";
  // Stage ordering only inside the signed-in mother app (/app/safety).
  // Public/marketing (/safety) and the account mount (every role) keep the
  // current order and never fetch records; a failed fetch also keeps it.
  const derivedStage = useMotherhoodStage(base.startsWith("/app/"))?.stage ?? null;
  const orderedCategories = derivedStage
    ? stageCategoryOrder[derivedStage].map(
        (slug) => categories.find((category) => category.slug === slug)!,
      )
    : categories;
  return <div className={styles.sot} lang={language}>
    <nav className={styles.sotCrumb} aria-label={t(copy.nav.breadcrumb)}><Link href={base}>{t(copy.nav.shonketHome)}</Link><span aria-hidden="true">/</span><span aria-current="page">{t(copy.nav.safetyInformation)}</span></nav>
    <header>
      <p className={styles.sotEyebrow}>{t(copy.warningList.eyebrow)}</p>
      <h1 id="shonket-screen-title" tabIndex={-1} className={styles.sotTitle}>{t(copy.warningList.title)}</h1>
      <p className={styles.sotLead}>{t({ en: "Choose a topic to see the warning signs from the WHO guide. Reading needs no sign-in.", bn: "ডব্লিউএইচও নির্দেশিকার সতর্কতার লক্ষণ দেখতে একটি বিষয় বাছুন। পড়তে সাইন ইন লাগে না।" })}</p>
    </header>
    <aside className={styles.sotNotice} aria-label={t(copy.nav.emergencyHelp)}>
      <strong>{t(copy.emergency.somethingWrong)}</strong>
      <span><a href="tel:999">{t(copy.emergency.call)}</a> {bn ? "অথবা" : "or"} {base.startsWith("/app/")
        ? <Link href="/app/care/new">{t(copy.emergency.askPerson)}</Link>
        : <Link href="/sign-in?next=/app/care/new">{t({ en: "Ask a person for help (sign-in needed)", bn: "কোনো মানুষের সাহায্য চান (সাইন ইন লাগবে)" })}</Link>}.</span>
    </aside>
    <div>
      {orderedCategories.map(({ slug, title, description, Icon }, index) => (
        <Link key={slug} href={`${base}/information/${slug}`} className={styles.sotTopic}>
          <span className={styles.sotPathNum}>{bn ? (index + 1).toLocaleString("bn-BD").padStart(2, "০") : String(index + 1).padStart(2, "0")}</span>
          <span className={styles.sotRowIc}><Icon size={27} aria-hidden="true" /></span>
          <span className={styles.sotGrow}>
            <h2>{t(copy.warningList[title])}</h2>
            <p>{t(copy.warningList[description])}</p>
            <p><Info size={15} aria-hidden="true" /> {t(copy.detail.draftNotice)} · <strong>{t({ en: "See the signs", bn: "লক্ষণগুলো দেখুন" })}</strong></p>
          </span>
          <span className={styles.sotArr} aria-hidden="true">→</span>
        </Link>
      ))}
    </div>
    <aside className={styles.sotWait} aria-labelledby="provenance-title">
      <p className={styles.sotEyebrow}>{t(copy.warningList.sourcesEyebrow)}</p>
      <h2 id="provenance-title">{t(copy.warningList.sourcesTitle)}</h2>
      <p>{t(copy.warningList.sourcesDescription)}</p>
      <p>{t(copy.warningList.pendingNotice)}</p>
    </aside>
    <div className={styles.sotNotice}><Info size={18} aria-hidden="true" /><p>{t(copy.emergency.immediate)}</p></div>
    <Link href={base} className={styles.sotLink}><ArrowLeft size={16} aria-hidden="true" /> {t(copy.warningList.backHome)}</Link>
  </div>;
}
