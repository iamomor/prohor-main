import { ChevronRight, HeartHandshake, MapPin, Phone, TriangleAlert, UserRound, BookOpen } from "lucide-react";
import Link from "next/link";
import styles from "./barta-workspace.module.css";

type Item = { href: string; label: string; bn: string; hintBn: string; Icon: typeof Phone; external?: boolean };

const items: Record<"app" | "public", Item[]> = {
  app: [
    { href: "/safety", label: "Warning signs", bn: "সতর্কতার লক্ষণ", hintBn: "কখন দেরি করা যাবে না", Icon: TriangleAlert },
    { href: "/app/care", label: "Ask a person", bn: "মানুষের সাহায্য", hintBn: "স্বাস্থ্যকর্মীর সঙ্গে কথা", Icon: UserRound },
  ],
  public: [
    { href: "/find-care", label: "Find care", bn: "সেবা খুঁজুন", hintBn: "কাছের হাসপাতাল ও ক্লিনিক", Icon: MapPin },
    { href: "https://www.police.gov.bd/en/hot_line_number", label: "Hotline source", bn: "হটলাইনের উৎস", hintBn: "৯৯৯ নম্বরের সরকারি পাতা", Icon: BookOpen, external: true },
  ],
};

/** The existing calm route ("Five minutes for you"), offered on every Barta page. */
const calm: Item = { href: "/safety/calm", label: "Five minutes for you", bn: "পাঁচ মিনিট নিজের জন্য", hintBn: "একটু শান্ত হওয়ার জায়গা", Icon: HeartHandshake };

function Row({ href, label, bn, hintBn, Icon, external }: Item) {
  const body = (
    <>
      <span className={styles.helpIcon} aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className={styles.helpText}>
        <b lang="bn">{bn}</b>
        <small>
          <span lang="en">{label}</span> · <span lang="bn">{hintBn}</span>
        </small>
      </span>
      <ChevronRight size={16} aria-hidden="true" className={styles.chev} />
    </>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer">{body}</a>
  ) : (
    <Link href={href}>{body}</Link>
  );
}

/**
 * "Help without chat" for the Barta rail. 999 stays first and always visible, as a calm, clearly
 * marked call row rather than a shouting banner; the other non-chat routes follow in the same list.
 */
export function BartaHelpCard({ variant }: { variant: "app" | "public" }) {
  return (
    <div className={styles.helpCard}>
      <p className={styles.helpLead} lang="bn">
        জরুরি হলে চ্যাটের উত্তরের অপেক্ষা করবেন না।
        <small lang="en">In an emergency, don’t wait for a chat reply.</small>
      </p>
      <a className={styles.call} href="tel:999">
        <span className={styles.callIcon} aria-hidden="true">
          <Phone size={18} />
        </span>
        <span className={styles.helpText}>
          <b lang="bn">৯৯৯-এ কল করুন</b>
          <small lang="en">Call 999 · emergency help</small>
        </span>
        <span className={styles.callAction} aria-hidden="true">কল</span>
      </a>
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
