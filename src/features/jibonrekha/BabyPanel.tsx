"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BookHeart, BookOpenText, CalendarPlus, Plus } from "lucide-react";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";
import { localDateIn } from "./day-status";
import { babyDay, EPI_SCHEDULE, growthRows, milestoneRows, newbornQuestionHref, newbornQuestions, rowsFor, vaccineRecords, type BabyRow } from "./newborn";

type Baby = { id: string; label: string; birth_date: string | null };
type Visit = { id: string; subject: "mother" | "baby"; baby_id: string | null; occurred_at: string; place_note: string | null };
type Props = {
  babies: readonly Baby[];
  observations: readonly BabyRow[];
  visits: readonly Visit[];
  now: number;
  onSaved: () => void;
  onRecordVisit: () => void;
};

type LogKind = "feeding-min" | "feeding-mL" | "sleep" | "diaper_wet" | "diaper_dirty";
const logKinds: Record<LogKind, { kind: string; unit: string; label: [string, string] }> = {
  "feeding-min": { kind: "feeding", unit: "min", label: ["Feed (minutes)", "খাওয়ানো (মিনিট)"] },
  "feeding-mL": { kind: "feeding", unit: "mL", label: ["Feed (mL)", "খাওয়ানো (মি.লি.)"] },
  sleep: { kind: "sleep", unit: "min", label: ["Sleep (minutes)", "ঘুম (মিনিট)"] },
  diaper_wet: { kind: "diaper_wet", unit: "{count}", label: ["Wet diapers", "ভেজা ডায়াপার"] },
  diaper_dirty: { kind: "diaper_dirty", unit: "{count}", label: ["Dirty diapers", "ময়লা ডায়াপার"] },
};
const growthKinds: Record<"weight" | "length" | "head_circumference", { units: readonly string[]; label: [string, string] }> = { weight: { units: ["kg", "g"], label: ["Weight", "ওজন"] }, length: { units: ["cm"], label: ["Length", "দৈর্ঘ্য"] }, head_circumference: { units: ["cm"], label: ["Head circumference", "মাথার পরিধি"] } };

type BabyTab = "today" | "growth" | "vax" | "mile" | "visit";
const babyTabs: readonly [BabyTab, string, string][] = [["today", "Today", "আজ"], ["growth", "Growth", "বৃদ্ধি"], ["vax", "Vaccines", "টিকা"], ["mile", "Milestones", "মাইলফলক"], ["visit", "Visits & learning", "ভিজিট ও জানার বিষয়"]];

