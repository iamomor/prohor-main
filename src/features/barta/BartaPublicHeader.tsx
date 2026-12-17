"use client";

import Link from "next/link";
import { Phone } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { BartaAccessControl } from "./BartaAccessControl";
import styles from "./barta-workspace.module.css";

export function BartaPublicHeader() {
  const { language } = useLanguage();
  const bn = language === "bn";
  return (
    <header className={styles.site}>
      <Link href="/" className={styles.logo} aria-label={bn ? "প্রহর প্রথম পাতা" : "PROHOR home"}>{bn ? "প্রহর" : "PROHOR"}</Link>
      <nav aria-label={bn ? "প্রধান নেভিগেশন" : "Main navigation"}>
        {[
          { href: "/app/jibonrekha", bn: "জীবনরেখা", en: "Jibonrekha" },
          { href: "/app/wellbeing", bn: "সুস্থতা", en: "Shusthota" },
          { href: "/app/bondhon", bn: "বন্ধন", en: "Bondhon" },
          { href: "/ask", bn: "বার্তা", en: "Barta" },
          { href: "/find-care", bn: "পথ", en: "Poth" },
        ].map(item => <Link key={item.href} href={item.href} aria-current={item.href === "/ask" ? "page" : undefined}>{bn ? item.bn : item.en}</Link>)}
      </nav>
      <BartaAccessControl compact />
      <a href="tel:999" className={styles.emergency} aria-label={bn ? "জরুরি অবস্থা · ৯৯৯-এ কল করুন" : "Emergency · Call 999 in Bangladesh"}><Phone size={16} aria-hidden="true" />{bn ? "জরুরি অবস্থা" : "Emergency"}</a>
    </header>
  );
}
