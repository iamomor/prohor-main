"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { useLanguage } from "@/i18n/use-language";
import type { SupporterConnection } from "@/lib/contracts/account";
import { supportTaskKinds, supportTaskListSchema, type SupportTask } from "@/lib/contracts/support-tasks";

type Words = { en: string; bn: string };
const kindWords: Record<(typeof supportTaskKinds)[number], Words> = {
  transport: { en: "Arrange transport", bn: "যানবাহনের ব্যবস্থা" },
  hospital_bag: { en: "Help pack the hospital bag", bn: "হাসপাতালের ব্যাগ গোছাতে সাহায্য" },
  appointment_logistics: { en: "Help with a visit (travel, waiting, childcare)", bn: "ভিজিটে সাহায্য (যাতায়াত, অপেক্ষা, বাচ্চা দেখা)" },
  daily_help: { en: "Help with everyday work", bn: "দৈনন্দিন কাজে সাহায্য" },
  review_plan_item: { en: "Look at one part of my birth plan with me", bn: "আমার প্রসব-পরিকল্পনার একটি অংশ একসাথে দেখা" },
};
const statusWords: Record<SupportTask["status"], Words> = {
  assigned: { en: "Asked · not yet seen", bn: "বলা হয়েছে · এখনও দেখেননি" },
  acknowledged: { en: "Seen by supporter", bn: "সহায়ক দেখেছেন" },
  completed: { en: "Marked done by supporter", bn: "সহায়ক সম্পন্ন বলেছেন" },
  cancelled: { en: "Cancelled by you", bn: "আপনি বাতিল করেছেন" },
};
const errorWords: Record<string, Words> = {
  "access-denied": { en: "This supporter can't take tasks now. The connection needs to be accepted, active and include care coordination.", bn: "এই সহায়ক এখন কাজ নিতে পারবেন না। সংযোগটি গ্রহণ করা, সক্রিয় ও সেবা-সমন্বয়ের অনুমতিসহ হতে হবে।" },
  "already-done": { en: "This task has already changed. The list has been refreshed.", bn: "এই কাজটি আগেই বদলেছে। তালিকা নতুন করে আনা হয়েছে।" },
  "invalid-input": { en: "Check the task type and keep the note under 300 characters.", bn: "কাজের ধরন দেখুন এবং নোট ৩০০ অক্ষরের মধ্যে রাখুন।" },
  "session-required": { en: "Please sign in again.", bn: "আবার সাইন ইন করুন।" },
};
const fallbackError: Words = { en: "Could not reach PROHOR. Nothing was changed.", bn: "প্রহরে পৌঁছানো গেল না। কিছু বদলায়নি।" };

