import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight, Plus } from "lucide-react";
import { accountSourceLabel } from "./account-provenance";
import { measureSeries, type MeasureReading, type Point } from "./measure-series";
import { maternalRecordMetric, resolveHealthDays, shiftHealthDate } from "./health-history";
import { localDateIn } from "./day-status";
import { MaternalHealthChart } from "./MaternalHealthChart";
export type { MeasureReading };

export const series = (readings: MeasureReading[], kind: "weight" | "bp" | "hemoglobin" | "glucose", bangla = true) =>
  measureSeries(readings, kind, reading => accountSourceLabel(reading, bangla));
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";
import { Gauge, Scale, Thermometer } from "./studio/PrototypeIcons";


/** Plain comparison with the previous reading: arrow plus words, never colour alone, never a judgement. */
function change(now: Point, before: Point | undefined, t: ReturnType<typeof useL>, number: Intl.NumberFormat, date: Intl.DateTimeFormat) {
  if (!before) return { Icon: null, text: t("First reading", "প্রথম মাপ") };
  const diff = now.values[0] - before.values[0];
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : ArrowRight;
  if (diff === 0) return { Icon, text: `${t("Same as previous", "আগেরটাও একই")} (${date.format(new Date(before.at))})` };
  return { Icon, text: `${diff > 0 ? t("Increased", "বেড়েছে") : t("Decreased", "কমেছে")} · ${t("Previous", "আগে")} ${before.values.map(value => number.format(value)).join("/")}` };
}

const ROWS = [
  ["bp", "Blood pressure", "রক্তচাপ", "mmHg", Gauge],
  ["weight", "Weight", "ওজন", "kg", Scale],
  ["hemoglobin", "Hemoglobin", "হিমোগ্লোবিন", "g/dL", Thermometer],
  ["glucose", "Glucose", "গ্লুকোজ", "", Thermometer],
] as const;

/** The mother's own latest readings, with the plain change since her previous reading.
 * No judgement is made about the change; worry is routed to Shonket's reviewed information. */
export function RecentMeasures({ readings, onAdd, onHistory }: { readings: MeasureReading[]; onAdd: () => void; onHistory: () => void }) {
  const t = useL();
  const number = new Intl.NumberFormat(t("en-BD", "bn-BD"), { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(t("en-BD", "bn-BD"), { day: "numeric", month: "long", timeZone: "Asia/Dhaka" });
  const header = <header className="jr-sec-h"><h2 id="recent-measures-title">{t("My manual readings", "আমার লেখা মাপ")}</h2><button type="button" onClick={onAdd} className={`${ui.primary} ${ui.small}`}><Plus size={18} aria-hidden="true" />{t("Add reading", "মাপ লিখুন")}</button></header>;
  const note = <p className="text-sm text-pro-muted">{t("Changes compare readings without assessing your health. ", "“বেড়েছে” বা “কমেছে” মানে শুধু আগের মাপের সঙ্গে তুলনা, ভালো-খারাপের বিচার নয়। চিন্তা হলে ")}<a href="/app/safety" className={ui.link}>{t("See warning signs in Shonket", "বিপদচিহ্ন দেখুন (সংকেত)")}</a>{t(".", "।")}</p>;
  if (!ROWS.some(([kind]) => series(readings, kind).length)) return <section className="jr-measures grid gap-3" aria-labelledby="recent-measures-title">{header}<div className="jr-empty-measures"><b>{t("No manual readings yet", "এখনো কোনো মাপ লেখা হয়নি")}</b><p>{t("Record a measurement from a care visit or use Bujhi to read it from a report.", "ডাক্তার বা স্বাস্থ্যকর্মী মাপলে এখানে লিখে রাখুন। রিপোর্ট থাকলে বুঝি দিয়ে পড়ানো যায়।")}</p><div className="flex flex-wrap justify-center gap-2"><button type="button" onClick={onAdd} className={ui.primary}><Plus size={18} aria-hidden="true" />{t("Add your first reading", "প্রথম মাপ লিখুন")}</button><a href="/app/bujhi" className={ui.secondary}>{t("Use a report", "রিপোর্ট থেকে")}</a></div></div>{note}</section>;
  return (
    <section className="jr-measures grid gap-3" aria-labelledby="recent-measures-title">
      {header}
      <ul className="jr-rowcards">
        {ROWS.map(([kind, en, bangla, unit, Icon]) => {
          const name = t(en, bangla);
          const [latest, ...previous] = series(readings, kind, t.bn);
          if (!latest) return <li key={kind}><button type="button" className="jr-rowcard is-empty" onClick={onAdd}>
            <span className="jr-rowcard-icon"><Icon size={22} aria-hidden="true" /></span>
            <span className="jr-rowcard-text"><b>{name}</b><small>{t("Not recorded", "এখনো লেখা হয়নি")}</small></span>
            <span className="jr-rowcard-add"><Plus size={18} aria-hidden="true" />{t("Add", "লিখুন")}<span className="sr-only"> · {name}</span></span>
          </button></li>;
          const diff = change(latest, previous.find(point => point.unit === latest.unit), t, number, date);
          const metric = maternalRecordMetric(kind, latest.unit);
          const source = readings.some(reading => reading.observed_at === latest.at &&
            maternalRecordMetric(reading.kind, reading.unit) === metric && reading.verification === "clinician_confirmed") ? "clinical" : "manual";
          const latestDay = localDateIn(Date.parse(latest.at));
          const week = { from: shiftHealthDate(latestDay, -6), to: latestDay };
          const days = metric ? resolveHealthDays([latest, ...previous].filter(point => point.unit === latest.unit)
            .map(point => ({ date: localDateIn(Date.parse(point.at)), metric, value: point.values[0],
              second: point.values[1], measuredAt: point.at, source: "manual" as const }))
            .filter(point => point.date >= week.from)) : [];
          return <li key={kind}><button type="button" className="jr-rowcard" onClick={onHistory}>
            <span className="jr-rowcard-icon"><Icon size={22} aria-hidden="true" /></span>
            <span className="jr-rowcard-text">
              <b>{name} · <span className="tabular-nums">{latest.values.map(value => number.format(value)).join("/")}</span> <span className="jr-rowcard-unit">{latest.unit ?? unit}</span></b>
              <small>{date.format(new Date(latest.at))} · {diff.Icon && <diff.Icon className="inline size-4 align-[-3px] text-pro-primary" aria-hidden="true" />} {diff.text}</small>
              <span className="jr-source-chip">{latest.source}</span>
            </span>
            <ChevronRight className="jr-rowcard-chevron" size={20} aria-hidden="true" /><span className="sr-only">{t("View history", "ইতিহাস দেখুন")} · {name}</span>
          </button>{metric && <div className="jr-track-trend">
            <MaternalHealthChart days={days} metric={metric} range={week} compact unit={latest.unit ?? unit}
              format={value => number.format(value)} date={value => date.format(new Date(value + "T12:00:00+06:00"))} />
            <button type="button" className={ui.link} onClick={() => window.dispatchEvent(new CustomEvent("prohor:manual-trend", {
              detail: { metric, date: latestDay, source },
            }))}>{t("View trend", "পরিবর্তন দেখুন")}<span className="sr-only"> · {name}</span></button>
          </div>}</li>;
        })}
      </ul>
      {note}
    </section>
  );
}
