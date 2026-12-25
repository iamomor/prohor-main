"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import Link from "next/link";
import { AppDialog } from "@/components/ui/AppDialog";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { bn } from "react-day-picker/locale";
import { CalendarDays, Car, Check, ClipboardList, Clock, Hand, House, Lock, ShoppingBag, X, type LucideIcon } from "lucide-react";
import styles from "./bondhon.module.css";
import {
  OverviewFooter,
  OverviewHero,
  OverviewModuleCards,
  OverviewRoot,
  OverviewRow,
  OverviewStats,
} from "@/features/dashboard/OverviewPrototype";
import { supporterConnectionSchema, type SupporterConnection } from "@/lib/contracts/account";
import { digits, formatWhen } from "./bondhon-view";
import { supportTaskKinds, supportTaskListSchema, type SupportTask } from "@/lib/contracts/support-tasks";
import { useNotificationStatus } from "./notification-truth";
import { sharedJsonGet } from "./client";
import { effectiveCareStage } from "@/features/auth/account/account-copy";
import { deriveStageOn } from "@/features/jibonrekha/motherhood-stage";
import { useMotherhoodStage } from "@/features/jibonrekha/use-motherhood-stage";
import type { MotherhoodStage } from "@/features/jibonrekha/motherhood-stage";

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
/** Stage-based quick starts: existing task kinds only. A preset only fills
 * the ask form (kind + note); it never creates a task, and the note stays
 * private until she ticks to show it, exactly like a typed note. */
