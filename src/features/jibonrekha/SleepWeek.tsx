"use client";

import { useState } from "react";

type Day = { date: string; hours: number | null; source: "manual" | "google" | null };

const bnNumber = new Intl.NumberFormat("bn-BD", { maximumFractionDigits: 1 });
const weekday = new Intl.DateTimeFormat("bn-BD", { weekday: "short", timeZone: "UTC" });
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Builds the last `span` days of sleep. A day you entered yourself wins over Google Health; a missing day stays empty, never zero. */
export function sleepDays(today: string, span: number, manual: { local_date: string; metric: string; value: number }[], google: { date: string; minutes: number }[]): Day[] {
  return Array.from({ length: span }, (_, index) => {
    const date = shift(today, index - span + 1);
    const own = manual.find((entry) => entry.local_date === date && entry.metric === "sleep_minutes");
    if (own) return { date, hours: own.value / 60, source: "manual" };
    const device = google.find((entry) => entry.date === date);
    return device ? { date, hours: device.minutes / 60, source: "google" } : { date, hours: null, source: null };
  });
}

/** Sleep for the last 7 days as bars, with a table view. Source is shown by pattern, not colour alone. */
export function SleepWeek({ today, manual, google }: { today: string; manual: { local_date: string; metric: string; value: number }[]; google: { date: string; minutes: number }[] }) {
  const [asTable, setAsTable] = useState(false);
  const days = sleepDays(today, 7, manual, google);
  if (!days.some((day) => day.hours !== null)) return null;
  const max = Math.max(9, ...days.map((day) => day.hours ?? 0));
  const label = (day: Day) => day.date === today ? "আজ" : weekday.format(new Date(`${day.date}T00:00:00Z`));
  const sourceText = (day: Day) => day.source === "manual" ? "আপনার লেখা" : day.source === "google" ? "Google Health থেকে" : "লেখা নেই";

  return <section aria-labelledby="sleep-week-title" className="grid gap-3 rounded-hero border border-pro-border bg-pro-elevated p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id="sleep-week-title" className="font-semibold">ঘুম (ঘণ্টা) · শেষ ৭ দিন</h3>
      <button type="button" aria-pressed={asTable} onClick={() => setAsTable((value) => !value)} className="min-h-11 text-sm font-semibold text-pro-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{asTable ? "চার্ট দেখুন" : "টেবিল দেখুন"}</button>
    </div>
    {asTable ? <table className="w-full text-sm">
      <thead><tr className="text-left text-pro-muted"><th className="py-1 font-normal">দিন</th><th className="py-1 font-normal">ঘুম</th><th className="py-1 font-normal">উৎস</th></tr></thead>
      <tbody>{days.map((day) => <tr key={day.date} className="border-t border-pro-border"><td className="py-1.5">{label(day)}</td><td>{day.hours === null ? "—" : `${bnNumber.format(day.hours)} ঘণ্টা`}</td><td>{sourceText(day)}</td></tr>)}</tbody>
    </table>
      : <ul className="grid h-40 grid-cols-7 items-end gap-2" aria-label="শেষ ৭ দিনের ঘুম">{days.map((day) => <li key={day.date} className="grid h-full grid-rows-[auto_1fr_auto] items-end justify-items-center gap-1 text-xs">
        <span className="font-semibold">{day.hours === null ? "—" : bnNumber.format(day.hours)}</span>
        <span className="flex h-full w-full items-end">
          {day.hours === null
            ? <span className="block h-1 w-full rounded-full bg-pro-border" />
            : <span className={`block w-full rounded-t-md ${day.source === "manual" ? "border-2 border-pro-primary bg-[repeating-linear-gradient(135deg,var(--pro-primary)_0_4px,transparent_4px_8px)]" : "bg-pro-primary"}`} style={{ height: `${Math.max(6, (day.hours / max) * 100)}%` }} />}
        </span>
        <span className="text-pro-muted">{label(day)}</span>
        <span className="sr-only">{sourceText(day)}</span>
      </li>)}</ul>}
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-pro-muted">
      <span><span aria-hidden="true" className="mr-1 inline-block size-3 rounded-sm bg-pro-primary align-middle" />Google Health থেকে</span>
      <span><span aria-hidden="true" className="mr-1 inline-block size-3 rounded-sm border-2 border-pro-primary align-middle" />আপনার লেখা (ডোরাকাটা)</span>
      <span>— লেখা নেই, শূন্য নয়</span>
    </p>
  </section>;
}
