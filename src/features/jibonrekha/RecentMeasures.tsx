import { ArrowDownRight, ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { ui } from "./jibonrekha-ui";

export type MeasureReading = { kind: string; value: string; unit: string | null; observed_at: string };

const bn = (value: number) => new Intl.NumberFormat("bn-BD", { maximumFractionDigits: 1 }).format(value);
const bnDay = (value: string) => new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(new Date(value));

type Point = { at: string; values: number[] };

/** Latest readings by time, newest first. Blood pressure pairs systolic and diastolic taken at the same moment. */
export function series(readings: MeasureReading[], kind: "weight" | "bp"): Point[] {
  const num = (value: string) => Number.parseFloat(value);
  if (kind === "weight") return readings.filter(item => item.kind === "weight" && Number.isFinite(num(item.value)))
    .map(item => ({ at: item.observed_at, values: [num(item.value)] })).sort((a, b) => b.at.localeCompare(a.at));
  const dia = new Map(readings.filter(item => item.kind === "diastolic_blood_pressure").map(item => [item.observed_at, num(item.value)]));
  return readings.filter(item => item.kind === "systolic_blood_pressure" && dia.has(item.observed_at) && Number.isFinite(num(item.value)))
    .map(item => ({ at: item.observed_at, values: [num(item.value), dia.get(item.observed_at)!] })).sort((a, b) => b.at.localeCompare(a.at));
}

function Change({ now, before }: { now: Point; before?: Point }) {
  if (!before) return <span className="text-sm text-pro-muted">আগের কোনো মাপ নেই</span>;
  const diff = now.values[0] - before.values[0];
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : ArrowRight;
  const word = diff > 0 ? "বেশি" : diff < 0 ? "কম" : "একই";
  const extra = now.values.length > 1 ? ` / ${bn(Math.abs(now.values[1] - before.values[1]))} ${now.values[1] - before.values[1] > 0 ? "বেশি" : now.values[1] < before.values[1] ? "কম" : "একই"}` : "";
  return <span className="inline-flex items-center gap-1 text-sm text-pro-text">
    <Icon className="size-4 shrink-0 text-pro-primary" aria-hidden="true" />
    {bnDay(before.at)}-এর চেয়ে {diff === 0 ? "একই" : `${bn(Math.abs(diff))} ${word}`}{extra}
  </span>;
}

/** The mother's own latest weight and blood pressure, with the plain change since her previous reading.
 * No judgement is made about the change; worry is routed to Shonket's reviewed information. */
export function RecentMeasures({ readings, onAdd }: { readings: MeasureReading[]; onAdd: () => void }) {
  const weight = series(readings, "weight");
  const bp = series(readings, "bp");
  const rows = [
    { name: "রক্তচাপ", unit: "mmHg", points: bp },
    { name: "ওজন", unit: "কেজি", points: weight },
  ];
  return (
    <section className={`${ui.card} grid gap-3`} aria-labelledby="recent-measures-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="recent-measures-title" className="text-xl font-semibold">সর্বশেষ মাপ</h2>
        <button type="button" onClick={onAdd} className={`${ui.secondary} ${ui.small}`}><Plus className="size-4" aria-hidden="true" />মাপ যোগ</button>
      </div>
      <ul className="grid gap-2">
        {rows.map(row => <li key={row.name} className="grid gap-0.5 rounded-field bg-pro-surface p-3">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-semibold">{row.name}</span>
            {row.points[0] && <span className="text-sm text-pro-muted">{bnDay(row.points[0].at)} · আপনার লেখা</span>}
          </span>
          {row.points[0] ? <>
            <span className="text-2xl font-semibold leading-tight">{row.points[0].values.map(bn).join("/")} <span className="text-base font-normal text-pro-muted">{row.unit}</span></span>
            <Change now={row.points[0]} before={row.points[1]} />
          </> : <span className="text-pro-muted">এখনও লেখা নেই</span>}
        </li>)}
      </ul>
      <p className="text-sm text-pro-muted">পরিবর্তন দেখানো মানে সমস্যা নয়, রোগনির্ণয়ও নয়। চিন্তা হলে <a href="/app/safety" className={ui.link}>বিপদচিহ্ন দেখুন (সংকেত)</a>।</p>
    </section>
  );
}
