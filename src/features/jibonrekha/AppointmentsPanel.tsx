"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AppCard } from "@/components/ui/AppCard";
import { useLanguage } from "@/i18n/use-language";
import { appointmentPurposes, defaultAppointmentPurpose, type AppointmentPurpose, type AppointmentStatus } from "@/lib/appointments/appointments-core";
import { deriveStageOn } from "./motherhood-stage";
import { ui } from "./jibonrekha-ui";

/**
 * Planned appointments (M6): the mother-facing UI for /api/appointments.
 * Reuses the account-page AppCard (MembershipPanel pattern) and the
 * Jibonrekha control grammar (ui.input / ui.field / ui.primary /
 * ui.secondary / ui.tag) exactly — no new design.
 *
 * Honest limits, stated in the panel itself: this is her own plan, not a
 * booking with any facility; no ANC/PNC/EPI schedule is calculated (those
 * stay pending verification), she enters a date she chose or that was
 * documented; a reminder is checked once a day (daily cron, about 08:00
 * Asia/Dhaka) so it can arrive late, and delivery depends on her
 * notification setup — it is never guaranteed.
 */

type Appointment = {
  id: string;
  subject: "mother" | "baby";
  pregnancy_id: string | null;
  baby_id: string | null;
  purpose: AppointmentPurpose;
  scheduled_at: string;
  place_note: string | null;
  note: string | null;
  status: AppointmentStatus;
  remind_at: string | null;
  reminder_sent_at: string | null;
};

type Baby = { id: string; label: string; pregnancy_id?: string | null; birth_date?: string | null };
type Pregnancy = { id: string; estimated_due_date: string | null; last_menstrual_period_date: string | null; status?: string | null; outcome?: string | null; ended_on?: string | null };

const purposeLabels: Record<AppointmentPurpose, { en: string; bn: string }> = {
  anc: { en: "ANC visit (pregnancy check-up)", bn: "এএনসি সাক্ষাৎ (গর্ভকালীন পরীক্ষা)" },
  pnc: { en: "Postnatal check-up (PNC)", bn: "প্রসব-পরবর্তী পরীক্ষা (পিএনসি)" },
  baby_checkup: { en: "Baby check-up", bn: "শিশুর চেকআপ" },
  vaccination: { en: "Maternal vaccination", bn: "মায়ের টিকা" },
  lab_recheck: { en: "Laboratory recheck", bn: "ল্যাব পরীক্ষা আবার" },
  immunization: { en: "Baby immunization", bn: "শিশুর টিকা" },
  follow_up: { en: "Follow-up", bn: "ফলোআপ" },
  other: { en: "Other", bn: "অন্যান্য" },
};

const statusLabels: Record<AppointmentStatus, { en: string; bn: string }> = {
  planned: { en: "Planned", bn: "পরিকল্পিত" },
  done: { en: "Done", bn: "হয়ে গেছে" },
  missed: { en: "Missed", bn: "যাওয়া হয়নি" },
  cancelled: { en: "Cancelled", bn: "বাতিল" },
};

type LoadState =
  | { kind: "loading" }
  | { kind: "not-configured" }
  | { kind: "error" }
  | { kind: "ready"; appointments: Appointment[]; babies: Baby[] };

