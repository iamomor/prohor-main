"use client";

import { useState } from "react";
import { useL } from "./use-l";
import { additiveMetrics, healthRangeDays, shiftHealthDate, type HealthDay, type HealthMetric, type HealthRange } from "./health-history";

export function MaternalHealthChart({ days, metric, range, compact, unit, format, formatReading, date }: {
    days: HealthDay[]; metric: HealthMetric; range: HealthRange; compact?: boolean; unit: string;
    format: (value: number) => string; formatReading?: (value: number, second?: number) => string; date: (value: string) => string;
}) {
    const t = useL();
    const [selected, setSelected] = useState("");
    const count = Math.min(healthRangeDays(range), compact ? 14 : 366);
    const byDate = new Map(days.filter(day => day.metric === metric).map(day => [day.date, day.primary]));
    const dates = Array.from({ length: count }, (_, i) => shiftHealthDate(range.to, i - count + 1));
    const points = dates.map(day => byDate.get(day) ?? []);
    const values = points.flatMap(group => group.flatMap(point => point.second === undefined ? [point.value] : [point.value, point.second]));
    if (!values.length) return compact ? <span className="jr-history-empty-plot" aria-hidden="true" /> : null;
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
    const x = (i: number) => padding + step * (i + .5);
    const y = (value: number) => height - padding - (value - lower) / (upper - lower) * (height - padding * 2);
    const active = dates.includes(selected) ? selected : dates[points.findLastIndex(group => group.length > 0)];
    const activeIndex = dates.indexOf(active);
    const inspection = points[activeIndex] ?? [];
    function line(second: boolean) {
        let previous = false;
        return points.map((group, index) => {
            const reading = second ? group[0]?.second : group[0]?.value;
            if (reading === undefined) { previous = false; return ""; }
            const segment = `${previous ? "L" : "M"} ${x(index)} ${y(reading)}`;
            previous = true;
            return segment;
        }).join(" ");
    }
    const plot = <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true" preserveAspectRatio="none"
        className={compact ? "jr-history-spark" : "jr-history-plot"}>
        {(compact ? [lower] : [lower, middle, upper]).map(value =>
            <line key={value} className="jr-history-gridline" x1="0" x2={width} y1={y(value)} y2={y(value)} />)}
        {!compact && <rect className="jr-history-guide" x={x(activeIndex) - step / 2} width={step} height={height} />}
        {!bars && <path d={line(false)} className="jr-history-series" />}
        {paired && <path d={line(true)} className="jr-history-series jr-history-series-secondary" />}
        {points.map((group, index) => {
            if (bars) {
                const point = group[0];
                return point && <rect key={dates[index]} className="jr-history-bar" x={x(index) - step * .30}
                    width={step * .60} y={point.value === 0 ? y(0) - 1 : y(point.value)} height={Math.max(1, y(0) - y(point.value))} rx={Math.min(3, step * .12)} />;
            }
            return (compact ? group.slice(0, 1) : group).map((point, reading) => <g key={`${dates[index]}/${reading}`}>
                <circle className="jr-history-dot" cx={x(index)} cy={y(point.value)} r={compact ? 4 : count > 70 ? 1.6 : 3} />
                {point.second !== undefined && <circle className="jr-history-dot jr-history-dot-secondary" cx={x(index)} cy={y(point.second)}
                    r={compact ? 4 : count > 70 ? 1.6 : 3} />}
            </g>);
        })}
    </svg>;
    if (compact) return plot;
    return <div className="jr-history-figure">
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
                    {count > 1 && <time dateTime={dates[count - 1]}>{date(dates[count - 1])}</time>}</div>
            </div>
        </div>
        {paired && <p className="jr-history-legend"><span>{t("Systolic (solid)", "সিস্টোলিক (টানা)")}</span>
            <span>{t("Diastolic (dashed)", "ডায়াস্টোলিক (ভাঙা)")}</span></p>}
        <div className="jr-history-inspect">
            <label>{t("Inspect a date", "তারিখের মাপ দেখুন")}
                <select value={active} onChange={event => setSelected(event.target.value)}>
                    {dates.map(day => <option key={day} value={day}>{date(day)}</option>)}
                </select>
            </label>
            <output aria-live="polite">{inspection.length ? inspection.map(point =>
                formatReading?.(point.value, point.second) ?? [format(point.value), unit].filter(Boolean).join(" ")).join(" · ")
                : t("No reading", "মাপ নেই")}</output>
        </div>
    </div>;
}
