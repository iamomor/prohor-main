"use client";

import { useL } from "../use-l";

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
    const max = Math.max(...present.map(date => values.get(date)!));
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
            <div aria-hidden="true" className="flex h-24 items-end gap-0.5 overflow-hidden rounded-field border border-pro-border p-2">
                {dates.map(date => {
                    const value = values.get(date);
                    return value === undefined
                        ? <span key={date} title={`${dayLabel(date)}: ${t("no reading", "রিডিং নেই")}`} className="h-1 min-w-0 flex-1 border-b border-dashed border-pro-muted" />
                        : <span key={date} title={`${dayLabel(date)}: ${format(value)}`} className="min-w-0 flex-1 rounded-t-sm bg-pro-primary" style={{ height: `${Math.max(4, (value / (max || 1)) * 100)}%` }} />;
                })}
            </div>
            <div aria-hidden="true" className="flex justify-between text-xs text-pro-muted"><span>{dayLabel(dates[0])}</span><span>{dayLabel(dates[dates.length - 1])}</span></div>
        </figure>
    );
}
