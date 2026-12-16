import { ArrowDownRight, ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { accountSourceLabel } from "./account-provenance";
import { ui } from "./jibonrekha-ui";

export type MeasureReading = Parameters<typeof accountSourceLabel>[0] & { kind: string; value: string; unit: string | null; observed_at: string };

const bn = (value: number) => new Intl.NumberFormat("bn-BD", { maximumFractionDigits: 1 }).format(value);
const bnDay = (value: string) => new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(new Date(value));

type Point = { at: string; values: number[]; unit: string | null; source: string };

/** Latest readings by time, newest first. Blood pressure pairs systolic and diastolic taken at the same moment. */
export function series(readings: MeasureReading[], kind: "weight" | "bp" | "hemoglobin" | "glucose"): Point[] {
  const num = (value: string) => Number.parseFloat(value);
  const pressureKey = (item: MeasureReading) => JSON.stringify([item.observed_at, item.source, item.verification, item.source_note]);
  const diastolic = new Map(readings.filter(item => item.kind === "diastolic_blood_pressure" && Number.isFinite(num(item.value))).map(item => [pressureKey(item), num(item.value)]));
  return readings.flatMap(item => {
    const value = num(item.value);
    if (!Number.isFinite(value)) return [];
    if (kind === "bp") {
      const lower = diastolic.get(pressureKey(item));
      if (item.kind !== "systolic_blood_pressure" || lower === undefined) return [];
      return [{ at: item.observed_at, values: [value, lower], unit: "mmHg", source: accountSourceLabel(item) }];
    }
    return item.kind === kind ? [{ at: item.observed_at, values: [value], unit: item.unit, source: accountSourceLabel(item) }] : [];
  }).sort((a, b) => b.at.localeCompare(a.at));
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
export function RecentMeasures({ readings, onAdd, onHistory }: { readings: MeasureReading[]; onAdd: () => void; onHistory: () => void }) {
  const rows = [
    ["bp", "রক্তচাপ", "mmHg"],
    ["weight", "ওজন", "কেজি"],
    ["hemoglobin", "হিমোগ্লোবিন", "g/dL"],
    ["glucose", "গ্লুকোজ", ""],
  ] as const;
  if (!rows.some(([kind]) => series(readings, kind).length)) return <section className="jr-measures-empty grid gap-3" aria-labelledby="recent-measures-title"><header className="flex items-center justify-between gap-3"><h2 id="recent-measures-title">আমার লেখা মাপ</h2><button type="button" onClick={onAdd} className={`${ui.primary} ${ui.small}`}><Plus size={18} aria-hidden="true" />মাপ লিখুন</button></header><div className="jr-empty-measures"><b>এখনো কোনো মাপ লেখা হয়নি</b><p>ডাক্তার বা স্বাস্থ্যকর্মী মাপলে এখানে লিখে রাখুন। রিপোর্ট থাকলে বুঝি দিয়ে পড়ানো যায়।</p><div className="flex flex-wrap justify-center gap-2"><button type="button" onClick={onAdd} className={ui.primary}><Plus size={18} aria-hidden="true" />প্রথম মাপ লিখুন</button><a href="/app/bujhi" className={ui.secondary}>রিপোর্ট থেকে</a></div></div><p className="text-sm text-pro-muted">“বেড়েছে” বা “কমেছে” মানে শুধু আগের মাপের সঙ্গে তুলনা। ভালো-খারাপের বিচার নয়।</p></section>;
  return (
    <section className="grid gap-3" aria-labelledby="recent-measures-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="recent-measures-title" className="font-semibold">আমার লেখা মাপ</h2><p className="text-sm text-pro-muted">আগের মাপের সাথে তুলনা তীর আর লেখায় — শুধু রঙের ওপর নির্ভর নয়।</p></div>
        <button type="button" onClick={onAdd} className={ui.primary}><Plus className="size-4" aria-hidden="true" />মাপ যোগ করুন</button>
      </div>
      <ul className="jr-plain-list">
        {rows.map(([kind, name, unit]) => {
          const [latest, ...previous] = series(readings, kind);
          return <li key={kind} className="jr-plain-row">
            <small className="text-pro-muted">{latest ? bnDay(latest.at) : "—"}</small>
            <div><strong>{name}</strong>{latest && <> · {latest.values.map(bn).join("/")} {latest.unit ?? unit}</>}
              <div className="text-sm text-pro-muted">{latest
                ? <><Change now={latest} before={previous.find(point => point.unit === latest.unit)} /> · {latest.source}</>
                : "এখনও লেখা নেই"}</div>
            </div>
            <button type="button" onClick={onHistory} className={`${ui.secondary} ${ui.small}`}>ইতিহাস<span className="sr-only"> · {name}</span></button>
          </li>;
        })}
      </ul>
      <p className="text-sm text-pro-muted">পরিবর্তন দেখানো মানে সমস্যা নয়, রোগনির্ণয়ও নয়। চিন্তা হলে <a href="/app/safety" className={ui.link}>বিপদচিহ্ন দেখুন (সংকেত)</a>।</p>
    </section>
  );
}
