"use client";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import styles from "./shonket.module.css";

export function CareRequestEmpty({ screen }: { screen: "review" | "status" }) {
  const { t } = useLanguage();
  const isReview = screen === "review";
  return (
    <div className={styles.experience}>
      <header className={styles.pageHeader}>
        <p className={styles.eyebrow}>{t({ en: "HUMAN HELP", bn: "মানুষের সাহায্য" })}</p>
        <h1 id="shonket-screen-title" tabIndex={-1} className={`${styles.title} pro-editorial`}>{isReview
          ? t({ en: "No message to review", bn: "দেখার মতো কোনো বার্তা নেই" })
          : t({ en: "No request status", bn: "কোনো অনুরোধের অবস্থা নেই" })}</h1>
        <p className={styles.lead}>{isReview
          ? t({ en: "This review page needs a message prepared in the help form.", bn: "এই পাতায় সাহায্যের ফর্মে তৈরি একটি বার্তা দরকার।" })
          : t({ en: "No request has been sent from this device yet.", bn: "এই ডিভাইস থেকে এখনও কোনো অনুরোধ পাঠানো হয়নি।" })}</p>
      </header>
      <div className={styles.emptyRoute}>
        <span className={styles.emptyIcon}><FileText size={25} aria-hidden="true" /></span>
        <p>{isReview
          ? t({ en: "No help request has been prepared in this browser session.", bn: "এই ব্রাউজার সেশনে কোনো সাহায্যের অনুরোধ তৈরি হয়নি।" })
          : t({ en: "There is no sent request to show here.", bn: "এখানে দেখানোর মতো পাঠানো অনুরোধ নেই।" })}</p>
        <Link href="/app/care/new" className={`pro-btn pro-btn-primary ${styles.cardAction}`}>{t({ en: "Go to the help form", bn: "সাহায্যের ফর্মে যান" })} <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
    </div>
  );
}
