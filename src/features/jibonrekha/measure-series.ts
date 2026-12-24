import { glucoseContextOf, type GlucoseContext } from "./glucose-context.ts";

type Provenance = { source: string; verification: string; source_note?: string | null };
export type MeasureReading = Provenance & { kind: string; value: string; unit: string | null; observed_at: string; bp_pair_id?: string | null };

export type Point = { at: string; values: number[]; unit: string | null; source: string; glucoseContext?: GlucoseContext | null };

/** Latest readings by time, newest first. Blood pressure pairs systolic and diastolic taken at the same moment. */
export function measureSeries(readings: MeasureReading[], kind: "weight" | "bp" | "hemoglobin" | "glucose", sourceLabel: (item: Provenance) => string): Point[] {
  const num = (value: string) => Number.parseFloat(value);
  const pressureKey = (item: MeasureReading) => item.bp_pair_id ?? JSON.stringify([item.observed_at, item.source, item.verification, item.source_note]);
  // A pair is one systolic and one diastolic with the same time and provenance. Two pairs entered for the same
  // date-only time cannot be told apart, so they are not paired here (each value stays in the history list).
  const count = new Map<string, { systolic: number; diastolic: number }>();
  for (const item of readings) {
    if (item.kind !== "systolic_blood_pressure" && item.kind !== "diastolic_blood_pressure") continue;
    const entry = count.get(pressureKey(item)) ?? { systolic: 0, diastolic: 0 };
    entry[item.kind === "systolic_blood_pressure" ? "systolic" : "diastolic"] += 1;
    count.set(pressureKey(item), entry);
  }
  // Ambiguous same-key rows stay unpaired: guessing which systolic belongs
  // with which diastolic would fabricate a blood-pressure reading.
  const unambiguous = (item: MeasureReading) => { const entry = count.get(pressureKey(item)); return entry?.systolic === 1 && entry.diastolic === 1; };
  const diastolic = new Map(readings.filter(item => item.kind === "diastolic_blood_pressure" && unambiguous(item) && Number.isFinite(num(item.value))).map(item => [pressureKey(item), num(item.value)]));
  return readings.flatMap((item): Point[] => {
    const value = num(item.value);
    if (!Number.isFinite(value)) return [];
    if (kind === "bp") {
      const lower = diastolic.get(pressureKey(item));
      if (item.kind !== "systolic_blood_pressure" || lower === undefined) return [];
      return [{ at: item.observed_at, values: [value, lower], unit: "mmHg", source: sourceLabel(item) }];
    }
    if (item.kind !== kind) return [];
    const grams = kind === "weight" && item.unit === "g";
    return [{ at: item.observed_at, values: [grams ? value / 1000 : value], unit: grams ? "kg" : item.unit, source: sourceLabel(item), glucoseContext: glucoseContextOf(item) }];
  }).sort((a, b) => b.at.localeCompare(a.at));
}
