"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppDialog } from "@/components/ui/AppDialog";
import { SupportTasksPanel } from "./SupportTasksPanel";
import { DoctorInvitations } from "./DoctorInvitations";
import { useBondhonPageGuard } from "./use-bondhon-page-guard";
import { Clock, MessageSquare, PersonStanding, Settings, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import type { OwnProfile } from "@/lib/auth/access";
import { providerRequestSummarySchema, supportRequestSchema, type ProviderRequestSummary, type SupportRequest } from "@/lib/contracts/bondhon";
import { pageSchema } from "@/lib/contracts/transport";
import dynamic from "next/dynamic";
import type { FormInitial } from "./CareRequestForm";
const CareRequestForm = dynamic(() => import("./CareRequestForm").then(m => m.CareRequestForm), { ssr: false });
import { CareRequestDetail } from "./CareRequestDetail";
import { RevokeDialog } from "./RevokeDialog";
import { SharingNow } from "./SharingNow";
import { careFetch } from "./client";
import { doctorConsultDraftKey, parseDoctorConsultDraft } from "@/features/barta/doctor-consult";
import { accommodations, statusNames, words } from "./bondhon-copy";
import { accessState, digits, formatLeft, formatWhen, isOpenAccess, msLeft, queueView, type QueueFilter } from "./bondhon-view";
import { clearLocalDraft, parseBondhonDraft, readLocalDraft, writeLocalDraft, type BondhonDraft } from "./bondhon-draft";
import styles from "./bondhon.module.css";
import { BondhonRail, EndingSoonest, HomeStrip, NeedComposer, RailNotifications, RequestList, useRecipientNames } from "./BondhonHome";
import { listTitle, redactPhoneLike } from "./notification-truth";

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
  const inFlight = useRef<Promise<Array<SupportRequest | ProviderRequestSummary> | null> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const loadedPages = useRef(1);
  const [checked, setChecked] = useState(false);
  const checkedRef = useRef(false);
  const [savedDraft, setSavedDraft] = useState<BondhonDraft | null>(null);
  const [resumeDraft, setResumeDraft] = useState<BondhonDraft | null>(null);
  const [draftNote, setDraftNote] = useState<{ en: string; bn: string } | null>(null);
  const [confirmThrowDraft, setConfirmThrowDraft] = useState(false);
  const draftBanner = useRef<HTMLDivElement>(null);
  const [closeSignal, setCloseSignal] = useState(0);
  const [detailEscape, setDetailEscape] = useState(0);
  const [manageSignal, setManageSignal] = useState(0);
  const [checkNote, setCheckNote] = useState<{ en: string; bn: string } | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [composerKey, setComposerKey] = useState(0);
  const [askFamily, setAskFamily] = useState(0);
  const [consultFlow, setConsultFlow] = useState(false);
  const consultOpened = useRef(false);
  const [stopSlot, setStopSlot] = useState<HTMLDivElement | null>(null);
  const names = useRecipientNames(profile.user_id);
  const load = useCallback((after?: string): Promise<Array<SupportRequest | ProviderRequestSummary> | null> => {
    if (loading.current && inFlight.current) return inFlight.current;
    const run = (async (): Promise<Array<SupportRequest | ProviderRequestSummary> | null> => {
    loading.current = true;
    const seq = ++sequence.current;
    const request = new AbortController();
    controller.current = request;
    if (!checkedRef.current) setBusy(true); setFailed(false);
    try {
      const path = provider ? "/api/provider/requests" : "/api/care-requests";
      const schema = provider ? pageSchema(providerRequestSummarySchema) : pageSchema(supportRequestSchema);
      let nextCursor: string | null = after ?? null;
      const collected: Array<SupportRequest | ProviderRequestSummary> = [];
      const seenCursors = new Set<string>();
      // Fetch every page (bounded): the server pages oldest-first, so a
      // first-page-only list buries her newest request and breaks search.
      const rounds = after ? 1 : 10;
      for (let page = 0; page < rounds; page++) {
        const suffix = nextCursor ? `?limit=50&cursor=${encodeURIComponent(nextCursor)}` : "?limit=50";
        const result = await careFetch(path + suffix, schema, profile.user_id, { signal: request.signal });
        if (seq !== sequence.current) return null;
        collected.push(...result.items);
        nextCursor = result.nextCursor;
        if (!nextCursor) break;
        if (seenCursors.has(nextCursor)) throw new Error("Repeated pagination cursor");
        seenCursors.add(nextCursor);
      }
      if (seq !== sequence.current) return null;
      if (after) loadedPages.current++;
      // Newest first whatever order the server pages in: her just-sent
      // request must be at the top immediately, not after a refresh.
      const fresh = [...new Map(collected.map(item => [item.id, item])).values()]
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      setItems(previous => {
        if (after) return [...previous.filter(item => !fresh.some(next => next.id === item.id)), ...fresh];
        const same = previous.length === fresh.length && previous.every((item, i) => item.id === fresh[i].id && item.updatedAt === fresh[i].updatedAt && item.status === fresh[i].status);
        return same ? previous : fresh;
      });
      setCursor(nextCursor); setNow(Date.now()); checkedRef.current = true; setChecked(true); setFailed(false);
      return fresh;
    } catch {
      // A failed refresh (including the 30-second auto-refresh) must never
      // blank a page she is reading: keep the last good list, say so.
      if (seq === sequence.current) setFailed(true);
      return null;
    } finally { if (seq === sequence.current) { setBusy(false); loading.current = false; inFlight.current = null; } }
    })();
    inFlight.current = run;
    return run;
  }, [profile.user_id, provider]);
  useEffect(() => {
    if (view !== "list" && !provider) return;
    const counter = sequence;
    const activeController = controller;
    const loadLock = loading;
    window.setTimeout(() => setNow(Date.now()), 0); const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    const initialLoad = window.setTimeout(() => void load(), 0);
    function visibility() {
      if (document.hidden && provider) { counter.current++; activeController.current?.abort(); loadLock.current = false; setBusy(false); setChecked(false); setItems([]); setCursor(null); }
      if (!document.hidden) void load();
    }
    document.addEventListener("visibilitychange", visibility);
    const interval = window.setInterval(() => { if (!document.hidden) void load(); }, 60_000);
    return () => { counter.current++; activeController.current?.abort(); loadLock.current = false; window.clearInterval(clock); window.clearTimeout(initialLoad); document.removeEventListener("visibilitychange", visibility); window.clearInterval(interval); };
  }, [load, view, refresh, provider]);
  const firstList = useRef(true);
  useEffect(() => {
    if (view !== "list" || !firstList.current) return;
    firstList.current = false;
  }, [view]);
  useEffect(() => {
    if (provider || consultOpened.current) return;
    let question = "";
    try {
      question = parseDoctorConsultDraft(sessionStorage.getItem(doctorConsultDraftKey), Date.now(), profile.user_id);
      if (!question) sessionStorage.removeItem(doctorConsultDraftKey);
    } catch { question = ""; }
    // A stale consult draft must never prefill a form she opened herself:
    // only the Barta consult entry may surface her exact question.
    if (!consultEntry) { try { sessionStorage.removeItem(doctorConsultDraftKey); } catch { /* unavailable */ } return; }
    const timer = window.setTimeout(() => {
      consultOpened.current = true;
      setConsultFlow(true);
      setDraftMessage(question);
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setView("list");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [consultEntry, provider, profile.user_id]);
  useEffect(() => {
    if (provider) return;
    let live = true;
    const local = readLocalDraft(profile.user_id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring her saved draft on mount
    if (local) setSavedDraft(local);
    void fetch("/api/module-drafts", { credentials: "same-origin", cache: "no-store" })
      .then(async response => response.ok ? response.json() as Promise<{ drafts?: Array<{ module: string; payload: unknown }> }> : null)
      .then(body => {
        if (!live) return;
        const remote = parseBondhonDraft(body?.drafts?.find(d => d.module === "bondhon")?.payload);
        if (remote && (!local || Date.parse(remote.savedAt) > Date.parse(local.savedAt))) {
          setSavedDraft(remote); writeLocalDraft(profile.user_id, remote);
        }
      }).catch(() => { /* device draft still works */ });
    return () => { live = false; };
  }, [profile.user_id, provider]);
  async function persistDraft(draft: BondhonDraft): Promise<"account" | "device" | "none"> {
    const deviceSaved = writeLocalDraft(profile.user_id, draft);
    try {
      const response = await fetch("/api/module-drafts", { method: "PUT", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Prohor-Account": profile.user_id },
        body: JSON.stringify({ module: "bondhon", payload: draft }) });
      if (response.ok) { setSavedDraft(draft); return "account"; }
    } catch { /* device copy may still have saved */ }
    if (deviceSaved) { setSavedDraft(draft); return "device"; }
    return "none";
  }
  function forgetDraft() {
    clearLocalDraft(profile.user_id); setSavedDraft(null); setResumeDraft(null); setConfirmThrowDraft(false);
    const tombstone: BondhonDraft = { version: 1, savedAt: new Date().toISOString(), step: 0, purposeKey: "",
      purpose: "", ownPurpose: false, message: "", recipient: "", method: "text", hours: 24,
      allowReplies: false, needs: [], selection: {}, consult: false };
    void fetch("/api/module-drafts", { method: "PUT", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Prohor-Account": profile.user_id },
      body: JSON.stringify({ module: "bondhon", payload: tombstone }) }).catch(() => { /* device copy already cleared */ });
  }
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
    // Urgent safety help is never held behind a draft prompt. Her message
    // is kept on this device first, so leaving for help loses nothing.
    if (destination.pathname === "/app/safety" || destination.hash === "#poth-sos") {
      try { if (draftMessage) localStorage.setItem(`bondhon-composer:${profile.user_id}`, draftMessage); } catch { /* storage blocked */ }
      return;
    }
    event.preventDefault(); event.stopPropagation();
    if (submissionState !== "idle") return;
    setLeavePath(destination.pathname + destination.search + destination.hash); setLeaving(true);

    }
    document.addEventListener("click", protectDraft, true);
    return () => document.removeEventListener("click", protectDraft, true);
  }, [view, provider, submissionState, draftMessage, profile.user_id]);
  function clearConsultDraft() { setConsultFlow(false); try { sessionStorage.removeItem(doctorConsultDraftKey); } catch { /* session storage unavailable */ } }
  function closeDraft() { setLeavePath(null); setLeaving(false); clearConsultDraft(); setInitial(undefined); setResumeDraft(null); setView("list"); }
  /** Throw away: the words must leave the main composer and the saved draft too. */
  function discardDraft() {
    forgetDraft(); clearConsultDraft(); setInitial(undefined); setResumeDraft(null);
    setDraftMessage(""); setComposerKey(value => value + 1);
    setDraftNote(words("Draft thrown away.", "খসড়া বাদ দেওয়া হয়েছে।"));
    try { localStorage.removeItem(`bondhon-composer:${profile.user_id}`); } catch { /* ignore */ }
    setView("list");
  }
  async function saveDraft(draft: BondhonDraft) {
    const saved = await persistDraft(draft);
    // Neither copy saved: throw so the form stays open with an error
    // instead of closing over writing that was never kept.
    if (saved === "none") throw new Error("Draft could not be saved");
    window.setTimeout(() => draftBanner.current?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }), 60);
    setDraftNote(saved === "account"
      ? words("Draft saved to your account. Nothing was sent.", "খসড়া আপনার অ্যাকাউন্টে রাখা হয়েছে। কিছু পাঠানো হয়নি।")
      : words("Draft saved on this device. Nothing was sent.", "খসড়া এই ডিভাইসে রাখা হয়েছে। কিছু পাঠানো হয়নি।"));
    return saved === "account";
  }
  function created(request: SupportRequest) {
    setInitial(undefined); clearConsultDraft(); forgetDraft(); setDraftNote(null); setDraftMessage("");
    try { localStorage.removeItem(`bondhon-composer:${profile.user_id}`); } catch { /* ignore */ }
    setComposerKey(value => value + 1);
    // Show her just-sent request immediately; background refresh reconciles.
    setItems(previous => [request, ...previous.filter(item => item.id !== request.id)]);
    setChecked(true); setNow(Date.now()); setSelected(request.id); setView("detail"); setRefresh(value => value + 1);
  }
  const detailOpener = useRef<HTMLElement | null>(null);
  function open(id: string) {
    detailOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelected(id); setView("detail");
  }
  function backFromDetail() {
    setView("list"); setRefresh(value => value + 1);
    window.requestAnimationFrame(() => detailOpener.current?.focus({ preventScroll: true }));
  }
  /** Stop-all must cover every active share, not only the loaded pages. */
  async function fetchAllActive(): Promise<SupportRequest[]> {
    const collected: SupportRequest[] = [];
    let after: string | null = null;
    const seenCursors = new Set<string>();
    // Page until the server says there is no more — stop-all must never
    // silently cover only the first pages. The bound is a sanity stop
    // (200 x 50 = 10,000 requests); past it we throw, and the caller
    // honestly reports that nothing was stopped.
    for (let page = 0; page < 200; page++) {
      const suffix: string = after ? `?limit=50&cursor=${encodeURIComponent(after)}` : "?limit=50";
      const result: { items: SupportRequest[]; nextCursor: string | null } =
        await careFetch(`/api/care-requests${suffix}`, pageSchema(supportRequestSchema), profile.user_id);
      collected.push(...result.items);
      after = result.nextCursor;
      if (!after) {
        const unique = [...new Map(collected.map(item => [item.id, item])).values()];
        return unique.filter(item => isOpenAccess(accessState(item, Date.now())));
      }
      if (seenCursors.has(after)) throw new Error("Repeated pagination cursor");
      seenCursors.add(after);
    }
    throw new Error("Too many requests to load every share");
  }
  const queue = provider ? queueView(items, now, filter) : null;
  // List surfaces only: system titles in her language and no callback
  // phone numbers in titles/excerpts. The stored request is untouched;
  // detail fetches its own copy (owner/provider may see the number).
  const listItems = provider ? [] : (items as SupportRequest[]).map(item => ({
    ...item, purpose: listTitle(item.purpose, language), message: redactPhoneLike(item.message, language),
  }));
  const providerKinds = profile.providerKinds ?? [];
  const providerLabel = providerKinds.includes("chw") && providerKinds.includes("doctor")
    ? words("Doctor & community health worker · demo account, simulated", "ডাক্তার ও স্বাস্থ্যকর্মী · ডেমো অ্যাকাউন্ট, সিমুলেটেড")
    : providerKinds.includes("chw")
      ? words("Community health worker · demo account, simulated", "স্বাস্থ্যকর্মী · ডেমো অ্যাকাউন্ট, সিমুলেটেড")
      : providerKinds.includes("doctor")
        ? words("Doctor · demo account, simulated", "ডাক্তার · ডেমো অ্যাকাউন্ট, সিমুলেটেড")
        : words("Care provider · demo account, simulated", "সেবাদাতা · ডেমো অ্যাকাউন্ট, সিমুলেটেড");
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
      {provider && <div className={styles.supporterMeta}><strong>{profile.display_name}</strong><span>{t(providerLabel)}</span>{checked && !failed && <span>{digits(items.length, language)} {t(words(items.length === 1 ? "loaded request" : "loaded requests", "টি অনুরোধ আনা হয়েছে"))}</span>}</div>}
      {!provider && <HomeStrip items={items as SupportRequest[]} now={now} ready={checked && !failed} complete={cursor === null} />}
    </header>

    {/* Mothers get the demo chip and emergency link in the strip above (prototype); the provider queue keeps this note. */}
    {provider && <aside className={styles.simulationNote}>
      <p>{t(words("Demo data (synthetic) · care coordination with synthetic information only. This is not a staffed medical or emergency service.", "ডেমো সেবা সমন্বয় · শুধু নমুনা তথ্য। এটি কর্মরত চিকিৎসা বা জরুরি সেবা নয়।"))}</p>
      <Link className="underline inline-flex min-h-12 items-center" href="/account/poth#poth-sos" target="_blank" rel="noopener noreferrer">{t(words("Open emergency and care information (new tab)", "জরুরি ও সেবার তথ্য খুলুন (নতুন ট্যাব)"))}</Link>
    </aside>}
    {view === "new" && !provider && <AppDialog bare open className={`${styles.sheet} ${styles.sheetDialog}`} labelledBy="bondhon-new-title"
      onClose={() => { if (submissionState === "idle") setCloseSignal(value => value + 1); }}>
      <h2 id="bondhon-new-title" className="sr-only">{t(initial?.shareAgain ? words("Share again", "আবার শেয়ার") : words("New request", "নতুন অনুরোধ"))}</h2>
      <div className={styles.pane}>
        <CareRequestForm consult={consultFlow} key={`${profile.user_id}:${formKey}`} account={profile.user_id} onCreated={created} onClose={closeDraft} onDiscard={discardDraft} closeDisabled={submissionState !== "idle"} initial={initial} initialMessage={draftMessage} resumeDraft={resumeDraft} onSaveDraft={saveDraft} closeSignal={closeSignal} onDraftChange={draft => setDraftMessage(draft.message)} onSubmissionStateChange={setSubmissionState} />
        {submissionState === "unconfirmed" && <p role="status" className={styles.notice}>{t(words("Keep this request open and retry the same reviewed submission. Returning now could lose its retry key.", "এই অনুরোধ খোলা রাখুন এবং একই পর্যালোচিত জমা আবার চেষ্টা করুন। এখন ফিরলে পুনঃচেষ্টার চাবি হারাতে পারে।"))}</p>}
      </div>
      {/* The dialog says the draft is discarded, so confirming really
          discards it — saved draft and composer writing included. */}
      {leaving && <RevokeDialog action="discard" busy={false} onCancel={() => { setLeaving(false); setLeavePath(null); }} onConfirm={() => { const path = leavePath; setLeaving(false); setLeavePath(null); discardDraft(); if (path) router.push(path); }} />}
    </AppDialog>}
    <div className={provider ? styles.providerSplit : styles.workspace}>
    {<div className={provider ? styles.queuePane : styles.homeCols}><div className={styles.queuePane}>
      {busy && !items.length && <p role="status">{t(provider ? words("Checking the current queue…", "বর্তমান তালিকা যাচাই হচ্ছে…") : words("Checking your requests…", "আপনার অনুরোধ যাচাই হচ্ছে…"))}</p>}
      {failed && items.length > 0 && <p role="alert" className={styles.notice}>{t(words("We could not refresh just now. You are seeing the last list we loaded — nothing was lost.", "এখন নতুন করে আনা যায়নি। আগের আনা তালিকাই দেখছেন — কিছু হারায়নি।"))} <button type="button" className={styles.textLink} disabled={busy} onClick={() => void load()}>{t(words("Try again", "আবার চেষ্টা করুন"))}</button></p>}
      {failed && !items.length && <p role="alert" className={styles.error}>{t(words("Requests could not be loaded. Check your connection and sign-in, then refresh. If the problem continues, contact the project administrator.", "অনুরোধ আনা যায়নি। সংযোগ ও সাইন ইন দেখে আবার আনুন। সমস্যা থাকলে প্রকল্পের প্রশাসকের সঙ্গে যোগাযোগ করুন।"))}</p>}
      {!provider && (draftNote || savedDraft) && view === "list" && <div ref={draftBanner} className={styles.draftBanner} role="status">
        <p>{draftNote ? t(draftNote) : t(words(`You have a saved draft${savedDraft?.purpose ? ` about “${listTitle(savedDraft.purpose, "en")}”` : ""}. Nothing has been sent.`, `আপনার একটি খসড়া রাখা আছে${savedDraft?.purpose ? ` — “${listTitle(savedDraft.purpose, "bn")}”` : ""}। কিছু পাঠানো হয়নি।`))}</p>
        {savedDraft && !confirmThrowDraft && <span className={styles.actions}>
          <button type="button" className="pro-btn pro-btn-primary" onClick={() => { setDraftNote(null); setConsultFlow(savedDraft.consult); setInitial(undefined); setDraftMessage(""); setResumeDraft(savedDraft); setFormKey(value => value + 1); setView("new"); }}>{t(words("Resume draft", "খসড়া আবার খুলুন"))}</button>
          <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setConfirmThrowDraft(true)}>{t(words("Throw away draft", "খসড়া বাদ দিন"))}</button>
        </span>}
        {savedDraft && confirmThrowDraft && <span className={styles.actions} role="alert">
          <span>{t(words("Throw away this saved draft? Your writing in it cannot be brought back.", "এই রাখা খসড়া বাদ দেবেন? এর লেখা আর ফেরানো যাবে না।"))}</span>
          <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} onClick={() => { forgetDraft(); setDraftMessage(""); setComposerKey(value => value + 1); setDraftNote(words("Draft thrown away.", "খসড়া বাদ দেওয়া হয়েছে।")); try { localStorage.removeItem(`bondhon-composer:${profile.user_id}`); } catch { /* ignore */ } }}>{t(words("Yes, throw it away", "হ্যাঁ, বাদ দিন"))}</button>
          <button type="button" className="pro-btn pro-btn-secondary" onClick={() => setConfirmThrowDraft(false)}>{t(words("Keep draft", "খসড়া রাখুন"))}</button>
        </span>}
      </div>}
      {!provider && <SharingNow account={profile.user_id} items={listItems} now={now} names={names} ready={checked} complete={cursor === null} stopSlot={stopSlot} onOpen={open} manageSignal={manageSignal} fetchAllActive={fetchAllActive}
        onNew={() => { clearConsultDraft(); setDraftNote(null); setInitial(undefined); setResumeDraft(null); setDraftMessage(""); setFormKey(value => value + 1); setView("new"); }}
        onChanged={stoppedIds => {
          // Reconcile the sharing summary at once; background refresh confirms.
          if (stoppedIds?.length) setItems(previous => previous.map(item => stoppedIds.includes(item.id) && item.coordination
            ? { ...item, coordination: { ...item.coordination, revokedAt: new Date().toISOString() } } : item));
          setRefresh(value => value + 1);
        }} />}
      {/* Her sharing circle first; practical help from a supporter comes next. */}
      {!provider && <NeedComposer key={`${consultFlow ? "consult" : "general"}:${composerKey}`} account={profile.user_id} initialMessage={consultFlow ? draftMessage : ""} onFamily={() => { clearConsultDraft(); setAskFamily(value => value + 1); }} empty={checked && !items.length}
        onStart={message => { setDraftNote(null); setInitial(undefined); setResumeDraft(null); setDraftMessage(message); setFormKey(value => value + 1); setView("new"); }}
        onVisit={message => { clearConsultDraft(); setDraftNote(null); setResumeDraft(null); setDraftMessage(message); setInitial({ recipient: "", purpose: t(words("Prepare for a visit", "সাক্ষাতের প্রস্তুতি")), method: "text", hours: 24, allowReplies: false, needs: [], presetOnly: true }); setFormKey(value => value + 1); setView("new"); }}
        onCheckSharing={() => setManageSignal(value => value + 1)} />}
      {!provider && <DoctorInvitations account={profile.user_id} onContinue={recipient => {
        clearConsultDraft(); setDraftNote(null); setResumeDraft(null); setDraftMessage("");
        setInitial({ recipient, purpose: "", method: "text", hours: 24, allowReplies: false, needs: [], presetOnly: true, fromDoctorInvitation: true });
        setFormKey(value => value + 1); setView("new");
      }} />}
      {!provider && <RequestList items={listItems} now={now} names={names} busy={busy} more={!!cursor} ready={checked && !failed} onOpen={open} checkNote={checkNote ? t(checkNote) : ""}
        onRefresh={() => { void load().then(fresh => {
          const replies = (fresh ?? []).filter(item => item.status === "responded").length;
          const at = new Date().toISOString();
          setCheckNote(fresh
            ? words(`Checked ${formatWhen(at, "en", Date.now())}. ${replies ? `${replies} ${replies === 1 ? "request below has a reply" : "requests below have replies"} (loaded requests only; this cannot tell which you have already read).` : "No replies yet in the requests loaded below."}`, `${formatWhen(at, "bn", Date.now())} যাচাই হয়েছে। ${replies ? `নিচের ${digits(replies, "bn")}টি অনুরোধে উত্তর আছে (শুধু আনা অনুরোধ; কোনটি পড়েছেন তা এতে বোঝা যায় না)।` : "নিচে আনা অনুরোধে এখনও উত্তর নেই।"}`)
            : words("Could not check just now. Your list below is unchanged.", "এখন যাচাই করা যায়নি। নিচের তালিকা আগের মতোই আছে।"));
        }); }} onMore={() => { if (cursor) void load(cursor); }} />}
      {!provider && <div id="practical-help" className="scroll-mt-24"><SupportTasksPanel role="mother" openRequest={askFamily} /></div>}
      {!provider && <div className={styles.settingsBanner}><Settings size={20} aria-hidden="true" /><span>{t(words("Notifications, privacy and sharing defaults now live in ", "বিজ্ঞপ্তি, গোপনীয়তা ও শেয়ারের ডিফল্ট এখন "))}<strong>{t(words("Account → Settings", "অ্যাকাউন্ট → সেটিংস"))}</strong>{t(words(".", "-এ।"))}</span><Link className="pro-btn pro-btn-secondary" href="/app/account#notifications">{t(words("Open settings", "সেটিংস খুলুন"))}</Link></div>}
      {failed && !provider && !items.length && <button className="pro-btn pro-btn-secondary justify-self-start" disabled={busy} onClick={() => void load()}>{t(words("Try again", "আবার চেষ্টা করুন"))}</button>}

      {provider && <section className={styles.panel} aria-labelledby="queue-title">
        <div className={styles.actions}>
          <h2 id="queue-title" tabIndex={-1}>{t(words("Your authorized queue", "আপনার অনুমোদিত তালিকা"))}</h2>
          <button className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => void load()}>{t(words("Refresh", "আবার দেখুন"))}</button>
        </div>
        {queue && <fieldset className={styles.pillRow}>
          <legend className="sr-only">{t(words("Show", "দেখান"))}</legend>
          {(["new", "progress", "replied", "all"] as const).map(name => <label key={name} className={styles.pill}>
            <input type="radio" name="queue-filter" checked={filter === name} onChange={() => {
              setFilter(name);
              // Never leave an open detail under a filter that excludes
              // it (e.g. an acknowledged request under "New").
              if (view === "detail" && name !== "all") {
                const open = items.find(item => item.id === selected);
                const bucket = open?.status === "acknowledged" ? "progress" : open?.status === "responded" ? "replied" : "new";
                if (!open || bucket !== name) { setView("list"); setSelected(""); }
              }
            }} />
            {t(filterNames[name])} · {checked ? digits(queue.counts[name], language) : "…"}
          </label>)}
        </fieldset>}
        <p className={styles.meta}>{t(words("Sorted by access ending soonest. Closed, stopped and expired requests are not shown.", "যার প্রবেশ আগে শেষ হবে সেটি আগে। বন্ধ, থামানো ও মেয়াদ-শেষ অনুরোধ দেখানো হয় না।"))}</p>
        {checked && !busy && !failed && queue && !queue.rows.length && <p>{t(words(`No requests under “${filterNames[filter].en}” right now. Expired, stopped and closed requests are excluded.`, `এখন “${filterNames[filter].bn}” অংশে কোনো অনুরোধ নেই। মেয়াদ শেষ, থামানো ও বন্ধ অনুরোধ বাদ।`))}{filter !== "all" && <> <button type="button" className={styles.textLink} onClick={() => setFilter("all")}>{t(words("Show all open requests", "সব খোলা অনুরোধ দেখান"))}</button></>}</p>}
        <ul className={styles.list}>{queue?.rows.map(item => {
          const c = item.coordination, soon = accessState(item, now) === "ending_soon";
          return <li key={item.id}><button className={`${styles.queueRow} ${styles.providerRequestRow}`} aria-current={view === "detail" && selected === item.id ? "true" : undefined} onClick={() => open(item.id)}>
            <span className={styles.requestAvatar} aria-hidden="true"><MessageSquare size={20} /></span>
            <span className={styles.requestSummary}>
            {!!c?.accommodations.length && <span className={styles.chips}>{c.accommodations.map(key => <span key={key} className={styles.chip}><PersonStanding size={14} aria-hidden="true" /> {t(accommodations[key])}</span>)}</span>}

            <strong>{item.purpose ? listTitle(item.purpose, language) : t(words("Request", "অনুরোধ"))}</strong>
            <span className={styles.meta}>{t(words("Message shows after you open it.", "খুললে বার্তা দেখা যাবে।"))}</span>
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
      <EndingSoonest items={listItems} now={now} names={names} onStopSlot={setStopSlot} />
      <RailNotifications items={items as SupportRequest[]} now={now} names={names} ready={checked} complete={cursor === null} />
    </BondhonRail>}</div>}
    {view !== "detail" && provider && <article className={styles.providerEmpty}><h2>{t(words("Choose a request", "একটি অনুরোধ বাছুন"))}</h2><p className={styles.meta}>{t(words("Mothers chose exactly what you can see and for how long. Opening a request is recorded in her history as opened.", "মায়েরা ঠিক করেছেন আপনি কী আর কতক্ষণ দেখবেন। অনুরোধ খুললে তাঁর ইতিহাসে খোলা হয়েছে বলে লেখা থাকে।"))}</p></article>}
    {view === "detail" && provider && <CareRequestDetail key={selected} account={profile.user_id} requestId={selected} provider={provider}
      onChanged={next => { setItems(previous => previous.map(item => item.id === next.id ? { ...item, status: next.status, revision: next.revision, updatedAt: next.updatedAt, ...(next.coordination ? { coordination: next.coordination } : {}) } : item));
        // Acknowledging/replying moves the request out of "New"; follow it so
        // the queue never shows New · 0 with the open request vanished.
        if (next.status === "acknowledged") setFilter("progress");
        else if (next.status === "responded") setFilter("replied");
        else if (next.status === "closed") setFilter("all"); }}
      onShareAgain={next => { clearConsultDraft(); setDraftNote(null); setDraftMessage(""); setResumeDraft(null); setInitial(next); setFormKey(value => value + 1); setView("new"); }} onBack={backFromDetail} />}
    {/* Native modal sheet (like the new-request sheet): Tab is trapped,
        the page behind is inert, Escape/backdrop ask before discarding a
        follow-up draft, and focus returns to the card she opened. */}
    {view === "detail" && !provider && <AppDialog bare open className={`${styles.sheet} ${styles.sheetDialog}`} labelledBy="bondhon-detail-title"
      onClose={() => setDetailEscape(value => value + 1)}>
      <h2 id="bondhon-detail-title" className="sr-only">{t(words("Request and permissions", "অনুরোধ ও অনুমতি"))}</h2>
      <div className={`${styles.pane} ${styles.detailSheet}`}>
        <CareRequestDetail key={selected} account={profile.user_id} requestId={selected} provider={false} escapeSignal={detailEscape}
          initialRecipientName={names.names[(items.find(item => item.id === selected) as SupportRequest | undefined)?.recipientUserId ?? ""] ?? ""}
          onChanged={next => setItems(previous => previous.map(item => item.id === next.id ? { ...item, status: next.status, revision: next.revision, updatedAt: next.updatedAt, ...(next.coordination ? { coordination: next.coordination } : {}) } : item))}
          onShareAgain={next => { clearConsultDraft(); setDraftNote(null); setDraftMessage(""); setResumeDraft(null); setInitial(next); setFormKey(value => value + 1); setView("new"); }} onBack={backFromDetail} />
      </div>
    </AppDialog>}
    </div>
  </div>;
}
