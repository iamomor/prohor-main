import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight, Plus } from "lucide-react";
import { accountSourceLabel } from "./account-provenance";
import { ui } from "./jibonrekha-ui";
import { Gauge, Scale, Thermometer } from "./studio/PrototypeIcons";

export type MeasureReading = Parameters<typeof accountSourceLabel>[0] & { kind: string; value: string; unit: string | null; observed_at: string };

const bn = (value: number) => new Intl.NumberFormat("bn-BD", { maximumFractionDigits: 1 }).format(value);
const bnDay = (value: string) => new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "long", timeZone: "Asia/Dhaka" }).format(new Date(value));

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

/** Plain comparison with the previous reading: arrow plus words, never colour alone, never a judgement. */
function change(now: Point, before?: Point) {
  if (!before) return { Icon: null, text: "প্রথম মাপ" };
  const diff = now.values[0] - before.values[0];
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : ArrowRight;
  if (diff === 0) return { Icon, text: `আগেরটাও একই (${bnDay(before.at)})` };
  return { Icon, text: `${diff > 0 ? "বেড়েছে" : "কমেছে"} · আগে ${before.values.map(bn).join("/")}` };
}

const ROWS = [
  ["bp", "রক্তচাপ", "mmHg", Gauge],
  ["weight", "ওজন", "কেজি", Scale],
  ["hemoglobin", "হিমোগ্লোবিন", "g/dL", Thermometer],
  ["glucose", "গ্লুকোজ", "", Thermometer],
] as const;

/** The mother's own latest readings, with the plain change since her previous reading.
 * No judgement is made about the change; worry is routed to Shonket's reviewed information. */
export function RecentMeasures({ readings, onAdd, onHistory }: { readings: MeasureReading[]; onAdd: () => void; onHistory: () => void }) {
  const header = <header className="jr-sec-h"><h2 id="recent-measures-title">আমার লেখা মাপ</h2><button type="button" onClick={onAdd} className={`${ui.primary} ${ui.small}`}><Plus size={18} aria-hidden="true" />মাপ লিখুন</button></header>;
  const note = <p className="text-sm text-pro-muted">“বেড়েছে” বা “কমেছে” মানে শুধু আগের মাপের সঙ্গে তুলনা, ভালো-খারাপের বিচার নয়। চিন্তা হলে <a href="/app/safety" className={ui.link}>বিপদচিহ্ন দেখুন (সংকেত)</a>।</p>;
  if (!ROWS.some(([kind]) => series(readings, kind).length)) return <section className="jr-measures grid gap-3" aria-labelledby="recent-measures-title">{header}<div className="jr-empty-measures"><b>এখনো কোনো মাপ লেখা হয়নি</b><p>ডাক্তার বা স্বাস্থ্যকর্মী মাপলে এখানে লিখে রাখুন। রিপোর্ট থাকলে বুঝি দিয়ে পড়ানো যায়।</p><div className="flex flex-wrap justify-center gap-2"><button type="button" onClick={onAdd} className={ui.primary}><Plus size={18} aria-hidden="true" />প্রথম মাপ লিখুন</button><a href="/app/bujhi" className={ui.secondary}>রিপোর্ট থেকে</a></div></div>{note}</section>;
  return (
    <section className="jr-measures grid gap-3" aria-labelledby="recent-measures-title">
      {header}
      <ul className="jr-rowcards">
        {ROWS.map(([kind, name, unit, Icon]) => {
          const [latest, ...previous] = series(readings, kind);
          if (!latest) return <li key={kind}><button type="button" className="jr-rowcard is-empty" onClick={onAdd}>
            <span className="jr-rowcard-icon"><Icon size={22} aria-hidden="true" /></span>
            <span className="jr-rowcard-text"><b>{name}</b><small>এখনো লেখা হয়নি</small></span>
            <span className="jr-rowcard-add"><Plus size={18} aria-hidden="true" />লিখুন<span className="sr-only"> · {name}</span></span>
          </button></li>;
          const diff = change(latest, previous.find(point => point.unit === latest.unit));
          return <li key={kind}><button type="button" className="jr-rowcard" onClick={onHistory}>
            <span className="jr-rowcard-icon"><Icon size={22} aria-hidden="true" /></span>
            <span className="jr-rowcard-text">
              <b>{name} · <span className="tabular-nums">{latest.values.map(bn).join("/")}</span> <span className="jr-rowcard-unit">{latest.unit ?? unit}</span></b>
              <small>{bnDay(latest.at)} · {diff.Icon && <diff.Icon className="inline size-4 align-[-3px] text-pro-primary" aria-hidden="true" />} {diff.text}</small>
              <span className="jr-source-chip">{latest.source}</span>
            </span>
            <ChevronRight className="jr-rowcard-chevron" size={20} aria-hidden="true" /><span className="sr-only">ইতিহাস দেখুন · {name}</span>
          </button></li>;
        })}
      </ul>
      {note}
    </section>
  );
}