/** Practical support tasks. Mother asks and cancels; supporter marks seen and done. The server enforces all of it. */
export function SupportTasksPanel({ role, connections }: { role: "mother" | "supporter"; connections: SupporterConnection[] }) {
  const { t, language } = useLanguage();
  const id = useId();
  const [tasks, setTasks] = useState<SupportTask[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: Words } | null>(null);
  const eligible = connections.filter(c => c.status === "active" && c.scopes.includes("care_coordination"));
  const [connectionId, setConnectionId] = useState("");
  const [kind, setKind] = useState<(typeof supportTaskKinds)[number]>("transport");
  const [note, setNote] = useState("");
  const chosenConnection = connectionId || eligible[0]?.id || "";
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

  async function send(payload: Record<string, unknown>, done: Words) {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/support-tasks", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json().catch(() => ({})) as { code?: string };
      if (response.ok) { setMessage({ tone: "ok", text: done }); if (payload.action === "assign") setNote(""); }
      else setMessage({ tone: "error", text: errorWords[body.code ?? ""] ?? fallbackError });
    } catch { setMessage({ tone: "error", text: fallbackError }); }
    await load();
    setBusy(false);
  }

  const visible = (tasks ?? []).filter(task => role === "mother" ? task.mine : !task.mine);
  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-4 rounded-card border border-pro-border bg-pro-elevated p-4 sm:p-6">
      <header className="grid gap-1">
        <h2 id={`${id}-title`} className="text-xl font-semibold">{t({ en: "Practical help", bn: "ব্যবহারিক সাহায্য" })}</h2>
        <p className="text-sm text-pro-muted">{t(role === "mother"
          ? { en: "Ask a supporter for practical help. They see only the task and your note, never your health records, diary or location.", bn: "সহায়কের কাছে ব্যবহারিক সাহায্য চান। তিনি শুধু কাজ আর আপনার নোট দেখবেন; আপনার স্বাস্থ্য রেকর্ড, ডায়েরি বা অবস্থান নয়।" }
          : { en: "Tasks a mother asked of you. You see them only while she keeps your connection active.", bn: "একজন মা আপনাকে যে কাজগুলো দিয়েছেন। সংযোগ সক্রিয় থাকলেই শুধু দেখতে পাবেন।" })}</p>
      </header>

      {role === "mother" && (eligible.length === 0
        ? <p className="rounded-field bg-pro-surface p-3 text-sm">{t({ en: "No supporter can take tasks yet. Invite one with the care-coordination permission and wait for them to accept.", bn: "এখনও কোনো সহায়ক কাজ নিতে পারবেন না। সেবা-সমন্বয়ের অনুমতি দিয়ে কাউকে আমন্ত্রণ জানান এবং তিনি গ্রহণ করা পর্যন্ত অপেক্ষা করুন।" })}</p>
        : <form className="grid gap-3 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); void send({ action: "assign", connectionId: chosenConnection, kind, note: note.trim() || undefined }, { en: "Task saved. Your supporter will see it when they open PROHOR; no message was sent.", bn: "কাজটি রাখা হয়েছে। সহায়ক প্রহর খুললে দেখবেন; কোনো বার্তা পাঠানো হয়নি।" }); }}>
          <label className="grid gap-1 text-sm font-semibold">{t({ en: "Supporter", bn: "সহায়ক" })}
            <select className="pro-input min-h-11" value={chosenConnection} onChange={e => setConnectionId(e.target.value)}>{eligible.map(c => <option key={c.id} value={c.id}>{c.supporterName}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold">{t({ en: "Task", bn: "কাজ" })}
            <select className="pro-input min-h-11" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>{supportTaskKinds.map(k => <option key={k} value={k}>{t(kindWords[k])}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-semibold sm:col-span-2">{t({ en: "Note (optional, no health details needed)", bn: "নোট (ঐচ্ছিক, স্বাস্থ্যের তথ্য লাগবে না)" })}
            <textarea className="pro-input min-h-20" maxLength={300} value={note} onChange={e => setNote(e.target.value)} /></label>
          <button type="submit" className="pro-btn pro-btn-primary w-fit" disabled={busy || !chosenConnection}>{t({ en: "Ask for this help", bn: "এই সাহায্য চান" })}</button>
        </form>)}

      <p role="status" aria-live="polite" className={message?.tone === "error" ? "text-sm text-pro-danger" : "text-sm"}>{message ? t(message.text) : ""}</p>

      {tasks === null && !loadFailed && <p className="text-sm text-pro-muted">{t({ en: "Loading tasks…", bn: "কাজগুলো আনা হচ্ছে…" })}</p>}
      {loadFailed && <p className="text-sm text-pro-danger">{t({ en: "Tasks could not be loaded. Nothing was changed.", bn: "কাজগুলো আনা গেল না। কিছু বদলায়নি।" })} <button type="button" className="pro-btn pro-btn-secondary min-h-11" onClick={() => void load()}>{t({ en: "Try again", bn: "আবার চেষ্টা" })}</button></p>}
      {tasks !== null && visible.length === 0 && <p className="text-sm text-pro-muted">{t({ en: "No tasks yet.", bn: "এখনও কোনো কাজ নেই।" })}</p>}
      {visible.length > 0 && <ul className="grid divide-y divide-pro-border rounded-field border border-pro-border">
        {visible.map(task => <li key={task.id} className="grid gap-2 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">{t(kindWords[task.kind])}</p>
            <p className="text-sm">{t(statusWords[task.status])}{task.status === "completed" && task.completedAt ? ` · ${when.format(new Date(task.completedAt))}` : ""}</p>
          </div>
          {task.note && <p className="text-sm [overflow-wrap:anywhere]">{task.note}</p>}
          <p className="text-xs text-pro-muted">{nameOf(task.connectionId)}{nameOf(task.connectionId) ? " · " : ""}{t({ en: "Asked", bn: "বলা হয়েছে" })} {when.format(new Date(task.createdAt))}
            {role === "mother" && !task.connectionActive && ` · ${t({ en: "supporter no longer has access", bn: "সহায়কের আর অনুমতি নেই" })}`}</p>
          <div className="flex flex-wrap gap-2">
            {role === "supporter" && task.status === "assigned" && <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy} onClick={() => void send({ action: "acknowledge", taskId: task.id }, { en: "Marked as seen.", bn: "দেখেছেন বলে চিহ্নিত।" })}>{t({ en: "I've seen this", bn: "দেখেছি" })}</button>}
            {role === "supporter" && ["assigned", "acknowledged"].includes(task.status) && <button type="button" className="pro-btn pro-btn-primary min-h-11" disabled={busy} onClick={() => void send({ action: "complete", taskId: task.id }, { en: "Marked as done.", bn: "সম্পন্ন বলে চিহ্নিত।" })}>{t({ en: "Mark done", bn: "সম্পন্ন" })}</button>}
            {role === "mother" && ["assigned", "acknowledged"].includes(task.status) && <button type="button" className="pro-btn pro-btn-secondary min-h-11" disabled={busy} onClick={() => void send({ action: "cancel", taskId: task.id }, { en: "Task cancelled.", bn: "কাজটি বাতিল হয়েছে।" })}>{t({ en: "Cancel task", bn: "কাজ বাতিল" })}</button>}
          </div>
        </li>)}
      </ul>}
    </section>
  );
}
