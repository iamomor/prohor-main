"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import Link from "next/link";
import { AppDialog } from "@/components/ui/AppDialog";
import { CalendarDays, Car, Check, ClipboardList, Clock, Hand, House, Lock, ShoppingBag, X, type LucideIcon } from "lucide-react";
import styles from "./bondhon.module.css";
import { supporterConnectionSchema, type SupporterConnection } from "@/lib/contracts/account";
import { supportTaskKinds, supportTaskListSchema, type SupportTask } from "@/lib/contracts/support-tasks";

type Words = { en: string; bn: string };
const kindWords: Record<(typeof supportTaskKinds)[number], Words> = {
  transport: { en: "A ride", bn: "যাতায়াত" },
  hospital_bag: { en: "Hospital bag", bn: "হাসপাতালের ব্যাগ" },
  appointment_logistics: { en: "Visit: travel, waiting, kids", bn: "সাক্ষাৎ: যাতায়াত, অপেক্ষা, বাচ্চা দেখা" },
  daily_help: { en: "Daily chores", bn: "দৈনন্দিন কাজ" },
  review_plan_item: { en: "Birth plan together", bn: "একসঙ্গে প্রসবের পরিকল্পনা" },
};
const kindIcons: Record<(typeof supportTaskKinds)[number], LucideIcon> = {
  transport: Car, hospital_bag: ShoppingBag, appointment_logistics: CalendarDays, daily_help: House, review_plan_item: ClipboardList,
};
const statusWords: Record<SupportTask["status"], Words> = {
  assigned: { en: "Asked · not yet seen", bn: "বলা হয়েছে · এখনও দেখেননি" },
  acknowledged: { en: "Seen by supporter", bn: "সহায়ক দেখেছেন" },
  completed: { en: "Marked done by supporter", bn: "সহায়ক সম্পন্ন বলেছেন" },
  cancelled: { en: "Cancelled by you", bn: "আপনি বাতিল করেছেন" },
};
const errorWords: Record<string, Words> = {
  "access-denied": { en: "This supporter can't take tasks now. The connection needs to be accepted, active and include care coordination.", bn: "এই সহায়ক এখন কাজ নিতে পারবেন না। সংযোগটি গ্রহণ করা, সক্রিয় ও সেবা-সমন্বয়ের অনুমতিসহ হতে হবে।" },
  unavailable: { en: "This part of PROHOR isn't switched on yet. Nothing was changed.", bn: "প্রহরের এই অংশ এখনও চালু হয়নি। কিছু বদলায়নি।" },
  "already-done": { en: "This task has already changed. The list has been refreshed.", bn: "এই কাজটি আগেই বদলেছে। তালিকা নতুন করে আনা হয়েছে।" },
  "invalid-input": { en: "Check the task type and keep the note under 300 characters.", bn: "কাজের ধরন দেখুন এবং নোট ৩০০ অক্ষরের মধ্যে রাখুন।" },
  "session-required": { en: "Please sign in again.", bn: "আবার সাইন ইন করুন।" },
};
/** Short lane line (prototype "Rina · not seen yet"). */
const laneWords: Record<SupportTask["status"], Words> = {
  assigned: { en: "not seen yet ·", bn: "এখনও দেখেননি ·" }, acknowledged: { en: "seen ·", bn: "দেখেছেন ·" },
  completed: { en: "done ·", bn: "সম্পন্ন ·" }, cancelled: { en: "cancelled ·", bn: "বাতিল ·" },
};
const LANE_COUNT = 2;
const fallbackError: Words = { en: "Could not reach PROHOR. Nothing was changed.", bn: "প্রহরে পৌঁছানো গেল না। কিছু বদলায়নি।" };