const localInput =(now: number) => new Date(now - new Date(now).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** My Baby: the selected child's own record. It never shows the mother's or another child's measurements. */
export function BabyPanel({ babies, observations, visits, now, onSaved, onRecordVisit }: Props) {
  const t = useL();
  const number = new Intl.NumberFormat(t.bn ? "bn-BD" : "en");
  const dateText = (iso: string) => new Intl.DateTimeFormat(t.bn ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(iso));
  const [babyId, setBabyId] = useState(babies[0]?.id ?? "");
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<BabyTab>("today");
  const keys = useRef(new Map<string, string>());
  const baseId = useId();
  const baby = babies.find(item => item.id === babyId) ?? babies[0];
  if (!baby) return null;
  const today = localDateIn(now);
  const day = babyDay(observations, baby.id, today);
  const growth = growthRows(observations, baby.id);
  const milestones = milestoneRows(observations, baby.id);
  const vaccines = vaccineRecords(observations, baby.id);
  const babyVisits = visits.filter(visit => visit.subject === "baby" && visit.baby_id === baby.id);
  const ownRows = rowsFor(observations, baby.id).length;
  const notLogged = t("Not logged", "লেখা হয়নি");

  async function save(measurement: { kind: string; value: string; unit: string | null }, observedAt: string, sourceNote: string | null, form: HTMLFormElement) {
    if (busy) return;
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
    } catch (error) {
      setStatus({ tone: "error", text: error instanceof Error ? error.message : t("Nothing was saved.", "কিছু সংরক্ষণ হয়নি।") });
    } finally { setBusy(false); }
  }
  const when = (form: FormData) => new Date(String(form.get("at"))).toISOString();
  const atField = <label className={ui.field}>{t("When", "কখন")}<input name="at" type="datetime-local" required max={localInput(now)} defaultValue={localInput(now)} className={ui.input} /></label>;

  function submitLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const chosen = logKinds[String(data.get("log")) as LogKind];
    if (chosen) void save({ kind: chosen.kind, value: String(data.get("value")).trim(), unit: chosen.unit }, when(data), null, event.currentTarget);
  }
  function submitGrowth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const [kind, unit] = String(data.get("measure")).split("|");
    void save({ kind, value: String(data.get("value")).trim(), unit }, when(data), t("Measured at a clinic visit", "ক্লিনিকে মাপা"), event.currentTarget);
  }
  function submitText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const chosen = event.currentTarget.dataset.kind === "milestone" ? "milestone" : String(data.get("state")) === "missed" ? "vaccine_missed" : "vaccine_dose";
    void save({ kind: chosen, value: String(data.get("text")).trim(), unit: null }, when(data), null, event.currentTarget);
  }

  const summary: { label: string; value: string | null }[] = [
    { label: t("Feeds", "খাওয়ানো"), value: day.feedings ? [t(`${day.feedings.entries} logged`, `${number.format(day.feedings.entries)} বার`), day.feedings.minutes !== null ? t(`${day.feedings.minutes} min`, `${number.format(day.feedings.minutes)} মিনিট`) : null, day.feedings.mL !== null ? t(`${day.feedings.mL} mL`, `${number.format(day.feedings.mL)} মি.লি.`) : null].filter(Boolean).join(" · ") : null },
    { label: t("Sleep", "ঘুম"), value: day.sleepMinutes === null ? null : t(`${Math.floor(day.sleepMinutes / 60)} h ${day.sleepMinutes % 60} min`, `${number.format(Math.floor(day.sleepMinutes / 60))} ঘণ্টা ${number.format(day.sleepMinutes % 60)} মিনিট`) },
    { label: t("Wet diapers", "ভেজা ডায়াপার"), value: day.wet === null ? null : number.format(day.wet) },
    { label: t("Dirty diapers", "ময়লা ডায়াপার"), value: day.dirty === null ? null : number.format(day.dirty) },
  ];

  return <section aria-labelledby={`${baseId}-title`} className="grid gap-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="grid gap-0.5">
        <h2 id={`${baseId}-title`} className="text-2xl font-semibold [overflow-wrap:anywhere]">{baby.label}</h2>
        <p className="text-sm text-pro-muted">{baby.birth_date ? t(`Born ${dateText(`${baby.birth_date}T00:00:00+06:00`)} · baby's own record`, `জন্ম ${dateText(`${baby.birth_date}T00:00:00+06:00`)} · শিশুর নিজের নথি`) : t("Baby's own record", "শিশুর নিজের নথি")}</p>
      </div>
      {babies.length > 1 && <label className="grid gap-1 text-sm font-semibold">{t("Which baby", "কোন শিশু")}
        <select value={baby.id} onChange={event => { setBabyId(event.target.value); setStatus(null); }} className={`${ui.input} min-h-11 w-auto`}>
          {babies.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>}
    </div>

    {status && <p role={status.tone === "error" ? "alert" : "status"} className={`rounded-field border p-3 ${status.tone === "error" ? "border-pro-danger bg-pro-danger-soft" : "border-pro-success bg-pro-success-soft"}`}>{status.text}</p>}

    <nav aria-label={t("Baby sections", "শিশুর অংশ")} className="flex gap-1 overflow-x-auto border-b border-pro-border">
      {babyTabs.map(([key, en, bn]) => <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)}
        className={`min-h-11 shrink-0 border-b-2 px-4 font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus ${tab === key ? "border-pro-primary text-pro-primary" : "border-transparent text-pro-muted"}`}>{t(en, bn)}</button>)}
    </nav>

    {tab === "today" && <div className="grid gap-3 rounded-hero bg-pro-surface p-5 sm:p-6">
      <h3 className="text-lg font-semibold">{t("Today, from your logs", "আজ, আপনার লগ থেকে")}</h3>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summary.map(item => <div key={item.label} className="grid gap-0.5 rounded-field bg-pro-elevated p-3">
          <dt className="text-sm text-pro-muted">{item.label}</dt><dd className={item.value ? "text-lg font-semibold" : "text-pro-muted"}>{item.value ?? notLogged}</dd></div>)}
      </dl>
      <p className="text-sm text-pro-muted">{t("Only what you logged today. An empty box means nothing was logged, not that anything is fine or wrong.", "শুধু আজ যা লিখেছেন। খালি ঘর মানে কিছু লেখা হয়নি; ভালো বা খারাপ কিছু বোঝায় না।")}</p>
      <Disclosure summary={<><Plus className="size-4" aria-hidden="true" />{t("Log a feed, sleep or diaper", "খাওয়ানো, ঘুম বা ডায়াপার লিখুন")}</>}>
        <form onSubmit={submitLog} className="grid gap-4 sm:grid-cols-3">
          <label className={ui.field}>{t("What", "কী")}<select name="log" className={ui.input}>{(Object.keys(logKinds) as LogKind[]).map(key => <option key={key} value={key}>{t(...logKinds[key].label)}</option>)}</select></label>
          <label className={ui.field}>{t("Amount", "পরিমাণ")}<input name="value" required inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" className={ui.input} /></label>
          {atField}
          <button type="submit" disabled={busy} className={`${ui.primary} w-fit`}>{t("Save to baby's record", "শিশুর নথিতে সংরক্ষণ")}</button>
        </form>
      </Disclosure>
    </div>}

    <div className="grid gap-3">
      {tab === "growth" && <Disclosure open summary={t(`Growth from clinic visits (${growth.length})`, `ক্লিনিকের বৃদ্ধির মাপ (${number.format(growth.length)})`)}>
        <p className="text-sm text-pro-muted">{t("Enter measurements as your health worker recorded them. PROHOR does not chart them against growth standards or judge them.", "স্বাস্থ্যকর্মী যেমন লিখেছেন তেমন লিখুন। প্রহর এগুলো কোনো মানদণ্ডের সঙ্গে তুলনা বা মূল্যায়ন করে না।")}</p>
        <RowList rows={growth.map(row => ({ id: row.id, title: t(...growthKinds[row.kind as keyof typeof growthKinds].label), value: `${row.value} ${row.unit ?? ""}`, date: dateText(row.observed_at) }))} empty={t("No growth measurements yet.", "এখনও বৃদ্ধির কোনো মাপ নেই।")} />
        <form onSubmit={submitGrowth} className="grid gap-4 sm:grid-cols-3">
          <label className={ui.field}>{t("Measurement", "মাপ")}<select name="measure" className={ui.input}>{Object.entries(growthKinds).flatMap(([kind, item]) => item.units.map(unit => <option key={`${kind}|${unit}`} value={`${kind}|${unit}`}>{`${t(...item.label)} (${unit})`}</option>))}</select></label>
          <label className={ui.field}>{t("Value", "মান")}<input name="value" required inputMode="decimal" pattern="[0-9]+(\.[0-9]+)?" className={ui.input} /></label>
          {atField}
          <button type="submit" disabled={busy} className={`${ui.secondary} w-fit`}>{t("Save measurement", "মাপ সংরক্ষণ")}</button>
        </form>
      </Disclosure>}

      {tab === "vax" && <Disclosure open summary={t(`Vaccinations (${vaccines.length})`, `টিকা (${number.format(vaccines.length)})`)}>
        <p className="rounded-field border border-pro-border bg-pro-surface p-3 text-sm">{EPI_SCHEDULE.status === "pending_verification" && t("PROHOR does not calculate due dates: the official Bangladesh EPI schedule has not yet been verified for this app. Follow your baby's vaccination card and health worker. Record only what the card shows.",
          "প্রহর টিকার তারিখ হিসাব করে না: বাংলাদেশের সরকারি ইপিআই সূচি এই অ্যাপের জন্য এখনও যাচাই হয়নি। শিশুর টিকা কার্ড ও স্বাস্থ্যকর্মীর পরামর্শ মেনে চলুন। কার্ডে যা আছে শুধু তা-ই লিখুন।")}</p>
        <RowList rows={vaccines.map(item => ({ id: item.name, title: item.name,
          value: item.state === "recorded" ? t(`Recorded from card · ${item.doses.length} dose${item.doses.length === 1 ? "" : "s"}`, `কার্ড থেকে লেখা · ${number.format(item.doses.length)} ডোজ`) : item.state === "missed" ? t("Noted as missed", "বাদ পড়েছে বলে লেখা") : t("Unknown", "জানা নেই"),
          date: item.doses.length ? dateText(item.doses[item.doses.length - 1]) : item.missedOn ? dateText(item.missedOn) : "" }))} empty={t("No vaccinations recorded. That does not mean none were given: check the card.", "কোনো টিকা লেখা নেই। এর মানে টিকা দেওয়া হয়নি তা নয়: কার্ড দেখুন।")} />
        <form onSubmit={submitText} data-kind="vaccine" className="grid gap-4 sm:grid-cols-3">
          <label className={ui.field}>{t("Vaccine, as written on the card", "টিকার নাম, কার্ডে যেমন লেখা")}<input name="text" required maxLength={200} className={ui.input} /></label>
          <fieldset className="grid gap-1"><legend className="font-semibold">{t("The card shows", "কার্ডে আছে")}</legend>
            <label className="flex min-h-11 items-center gap-2"><input type="radio" name="state" value="given" defaultChecked />{t("Given on this date", "এই তারিখে দেওয়া হয়েছে")}</label>
            <label className="flex min-h-11 items-center gap-2"><input type="radio" name="state" value="missed" />{t("Missed", "বাদ পড়েছে")}</label></fieldset>
          {atField}
          <button type="submit" disabled={busy} className={`${ui.secondary} w-fit`}>{t("Save vaccination entry", "টিকার তথ্য সংরক্ষণ")}</button>
        </form>
      </Disclosure>}

      {tab === "mile" && <Disclosure open summary={t(`Milestones you noticed (${milestones.length})`, `যা লক্ষ্য করেছেন (${number.format(milestones.length)})`)}>
        <p className="text-sm text-pro-muted">{t("Your own observations. They are not a developmental assessment.", "আপনার নিজের লক্ষ্য করা কথা। এটি বিকাশের মূল্যায়ন নয়।")}</p>
        <RowList rows={milestones.map(row => ({ id: row.id, title: row.value, value: "", date: dateText(row.observed_at) }))} empty={t("Nothing noted yet.", "এখনও কিছু লেখা নেই।")} />
        <form onSubmit={submitText} data-kind="milestone" className="grid gap-4 sm:grid-cols-3">
          <label className={`${ui.field} sm:col-span-2`}>{t("What you noticed", "যা লক্ষ্য করেছেন")}<input name="text" required maxLength={200} className={ui.input} /></label>
          {atField}
          <button type="submit" disabled={busy} className={`${ui.secondary} w-fit`}>{t("Save", "সংরক্ষণ")}</button>
        </form>
      </Disclosure>}

      {tab === "visit" && <Disclosure open summary={t(`Baby's visits (${babyVisits.length})`, `শিশুর ভিজিট (${number.format(babyVisits.length)})`)}>
        <RowList rows={babyVisits.map(visit => ({ id: visit.id, title: visit.place_note || t("Place not written", "স্থান লেখা নেই"), value: "", date: dateText(visit.occurred_at) }))} empty={t("No visits recorded for this baby.", "এই শিশুর কোনো ভিজিট লেখা নেই।")} />
        <button type="button" onClick={onRecordVisit} className={`${ui.secondary} ${ui.small} w-fit`}><CalendarPlus className="size-4" aria-hidden="true" />{t("Record a visit", "ভিজিট লিখুন")}</button>
      </Disclosure>}

      {tab === "visit" && <Disclosure open summary={t("Learn: reviewed newborn questions", "জানুন: যাচাই করা নবজাতক প্রশ্ন")}>
        <ul className="grid gap-2">{newbornQuestions.map(key => { const q = newbornQuestionHref(key, t.bn); return <li key={key}><Link href={q.href} className={`${ui.link} w-fit`}><BookOpenText className="size-4" aria-hidden="true" />{q.text}</Link></li>; })}</ul>
        <p className="text-sm text-pro-muted">{t("Opens Barta. No baby record is sent.", "বার্তা খুলবে। শিশুর কোনো নথি পাঠানো হয় না।")}</p>
      </Disclosure>}
    </div>

    <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      <Link href="/app/shusthota" className={ui.link}><BookHeart className="size-4" aria-hidden="true" />{t("Write a memory in your private diary", "ব্যক্তিগত ডায়েরিতে স্মৃতি লিখুন")}</Link>
      <span className="text-pro-muted">{t(`${ownRows} entries in this baby's record. Your own health data is never copied here.`, `এই শিশুর নথিতে ${number.format(ownRows)}টি তথ্য। আপনার নিজের স্বাস্থ্য তথ্য এখানে কখনো কপি হয় না।`)}</span>
    </p>
  </section>;
}

function Disclosure({ summary, children, open }: { summary: ReactNode; children: ReactNode; open?: boolean }) {
  return <details open={open} className="group rounded-field border border-pro-border bg-pro-elevated">
    <summary className="flex min-h-12 cursor-pointer items-center gap-2 rounded-field px-4 font-semibold focus-visible:outline-3 focus-visible:outline-pro-focus">{summary}</summary>
    <div className="grid gap-4 border-t border-pro-border p-4">{children}</div>
  </details>;
}

function RowList({ rows, empty }: { rows: { id: string; title: string; value: string; date: string }[]; empty: string }) {
  if (!rows.length) return <p className="text-pro-muted">{empty}</p>;
  return <ul className="grid divide-y divide-pro-border">{rows.map(row => <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
    <span className="font-semibold [overflow-wrap:anywhere]">{row.title}</span>
    <span className="text-sm text-pro-muted">{[row.value, row.date].filter(Boolean).join(" · ")}</span></li>)}</ul>;
}
