"use client";

import { ExternalLink } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { directoryKinds } from "./directoryCore";
import { kindNames } from "./PothPlace";
import styles from "./poth.module.css";

const descriptions = {
  hospital: ["Inpatient and emergency services vary by hospital.", "হাসপাতালভেদে ভর্তি ও জরুরি সেবা আলাদা।"],
  clinic: ["Ask which consultations or tests are offered.", "কোন পরামর্শ বা পরীক্ষা করা হয়, জেনে নিন।"],
  maternity: ["The listing mentions maternity care (that is the “maternity tag”). Confirm delivery and referral services by phone.", "তালিকায় মায়ের সেবার উল্লেখ আছে (এটাই “মাতৃসেবা ট্যাগ”)। প্রসব ও রেফারেলের সেবা ফোনে জেনে নিন।"],
  midwife: ["Ask about qualifications, services, and referral arrangements.", "যোগ্যতা, সেবা ও রেফারেলের ব্যবস্থা জেনে নিন।"],
  doctor: ["Confirm the specialty and consultation hours.", "বিশেষত্ব ও রোগী দেখার সময় জেনে নিন।"],
  pharmacy: ["Confirm opening hours and whether the pharmacy can fill your prescription.", "খোলার সময় ও প্রেসক্রিপশনের ওষুধ পাওয়া যাবে কি না জেনে নিন।"],
} as const;

export function PothCareCoverage({ district = "" }: { district?: string } = {}) {
  const { language } = useLanguage();
  const bn = language === "bn";
  return <>
    <p className={styles.meta}>{bn
      ? "মানচিত্রের লিংকগুলো সাধারণ খোঁজ — কাছের বা যাচাই করা জায়গা নয়। যাওয়ার আগে ফোন করে নিশ্চিত করুন।"
      : "The map links are a general search, not nearby or verified places. Confirm by phone before you travel."}</p>
    <dl className={styles.facts}>
    {directoryKinds.map(kind => <div key={kind}>
      <dt>{kindNames[kind][language]}</dt>
      <dd>{descriptions[kind][bn ? 1 : 0]}</dd>
      <dd><a href={"https://www.openstreetmap.org/search?query=" + encodeURIComponent(kindNames[kind].en + (district ? " " + district : "") + " Bangladesh")}
        target="_blank" rel="noreferrer" className={styles.textButton}>
        {bn ? "মানচিত্রে খুঁজুন (নতুন ট্যাব)" : "Search on map (new tab)"}<ExternalLink size={14} aria-hidden="true" />
      </a></dd>
    </div>)}
    </dl>
  </>;
}
