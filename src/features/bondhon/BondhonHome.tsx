"use client";
import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Clock, CalendarDays, ChevronRight, Eye, Hand, Lock, MessageSquare, Package, Route } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import type { SupportRequest } from "@/lib/contracts/bondhon";
import { statusNames, words } from "./bondhon-copy";
import { ORDER } from "./bondhon-status";
import { STOP_ALL_SLOT, accessState, accessWords, digits, formatLeft, formatWhen, msLeft, nextStep, splitSharing } from "./bondhon-view";
import styles from "./bondhon.module.css";

const MESSAGE_LIMIT = 1000;
const RECENT_COUNT = 3;

/** "What do you need today?": one place to start a care request, plus three shortcuts that each lead somewhere different. */
export function NeedComposer({ empty, onStart, onVisit }: {
  empty: boolean; onStart: (message: string) => void; onVisit: () => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [message, setMessage] = useState("");
  const scrollTo = (target: string) => document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const shortcuts = [
    { icon: CalendarDays, title: words("Prepare for a visit", "সাক্ষাতের প্রস্তুতি নিন"), hint: words("Questions and access needs", "প্রশ্ন ও সুবিধার চাহিদা"), run: onVisit, accent: false },
    { icon: Hand, title: words("Ask family for a task", "পরিবারের কাছে কাজ চান"), hint: words("A ride, the bag, a meal", "যাতায়াত, ব্যাগ, খাবার"), run: () => scrollTo("practical-help"), accent: true },
    empty
      ? { icon: Eye, title: words("See how sharing works", "শেয়ার কীভাবে কাজ করে"), hint: words("Three short steps", "তিনটি ছোট ধাপ"), run: () => scrollTo("bondhon-circle"), accent: false }
      : { icon: Eye, title: words("Check who sees what", "কে কী দেখছেন দেখুন"), hint: words("Change or stop sharing", "শেয়ার বদলান বা বন্ধ করুন"), run: () => scrollTo("bondhon-circle"), accent: false },
  ];
  return <section className={styles.need} aria-labelledby={`${id}-need`}>
    <h2 id={`${id}-need`}>{t(words("What do you need today?", "আজ কী সাহায্য দরকার?"))}</h2>
    <p className={styles.meta}>{t(words("Ask a doctor or health worker in your own words.", "নিজের ভাষায় ডাক্তার বা স্বাস্থ্যকর্মীর কাছে জানতে চান।"))}</p>
    <form className={styles.compose} onSubmit={event => { event.preventDefault(); onStart(message.trim()); }}>
      <label htmlFor={`${id}-msg`} className="sr-only">{t(words("Your message", "আপনার বার্তা"))}</label>
      <textarea id={`${id}-msg`} rows={2} maxLength={MESSAGE_LIMIT} value={message} onChange={event => setMessage(event.target.value)}
        placeholder={t(words("Tell us in your own words…", "নিজের ভাষায় লিখুন…"))} />
      <div className={styles.composeBar}>
        <span className={styles.meta}><Lock size={16} aria-hidden="true" /> {t(words("Next you choose who gets it and what they see. Nothing is sent yet.", "এরপর আপনি বাছবেন কে পাবেন ও কী দেখবেন। এখনও কিছু পাঠানো হয়নি।"))}</span>
        <button type="submit" className="pro-btn pro-btn-primary">{t(words("Continue", "এগিয়ে যান"))} <ArrowRight size={18} aria-hidden="true" /></button>
      </div>
    </form>
    <div className={styles.shortcuts}>
      {shortcuts.map(item => <button key={item.title.en} type="button" onClick={item.run}>
        <span aria-hidden="true" className={`${styles.shortcutIcon} ${item.accent ? styles.shortcutAccent : ""}`}><item.icon size={22} /></span>
        <span><strong>{t(item.title)}</strong><small>{t(item.hint)}</small></span>
        <ChevronRight size={18} aria-hidden="true" className={styles.meta} />
      </button>)}
    </div>
  </section>;
}

/** Right rail: what is never shared, and the PROHOR modules Bondhon connects to. */
export function BondhonRail({ children }: { children?: ReactNode }) {
  const { t } = useLanguage();
  const modules = [
    { icon: MessageSquare, name: words("Shonket", "সংকেত"), hint: words("Message from pictures", "ছবি দিয়ে বার্তা"), href: "/app/shonket" },
    { icon: Route, name: words("Poth", "পথ"), hint: words("Visit prep and urgent info", "সাক্ষাতের প্রস্তুতি ও জরুরি তথ্য"), href: "/app/poth" },
    { icon: Package, name: words("Jibonrekha", "জীবনরেখা"), hint: words("Visit pack", "সাক্ষাতের প্যাক"), href: "/app/jibonrekha" },
  ];
  return <aside className={styles.rail} aria-label={t(words("Bondhon side panel", "বন্ধনের পাশের অংশ"))}>
    {children}
    <section className={styles.railCard}>
      <h3>{t(words("Never shared from here", "এখান থেকে কখনও শেয়ার হয় না"))}</h3>
      <ul className={styles.never}>
        {[words("Your diary", "আপনার ডায়েরি"), words("AI conversations", "এআই কথোপকথন"), words("Original files", "মূল ফাইল")].map(item =>
          <li key={item.en}><Lock size={18} aria-hidden="true" />{t(item)}</li>)}
      </ul>
    </section>
    <section className={styles.railCard}>
      <h3>{t(words("Connected in PROHOR", "প্রহরে যুক্ত"))}</h3>
      <div className={styles.modules}>
        {modules.map(item => <Link key={item.href} href={item.href}>
          <span aria-hidden="true" className={styles.shortcutIcon}><item.icon size={20} /></span>
          <span><strong>{t(item.name)}</strong><small>{t(item.hint)}</small></span>
          <ChevronRight size={18} aria-hidden="true" className={styles.meta} />
        </Link>)}
      </div>
    </section>
  </aside>;
}

const STEP_LABELS = [words("Sent", "পাঠানো"), words("Delivered", "পৌঁছেছে"), words("Opened", "খোলা হয়েছে"), words("Replied", "উত্তর"), words("Closed", "বন্ধ")];

/** Context strip under the page title: how many people can see something, what ends soon, what has a reply. */
export function HomeStrip({ items, now }: { items: readonly SupportRequest[]; now: number }) {
  const { language, t } = useLanguage();
  const { active } = splitSharing(items, now);
  const people = new Set(active.map(item => item.recipientUserId)).size;
  const soon = active.filter(item => accessState(item, now) === "ending_soon").length;
  const replies = active.filter(item => item.status === "responded").length;
  if (!active.length) return null;
  return <p className={styles.homeStrip}>
    <span><strong>{digits(people, language)}</strong> {t(words(people === 1 ? "person can see something" : "people can see something", "জন কিছু দেখতে পারছেন"))}</span>
    {soon > 0 && <span><strong>{digits(soon, language)}</strong> {t(words("ending soon", "শিগগির শেষ হবে"))}</span>}
    {replies > 0 && <span><strong>{digits(replies, language)}</strong> {t(words(replies === 1 ? "reply to read" : "replies to read", "টি উত্তর পড়ার বাকি"))}</span>}
  </p>;
}

/** "Your requests": every loaded request with a Sent → Closed line and what happens next. Opens the existing detail view. */
export function RequestList({ items, now, onOpen }: { items: readonly SupportRequest[]; now: number; onOpen: (id: string) => void }) {
  const { language, t } = useLanguage();
  const id = useId();
  const [showAll, setShowAll] = useState(false);
  if (!items.length) return null;
  // Prototype: the newest three, older ones behind one link. Automated QA rows ("Synthetic …") always go to the older list.
  const isQa = (item: SupportRequest) => /^synthetic\b/i.test(item.purpose);
  const byDate = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const ordered = [...byDate.filter(item => !isQa(item)), ...byDate.filter(isQa)];
  const sorted = showAll ? ordered : ordered.slice(0, RECENT_COUNT);
  const older = ordered.length - RECENT_COUNT;
  return <section aria-labelledby={`${id}-req`} className={styles.requestSection}>
    <h2 id={`${id}-req`}>{t(words("Your requests", "আপনার অনুরোধ"))}</h2>
    <ul className={styles.requestCards}>{sorted.map(item => {
      const access = accessState(item, now);
      const stopped = access === "revoked" || access === "expired";
      const reached = ORDER.indexOf(item.status);
      const { next } = nextStep(item.status, access);
      return <li key={item.id}><button type="button" className={styles.requestCard} onClick={() => onOpen(item.id)}>
        <span className={styles.requestTop}><strong>{item.purpose}</strong><span className={`${styles.chip} ${item.status === "responded" ? styles.chipOk : ""}`}>{t(stopped ? accessWords[access] : statusNames[item.status])}</span></span>
        <span className={styles.meta}>{formatWhen(item.createdAt, language, now)}</span>
        <ol className={styles.dotSteps} aria-label={t(statusNames[item.status])}>{STEP_LABELS.map((label, index) =>
          <li key={label.en} data-state={stopped ? undefined : index < reached ? "done" : index === reached ? "now" : undefined}><span>{t(label)}</span></li>)}</ol>
        <span className={styles.nextLine}><strong>{t(words("Next:", "এরপর:"))}</strong> {t(next)}</span>
      </button></li>;
    })}</ul>
    {older > 0 && <button type="button" className={styles.textLink} aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>
      {showAll ? t(words("Show fewer requests", "কম অনুরোধ দেখান")) : t(words(`Show older requests (${older})`, `আগের অনুরোধ দেখান (${digits(older, "bn")})`))}
    </button>}
  </section>;
}

/** Rail card: active shares, soonest ending first. */
export function EndingSoonest({ items, now }: { items: readonly SupportRequest[]; now: number }) {
  const { language, t } = useLanguage();
  const { active } = splitSharing(items, now);
  if (!active.length) return null;
  const sorted = [...active].sort((a, b) => Date.parse(a.coordination?.expiresAt ?? "") - Date.parse(b.coordination?.expiresAt ?? ""));
  return <section className={styles.railCard}>
    <h3>{t(words("Ending soonest", "আগে শেষ হবে"))}</h3>
    <ul className={styles.clockList}>{sorted.slice(0, RECENT_COUNT).map(item => {
      const soon = accessState(item, now) === "ending_soon";
      return <li key={item.id}><span className={`${styles.clockBadge} ${soon ? styles.clockSoon : ""}`}><Clock size={14} aria-hidden="true" /> {item.coordination ? formatLeft(msLeft(item.coordination.expiresAt, now), language) : "—"}</span><span>{item.purpose}</span></li>;
    })}</ul>
    {/* SharingNow portals "Stop all sharing" in here; with one share, the Manage link in the circle is enough. */}
    <div id={STOP_ALL_SLOT} />
  </section>;
}
