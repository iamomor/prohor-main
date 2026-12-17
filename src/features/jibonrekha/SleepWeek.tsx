"use client";

import { useId, useState } from "react";
import { useL } from "./use-l";
import { DailyBars } from "./google-health/TrendBars";

type Day = { date: string; hours: number | null; source: "manual" | "google" | null };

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

/** Sleep as the prototype chart or a table with each entry’s source. */
export function SleepWeek({ today, manual, google, span = 7, controls, embedded, showEmpty = false }: { today: string; manual: { local_date: string; metric: string; value: number }[]; google: { date: string; minutes: number }[]; span?: number; controls?: React.ReactNode; embedded?: boolean; showEmpty?: boolean }) {
  const t = useL();
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  const days = sleepDays(today, span, manual, google);
  if (!embedded && !showEmpty && !days.some((day) => day.hours !== null)) return null;
  const locale = t.bn ? "bn-BD" : "en-GB";
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const calendarDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const sourceText = (day: Day) => day.source === "manual" ? t("You entered", "আপনার লেখা") : day.source === "google" ? t("From Google Health", "Google Health থেকে") : t("Not recorded", "লেখা নেই");

  return <section aria-labelledby={id} className={`grid min-w-0 gap-3 ${embedded ? "" : "rounded-hero border border-pro-border bg-pro-elevated p-5"}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 id={id} className="font-semibold">{t("Sleep (hours)", "ঘুম (ঘণ্টা)")}{embedded ? "" : t(" · last 7 days", " · শেষ ৭ দিন")}</h3>
      <div className="flex flex-wrap items-center gap-3">{controls}<button type="button" aria-pressed={asTable} onClick={() => setAsTable((value) => !value)} className="min-h-11 text-sm font-semibold text-pro-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus">{asTable ? t("Show chart", "চার্ট দেখুন") : t("Show table", "টেবিল দেখুন")}</button></div>
    </div>
    {asTable ? <table className="w-full text-sm">
      <thead><tr className="text-left text-pro-muted"><th scope="col" className="py-1 font-normal">{t("Day", "দিন")}</th><th scope="col" className="py-1 font-normal">{t("Sleep", "ঘুম")}</th><th scope="col" className="py-1 font-normal">{t("Source", "উৎস")}</th></tr></thead>
      <tbody>{days.map((day) => <tr key={day.date} className="border-t border-pro-border"><td className="py-1.5"><time dateTime={day.date}>{calendarDay.format(new Date(day.date))}</time></td><td>{day.hours === null ? "—" : `${number.format(day.hours)} ${t("h", "ঘণ্টা")}`}</td><td>{sourceText(day)}</td></tr>)}</tbody>
    </table>
      : <>
        <DailyBars dates={days.map(day => day.date)} values={new Map(days.flatMap(day => day.hours === null ? [] : [[day.date, day.hours] as [string, number]]))} format={value => number.format(value)} />
        <table className="sr-only"><caption>{t("Sleep and source", "ঘুম ও উৎস")}</caption><thead><tr><th scope="col">{t("Day", "দিন")}</th><th scope="col">{t("Sleep", "ঘুম")}</th><th scope="col">{t("Source", "উৎস")}</th></tr></thead><tbody>{days.map(day => <tr key={day.date}><td>{calendarDay.format(new Date(day.date))}</td><td>{day.hours === null ? "—" : number.format(day.hours)}</td><td>{sourceText(day)}</td></tr>)}</tbody></table>
      </>}
    <p className="text-xs text-pro-muted">{t("Your own entries and Google Health readings keep their source in the table. Missing means not recorded, not zero.", "টেবিলে আপনার লেখা ও Google Health-এর রিডিংয়ের উৎস আলাদা থাকে। ফাঁকা মানে লেখা নেই, শূন্য নয়।")}</p>
  </section>;
}
