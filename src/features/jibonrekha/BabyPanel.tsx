"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CalendarPlus, Plus, X } from "lucide-react";
import { AppDialog } from "@/components/ui/AppDialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { deleteObservation, observationDeleteError } from "./observation-delete";
import { DailyBars } from "./google-health/TrendBars";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";
import { localDateIn } from "./day-status";
import { AreaGrid, RailBlock, RailRow, RailSoft } from "./studio/ModuleShell";
import { accountSourceLabel } from "./account-provenance";
import { babyDay, EPI_SCHEDULE, growthRows, milestoneRows, newbornQuestionHref, newbornQuestions, rowsFor, vaccineRecords, type BabyRow } from "./newborn";

type Baby = { id: string; label: string; birth_date: string | null };
type Visit = { id: string; subject: "mother" | "baby"; baby_id: string | null; occurred_at: string; place_note: string | null; note?: string | null };
type Observation = BabyRow & { source?: string; verification?: string };
type Props = {
  babies: readonly Baby[];
  babyId: string;
  observations: readonly Observation[];
  visits: readonly Visit[];
  now: number;
  healthTab?: BabyTab;
  onHealthTab?: (tab: BabyTab) => void;
  initialLogKind?: LogKind | null;
  onSaved: () => void;
  onRecordVisit: (babyId: string) => void;
  onAddTemperature?: (babyId: string) => void;
};

export type LogKind = "feeding-min" | "feeding-mL" | "sleep" | "diaper_wet" | "diaper_dirty";
const logKinds: Record<LogKind, { kind: string; unit: string; label: [string, string] }> = {
  "feeding-min": { kind: "feeding", unit: "min", label: ["Feed (minutes)", "খাওয়ানো (মিনিট)"] },
  "feeding-mL": { kind: "feeding", unit: "mL", label: ["Feed (mL)", "খাওয়ানো (মি.লি.)"] },
  sleep: { kind: "sleep", unit: "min", label: ["Sleep (minutes)", "ঘুম (মিনিট)"] },
  diaper_wet: { kind: "diaper_wet", unit: "{count}", label: ["Wet diapers", "ভেজা ডায়াপার"] },
  diaper_dirty: { kind: "diaper_dirty", unit: "{count}", label: ["Dirty diapers", "ময়লা ডায়াপার"] },
};
const growthKinds: Record<"weight" | "length" | "head_circumference", { units: readonly string[]; label: [string, string] }> = { weight: { units: ["kg", "g"], label: ["Weight", "ওজন"] }, length: { units: ["cm"], label: ["Length", "দৈর্ঘ্য"] }, head_circumference: { units: ["cm"], label: ["Head circumference", "মাথার পরিধি"] } };

export type BabyTab = "today" | "growth" | "vax" | "mile" | "visit";
const babyTabs: readonly [BabyTab, string, string][] = [["today", "Today", "আজ"], ["growth", "Growth", "বৃদ্ধি"], ["vax", "Vaccines", "টিকা"], ["mile", "Milestones", "মাইলফলক"], ["visit", "Visits & learning", "ভিজিট ও জানার বিষয়"]];

// Asia/Dhaka wall clock (UTC+6, no DST), whatever the device timezone is.
const localInput = (now: number) => new Date(now + 6 * 3600000).toISOString().slice(0, 16);
const toLatinDigits = (value: string) => value.replace(/[০-৯]/gu, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));

