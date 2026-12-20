"use client";

import { useRef, useState } from "react";
import { useL } from "./use-l";
import { additiveMetrics, healthChartPeriods, healthRangeDays, type HealthDay, type HealthMetric, type HealthRange } from "./health-history";
import { ui } from "./jibonrekha-ui";

export function MaternalHealthChart({ days, metric, range, compact, unit, format, formatReading, date, initialDate }: {
    days: HealthDay[]; metric: HealthMetric; range: HealthRange; compact?: boolean; unit: string;
    format: (value: number) => string; formatReading?: (value: number, second?: number) => string; date: (value: string) => string;
    initialDate?: string;
}) {
    const t = useL();
    const [selected, setSelected] = useState(initialDate ?? "");
    const [drill, setDrill] = useState<HealthRange>();
    const inspector = useRef<HTMLSelectElement>(null);
    const activeDrill = drill && drill.from >= range.from && drill.to <= range.to ? drill : undefined;
    const chartRange = activeDrill ?? range;
    const { grouping, periods } = healthChartPeriods(days, metric, chartRange);
    const count = periods.length;
    const dates = periods.map(period => period.from);
    const points = periods.map(period => period.readings);
    const values = points.flatMap(group => group.flatMap(point => point.second === undefined ? [point.value] : [point.value, point.second]));
    if (!values.length) return compact ? <span className="jr-history-empty-plot" aria-hidden="true" /> : null;
    const datedReadings = points.flat();
    if (!compact && grouping === "day" && datedReadings.length === 1) {
        const point = datedReadings[0];
        const measured = point.measuredAt;
        return <div className="jr-history-inspect">
            <time dateTime={measured ?? point.date}>{measured ? new Intl.DateTimeFormat(t("en", "bn-BD"), {
                dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka",
            }).format(new Date(measured)) : date(point.date)}</time>
            <strong>{formatReading?.(point.value, point.second) ?? [format(point.value), unit].filter(Boolean).join(" ")}</strong>
        </div>;
    }
    const bars = additiveMetrics.includes(metric);
    const paired = metric === "blood_pressure";
    const max = Math.max(...values);
    const min = Math.min(...values);
    const width = 420;
    const height = compact ? 90 : 190;
    const padding = compact ? 4 : 10;
    const step = (width - padding * 2) / count;
    const increment = Math.pow(10, Math.floor(Math.log10(Math.max(bars ? max : (max - min) / 2, 1))));
    const lower = bars ? 0 : Math.max(0, Math.floor((min - increment / 2) / increment) * increment);
    const upper = Math.max(lower + increment, Math.ceil((max + (bars ? 0 : increment / 2)) / increment) * increment);
    const middle = (lower + upper) / 2;
    const barWidth = Math.min(step * .60, compact ? 58 : 36);
    const x = (i: number) => padding + step * (i + .5);
    const y = (value: number) => height - padding - (value - lower) / (upper - lower) * (height - padding * 2);
    const active = dates.includes(selected) ? selected : dates[points.findLastIndex(group => group.length > 0)];
    const activeIndex = dates.indexOf(active);
    const inspection = points[activeIndex] ?? [];
    function line(second: boolean) {
        let previous = false;
        let oxygenMethod: "spot" | "sleep-average" | undefined;
        return points.map((group, index) => {
            const reading = second ? group[0]?.second : group[0]?.value;
            if (reading === undefined) { previous = false; return ""; }
            const method = group[0]?.oxygenMethod;
            const segment = `${previous && oxygenMethod === method ? "L" : "M"} ${x(index)} ${y(reading)}`;
            oxygenMethod = method;
            previous = true;
            return segment;
        }).join(" ");
    }
    const plot = <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true" preserveAspectRatio="none"
        className={compact ? "jr-history-spark" : "jr-history-plot"}>
        {(compact ? [lower] : [lower, middle, upper]).map(value =>
            <line key={value} className="jr-history-gridline" x1="0" x2={width} y1={y(value)} y2={y(value)} />)}
        {!compact && <rect className="jr-history-guide" x={x(activeIndex) - step / 2} width={step} height={height} />}
        {!bars && grouping === "day" && <path d={line(false)} className="jr-history-series" />}
        {paired && grouping === "day" && <path d={line(true)} className="jr-history-series jr-history-series-secondary" />}
        {points.map((group, index) => {
            if (bars) {
                const point = group[0];
                return point && <rect key={dates[index]} className="jr-history-bar" x={x(index) - barWidth / 2}
                    width={barWidth} y={point.value === 0 ? y(0) - 1 : y(point.value)} height={Math.max(1, y(0) - y(point.value))} rx={Math.min(3, step * .12)} />;
            }
            return (compact ? group.slice(0, 1) : group).map((point, reading) => <g key={`${dates[index]}/${reading}`}>
                <circle className="jr-history-dot" cx={x(index)} cy={y(point.value)} r={compact ? 4 : count > 70 ? 1.6 : 3} />
                {point.second !== undefined && <circle className="jr-history-dot jr-history-dot-secondary" cx={x(index)} cy={y(point.second)}
                    r={compact ? 4 : count > 70 ? 1.6 : 3} />}
            </g>);
        })}
    </svg>;
    if (compact) return plot;
    const period = periods[activeIndex];
    const endDate = periods.at(-1)!.to;
    const integer = new Intl.NumberFormat(t("en", "bn-BD"));
    return <div className="jr-history-figure">
        {(grouping !== "day" || activeDrill) && <div className="flex flex-wrap items-center gap-3">
            <p className={ui.hint}>{activeDrill ? `${date(activeDrill.from)} – ${date(activeDrill.to)}` :
                grouping === "week"
                    ? (bars ? t("Weekly totals", "সাপ্তাহিক মোট") : t("Latest reading per week", "সপ্তাহের সর্বশেষ মাপ"))
                    : (bars ? t("Monthly totals", "মাসিক মোট") : t("Latest reading per month", "মাসের সর্বশেষ মাপ"))}</p>
            {activeDrill && <button type="button" className={ui.link} onClick={() => {
                setDrill(undefined);
                inspector.current?.focus();
            }}>{t("Back to grouped chart", "দলভিত্তিক চিত্রে ফিরুন")}</button>}
        </div>}
        <div className="jr-history-chart-layout">
            <div className="jr-history-axis" aria-hidden="true">{[upper, middle, lower].map(value => <span key={value}>{format(value)}</span>)}</div>
            <div className="min-w-0">
                <div onPointerMove={event => {
                    if (event.pointerType === "touch") return;
                    const bounds = event.currentTarget.getBoundingClientRect();
                    const index = Math.floor((event.clientX - bounds.left) / bounds.width * count);
                    if (dates[index]) setSelected(dates[index]);
                }}>{plot}</div>
                <div className="jr-history-dates"><time dateTime={dates[0]}>{date(dates[0])}</time>
                    {count >= 5 && <time className="jr-history-date-midpoint" dateTime={dates[Math.floor(count / 2)]}>{date(dates[Math.floor(count / 2)])}</time>}
                    {count > 1 && <time dateTime={endDate}>{date(endDate)}</time>}</div>
            </div>
        </div>
        {paired && <p className="jr-history-legend"><span>{grouping === "day" ? t("Systolic (solid)", "সিস্টোলিক (টানা)") : t("Systolic", "সিস্টোলিক")}</span>
            <span>{grouping === "day" ? t("Diastolic (dashed)", "ডায়াস্টোলিক (ভাঙা)") : t("Diastolic", "ডায়াস্টোলিক")}</span></p>}
        <div className="jr-history-inspect">
            <label>{grouping === "day" ? t("Inspect a date", "তারিখের মাপ দেখুন") : t("Inspect a period", "সময়ের মাপ দেখুন")}
                <select ref={inspector} value={active} onChange={event => setSelected(event.target.value)}>
                    {periods.map(({ from, to }) => <option key={from} value={from}>{from === to ? date(from) : `${date(from)} – ${date(to)}`}</option>)}
                </select>
            </label>
            <output aria-live="polite">{inspection.length ? inspection.map(point => {
                const value = formatReading?.(point.value, point.second) ?? [format(point.value), unit].filter(Boolean).join(" ");
                if (!point.measuredAt || inspection.length === 1) return value;
                const time = new Intl.DateTimeFormat(t("en", "bn-BD"), { timeStyle: "medium", timeZone: "Asia/Dhaka" });
                return `${time.format(new Date(point.measuredAt))} — ${value}`;
            }).join(" · ")
                : t("No reading", "মাপ নেই")}</output>
        </div>
        {grouping !== "day" && period && <div className="flex flex-wrap items-center gap-3">
            <p className={ui.hint}>{integer.format(period.recorded)} / {integer.format(healthRangeDays(period))} {t("days recorded", "দিনে মাপ আছে")}</p>
            {period.recorded > 0 && <button type="button" className={ui.link} onClick={() => {
                setDrill({ from: period.from, to: period.to });
                inspector.current?.focus();
            }}>
                {t("Show daily readings", "প্রতিদিনের মাপ দেখুন")}
            </button>}
        </div>}
    </div>;
}
