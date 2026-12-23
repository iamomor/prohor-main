import { ArrowDownRight, ArrowRight, ArrowUpRight, Plus } from "lucide-react";
import { accountSourceLabel } from "./account-provenance";
import { measureSeries, type MeasureReading, type Point } from "./measure-series";
import { maternalRecordMetric } from "./health-history";
import { localDateIn } from "./day-status";
export type { MeasureReading };

export const series = (readings: MeasureReading[], kind: "weight" | "bp" | "hemoglobin" | "glucose", bangla = true) =>
  measureSeries(readings, kind, reading => accountSourceLabel(reading, bangla));
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";


/** Plain comparison with the previous reading: arrow plus words, never colour alone, never a judgement. */
function change(now: Point, before: Point | undefined, t: ReturnType<typeof useL>, number: Intl.NumberFormat, date: Intl.DateTimeFormat) {
  if (!before) return { Icon: null, text: t("First reading", "প্রথম মাপ") };
  const diff = now.values[0] - before.values[0];
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : ArrowRight;
  if (diff === 0) return { Icon, text: `${t("Same as previous", "আগেরটাও একই")} (${date.format(new Date(before.at))})` };
  return { Icon, text: `${diff > 0 ? t("Increased", "বেড়েছে") : t("Decreased", "কমেছে")} · ${t("Previous", "আগে")} ${before.values.map(value => number.format(value)).join("/")}` };
}

const ROWS = [
  ["bp", "Blood pressure", "রক্তচাপ"],
  ["weight", "Weight", "ওজন"],
  ["hemoglobin", "Hemoglobin", "হিমোগ্লোবিন"],
  ["glucose", "Glucose", "গ্লুকোজ"],
] as const;

/** The mother's own latest readings, with the plain change since her previous reading.
 * No judgement is made about the change; worry is routed to Shonket's reviewed information. */
export function RecentMeasures({ readings, onHistory, onAdd, onPressure, onWeight }: {
  readings: MeasureReading[]; onHistory: () => void;
  onAdd?: (type: "hemoglobin" | "glucose") => void; onPressure?: () => void; onWeight?: () => void;
}) {
  const t = useL();
  const number = new Intl.NumberFormat(t("en-BD", "bn-BD"), { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(t("en-BD", "bn-BD"), { day: "numeric", month: "long", timeZone: "Asia/Dhaka" });
  const note = <p className="text-sm text-pro-muted">{t("Changes compare readings without assessing your health. ", "“বেড়েছে” বা “কমেছে” মানে শুধু আগের মাপের সঙ্গে তুলনা, ভালো-খারাপের বিচার নয়। চিন্তা হলে ")}<a href="/app/safety" className={ui.link}>{t("See warning signs in Shonket", "বিপদচিহ্ন দেখুন (সংকেত)")}</a>{t(".", "।")}</p>;
  return <section className="jr-health-latest" aria-labelledby="recent-measures-title">
    <h2 id="recent-measures-title">{t("My latest readings", "আমার শেষ মাপ")}</h2>
    <div className="jr-health-latest-grid">
      {ROWS.map(([kind, en, bn]) => {
        const [latest, ...previous] = series(readings, kind, t.bn);
        const metric = latest && maternalRecordMetric(kind, latest.unit);
        const diff = latest && change(latest, previous.find(point => point.unit === latest.unit), t, number, date);
        return <button type="button" key={kind} onClick={() => {
          if (!latest) {
            if (kind === "bp") onPressure?.();
            else if (kind === "weight") onWeight?.();
            else onAdd?.(kind);
          } else if (metric) {
            const source = readings.some(reading => reading.observed_at === latest.at &&
              maternalRecordMetric(reading.kind, reading.unit) === metric && reading.verification === "clinician_confirmed") ? "clinical" : "manual";
            window.dispatchEvent(new CustomEvent("prohor:manual-trend", { detail: { metric, date: localDateIn(Date.parse(latest.at)), source } }));
          } else onHistory();
        }}>
          <small>{t(en, bn)}</small>
          <b className="tabular-nums">{latest ? latest.values.map(value => number.format(value)).join("/") : "—"} {latest && <em>{latest.unit}</em>}</b>
          <small>{diff ? <>{diff.Icon && <diff.Icon size={14} aria-hidden="true" />}{diff.text}</> : <><Plus size={14} aria-hidden="true" />{t("Write", "লিখুন")}</>}</small>
          {latest && <small>{latest.source}</small>}
        </button>;
      })}
    </div>
    {note}
    <button type="button" className={ui.link} onClick={onHistory}>{t("View all readings", "সব মাপ দেখুন")}</button>
  </section>;
}