const stagePresets: Partial<Record<MotherhoodStage, { kind: (typeof supportTaskKinds)[number]; label: Words; note: Words }[]>> = {
  birth_preparation: [
    { kind: "hospital_bag", label: { en: "Get the hospital bag ready", bn: "হাসপাতালের ব্যাগ গুছিয়ে রাখা" }, note: { en: "Please help me get the hospital bag ready.", bn: "হাসপাতালের ব্যাগ গুছিয়ে রাখতে আমাকে সাহায্য করবেন।" } },
    { kind: "transport", label: { en: "Arrange transport to hospital", bn: "হাসপাতালে যাওয়ার যাতায়াত ঠিক করা" }, note: { en: "Please help arrange transport to the hospital.", bn: "হাসপাতালে যাওয়ার যাতায়াত ঠিক করতে সাহায্য করবেন।" } },
  ],
  postpartum_recovery: [
    { kind: "daily_help", label: { en: "Help at night so I can rest", bn: "রাতে সাহায্য, যাতে বিশ্রাম নিতে পারি" }, note: { en: "Please help at night so I can rest.", bn: "রাতে সাহায্য করবেন, যাতে আমি বিশ্রাম নিতে পারি।" } },
    { kind: "daily_help", label: { en: "Help with meals", bn: "খাবারের ব্যবস্থায় সাহায্য" }, note: { en: "Please help with meals while I recover.", bn: "সেরে ওঠার সময় খাবারের ব্যবস্থায় সাহায্য করবেন।" } },
  ],
  early_motherhood: [
    { kind: "appointment_logistics", label: { en: "Help with the vaccine visit", bn: "টিকার সাক্ষাতে সাহায্য" }, note: { en: "Please help with travel and waiting for the baby's vaccine visit.", bn: "শিশুর টিকার সাক্ষাতে যাতায়াত ও অপেক্ষায় সাহায্য করবেন।" } },
    { kind: "appointment_logistics", label: { en: "Help with the baby's check-up visit", bn: "শিশুর চেকআপ সাক্ষাতে সাহায্য" }, note: { en: "Please help with travel and waiting for the baby's check-up visit.", bn: "শিশুর চেকআপ সাক্ষাতে যাতায়াত ও অপেক্ষায় সাহায্য করবেন।" } },
  ],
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
  const [careStage, setCareStage] = useState("");
  const connections = given ?? fetched;
  const connectionsSeq = useRef(0);
  // A failed connections read must never look like "no helpers / no mothers":
  // it surfaces as an honest error with retry (banner below, and in the ask
  // dialog), and a hung read times out instead of loading forever.
  const loadConnections = useCallback(async () => {
    const seq = ++connectionsSeq.current;
    setConnectionsState("loading");
    try {
      const { ok, body: raw } = await sharedJsonGet("/auth/account");
      const body = (ok ? raw : null) as { connections?: unknown; account?: { details?: { careStage?: unknown } } } | null;
      if (typeof body?.account?.details?.careStage === "string") {
        const profileStage = body.account.details.careStage;
        // Record-derived stage outranks a stale profile stage, exactly as
        // the dashboard derives it (deriveStageOn): a recorded birth makes
        // her postpartum even when an older/demo pregnancy record still
        // covers today and the baby is not linked to it — the raw journey
        // check called that "pregnant", leaving the planning mismatch note
        // up permanently after birth. The profile value is only set once
        // the record check settles, so it never flashes first.
        let resolvedStage = profileStage;
        if (role === "mother" && profileStage !== "prefer_not_to_say") {
          try {
            const family = await sharedJsonGet("/api/jibonrekha");
            const records = (family.ok ? family.body : null) as { pregnancies?: { id: string; label: string; estimated_due_date: string | null; last_menstrual_period_date: string | null }[]; babies?: { id: string; pregnancy_id: string | null; birth_date: string | null }[] } | null;
            if (records?.pregnancies && records.babies) {
              const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
              const derived = deriveStageOn(today, { pregnancies: records.pregnancies, babies: records.babies }).stage;
              resolvedStage = derived === "postpartum_recovery" || derived === "early_motherhood"
                ? "postpartum"
                : derived
                  ? "pregnant"
                  : effectiveCareStage(profileStage, {
                      pregnant: false,
                      babyBorn: records.babies.some(baby => baby.birth_date && baby.birth_date <= today),
                    });
            }
          } catch { /* profile stage stays; mismatch note is advisory only */ }
        }
        if (seq === connectionsSeq.current) setCareStage(resolvedStage);
      }
      if (seq !== connectionsSeq.current) return;
      const parsed = supporterConnectionSchema.array().safeParse(body?.connections);
      if (parsed.success) { setFetched(parsed.data); setConnectionsState("ready"); }
      else setConnectionsState("error");
    } catch {
      if (seq === connectionsSeq.current) setConnectionsState("error");
    }
  }, [role]);
  useEffect(() => {
    if (given && role !== "mother") return; // mother still needs her care stage for the mismatch check
    const timer = window.setTimeout(() => void loadConnections(), 0);
    return () => { window.clearTimeout(timer); };
  }, [given, loadConnections, role]);
  const { t, language } = useLanguage();
  // Mother-only stage presets; supporters never fetch her records, and a
  // suppressed (after-loss / baby-in-hospital) stage shows no presets.
  const motherhood = useMotherhoodStage(role === "mother");
  const presets = motherhood?.stage ? stagePresets[motherhood.stage] ?? [] : [];
  const notifyStatus = useNotificationStatus();
  const id = useId();
  const [tasks, setTasks] = useState<SupportTask[] | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => { window.setTimeout(() => setNow(Date.now()), 0); const timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  const [loadFailed, setLoadFailed] = useState(false);
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
  const inFlightRef = useRef(new Set<string>());
  const busy = inFlight.has("form"); // ask/edit form only; tasks lock individually
  const anyBusy = inFlight.size > 0;
  const taskBusy = (taskId: string) => inFlight.has(taskId);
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
    confirmRef.current?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    confirmRef.current?.focus({ preventScroll: true });
  }, [confirmCancel, confirmDelete]);
  const [moving, setMoving] = useState<Record<string, string>>({});
  const [allTasks, setAllTasks] = useState(false);
  const firstName = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");
  const chosen = eligible.find(c => c.id === connectionId) ?? (eligible.length === 1 ? eligible[0] : undefined);
  const chosenConnection = chosen?.id ?? "";
  const when = new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  const nameOf = (connection: string) => { const c = connections.find(item => item.id === connection);
    return c ? (role === "mother" ? c.supporterName : c.motherName)
      : t(connections.length ? (role === "mother" ? { en: "Your helper (connection ended)", bn: "আপনার সহায়ক (সংযোগ শেষ)" } : { en: "A mother (connection ended)", bn: "একজন মা (সংযোগ শেষ)" }) : (role === "mother" ? { en: "Your helper", bn: "আপনার সহায়ক" } : { en: "A mother", bn: "একজন মা" })); };

  const loadSeq = useRef(0);
  const confirmedTasks = useRef(new Map<string, SupportTask>());
  const confirmedAt = useRef(new Map<string, number>());
  const tasksRef = useRef<SupportTask[] | null>(null);
  useEffect(() => { tasksRef.current = tasks; }, [tasks]);
  const loadInFlight = useRef<Promise<void> | null>(null);
  const loadQueued = useRef(false);
  const loadRef = useRef<(() => Promise<void>) | null>(null);
  const load = useCallback(async (): Promise<void> => {
    // Poll, visibility and post-save reconcile used to stack identical
    // full-list reads. Share the in-flight one; queue at most one
    // trailing read so a save during a poll still reconciles after it.
    if (loadInFlight.current) { loadQueued.current = true; return loadInFlight.current; }
    const run = (async () => {
    const seq = ++loadSeq.current;
    // Clearing the failure up front makes a retry visibly load again instead
    // of leaving the old error sitting there; an already-loaded list stays.
    setLoadFailed(false);
    try {
      const { ok, body } = await sharedJsonGet("/api/support-tasks");
      if (seq !== loadSeq.current) return;
      const parsed = ok && body && typeof body === "object" ? supportTaskListSchema.safeParse((body as { tasks?: unknown }).tasks) : null;
      if (seq !== loadSeq.current) return;
      if (parsed?.success) {
        // A just-confirmed task must never vanish because this read raced
        // the write: keep confirmed rows the server list has not caught
        // up with yet; the next poll reconciles them for real.
        const freshIds = new Set(parsed.data.map(task => task.id));
        // Confirmed rows are a bridge over one racing read, not a second
        // source of truth: they expire after two minutes and the server
        // list wins as soon as it contains the task.
        for (const taskId of confirmedTasks.current.keys())
          if (freshIds.has(taskId) || Date.now() - (confirmedAt.current.get(taskId) ?? 0) > 120_000) {
            confirmedTasks.current.delete(taskId); confirmedAt.current.delete(taskId);
          }
        const confirmed = [...confirmedTasks.current.values()];
        setTasks([...confirmed, ...parsed.data]); setLoadFailed(false);
      } else setLoadFailed(true);
    } catch { if (seq === loadSeq.current) setLoadFailed(true); }
    })();
    loadInFlight.current = run;
    try { await run; } finally {
      if (loadInFlight.current === run) loadInFlight.current = null;
      if (loadQueued.current) { loadQueued.current = false; void loadRef.current?.(); }
    }
  }, []);
  useEffect(() => { loadRef.current = load; }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    const poll = window.setInterval(() => { if (!document.hidden && inFlightRef.current.size === 0) void load(); }, 60_000);
    const vis = () => { if (!document.hidden && inFlightRef.current.size === 0) void load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { window.clearTimeout(timer); window.clearInterval(poll); document.removeEventListener("visibilitychange", vis); };
  }, [load]);
  useEffect(() => {
    if (!movedTask.current) return;
    document.getElementById(`${id}-task-${movedTask.current}`)?.focus();
    movedTask.current = null;
  }, [id, tasks]);

  async function send(payload: Record<string, unknown>, done: Words) {
    const lockKey = typeof payload.taskId === "string" ? payload.taskId : "form";
    if (inFlightRef.current.has(lockKey)) return false;
    inFlightRef.current.add(lockKey);
    setInFlight(new Set(inFlightRef.current)); setMessage(null);
    let saved = false;
    try {
      const response = await fetch("/api/support-tasks", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000) });
      const body = await response.json().catch(() => ({})) as { code?: string; id?: string; limited?: boolean };
      if (response.ok) {
        saved = true;
        if (payload.action === "assign") clientKey.current = null;
        if (role === "supporter" && typeof payload.taskId === "string") movedTask.current = payload.taskId;
        // limited:true = the older assign ran: due time, urgency and the
        // retry key were not stored. Say so instead of claiming they were.
        setMessage({ tone: "ok", text: body.limited && payload.action === "assign" && (payload.dueAt || payload.priority)
          ? { en: "Task saved, but its when/urgency could not be stored yet — your helper sees the task and any shared note. You can edit the task later to add them.", bn: "কাজটি রাখা হয়েছে, কিন্তু কখন/জরুরি এখনও রাখা যায়নি — সহায়ক কাজ আর শেয়ার করা নোট দেখবেন। পরে কাজ বদলে যোগ করতে পারবেন।" }
          : done });
        if (payload.action === "assign") setNote("");
        // Update the card now; refetch reconciles in the background so
        // buttons never stay disabled/stale waiting on a slow reload.
        const nextStatus: Record<string, SupportTask["status"]> = { acknowledge: "acknowledged", complete: "completed", cancel: "cancelled", restore: "assigned" };
        if (typeof payload.taskId === "string") {
          const taskId = payload.taskId, nowIso = new Date().toISOString();
          const applyLocal = (task: SupportTask): SupportTask => ({ ...task,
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
              });
          setTasks(previous => previous ? (payload.action === "delete"
            ? previous.filter(task => task.id !== taskId)
            : previous.map(task => task.id !== taskId ? task : applyLocal(task))) : previous);
          const confirmedEntry = confirmedTasks.current.get(taskId);
          if (payload.action === "delete") { confirmedTasks.current.delete(taskId); confirmedAt.current.delete(taskId); }
          else if (confirmedEntry) confirmedTasks.current.set(taskId, applyLocal(confirmedEntry));
        }
        if (payload.action === "assign" && typeof body.id === "string") {
          // Root cause of the stale "Asked" lane: assign never inserted the
          // new task locally, so it waited on a background refetch. Prepend
          // the server-confirmed task now (id from the response).
          const created: SupportTask = { id: body.id, connectionId: String(payload.connectionId),
            kind: payload.kind as SupportTask["kind"], note: (payload.note as string) || null,
            noteVisible: payload.noteVisible !== false, status: "assigned",
            createdAt: new Date().toISOString(), acknowledgedAt: null, completedAt: null,
            cancelledAt: null, mine: role === "mother", connectionActive: true,
            dueAt: body.limited ? null : (payload.dueAt as string) || null,
            priority: !body.limited && payload.priority === "urgent" ? "urgent" : "normal", archivedAt: null };
          // An idempotent replay returns the same id: never overwrite the
          // task she already sees (it may already be seen/done) with a
          // fresh "assigned" copy.
          if (!tasksRef.current?.some(task => task.id === created.id)) {
            if (!confirmedTasks.current.has(created.id)) { confirmedTasks.current.set(created.id, created); confirmedAt.current.set(created.id, Date.parse(created.createdAt)); }
            setTasks(previous => previous?.some(task => task.id === created.id) ? previous : [created, ...(previous ?? [])]);
            setAllTasks(false);
          }
        }
        if (payload.action === "assign" || payload.action === "edit") { setAsking(false); setDismissedRequest(openRequest); setEditing(null); }
      }
      else setMessage({ tone: "error", text: errorWords[body.code ?? ""] ?? fallbackError });
    } catch { setMessage({ tone: "error", text: { en: "The result could not be confirmed. Check the refreshed task list before trying again.", bn: "ফল নিশ্চিত হয়নি। আবার চেষ্টা করার আগে নতুন করে আনা কাজের তালিকা দেখুন।" } }); }
    inFlightRef.current.delete(lockKey);
    setInFlight(new Set(inFlightRef.current));
    void load(); // background reconcile
    window.requestAnimationFrame(() => messageRef.current?.scrollIntoView({ behavior: document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }));
    return saved;
  }

  const visible = (tasks ?? []).filter(task => role === "mother" ? task.mine : !task.mine && !task.archivedAt)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const [asking, setAsking] = useState(false);
  const [dismissedRequest, setDismissedRequest] = useState(0);
  const askOpen = asking || openRequest > dismissedRequest;
  // Fresh form every open: a previous create/edit must never prefill the
  // next ask (note, type or the note-visible consent tick).
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [calPortal, setCalPortal] = useState<HTMLElement | null>(null);
  function resetAskForm() { setKind(""); setNote(""); setNoteVisible(false); setDueAt(""); setPriority("normal"); setCutNote(""); setConnectionId(""); setConfirmDiscard(false); }
  const askDirty = editing
    ? kind !== editing.kind || note !== (editing.note ?? "") || noteVisible !== (editing.noteVisible === true)
      || priority !== (editing.priority === "urgent" ? "urgent" : "normal")
      || dueAt !== (editing.dueAt ? new Date(Date.parse(editing.dueAt) - new Date(editing.dueAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "")
    : Boolean(kind || note.trim() || dueAt || noteVisible || priority === "urgent" || connectionId);
  function closeAsk(force = false) {
    if (inFlightRef.current.has("form")) return;
    if (!force && askDirty && !confirmDiscard) { setConfirmDiscard(true); return; }
    setAsking(false); setDismissedRequest(openRequest); setEditing(null); resetAskForm();
  }
  // The helper named in the dialog is the task's own helper when editing,
  // never whoever happens to be selected for a new ask.
  const helperName = editing ? nameOf(editing.connectionId) : chosen?.supporterName ?? t({ en: "Your helper", bn: "আপনার সহায়ক" });
  const lanes: Array<[Words, SupportTask["status"][], string]> = [
    [{ en: "Asked", bn: "বলা হয়েছে" }, ["assigned"], styles.laneAsked],
    [{ en: "Seen", bn: "দেখেছেন" }, ["acknowledged"], styles.laneSeen],
    [{ en: "Done", bn: "সম্পন্ন" }, ["completed"], styles.laneDone],
    [{ en: "Cancelled", bn: "বাতিল" }, ["cancelled"], styles.laneCancelled],
  ];
  const motherActions = (task: SupportTask) => <div className={styles.taskActions}>
    {["assigned", "acknowledged"].includes(task.status) && <>
    <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={taskBusy(task.id)} onClick={() => {
      setMessage(null); setConfirmDiscard(false); setEditing(task); setKind(task.kind); setNote(task.note ?? ""); setNoteVisible(task.noteVisible === true);
      setDueAt(task.dueAt ? new Date(Date.parse(task.dueAt) - new Date(task.dueAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""); setPriority(task.priority === "urgent" ? "urgent" : "normal");
      setAsking(true);
    }}>{t({ en: "Edit task", bn: "কাজ বদলান" })}</button>
    <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={taskBusy(task.id)} onClick={() => setConfirmCancel(task)}>{t({ en: "Cancel task", bn: "কাজ বাতিল" })}</button></>}
    {task.status === "cancelled" && <>
      <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={taskBusy(task.id)}
        onClick={() => void send({ action: "restore", taskId: task.id }, { en: "Task restored — it is asked again.", bn: "কাজটি ফিরিয়ে আনা হয়েছে — আবার বলা হয়েছে।" })}>{t({ en: "Undo cancel", bn: "বাতিল ফেরান" })}</button>
      {!task.archivedAt && <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={taskBusy(task.id)}
        onClick={() => void send({ action: "archive", taskId: task.id }, { en: "Task archived. It is out of the lanes; bring it back any time with “Show archived tasks” below.", bn: "কাজটি সরিয়ে রাখা হয়েছে। তালিকা থেকে বাইরে; নিচে ‘সরিয়ে রাখা কাজ দেখান’ দিয়ে যেকোনো সময় ফেরাতে পারবেন।" })}>{t({ en: "Archive", bn: "সরিয়ে রাখুন" })}</button>}
      <button type="button" className={`pro-btn pro-btn-secondary min-h-11 ${styles.danger}`} disabled={taskBusy(task.id)}
        onClick={() => setConfirmDelete(task)}>{t({ en: "Delete for good", bn: "একেবারে মুছুন" })}</button>
    </>}
    {task.status === "completed" && <>
      {!task.archivedAt && <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={taskBusy(task.id)}
        onClick={() => void send({ action: "archive", taskId: task.id }, { en: "Task archived. It is out of the lanes; bring it back any time with “Show archived tasks” below.", bn: "কাজটি সরিয়ে রাখা হয়েছে। তালিকা থেকে বাইরে; নিচে ‘সরিয়ে রাখা কাজ দেখান’ দিয়ে যেকোনো সময় ফেরাতে পারবেন।" })}>{t({ en: "Archive", bn: "সরিয়ে রাখুন" })}</button>}
      <button type="button" className={`pro-btn pro-btn-secondary min-h-11 ${styles.danger}`} disabled={taskBusy(task.id)}
        onClick={() => setConfirmDelete(task)}>{t({ en: "Delete for good", bn: "একেবারে মুছুন" })}</button>
    </>}
    {["assigned", "acknowledged"].includes(task.status) && eligible.some(c => c.id !== task.connectionId) && <span className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm">{t({ en: "Move to", bn: "অন্যজনকে দিন" })}
        <select className="pro-input min-h-11" value={moving[task.id] ?? ""} onChange={e => setMoving(m => ({ ...m, [task.id]: e.target.value }))}>
          <option value="">{t({ en: "Choose a supporter", bn: "সহায়ক বাছুন" })}</option>
          {eligible.filter(c => c.id !== task.connectionId).map(c => <option key={c.id} value={c.id}>{c.supporterName}</option>)}</select></label>
      <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={taskBusy(task.id) || !moving[task.id]} onClick={() => void send({ action: "reassign", taskId: task.id, connectionId: moving[task.id] }, { en: "Task moved. It shows as not yet seen until the new supporter opens it.", bn: "কাজটি সরানো হয়েছে। নতুন সহায়ক না খোলা পর্যন্ত 'এখনও দেখেননি' দেখাবে।" })}>{t(taskBusy(task.id) ? { en: "Working…", bn: "কাজ হচ্ছে…" } : { en: "Move task", bn: "কাজ সরান" })}</button>
      {!moving[task.id] && !taskBusy(task.id) && <span className={styles.meta}>{t({ en: "Choose a supporter first to move this task.", bn: "কাজটি সরাতে আগে একজন সহায়ক বাছুন।" })}</span>}</span>}
  </div>;
  return (
    <section aria-labelledby={`${id}-title`} className={`${styles.familySection} ${role === "supporter" ? "jr-role-prototype" : ""}`} lang={language}>
      {role === "supporter" && tasks !== null && <SupporterHeader tasks={visible} connections={connections.filter(c => c.status === "active")} now={now} anchorId={`${id}-title`} />}
      <header className={styles.familyHead}>
        {/* Supporter hero above already carries the title; keep this heading
            for screen readers and the hero CTA anchor, visually hidden then.
            While tasks load (no hero yet) it stays visible as before. */}
        <h2 id={`${id}-title`} className={role === "supporter" && tasks !== null ? "sr-only" : undefined}>{t(role === "mother" ? { en: "Help from family", bn: "পরিবারের সাহায্য" } : { en: "Her requests", bn: "তাঁর অনুরোধ" })}</h2>
        {role === "mother" && eligible.length > 0 && <button type="button" className={styles.textLink} onClick={() => { setMessage(null); setEditing(null); resetAskForm(); setAsking(true); }}>{t({ en: "Ask for help", bn: "সাহায্য চান" })}</button>}
        {role === "supporter" && <span className={styles.meta}>{t({ en: "Newest first", bn: "নতুনগুলো আগে" })}</span>}
      </header>
      <p className={styles.meta}>{t(role === "mother"
        ? { en: "Your helper sees the task, when it is for, how urgent it is, and your note only if you tick to show it. If you keep a note private they can tell a private note exists, but cannot read it. Never records, diary or location.", bn: "সহায়ক কাজ, কখনকার কাজ, কতটা জরুরি, আর টিক দিলে আপনার নোট দেখেন। নোট ব্যক্তিগত রাখলে তিনি বুঝতে পারেন একটি ব্যক্তিগত নোট আছে, কিন্তু পড়তে পারেন না। রেকর্ড, ডায়েরি বা অবস্থান কখনও নয়।" }
        : { en: "Tasks a mother asked of you, with the timing and urgency she set and any note she chose to share. After a connection ends, its tasks stay read-only here.", bn: "একজন মা আপনাকে যে কাজগুলো দিয়েছেন — তাঁর দেওয়া সময়, জরুরি মাত্রা ও শেয়ার করা নোটসহ। সংযোগ শেষ হলে সেই কাজ এখানে শুধু পড়া যাবে।" })}</p>

      {!given && connectionsState === "error" && <p className={styles.error} role="alert">{t(role === "mother"
        ? { en: "Your helpers could not be loaded, so this list may be incomplete. Nothing was changed.", bn: "আপনার সহায়কদের আনা গেল না, তাই এই তালিকা অসম্পূর্ণ হতে পারে। কিছু বদলায়নি।" }
        : { en: "The mothers you support could not be loaded, so names may be missing below. Nothing was changed.", bn: "আপনি যাঁদের সহায়তা করছেন তাঁদের আনা গেল না, তাই নিচে নাম নাও থাকতে পারে। কিছু বদলায়নি।" })} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => void loadConnections()}>{t({ en: "Try again", bn: "আবার চেষ্টা" })}</button></p>}
      {!given && connectionsState === "loading" && role === "supporter" && <p className={styles.meta} role="status">{t({ en: "Loading the mothers you support…", bn: "আপনি যাঁদের সহায়তা করছেন তাঁদের আনা হচ্ছে…" })}</p>}

      {role === "mother" && ((careStage === "planning" && visible.some(task => ["hospital_bag", "review_plan_item", "appointment_logistics"].includes(task.kind) && ["assigned", "acknowledged"].includes(task.status) && !task.archivedAt))
        || (careStage === "postpartum" && visible.some(task => ["hospital_bag", "review_plan_item"].includes(task.kind) && ["assigned", "acknowledged"].includes(task.status) && !task.archivedAt))) &&
        <p className={styles.notice}>{careStage === "planning"
          ? <>{t({ en: "Your profile says “Planning a pregnancy”, but you have baby/birth tasks open. If your stage has changed, update it so PROHOR shows the right things.", bn: "আপনার প্রোফাইলে ‘গর্ভধারণের পরিকল্পনা করছি’ আছে, কিন্তু শিশু/প্রসবের কাজ খোলা আছে। পর্যায় বদলে থাকলে হালনাগাদ করুন, যাতে প্রহর ঠিক জিনিস দেখায়।" })} <Link href="/app/account#profile" className={styles.textLink}>{t({ en: "Update my stage", bn: "আমার পর্যায় হালনাগাদ করুন" })}</Link></>
          : t({ en: "Your baby is here, and some birth-preparation tasks are still open below. Keep, edit or cancel them as you like — supporters now help with recovery, feeding, rest, check-ups and the baby's care.", bn: "আপনার শিশু এসে গেছে, আর নিচে প্রসবের প্রস্তুতির কিছু কাজ এখনও খোলা আছে। ইচ্ছেমতো রাখুন, বদলান বা বাতিল করুন — সহায়করা এখন সেরে ওঠা, খাওয়ানো, বিশ্রাম, পরীক্ষা আর শিশুর যত্নে সাহায্য করেন।" })}</p>}
      {role === "mother" && eligible.length === 0 && (given || connectionsState === "ready") && <p className={styles.notice}>{t({ en: "Add your husband, mother or sister as a helper. They can take tasks like a ride or the hospital bag. They never see health records.", bn: "স্বামী, মা বা বোনকে সহায়ক হিসেবে যোগ করুন। তাঁরা যাতায়াত বা হাসপাতালের ব্যাগের মতো কাজ নিতে পারেন। স্বাস্থ্য রেকর্ড কখনও দেখেন না।" })}</p>}

      {role === "mother" && <AppDialog bare open={askOpen} onClose={closeAsk} className={`${styles.confirmDialog} ${styles.askDialog}`} labelledBy={`${id}-ask`}>
        <form className={styles.askForm} ref={form => { const dialog = form?.closest("dialog") ?? null; if (dialog && dialog !== calPortal) setCalPortal(dialog); }} onSubmit={event => { event.preventDefault(); if (!kind) return;
          const due = dueAt ? new Date(dueAt).toISOString() : undefined;
          if (editing) {
            void send({ action: "edit", taskId: editing.id, kind, note: note.trim() || undefined, noteVisible, dueAt: due, priority },
              { en: "Task updated.", bn: "কাজটি বদলানো হয়েছে।" }).then(saved => { if (saved) closeAsk(true); });
            return;
          }
          if (!chosenConnection) return;
          clientKey.current ??= crypto.randomUUID();
          void send({ action: "assign", connectionId: chosenConnection, kind, note: note.trim() || undefined, noteVisible,
              clientKey: clientKey.current, dueAt: due, priority: priority === "urgent" ? "urgent" : undefined },
            notifyStatus !== "unknown" && (notifyStatus.pushConfigured || notifyStatus.smsConfigured)
              ? { en: "Task saved — it is in your Asked list below. Your supporter sees it in PROHOR; a phone/text alert only arrives if they turned alerts on.", bn: "কাজটি রাখা হয়েছে — নিচে ‘বলা হয়েছে’ তালিকায় আছে। সহায়ক প্রহরে দেখবেন; ফোন/টেক্সট সতর্কবার্তা শুধু চালু থাকলে আসবে।" }
              : notifyStatus !== "unknown"
                ? { en: "Task saved — it is in your Asked list below. Your supporter will see it when they open PROHOR; no SMS or push alert is connected.", bn: "কাজটি রাখা হয়েছে — নিচে ‘বলা হয়েছে’ তালিকায় আছে। সহায়ক প্রহর খুললে দেখবেন; এসএমএস বা পুশ সতর্কবার্তা যুক্ত নেই।" }
                : { en: "Task saved — it is in your Asked list below. Your supporter sees it in PROHOR.", bn: "কাজটি রাখা হয়েছে — নিচে ‘বলা হয়েছে’ তালিকায় আছে। সহায়ক প্রহরে দেখবেন।" })
            .then(saved => { if (saved) { setKind(""); setDueAt(""); setPriority("normal"); setNoteVisible(false); closeAsk(true); } }); }}>
          <div className={styles.dialogHead}>
            <span className={styles.dialogIcon} aria-hidden="true"><Hand size={22} /></span>
            <div><h2 id={`${id}-ask`}>{t(editing ? { en: "Edit this task", bn: "এই কাজটি বদলান" } : { en: "Ask family for a hand", bn: "পরিবারের কাছে সাহায্য চান" })}</h2>
              <p className={styles.meta}>{t(noteVisible && note.trim() ? { en: `${helperName} sees the task, its timing and urgency, and your note.`, bn: `${helperName} কাজ, সময়, জরুরি মাত্রা আর আপনার নোট দেখবেন।` }
                : note.trim() ? { en: `${helperName} sees the task, its timing and urgency, and can tell a private note exists — but cannot read it unless you tick below.`, bn: `${helperName} কাজ, সময় আর জরুরি মাত্রা দেখবেন, আর বুঝতে পারবেন একটি ব্যক্তিগত নোট আছে — নিচে টিক না দিলে পড়তে পারবেন না।` }
                : { en: `${helperName} sees the task, its timing and urgency. No note is written yet.`, bn: `${helperName} কাজ, সময় আর জরুরি মাত্রা দেখবেন। এখনও কোনো নোট লেখা হয়নি।` })}</p></div>
            <button type="button" className={styles.closeX} disabled={busy} aria-label={t({ en: "Close", bn: "বন্ধ করুন" })} onClick={() => closeAsk()}><X size={20} aria-hidden="true" /></button>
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
          {!editing && presets.length > 0 && <fieldset className={styles.choices} disabled={busy}><legend className={styles.legend}>{t({ en: "Quick starts", bn: "সহজে শুরু করুন" })}</legend>
            <div className={styles.pillRow}>{presets.map(preset => <label key={preset.label.en} className={styles.pill}><input type="radio" name={`${id}-preset`} checked={kind === preset.kind && note === t(preset.note)} onChange={() => { setKind(preset.kind); setNote(t(preset.note)); }} />{t(preset.label)}</label>)}</div></fieldset>}
          <label className={styles.field}><span>{t({ en: "Note (optional)", bn: "নোট (ঐচ্ছিক)" })}</span>
            <textarea className="pro-input min-h-20" disabled={busy} maxLength={300} value={note}
              onPaste={e => { if (note.length + e.clipboardData.getData("text").length > 300) setCutNote(t({ en: "That note was longer than 300 characters, so the end was not added.", bn: "নোটটি ৩০০ অক্ষরের বেশি ছিল, তাই শেষের অংশ যোগ হয়নি।" })); }}
              onChange={e => setNote(e.target.value)} placeholder={t({ en: "For example: please call me the night before.", bn: "যেমন: আগের রাতে আমাকে ফোন করবেন।" })} /></label>
          {note.length >= 300 && <p role="status" className={styles.meta}>{t({ en: "Note is full (300 characters).", bn: "নোট ভরে গেছে (৩০০ অক্ষর)।" })}</p>}
          {cutNote && <p role="alert" className={styles.error}>{cutNote}</p>}
          <div className={styles.field}><span id={`${id}-when`}>{t({ en: "When? (optional)", bn: "কখন? (ঐচ্ছিক)" })}</span>
            <Popover open={calOpen} onOpenChange={setCalOpen}>
              <PopoverTrigger disabled={busy} onClick={event => setCalPortal(event.currentTarget.closest("dialog"))} aria-disabled={busy || undefined} aria-labelledby={`${id}-when ${id}-when-value`} className="pro-input flex min-h-11 items-center justify-between gap-2 text-left font-normal">
                <span id={`${id}-when-value`} className={dueAt ? "" : "text-pro-muted"}>{dueAt ? when.format(new Date(dueAt)) : t({ en: "Choose a date", bn: "তারিখ বাছুন" })}</span>
                <CalendarDays size={20} className="shrink-0 text-pro-primary" aria-hidden="true" />
              </PopoverTrigger>
              <PopoverContent container={calPortal} className="w-auto p-0" align="start">
                <Calendar mode="single" locale={language === "bn" ? bn : undefined}
                  selected={dueAt ? new Date(dueAt) : undefined} defaultMonth={dueAt ? new Date(dueAt) : undefined}
                  disabled={{ before: new Date(new Date(now).setHours(0, 0, 0, 0)) }}
                  onSelect={date => { if (!date) return; const time = dueAt.slice(11, 16) || "09:00";
                    setDueAt(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${time}`); setCalOpen(false); }} />
                {dueAt && <label className={`${styles.field} px-3 pb-3`}><span>{t({ en: "Time", bn: "সময়" })}</span>
                  <input className="pro-input min-h-11" type="time" disabled={busy} value={dueAt.slice(11, 16)}
                    onChange={e => e.target.value && setDueAt(`${dueAt.slice(0, 10)}T${e.target.value}`)} /></label>}
              </PopoverContent>
            </Popover>
            {dueAt && <button type="button" className={styles.textLink} disabled={busy} onClick={() => setDueAt("")}>{t({ en: "No date", bn: "তারিখ নয়" })}</button>}
          </div>
          <fieldset className={styles.choices} disabled={busy}><legend className={styles.legend}>{t({ en: "How urgent?", bn: "কতটা জরুরি?" })}</legend>
            <div className={styles.pillRow}>
              <label className={styles.pill}><input type="radio" name={`${id}-priority`} checked={priority === "normal"} onChange={() => setPriority("normal")} />{t({ en: "Normal", bn: "সাধারণ" })}</label>
              <label className={styles.pill}><input type="radio" name={`${id}-priority`} checked={priority === "urgent"} onChange={() => setPriority("urgent")} />{t({ en: "Urgent", bn: "জরুরি" })}</label>
            </div></fieldset>
          <label className={styles.check}><input type="checkbox" disabled={busy} checked={noteVisible} onChange={e => setNoteVisible(e.target.checked)} />
            <span>{t({ en: `Show this note to ${helperName}`, bn: `এই নোট ${helperName} দেখবেন` })}</span></label>
          {message?.tone === "error" && <p role="alert" className={styles.error}>{t(message.text)}</p>}
          {confirmDiscard && <div className={styles.notice} role="alertdialog" aria-label={t({ en: "Throw away this task draft?", bn: "এই কাজের খসড়া বাদ দেবেন?" })}>
            <p><strong>{t({ en: "This task is not saved yet.", bn: "এই কাজটি এখনও রাখা হয়নি।" })}</strong> {t({ en: "Keep writing, or throw the draft away and close.", bn: "লেখা চালিয়ে যান, অথবা খসড়া বাদ দিয়ে বন্ধ করুন।" })}</p>
            <div className={styles.actions}>
              <button type="button" className="pro-btn pro-btn-primary" onClick={() => setConfirmDiscard(false)}>{t({ en: "Keep writing", bn: "লেখা চালিয়ে যান" })}</button>
              <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} onClick={() => closeAsk(true)}>{t({ en: "Throw away and close", bn: "বাদ দিয়ে বন্ধ করুন" })}</button>
            </div>
          </div>}
          {!busy && (!kind || (!editing && !chosenConnection)) && <p className={styles.meta} role="status">{t(!chosenConnection && !editing ? { en: "Choose a helper first.", bn: "আগে সহায়ক বাছুন।" } : { en: "Choose what you need first.", bn: "আগে কী দরকার তা বাছুন।" })}</p>}
          <div className={styles.dialogFoot}>
            <button type="button" className="pro-btn pro-btn-secondary" disabled={busy} onClick={() => closeAsk()}>{t({ en: "Cancel", bn: "বাতিল" })}</button>
            <button type="submit" className="pro-btn pro-btn-primary" aria-disabled={busy || !kind || (!editing && !chosenConnection) || undefined} disabled={busy || !kind || (!editing && !chosenConnection)}>{t(busy ? { en: "Saving…", bn: "রাখা হচ্ছে…" } : editing ? { en: "Save changes", bn: "বদল রাখুন" } : { en: `Ask ${chosen?.supporterName ?? "for this help"}`, bn: `${chosen?.supporterName ?? "সহায়ক"}কে বলুন` })}</button>
          </div>
        </form>
      </AppDialog>}

      <p ref={messageRef} role="status" aria-live="polite" className={message?.tone === "error" ? styles.error : styles.meta}>{anyBusy ? t({ en: "Working on it… that task's buttons pause until the server confirms.", bn: "কাজ হচ্ছে… সার্ভার নিশ্চিত না করা পর্যন্ত ওই কাজের বোতাম থেমে থাকবে।" }) : message ? t(message.text) : ""}</p>
      {confirmCancel && <div ref={confirmRef} tabIndex={-1} className={styles.notice} role="alertdialog" aria-label={t({ en: "Cancel this task?", bn: "এই কাজ বাতিল করবেন?" })}
        onKeyDown={event => { if (event.key === "Escape") setConfirmCancel(null); }}>
        <p><strong>{t(kindWords[confirmCancel.kind])}</strong> — {t({ en: "your helper will see it as cancelled. You can undo this afterwards.", bn: "সহায়ক এটিকে বাতিল হিসেবে দেখবেন। পরে ফেরাতে পারবেন।" })}</p>
        <div className={styles.actions}>
          <button type="button" className="pro-btn pro-btn-primary" disabled={taskBusy(confirmCancel.id)} onClick={() => setConfirmCancel(null)}>{t({ en: "Keep the task", bn: "কাজটি রাখুন" })}</button>
          <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={taskBusy(confirmCancel.id)}
            onClick={() => { const task = confirmCancel; setConfirmCancel(null); void send({ action: "cancel", taskId: task.id }, { en: "Task cancelled. You can undo it in the Cancelled list.", bn: "কাজটি বাতিল হয়েছে। বাতিলের তালিকা থেকে ফেরাতে পারবেন।" }); }}>{t({ en: "Yes, cancel it", bn: "হ্যাঁ, বাতিল করুন" })}</button>
        </div>
      </div>}
      {confirmDelete && <div ref={confirmRef} tabIndex={-1} className={styles.notice} role="alertdialog" aria-label={t({ en: "Delete this task for good?", bn: "কাজটি একেবারে মুছবেন?" })}
        onKeyDown={event => { if (event.key === "Escape") setConfirmDelete(null); }}>
        <p><strong>{t(kindWords[confirmDelete.kind])}</strong> — {t({ en: "this cannot be undone.", bn: "এটি আর ফেরানো যাবে না।" })}</p>
        <div className={styles.actions}>
          <button type="button" className="pro-btn pro-btn-primary" disabled={taskBusy(confirmDelete.id)} onClick={() => setConfirmDelete(null)}>{t({ en: "Keep it", bn: "রেখে দিন" })}</button>
          <button type="button" className={`pro-btn pro-btn-secondary ${styles.danger}`} disabled={taskBusy(confirmDelete.id)}
            onClick={() => { const task = confirmDelete; setConfirmDelete(null); void send({ action: "delete", taskId: task.id }, { en: "Task deleted.", bn: "কাজটি মুছে ফেলা হয়েছে।" }); }}>{t({ en: "Yes, delete it", bn: "হ্যাঁ, মুছুন" })}</button>
        </div>
      </div>}
      {tasks === null && !loadFailed && <p className={styles.meta} role="status">{t({ en: "Loading tasks…", bn: "কাজগুলো আনা হচ্ছে…" })}</p>}
      {loadFailed && <p className={styles.error} role="alert">{t({ en: "Tasks could not be loaded. Nothing was changed.", bn: "কাজগুলো আনা গেল না। কিছু বদলায়নি।" })} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা" })}</button></p>}
      {tasks !== null && !loadFailed && visible.length === 0 && (role === "supporter" || eligible.length > 0) && <p className={styles.meta}>{t(role === "supporter"
        ? (tasks?.length ? { en: "No tasks to show — earlier tasks were archived by the mother.", bn: "দেখানোর মতো কাজ নেই — আগের কাজ মা সরিয়ে রেখেছেন।" }
          : connections.length === 0 && (given || connectionsState === "ready") ? { en: "No mother has connected you as a helper yet. When she does, her tasks will appear here.", bn: "এখনও কোনো মা আপনাকে সহায়ক হিসেবে যুক্ত করেননি। করলে তাঁর কাজ এখানে আসবে।" }
          : eligible.length === 0 && (given || connectionsState === "ready") ? { en: "Your connection is not active right now, so no new tasks can reach you. Tasks from an ended connection stay read-only.", bn: "আপনার সংযোগ এখন সক্রিয় নেই, তাই নতুন কাজ আসতে পারবে না। শেষ হওয়া সংযোগের কাজ শুধু পড়া যাবে।" }
          : { en: "No tasks yet. When a mother asks you for help, it will appear here.", bn: "এখনও কোনো কাজ নেই। মা সাহায্য চাইলে এখানে আসবে।" })
        : { en: "No tasks yet. Ask a helper for a hand above.", bn: "এখনও কোনো কাজ নেই। ওপরে সহায়কের কাছে সাহায্য চান।" })}</p>}

      {role === "mother" && visible.length > 0 && <div className={styles.lanes}>{lanes.map(([label, states, tone]) => <div key={label.en} className={`${styles.lane} ${tone}`}>
        <h3>{t(label)} · {digits(visible.filter(task => states.includes(task.status) && (showArchived || !task.archivedAt)).length, language)}</h3>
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
            {task.note && <p className={styles.laneNote}>{task.note}{task.noteVisible === false && <span className={styles.meta}> · {t({ en: "only you can read this note; your helper can tell a private note exists", bn: "এই নোট শুধু আপনি পড়তে পারেন; সহায়ক বুঝতে পারেন একটি ব্যক্তিগত নোট আছে" })}</span>}</p>}
            <p className={styles.meta}>{t({ en: "Asked", bn: "বলা হয়েছে" })} {formatWhen(task.createdAt, language, Date.now())}
              {task.acknowledgedAt && <> · {t({ en: "Seen", bn: "দেখেছেন" })} {formatWhen(task.acknowledgedAt, language, Date.now())}</>}
              {task.completedAt && <> · {t({ en: "Done", bn: "সম্পন্ন" })} {formatWhen(task.completedAt, language, Date.now())}</>}
              {task.cancelledAt && <> · {t({ en: "Cancelled", bn: "বাতিল" })} {formatWhen(task.cancelledAt, language, Date.now())}</>}</p>
            {motherActions(task)}
          </details>
        </div>)}
      </div>)}</div>}
      {role === "mother" && (() => {
        const counted = visible.filter(task => showArchived || !task.archivedAt);
        const hidden = lanes.reduce((sum, [, states]) => sum + Math.max(0, counted.filter(task => states.includes(task.status)).length - LANE_COUNT), 0);
        const archivedCount = visible.filter(task => task.archivedAt).length;
        return <span className={styles.actions}>
          {hidden > 0 && <button type="button" className={styles.textLink} aria-expanded={allTasks} onClick={() => setAllTasks(value => !value)}>
            {t(allTasks ? { en: "Show fewer tasks", bn: "কম কাজ দেখান" } : { en: `Show ${hidden} more ${hidden === 1 ? "task" : "tasks"}`, bn: `আরও ${digits(hidden, "bn")}টি কাজ দেখান` })}</button>}
          {visible.some(task => task.archivedAt) && <button type="button" className={styles.textLink} aria-pressed={showArchived} onClick={() => setShowArchived(value => !value)}>
            {t(showArchived ? { en: `Hide archived tasks (${archivedCount})`, bn: `সরিয়ে রাখা কাজ লুকান (${digits(archivedCount, "bn")}টি)` } : { en: `Show archived tasks (${archivedCount})`, bn: `সরিয়ে রাখা কাজ দেখান (${digits(archivedCount, "bn")}টি)` })}</button>}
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
            <p className={styles.meta}><Clock size={16} aria-hidden="true" /> {nameOf(task.connectionId)} · {t({ en: "Asked", bn: "বলা হয়েছে" })} {formatWhen(task.createdAt, language, Date.now())}
            {task.dueAt && <> · {t({ en: "When:", bn: "কখন:" })} {when.format(new Date(task.dueAt))}</>}
            {task.priority === "urgent" && <> · <strong>{t({ en: "Urgent", bn: "জরুরি" })}</strong></>}</p>
            {task.noteVisible === false ? <p className={styles.meta}><Lock size={16} aria-hidden="true" /> {t({ en: "No note is shared with you for this task.", bn: "এই কাজের কোনো নোট আপনার সঙ্গে শেয়ার করা হয়নি।" })}</p>
              : task.note && <p className={styles.quote}>“{task.note}”</p>}
            {["assigned", "acknowledged"].includes(task.status) && (!task.connectionActive
              ? <p className={styles.notice}>{t({ en: "This connection has ended, so this task is read-only now. You cannot mark it seen or done.", bn: "এই সংযোগ শেষ হয়ে গেছে, তাই কাজটি এখন শুধু পড়া যাবে। দেখেছেন বা সম্পন্ন বলে চিহ্নিত করা যাবে না।" })}</p>
              : <div className={styles.taskActions}>
              {task.status === "assigned" && <button type="button" className="pro-btn pro-btn-primary min-h-11" disabled={taskBusy(task.id)} onClick={() => void send({ action: "acknowledge", taskId: task.id }, { en: "Marked as seen.", bn: "দেখেছেন বলে চিহ্নিত।" })}>{t(taskBusy(task.id) ? { en: "Working…", bn: "কাজ হচ্ছে…" } : { en: "I have seen it", bn: "দেখেছি" })}</button>}
              <button type="button" className={`pro-btn ${task.status === "assigned" ? "pro-btn-secondary" : "pro-btn-primary"} min-h-11`} disabled={taskBusy(task.id)} onClick={() => void send({ action: "complete", taskId: task.id }, { en: "Marked as done.", bn: "সম্পন্ন বলে চিহ্নিত।" })}><Check size={18} aria-hidden="true" /> {t(taskBusy(task.id) ? { en: "Working…", bn: "কাজ হচ্ছে…" } : { en: "Mark as done", bn: "সম্পন্ন করেছি" })}</button>
            </div>)}
          </div>
        </li>)}
            </ul>
          </section>;
        })}
      </div>
      <aside className={styles.dtAside} aria-label={t({ en: "Supporter summary", bn: "সহায়তাকারীর সারাংশ" })}>
        <h3>{t({ en: "Your next tasks", bn: "আপনার পরের কাজ" })}</h3>
        <ol className={styles.supporterNext}>{visible.filter(task => (task.status === "assigned" || task.status === "acknowledged") && task.connectionActive)
          .sort((a, b) => Number(b.priority === "urgent") - Number(a.priority === "urgent") || Date.parse(a.dueAt ?? "9999") - Date.parse(b.dueAt ?? "9999") || Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 3).map((task, index) => <li key={task.id}>
          <span aria-hidden="true">{(index + 1).toLocaleString(language === "bn" ? "bn-BD" : "en-GB")}</span><div>
          <a className={styles.textLink} href={`#${id}-task-${task.id}`}>{t(kindWords[task.kind])}</a>
          <p className={styles.meta}>{t(role === "supporter" ? supporterStatusWords[task.status] : statusWords[task.status])}</p>
        </div></li>)}</ol>
        {eligible.length > 0 && <dl>
          {eligible.map(connection => <div key={connection.id}><dt>{connection.motherName}</dt>
            <dd>{t({ en: "Access ends", bn: "অনুমতি শেষ" })} <time dateTime={connection.expiresAt}>{when.format(new Date(connection.expiresAt))}</time></dd></div>)}
        </dl>}
        <p className={styles.meta}><Lock size={16} aria-hidden="true" /> {t({ en: "Only these tasks, their timing and urgency, and notes she chose to share are visible to you — never her records, diary or location.", bn: "শুধু এই কাজ, সময়, জরুরি মাত্রা আর তিনি শেয়ার করা নোট আপনি দেখেন — তাঁর রেকর্ড, ডায়েরি বা অবস্থান কখনও নয়।" })}</p>
      </aside></div>}
    </section>
  );
}

function SupporterHeader({ tasks, connections, now, anchorId }: { tasks: SupportTask[]; connections: SupporterConnection[]; now: number; anchorId: string }) {
  const { t, language } = useLanguage();
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const num = (value: number) => new Intl.NumberFormat(locale).format(value);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Dhaka" });
  const newest = tasks.filter(task => task.status === "assigned" && task.connectionActive).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const isNew = newest ? now - Date.parse(newest.createdAt) < 24 * 3600_000 : false;
  const open = tasks.filter(task => (task.status === "assigned" || task.status === "acknowledged") && task.connectionActive && !task.archivedAt);
  const count = (status: SupportTask["status"]) => tasks.filter(task => task.status === status && !task.archivedAt).length;
  const total = tasks.filter(task => !task.archivedAt).length;
  // Overview design (user prototype) with her real tasks; every existing
  // task feature below is unchanged. Connection expiry and the newest-task
  // notice from the old header stay, under the cards.
  return <OverviewRoot>
    <OverviewHero
      title={t({ en: "Your tasks", bn: "আপনার দায়িত্বের কাজ" })}
      sub={t({ en: "See the tasks and notes the mother chose to share with you.", bn: "মা যে কাজ ও নোট আপনাকে দেখাতে বেছে নিয়েছেন, শুধু সেগুলো এখানে।" })}
      cta={{ label: t({ en: "See your tasks", bn: "কাজগুলো দেখুন" }), href: `#${anchorId}` }}
      ringNum={num(open.length)}
      ringUnit={t({ en: "tasks left", bn: "বাকি কাজ" })}
      ringPct={total ? (count("completed") / total) * 100 : 0}
    />
    <OverviewStats stats={[
      { label: t({ en: "New for you", bn: "আপনার জন্য নতুন" }), value: num(count("assigned")), note: t({ en: "Not seen yet", bn: "এখনও দেখেননি" }), href: `#${anchorId}` },
      { label: t({ en: "Seen", bn: "দেখেছেন" }), value: num(count("acknowledged")), note: t({ en: "Still to do", bn: "এখনও বাকি" }), href: `#${anchorId}` },
      { label: t({ en: "Done", bn: "সম্পন্ন" }), value: num(count("completed")), note: t({ en: "Marked done by you", bn: "আপনি সম্পন্ন বলেছেন" }), href: `#${anchorId}` },
      { label: t({ en: "Mothers connected", bn: "যুক্ত মা" }), value: num(connections.length), note: connections[0] ? connections[0].motherName : t({ en: "None yet", bn: "এখনও কেউ নন" }), href: "/account" },
    ]} />
    <OverviewRow>
      <OverviewModuleCards cards={[
        { mod: "Poth", main: t({ en: "Find care", bn: "সেবা খুঁজুন" }), note: t({ en: "Prepare before you go", bn: "যাওয়ার আগে প্রস্তুতি" }), href: "/account/poth" },
        { mod: "Bondhon", main: t({ en: "Your account", bn: "আপনার অ্যাকাউন্ট" }), note: t({ en: "Connections and sign-out", bn: "সংযোগ ও সাইন আউট" }), href: "/account" },
        { mod: "Adapt", main: t({ en: "Make it yours", bn: "নিজের মতো সাজান" }), note: t({ en: "Language, larger text, read aloud", bn: "ভাষা, বড় লেখা, পড়ে শোনানো" }), href: "/accessibility" },
      ]} />
    </OverviewRow>
    {connections.length > 0 && <div className={styles.supporterMeta} style={{ marginTop: "1rem" }}>{connections.map(connection =>
      <p key={connection.id}><strong>{connection.motherName}</strong> · {t({ en: "Access ends", bn: "অনুমতি শেষ" })} <time dateTime={connection.expiresAt}>{date.format(new Date(connection.expiresAt))}</time></p>
    )}</div>}
    {newest && <p className={styles.supporterNotice} style={{ marginTop: "1rem" }}>
      <strong>{t(isNew ? { en: "New task", bn: "নতুন কাজ" } : { en: "Waiting task", bn: "অপেক্ষমাণ কাজ" })}:</strong> {t(kindWords[newest.kind])} · <time dateTime={newest.createdAt}>{date.format(new Date(newest.createdAt))}</time>
    </p>}
    <OverviewFooter safetyHref="/account/safety" />
  </OverviewRoot>;
}