export function AppointmentsPanel() {
  const { language, t } = useLanguage();
  const id = useId();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [subject, setSubject] = useState<"mother" | "baby">("mother");
  const [babyId, setBabyId] = useState("");
  const [purpose, setPurpose] = useState<AppointmentPurpose>("anc");
  const [scheduledAt, setScheduledAt] = useState("");
  const [remindAt, setRemindAt] = useState("");
  const [placeNote, setPlaceNote] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ error: boolean; message: { en: string; bn: string } } | null>(null);
  const purposeTouched = useRef(false);

  const load = useCallback(() => {
    void (async () => {
      try {
        const [appointmentsRes, recordsRes] = await Promise.all([
          fetch("/api/appointments", { cache: "no-store" }),
          fetch("/api/jibonrekha", { cache: "no-store" }).catch(() => null),
        ]);
        const data = await appointmentsRes.json().catch(() => null) as
          | { configured?: boolean; appointments?: Appointment[] }
          | null;
        if (appointmentsRes.status === 503 && data?.configured === false) {
          setState({ kind: "not-configured" });
          return;
        }
        if (!appointmentsRes.ok || !Array.isArray(data?.appointments)) {
          setState({ kind: "error" });
          return;
        }
        let babies: Baby[] = [];
        if (recordsRes?.ok) {
          const records = await recordsRes.json().catch(() => null) as { babies?: Baby[]; pregnancies?: Pregnancy[] } | null;
          if (Array.isArray(records?.babies)) babies = records.babies;
          // Start the form at her stage's visit type (PNC after birth,
          // baby check-up in early motherhood) unless she already chose.
          if (records && !purposeTouched.current) {
            const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
            const stage = deriveStageOn(today, {
              pregnancies: records.pregnancies ?? [],
              babies: babies.map(baby => ({ id: baby.id, pregnancy_id: baby.pregnancy_id ?? null, birth_date: baby.birth_date ?? null })),
            }).stage;
            setPurpose(defaultAppointmentPurpose(stage));
          }
        }
        setState({ kind: "ready", appointments: data.appointments, babies });
      } catch {
        setState({ kind: "error" });
      }
    })();
  }, []);

  useEffect(() => { load(); }, [load]);

  const when = (iso: string) => new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka",
  }).format(new Date(iso));

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (saving || state.kind !== "ready") return;
    const fail = (message: { en: string; bn: string }) => setFeedback({ error: true, message });
    if (!scheduledAt) return fail({ en: "Choose the appointment date and time.", bn: "সাক্ষাতের তারিখ ও সময় বেছে নিন।" });
    if (subject === "baby" && !babyId) return fail({ en: "Choose which baby this appointment is for.", bn: "কোন শিশুর সাক্ষাৎ, তা বেছে নিন।" });
    const scheduled = new Date(scheduledAt);
    const remind = remindAt ? new Date(remindAt) : null;
    if (Number.isNaN(scheduled.getTime()) || (remind && Number.isNaN(remind.getTime())))
      return fail({ en: "Check the date and time.", bn: "তারিখ ও সময় দেখে নিন।" });
    if (remind && remind.getTime() > scheduled.getTime())
      return fail({ en: "The reminder must be at or before the appointment.", bn: "মনে করিয়ে দেওয়ার সময় সাক্ষাতের আগে বা একই সময়ে হতে হবে।" });
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          subject,
          pregnancyId: null,
          babyId: subject === "baby" ? babyId : null,
          purpose,
          scheduledAt: scheduled.toISOString(),
          placeNote: placeNote.trim() || null,
          note: note.trim() || null,
          remindAt: remind ? remind.toISOString() : null,
        }),
      });
      const data = await res.json().catch(() => null) as { appointment?: Appointment; configured?: boolean } | null;
      if (res.status === 503 && data?.configured === false) {
        setState({ kind: "not-configured" });
        return;
      }
      if (!res.ok || !data?.appointment) {
        fail({ en: "The appointment could not be saved. Nothing was saved — check the fields and try again.", bn: "সাক্ষাৎ সংরক্ষণ করা যায়নি। কিছুই সংরক্ষিত হয়নি — তথ্য দেখে আবার চেষ্টা করুন।" });
        return;
      }
      const saved = data.appointment;
      setState(current => current.kind === "ready"
        ? { ...current, appointments: [...current.appointments, saved].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)) }
        : current);
      setScheduledAt(""); setRemindAt(""); setPlaceNote(""); setNote("");
      setFeedback({ error: false, message: { en: "Planned appointment saved. This is your own plan — it does not book anything with a facility.", bn: "পরিকল্পিত সাক্ষাৎ সংরক্ষিত হয়েছে। এটি আপনার নিজের পরিকল্পনা — কোনো প্রতিষ্ঠানে বুকিং হয়নি।" } });
    } catch {
      fail({ en: "The appointment could not be saved. Nothing was saved — try again.", bn: "সাক্ষাৎ সংরক্ষণ করা যায়নি। কিছুই সংরক্ষিত হয়নি — আবার চেষ্টা করুন।" });
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(appointment: Appointment, status: AppointmentStatus) {
    if (busyId) return;
    setBusyId(appointment.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/appointments", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: appointment.id, status }),
      });
      const data = await res.json().catch(() => null) as { appointment?: Appointment } | null;
      if (!res.ok || !data?.appointment) {
        setFeedback({ error: true, message: { en: "That change could not be saved. Reload and try again.", bn: "পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার লোড করে চেষ্টা করুন।" } });
        return;
      }
      const updated = data.appointment;
      setState(current => current.kind === "ready"
        ? { ...current, appointments: current.appointments.map(item => item.id === updated.id ? updated : item) }
        : current);
      setFeedback({ error: false, message: { en: "Appointment updated.", bn: "সাক্ষাৎ হালনাগাদ হয়েছে।" } });
    } catch {
      setFeedback({ error: true, message: { en: "That change could not be saved. Try again.", bn: "পরিবর্তনটি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।" } });
    } finally {
      setBusyId(null);
    }
  }

  const planned = state.kind === "ready" ? state.appointments.filter(item => item.status === "planned") : [];
  const finished = state.kind === "ready" ? state.appointments.filter(item => item.status !== "planned") : [];
  const babyLabel = (appointment: Appointment) =>
    state.kind === "ready" ? state.babies.find(baby => baby.id === appointment.baby_id)?.label : undefined;

  const row = (appointment: Appointment) => (
    <li key={appointment.id} className="grid gap-2 rounded-field border border-pro-border bg-pro-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{t(purposeLabels[appointment.purpose])}</span>
        <span className={ui.tag}>{t(statusLabels[appointment.status])}</span>
        <span className={ui.tag}>{appointment.subject === "baby"
          ? (babyLabel(appointment) ?? t({ en: "Baby", bn: "শিশু" }))
          : t({ en: "Mother", bn: "মা" })}</span>
      </div>
      <p><time dateTime={appointment.scheduled_at}>{when(appointment.scheduled_at)}</time>
        {appointment.place_note ? <> · {appointment.place_note}</> : null}</p>
      {appointment.note && <p className="text-pro-muted">{appointment.note}</p>}
      {appointment.remind_at && (
        <p className="text-sm text-pro-muted">
          {t({ en: "Reminder asked for", bn: "মনে করিয়ে দিতে বলা হয়েছে" })}: <time dateTime={appointment.remind_at}>{when(appointment.remind_at)}</time>
          {appointment.reminder_sent_at
            ? <> · {t({ en: "reminder attempt made", bn: "মনে করিয়ে দেওয়ার চেষ্টা হয়েছে" })}</>
            : <> · {t({ en: "checked once a day, delivery not guaranteed", bn: "দিনে একবার দেখা হয়, পৌঁছানো নিশ্চিত নয়" })}</>}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {appointment.status === "planned" && <>
          <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busyId === appointment.id}
            onClick={() => void changeStatus(appointment, "done")}>
            {t({ en: "Mark done", bn: "হয়ে গেছে" })}
          </button>
          <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busyId === appointment.id}
            onClick={() => void changeStatus(appointment, "missed")}>
            {t({ en: "Mark missed", bn: "যাওয়া হয়নি" })}
          </button>
          <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busyId === appointment.id}
            onClick={() => void changeStatus(appointment, "cancelled")}>
            {t({ en: "Cancel plan", bn: "পরিকল্পনা বাতিল" })}
          </button>
        </>}
        {appointment.status !== "planned" && (
          <button type="button" className={`${ui.secondary} ${ui.small}`} disabled={busyId === appointment.id}
            onClick={() => void changeStatus(appointment, "planned")}>
            {t({ en: "Plan again", bn: "আবার পরিকল্পনা করুন" })}
          </button>
        )}
      </div>
    </li>
  );

  return (
    <AppCard as="section" className="mt-6 grid gap-3" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-semibold">
        {t({ en: "Planned appointments", bn: "পরিকল্পিত সাক্ষাৎ" })}
      </h2>
      <p className="text-pro-muted">
        {t({
          en: "Plan a visit for yourself or your baby and, if you want, ask for a reminder. This is your own plan — PROHOR does not book anything with a facility, and it does not calculate ANC, PNC or vaccine (EPI) dates for you: enter a date you chose or that was documented for you. Reminders are checked once a day (about 8 in the morning, Dhaka time), so one can arrive late, and delivery depends on your notification setup — it is never guaranteed.",
          bn: "নিজের বা শিশুর সাক্ষাতের পরিকল্পনা করুন, চাইলে মনে করিয়ে দিতেও বলুন। এটি আপনার নিজের পরিকল্পনা — প্রহর কোনো প্রতিষ্ঠানে বুকিং করে না, আর এএনসি, পিএনসি বা টিকার (ইপিআই) তারিখও হিসাব করে দেয় না: নিজের বাছাই করা বা নথিতে থাকা তারিখ লিখুন। মনে করিয়ে দেওয়া দিনে একবার দেখা হয় (ঢাকার সময় সকাল প্রায় ৮টায়), তাই দেরি হতে পারে, আর পৌঁছানো আপনার নোটিফিকেশন সেটআপের ওপর নির্ভর করে — কখনও নিশ্চিত নয়।",
        })}
      </p>

      {feedback && (
        <p role={feedback.error ? "alert" : "status"}
          className={feedback.error
            ? "rounded-field border border-pro-danger bg-pro-danger-soft p-4 font-semibold text-pro-danger"
            : "rounded-field border border-pro-border bg-pro-surface p-4 font-semibold"}>
          {t(feedback.message)}
        </p>
      )}

      {state.kind === "loading" && (
        <p role="status" className="text-pro-muted">{t({ en: "Loading your planned appointments…", bn: "আপনার পরিকল্পিত সাক্ষাৎ লোড হচ্ছে…" })}</p>
      )}
      {state.kind === "not-configured" && (
        <p role="status" className="rounded-field border border-pro-border bg-pro-surface p-4">
          {t({ en: "Planned appointments are not switched on yet, so nothing can be saved here yet. Your visit records keep working as before.", bn: "পরিকল্পিত সাক্ষাৎ এখনও চালু হয়নি, তাই এখানে এখন কিছু সংরক্ষণ করা যাবে না। আপনার সাক্ষাতের রেকর্ড আগের মতোই কাজ করবে।" })}
        </p>
      )}
      {state.kind === "error" && (
        <div className="grid gap-2">
          <p role="alert" className="rounded-field border border-pro-danger bg-pro-danger-soft p-4 font-semibold text-pro-danger">
            {t({ en: "Your planned appointments could not be loaded.", bn: "আপনার পরিকল্পিত সাক্ষাৎ লোড করা যায়নি।" })}
          </p>
          <button type="button" className={`${ui.secondary} justify-self-start`} onClick={() => { setState({ kind: "loading" }); load(); }}>
            {t({ en: "Try again", bn: "আবার চেষ্টা করুন" })}
          </button>
        </div>
      )}

      {state.kind === "ready" && <>
        {planned.length === 0
          ? <p className="text-pro-muted">{t({ en: "No planned appointments yet. Add one below.", bn: "এখনও কোনো পরিকল্পিত সাক্ষাৎ নেই। নিচে একটি যোগ করুন।" })}</p>
          : <ul className="grid gap-3">{planned.map(row)}</ul>}
        {finished.length > 0 && <>
          <h3 className="font-semibold">{t({ en: "Done, missed or cancelled", bn: "হয়ে গেছে, যাওয়া হয়নি বা বাতিল" })}</h3>
          <ul className="grid gap-3">{finished.map(row)}</ul>
        </>}

        <form className="grid gap-3" onSubmit={event => void create(event)}>
          <h3 className="font-semibold">{t({ en: "Plan a new appointment", bn: "নতুন সাক্ষাতের পরিকল্পনা করুন" })}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={ui.field} htmlFor={`${id}-subject`}>
              {t({ en: "Whose appointment?", bn: "কার সাক্ষাৎ?" })}
              <select id={`${id}-subject`} className={ui.input} value={subject}
                onChange={event => setSubject(event.target.value as "mother" | "baby")}>
                <option value="mother">{t({ en: "Mother", bn: "মা" })}</option>
                <option value="baby">{t({ en: "Baby", bn: "শিশু" })}</option>
              </select>
            </label>
            {subject === "baby" && (
              <label className={ui.field} htmlFor={`${id}-baby`}>
                {t({ en: "Which baby?", bn: "কোন শিশু?" })}
                <select id={`${id}-baby`} className={ui.input} value={babyId} required
                  onChange={event => setBabyId(event.target.value)}>
                  <option value="">{t({ en: "Choose a baby record", bn: "শিশুর রেকর্ড বেছে নিন" })}</option>
                  {state.babies.map(baby => <option key={baby.id} value={baby.id}>{baby.label}</option>)}
                </select>
                {state.babies.length === 0 && (
                  <span className={ui.hint}>{t({ en: "No baby record yet — add one in Jibonrekha first, then plan the baby's appointment here.", bn: "এখনও শিশুর রেকর্ড নেই — আগে জীবনরেখায় যোগ করুন, তারপর এখানে শিশুর সাক্ষাতের পরিকল্পনা করুন।" })}</span>
                )}
              </label>
            )}
            <label className={ui.field} htmlFor={`${id}-purpose`}>
              {t({ en: "Appointment type", bn: "সাক্ষাতের ধরন" })}
              <select id={`${id}-purpose`} className={ui.input} value={purpose}
                onChange={event => { purposeTouched.current = true; setPurpose(event.target.value as AppointmentPurpose); }}>
                {appointmentPurposes.map(value => (
                  <option key={value} value={value}>{t(purposeLabels[value])}</option>
                ))}
              </select>
            </label>
            <label className={ui.field} htmlFor={`${id}-when`}>
              {t({ en: "Date and time", bn: "তারিখ ও সময়" })}
              <input id={`${id}-when`} type="datetime-local" required className={ui.input}
                value={scheduledAt} onChange={event => setScheduledAt(event.target.value)} />
            </label>
            <label className={ui.field} htmlFor={`${id}-remind`}>
              {t({ en: "Remind me at (optional)", bn: "মনে করিয়ে দিন (ইচ্ছে হলে)" })}
              <input id={`${id}-remind`} type="datetime-local" className={ui.input}
                value={remindAt} onChange={event => setRemindAt(event.target.value)} />
              <span className={ui.hint}>{t({ en: "Checked once a day, about 8am Dhaka time — it can arrive late and is not guaranteed.", bn: "দিনে একবার দেখা হয়, ঢাকার সময় সকাল প্রায় ৮টায় — দেরি হতে পারে, নিশ্চিত নয়।" })}</span>
            </label>
            <label className={ui.field} htmlFor={`${id}-place`}>
              {t({ en: "Place (optional)", bn: "জায়গা (ইচ্ছে হলে)" })}
              <input id={`${id}-place`} type="text" maxLength={300} className={ui.input}
                value={placeNote} onChange={event => setPlaceNote(event.target.value)} />
            </label>
          </div>
          <label className={ui.field} htmlFor={`${id}-note`}>
            {t({ en: "Note (optional)", bn: "নোট (ইচ্ছে হলে)" })}
            <textarea id={`${id}-note`} maxLength={2000} rows={3} className={ui.input}
              value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <button type="submit" className={`${ui.primary} justify-self-start`} disabled={saving}>
            {saving
              ? t({ en: "Saving…", bn: "সংরক্ষণ হচ্ছে…" })
              : t({ en: "Save planned appointment", bn: "পরিকল্পিত সাক্ষাৎ সংরক্ষণ করুন" })}
          </button>
        </form>
      </>}
    </AppCard>
  );
}
