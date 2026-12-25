"use client";
/**
 * Shared overview design from the user-supplied prototype
 * (PROHOR_home__redesigned_-_Main.html): hero band + ring, stat cards,
 * mood/water + questions + module cards, safety footer. Used by the mother
 * overview (/app) and, with their own real work data, the doctor/CHW
 * (/provider) and supporter (/supporter) landings. The prototype's preview
 * tabs are intentionally NOT implemented — state comes from real data.
 */
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useLanguage } from "@/i18n/use-language";
import styles from "./overview-prototype.module.css";

export type OverviewText = { en: string; bn: string };

export function OverviewRoot({ children }: { children: ReactNode }) {
  return <div className={styles.root}>{children}</div>;
}

export function OverviewHero({
  title,
  sub,
  cta,
  secondaryCta,
  ringNum,
  ringUnit,
  ringPct,
}: {
  title: string;
  sub: string;
  /** White pill call to action: a link, or a button when onClick is given. */
  cta?: { label: string; href?: string; onClick?: () => void };
  /** Outline pill beside the CTA, only where an existing flow needs it. */
  secondaryCta?: { label: string; href: string };
  ringNum: string;
  ringUnit: string;
  /** 0–100, the conic-gradient fill. */
  ringPct: number;
}) {
  const pct = Math.min(100, Math.max(0, ringPct));
  return (
    <section className={styles.hero}>
      <div className={styles.heroText}>
        <h1>{title}</h1>
        <p>{sub}</p>
        {cta &&
          (cta.href ? (
            <Link href={cta.href} className={styles.heroCta}>
              {cta.label}
            </Link>
          ) : (
            <button type="button" className={styles.heroCta} onClick={cta.onClick}>
              {cta.label}
            </button>
          ))}
        {secondaryCta && (
          <Link href={secondaryCta.href} className={styles.heroCtaSecondary}>
            {secondaryCta.label}
          </Link>
        )}
      </div>
      <div
        role="img"
        aria-label={`${ringNum} ${ringUnit}`}
        className={styles.ring}
        style={{
          background: `conic-gradient(#ffd9a8 ${pct}%, rgba(255,255,255,.2) 0)`,
        }}
      >
        <div className={styles.ringInner}>
          <b>{ringNum}</b>
          <span>{ringUnit}</span>
        </div>
      </div>
    </section>
  );
}

export type OverviewStat = {
  label: string;
  value: string;
  note: string;
  href: string;
  /** When given, the card is a button (e.g. a queue filter) instead of a link. */
  onClick?: () => void;
};

export function OverviewStats({ stats }: { stats: OverviewStat[] }) {
  return (
    <div className={styles.row}>
      {stats.map((stat) => {
        const body = (
          <>
            <small>{stat.label}</small>
            <br />
            <b>{stat.value || "—"}</b>
            <br />
            <small>{stat.note}</small>
          </>
        );
        return stat.onClick ? (
          <button
            key={stat.label}
            type="button"
            onClick={stat.onClick}
            className={`${styles.card} ${styles.stat}`}
            style={{ textAlign: "start" }}
          >
            {body}
          </button>
        ) : (
          <Link key={stat.label} href={stat.href} className={`${styles.card} ${styles.stat}`}>
            {body}
          </Link>
        );
      })}
    </div>
  );
}

export type OverviewModuleCard = {
  mod: string;
  main: string;
  note: string;
  href: string;
};

export function OverviewModuleCards({ cards }: { cards: OverviewModuleCard[] }) {
  return (
    <>
      {cards.map((card) => (
        <Link key={card.mod + card.href} href={card.href} className={`${styles.card} ${styles.moduleCard}`}>
          <small lang="en">{card.mod}</small>
          <br />
          <b>{card.main}</b>
          <br />
          <span>{card.note}</span>
        </Link>
      ))}
    </>
  );
}

export function OverviewRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}

/** "ডাক্তার দেখানোর আগে" — ticked questions are carried into Barta's draft. */
export function OverviewQuestions({ questions }: { questions: OverviewText[] }) {
  const { t } = useLanguage();
  const [picked, setPicked] = useState<boolean[]>(() => questions.map(() => false));
  const chosen = questions.filter((_, index) => picked[index]).map((q) => t(q));
  const href = chosen.length
    ? `/app/ask?q=${encodeURIComponent(chosen.join(" "))}`
    : "/app/ask";
  return (
    <div className={`${styles.card} ${styles.questionsCard}`}>
      <h2>{t({ en: "Before seeing the doctor", bn: "ডাক্তার দেখানোর আগে" })}</h2>
      {questions.map((question, index) => (
        <label key={question.bn} className={styles.question}>
          <input
            type="checkbox"
            checked={picked[index]}
            onChange={(event) =>
              setPicked((previous) =>
                previous.map((value, i) => (i === index ? event.target.checked : value)),
              )
            }
          />
          {t(question)}
        </label>
      ))}
      <Link href={href}>{t({ en: "Ask PROHOR →", bn: "প্রহরকে জিজ্ঞাসা করুন →" })}</Link>
    </div>
  );
}

export function OverviewFooter({ safetyHref }: { safetyHref: string }) {
  const { t } = useLanguage();
  return (
    <p className={styles.footer}>
      {t({ en: "Feeling unwell? ", bn: "খারাপ লাগছে? " })}
      <Link href={safetyHref}>{t({ en: "See the warning signs", bn: "বিপদচিহ্ন দেখুন" })}</Link>
      {" · "}
      <a href="tel:999" className={styles.call}>
        {t({ en: "Call 999", bn: "৯৯৯-এ কল করুন" })}
      </a>
      <br />
      <small>
        {t({
          en: "Experimental, sample information. Not a diagnosis.",
          bn: "পরীক্ষামূলক, নমুনা তথ্য। রোগনির্ণয় নয়।",
        })}
      </small>
    </p>
  );
}

export { styles as overviewStyles };
