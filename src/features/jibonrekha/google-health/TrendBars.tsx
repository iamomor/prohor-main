"use client";

import { useL } from "../use-l";

/** The prototype's 320 × 150 SVG geometry, shared by device and manual charts. */
export function DailyBars({ dates, values, format, today = dates.at(-1), dateLabel }: {
    today?: string;
    dates: string[];
    values: Map<string, number>;
    format: (value: number) => string;
    dateLabel?: (date: string) => string;
}) {
    const t = useL();
    const locale = t.bn ? "bn-BD" : "en-GB";
    const number = new Intl.NumberFormat(locale);
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
    const width = dates.length ? 298 / dates.length : 298;
    const finite = [...values.values()].filter(value => Number.isFinite(value) && value > 0);
    const max = finite.length ? Math.max(...finite) * 1.15 : 1;
    return <>
        <svg className="jr-device-chart" viewBox="0 0 320 150" aria-hidden="true">
            <line x1="0" x2="320" y1="128" y2="128" className="jr-chart-baseline" />
            {dates.map((date, index) => {
                const value = values.get(date);
                const x = 11 + index * width + width * .18;
                const barWidth = width * .64;
                const height = value === undefined || !Number.isFinite(value) ? 0 : value === 0 ? 2 : Math.max(0, Math.min(100, value / max * 100));
                return <g key={date}>
                    {value === undefined ? <>
                        <rect x={x} y="122" width={barWidth} height="6" rx="2" className="jr-chart-missing" />
                        {dates.length <= 7 && <text x={x + barWidth / 2} y="116" textAnchor="middle">{t("None", "নেই")}</text>}
                    </> : <>
                        <rect data-date={date} x={x} y={128 - height} width={barWidth} height={height} rx={Math.min(6, barWidth / 2)} className={date === today ? "jr-chart-today" : "jr-chart-bar"} />
                        {dates.length <= 7 && <text className="jr-chart-value" x={x + barWidth / 2} y={123 - height} textAnchor="middle">{format(value)}</text>}
                    </>}
                    {(dates.length <= 7 || index % 5 === 0 || index === dates.length - 1) && <text x={11 + index * width + width / 2} y="144" textAnchor="middle">{dateLabel ? dateLabel(date) : dates.length === 7 ? (t.bn ? ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"][new Date(date).getUTCDay()] : weekday.format(new Date(date))) : number.format(new Date(date).getUTCDate())}</text>}
                </g>;
            })}
        </svg>
        <p className="jr-chart-legend">{today && dates.includes(today) && <span><i className="jr-chart-today" aria-hidden="true" />{t("Today", "আজ")}</span>}<span><i className="jr-chart-missing" aria-hidden="true" />{t("No data received", "তথ্য আসেনি")}</span></p>
    </>;
}

/**
 * A small per-day bar chart for a daily total (sleep minutes, steps). Days without a reading
 * are drawn as an empty, labelled gap, never as zero. The text summary is the accessible
 * version of the chart; the bars are decorative for screen readers. No target lines, colours
 * or labels suggest that a value is good or bad.
 */
export function TrendBars({ title, dates, values, format }: {
    title: string;
    /** Every local date in the selected range, oldest first. */
    dates: string[];
    values: Map<string, number>;
    format: (value: number) => string;
}) {
    const t = useL();
    const locale = t.bn ? "bn-BD" : "en-BD";
    const number = new Intl.NumberFormat(locale);
    const dayLabel = (date: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date));
    const present = dates.filter(date => values.has(date));
    if (!present.length) return null;
    const highest = present.reduce((best, date) => values.get(date)! > values.get(best)! ? date : best);
    const lowest = present.reduce((best, date) => values.get(date)! < values.get(best)! ? date : best);
    const missing = dates.length - present.length;
    const summary = t(
        `Readings on ${present.length} of ${dates.length} days. Highest ${format(values.get(highest)!)} on ${dayLabel(highest)}, lowest ${format(values.get(lowest)!)} on ${dayLabel(lowest)}.${missing ? ` ${missing} days have no reading; they are shown as gaps, not zero.` : ""}`,
        `${number.format(dates.length)} দিনের মধ্যে ${number.format(present.length)} দিনের রিডিং আছে। সর্বোচ্চ ${format(values.get(highest)!)} (${dayLabel(highest)}), সর্বনিম্ন ${format(values.get(lowest)!)} (${dayLabel(lowest)})।${missing ? ` ${number.format(missing)} দিনের রিডিং নেই; সেগুলো ফাঁকা দেখানো হয়েছে, শূন্য নয়।` : ""}`,
    );
    return (
        <figure className="grid min-w-0 gap-2">
            <figcaption className="text-sm"><span className="font-semibold">{title}</span><span className="block text-pro-muted">{summary}</span></figcaption>
            <DailyBars dates={dates} values={values} format={format} />
        </figure>
    );
}
