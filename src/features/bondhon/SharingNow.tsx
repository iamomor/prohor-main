"use client";
import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { Ban, Check, Clock, Eye, Lock, Pause, Plus, RefreshCw, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/i18n/use-language";
import { bondhonDetailSchema, type BondhonDetail } from "@/lib/contracts/bondhon-detail";
import type { SupportRequest } from "@/lib/contracts/bondhon";
import { careFetch } from "./client";
import { fieldNames, recordNames, statusNames, words } from "./bondhon-copy";
import { createPortal } from "react-dom";
import { accessState, accessWords, digits, formatLeft, fractionLeft, formatWhen, isOpenAccess, msLeft, shortLeft, ringNodes, sharingOverview, splitSharing, stopRequests, summariseStop, type StopResult } from "./bondhon-view";
import { RevokeDialog } from "./RevokeDialog";
import { recipientLabel, type RecipientNames } from "./BondhonHome";
import { SharingRing } from "./SharingRing";
import { BondhonGuide } from "./BondhonGuide";
import styles from "./bondhon.module.css";

function SeeList({ account, id, now }: { account: string; id: string; now: number }) {
  const { language, t } = useLanguage();
  const [detail, setDetail] = useState<BondhonDetail | "loading" | "error" | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => { const current = controller; return () => current.current?.abort(); }, []);
  function refresh() {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setDetail(previous => previous && typeof previous === "object" ? previous : "loading");
    void careFetch(`/api/care-requests/${id}/coordination`, bondhonDetailSchema, account, { signal: request.signal })
      .then(value => { if (!request.signal.aborted) { setDetail(value); setCheckedAt(Date.now()); } },
        () => { if (!request.signal.aborted) setDetail(previous => previous && typeof previous === "object" ? previous : "error"); });
  }
  function open(event: SyntheticEvent<HTMLDetailsElement>) {
    if (!event.currentTarget.open) { controller.current?.abort(); setDetail(null); setCheckedAt(null); return; }
    refresh();
  }
  const snapshot = detail !== null && typeof detail === "object" && detail.request.id === id ? detail : null;
  const requestAccess = snapshot ? accessState(snapshot.request, now) : null;
  const grantState = (g: BondhonDetail["grants"][number]) => g.revokedAt ? words("stopped", "বন্ধ করা হয়েছে")
    : Date.parse(g.expiresAt) <= now ? words("expired", "মেয়াদ শেষ")
    : Date.parse(g.startsAt) > now ? words("not started", "এখনও শুরু হয়নি")
    : requestAccess && isOpenAccess(requestAccess) ? words("can be seen now", "এখন দেখা যাবে")
    : words("not accessible now", "এখন প্রবেশ নেই");
  return <details onToggle={open}>
    <summary className="pro-btn pro-btn-secondary"><Eye size={18} aria-hidden="true" /> {t(words("What can they see?", "তিনি কী দেখতে পাবেন?"))}</summary>
    {detail === "loading" && <p role="status">{t(words("Checking…", "যাচাই হচ্ছে…"))}</p>}
    {detail === "error" && <p role="alert">{t(words("Could not verify access. Close and reopen this section to retry.", "প্রবেশাধিকার নিশ্চিত হয়নি। আবার চেষ্টা করতে এই অংশ বন্ধ করে খুলুন।"))}</p>}
    {snapshot && <>
      {requestAccess && !isOpenAccess(requestAccess) && <p role="status">{t(words(`Access for this request is ${accessWords[requestAccess].en.toLowerCase()} — the list below is what was approved, not proof it can be seen now.`, `এই অনুরোধের প্রবেশ: ${accessWords[requestAccess].bn} — নিচের তালিকা অনুমোদিত তথ্য, এখন দেখা যাবে তার প্রমাণ নয়।`))}</p>}
      <p><strong>{t(words("Purpose:", "উদ্দেশ্য:"))}</strong> {snapshot.request.purpose}</p>
      <p className="whitespace-pre-wrap"><strong>{t(words("Your message:", "আপনার বার্তা:"))}</strong> {snapshot.request.message}</p>
      <p>{t(snapshot.request.coordination?.allowReplies ? words("They can view and reply about this request.", "তিনি দেখতে ও এই অনুরোধ নিয়ে উত্তর দিতে পারবেন।") : words("View only — no replies.", "শুধু দেখা — উত্তর নয়।"))}
      {snapshot.request.coordination && <> {t(words("Until", "যতক্ষণ"))} {formatWhen(snapshot.request.coordination.expiresAt, language, now)}.</>}</p>
      <p>{t(words("Only the health-record fields listed below are included.", "নিচে দেখানো স্বাস্থ্য রেকর্ডের তথ্যই অন্তর্ভুক্ত।"))}
        {snapshot.grants.length > 0 && <> {t(words(`${snapshot.grants.length} ${snapshot.grants.length === 1 ? "record" : "records"} · ${snapshot.grants.reduce((sum, g) => sum + g.record.fields.length, 0)} ${snapshot.grants.reduce((sum, g) => sum + g.record.fields.length, 0) === 1 ? "field" : "fields"}.`, `${digits(snapshot.grants.length, "bn")}টি রেকর্ড · ${digits(snapshot.grants.reduce((sum, g) => sum + g.record.fields.length, 0), "bn")}টি তথ্য।`))}</>}</p>
      {snapshot.grants.length ? <ul className={styles.chips}>{snapshot.grants.map(g => <li className={styles.chip} key={g.id}>{t(recordNames[g.record.type])}: {g.record.fields.map(f => t(fieldNames[f] ?? words(f, f))).join(", ")} · {t(grantState(g))} · {t(words("until", "যতক্ষণ"))} {formatWhen(g.expiresAt, language, now)}</li>)}</ul> : <p>{t(words("No health-record fields selected.", "স্বাস্থ্য রেকর্ডের কোনো তথ্য বাছা হয়নি।"))}</p>}
      <p className={styles.meta}>{checkedAt && <>{t(words("Checked", "যাচাই হয়েছে"))} {formatWhen(new Date(checkedAt).toISOString(), language, now)}. </>}
        <button type="button" className={styles.textLink} onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> {t(words("Check again", "আবার যাচাই করুন"))}</button></p>
    </>}
  </details>;
}