/** My Baby: the selected child's own record. It never shows the mother's or another child's measurements. */
export function BabyPanel({ babies, babyId, observations, visits, now, healthTab, onHealthTab, initialLogKind = null, onSaved, onRecordVisit, onAddTemperature }: Props) {
  const t = useL();
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const dateText = (iso: string) => new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(iso));
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localTab, setLocalTab] = useState<BabyTab>("today");
  const tab = healthTab ?? localTab;
  const setTab = onHealthTab ?? setLocalTab;
  const [logKind, setLogKind] = useState<LogKind | null>(initialLogKind);
  const [logReturnFocus, setLogReturnFocus] = useState<HTMLElement | null>(null);
  const logForm = useRef<HTMLFormElement>(null);
  const logTrigger = useRef<HTMLButtonElement>(null);
  const keys = useRef(new Map<string, string>());
  const baseId = useId();
  const baby = babies.find(item => item.id === babyId) ?? babies[0];
  if (!baby) return null;
  const today = localDateIn(now);
  const day = babyDay(observations, baby.id, today);
  const growth = growthRows(observations, baby.id);
  const lastWeight = growth.find(row => row.kind === "weight");
  const milestones = milestoneRows(observations, baby.id);
  const vaccines = vaccineRecords(observations, baby.id);
  const babyVisits = visits.filter(visit => visit.subject === "baby" && visit.baby_id === baby.id);
  const timeText = new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en-GB", { timeStyle: "short", timeZone: "Asia/Dhaka" });
  const historyKinds = { feeding: ["Feeding", "খাওয়ানো"], sleep: ["Sleep", "ঘুম"], diaper_wet: ["Wet diaper", "ভেজা ডায়াপার"], diaper_dirty: ["Dirty diaper", "ময়লা ডায়াপার"] } as const;
  const todayLogs = rowsFor(observations, baby.id)
    .flatMap(row => {
      const label = historyKinds[row.kind as keyof typeof historyKinds];
      return label && localDateIn(Date.parse(row.observed_at)) === today ? [{ ...row, label }] : [];
    })
    .sort((a, b) => b.observed_at.localeCompare(a.observed_at));
  const ageDays = baby.birth_date ? Math.round((Date.parse(today) - Date.parse(baby.birth_date)) / 86_400_000) : null;
  const age = ageDays !== null && ageDays >= 0 ? {
    days: ageDays, value: number.format(ageDays < 60 ? ageDays : Math.floor(ageDays / 30.4)),
    unit: ageDays < 60 ? t("days", "দিন") : t("months", "মাস"),
  } : null;
  const notLogged = t("Not logged", "লেখা হয়নি");
  const sources = new Map(rowsFor(observations, baby.id).map(row => [row.id, row.source ? accountSourceLabel({ source: row.source, verification: row.verification ?? "", source_note: row.source_note }, t.bn) : t("Source unavailable", "উৎস লেখা নেই")]));
  const lastFeed = todayLogs.find(row => row.kind === "feeding");
  const temperature = rowsFor(observations, baby.id).filter(row => row.kind === "temperature" && localDateIn(Date.parse(row.observed_at)) === today).sort((a, b) => b.observed_at.localeCompare(a.observed_at))[0];
  function closeLog() {
    setLogKind(null);
    requestAnimationFrame(() => logTrigger.current?.focus());
  }
  // Same link style and confirm pattern as the note delete in AccountRecords.
  const deleteButton = (id: string, label: string) => <button type="button" disabled={busy || deleting} className={`${ui.link} w-fit`}
    onClick={() => setPendingDelete({ id, label })}>{t("Delete", "মুছে ফেলুন")}<span className="sr-only"> · {label}</span></button>;
  function openLog(kind: LogKind, trigger: HTMLButtonElement) {
    logTrigger.current = trigger;
    setLogReturnFocus(trigger);
    setLogKind(kind);
    requestAnimationFrame(() => logForm.current?.querySelector<HTMLInputElement>('input[name="value"]')?.focus());
  }

  async function save(measurement: { kind: string; value: string; unit: string | null }, observedAt: string, sourceNote: string | null, form: HTMLFormElement, onSuccess?: () => void) {
    if (busy) return;
    if (baby.id !== babyId) { setStatus({ tone: "error", text: t("Nothing was saved — the selected baby changed. Choose the baby again.", "কিছু সংরক্ষণ হয়নি — বাছাই করা শিশু বদলে গেছে। আবার বেছে নিন।") }); return; }
    if (baby.birth_date && Date.parse(observedAt) < Date.parse(`${baby.birth_date}T00:00:00+06:00`)) {
      setStatus({ tone: "error", text: t("Nothing was saved — date is before birth.", "কিছু সংরক্ষণ হয়নি — জন্মের আগের তারিখ দেওয়া যাবে না।") }); return;
    }
    const body = JSON.stringify({ type: "observation", record: { destination: { subject: "baby", babyId: baby.id }, measurement, observedAt, sourceNote } });
    const key = keys.current.get(body) ?? crypto.randomUUID();
    keys.current.set(body, key);
    setBusy(true); setStatus(null);
    try {
      const response = await fetch("/api/jibonrekha", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body });
      const result = await response.json().catch(() => null) as { saved?: boolean; code?: string } | null;
      if (response.status === 503 && result?.code === "not-enabled") throw new Error(t("Baby logs aren't switched on yet. Nothing was saved.", "শিশুর লগ এখনও চালু হয়নি। কিছু সংরক্ষণ হয়নি।"));
      if (!response.ok || !result?.saved) throw new Error(response.status === 401 ? t("Please sign in again. Nothing was saved.", "আবার সাইন ইন করুন। কিছু সংরক্ষণ হয়নি।")
        : response.status === 403 ? t("That baby record is not available in your account. Nothing was saved.", "এই শিশুর নথি আপনার অ্যাকাউন্টে নেই। কিছু সংরক্ষণ হয়নি।")
        : t("Check the date and value. Nothing was saved.", "তারিখ ও মান দেখুন। কিছু সংরক্ষণ হয়নি।"));
      keys.current.delete(body);
      form.reset();
      setStatus({ tone: "ok", text: t(`Saved to ${baby.label}'s record only. Nothing was sent to anyone.`, `শুধু ${baby.label}-এর নথিতে সংরক্ষিত। কাউকে পাঠানো হয়নি।`) });
      onSaved();
      onSuccess?.();
    } catch (error) {
      setStatus({ tone: "error", text: error instanceof Error ? error.message : t("Nothing was saved.", "কিছু সংরক্ষণ হয়নি।") });
    } finally { setBusy(false); }
  }
  const when = (form: FormData) => new Date(`${String(form.get("at"))}:00+06:00`).toISOString();
  const atField = <label className={ui.field}>{t("When", "কখন")}<input name="at" type="datetime-local" required min={baby.birth_date ? `${baby.birth_date}T00:00` : undefined} max={localInput(now)} defaultValue={localInput(now)} className={ui.input} /></label>;

  function submitLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const chosen = logKinds[String(data.get("log")) as LogKind];
    if (!chosen) return;
    const value = toLatinDigits(String(data.get("value")).trim());
    const numeric = Number(value);
    const max = chosen.unit === "mL" ? 2000 : chosen.kind.startsWith("diaper") ? 50 : 1440;
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > max) {
      setStatus({ tone: "error", text: t("Check this value — it must be more than zero. Nothing was saved.", "মানটি আবার দেখুন — শূন্যের বেশি হতে হবে। কিছু সংরক্ষণ হয়নি।") }); return;
    }
    void save({ kind: chosen.kind, value, unit: chosen.unit }, when(data), null, event.currentTarget, closeLog);
  }
  function submitGrowth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const [kind, unit] = String(data.get("measure")).split("|");
    const value = toLatinDigits(String(data.get("value")).trim());
    const numeric = Number(value);
    const [min, max] = kind === "weight" ? (unit === "g" ? [200, 500000] : [0.2, 500]) : [10, 250];
    if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
      setStatus({ tone: "error", text: t("Check this value. Nothing was saved.", "মানটি আবার দেখুন। কিছু সংরক্ষণ হয়নি।") }); return;
    }
    void save({ kind, value, unit }, when(data), null, event.currentTarget);
  }
  function submitText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const state = data.get("state");
    const chosen = event.currentTarget.dataset.kind === "milestone" ? "milestone"
      : state === "missed" ? "vaccine_missed" : state === "unknown" ? "vaccine_unknown" : "vaccine_dose";
    void save({ kind: chosen, value: String(data.get("text")).trim(), unit: null }, when(data), null, event.currentTarget);
  }

  const summary: { label: string; value: string | null }[] = [
    { label: t("Feeds", "খাওয়ানো"), value: day.feedings ? [t(`${day.feedings.entries} logged (minutes/mL may be separate)`, `লেখা হয়েছে ${number.format(day.feedings.entries)} বার (মিনিট/mL আলাদা হতে পারে)`), day.feedings.minutes !== null ? t(`${day.feedings.minutes} min`, `${number.format(day.feedings.minutes)} মিনিট`) : null, day.feedings.mL !== null ? t(`${day.feedings.mL} mL`, `${number.format(day.feedings.mL)} মি.লি.`) : null].filter(Boolean).join(" · ") : null },
    { label: t("Sleep", "ঘুম"), value: day.sleepMinutes === null ? null : t(`${Math.floor(day.sleepMinutes / 60)} h ${day.sleepMinutes % 60} min`, `${number.format(Math.floor(day.sleepMinutes / 60))} ঘণ্টা ${number.format(day.sleepMinutes % 60)} মিনিট`) },
    { label: t("Wet diapers", "ভেজা ডায়াপার"), value: day.wet === null ? null : number.format(day.wet) },
    { label: t("Dirty diapers", "ময়লা ডায়াপার"), value: day.dirty === null ? null : number.format(day.dirty) },
  ];

  const rail = tab === "today" ? <>
    <RailBlock title={t(`${baby.label} · Today so far`, `${baby.label} · আজ এ পর্যন্ত`)}>
      <RailRow label={summary[0].label} value={summary[0].value ?? notLogged} />
      <RailRow label={t("Last feed", "শেষ খাওয়ানো")} value={lastFeed ? timeText.format(new Date(lastFeed.observed_at)) : "—"} />
      <RailRow label={summary[1].label} value={summary[1].value ?? notLogged} />
      <RailRow label={t("Diapers (wet · dirty)", "ডায়াপার (ভেজা · ময়লা)")} value={`${summary[2].value ?? "—"} · ${summary[3].value ?? "—"}`} />
    </RailBlock>
    <RailSoft title={t("Each child has a separate record", "দুই শিশুর তথ্য কখনো মেশে না")}>{t("Choose a name above to view that child’s entries.", "ওপরে নাম বদলালে পুরো পাতা সেই শিশুর হয়ে যায়।")}</RailSoft>
  </> : tab === "growth" ? <>
    <RailBlock title={t("Latest measurements", "সর্বশেষ")}>
      {Object.entries(growthKinds).map(([kind, item]) => {
        const reading = growth.find(row => row.kind === kind);
        return <RailRow key={kind} label={t(...item.label)} value={reading ? `${reading.value} ${reading.unit ?? ""}` : notLogged} />;
      })}
    </RailBlock>
    <RailSoft title={t("Growth chart", "বৃদ্ধির চার্ট")}>{t("Recorded measurements are shown without clinical percentiles.", "লেখা মাপগুলো দেখা যায়। ক্লিনিক্যাল পারসেন্টাইল এখনো চালু নেই।")}</RailSoft>
  </> : tab === "vax" ? <RailBlock title={t("Vaccines", "টিকা")}>
    <RailRow label={t("Doses recorded from card", "কার্ড থেকে লেখা ডোজ")} value={number.format(vaccines.reduce((sum, item) => sum + item.doses.length, 0))} />
    <RailRow label={t("Most recent status marked missed", "সর্বশেষ অবস্থায় বাদ পড়েছে")} value={number.format(vaccines.filter(item => item.state === "missed").length)} />
    <RailRow label={t("Unknown", "জানা নেই")} value={number.format(vaccines.filter(item => item.state === "unknown").length)} />
  </RailBlock> : tab === "mile"
    ? <RailSoft title={t("Where entries go", "কোথায় যায়?")}>{t("Milestones go in the baby record. Memories go in your private diary.", "মাইলফলক শিশুর নথিতে। স্মৃতি ডায়েরিতে, শুধু আপনার।")}</RailSoft>
    : <RailSoft title={t("Share baby records", "শিশুর নথি পাঠাতে চান?")}>
      {t("Choose the recipient and information in Bondhon.", "বন্ধনে প্রাপক ও তথ্য বেছে আলাদা সম্মতি দিন।")}{" "}<Link href="/app/bondhon" className={ui.link}>{t("Open Bondhon", "বন্ধনে যান ↗")}</Link>
    </RailSoft>;

  const logEntryForm = logKind && <form key={logKind.startsWith("feeding") ? "feeding" : logKind} ref={logForm} onSubmit={submitLog} className="jr-baby-entry grid max-w-[65ch] gap-4">
          <h3 className="[overflow-wrap:anywhere]">{baby.label} · {t(...logKinds[logKind].label)}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
          <label className={ui.field}>{logKind === "sleep" ? t("Minutes", "কত মিনিট") : logKind.startsWith("diaper") ? t("Count", "সংখ্যা") : t("Amount", "পরিমাণ")}
            <input name="value" required autoFocus={Boolean(initialLogKind)} inputMode={logKind.startsWith("diaper") ? "numeric" : "decimal"} defaultValue={logKind.startsWith("diaper") ? "1" : ""} pattern={logKind.startsWith("diaper") ? "[0-9০-৯]+" : "[0-9০-৯]+([.।][0-9০-৯]+)?"} className={ui.input} />
          </label>
          {logKind.startsWith("feeding")
            ? <label className={ui.field}>{t("Unit", "একক")}<select name="log" value={logKind} onChange={event => setLogKind(event.target.value === "feeding-mL" ? "feeding-mL" : "feeding-min")} className={ui.input}><option value="feeding-min">{t("Minutes", "মিনিট")}</option><option value="feeding-mL">{t("Millilitres", "মিলিলিটার")}</option></select></label>
            : <input type="hidden" name="log" value={logKind} />}
          </div>
          {atField}
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className={ui.primary}>{t("Save to baby's record", "শিশুর নথিতে সংরক্ষণ")}</button>
            <button type="button" disabled={busy} onClick={closeLog} className={ui.link}>{t("Cancel", "বাতিল")}</button>
          </div>
        </form>;

  const growthTable = <table className="jr-baby-growth-table">
    <thead><tr>{[t("Date", "তারিখ"), t("Measurement", "মাপ"), t("Value", "মান"), t("Source", "উৎস")].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{growth.map(row => <tr key={row.id}><td>{dateText(row.observed_at)}</td><th scope="row">{t(...growthKinds[row.kind as keyof typeof growthKinds].label)}</th><td>{row.value} {row.unit}</td><td>{sources.get(row.id)} {deleteButton(row.id, `${t(...growthKinds[row.kind as keyof typeof growthKinds].label)} · ${row.value} ${row.unit ?? ""}`)}</td></tr>)}</tbody>
  </table>;

  return <section aria-label={baby.label}>
    <p className="jr-screen-summary sr-only" role="note">{baby.label} · {age ? `${t("Age", "বয়স")} ${age.value} ${age.unit}। ` : ""}{summary.map(item => `${item.label}: ${item.value ?? notLogged}`).join("। ")}</p>

    {status && <p role={status.tone === "error" ? "alert" : "status"} className={`rounded-field border p-3 ${status.tone === "error" ? "border-pro-danger bg-pro-danger-soft" : "border-pro-success bg-pro-success-soft"}`}>{status.text}</p>}
    <ConfirmDialog
      open={pendingDelete !== null}
      busy={deleting}
      title={t("Delete this entry?", "এই তথ্যটি মুছে ফেলবেন?")}
      body={`${pendingDelete?.label ?? ""} — ${t("This cannot be undone.", "ফেরানো যাবে না।")}`}
      confirmLabel={deleting ? t("Deleting…", "মুছে ফেলা হচ্ছে…") : t("Delete", "মুছে ফেলুন")}
      cancelLabel={t("Keep it", "রেখে দিন")}
      onClose={() => setPendingDelete(null)}
      onConfirm={async () => {
        if (!pendingDelete) return;
        setDeleting(true);
        const result = await deleteObservation("baby", pendingDelete.id);
        setDeleting(false);
        setPendingDelete(null);
        if (result.ok) {
          setStatus({ tone: "ok", text: t(`Deleted from ${baby.label}'s record.`, `${baby.label}-এর নথি থেকে মুছে ফেলা হয়েছে।`) });
          onSaved();
        } else {
          setStatus({ tone: "error", text: observationDeleteError(result.reason, t.bn) });
        }
      }}
    />

    <nav aria-label={t("Baby sections", "শিশুর অংশ")} className="jr-areas">
      <ul>
      {babyTabs.map(([key, en, bn]) => <li key={key}><button type="button" disabled={busy} aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)}
        className={`jr-baby-tab min-h-11 border-b-[3px] border-transparent py-2 font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${tab === key ? "text-pro-text" : "text-pro-muted"}`}>{t(en, bn)}</button></li>)}
      </ul>
    </nav>

    <AreaGrid rail={healthTab ? null : rail}>
    <div key={baby.id} className="grid gap-5">
    {tab === "today" && <div className="jr-area-stack">
      <div className={age ? "jr-baby-hero" : undefined}>
        {age && <div className="jr-baby-age" style={{ background: `conic-gradient(var(--jr-clay) ${Math.min(100, age.days / 3.65)}%, var(--pro-surface-2) 0)` }}>
          <div><span className="sr-only">{t("Age", "বয়স")}: </span><strong>{age.value}</strong><small>{age.unit}</small></div>
        </div>}
        <div className="grid min-w-0 gap-2">
          <h2 className="font-semibold [overflow-wrap:anywhere]">{t(`Today for ${baby.label}`, `${baby.label}-এর আজ`)}</h2>
          <p className="text-sm text-pro-muted">{baby.birth_date && <>{t("Born", "জন্ম")} {dateText(baby.birth_date)} · </>}{t(`Entries stay in ${baby.label}'s record.`, `এখানে যা লিখবেন, শুধু ${baby.label}-এর নামে থাকবে।`)}</p>
          {!healthTab && <dl className="jr-baby-counts">
            {summary.map((item, index) => <div key={item.label}>
              <dt>{item.label}</dt><dd>{index === 0 && day.feedings ? <><strong>{number.format(day.feedings.entries)}</strong> {t("times", "বার")}</> : item.value ? <strong>{item.value}</strong> : <span className="text-pro-muted">—<small>{notLogged}</small></span>}</dd></div>)}
          </dl>}
        </div>
      </div>
      <div className="grid gap-3">
      {!healthTab && <h3>{t("Log now", "এখন লিখুন")}</h3>}
      <div role="group" aria-label={t("Log now", "এখন লিখুন")} className={healthTab ? "jr-health-baby-tiles" : "flex flex-wrap gap-2"}>
        {(["feeding-min", "sleep", "diaper_wet", "diaper_dirty"] as const).map((key, index) => <button key={key} type="button" disabled={busy} className={healthTab ? undefined : key === "feeding-min" ? `${ui.primary} jr-clay-button` : ui.secondary}
          aria-expanded={key === logKind || (key === "feeding-min" && logKind === "feeding-mL")} aria-controls={`${baseId}-log`}
          onClick={event => openLog(key === "feeding-min" && logKind === "feeding-mL" ? "feeding-mL" : key, event.currentTarget)}>{healthTab ? <><small>{summary[index].label}</small><b>{summary[index].value ?? notLogged}</b><span><Plus size={14} aria-hidden="true" />{t("Add", "যোগ করুন")}</span></> : <><Plus className="size-4" aria-hidden="true" />{key === "feeding-min" ? t("Feeding", "খাওয়ানো") : key === "sleep" ? t("Sleep", "ঘুম") : t(...logKinds[key].label)}</>}</button>)}
        {healthTab && onAddTemperature && <button type="button" disabled={busy} onClick={() => onAddTemperature(baby.id)}><small>{t("Temperature", "তাপমাত্রা")}</small><b>{temperature ? `${temperature.value} ${temperature.unit === "Cel" ? "°C" : temperature.unit ?? ""}` : notLogged}</b><span><Plus size={14} aria-hidden="true" />{t("Add", "যোগ করুন")}</span></button>}
      </div>
      <div id={`${baseId}-log`}>
      {healthTab && logKind ? <AppDialog open labelledBy={`${baseId}-entry-title`} onClose={() => { if (!busy) closeLog(); }} returnFocusTo={logReturnFocus} className="jr-health-entry-dialog">
        <header><h2 id={`${baseId}-entry-title`}>{t(...logKinds[logKind].label)}</h2><button type="button" aria-label={t("Close", "বন্ধ করুন")} disabled={busy} onClick={closeLog}><X size={20} aria-hidden="true" /></button></header>{logEntryForm}
      </AppDialog> : logEntryForm}
      </div>
      <h3 className="mt-3">{t("Today's log", "আজকের লগ")}</h3>
      {todayLogs.length ? <ul className="jr-plain-list">
        {todayLogs.map(row => <li key={row.id} className="jr-plain-row">
          <time className="text-sm text-pro-muted" dateTime={row.observed_at}>{timeText.format(new Date(row.observed_at))}</time>
          <span>{t(row.label[0], row.label[1])} · <b>{row.value} {row.unit === "{count}" ? "" : row.unit}</b></span>
          <small className="text-pro-muted">{sources.get(row.id)}</small>
          {deleteButton(row.id, `${t(row.label[0], row.label[1])} · ${row.value} ${row.unit === "{count}" ? "" : row.unit}`)}
        </li>)}
      </ul> : <p className="rounded-card border border-dashed border-pro-control-border p-4 text-pro-muted">{t("Nothing logged today. Zero and not recorded are different.", "আজ এখনো কিছু লেখা হয়নি। শূন্য লেখা আর খালি রাখা আলাদা — যা হয়েছে শুধু তাই লিখুন।")}</p>}
      </div>
    </div>}

    {healthTab === "today" && <section className="jr-health-glance">
      <h2>{t("At a glance", "এক নজরে")}</h2>
      {([["vax", t("Vaccination card", "টিকার কার্ড"), (() => { const latest = [...vaccines].sort((a, b) => b.latestOn.localeCompare(a.latestOn))[0]; return latest && `${latest.name} · ${dateText(latest.latestOn)}`; })()],
        ["growth", t("Last weight", "শেষ ওজন"), lastWeight && `${lastWeight.value} ${lastWeight.unit ?? ""}`],
        ["mile", t("Milestones", "মাইলফলক"), milestones[0]?.value],
        ["visit", t("Visits and learning", "ভিজিট ও জানার বিষয়"), babyVisits[0]?.place_note]] as const).map(([key, label, value]) =>
        <button type="button" key={key} onClick={() => setTab(key)}><b>{label}</b><small>{value || notLogged}</small></button>)}
      <Link href="/app/safety" className={ui.link}>{t("See baby warning signs", "শিশুর বিপদচিহ্ন দেখুন")}</Link>
    </section>}

    <div className="grid gap-3">
      {tab === "growth" && <RecordSection dialog={Boolean(healthTab)}
        title={t("Growth measurements", "বৃদ্ধির মাপ")}
        description={t("Enter weight, length and head circumference, wherever measured. Percentile charts are not available yet.", "ওজন, দৈর্ঘ্য ও মাথার পরিধি লিখুন — যেখানেই মাপা হোক। পারসেন্টাইল চার্ট এখনো চালু নেই।")}
        action={t("Add a measurement", "+ মাপ লিখুন")}
        busy={busy}
        form={<form onSubmit={submitGrowth} className="grid gap-4 sm:grid-cols-3">
          <label className={ui.field}>{t("Measurement", "মাপ")}<select name="measure" className={ui.input}>{Object.entries(growthKinds).flatMap(([kind, item]) => item.units.map(unit => <option key={`${kind}|${unit}`} value={`${kind}|${unit}`}>{`${t(...item.label)} (${unit})`}</option>))}</select></label>
          <label className={ui.field}>{t("Value", "মান")}<input name="value" required inputMode="decimal" pattern="[0-9০-৯]+([.।][0-9০-৯]+)?" className={ui.input} /></label>
          {atField}
          <button type="submit" disabled={busy} className={`${ui.secondary} w-fit`}>{t("Save measurement", "মাপ সংরক্ষণ")}</button>
        </form>}>


        {growth.length > 0 || healthTab ? <>
          {healthTab ? <div className="jr-health-growth-cards">{Object.entries(growthKinds).map(([kind, item]) => {
            const readings = growth.filter(row => row.kind === kind).slice(0, 6).reverse();
            const values = readings.map(row => Number(row.value) / (row.unit === "g" ? 1000 : 1));
            const latest = readings.at(-1);
            return <figure className="jr-health-growth-card" key={kind}><figcaption>{t(...item.label)}</figcaption><strong>{latest ? `${number.format(values.at(-1)!)} ${kind === "weight" ? "kg" : "cm"}` : notLogged}</strong>
              {readings.length > 0 && <DailyBars dates={readings.map(row => row.observed_at)} values={new Map(readings.map((row, index) => [row.observed_at, values[index]]))} today="" format={value => number.format(value)} dateLabel={value => new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en", { day: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(value))} />}
            </figure>;
          })}</div> : <WeightTrend rows={growth} caption={t("Recorded weight (kg)", "নথিতে লেখা ওজন (kg)")} format={number} />}
          {healthTab ? <details className="jr-health-growth-details"><summary>{t("Measurements and sources", "মাপ ও উৎস")}</summary>{growthTable}</details> : growthTable}
        </> : <p className="text-pro-muted">{t("No growth measurements yet.", "এখনও বৃদ্ধির কোনো মাপ নেই।")}</p>}

      </RecordSection>}

      {tab === "vax" && <RecordSection dialog={Boolean(healthTab)}
        title={t("Vaccination record", "টিকার নথি")}
        description={t("Write the name and date from the vaccination card, and record whether it was given, missed or unknown.", "টিকা কার্ড দেখে নাম ও তারিখ লিখুন — দেওয়া হয়েছে, বাদ পড়েছে বা জানা নেই।")}
        action={t("Add a vaccine entry", "+ টিকা লিখুন")}
        busy={busy}
        form={<form onSubmit={submitText} data-kind="vaccine" className="grid gap-4">
          <label className={ui.field}>{t("Vaccine, as written on the card", "টিকার নাম, কার্ডে যেমন লেখা")}<input name="text" required maxLength={200} className={ui.input} /></label>
          <fieldset className="grid gap-1"><legend className="font-semibold">{t("The card shows", "কার্ডে আছে")}</legend>
            <label className="flex min-h-11 items-center gap-2"><input type="radio" name="state" value="given" defaultChecked />{t("Given on this date", "এই তারিখে দেওয়া হয়েছে")}</label>
            <label className="flex min-h-11 items-center gap-2"><input type="radio" name="state" value="missed" />{t("Missed", "বাদ পড়েছে")}</label>
            <label className="flex min-h-11 items-center gap-2"><input type="radio" name="state" value="unknown" />{t("Unknown", "জানা নেই")}</label></fieldset>
          {atField}
          <button type="submit" disabled={busy} className={`${ui.secondary} w-fit`}>{t("Save vaccination entry", "টিকার তথ্য সংরক্ষণ")}</button>
        </form>}>

        <p className="rounded-field border border-pro-border bg-pro-surface p-3 text-sm">{EPI_SCHEDULE.status === "pending_verification" && t("PROHOR does not calculate due dates: the official Bangladesh EPI schedule has not yet been verified for this app. Follow your baby's vaccination card and health worker. Record only what the card shows.",
          "প্রহর টিকার তারিখ হিসাব করে না: বাংলাদেশের সরকারি ইপিআই সূচি এই অ্যাপের জন্য এখনও যাচাই হয়নি। শিশুর টিকা কার্ড ও স্বাস্থ্যকর্মীর পরামর্শ মেনে চলুন। কার্ডে যা আছে শুধু তা-ই লিখুন।")}</p>
        <RowList rows={vaccines.map(item => ({ id: item.name, title: item.name,
          value: item.state === "recorded" ? t(`Recorded from card · ${item.doses.length} dose${item.doses.length === 1 ? "" : "s"}`, `কার্ড থেকে লেখা · ${number.format(item.doses.length)} ডোজ`) : item.state === "missed" ? t("Noted as missed", "বাদ পড়েছে বলে লেখা") : t("Unknown", "জানা নেই"),
          date: dateText(item.latestOn) }))} empty={t("No vaccinations recorded. That does not mean none were given: check the card.", "কোনো টিকা লেখা নেই। এর মানে টিকা দেওয়া হয়নি তা নয়: কার্ড দেখুন।")} />

      </RecordSection>}

      {tab === "mile" && <RecordSection dialog={Boolean(healthTab)}
        title={t("Milestones and memories", "মাইলফলক ও স্মৃতি")}
        description={t("Write down the moments of development you observe.", "নিজের চোখে লক্ষ্য করা বিকাশের মুহূর্ত লিখুন।")}
        action={t("Add a milestone", "+ মাইলফলক লিখুন")}
        busy={busy}
        form={<form onSubmit={submitText} data-kind="milestone" className="grid gap-4">
          <label className={`${ui.field} sm:col-span-2`}>{t("What you noticed", "যা লক্ষ্য করেছেন")}<input name="text" required maxLength={200} className={ui.input} /></label>
          {atField}
          <button type="submit" disabled={busy} className={`${ui.secondary} w-fit`}>{t("Save", "সংরক্ষণ")}</button>
        </form>}>


        <RowList rows={milestones.map(row => ({ id: row.id, title: row.value, value: "", date: dateText(row.observed_at) }))} empty={t("Nothing noted yet.", "এখনও কিছু লেখা নেই।")} onDelete={row => deleteButton(row.id, row.title)} />

        <div className="jr-tiles">
          <div className="jr-tile"><b>{t("Milestones", "মাইলফলক")}</b><p>{t("Stored in the baby’s record. You can share selected entries in Bondhon with separate consent.", "শিশুর নথিতে থাকে। আপনি চাইলে বন্ধনে আলাদা সম্মতিতে শেয়ার করতে পারেন।")}</p></div>
          <div className="jr-tile"><b>{t("Private memories", "ব্যক্তিগত স্মৃতি")}</b><p>{t("In your private Shusthota diary.", "সুস্থতার ডায়েরিতে — শুধু আপনার।")}</p><Link href="/app/shusthota" className={ui.link}>{t("Write in my diary", "ডায়েরিতে লিখুন ↗")}</Link></div>
        </div>
      </RecordSection>}

      {tab === "visit" && <section className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2>{t("Baby’s visits", "শিশুর ভিজিট")}</h2><p className="text-sm text-pro-muted">{t("Dates, places and notes from recorded and planned visits.", "হয়ে যাওয়া ও পরিকল্পিত ভিজিটের তারিখ, স্থান ও নোট।")}</p></div>
          <button type="button" onClick={() => onRecordVisit(baby.id)} className={`${ui.primary} ${ui.small} w-fit`}><CalendarPlus className="size-4" aria-hidden="true" />{t("Record a visit", "ভিজিট লিখুন")}</button>
        </div>
        <RowList rows={babyVisits.map(visit => ({ id: visit.id, title: visit.place_note || t("Place not written", "স্থান লেখা নেই"), value: visit.note ?? "", date: dateText(visit.occurred_at) }))} empty={t("No visits recorded for this baby.", "এই শিশুর কোনো ভিজিট লেখা নেই।")} />
      </section>}

      {tab === "visit" && <section className={`mt-6 grid gap-3 ${healthTab ? "jr-health-baby-learning" : ""}`}>
        <h2>{t("Want to learn more?", "জানতে চান?")}</h2>
        <p className="text-sm text-pro-muted">{t("Opens Barta. No baby record is sent.", "বার্তা খুলবে। শিশুর কোনো নথি পাঠানো হয় না।")}</p>
        <ul className="flex flex-wrap gap-2">{newbornQuestions.map(key => { const q = newbornQuestionHref(key, t.bn); return <li key={key}><Link href={q.href} className={`${ui.secondary} ${ui.small}`}>{q.text} ↗</Link></li>; })}</ul>
      </section>}
    </div>

    </div>
    </AreaGrid>
  </section>;
}

function RecordSection({ title, description, action, busy, form, children, dialog = false }: { dialog?: boolean; title: ReactNode; description: ReactNode; action: ReactNode; busy: boolean; form: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const actionButton = <button type="button" disabled={busy} aria-expanded={open} aria-controls={id} className={`${dialog ? ui.secondary : ui.primary} ${ui.small} w-fit`} onClick={() => {
    setOpen(value => !value);
    if (!open) requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus());
  }}>{action}</button>;
  return <section className={`grid gap-4 ${dialog ? "jr-health-baby-records" : ""}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1"><h2>{title}</h2><p className="text-sm text-pro-muted">{description}</p></div>
      {!dialog && actionButton}
    </div>
    {dialog && open ? <AppDialog open labelledBy={`${id}-title`} onClose={() => { if (!busy) setOpen(false); }} className="jr-health-entry-dialog"><header><h2 id={`${id}-title`}>{title}</h2><button type="button" aria-label="Close / বন্ধ করুন" disabled={busy} onClick={() => setOpen(false)}><X size={20} aria-hidden="true" /></button></header><div id={id} ref={panel}>{form}</div></AppDialog> : <div id={id} ref={panel} hidden={!open}><div className="jr-baby-entry">{form}</div></div>}
    {children}
    {dialog && actionButton}
  </section>;
}

function WeightTrend({ rows, caption, format }: { rows: BabyRow[]; caption: string; format: Intl.NumberFormat }) {
  const readings = rows.flatMap(row => {
    if (row.kind !== "weight" || (row.unit !== "kg" && row.unit !== "g")) return [];
    const value = Number(row.value) / (row.unit === "g" ? 1000 : 1);
    return Number.isFinite(value) && value > 0 ? [{ id: row.id, value }] : [];
  }).slice(0, 6).reverse();
  if (readings.length < 2) return null;
  const values = readings.map(row => row.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const points = readings.map((row, i) => ({
    ...row, x: 25 + i * 250 / (readings.length - 1), y: span > 0 ? 92 - (row.value - min) / span * 60 : 60,
  }));
  return <figure className="jr-baby-trend">
    <figcaption className="text-sm font-semibold">{caption}</figcaption>
    <svg viewBox="0 0 300 112" aria-hidden="true">
      <polyline fill="none" stroke="var(--jr-clay)" strokeWidth="3" points={points.map(point => `${point.x},${point.y}`).join(" ")} />
      {points.map(point => <g key={point.id}>
        <circle cx={point.x} cy={point.y} r="5" fill="var(--jr-clay)" />
        <text x={point.x} y={point.y - 12} textAnchor="middle" fontSize="11" fill="var(--pro-text)">{format.format(point.value)}</text>
      </g>)}
    </svg>
  </figure>;
}

function RowList({ rows, empty, onDelete }: { rows: { id: string; title: string; value: string; date: string }[]; empty: string; onDelete?: (row: { id: string; title: string }) => ReactNode }) {
  if (!rows.length) return <p className="text-pro-muted">{empty}</p>;
  return <ol className="jr-history-visits">{rows.map(row => <li key={row.id}>
    {row.date && <p className="text-sm text-pro-muted">{row.date}</p>}
    <strong className="[overflow-wrap:anywhere]">{row.title}</strong>
    {row.value && <p className="text-sm text-pro-muted [overflow-wrap:anywhere]">{row.value}</p>}
    {onDelete?.(row)}
  </li>)}</ol>;
}
