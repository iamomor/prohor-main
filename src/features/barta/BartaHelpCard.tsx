"use client";

import { ChevronRight, Heart, Phone, TriangleAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/i18n/use-language";
import styles from "./barta-workspace.module.css";

type Item = { href: string; label: string; bn: string; hint: string; hintBn: string; Icon: typeof Phone };

const items: Record<"app" | "public", Item[]> = {
  app: [
    { href: "/safety", label: "Warning signs", bn: "সতর্কতার লক্ষণ", hint: "When you should not wait", hintBn: "কোনগুলো দেখলে দেরি করবেন না", Icon: TriangleAlert },
    { href: "/app/care", label: "Ask a person", bn: "মানুষের সঙ্গে কথা", hint: "Health worker or nearby care centre", hintBn: "স্বাস্থ্যকর্মী বা কাছের সেবাকেন্দ্র", Icon: UserRound },
  ],
  public: [
    { href: "/safety", label: "Warning signs", bn: "সতর্কতার লক্ষণ", hint: "When you should not wait", hintBn: "কোনগুলো দেখলে দেরি করবেন না", Icon: TriangleAlert },
    { href: "/find-care", label: "Ask a person", bn: "মানুষের সঙ্গে কথা", hint: "Health worker or nearby care centre", hintBn: "স্বাস্থ্যকর্মী বা কাছের সেবাকেন্দ্র", Icon: UserRound },
  ],
};

/** The existing calm route ("Five minutes for you"), offered on every Barta page. */
const calm: Item = { href: "/safety/calm", label: "Five minutes for you", bn: "পাঁচ মিনিট নিজের জন্য", hint: "A quiet place to pause", hintBn: "একটু শান্ত হওয়ার জায়গা", Icon: Heart };

function Row({ href, label, bn, hint, hintBn, Icon }: Item) {
  const { language } = useLanguage();
  const body = (
    <>
      <span className={styles.helpIcon} aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className={styles.helpText}>
        <b>{language === "bn" ? bn : label}</b>
        <small>{language === "bn" ? hintBn : hint}</small>
      </span>
      <ChevronRight size={16} aria-hidden="true" className={styles.chev} />
    </>
  );
  return <Link href={href}>{body}</Link>;
}

/**
 * Help without chat; emergency calling stays in the global header.
 */
export function BartaHelpCard({ variant }: { variant: "app" | "public" }) {
  return (
    <div className={styles.helpCard}>
      <ul className={styles.helpList}>
        {[...items[variant], calm].map((item) => (
          <li key={item.href}>
            <Row {...item} />
          </li>
        ))}
      </ul>
    </div>
  );
}
