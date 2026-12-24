"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import Link from "next/link";
import { AppDialog } from "@/components/ui/AppDialog";
import { CalendarDays, Car, Check, ClipboardList, Clock, Hand, House, Lock, ShoppingBag, X, type LucideIcon } from "lucide-react";
import styles from "./bondhon.module.css";
import { supporterConnectionSchema, type SupporterConnection } from "@/lib/contracts/account";
import { digits, formatWhen } from "./bondhon-view";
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
const supporterStatusWords: Record<SupportTask["status"], Words> = {
  assigned: { en: "New for you · not seen yet", bn: "আপনার জন্য নতুন · এখনও দেখেননি" },
  acknowledged: { en: "You have seen it", bn: "আপনি দেখেছেন" },
  completed: { en: "You marked it done", bn: "আপনি সম্পন্ন বলেছেন" },
  cancelled: { en: "Cancelled by the mother", bn: "মা বাতিল করেছেন" },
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
  const connectionsSeq = useRef(0);
  // A failed connections read must never look like "no helpers / no mothers":
  // it surfaces as an honest error with retry (banner below, and in the ask
  // dialog), and a hung read times out instead of loading forever.
  const loadConnections = useCallback(async () => {
    const seq = ++connectionsSeq.current;
    setConnectionsState("loading");
    try {
      const response = await fetch("/auth/account", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(20_000) });
      const body: { connections?: unknown } | null = response.ok ? await response.json() : null;
      if (seq !== connectionsSeq.current) return;
      const parsed = supporterConnectionSchema.array().safeParse(body?.connections);
      if (parsed.success) { setFetched(parsed.data); setConnectionsState("ready"); }
      else setConnectionsState("error");
    } catch {
      if (seq === connectionsSeq.current) setConnectionsState("error");
    }
  }, []);
  useEffect(() => {
    if (given) return;
    const timer = window.setTimeout(() => void loadConnections(), 0);
    return () => { window.clearTimeout(timer); };
  }, [given, loadConnections]);
  const { t, language } = useLanguage();
  const id = useId();
  const [tasks, setTasks] = useState<SupportTask[] | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => { window.setTimeout(() => setNow(Date.now()), 0); const timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const movedTask = useRef<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: Words } | null>(null);
  const eligible = connections.filter(c => c.status === "active" && c.scopes.includes("care_coordination"));
  const [connectionId, setConnectionId] = useState("");
  const [kind, setKind] = useState<(typeof supportTaskKinds)[number] | "">("");
  const [note, setNote] = useState("");
  const [noteVisible, setNoteVisible] = useState(false);
  const [dueAt, setDueAt] = useState("");
  const [priority, setPriority] = useState<"normal" | "urgent">("normal");
  const [editing, setEditing] = useState<SupportTask | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<SupportTask | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SupportTask | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [cutNote, setCutNote] = useState("");
  const clientKey = useRef<string | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  // The confirm box sits above the lanes; opening it from a task below the
  // fold left it off-screen. Bring it to her and move focus to it.
  useEffect(() => {
    if (!confirmCancel && !confirmDelete) return;
    confirmRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    confirmRef.current?.focus({ preventScroll: true });
  }, [confirmCancel, confirmDelete]);
  const [moving, setMoving] = useState<Record<string, string>>({});
  const [allTasks, setAllTasks] = useState(false);
  const firstName = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");
  const chosen = eligible.find(c => c.id === connectionId) ?? (eligible.length === 1 ? eligible[0] : undefined);
  const chosenConnection = chosen?.id ?? "";
  const when = new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const nameOf = (connection: string) => { const c = connections.find(item => item.id === connection); return c ? (role === "mother" ? c.supporterName : c.motherName) : ""; };

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    // Clearing the failure up front makes a retry visibly load again instead
    // of leaving the old error sitting there; an already-loaded list stays.
    setLoadFailed(false);
    try {
      const response = await fetch("/api/support-tasks", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(20_000) });
      const body: unknown = await response.json();
      if (seq !== loadSeq.current) return;
      const parsed = response.ok && body && typeof body === "object" ? supportTaskListSchema.safeParse((body as { tasks?: unknown }).tasks) : null;
      if (seq !== loadSeq.current) return;
      if (parsed?.success) { setTasks(parsed.data); setLoadFailed(false); } else setLoadFailed(true);
    } catch { if (seq === loadSeq.current) setLoadFailed(true); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    const poll = window.setInterval(() => { if (!document.hidden && !sending.current) void load(); }, 30_000);
    const vis = () => { if (!document.hidden && !sending.current) void load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearTimeout(timer); window.clearInterval(poll); document.removeEventListener("visibilitychange", vis); };
  }, [load]);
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
      const response = await fetch("/api/support-tasks", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000) });
      const body = await response.json().catch(() => ({})) as { code?: string };
      if (response.ok) {
        saved = true;
        if (payload.action === "assign") clientKey.current = null;
        if (role === "supporter" && typeof payload.taskId === "string") movedTask.current = payload.taskId;
        setMessage({ tone: "ok", text: done });
        if (payload.action === "assign") setNote("");
        // Update the card now; refetch reconciles in the background so
        // buttons never stay disabled/stale waiting on a slow reload.
        const nextStatus: Record<string, SupportTask["status"]> = { acknowledge: "acknowledged", complete: "completed", cancel: "cancelled", restore: "assigned" };
        if (typeof payload.taskId === "string") {
          const taskId = payload.taskId, nowIso = new Date().toISOString();
          setTasks(previous => previous ? (payload.action === "delete"
            ? previous.filter(task => task.id !== taskId)
            : previous.map(task => task.id !== taskId ? task : { ...task,
                ...(nextStatus[String(payload.action)] ? { status: nextStatus[String(payload.action)] } : {}),
                ...(payload.action === "acknowledge" ? { acknowledgedAt: nowIso } : {}),
                ...(payload.action === "complete" ? { completedAt: nowIso } : {}),
                ...(payload.action === "cancel" ? { cancelledAt: nowIso } : {}),
                ...(payload.action === "restore" ? { cancelledAt: null, acknowledgedAt: null, completedAt: null, archivedAt: null } : {}),
                ...(payload.action === "archive" ? { archivedAt: nowIso } : {}),
                ...(payload.action === "reassign" ? { connectionId: String(payload.connectionId), status: "assigned" as const, acknowledgedAt: null } : {}),
                ...(payload.action === "edit" ? { kind: payload.kind as SupportTask["kind"], note: (payload.note as string) || null,
                  noteVisible: payload.noteVisible !== false, dueAt: (payload.dueAt as string) || null,
                  priority: payload.priority === "urgent" ? "urgent" as const : "normal" as const } : {}),
              })) : previous);
        }
        if (payload.action === "assign" || payload.action === "edit") { setAsking(false); setDismissedRequest(openRequest); setEditing(null); }
      }
      else setMessage({ tone: "error", text: errorWords[body.code ?? ""] ?? fallbackError });
    } catch { setMessage({ tone: "error", text: { en: "The result could not be confirmed. Check the refreshed task list before trying again.", bn: "ফল নিশ্চিত হয়নি। আবার চেষ্টা করার আগে নতুন করে আনা কাজের তালিকা দেখুন।" } }); }
    setBusy(false);
    void load(); // background reconcile
    window.requestAnimationFrame(() => messageRef.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }));
    sending.current = false;
    return saved;
  }

  const visible = (tasks ?? []).filter(task => role === "mother" ? task.mine : !task.mine && !task.archivedAt)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const [asking, setAsking] = useState(false);
  const [dismissedRequest, setDismissedRequest] = useState(0);
  const askOpen = asking || openRequest > dismissedRequest;
  // Fresh form every open: a previous create/edit must never prefill the
  // next ask (note, type or the note-visible consent tick).
  function resetAskForm() { setKind(""); setNote(""); setNoteVisible(false); setDueAt(""); setPriority("normal"); setCutNote(""); }
  function closeAsk() { if (!sending.current) { setAsking(false); setDismissedRequest(openRequest); setEditing(null); resetAskForm(); } }
  const lanes: Array<[Words, SupportTask["status"][], string]> = [
    [{ en: "Asked", bn: "বলা হয়েছে" }, ["assigned"], styles.laneAsked],
    [{ en: "Seen", bn: "দেখেছেন" }, ["acknowledged"], styles.laneSeen],
    [{ en: "Done", bn: "সম্পন্ন" }, ["completed"], styles.laneDone],
    [{ en: "Cancelled", bn: "বাতিল" }, ["cancelled"], styles.laneCancelled],
  ];
  const motherActions = (task: SupportTask) => <div className={styles.taskActions}>
    {["assigned", "acknowledged"].includes(task.status) && <>
    <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy} onClick={() => {
      setEditing(task); setKind(task.kind); setNote(task.note ?? ""); setNoteVisible(task.noteVisible === true);
      setDueAt(task.dueAt ? new Date(Date.parse(task.dueAt) - new Date(task.dueAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""); setPriority(task.priority === "urgent" ? "urgent" : "normal");
      setAsking(true);
    }}>{t({ en: "Edit task", bn: "কাজ বদলান" })}</button>
    <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy} onClick={() => setConfirmCancel(task)}>{t({ en: "Cancel task", bn: "কাজ বাতিল" })}</button></>}
    {task.status === "cancelled" && <>
      <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy}
        onClick={() => void send({ action: "restore", taskId: task.id }, { en: "Task restored — it is asked again.", bn: "কাজটি ফিরিয়ে আনা হয়েছে — আবার বলা হয়েছে।" })}>{t({ en: "Undo cancel", bn: "বাতিল ফেরান" })}</button>
      <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy}
        onClick={() => void send({ action: "archive", taskId: task.id }, { en: "Task archived out of the list.", bn: "কাজটি তালিকা থেকে সরিয়ে রাখা হয়েছে।" })}>{t({ en: "Archive", bn: "সরিয়ে রাখুন" })}</button>
      <button type="button" className={`pro-btn pro-btn-secondary min-h-11 ${styles.danger}`} disabled={busy}
        onClick={() => setConfirmDelete(task)}>{t({ en: "Delete for good", bn: "একেবারে মুছুন" })}</button>
    </>}
    {task.status === "completed" && <>
      {!task.archivedAt && <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy}
        onClick={() => void send({ action: "archive", taskId: task.id }, { en: "Task archived out of the list.", bn: "কাজটি তালিকা থেকে সরিয়ে রাখা হয়েছে।" })}>{t({ en: "Archive", bn: "সরিয়ে রাখুন" })}</button>}
      <button type="button" className={`pro-btn pro-btn-secondary min-h-11 ${styles.danger}`} disabled={busy}
        onClick={() => setConfirmDelete(task)}>{t({ en: "Delete for good", bn: "একেবারে মুছুন" })}</button>
    </>}
    {["assigned", "acknowledged"].includes(task.status) && eligible.some(c => c.id !== task.connectionId) && <span className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">{t({ en: "Move to", bn: "অন্যজনকে দিন" })}
        <select className="pro-input min-h-11" value={moving[task.id] ?? ""} onChange={e => setMoving(m => ({ ...m, [task.id]: e.target.value }))}>
          <option value="">{t({ en: "Choose a supporter", bn: "সহায়ক বাছুন" })}</option>
          {eligible.filter(c => c.id !== task.connectionId).map(c => <option key={c.id} value={c.id}>{c.supporterName}</option>)}</select></label>
      <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy || !moving[task.id]} onClick={() => void send({ action: "reassign", taskId: task.id, connectionId: moving[task.id] }, { en: "Task moved. It shows as not yet seen until the new supporter opens it.", bn: "কাজটি সরানো হয়েছে। নতুন সহায়ক না খোলা পর্যন্ত 'এখনও দেখেননি' দেখাবে।" })}>{t({ en: "Move task", bn: "কাজ সরান" })}</button></span>}
  </div>;
  return (
    <section aria-labelledby={`${id}-title`} className={`${styles.familySection} ${role === "supporter" ? "jr-role-prototype" : ""}`} lang={language}>
      {role === "supporter" && tasks !== null && <SupporterHeader tasks={visible} connections={eligible} now={now} />}
      <header className={styles.familyHead}>
        <h2 id={`${id}-title`}>{t(role === "mother" ? { en: "Help from family", bn: "পরিবারের সাহায্য" } : { en: "Her requests", bn: "তাঁর অনুরোধ" })}</h2>
        {role === "mother" && eligible.length > 0 && <button type="button" className={styles.textLink} onClick={() => { setEditing(null); resetAskForm(); setAsking(true); }}>{t({ en: "Ask for help", bn: "সাহায্য চান" })}</button>}
        {role === "supporter" && <span className={styles.meta}>{t({ en: "Newest first", bn: "নতুনগুলো আগে" })}</span>}
      </header>
      <p className={styles.meta}>{t(role === "mother"
        ? { en: "Helpers only see the task and your note. Never records, diary or location.", bn: "সহায়ক শুধু কাজ আর আপনার নোট দেখেন। রেকর্ড, ডায়েরি বা অবস্থান কখনও নয়।" }
        : { en: "Tasks a mother asked of you. You see them only while she keeps your connection active.", bn: "একজন মা আপনাকে যে কাজগুলো দিয়েছেন। সংযোগ সক্রিয় থাকলেই শুধু দেখতে পাবেন।" })}</p>

      {!given && connectionsState === "error" && <p className={styles.error} role="alert">{t(role === "mother"
        ? { en: "Your helpers could not be loaded, so this list may be incomplete. Nothing was changed.", bn: "আপনার সহায়কদের আনা গেল না, তাই এই তালিকা অসম্পূর্ণ হতে পারে। কিছু বদলায়নি।" }
        : { en: "The mothers you support could not be loaded, so names may be missing below. Nothing was changed.", bn: "আপনি যাঁদের সহায়তা করছেন তাঁদের আনা গেল না, তাই নিচে নাম নাও থাকতে পারে। কিছু বদলায়নি।" })} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => void loadConnections()}>{t({ en: "Try again", bn: "আবার চেষ্টা" })}</button></p>}
      {!given && connectionsState === "loading" && role === "supporter" && <p className={styles.meta} role="status">{t({ en: "Loading the mothers you support…", bn: "আপনি যাঁদের সহায়তা করছেন তাঁদের আনা হচ্ছে…" })}</p>}

      {role === "mother" && eligible.length === 0 && (given || connectionsState === "ready") && <p className={styles.notice}>{t({ en: "Add your husband, mother or sister as a helper. They can take tasks like a ride or the hospital bag. They never see health records.", bn: "স্বামী, মা বা বোনকে সহায়ক হিসেবে যোগ করুন। তাঁরা যাতায়াত বা হাসপাতালের ব্যাগের মতো কাজ নিতে পারেন। স্বাস্থ্য রেকর্ড কখনও দেখেন না।" })}</p>}

      {role === "mother" && <AppDialog bare open={askOpen} onClose={closeAsk} className={`${styles.confirmDialog} ${styles.askDialog}`} labelledBy={`${id}-ask`}>
        <form className={styles.askForm} onSubmit={event => { event.preventDefault(); if (!kind) return;
          const due = dueAt ? new Date(dueAt).toISOString() : undefined;
          if (editing) {
            void send({ action: "edit", taskId: editing.id, kind, note: note.trim() || undefined, noteVisible, dueAt: due, priority },
              { en: "Task updated.", bn: "কাজটি বদলানো হয়েছে।" }).then(saved => { if (saved) closeAsk(); });
            return;
          }
          if (!chosenConnection) return;
          clientKey.current ??= crypto.randomUUID();
          void send({ action: "assign", connectionId: chosenConnection, kind, note: note.trim() || undefined, noteVisible,
              clientKey: clientKey.current, dueAt: due, priority: priority === "urgent" ? "urgent" : undefined },
            { en: "Task saved. Your supporter will see it when they open PROHOR; no message was sent.", bn: "কাজটি রাখা হয়েছে। সহায়ক প্রহর খুললে দেখবেন; কোনো বার্তা পাঠানো হয়নি।" })
            .then(saved => { if (saved) { setKind(""); setDueAt(""); setPriority("normal"); setNoteVisible(false); closeAsk(); } }); }}>
          <div className={styles.dialogHead}>
            <span className={styles.dialogIcon} aria-hidden="true"><Hand size={22} /></span>
            <div><h2 id={`${id}-ask`}>{t(editing ? { en: "Edit this task", bn: "এই কাজটি বদলান" } : { en: "Ask family for a hand", bn: "পরিবারের কাছে সাহায্য চান" })}</h2>
              <p className={styles.meta}>{t(noteVisible ? { en: `${chosen?.supporterName ?? "Your helper"} sees the task and your note.`, bn: `${chosen?.supporterName ?? "আপনার সহায়ক"} কাজ আর আপনার নোট দেখবেন।` } : { en: `${chosen?.supporterName ?? "Your helper"} sees only the task. Your note stays private unless you tick below.`, bn: `${chosen?.supporterName ?? "আপনার সহায়ক"} শুধু কাজ দেখবেন। নিচে টিক না দিলে নোট ব্যক্তিগত থাকবে।` })}</p></div>
            <button type="button" className={styles.closeX} disabled={busy} aria-label={t({ en: "Close", bn: "বন্ধ করুন" })} onClick={closeAsk}><X size={20} aria-hidden="true" /></button>
          </div>
          {!given && connectionsState === "loading" && <p role="status">{t({ en: "Loading your helpers…", bn: "আপনার সহায়কদের আনা হচ্ছে…" })}</p>}
          {!given && connectionsState === "error" && <p role="alert">{t({ en: "Your helpers could not be loaded.", bn: "সহায়কদের আনা যায়নি।" })} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => void loadConnections()}>{t({ en: "Try again", bn: "আবার চেষ্টা" })}</button></p>}
          {(given || connectionsState === "ready") && eligible.length === 0 && <p className={styles.notice}>{t({ en: "No active helper is available yet.", bn: "এখনও কোনো সক্রিয় সহায়ক নেই।" })} <Link href="/app/account#supporters" className={styles.textLink}>{t({ en: "Invite a helper", bn: "সহায়ক আমন্ত্রণ করুন" })}</Link></p>}
          {!editing && <fieldset className={styles.choices} disabled={busy}><legend className={styles.legend}>{t({ en: "Who?", bn: "কে?" })}</legend>
            <div className={styles.pillRow}>{eligible.map(c => <label key={c.id} className={styles.pill}><input type="radio" name={`${id}-who`} checked={chosenConnection === c.id} onChange={() => setConnectionId(c.id)} />{c.supporterName}</label>)}</div></fieldset>}
          <fieldset className={styles.choices} disabled={busy}><legend className={styles.legend}>{t({ en: "What do you need?", bn: "কী দরকার?" })}</legend>
            {supportTaskKinds.map(k => { const Icon = kindIcons[k]; return <label key={k} className={styles.optRow}>
              <input type="radio" name={`${id}-kind`} checked={kind === k} onChange={() => setKind(k)} />
              <span className={styles.optIcon} aria-hidden="true"><Icon size={20} /></span><span>{t(kindWords[k])}</span></label>; })}</fieldset>
          <label className={styles.field}><span>{t({ en: "Note (optional)", bn: "নোট (ঐচ্ছিক)" })} <span className={styles.meta}>{digits(note.length, language)}/{digits(300, language)}</span></span>
            <textarea className="pro-input min-h-20" disabled={busy} maxLength={300} value={note}
              onPaste={e => { if (note.length + e.clipboardData.getData("text").length > 300) setCutNote(t({ en: "That note was longer than 300 characters, so the end was not added.", bn: "নোটটি ৩০০ অক্ষরের বেশি ছিল, তাই শেষের অংশ যোগ হয়নি।" })); }}
              onChange={e => setNote(e.target.value)} placeholder={t({ en: "For example: please call me the night before.", bn: "যেমন: আগের রাতে আমাকে ফোন করবেন।" })} /></label>
          {note.length >= 300 && <p role="status" className={styles.meta}>{t({ en: "Note is full (300 characters).", bn: "নোট ভরে গেছে (৩০০ অক্ষর)।" })}</p>}
          {cutNote && <p role="alert" className={styles.error}>{cutNote}</p>}
          <div className={styles.taskWhen}>
            <label className={styles.field}><span>{t({ en: "When? (optional)", bn: "কখন? (ঐচ্ছিক)" })}</span>
              <input className="pro-input min-h-11" type="datetime-local" disabled={busy} value={dueAt}
                min={new Date(now - new Date(now).getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={e => setDueAt(e.target.value)} /></label>
            <fieldset className={styles.choices} disabled={busy}><legend className={styles.legend}>{t({ en: "How urgent?", bn: "কতটা জরুরি?" })}</legend>
              <div className={styles.pillRow}>
                <label className={styles.pill}><input type="radio" name={`${id}-priority`} checked={priority === "normal"} onChange={() => setPriority("normal")} />{t({ en: "Normal", bn: "সাধারণ" })}</label>
                <label className={styles.pill}><input type="radio" name={`${id}-priority`} checked={priority === "urgent"} onChange={() => setPriority("urgent")} />{t({ en: "Urgent", bn: "জরুরি" })}</label>
              </div></fieldset>
          </div>
          <label className={styles.check}><input type="checkbox" disabled={busy} checked={noteVisible} onChange={e => setNoteVisible(e.target.checked)} />
            <span>{t({ en: `Show this note to ${chosen?.supporterName ?? "my helper"}`, bn: `এই নোট ${chosen?.supporterName ?? "আমার সহায়ক"} দেখবেন` })}</span></label>
          {message?.tone === "error" && <p role="alert" className={styles.error}>{t(message.text)}</p>}
          <div className={styles.dialogFoot}>
            <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={closeAsk}>{t({ en: "Cancel", bn: "বাতিল" })}</button>
            {!busy && (!kind || (!editing && !chosenConnection)) && <span className={styles.meta}>{t(!chosenConnection && !editing ? { en: "Choose a helper first.", bn: "আগে সহায়ক বাছুন।" } : { en: "Choose what you need first.", bn: "আগে কী দরকার তা বাছুন।" })}</span>}
            <button type="submit" className="pro-btn pro-btn-primary" disabled={busy || !kind || (!editing && !chosenConnection)}>{t(busy ? { en: "Saving…", bn: "রাখা হচ্ছে…" } : editing ? { en: "Save changes", bn: "বদল রাখুন" } : { en: `Ask ${chosen?.supporterName ?? "for this help"}`, bn: `${chosen?.supporterName ?? "সহায়ক"}কে বলুন` })}</button>
          </div>
        </form>
      </AppDialog>}

      <p ref={messageRef} role="status" aria-live="polite" className={message?.tone === "error" ? styles.error : styles.meta}>{busy ? t({ en: "Working on it… buttons pause until the server confirms.", bn: "কাজ হচ্ছে… সার্ভার নিশ্চিত না করা পর্যন্ত বোতাম থেমে থাকবে।" }) : message ? t(message.text) : ""}</p>
      {confirmCancel && <div ref={confirmRef} tabIndex={-1} className={styles.closeAsk} role="alertdialog" aria-label={t({ en: "Cancel this task?", bn: "এই কাজ বাতিল করবেন?" })}
        onKeyDown={event => { if (event.key === "Escape") setConfirmCancel(null); }}>
        <p><strong>{t(kindWords[confirmCancel.kind])}</strong> — {t({ en: "your helper will see it as cancelled. You can undo this afterwards.", bn: "সহায়ক এটিকে বাতিল হিসেবে দেখবেন। পরে ফেরাতে পারবেন।" })}</p>
        <div className={styles.actions}>
          <button type="button" className="pro-btn pro-btn-primary" disabled={busy} onClick={() => setConfirmCancel(null)}>{t({ en: "Keep the task", bn: "কাজটি রাখুন" })}</button>
          <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={busy}
            onClick={() => { const task = confirmCancel; setConfirmCancel(null); void send({ action: "cancel", taskId: task.id }, { en: "Task cancelled. You can undo it in the Cancelled list.", bn: "কাজটি বাতিল হয়েছে। বাতিলের তালিকা থেকে ফেরাতে পারবেন।" }); }}>{t({ en: "Yes, cancel it", bn: "হ্যাঁ, বাতিল করুন" })}</button>
        </div>
      </div>}
      {confirmDelete && <div ref={confirmRef} tabIndex={-1} className={styles.closeAsk} role="alertdialog" aria-label={t({ en: "Delete this task for good?", bn: "কাজটি একেবারে মুছবেন?" })}
        onKeyDown={event => { if (event.key === "Escape") setConfirmDelete(null); }}>
        <p><strong>{t(kindWords[confirmDelete.kind])}</strong> — {t({ en: "this cannot be undone.", bn: "এটি আর ফেরানো যাবে না।" })}</p>
        <div className={styles.actions}>
          <button type="button" className="pro-btn pro-btn-primary" disabled={busy} onClick={() => setConfirmDelete(null)}>{t({ en: "Keep it", bn: "রেখে দিন" })}</button>
          <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={busy}
            onClick={() => { const task = confirmDelete; setConfirmDelete(null); void send({ action: "delete", taskId: task.id }, { en: "Task deleted.", bn: "কাজটি মুছে ফেলা হয়েছে।" }); }}>{t({ en: "Yes, delete it", bn: "হ্যাঁ, মুছুন" })}</button>
        </div>
      </div>}
      {tasks === null && !loadFailed && <p className={styles.meta} role="status">{t({ en: "Loading tasks…", bn: "কাজগুলো আনা হচ্ছে…" })}</p>}
      {loadFailed && <p className={styles.error} role="alert">{t({ en: "Tasks could not be loaded. Nothing was changed.", bn: "কাজগুলো আনা গেল না। কিছু বদলায়নি।" })} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা" })}</button></p>}
      {tasks !== null && !loadFailed && visible.length === 0 && (role === "supporter" || eligible.length > 0) && <p className={styles.meta}>{t({ en: "No tasks yet.", bn: "এখনও কোনো কাজ নেই।" })}</p>}

      {role === "mother" && visible.length > 0 && <div className={styles.lanes}>{lanes.map(([label, states, tone]) => <div key={label.en} className={`${styles.lane} ${tone}`}>
        <h3>{t(label)}</h3>
        {!visible.some(task => states.includes(task.status) && (showArchived || !task.archivedAt)) &&
          <p className={styles.laneNote}>{t({ en: "Nothing here yet.", bn: "এখানে এখনও কিছু নেই।" })}</p>}
        {visible.filter(task => states.includes(task.status) && (showArchived || !task.archivedAt)).slice(0, allTasks ? undefined : LANE_COUNT).map(task => <div key={task.id} className={styles.laneTask} data-state={task.status}>
          {t(kindWords[task.kind])}{task.priority === "urgent" && <span className={styles.chip}> {t({ en: "Urgent", bn: "জরুরি" })}</span>}
          <small>{firstName(nameOf(task.connectionId))}{nameOf(task.connectionId) ? " · " : ""}{t(laneWords[task.status])} {formatWhen(task.status === "completed" && task.completedAt ? task.completedAt : task.createdAt, language, Date.now())}
            {task.dueAt && <> · {t({ en: "When:", bn: "কখন:" })} {formatWhen(task.dueAt, language, Date.now())}</>}
            {task.archivedAt && ` · ${t({ en: "archived", bn: "সরিয়ে রাখা" })}`}
            {!task.connectionActive && ` · ${t({ en: "supporter no longer has access", bn: "সহায়কের আর অনুমতি নেই" })}`}</small>
          <details className={styles.laneMore}>
            <summary>{t(task.note ? { en: "Note and changes", bn: "নোট ও পরিবর্তন" } : { en: "Change", bn: "বদলান" })}</summary>
            {task.note && <p className={styles.laneNote}>{task.note}{task.noteVisible === false && <span className={styles.meta}> · {t({ en: "only you see this note", bn: "এই নোট শুধু আপনি দেখেন" })}</span>}</p>}
            <p className={styles.meta}>{t({ en: "Asked", bn: "বলা হয়েছে" })} {formatWhen(task.createdAt, language, Date.now())}
              {task.acknowledgedAt && <> · {t({ en: "Seen", bn: "দেখেছেন" })} {formatWhen(task.acknowledgedAt, language, Date.now())}</>}
              {task.completedAt && <> · {t({ en: "Done", bn: "সম্পন্ন" })} {formatWhen(task.completedAt, language, Date.now())}</>}
              {task.cancelledAt && <> · {t({ en: "Cancelled", bn: "বাতিল" })} {formatWhen(task.cancelledAt, language, Date.now())}</>}</p>
            {motherActions(task)}
          </details>
        </div>)}
      </div>)}</div>}
      {role === "mother" && (() => {
        const unarchived = visible.filter(task => !task.archivedAt);
        const hidden = lanes.reduce((sum, [, states]) => sum + Math.max(0, unarchived.filter(task => states.includes(task.status)).length - LANE_COUNT), 0);
        return <span className={styles.actions}>
          {hidden > 0 && <button type="button" className={styles.textLink} aria-expanded={allTasks} onClick={() => setAllTasks(value => !value)}>
            {t(allTasks ? { en: "Show fewer tasks", bn: "কম কাজ দেখান" } : { en: `Show ${hidden} more ${hidden === 1 ? "task" : "tasks"}`, bn: `আরও ${digits(hidden, "bn")}টি কাজ দেখান` })}</button>}
          {visible.some(task => task.archivedAt) && <button type="button" className={styles.textLink} aria-pressed={showArchived} onClick={() => setShowArchived(value => !value)}>
            {t(showArchived ? { en: "Hide archived tasks", bn: "সরিয়ে রাখা কাজ লুকান" } : { en: "Show archived tasks", bn: "সরিয়ে রাখা কাজ দেখান" })}</button>}
        </span>;
      })()}
      {role === "mother" && <Link href="/app/account#supporters" className={styles.textLink}>{t(visible.length === 0 && eligible.length === 0 ? { en: "Invite a helper", bn: "সহায়ক আমন্ত্রণ করুন" } : { en: "Invite or remove a helper", bn: "সহায়ক যোগ করুন বা সরান" })}</Link>}

      {role === "supporter" && visible.length > 0 && <div className={styles.supporterLayout}><div className={styles.supporterBoard}>
        {lanes.map(([label, states, tone]) => {
          const items = visible.filter(task => states.includes(task.status));
          const heading = t(label);
          return <section key={label.en} className={`${styles.lane} ${tone}`} aria-label={heading}>
            <h3>{heading} · {items.length.toLocaleString(language === "bn" ? "bn-BD" : "en-GB")}</h3>
            {!items.length && <p className={styles.laneNote}>{t({ en: "Nothing here yet.", bn: "এখানে এখনও কিছু নেই।" })}</p>}
            <ul className={styles.helperTasks}>
        {items.map(task => <li key={task.id} id={`${id}-task-${task.id}`} tabIndex={-1} className={styles.supporterCard} data-state={task.status}>
          <div className={styles.helperTaskBody}>
            <div className={styles.helperTaskTop}><h3>{t(kindWords[task.kind])}</h3><span className={`${styles.chip} ${task.status === "assigned" ? styles.chipAccent : ""}`}>{t(role === "supporter" ? supporterStatusWords[task.status] : statusWords[task.status])}</span></div>
            <p className={styles.meta}><Clock size={16} aria-hidden="true" /> {nameOf(task.connectionId)} · {t({ en: "Asked", bn: "বলা হয়েছে" })} {when.format(new Date(task.createdAt))}
            {task.dueAt && <> · {t({ en: "When:", bn: "কখন:" })} {when.format(new Date(task.dueAt))}</>}
            {task.priority === "urgent" && <> · <strong>{t({ en: "Urgent", bn: "জরুরি" })}</strong></>}</p>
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
        <ol className={styles.supporterNext}>{visible.filter(task => task.status === "assigned" || task.status === "acknowledged")
          .sort((a, b) => Number(b.priority === "urgent") - Number(a.priority === "urgent") || Date.parse(a.dueAt ?? "9999") - Date.parse(b.dueAt ?? "9999") || Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 3).map((task, index) => <li key={task.id}>
          <span aria-hidden="true">{(index + 1).toLocaleString(language === "bn" ? "bn-BD" : "en-GB")}</span><div>
          <a className={styles.textLink} href={`#${id}-task-${task.id}`}>{t(kindWords[task.kind])}</a>
          <p className={styles.meta}>{t(role === "supporter" ? supporterStatusWords[task.status] : statusWords[task.status])}</p>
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

function SupporterHeader({ tasks, connections, now }: { tasks: SupportTask[]; connections: SupporterConnection[]; now: number }) {
  const { t, language } = useLanguage();
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Dhaka" });
  const newest = tasks.filter(task => task.status === "assigned" && task.connectionActive).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const isNew = newest ? now - Date.parse(newest.createdAt) < 24 * 3600_000 : false;
  return <header className={styles.supporterHeader}>
    <p className={styles.eyebrow}>{t({ en: "Supporter · Bondhon", bn: "Supporter · সহায়তাকারী" })}</p>
    <h2>{t({ en: "Your tasks", bn: "আপনার দায়িত্বের কাজ" })}</h2>
    <p>{t({ en: "See the tasks and notes the mother chose to share with you.", bn: "মা যে কাজ ও নোট আপনাকে দেখাতে বেছে নিয়েছেন, শুধু সেগুলো এখানে।" })}</p>
    {connections.length > 0 && <div className={styles.supporterMeta}>{connections.map(connection =>
      <p key={connection.id}><strong>{connection.motherName}</strong> · {t({ en: "Access ends", bn: "অনুমতি শেষ" })} <time dateTime={connection.expiresAt}>{date.format(new Date(connection.expiresAt))}</time></p>
    )}</div>}
    {newest && <p className={styles.supporterNotice}>
      <strong>{t(isNew ? { en: "New task", bn: "নতুন কাজ" } : { en: "Waiting task", bn: "অপেক্ষমাণ কাজ" })}:</strong> {t(kindWords[newest.kind])} · <time dateTime={newest.createdAt}>{date.format(new Date(newest.createdAt))}</time>
    </p>}
  </header>;
}
