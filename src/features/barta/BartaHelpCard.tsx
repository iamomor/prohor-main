import { ChevronRight, HeartHandshake, MapPin, Phone, TriangleAlert, UserRound, BookOpen } from "lucide-react";
import Link from "next/link";
import styles from "./barta-workspace.module.css";

type Item = { href: string; label: string; bn: string; Icon: typeof Phone; external?: boolean };

const items: Record<"app" | "public", Item[]> = {
  app: [
    { href: "/safety", label: "Warning signs", bn: "সতর্কতার লক্ষণ", Icon: TriangleAlert },
    { href: "/app/care", label: "Ask a person", bn: "মানুষের সাহায্য", Icon: UserRound },
  ],
  public: [
    { href: "/find-care", label: "Find care", bn: "সেবা খুঁজুন", Icon: MapPin },
    { href: "https://www.police.gov.bd/en/hot_line_number", label: "Hotline source", bn: "হটলাইনের উৎস", Icon: BookOpen, external: true },
  ],
};

/** The existing calm route ("Five minutes for you"), offered on every Barta page. */
const calm: Item = { href: "/safety/calm", label: "Five minutes for you", bn: "পাঁচ মিনিট নিজের জন্য", Icon: HeartHandshake };

/** "Help without chat" for the Barta rail: 999 first, then the other non-chat routes. */
export function BartaHelpCard({ variant }: { variant: "app" | "public" }) {
  return (
    <div className={styles.helpCard}>
      <a className={styles.call} href="tel:999">
        <span>
          Call 999 · <span lang="bn">৯৯৯-এ কল করুন</span>
          <small>Don’t wait for a chat reply in an emergency.</small>
        </span>
        <Phone size={18} aria-hidden="true" />
      </a>
      <ul className={styles.helpList}>
        {[...items[variant], calm].map(({ href, label, bn, Icon, external }) => {
          const body = (
            <>
              <span className={styles.helpIcon} aria-hidden="true">
                <Icon size={16} />
              </span>
              <span>
                {label} · <span lang="bn">{bn}</span>
              </span>
              <ChevronRight size={16} aria-hidden="true" className={styles.chev} />
            </>
          );
          return (
            <li key={href}>
              {external ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {body}
                </a>
              ) : (
                <Link href={href}>{body}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