/** Practical support tasks. Mother asks and cancels; supporter marks seen and done. The server enforces all of it. */
/** `connections` comes from the caller when it already has them (Account); otherwise they are read once from /auth/account (Bondhon). */
export function SupportTasksPanel({ role, connections: given, openRequest = 0 }: { role: "mother" | "supporter"; connections?: SupporterConnection[]; openRequest?: number }) {
  const [fetched, setFetched] = useState<SupporterConnection[]>([]);
  const [connectionsState, setConnectionsState] = useState<"loading" | "ready" | "error">("loading");
  const connections = given ?? fetched;
  useEffect(() => {
    if (given) return;
    let live = true;
    fetch("/auth/account", { cache: "no-store", credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then((body: { connections?: unknown } | null) => {
      const parsed = supporterConnectionSchema.array().safeParse(body?.connections);
      if (!live) return;
      if (parsed.success) { setFetched(parsed.data); setConnectionsState("ready"); }
      else setConnectionsState("error");
    }).catch(() => { if (live) setConnectionsState("error"); });
    return () => { live = false; };
  }, [given]);
  const { t, language } = useLanguage();
  const id = useId();
  const [tasks, setTasks] = useState<SupportTask[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const movedTask = useRef<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: Words } | null>(null);
  const eligible = connections.filter(c => c.status === "active" && c.scopes.includes("care_coordination"));
  const [connectionId, setConnectionId] = useState("");
  const [kind, setKind] = useState<(typeof supportTaskKinds)[number]>("transport");
  const [note, setNote] = useState("");
  const [noteVisible, setNoteVisible] = useState(true);
  const [moving, setMoving] = useState<Record<string, string>>({});
  const [allTasks, setAllTasks] = useState(false);
  const firstName = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");
  const chosen = eligible.find(c => c.id === connectionId) ?? eligible[0];
  const chosenConnection = chosen?.id ?? "";
  const when = new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const nameOf = (connection: string) => { const c = connections.find(item => item.id === connection); return c ? (role === "mother" ? c.supporterName : c.motherName) : ""; };

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/support-tasks", { cache: "no-store", credentials: "same-origin" });
      const body: unknown = await response.json();
      const parsed = response.ok && body && typeof body === "object" ? supportTaskListSchema.safeParse((body as { tasks?: unknown }).tasks) : null;
      if (parsed?.success) { setTasks(parsed.data); setLoadFailed(false); } else setLoadFailed(true);
    } catch { setLoadFailed(true); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(load, 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => {
    if (!movedTask.current) return;
    document.getElementById(`${id}-task-${movedTask.current}`)?.focus();
    movedTask.current = null;
  }, [id, tasks]);

  async function send(payload: Record<string, unknown>, done: Words) {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true); setMessage(null);
    let saved = false;
    try {
      const response = await fetch("/api/support-tasks", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json().catch(() => ({})) as { code?: string };
      if (response.ok) {
        saved = true;
        if (role === "supporter" && typeof payload.taskId === "string") movedTask.current = payload.taskId;
        setMessage({ tone: "ok", text: done });
        if (payload.action === "assign") setNote("");
      }
      else setMessage({ tone: "error", text: errorWords[body.code ?? ""] ?? fallbackError });
    } catch { setMessage({ tone: "error", text: { en: "The result could not be confirmed. Check the refreshed task list before trying again.", bn: "ফল নিশ্চিত হয়নি। আবার চেষ্টা করার আগে নতুন করে আনা কাজের তালিকা দেখুন।" } }); }
    await load();
    setBusy(false);
    sending.current = false;
    return saved;
  }

  const visible = (tasks ?? []).filter(task => role === "mother" ? task.mine : !task.mine);
  const [asking, setAsking] = useState(false);
  const [dismissedRequest, setDismissedRequest] = useState(0);
  const askOpen = asking || openRequest > dismissedRequest;
  function closeAsk() { if (!sending.current) { setAsking(false); setDismissedRequest(openRequest); } }
  const lanes: Array<[Words, SupportTask["status"][], string]> = [
    [{ en: "Asked", bn: "বলা হয়েছে" }, ["assigned"], styles.laneAsked],
    [{ en: "Seen", bn: "দেখেছেন" }, ["acknowledged"], styles.laneSeen],
    [{ en: "Done", bn: "সম্পন্ন" }, ["completed", "cancelled"], styles.laneDone],
  ];
  const motherActions = (task: SupportTask) => ["assigned", "acknowledged"].includes(task.status) && <div className={styles.taskActions}>
    <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy} onClick={() => void send({ action: "cancel", taskId: task.id }, { en: "Task cancelled.", bn: "কাজটি বাতিল হয়েছে।" })}>{t({ en: "Cancel task", bn: "কাজ বাতিল" })}</button>
    {eligible.some(c => c.id !== task.connectionId) && <span className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">{t({ en: "Move to", bn: "অন্যজনকে দিন" })}
        <select className="pro-input min-h-11" value={moving[task.id] ?? ""} onChange={e => setMoving(m => ({ ...m, [task.id]: e.target.value }))}>
          <option value="">{t({ en: "Choose a supporter", bn: "সহায়ক বাছুন" })}</option>
          {eligible.filter(c => c.id !== task.connectionId).map(c => <option key={c.id} value={c.id}>{c.supporterName}</option>)}</select></label>
      <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy || !moving[task.id]} onClick={() => void send({ action: "reassign", taskId: task.id, connectionId: moving[task.id] }, { en: "Task moved. It shows as not yet seen until the new supporter opens it.", bn: "কাজটি সরানো হয়েছে। নতুন সহায়ক না খোলা পর্যন্ত 'এখনও দেখেননি' দেখাবে।" })}>{t({ en: "Move task", bn: "কাজ সরান" })}</button></span>}
  </div>;
  return (
    <section aria-labelledby={`${id}-title`} className={`${styles.familySection} ${role === "supporter" ? "jr-role-prototype" : ""}`} lang={language}>
      {role === "supporter" && tasks !== null && <SupporterHeader tasks={visible} connections={eligible} />}
      <header className={styles.familyHead}>
        <h2 id={`${id}-title`}>{t(role === "mother" ? { en: "Help from family", bn: "পরিবারের সাহায্য" } : { en: "Her requests", bn: "তাঁর অনুরোধ" })}</h2>
        {role === "mother" && eligible.length > 0 && <button type="button" className={styles.textLink} onClick={() => setAsking(true)}>{t({ en: "Ask for help", bn: "সাহায্য চান" })}</button>}
        {role === "supporter" && <span className={styles.meta}>{t({ en: "Newest first", bn: "নতুনগুলো আগে" })}</span>}
      </header>
      <p className={styles.meta}>{t(role === "mother"
        ? { en: "Helpers only see the task and your note. Never records, diary or location.", bn: "সহায়ক শুধু কাজ আর আপনার নোট দেখেন। রেকর্ড, ডায়েরি বা অবস্থান কখনও নয়।" }
        : { en: "Tasks a mother asked of you. You see them only while she keeps your connection active.", bn: "একজন মা আপনাকে যে কাজগুলো দিয়েছেন। সংযোগ সক্রিয় থাকলেই শুধু দেখতে পাবেন।" })}</p>

      {role === "mother" && eligible.length === 0 && <p className={styles.notice}>{t({ en: "Add your husband, mother or sister as a helper. They can take tasks like a ride or the hospital bag. They never see health records.", bn: "স্বামী, মা বা বোনকে সহায়ক হিসেবে যোগ করুন। তাঁরা যাতায়াত বা হাসপাতালের ব্যাগের মতো কাজ নিতে পারেন। স্বাস্থ্য রেকর্ড কখনও দেখেন না।" })}</p>}

      {role === "mother" && <AppDialog bare open={askOpen} onClose={closeAsk} className={`${styles.confirmDialog} ${styles.askDialog}`} labelledBy={`${id}-ask`}>
        <form className={styles.askForm} onSubmit={event => { event.preventDefault(); if (!chosenConnection) return; void send({ action: "assign", connectionId: chosenConnection, kind, note: note.trim() || undefined, noteVisible }, { en: "Task saved. Your supporter will see it when they open PROHOR; no message was sent.", bn: "কাজটি রাখা হয়েছে। সহায়ক প্রহর খুললে দেখবেন; কোনো বার্তা পাঠানো হয়নি।" }).then(saved => { if (saved) closeAsk(); }); }}>
          <div className={styles.dialogHead}>
            <span className={styles.dialogIcon} aria-hidden="true"><Hand size={22} /></span>
            <div><h2 id={`${id}-ask`}>{t({ en: "Ask family for a hand", bn: "পরিবারের কাছে সাহায্য চান" })}</h2>
              <p className={styles.meta}>{t({ en: `${chosen?.supporterName ?? "Your helper"} sees only the task and your note.`, bn: `${chosen?.supporterName ?? "আপনার সহায়ক"} শুধু কাজ আর আপনার নোট দেখবেন।` })}</p></div>
            <button type="button" className={styles.closeX} disabled={busy} aria-label={t({ en: "Close", bn: "বন্ধ করুন" })} onClick={closeAsk}><X size={20} aria-hidden="true" /></button>
          </div>
          {!given && connectionsState === "loading" && <p role="status">{t({ en: "Loading your helpers…", bn: "আপনার সহায়কদের আনা হচ্ছে…" })}</p>}
          {!given && connectionsState === "error" && <p role="alert">{t({ en: "Your helpers could not be loaded. Close this window and refresh to try again.", bn: "সহায়কদের আনা যায়নি। আবার চেষ্টা করতে এই অংশ বন্ধ করে পাতা নতুন করে আনুন।" })}</p>}
          {(given || connectionsState === "ready") && eligible.length === 0 && <p className={styles.notice}>{t({ en: "No active helper is available yet.", bn: "এখনও কোনো সক্রিয় সহায়ক নেই।" })} <Link href="/app/account#supporters" className={styles.textLink}>{t({ en: "Invite a helper", bn: "সহায়ক আমন্ত্রণ করুন" })}</Link></p>}
          <fieldset className={styles.choices} disabled={busy}><legend className={styles.legend}>{t({ en: "Who?", bn: "কে?" })}</legend>
            <div className={styles.pillRow}>{eligible.map(c => <label key={c.id} className={styles.pill}><input type="radio" name={`${id}-who`} checked={chosenConnection === c.id} onChange={() => setConnectionId(c.id)} />{c.supporterName}</label>)}</div></fieldset>
          <fieldset className={styles.choices} disabled={busy}><legend className={styles.legend}>{t({ en: "What do you need?", bn: "কী দরকার?" })}</legend>
            {supportTaskKinds.map(k => { const Icon = kindIcons[k]; return <label key={k} className={styles.optRow}>
              <input type="radio" name={`${id}-kind`} checked={kind === k} onChange={() => setKind(k)} />
              <span className={styles.optIcon} aria-hidden="true"><Icon size={20} /></span><span>{t(kindWords[k])}</span></label>; })}</fieldset>
          <label className={styles.field}><span>{t({ en: "Note (optional)", bn: "নোট (ঐচ্ছিক)" })}</span>
            <textarea className="pro-input min-h-20" disabled={busy} maxLength={300} value={note} onChange={e => setNote(e.target.value)} placeholder={t({ en: "For example: please call me the night before.", bn: "যেমন: আগের রাতে আমাকে ফোন করবেন।" })} /></label>
          <label className={styles.check}><input type="checkbox" disabled={busy} checked={noteVisible} onChange={e => setNoteVisible(e.target.checked)} />
            <span>{t({ en: `Show this note to ${chosen?.supporterName ?? "my helper"}`, bn: `এই নোট ${chosen?.supporterName ?? "আমার সহায়ক"} দেখবেন` })}</span></label>
          {message?.tone === "error" && <p role="alert" className={styles.error}>{t(message.text)}</p>}
          <div className={styles.dialogFoot}>
            <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={closeAsk}>{t({ en: "Cancel", bn: "বাতিল" })}</button>
            <button type="submit" className="pro-btn pro-btn-primary" disabled={busy || !chosenConnection}>{t(busy ? { en: "Saving…", bn: "রাখা হচ্ছে…" } : { en: `Ask ${chosen?.supporterName ?? "for this help"}`, bn: `${chosen?.supporterName ?? "সহায়ক"}কে বলুন` })}</button>
          </div>
        </form>
      </AppDialog>}

      <p role="status" aria-live="polite" className={message?.tone === "error" ? styles.error : styles.meta}>{message ? t(message.text) : ""}</p>
      {tasks === null && !loadFailed && <p className={styles.meta}>{t({ en: "Loading tasks…", bn: "কাজগুলো আনা হচ্ছে…" })}</p>}
      {loadFailed && <p className={styles.error}>{t({ en: "Tasks could not be loaded. Nothing was changed.", bn: "কাজগুলো আনা গেল না। কিছু বদলায়নি।" })} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা" })}</button></p>}
      {tasks !== null && visible.length === 0 && (role === "supporter" || eligible.length > 0) && <p className={styles.meta}>{t({ en: "No tasks yet.", bn: "এখনও কোনো কাজ নেই।" })}</p>}
      {role === "mother" && tasks !== null && visible.length === 0 && eligible.length === 0 && <p className={styles.meta}>{t({ en: "Add your husband, mother or sister as a helper. They can take tasks like a ride or the hospital bag. They never see health records.", bn: "স্বামী, মা বা বোনকে সহায়ক হিসেবে যোগ করুন। তাঁরা যাতায়াত বা হাসপাতালের ব্যাগের মতো কাজ নিতে পারেন। তাঁরা কখনও স্বাস্থ্য রেকর্ড দেখেন না।" })}</p>}

      {role === "mother" && visible.length > 0 && <div className={styles.lanes}>{lanes.map(([label, states, tone]) => <div key={label.en} className={`${styles.lane} ${tone}`}>
        <h3>{t(label)}</h3>
        {visible.filter(task => states.includes(task.status)).slice(0, allTasks ? undefined : LANE_COUNT).map(task => <div key={task.id} className={styles.laneTask} data-state={task.status}>
          {t(kindWords[task.kind])}
          <small>{firstName(nameOf(task.connectionId))}{nameOf(task.connectionId) ? " · " : ""}{t(laneWords[task.status])} {when.format(new Date(task.status === "completed" && task.completedAt ? task.completedAt : task.createdAt))}
            {!task.connectionActive && ` · ${t({ en: "supporter no longer has access", bn: "সহায়কের আর অনুমতি নেই" })}`}</small>
          {(task.note || ["assigned", "acknowledged"].includes(task.status)) && <details className={styles.laneMore}>
            <summary>{t(task.note ? { en: "Note and changes", bn: "নোট ও পরিবর্তন" } : { en: "Change", bn: "বদলান" })}</summary>
            {task.note && <p className={styles.laneNote}>{task.note}{task.noteVisible === false && <span className={styles.meta}> · {t({ en: "only you see this note", bn: "এই নোট শুধু আপনি দেখেন" })}</span>}</p>}
            {motherActions(task)}
          </details>}
        </div>)}
      </div>)}</div>}
      {role === "mother" && lanes.some(([, states]) => visible.filter(task => states.includes(task.status)).length > LANE_COUNT) &&
        <button type="button" className={styles.textLink} aria-expanded={allTasks} onClick={() => setAllTasks(value => !value)}>
          {t(allTasks ? { en: "Show fewer tasks", bn: "কম কাজ দেখান" } : { en: `Show all tasks (${visible.length})`, bn: `সব কাজ দেখান (${visible.length.toLocaleString("bn-BD")})` })}</button>}
      {role === "mother" && <Link href="/app/account#supporters" className={styles.textLink}>{t(visible.length === 0 && eligible.length === 0 ? { en: "Invite a helper", bn: "সহায়ক আমন্ত্রণ করুন" } : { en: "Invite or remove a helper", bn: "সহায়ক যোগ করুন বা সরান" })}</Link>}

      {role === "supporter" && visible.length > 0 && <div className={styles.supporterLayout}><div className={styles.supporterBoard}>
        {lanes.map(([label, states, tone]) => {
          const items = visible.filter(task => states.includes(task.status));
          const heading = items.some(task => task.status === "cancelled") ? t({ en: "Done or cancelled", bn: "সম্পন্ন বা বাতিল" }) : t(label);
          return <section key={label.en} className={`${styles.lane} ${tone}`} aria-label={heading}>
            <h3>{heading} · {items.length.toLocaleString(language === "bn" ? "bn-BD" : "en-GB")}</h3>
            <ul className={styles.helperTasks}>
        {items.map(task => <li key={task.id} id={`${id}-task-${task.id}`} tabIndex={-1} className={styles.supporterCard} data-state={task.status}>
          <div className={styles.helperTaskBody}>
            <div className={styles.helperTaskTop}><h3>{t(kindWords[task.kind])}</h3><span className={`${styles.chip} ${task.status === "assigned" ? styles.chipAccent : ""}`}>{t(statusWords[task.status])}</span></div>
            <p className={styles.meta}><Clock size={16} aria-hidden="true" /> {nameOf(task.connectionId)} · {t({ en: "Asked", bn: "বলা হয়েছে" })} {when.format(new Date(task.createdAt))}</p>
            {task.noteVisible === false ? <p className={styles.meta}><Lock size={16} aria-hidden="true" /> {t({ en: "The mother kept this note private.", bn: "মা এই কাজের নোট দেখাননি।" })}</p>
              : task.note && <p className={styles.quote}>“{task.note}”</p>}
            {["assigned", "acknowledged"].includes(task.status) && <div className={styles.taskActions}>
              {task.status === "assigned" && <button type="button" className="pro-btn pro-btn-primary min-h-11" disabled={busy} onClick={() => void send({ action: "acknowledge", taskId: task.id }, { en: "Marked as seen.", bn: "দেখেছেন বলে চিহ্নিত।" })}>{t({ en: "I have seen it", bn: "দেখেছি" })}</button>}
              <button type="button" className={`pro-btn ${task.status === "assigned" ? "pro-btn-secondary" : "pro-btn-primary"} min-h-11`} disabled={busy} onClick={() => void send({ action: "complete", taskId: task.id }, { en: "Marked as done.", bn: "সম্পন্ন বলে চিহ্নিত।" })}><Check size={18} aria-hidden="true" /> {t({ en: "Mark as done", bn: "সম্পন্ন করেছি" })}</button>
            </div>}
          </div>
        </li>)}
            </ul>
          </section>;
        })}
      </div>
      <aside className={styles.dtAside} aria-label={t({ en: "Supporter summary", bn: "সহায়তাকারীর সারাংশ" })}>
        <h3>{t({ en: "Your next tasks", bn: "আপনার পরের কাজ" })}</h3>
        <ol className={styles.supporterNext}>{visible.filter(task => task.status === "assigned" || task.status === "acknowledged").slice(0, 3).map((task, index) => <li key={task.id}>
          <span aria-hidden="true">{(index + 1).toLocaleString(language === "bn" ? "bn-BD" : "en-GB")}</span><div>
          <a className={styles.textLink} href={`#${id}-task-${task.id}`}>{t(kindWords[task.kind])}</a>
          <p className={styles.meta}>{t(statusWords[task.status])}</p>
        </div></li>)}</ol>
        {eligible.length > 0 && <dl>
          {eligible.map(connection => <div key={connection.id}><dt>{connection.motherName}</dt>
            <dd>{t({ en: "Access ends", bn: "অনুমতি শেষ" })} <time dateTime={connection.expiresAt}>{when.format(new Date(connection.expiresAt))}</time></dd></div>)}
        </dl>}
        <p className={styles.meta}><Lock size={16} aria-hidden="true" /> {t({ en: "Only these tasks and her notes are shared with you.", bn: "শুধু এই কাজ আর তাঁর নোট আপনার সঙ্গে শেয়ার করা হয়।" })}</p>
      </aside></div>}
    </section>
  );
}

function SupporterHeader({ tasks, connections }: { tasks: SupportTask[]; connections: SupporterConnection[] }) {
  const { t, language } = useLanguage();
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Dhaka" });
  const newest = tasks.filter(task => task.status === "assigned" && task.connectionActive).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return <header className={styles.supporterHeader}>
    <p className={styles.eyebrow}>{t({ en: "Supporter · Bondhon", bn: "Supporter · সহায়তাকারী" })}</p>
    <h2>{t({ en: "Your tasks", bn: "আপনার দায়িত্বের কাজ" })}</h2>
    <p>{t({ en: "See the tasks and notes the mother chose to share with you.", bn: "মা যে কাজ ও নোট আপনাকে দেখাতে বেছে নিয়েছেন, শুধু সেগুলো এখানে।" })}</p>
    {connections.length > 0 && <div className={styles.supporterMeta}>{connections.map(connection =>
      <p key={connection.id}><strong>{connection.motherName}</strong> · {t({ en: "Access ends", bn: "অনুমতি শেষ" })} <time dateTime={connection.expiresAt}>{date.format(new Date(connection.expiresAt))}</time></p>
    )}</div>}
    {newest && <p className={styles.supporterNotice}>
      <strong>{t({ en: "New task", bn: "নতুন কাজ" })}:</strong> {t(kindWords[newest.kind])} · <time dateTime={newest.createdAt}>{date.format(new Date(newest.createdAt))}</time>
    </p>}
  </header>;
}
