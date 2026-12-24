"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronRight, Eye, Hand, Lock, MessageSquare, Package, Route } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { careRecipientsSchema, type SupportRequest } from "@/lib/contracts/bondhon";
import { careFetch } from "./client";
import { words } from "./bondhon-copy";
import { ORDER } from "./bondhon-status";
import { accessState, accessWords, digits, formatWhen, isOpenAccess, shortLeft, msLeft, nextStep, splitSharing } from "./bondhon-view";
import styles from "./bondhon.module.css";

const MESSAGE_LIMIT = 1000;
const RECENT_COUNT = 3;
/** Purposes written by automated checks, not by the mother. */
export const QA_PURPOSE = /^\s*(synthetic\b|showcase v\d|qa\b|test(?:ing)?\b(?![ -]result\b))/i; // "Testing…"/"Test …" automated rows collapse; a real "Test result…"/"Test-result…" purpose stays visible

/** "What do you need today?": one place to start a care request, plus three shortcuts that each lead somewhere different. */
export function NeedComposer({ empty, initialMessage = "", account = "", onStart, onVisit, onFamily, onCheckSharing }: {
  empty: boolean; initialMessage?: string; account?: string; onStart: (message: string) => void; onVisit: (message: string) => void; onFamily: () => void; onCheckSharing: () => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  // The initial value is the message: arriving from Barta's consult CTA
  // remounts this composer (keyed by the question in the workspace), so
  // her exact question is already written in this box on first render.
  const composerKey = account ? `bondhon-composer:${account}` : "";
  const [message, setMessage] = useState(() => {
    if (initialMessage) return initialMessage;
    try { const kept = composerKey ? localStorage.getItem(composerKey) ?? "" : "";
      // A whitespace-only draft is not a draft: never restore it into
      // another role/session on this device.
      if (kept && !kept.trim()) localStorage.removeItem(composerKey);
      return kept.trim() ? kept : ""; } catch { return ""; }
  });
  const [restored] = useState(() => !initialMessage && message.trim().length > 0);
  // Her words survive a reload: keep the home composer on this device
  // until she sends or throws the draft away (parent clears the key).
  useEffect(() => {
    if (!composerKey) return;
    try { if (message.trim()) localStorage.setItem(composerKey, message); else localStorage.removeItem(composerKey); } catch { /* private mode */ }
  }, [composerKey, message]);
  const box = useRef<HTMLTextAreaElement>(null);
  // Land her right here; she just presses Continue.
  useEffect(() => {
    if (!initialMessage) return;
    const timer = window.setTimeout(() => {
      box.current?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      box.current?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialMessage]);
  const scrollTo = (target: string) => document.getElementById(target)?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  const shortcuts = [
    { icon: CalendarDays, title: words("Prepare for a visit", "সাক্ষাতের প্রস্তুতি নিন"), hint: words("Questions and access needs", "প্রশ্ন ও সুবিধার চাহিদা"), run: () => onVisit(message.trim()), accent: false },
    { icon: Hand, title: words("Ask family for a task", "পরিবারের কাছে কাজ চান"), hint: words("A ride, the bag, a meal", "যাতায়াত, ব্যাগ, খাবার"), run: onFamily, accent: true },
    empty
      ? { icon: Eye, title: words("See how sharing works", "শেয়ার কীভাবে কাজ করে"), hint: words("Three short steps", "তিনটি ছোট ধাপ"), run: () => scrollTo("bondhon-circle"), accent: false }
      : { icon: Eye, title: words("Check who sees what", "কে কী দেখছেন দেখুন"), hint: words("Change or stop sharing", "শেয়ার বদলান বা বন্ধ করুন"), run: onCheckSharing, accent: false },
  ];
  return <section className={styles.need} aria-labelledby={`${id}-need`}>
    <h2 id={`${id}-need`}>{t(words("What do you need today?", "আজ কী সাহায্য দরকার?"))}</h2>
    <p className={styles.meta}>{t(words("Ask a doctor or health worker in your own words.", "নিজের ভাষায় ডাক্তার বা স্বাস্থ্যকর্মীর কাছে জানতে চান।"))}</p>
    <form className={styles.compose} onSubmit={event => { event.preventDefault(); onStart(message.trim()); }}>
      <label htmlFor={`${id}-msg`} className="sr-only">{t(words("Your message", "আপনার বার্তা"))}</label>
      <textarea id={`${id}-msg`} ref={box} rows={2} maxLength={MESSAGE_LIMIT} value={message} onChange={event => setMessage(event.target.value)}
        placeholder={t(words("Tell us in your own words…", "নিজের ভাষায় লিখুন…"))} />
      {restored && message.trim() && <span className={styles.meta}><span role="status">{t(words("Your writing was kept on this device.", "আপনার লেখা এই ডিভাইসে রাখা ছিল।"))}</span>
        {" "}<button type="button" className={styles.textLink} onClick={() => { setMessage(""); box.current?.focus(); }}>{t(words("Clear this writing", "এই লেখা মুছুন"))}</button></span>}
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
    { icon: MessageSquare, name: words("Shonket", "সংকেত"), hint: words("Warning signs and urgent help", "সতর্কতার লক্ষণ ও জরুরি সাহায্য"), href: "/app/safety" },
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

/** Display names of the approved demo recipients, read once for the whole page. */
export type RecipientNames = { names: Record<string, string>; state: "loading" | "ready" | "error" };
export function useRecipientNames(account: string): RecipientNames {
  const [result, setResult] = useState<RecipientNames>({ names: {}, state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    let attempt = 0;
    const load = () => {
      void careFetch("/api/care-recipients", careRecipientsSchema, account, { signal: controller.signal })
        .then(list => { if (!controller.signal.aborted) setResult({ names: Object.fromEntries(list.filter(person => person.displayName.trim()).map(person => [person.id, person.displayName])), state: "ready" }); },
          () => { if (!controller.signal.aborted && ++attempt < 3) window.setTimeout(load, attempt * 2000); else if (!controller.signal.aborted) setResult(previous => ({ names: previous.names, state: "error" })); });
    };
    load();
    return () => controller.abort();
  }, [account]);
  return result;
}
/** Name for a recipient id: real name, honest loading, or honest failure — never "could not be loaded" while still loading. */
export function recipientLabel(names: RecipientNames, id: string, t: (w: { en: string; bn: string }) => string): string {
  return names.names[id]?.trim() || (names.state === "loading"
    ? t(words("Loading name…", "নাম আনা হচ্ছে…"))
    : t(words("Demo recipient (name could not be loaded)", "ডেমো প্রাপক (নাম আনা যায়নি)")));
}

export const initialOf = (name: string) => [...name][0]?.toUpperCase() ?? "?";
const soonestFirst = (a: SupportRequest, b: SupportRequest) => Date.parse(a.coordination?.expiresAt ?? "") - Date.parse(b.coordination?.expiresAt ?? "");

/** Context strip under the page title (prototype): who can see something, what ends soonest, replies to read, and the demo chip. */
export function HomeStrip({ items, now, ready, complete = true }: { items: readonly SupportRequest[]; now: number; ready: boolean; complete?: boolean }) {
  const { language, t } = useLanguage();
  const { active } = splitSharing(items, now);
  const people = new Set(active.map(item => item.recipientUserId)).size;
  const soonest = [...active].sort(soonestFirst)[0];
  const replies = active.filter(item => item.status === "responded").length;
  const demo = <span className={`${styles.chip} ${styles.chipSoon}`}>{t(words("Demo data (synthetic)", "ডেমো তথ্য (কৃত্রিম)"))}</span>;
  const urgent = <Link className={styles.textLink} href="/app/poth#poth-sos" target="_blank" rel="noopener noreferrer">{t(words("Emergency and care information (new tab)", "জরুরি ও সেবার তথ্য (নতুন ট্যাব)"))}</Link>;
  // The privacy claim needs the whole list: with more pages unloaded, an
  // empty loaded slice proves nothing about older shares.
  if (ready && complete && !active.length) return <div className={styles.homeStrip}>
    <span className={styles.privateLine}><Lock size={18} aria-hidden="true" /><span><strong>{t(words("Private.", "ব্যক্তিগত।"))}</strong> {t(words("No one can see your records until you choose.", "আপনি না বাছা পর্যন্ত কেউ আপনার রেকর্ড দেখতে পারেন না।"))}</span></span>
    {demo}{urgent}
  </div>;
  return <div className={styles.homeStrip}>
    {!ready && items.length > 0 && <span className={styles.meta}>{t(words("Last loaded:", "সর্বশেষ আনা তথ্যে:"))}</span>}
    {ready && !complete && !active.length && <span>{t(words("No sharing in the requests loaded so far. Older requests are not loaded yet, so this is not the full picture.", "এ পর্যন্ত আনা অনুরোধে কোনো শেয়ার নেই। আগের অনুরোধ এখনও আনা হয়নি, তাই এটি পুরো চিত্র নয়।"))}</span>}
    {active.length > 0 && <span><strong>{t(words(`${people} ${people === 1 ? "person" : "people"}`, `${digits(people, "bn")} জন`))}</strong> {t(words(`can see something (${active.length} ${active.length === 1 ? "request" : "requests"}${complete ? "" : " loaded so far"})`, `কিছু দেখতে পারছেন (${digits(active.length, "bn")}টি অনুরোধে${complete ? "" : ", এ পর্যন্ত আনা"})`))}</span>}
    {soonest?.coordination && <span>{t(words(complete ? "Soonest share ends in" : "Soonest loaded share ends in", complete ? "সবচেয়ে আগে শেষ হবে" : "আনা শেয়ারের মধ্যে সবচেয়ে আগে শেষ হবে"))} <strong>{shortLeft(msLeft(soonest.coordination.expiresAt, now), language)}</strong></span>}
    {replies > 0 && <span><strong>{digits(replies, language)}</strong> {t(words(replies === 1 ? "reply in an open request" : "replies in open requests", "টি উত্তর চলমান অনুরোধে আছে"))}</span>}
    {demo}{urgent}
  </div>;
}

/** Chip on the right of a request card (prototype wording). */
function requestChip(item: SupportRequest, now: number): { label: { en: string; bn: string }; tone: string } {
  const access = accessState(item, now);
  if (access === "revoked") return { label: words("Sharing stopped", "শেয়ার বন্ধ"), tone: styles.chipBad };
  if (item.status === "closed" || access === "closed") return { label: words("Closed", "বন্ধ"), tone: "" };
  if (access === "expired") return { label: accessWords.expired, tone: "" };
  if (item.status === "responded") return { label: words("Replied", "উত্তর এসেছে"), tone: styles.chipAccent };
  if (item.status === "acknowledged") return { label: words("Opened", "খোলা হয়েছে"), tone: "" };
  return { label: words("Waiting for reply", "উত্তরের অপেক্ষা"), tone: "" };
}

/** "Your requests" (prototype): avatar | title, who · when, Sent → Closed stepper, Next line | status chip. Newest three first. */
export function RequestList({ items, now, names, busy, more, onOpen, onRefresh, onMore, checkNote = "", ready = true }: {
  items: readonly SupportRequest[]; now: number; names: RecipientNames; busy: boolean; more: boolean;
  onOpen: (id: string) => void; onRefresh: () => void; onMore: () => void; checkNote?: string; ready?: boolean;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const [showAll, setShowAll] = useState(false);
  if (!items.length) {
    // Before the first load finishes, empty means "not known yet", not
    // "none" — say nothing rather than flashing a false empty state.
    if (!ready) return null;
    return <section aria-labelledby={`${id}-req`} className={styles.requestSection}>
      <div className={styles.sectionHead}>
        <h2 id={`${id}-req`}>{t(words("Your requests", "আপনার অনুরোধ"))}</h2>
        <button type="button" className={styles.textLink} disabled={busy} onClick={onRefresh}>{t(busy ? words("Checking…", "যাচাই হচ্ছে…") : words("Check for replies", "উত্তর আছে কি না দেখুন"))}</button>
      </div>
      {checkNote && <p role="status" className={styles.meta}>{checkNote}</p>}
      <p className={styles.meta}>{t(words("No requests yet. When you send one, it will appear here with who can see what, for how long, and any reply.", "এখনও কোনো অনুরোধ নেই। পাঠালে এখানে দেখা যাবে কে কী দেখতে পারছেন, কতক্ষণ, আর উত্তর এলে তাও।"))}</p>
    </section>;
  }
  // Automated QA rows ("Synthetic …", "SHOWCASE V2 …", "QA …", "Test …") always go behind "Show older requests".
  const isQa = (item: SupportRequest) => QA_PURPOSE.test(item.purpose);
  const byDate = [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const ordered = [...byDate.filter(item => !isQa(item)), ...byDate.filter(isQa)];
  const shown = showAll ? ordered : ordered.slice(0, RECENT_COUNT);
  const older = ordered.length - RECENT_COUNT;
  return <section aria-labelledby={`${id}-req`} className={styles.requestSection}>
    <div className={styles.sectionHead}>
      <h2 id={`${id}-req`}>{t(words("Your requests", "আপনার অনুরোধ"))}</h2>
      <button type="button" className={styles.textLink} disabled={busy} onClick={onRefresh}>{t(busy ? words("Checking…", "যাচাই হচ্ছে…") : words("Check for replies", "উত্তর আছে কি না দেখুন"))}</button>
    </div>
    {checkNote && <p role="status" className={styles.meta}>{checkNote}</p>}
    <ul className={styles.requestCards}>{shown.map(item => {
      const access = accessState(item, now);
      const stopped = access === "revoked" || access === "expired";
      const reached = ORDER.indexOf(item.status);
      const { next } = nextStep(item.status, access);
      const who = recipientLabel(names, item.recipientUserId, t);
      const chip = requestChip(item, now);
      return <li key={item.id}><button type="button" className={styles.requestCard} onClick={() => onOpen(item.id)}>
        <span aria-hidden="true" className={styles.av}>{names.names[item.recipientUserId]?.trim() ? initialOf(who) : "•"}</span>
        <span className={styles.requestBody}>
          <strong>{item.purpose}</strong>
          <span className={styles.meta}>{who} · {formatWhen(item.createdAt, language, now)}</span>
          <span className={styles.dotSteps} aria-hidden="true">{STEP_LABELS.map((label, index) =>
            <span key={label.en} data-state={stopped ? undefined : index < reached ? "done" : index === reached ? "now" : undefined}><span>{t(label)}</span></span>)}</span>
          <span className="sr-only">{t(words("Progress", "অগ্রগতি"))}: {t(chip.label)}</span>
          <span className={styles.nextLine}><strong>{t(words("Next:", "এরপর:"))}</strong> {t(next)}</span>
        </span>
        <span className={`${styles.chip} ${chip.tone}`}>{t(chip.label)}</span>
      </button></li>;
    })}</ul>
    {older > 0 && <button type="button" className={styles.textLink} aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>
      {showAll ? t(words("Show fewer requests", "কম অনুরোধ দেখান")) : t(words(`Show older requests (${older})`, `আগের অনুরোধ দেখান (${digits(older, "bn")})`))}
    </button>}
    {showAll && more && <button type="button" className={styles.textLink} disabled={busy} onClick={onMore}>{t(words("Load more requests", "আরও অনুরোধ আনুন"))}</button>}
  </section>;
}

/** Rail card "Ending soonest" (prototype): big time, then the person and what they see. */
export function EndingSoonest({ items, now, names, onStopSlot }: { items: readonly SupportRequest[]; now: number; names: RecipientNames; onStopSlot: (slot: HTMLDivElement | null) => void }) {
  const { language, t } = useLanguage();
  const { active } = splitSharing(items, now);
  if (!active.length) return null;
  const sorted = [...active].sort(soonestFirst);
  return <section className={styles.railCard}>
    <h3>{t(words("Ending soonest", "আগে শেষ হবে"))}</h3>
    <ul className={styles.clockList}>{sorted.slice(0, RECENT_COUNT).map(item => {
      const soon = accessState(item, now) === "ending_soon";
      return <li key={item.id}>
        <span className={`${styles.clockTime} ${soon ? styles.clockTimeSoon : ""}`}>{item.coordination ? shortLeft(msLeft(item.coordination.expiresAt, now), language) : "—"}</span>
        <span><strong>{recipientLabel(names, item.recipientUserId, t)}</strong><br /><span className={styles.meta}>{item.purpose}</span></span>
      </li>;
    })}</ul>
    {/* SharingNow portals "Stop all sharing" in here; with one share, Manage in the circle is enough. */}
    <div ref={onStopSlot} />
  </section>;
}

/** Rail card "Notifications" (prototype): new replies first. Channel opt-in stays one click away. */
export function RailNotifications({ items, now, names, ready = true, complete = true, children }: { items: readonly SupportRequest[]; now: number; names: RecipientNames; ready?: boolean; complete?: boolean; children?: ReactNode }) {
  const { language, t } = useLanguage();
  const replied = items.filter(item => item.status === "responded" && isOpenAccess(accessState(item, now)))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const latest = replied[0];
  return <section className={styles.railCard}>
    <h3>{t(words("Notifications", "বিজ্ঞপ্তি"))}</h3>
    {!ready ? <p className={`${styles.railText} ${styles.meta}`} role="status">{t(words("Checking for replies…", "উত্তর আছে কি না দেখা হচ্ছে…"))}</p>
    // Attribution is to the latest reply only, and "responded" does not
    // mean unread — this panel cannot tell what she has already read.
    : latest ? <p className={styles.railText}><strong>{t(words(`${replied.length} ${replied.length === 1 ? "reply" : "replies"} in open requests`, `চলমান অনুরোধে ${digits(replied.length, "bn")}টি উত্তর`))}</strong> · {t(words("latest from", "সর্বশেষটি পাঠিয়েছেন"))} {recipientLabel(names, latest.recipientUserId, t)} · {formatWhen(latest.updatedAt, language, now)}<br /><span className={styles.meta}>{t(words("This does not track which replies you have already read.", "কোন উত্তর আপনি পড়েছেন, এটি তা রাখে না।"))}{complete ? "" : ` ${t(words("Counts cover loaded requests only.", "সংখ্যা শুধু আনা অনুরোধের জন্য।"))}`}</span></p>
      : <p className={`${styles.railText} ${styles.meta}`}>{items.some(item => item.status === "responded")
        ? t(words("No replies on sharing that is still open. Older replies stay in your requests below.", "চলমান শেয়ারে উত্তর নেই। পুরোনো উত্তর নিচের অনুরোধে আছে।"))
        : t(words("Nothing yet. Replies and helper updates show here.", "এখনও কিছু নেই। উত্তর ও সহায়কের খবর এখানে দেখাবে।"))}{complete ? "" : ` ${t(words("This covers loaded requests only.", "এটি শুধু আনা অনুরোধের জন্য।"))}`}</p>}
    {children && <details className={styles.railDetails}><summary>{t(words("Text or phone alerts", "এসএমএস বা ফোন বিজ্ঞপ্তি"))}</summary>{children}</details>}
  </section>;
}
