import { z } from "zod";

const moods = ["comfortable", "mixed", "difficult", "prefer_not_to_say"] as const;
const energies = ["low", "medium", "high", "prefer_not_to_say"] as const;
const count = z.number().int().min(0).max(30);
const waterAmount = z.number().int().min(1).max(5000);
const total = (counts: Record<string, number>) => Object.values(counts).reduce((sum, n) => sum + n, 0);

// Local reflection data only. No record IDs, dates, free text, or account context.
export const wellnessReflectionSchema = z.strictObject({
  window: z.union([z.literal(7), z.literal(30)]),
  wellbeing: z.strictObject({
    entries: z.number().int().min(0).max(100),
    days: count,
    mood: z.record(z.enum(moods), count),
    energy: z.record(z.enum(energies), count),
    limited: z.boolean(),
  }).nullable(),
  hydration: z.strictObject({
    entries: z.number().int().min(0).max(100),
    days: count,
    recordedMl: z.number().int().min(0).max(500_000),
    limited: z.boolean(),
  }).nullable(),
}).refine(({ window, wellbeing, hydration }) =>
  (!wellbeing || (wellbeing.days <= Math.min(window, wellbeing.entries) &&
    (wellbeing.days === 0) === (wellbeing.entries === 0) &&
    total(wellbeing.mood) <= wellbeing.days && total(wellbeing.energy) <= wellbeing.days)) &&
  (!hydration || (hydration.days <= Math.min(window, hydration.entries) &&
    (hydration.days === 0) === (hydration.entries === 0) &&
    hydration.recordedMl >= hydration.entries && hydration.recordedMl <= hydration.entries * 5000)),
);

export type WellnessReflection = z.infer<typeof wellnessReflectionSchema>;

type Recorded = { id: string; occurred_at: string };
type CheckIn = Recorded & { mood: typeof moods[number] | null; energy: typeof energies[number] | null };
type Water = Recorded & { amount_ml: number };
type DailyReflection = { date: string; mood: CheckIn["mood"]; energy: CheckIn["energy"]; waterMl: number | null };

const dhaka = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
});

export const dhakaDay = (date: Date) => dhaka.format(date);

export function reflectionStart(end: string, window: 7 | 30) {
  const date = new Date(`${z.iso.date().parse(end)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - window + 1);
  return date.toISOString().slice(0, 10);
}

export function projectWellnessReflection(
  checkIns: readonly CheckIn[] | null,
  water: readonly Water[] | null,
  end: string,
  window: 7 | 30,
) {
  const start = reflectionStart(end, window);
  const startTime = Date.parse(`${start}T00:00:00+06:00`);
  const firstDate = Date.parse(`${start}T00:00:00Z`);
  const isLimited = (rows: readonly Recorded[]) =>
    rows.length === 100 && rows.every(row => Date.parse(row.occurred_at) >= startTime);
  function inWindow<T extends Recorded>(rows: readonly T[]) {
    const ids = new Set<string>();
    return rows
      .map(row => ({ row, time: Date.parse(row.occurred_at) }))
      .filter(({ time }) => Number.isFinite(time))
      .sort((a, b) => b.time - a.time || a.row.id.localeCompare(b.row.id))
      .flatMap(({ row, time }) => {
        const day = dhakaDay(new Date(time));
        if (day < start || day > end || ids.has(row.id)) return [];
        ids.add(row.id);
        return [{ day, row }];
      });
  }
  const entries = checkIns && inWindow(checkIns);
  const waterEntries = water && inWindow(water);
  const mood = { comfortable: 0, mixed: 0, difficult: 0, prefer_not_to_say: 0 };
  const energy = { low: 0, medium: 0, high: 0, prefer_not_to_say: 0 };
  const daily = Array.from({ length: window }, (_, index): DailyReflection => ({
    date: new Date(firstDate + index * 86_400_000).toISOString().slice(0, 10),
    mood: null, energy: null, waterMl: null,
  }));
  const byDate = new Map(daily.map(row => [row.date, row]));
  for (const { day, row } of entries ?? []) {
    // A blank field does not erase an earlier choice. An explicit opt-out does.
    const value = byDate.get(day)!;
    if (row.mood !== null && value.mood === null) { mood[row.mood]++; value.mood = row.mood; }
    if (row.energy !== null && value.energy === null) { energy[row.energy]++; value.energy = row.energy; }
  }
  for (const { day, row } of waterEntries ?? []) {
    const value = byDate.get(day)!;
    value.waterMl = (value.waterMl ?? 0) + waterAmount.parse(row.amount_ml);
  }
  const summary = wellnessReflectionSchema.parse({
    window,
    wellbeing: entries && {
      entries: entries.length, days: new Set(entries.map(entry => entry.day)).size,
      mood, energy, limited: isLimited(checkIns ?? []),
    },
    hydration: waterEntries && {
      entries: waterEntries.length,
      days: new Set(waterEntries.map(entry => entry.day)).size,
      recordedMl: waterEntries.reduce((sum, { row }) => sum + row.amount_ml, 0),
      limited: isLimited(water ?? []),
    },
  });
  return { summary, daily };
}

export const reflectionMetrics = ["mood", "energy", "water"] as const;
export type ReflectionMetric = typeof reflectionMetrics[number];
export const reflectionTemplates = ["days_with_answer", "recorded_water"] as const;
export type ReflectionFact = {
  id: string;
  metric: ReflectionMetric;
  window: 7 | 30;
  numerator: number;
  denominator: number;
  unit: "days" | "mL";
  templateId: typeof reflectionTemplates[number];
};

export function reflectionFacts(snapshot: WellnessReflection, metrics: readonly ReflectionMetric[]) {
  const { window, wellbeing, hydration } = snapshot;
  const facts: ReflectionFact[] = [];
  for (const metric of reflectionMetrics) {
    if (!metrics.includes(metric)) continue;
    if (metric === "water") {
      if (hydration && !hydration.limited && hydration.days >= 5) facts.push({
        id: `${window}-water-total`, metric, window, numerator: hydration.recordedMl,
        denominator: hydration.days, unit: "mL", templateId: "recorded_water",
      });
    } else if (wellbeing && !wellbeing.limited) {
      const values = wellbeing[metric];
      if (total(values) - values.prefer_not_to_say < 5) continue;
      for (const [answer, numerator] of Object.entries(values)) {
        if (answer === "prefer_not_to_say" || numerator === 0) continue;
        // Denominator is days she answered this metric, not the whole
        // window: "3 of 7 days" must not imply she answered all 7.
        facts.push({ id: `${window}-${metric}-${answer}`, metric, window, numerator,
          denominator: total(values), unit: "days", templateId: "days_with_answer" });
      }
    }
  }
  return facts;
}

// Fixed public fixture. The demo endpoint never receives a personal snapshot.
export const syntheticReflectionFacts = reflectionFacts({
  window: 7,
  wellbeing: {
    entries: 5, days: 5, limited: false,
    mood: { comfortable: 3, mixed: 2, difficult: 0, prefer_not_to_say: 0 },
    energy: { low: 1, medium: 3, high: 1, prefer_not_to_say: 0 },
  },
  hydration: { entries: 6, days: 5, recordedMl: 1100, limited: false },
}, reflectionMetrics);