export function SharingNow({ account, items, now, names, ready, complete, stopSlot, onOpen, onNew, onChanged, manageSignal = 0, fetchAllActive }: {
  account: string; items: readonly SupportRequest[]; now: number; names: RecipientNames; ready: boolean; complete: boolean; stopSlot: HTMLDivElement | null;
  onOpen: (id: string) => void; onNew: () => void; onChanged: (stoppedIds?: string[]) => void;
  manageSignal?: number;
  fetchAllActive?: () => Promise<SupportRequest[]>;
}) {
  const { language, t } = useLanguage();
  const id = useId();
  const [managing, setManaging] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ ids: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<StopResult[] | null>(null);
  const [outcomeNames, setOutcomeNames] = useState<Record<string, string>>({});
  const keys = useRef<Record<string, string>>({});
  const running = useRef(false);
  const { active } = splitSharing(items, now);
  const nodes = ringNodes(active, names.names, now);
  const who = (item: SupportRequest) => recipientLabel(names, item.recipientUserId, t);
  const count = active.length;
  const peopleRequests = new Map<string, SupportRequest[]>();
  for (const item of active) peopleRequests.set(item.recipientUserId, [...(peopleRequests.get(item.recipientUserId) ?? []), item]);
  const { people, unchecked } = sharingOverview(items, now, ready, complete);
  const uncheckedItems = items.filter(item => item.status !== "closed" && ["legacy", "unknown", "scheduled"].includes(accessState(item, now)));
  const heading = !ready ? t(words("Checking your sharing…", "আপনার শেয়ার যাচাই হচ্ছে…"))
    : !count && (!complete || unchecked) ? t(words("Some earlier permissions need a look", "আগের কিছু অনুমতি একবার দেখে নিন"))
    : count === 0 ? t(words("Nothing is shared through these requests right now.", "এই অনুরোধগুলোতে এখন কিছুই শেয়ার করা নেই।"))
    : t(words(`Sharing with ${!complete ? "at least " : ""}${people} ${people === 1 ? "person" : "people"} across ${count} ${count === 1 ? "request" : "requests"}.`, `${!complete ? "অন্তত " : ""}${digits(people, "bn")} জনের সঙ্গে ${digits(count, "bn")}টি অনুরোধে শেয়ার চলছে।`));
  async function stop(ids: string[]) {
    if (running.current) return;
    running.current = true; setBusy(true);
    const labels: Record<string, string> = {};
    for (const requestId of ids) {
      const item = items.find(entry => entry.id === requestId);
      labels[requestId] = item ? `${who(item)} · ${item.purpose}` : outcomeNames[requestId] ?? t(words("Request", "অনুরোধ"));
    }
    setOutcomeNames(previous => ({ ...previous, ...labels }));
    try {
      const results = await stopRequests(ids, requestId => keys.current[requestId] ??= crypto.randomUUID(), {
        revoke: async (requestId, key) => (await careFetch(`/api/care-requests/${requestId}/revoke`, bondhonDetailSchema, account, { post: true, key })).request,
        read: async requestId => (await careFetch(`/api/care-requests/${requestId}/coordination`, bondhonDetailSchema, account)).request,
      });
      setOutcome(results);
      setDialog(null); onChanged(results.filter(r => r.state === "stopped" || r.state === "ended").map(r => r.id));
    } finally { running.current = false; setBusy(false); }
  }
  const summary = summariseStop(outcome ?? []);
  const manageSeen = useRef(manageSignal);
  useEffect(() => {
    if (manageSignal === manageSeen.current) return;
    manageSeen.current = manageSignal;
    const firstPerson = [...peopleRequests.keys()][0];
    // Signal from the parent sheet (Escape/backdrop/quick action):
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (firstPerson) setManaging(firstPerson);
    document.getElementById("bondhon-circle")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    // peopleRequests is derived from current items; only the signal retriggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manageSignal]);
  const outcomeRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (outcome) outcomeRef.current?.focus(); }, [outcome]);
  const [stopAllItems, setStopAllItems] = useState<SupportRequest[] | null>(null);
  const [stopAllError, setStopAllError] = useState(false);
  async function prepareStopAll() {
    setStopAllError(false);
    // "Stop all" must also stop loaded legacy/unconfirmed/not-yet-started
    // sharing, not only the currently-open list.
    const extra = uncheckedItems.filter(item => !active.some(entry => entry.id === item.id));
    if (!fetchAllActive) { setDialog({ ids: [...active, ...extra].map(item => item.id) }); return; }
    setBusy(true);
    try {
      const all = await fetchAllActive();
      const merged = [...all, ...extra.filter(item => !all.some(entry => entry.id === item.id))];
      setStopAllItems(merged);
      setDialog({ ids: merged.map(item => item.id) });
    } catch { setStopAllError(true); }
    finally { setBusy(false); }
  }
  const dialogItems = dialog ? dialog.ids.map(id => items.find(item => item.id === id) ?? stopAllItems?.find(item => item.id === id)).filter((item): item is SupportRequest => Boolean(item)) : [];
  const dialogDetails = dialogItems.map(item => ({
    title: `${who(item)} — ${item.purpose}`,
    meta: `${item.message.length > 90 ? `${item.message.slice(0, 90)}…` : item.message}${item.coordination
      ? ` · ${t(words("Shared until", "শেয়ার চলবে"))} ${formatWhen(item.coordination.expiresAt, language, now)} · ${t(item.coordination.allowReplies ? words("replies allowed", "উত্তরের অনুমতি আছে") : words("view only", "শুধু দেখা"))}`
      : ` · ${t(words("Sharing details could not be loaded", "শেয়ারের বিবরণ আনা যায়নি"))}`}`,
  }));
  if (ready && count === 0 && complete && !unchecked && !outcome) return <EmptyCircle onNew={onNew} />;
  return <section id="bondhon-circle" className={`${styles.connected} scroll-mt-24`} aria-labelledby={`${id}-now`}>
    <div className={styles.connectedHead}>
      <h2 id={`${id}-now`} tabIndex={-1}>{t(words("Who you are connected to", "আপনি কার সঙ্গে যুক্ত"))}</h2>
      <p className={styles.meta}>{t(words("Rings shrink as time runs out", "সময় ফুরালে বৃত্ত ছোট হয়"))}</p>
    </div>
    <div className={styles.connectedBody}>
    <div className={styles.connectedRing}><SharingRing nodes={ready ? nodes : []} label={heading} /></div>
    <div className={styles.connectedList}>
      <p className={styles.meta} role="status">{heading}</p>
      {ready && !complete && <p className={styles.notice}>{t(words("More requests remain to load. This is not your complete sharing history.", "আরও অনুরোধ আনা বাকি। এটি আপনার সম্পূর্ণ শেয়ারের ইতিহাস নয়।"))}</p>}
      {ready && unchecked && <p className={styles.notice}>{t(words("Older or unconfirmed permissions need review under Earlier requests. Do not assume that access has ended.", "আগের বা অনিশ্চিত অনুমতি ‘আগের অনুরোধ’ অংশে পর্যালোচনা করুন। প্রবেশ বন্ধ হয়েছে ধরে নেবেন না।"))}</p>}
      {ready && people > 6 && <p>{t(words(`The diagram shows 6 of ${people} people. All loaded requests are listed below.`, `চিত্রে ${digits(people, "bn")} জনের মধ্যে ৬ জন আছেন। আনা সব অনুরোধ নিচে আছে।`))}</p>}
    {ready && count === 0 && complete && !unchecked && <div className={styles.emptyState}>
      <p className={styles.privatePill}><Lock size={18} aria-hidden="true" /><span><strong>{t(words("Private.", "ব্যক্তিগত।"))}</strong> {t(words("No one can see your records until you choose.", "আপনি না বাছা পর্যন্ত কেউ আপনার রেকর্ড দেখতে পারেন না।"))}</span></p>
      <h3>{t(words("Your sharing circle is empty", "আপনার শেয়ারের বৃত্ত খালি"))}</h3>
      <BondhonGuide />
      <p className={styles.meta}>{t(words("Nothing is sent until you review and approve it. You can send a message without adding health records.", "আপনি পর্যালোচনা করে অনুমতি না দেওয়া পর্যন্ত কিছুই পাঠানো হয় না। স্বাস্থ্য রেকর্ড না দিয়েও বার্তা পাঠাতে পারেন।"))}</p>
      <button type="button" className="pro-btn pro-btn-primary justify-self-start" onClick={onNew}><Plus size={18} aria-hidden="true" /> {t(words("Ask for help or prepare a visit", "সহায়তা চান বা সাক্ষাতের প্রস্তুতি নিন"))}</button>
    </div>}
    {ready && [...peopleRequests.entries()].map(([personId, requests]) => {
      const person = who(requests[0]);
      const first = [...requests].sort((a, b) => Date.parse(a.coordination?.expiresAt ?? "") - Date.parse(b.coordination?.expiresAt ?? ""))[0];
      const fc = first.coordination;
      const firstSoon = accessState(first, now) === "ending_soon";
      const open = managing === personId;
      const left = fc ? shortLeft(msLeft(fc.expiresAt, now), language) : "";
      return <article key={personId} className={styles.personRow} aria-label={person}>
        <span aria-hidden="true" className={`${styles.av} ${firstSoon ? styles.avSoon : ""}`}>{names.names[personId]?.trim() ? [...person][0]?.toUpperCase() : "•"}</span>
        <div className={styles.personMain}>
          <p className={styles.personTop}><strong>{person}</strong> <span className={styles.meta}>{t(accessWords[accessState(first, now)])}</span></p>
          <p className={styles.personSees}><strong>{t(words("About:", "বিষয়:"))}</strong> {first.purpose}{requests.length > 1 && <span className={styles.meta}> {t(words(`+ ${requests.length - 1} more`, `+ আরও ${digits(requests.length - 1, "bn")}টি`))}</span>}</p>
          {fc && <div aria-hidden="true" className={`${styles.bar} ${firstSoon ? styles.barSoon : ""}`}><span style={{ width: `${Math.round(fractionLeft(fc, now) * 100)}%` }} /></div>}
          {fc && <p className={`${styles.personLeft} ${firstSoon ? styles.personLeftSoon : ""}`}>{firstSoon ? t(words("Ends soon · ", "শিগগির শেষ · ")) : ""}{t(words(`${left} left`, `আর ${left}`))}</p>}
        </div>
        <button type="button" className={styles.textLink} aria-expanded={open} aria-controls={`${id}-manage-${personId}`} onClick={() => setManaging(open ? null : personId)}>{t(open ? words("Done", "ঠিক আছে") : words("Manage", "ঠিক করুন"))}</button>
        {open && <div id={`${id}-manage-${personId}`} className={styles.managePanel}>
        {requests.map(item => {
          const c = item.coordination;
          if (!c) return null;
          return <section key={item.id} className={styles.requestInset} aria-label={item.purpose}>
            <h4>{item.purpose}</h4>
            <div className={styles.chips}>
              <span className={`${styles.chip} ${styles.chipOk}`}><Check size={14} aria-hidden="true" /> {t(statusNames[item.status])}</span>
              <span className={styles.chip}><Clock size={14} aria-hidden="true" /> {formatLeft(msLeft(c.expiresAt, now), language)}</span>
            </div>
            <p className={styles.meta}>{t(words("Ends", "শেষ হবে"))} {formatWhen(c.expiresAt, language, now)} · {t(words("Bangladesh time", "বাংলাদেশ সময়"))}</p>
            <SeeList account={account} id={item.id} now={now} />
            {busy && <p className={styles.meta} role="status">{t(words("Working on a sharing change… these buttons pause until the server confirms.", "শেয়ারের পরিবর্তন হচ্ছে… সার্ভার নিশ্চিত না করা পর্যন্ত এই বোতামগুলো থেমে থাকবে।"))}</p>}
            <div className={styles.rowActions}>
              <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => onOpen(item.id)}>{t(words("Open request", "অনুরোধ খুলুন"))}</button>
              <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={busy} onClick={() => setDialog({ ids: [item.id] })}><Ban size={18} aria-hidden="true" /> {t(words("Stop this request’s sharing", "এই অনুরোধের শেয়ার বন্ধ করুন"))}</button>
            </div>
          </section>;
        })}
        {requests.length > 1 && <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={busy} onClick={() => setDialog({ ids: requests.map(item => item.id) })}>{t(words(`Stop sharing with ${person} (${requests.length} requests)`, `${person}-এর সঙ্গে শেয়ার বন্ধ করুন (${digits(requests.length, "bn")}টি অনুরোধ)`))}</button>}
        </div>}
      </article>;
    })}
    {/* Prototype: "Stop all sharing" sits in the rail's Ending soonest card; the stop logic stays here. */}
    {ready && count + uncheckedItems.length > 1 && stopSlot && createPortal(<div className={styles.railStop}>
      <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={busy} onClick={() => void prepareStopAll()}><Pause size={18} aria-hidden="true" /> {t(busy ? words("Checking every share…", "সব শেয়ার যাচাই হচ্ছে…") : words(`Stop all sharing (${count} open${uncheckedItems.length ? ` + ${uncheckedItems.length} to review` : ""}${complete ? "" : " + more"} ${count + uncheckedItems.length === 1 ? "request" : "requests"})`, `সব শেয়ার বন্ধ করুন (${digits(count, "bn")}টি চালু${uncheckedItems.length ? ` + ${digits(uncheckedItems.length, "bn")}টি পর্যালোচনার` : ""}${complete ? "" : " + আরও"} অনুরোধ)`))}</button>
      {stopAllError && <p role="alert" className={styles.error}>{t(words("We could not load every share, so nothing was stopped. Check your connection and try again.", "সব শেয়ার আনা যায়নি, তাই কিছু বন্ধ করা হয়নি। সংযোগ দেখে আবার চেষ্টা করুন।"))}</p>}
      <p className={styles.meta}>{t(words("What was already seen cannot be taken back.", "যা আগে দেখা হয়েছে তা ফিরিয়ে নেওয়া যায় না।"))}</p>
    </div>, stopSlot)}
    {ready && uncheckedItems.length > 0 && <div className={styles.shareCard}>
      <h3>{t(words("Sharing that needs a look", "যে শেয়ার একবার দেখা দরকার"))}</h3>
      <p className={styles.meta}>{t(words("These are older, unconfirmed or not-yet-started permissions. Do not assume access has ended — stop sharing here if you do not want it.", "এগুলো পুরোনো, অনিশ্চিত বা এখনও শুরু না হওয়া অনুমতি। প্রবেশ শেষ হয়েছে ধরে নেবেন না — না চাইলে এখান থেকে শেয়ার বন্ধ করুন।"))}</p>
      {uncheckedItems.map(item => <section key={item.id} className={styles.requestInset} aria-label={item.purpose}>
        <h4>{who(item)} — {item.purpose}</h4>
        <p className={styles.meta}>{t(accessWords[accessState(item, now)])} · {t(statusNames[item.status])}
          {item.coordination && <> · {t(words("Approved", "অনুমোদন"))} {formatWhen(item.coordination.approvedAt, language, now)} · {t(words("Ends", "শেষ"))} {formatWhen(item.coordination.expiresAt, language, now)}</>}</p>
        <SeeList account={account} id={item.id} now={now} />
        <div className={styles.rowActions}>
          <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => onOpen(item.id)}>{t(words("Open request", "অনুরোধ খুলুন"))}</button>
          <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={busy} onClick={() => setDialog({ ids: [item.id] })}><Ban size={18} aria-hidden="true" /> {t(words(`Stop sharing with ${who(item)}`, `${who(item)}-এর সঙ্গে শেয়ার বন্ধ করুন`))}</button>
        </div>
      </section>)}
      {busy && <p className={styles.meta} role="status">{t(words("Working on a sharing change… these buttons pause until the server confirms.", "শেয়ারের পরিবর্তন হচ্ছে… সার্ভার নিশ্চিত না করা পর্যন্ত এই বোতামগুলো থেমে থাকবে।"))}</p>}
    </div>}
    {outcome && <div role="status" className={styles.shareCard}>
      <h3 ref={outcomeRef} tabIndex={-1}>{t(words(`Access ended for ${summary.stopped + summary.ended} of ${summary.total} requests`, `${digits(summary.total, "bn")}টি অনুরোধের মধ্যে ${digits(summary.stopped + summary.ended, "bn")}টির প্রবেশ বন্ধ নিশ্চিত`))}</h3>
      <ul className={styles.outcome}>{outcome.map(result => <li key={result.id}>
        <strong>{outcomeNames[result.id]}</strong>
        <span>{result.state === "stopped" || result.state === "ended" ? <Check size={18} aria-hidden="true" /> : <TriangleAlert size={18} aria-hidden="true" />} {t(result.state === "stopped" ? words("Sharing stopped by server confirmation", "সার্ভার শেয়ার বন্ধ নিশ্চিত করেছে") : result.state === "ended" ? words("Request closed; access ended", "অনুরোধ বন্ধ; প্রবেশ শেষ") : result.state === "active" ? words("Server has not confirmed withdrawal", "সার্ভার প্রত্যাহার নিশ্চিত করেনি") : words("Not confirmed; assume access may continue", "নিশ্চিত নয়; প্রবেশ থাকতে পারে ধরে নিন"))}</span>
        {(result.state === "active" || result.state === "unknown") && <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => void stop([result.id])}><RefreshCw size={18} aria-hidden="true" /> {t(words("Try again", "আবার চেষ্টা করুন"))}</button>}
      </li>)}</ul>
      <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => { setOutcome(null); document.getElementById(`${id}-now`)?.focus(); }}>{t(words("Dismiss result", "ফলাফল বন্ধ করুন"))}</button>
    </div>}
    </div>
    </div>
    {dialog && <RevokeDialog action={dialog.ids.length > 1 ? "revoke_all" : "revoke"} busy={busy} details={dialogDetails} onConfirm={() => void stop(dialog.ids)} onCancel={() => setDialog(null)} />}
  </section>;
}

