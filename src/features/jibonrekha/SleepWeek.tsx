"use client";

import { useId, useState } from "react";
import { useL } from "./use-l";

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

/** Sleep as bars or a table. Source is shown by pattern, not colour alone. */
export function SleepWeek({ today, manual, google, span = 7, controls, embedded }: { today: string; manual: { local_date: string; metric: string; value: number }[]; google: { date: string; minutes: number }[]; span?: number; controls?: React.ReactNode; embedded?: boolean }) {
  const t = useL();
  const [asTable, setAsTable] = useState(false);
  const id = useId();
  const days = sleepDays(today, span, manual, google);
  if (!embedded && !days.some((day) => day.hours !== null)) return null;
  const max = Math.max(9, ...days.map((day) => day.hours ?? 0));
  const locale = t.bn ? "bn-BD" : "en-GB";
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const calendarDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const label = (day: Day) => day.date === today ? t("Today", "আজ") : weekday.format(new Date(day.date));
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
      : <ul className={`grid h-40 items-end border-b border-pro-border ${span > 7 ? "gap-0.5 sm:gap-1" : "gap-2"}`} style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }} aria-label={t(`Sleep over ${number.format(span)} days`, `শেষ ${number.format(span)} দিনের ঘুম`)}>{days.map((day, index) => <li key={day.date} className="grid h-full min-w-0 grid-rows-[minmax(0,1fr)_1.6em] justify-items-center gap-1 text-xs">
        <div className="flex h-full w-full flex-col items-center justify-end gap-1">
          <span className={span > 7 ? "sr-only" : "text-pro-muted"}>{day.hours === null ? "—" : number.format(day.hours)}</span>
          {day.hours === null
            ? <span aria-hidden="true" className="block h-1.5 w-[72%] max-w-[34px] shrink-0 rounded-sm border border-dashed border-pro-muted" />
            : <span aria-hidden="true" className={`block w-[72%] max-w-[34px] shrink-0 rounded-t-[7px] rounded-b-sm ${day.source === "manual" ? "jr-sleep-manual" : "bg-pro-primary"}`} style={{ height: `calc((100% - 1.8em) * ${Math.max(.06, day.hours / max)})` }} />}
        </div>
        {span > 7 ? <><span className="sr-only">{calendarDay.format(new Date(day.date))}</span>{index % 5 === 0 && <span aria-hidden="true" className="text-pro-muted">{number.format(new Date(day.date).getUTCDate())}</span>}</> : <span className="min-w-0 text-center text-pro-muted [overflow-wrap:anywhere]">{label(day)}</span>}
        <span className="sr-only">{sourceText(day)}</span>
      </li>)}</ul>}
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-pro-muted">
      <span><span aria-hidden="true" className="mr-1 inline-block size-3 rounded-sm bg-pro-primary align-middle" />{t("From Google Health", "Google Health থেকে")}</span>
      <span><span aria-hidden="true" className="jr-sleep-manual mr-1 inline-block size-3 rounded-sm align-middle" />{t("You entered (striped)", "আপনার লেখা (ডোরাকাটা)")}</span>
      <span>— {t("Not recorded", "লেখা নেই")}</span>
    </p>
  </section>;
}
