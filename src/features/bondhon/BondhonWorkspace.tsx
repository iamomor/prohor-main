"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppDialog } from "@/components/ui/AppDialog";
import { SupportTasksPanel } from "./SupportTasksPanel";
import { useBondhonPageGuard } from "./use-bondhon-page-guard";
import { Clock, MessageSquare, PersonStanding, Settings, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import type { OwnProfile } from "@/lib/auth/access";
import { providerRequestSummarySchema, supportRequestSchema, type ProviderRequestSummary, type SupportRequest } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import { CareRequestForm, type FormInitial } from "./CareRequestForm";
import { CareRequestDetail } from "./CareRequestDetail";
import { RevokeDialog } from "./RevokeDialog";
import { SharingNow } from "./SharingNow";
import { careFetch } from "./client";
import { doctorConsultDraftKey, parseDoctorConsultDraft } from "@/features/barta/doctor-consult";
import { accommodations, statusNames, words } from "./bondhon-copy";
import { accessState, digits, formatLeft, msLeft, queueView, type QueueFilter } from "./bondhon-view";
import styles from "./bondhon.module.css";
import { NotificationPreferences } from "./NotificationPreferences";
import { BondhonRail, EndingSoonest, HomeStrip, NeedComposer, RailNotifications, RequestList, useRecipientNames } from "./BondhonHome";

const filterNames: Record<QueueFilter, { en: string; bn: string }> = {
  new: words("New", "নতুন"), progress: words("In progress", "চলছে"), replied: words("Replied", "উত্তর দেওয়া"), all: words("All open", "সব খোলা"),
};

export function BondhonWorkspace({ profile, consultEntry = false }: { profile: OwnProfile; consultEntry?: boolean }) {
  return <BondhonSession key={`${profile.user_id}:${profile.role}`} profile={profile} consultEntry={consultEntry} />;
}
function BondhonSession({ profile, consultEntry }: { profile: OwnProfile; consultEntry: boolean }) {
  const { language, t } = useLanguage();
  const router = useRouter();
  const privateRoot = useBondhonPageGuard();
  const heading = useRef<HTMLHeadingElement>(null);
  const [leavePath, setLeavePath] = useState<string | null>(null);
  const provider = profile.role === "provider";
  const [view, setView] = useState<"list" | "new" | "detail">("list");
  const [selected, setSelected] = useState("");
  const [items, setItems] = useState<Array<SupportRequest | ProviderRequestSummary>>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState<QueueFilter>("new");
  const [initial, setInitial] = useState<FormInitial | undefined>();
  const [draftMessage, setDraftMessage] = useState("");
  const [submissionState, setSubmissionState] = useState<"idle" | "sending" | "unconfirmed">("idle");
  const [leaving, setLeaving] = useState(false);
  const sequence = useRef(0);
  const loading = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const loadedPages = useRef(1);
  const [checked, setChecked] = useState(false);
  const [askFamily, setAskFamily] = useState(0);
  const [consultMode, setConsultMode] = useState(false);
  const consultOpened = useRef(false);
  const [stopSlot, setStopSlot] = useState<HTMLDivElement | null>(null);
  const names = useRecipientNames(profile.user_id);
  const load = useCallback(async (after?: string) => {
    if (loading.current) return;
    loading.current = true;
    const seq = ++sequence.current;
    const request = new AbortController();
    controller.current = request;
    setBusy(true); setFailed(false);
    try {
      const path = provider ? "/api/provider/requests" : "/api/care-requests";
      const schema = provider ? pageSchema(providerRequestSummarySchema) : pageSchema(supportRequestSchema);
      let nextCursor: string | null = after ?? null;
      const collected: Array<SupportRequest | ProviderRequestSummary> = [];
      const seenCursors = new Set<string>();
      const rounds = after ? 1 : loadedPages.current;
      for (let page = 0; page < rounds; page++) {
        const suffix = nextCursor ? `?limit=20&cursor=${encodeURIComponent(nextCursor)}` : "?limit=20";
        const result = await careFetch(path + suffix, schema, profile.user_id, { signal: request.signal });
        if (seq !== sequence.current) return;
        collected.push(...result.items);
        nextCursor = result.nextCursor;
        if (!nextCursor) break;
        if (seenCursors.has(nextCursor)) throw new Error("Repeated pagination cursor");
        seenCursors.add(nextCursor);
      }
      if (seq !== sequence.current) return;
      if (after) loadedPages.current++;
      const fresh = [...new Map(collected.map(item => [item.id, item])).values()];
      setItems(previous => after ? [...previous.filter(item => !fresh.some(next => next.id === item.id)), ...fresh] : fresh);
      setCursor(nextCursor); setNow(Date.now()); setChecked(true);
    } catch {
      if (seq === sequence.current) { setItems([]); setCursor(null); setFailed(true); }
    } finally { if (seq === sequence.current) { setBusy(false); loading.current = false; } }
  }, [profile.user_id, provider]);
  useEffect(() => {
    if (view !== "list" && !provider) return;
    const counter = sequence;
    const activeController = controller;
    const loadLock = loading;
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const initialLoad = window.setTimeout(() => void load(), 0);
    function visibility() {
      if (document.hidden && provider) { counter.current++; activeController.current?.abort(); loadLock.current = false; setBusy(false); setChecked(false); setItems([]); setCursor(null); }
      if (!document.hidden) void load();
    }
    document.addEventListener("visibilitychange", visibility);
    const interval = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    return () => { counter.current++; activeController.current?.abort(); loadLock.current = false; window.clearInterval(clock); window.clearTimeout(initialLoad); document.removeEventListener("visibilitychange", visibility); window.clearInterval(interval); };
  }, [load, view, refresh, provider]);
  useEffect(() => {
    if (view !== "list") return;
    const focus = window.setTimeout(() => heading.current?.focus(), 0);
    return () => window.clearTimeout(focus);
  }, [view]);
  // Barta consult entry: open the request form with her one tapped question
  // pre-filled. The draft is session-only and kept until she sends or closes
  // the form, so a failed load or a reload re-opens the same consult instead
  // of losing her question into the generic form. Nothing is sent until she
  // reviews and consents in the form.
  useEffect(() => {
    if (provider || consultOpened.current) return;
    let question = "";
    try {
      question = parseDoctorConsultDraft(sessionStorage.getItem(doctorConsultDraftKey), Date.now());
      if (!question) sessionStorage.removeItem(doctorConsultDraftKey);
    } catch { question = ""; }
    // A fresh draft is itself the consult intent: if the ?entry flag was
    // lost (failed load, reload, error recovery), her question still opens
    // the 3-step consult instead of the generic 5-step form.
    if (!consultEntry && !question) return;
    // The opened flag is set inside the timer, not before it: setting it
    // first meant a StrictMode effect cleanup cancelled the timer while
    // the flag blocked the second effect, so consult never opened.
    const timer = window.setTimeout(() => {
      consultOpened.current = true;
      setInitial({ recipient: "", purpose: language === "en" ? "Ask my doctor (from Barta)" : "ডাক্তারকে জিজ্ঞাসা (বার্তা থেকে)", method: "text", hours: 168, allowReplies: true, needs: [] });
      setDraftMessage(question);
      setConsultMode(true);
      setView("new");
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consultEntry, provider]);
  useEffect(() => {
    function protectDraft(event: MouseEvent) {
    if (view !== "new" || provider || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>("a[href]");
    if (!link || link.target === "_blank" || link.hasAttribute("download") || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin || destination.hash && destination.pathname === window.location.pathname) return;
    // Back to Barta is always allowed: her chat thread is kept in session,
    // and intercepting this link left it clipped and dead in consult view.
    if (destination.pathname === "/app/ask") return;
    event.preventDefault(); event.stopPropagation();
    if (submissionState !== "idle") return;
    setLeavePath(destination.pathname + destination.search + destination.hash); setLeaving(true);

    }
    document.addEventListener("click", protectDraft, true);
    return () => document.removeEventListener("click", protectDraft, true);
  }, [view, provider, submissionState]);
  /** Prototype: "Save draft and close" just closes; the typed message is kept for next time. */
  function clearConsultDraft() { try { sessionStorage.removeItem(doctorConsultDraftKey); } catch { /* session storage unavailable */ } }
  function closeDraft() { setLeavePath(null); setLeaving(false); setConsultMode(false); clearConsultDraft(); setView("list"); }
  function created(request: SupportRequest) { setInitial(undefined); clearConsultDraft(); setSelected(request.id); setView("detail"); }
  function open(id: string) { setSelected(id); setView("detail"); }
  const queue = provider ? queueView(items, now, filter) : null;
  return <div ref={privateRoot} className={`${styles.workspace} ${styles.bondhonPage} ${provider ? `${styles.providerPage} jr-role-prototype` : ""}`} lang={language}>
    {/* Mothers already have the app sidebar; only the provider shell needs these links. */}
    {provider && <nav className={styles.actions} aria-label={t(words("Care navigation", "সেবার পথ"))}>
      <Link className="pro-btn pro-btn-secondary" href="/provider">{t(words("Dashboard", "ড্যাশবোর্ড"))}</Link>
      <Link className="pro-btn pro-btn-secondary" href="/poth">{t(words("Find care and visit preparation", "সেবা খোঁজা ও সাক্ষাতের প্রস্তুতি"))}</Link>
      <Link className="pro-btn pro-btn-secondary" href="/account">{t(words("Account and roles", "অ্যাকাউন্ট ও পরিচয়"))}</Link>
    </nav>}
    <header className={styles.pageHeader}>
      <p className={styles.eyebrow}>{t(words("Bondhon · বন্ধন", "বন্ধন · Bondhon"))}</p>
      <h1 ref={heading} tabIndex={-1} className={styles.heading}>{t(provider ? words("Requests sent to you", "আপনার কাছে আসা অনুরোধ") : words("The people who help you", "যাঁরা আপনাকে সাহায্য করেন"))}</h1>
      <p className={styles.lede}>{t(provider ? words("See the requests sent to you and the information each mother approved. Access ends when permission expires or is stopped.", "শুধু আপনাকে পাঠানো অনুরোধ, আর মা যতটুকু দেখার অনুমতি দিয়েছেন ততটুকু তথ্য। মেয়াদ শেষ হলে বা মা অনুমতি বন্ধ করলে তথ্য আর দেখা যায় না।") : words("Ask a doctor, a health worker or your family for help. You decide who sees what, and for how long. You can stop any time.", "ডাক্তার, স্বাস্থ্যকর্মী বা পরিবারের কাছে সাহায্য চান। কে কী দেখবেন আর কতক্ষণ, তা আপনি ঠিক করেন। যেকোনো সময় বন্ধ করতে পারেন।"))}</p>
      {provider && <div className={styles.supporterMeta}><strong>{profile.display_name}</strong><span>{t(words("Demo provider · simulated", "ডেমো সেবাদাতা · সিমুলেটেড"))}</span>{checked && !failed && <span>{digits(items.length, language)} {t(words("loaded requests", "টি অনুরোধ আনা হয়েছে"))}</span>}</div>}
      {!provider && <HomeStrip items={items as SupportRequest[]} now={now} ready={checked && !failed} />}
    </header>

    {/* Mothers get the demo chip and emergency link in the strip above (prototype); the provider queue keeps this note. */}
    {provider && <aside className={styles.simulationNote}>
      <p>{t(words("Demo data (synthetic) · care coordination with synthetic information only. This is not a staffed medical or emergency service.", "ডেমো সেবা সমন্বয় · শুধু নমুনা তথ্য। এটি কর্মরত চিকিৎসা বা জরুরি সেবা নয়।"))}</p>
      <Link className="underline inline-flex min-h-12 items-center" href="/poth#poth-sos" target="_blank" rel="noopener noreferrer">{t(words("Open emergency and care information (new tab)", "জরুরি ও সেবার তথ্য খুলুন (নতুন ট্যাব)"))}</Link>
    </aside>}
    {view === "new" && !provider && consultMode && <section aria-labelledby="bondhon-new-title" className={styles.consultPane}>
      <h2 id="bondhon-new-title" className={styles.heading}>{t(words("Ask my doctor", "আমার ডাক্তারকে জিজ্ঞেস করুন"))}</h2>
      <CareRequestForm key={profile.user_id} account={profile.user_id} mode="doctor-consult" onCreated={created} onClose={closeDraft} closeDisabled={submissionState !== "idle"} initial={initial} initialMessage={draftMessage} onDraftChange={draft => setDraftMessage(draft.message)} onSubmissionStateChange={setSubmissionState} />
      {submissionState === "unconfirmed" && <p role="status" className={styles.notice}>{t(words("Keep this request open and retry the same reviewed submission. Returning now could lose its retry key.", "এই অনুরোধ খোলা রাখুন এবং একই পর্যালোচিত জমা আবার চেষ্টা করুন। এখন ফিরলে পুনঃচেষ্টার চাবি হারাতে পারে।"))}</p>}
      <p style={{ marginTop: "1rem", paddingBottom: "2rem" }}><Link className="pro-btn pro-btn-secondary" href="/app/ask">{t(words("Back to Barta", "বার্তায় ফিরে যান"))}</Link></p>
    </section>}
    {view === "new" && !provider && !consultMode && <AppDialog bare open className={`${styles.sheet} ${styles.sheetDialog}`} labelledBy="bondhon-new-title"
      onClose={() => { if (submissionState === "idle") closeDraft(); }}>
      <h2 id="bondhon-new-title" className="sr-only">{t(words("New request", "নতুন অনুরোধ"))}</h2>
      <div className={styles.pane}>
        <CareRequestForm key={profile.user_id} account={profile.user_id} mode={consultMode ? "doctor-consult" : undefined} onCreated={created} onClose={closeDraft} closeDisabled={submissionState !== "idle"} initial={initial} initialMessage={draftMessage} onDraftChange={draft => setDraftMessage(draft.message)} onSubmissionStateChange={setSubmissionState} />
        {submissionState === "unconfirmed" && <p role="status" className={styles.notice}>{t(words("Keep this request open and retry the same reviewed submission. Returning now could lose its retry key.", "এই অনুরোধ খোলা রাখুন এবং একই পর্যালোচিত জমা আবার চেষ্টা করুন। এখন ফিরলে পুনঃচেষ্টার চাবি হারাতে পারে।"))}</p>}
      </div>
      {leaving && <RevokeDialog action="discard" busy={false} onCancel={() => { setLeaving(false); setLeavePath(null); }} onConfirm={() => { setLeaving(false); setInitial(undefined); if (leavePath) router.push(leavePath); else setView("list"); }} />}
    </AppDialog>}
    <div className={provider ? styles.providerSplit : styles.workspace}>
    {!(view === "new" && consultMode && !provider) && <div className={provider ? styles.queuePane : styles.homeCols}><div className={styles.queuePane}>
      {busy && !items.length && <p role="status">{t(words("Checking the current queue…", "বর্তমান তালিকা যাচাই হচ্ছে…"))}</p>}
      {failed && <p role="alert" className={styles.error}>{t(words("Requests could not be loaded. Check your connection and sign-in, then refresh. If the problem continues, contact the project administrator.", "অনুরোধ আনা যায়নি। সংযোগ ও সাইন ইন দেখে আবার আনুন। সমস্যা থাকলে প্রকল্পের প্রশাসকের সঙ্গে যোগাযোগ করুন।"))}</p>}
      {!provider && !failed && <SharingNow account={profile.user_id} items={items as SupportRequest[]} now={now} names={names} ready={checked} complete={cursor === null} stopSlot={stopSlot} onOpen={open}
        onNew={() => { setInitial(undefined); setDraftMessage(""); setView("new"); }} onChanged={() => setRefresh(value => value + 1)} />}
      {/* Her sharing circle first; practical help from a supporter comes next. */}
      {!provider && !failed && <NeedComposer onFamily={() => setAskFamily(value => value + 1)} empty={checked && !items.length} onStart={message => { setInitial(undefined); setDraftMessage(message); setView("new"); }} onVisit={() => { setInitial(undefined); setDraftMessage(""); setView("new"); }} />}
      {!provider && !failed && <RequestList items={items as SupportRequest[]} now={now} names={names} busy={busy} more={!!cursor} onOpen={open}
        onRefresh={() => void load()} onMore={() => { if (cursor) void load(cursor); }} />}
      {!provider && <div id="practical-help" className="scroll-mt-24"><SupportTasksPanel role="mother" openRequest={askFamily} /></div>}
      {!provider && <div className={styles.settingsBanner}><Settings size={20} aria-hidden="true" /><span>{t(words("Notifications, privacy and sharing defaults now live in ", "বিজ্ঞপ্তি, গোপনীয়তা ও শেয়ারের ডিফল্ট এখন "))}<strong>{t(words("Account → Settings", "অ্যাকাউন্ট → সেটিংস"))}</strong>{t(words(".", "-এ।"))}</span><Link className="pro-btn pro-btn-secondary" href="/app/account">{t(words("Open settings", "সেটিংস খুলুন"))}</Link></div>}
      {failed && !provider && <button className="pro-btn pro-btn-secondary justify-self-start" disabled={busy} onClick={() => void load()}>{t(words("Try again", "আবার চেষ্টা করুন"))}</button>}

      {provider && <section className={styles.panel} aria-labelledby="queue-title">
        <div className={styles.actions}>
          <h2 id="queue-title" tabIndex={-1}>{t(words("Your authorized queue", "আপনার অনুমোদিত তালিকা"))}</h2>
          <button className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => void load()}>{t(words("Refresh", "আবার দেখুন"))}</button>
        </div>
        {queue && <fieldset className={styles.pillRow}>
          <legend className="sr-only">{t(words("Show", "দেখান"))}</legend>
          {(["new", "progress", "replied", "all"] as const).map(name => <label key={name} className={styles.pill}>
            <input type="radio" name="queue-filter" checked={filter === name} onChange={() => setFilter(name)} />
            {t(filterNames[name])} · {digits(queue.counts[name], language)}
          </label>)}
        </fieldset>}
        <p className={styles.meta}>{t(words("Sorted by access ending soonest. Closed, stopped and expired requests are not shown.", "যার প্রবেশ আগে শেষ হবে সেটি আগে। বন্ধ, থামানো ও মেয়াদ-শেষ অনুরোধ দেখানো হয় না।"))}</p>
        {!busy && !failed && queue && !queue.rows.length && <p>{t(words("No requests here right now. Expired, stopped and closed requests are excluded.", "এখন এখানে কোনো অনুরোধ নেই। মেয়াদ শেষ, থামানো ও বন্ধ অনুরোধ বাদ।"))}</p>}
        <ul className={styles.list}>{queue?.rows.map(item => {
          const c = item.coordination, soon = accessState(item, now) === "ending_soon";
          return <li key={item.id}><button className={`${styles.queueRow} ${styles.providerRequestRow}`} aria-current={view === "detail" && selected === item.id ? "true" : undefined} onClick={() => open(item.id)}>
            <span className={styles.requestAvatar} aria-hidden="true"><MessageSquare size={20} /></span>
            <span className={styles.requestSummary}>
            {!!c?.accommodations.length && <span className={styles.chips}>{c.accommodations.map(key => <span key={key} className={styles.chip}><PersonStanding size={14} aria-hidden="true" /> {t(accommodations[key])}</span>)}</span>}
            {item.purpose && <span className={styles.meta}>{item.purpose}</span>}
            <strong>{item.message}</strong>
            <span className={styles.chips}>
              <span className={styles.chip}>{t(statusNames[item.status])}</span>
              {c && <span className={`${styles.chip} ${soon ? styles.chipSoon : ""}`}>{soon ? <TriangleAlert size={14} aria-hidden="true" /> : <Clock size={14} aria-hidden="true" />} {formatLeft(msLeft(c.expiresAt, now), language)}</span>}
              {c?.allowReplies && <span className={styles.chip}><MessageSquare size={14} aria-hidden="true" /> {t(words("Replies allowed", "উত্তরের অনুমতি আছে"))}</span>}
            </span>
            </span>
            <span className={styles.requestOpen}>{t(words("Open", "খুলুন"))} <span aria-hidden="true">→</span></span>
          </button></li>;
        })}</ul>
        {cursor && <p>{t(words("Counts and sorting cover loaded requests. Load more to include earlier requests.", "সংখ্যা ও সাজানো আনা অনুরোধগুলোর জন্য। আগের অনুরোধ যোগ করতে আরও আনুন।"))}</p>}
      </section>}
      {provider && cursor && <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => void load(cursor)}>{t(words("Load more requests", "আরও অনুরোধ আনুন"))}</button>}
    </div>{!provider && <BondhonRail>
      <EndingSoonest items={items as SupportRequest[]} now={now} names={names} onStopSlot={setStopSlot} />
      <RailNotifications items={items as SupportRequest[]} now={now} names={names}><NotificationPreferences embedded /></RailNotifications>
    </BondhonRail>}</div>}
    {view !== "detail" && provider && <article className={styles.providerEmpty}><h2>{t(words("Choose a request", "একটি অনুরোধ বাছুন"))}</h2><p className={styles.meta}>{t(words("Mothers chose exactly what you can see and for how long. Opening a request is recorded in her history as opened.", "মায়েরা ঠিক করেছেন আপনি কী আর কতক্ষণ দেখবেন। অনুরোধ খুললে তাঁর ইতিহাসে খোলা হয়েছে বলে লেখা থাকে।"))}</p></article>}
    {view === "detail" && provider && <CareRequestDetail key={selected} account={profile.user_id} requestId={selected} provider={provider}
      onShareAgain={next => { setInitial(next); setView("new"); }} onBack={() => { setView("list"); setRefresh(value => value + 1); }} />}
    {view === "detail" && !provider && <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={t(words("Request and permissions", "অনুরোধ ও অনুমতি"))}
      onKeyDown={event => { if (event.key === "Escape") { setView("list"); setRefresh(value => value + 1); } }}
      onClick={event => { if (event.target === event.currentTarget) { setView("list"); setRefresh(value => value + 1); } }}>
      <div className={`${styles.pane} ${styles.detailSheet}`}>
        {consultMode && <p className={styles.meta}>{t(words("Your request is saved above with its status. This is a simulated demo, so no real doctor will reply and no reply time is promised.", "আপনার অনুরোধ ওপরে অবস্থাসহ রাখা আছে। এটি সিমুলেটেড ডেমো, তাই আসল ডাক্তার উত্তর দেবেন না এবং উত্তরের সময়ের প্রতিশ্রুতি নেই।"))} <Link href="/app/ask">{t(words("Back to Barta", "বার্তায় ফিরে যান"))}</Link></p>}
        <CareRequestDetail key={selected} account={profile.user_id} requestId={selected} provider={false}
          onShareAgain={next => { setInitial(next); setView("new"); }} onBack={() => { setView("list"); setRefresh(value => value + 1); }} />
      </div>
    </div>}
    </div>
  </div>;
}