/** Prototype empty view: dashed empty orbit beside three steps and one action. */
function EmptyCircle({ onNew }: { onNew: () => void }) {
  const { t } = useLanguage();
  const label = t(words("No one is connected yet. Nothing is shared.", "এখনও কেউ যুক্ত নেই। কিছুই শেয়ার হয়নি।"));
  const steps = [
    [words("Choose", "বাছুন"), words("One person, and only what they need.", "একজন মানুষ, আর শুধু যতটুকু দরকার।")],
    [words("Check", "দেখে নিন"), words("See exactly what they will get before you send.", "পাঠানোর আগে দেখুন তিনি ঠিক কী পাবেন।")],
    [words("Stay in control", "নিয়ন্ত্রণ আপনার"), words("Every share ends on its own. Stop it sooner any time.", "প্রতিটি শেয়ার নিজে থেকেই শেষ হয়। চাইলে আগেই বন্ধ করুন।")],
  ] as const;
  return <section id="bondhon-circle" className={`${styles.emptyCircle} scroll-mt-24`} aria-labelledby="bondhon-empty-title">
    <svg viewBox="0 0 280 280" role="img" aria-label={label} className={styles.emptyOrbit}>
      {[120, 88, 56].map(r => <circle key={r} cx="140" cy="140" r={r} className={styles.emptyRing} />)}
      <circle cx="140" cy="140" r="40" className={styles.ringMother} />
      <text x="140" y="147" textAnchor="middle" className={styles.ringMotherText}>{t(words("You", "আপনি"))}</text>
      <g className={styles.ringLockIcon} transform="translate(128 206)"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></g>
    </svg>
    <div>
      <h2 id="bondhon-empty-title" tabIndex={-1}>{t(words("Your sharing circle is empty", "আপনার শেয়ারের বৃত্ত খালি"))}</h2>
      <ol className={styles.steps3}>{steps.map(([title, hint], index) => <li key={title.en}><span aria-hidden="true">{index + 1}</span><span><strong>{t(title)}</strong><small className={styles.meta}>{t(hint)}</small></span></li>)}</ol>
      <button type="button" className="pro-btn pro-btn-primary" onClick={onNew}>{t(words("Ask for help", "সাহায্য চান"))}</button>
    </div>
  </section>;
}
