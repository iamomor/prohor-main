import { z } from "zod";
import { sleepDaySchema } from "../../features/jibonrekha/google-health/sleep";
import { healthRangeDays } from "../../features/jibonrekha/health-history";

export const healthHistoryQuerySchema = z.object({
  from: z.iso.date(), to: z.iso.date(), pregnancy: z.uuid().nullish(),
}).refine(range => {
  const days = healthRangeDays(range);
  return days >= 1 && days <= 366;
});
export const bluetoothPulseRequest = z.strictObject({
  consent: z.literal(true), bpm: z.number().int().min(20).max(250), at: z.iso.datetime({ offset: true }),
});
export const bluetoothPulseDeleteRequest = z.strictObject({ confirm: z.literal(true) });

const historyDate = z.iso.date();
const historyMetric = z.enum(["steps", "distance", "exercise", "active_minutes", "energy", "sleep", "oxygen_saturation",
  "heart_average", "heart_latest", "heart_min", "heart_max", "resting_heart", "hrv", "hrv_deep", "pulse", "weight", "blood_pressure",
  "hemoglobin", "glucose_mmol", "glucose_mg", "temperature", "fetal_heart_rate"]);
const historyStageMinutes = z.record(z.string(), z.number());
const historyInterval = { start: z.string(), end: z.string() };
const historyPoint = z.strictObject({
  date: historyDate, metric: historyMetric, value: z.number(), second: z.number().optional(),
  source: z.enum(["google", "phone", "manual", "clinical", "bluetooth"]), writer: z.string().nullish(),
  measuredAt: z.string().optional(), updatedAt: z.string().optional(),
  start: z.string().optional(), end: z.string().optional(), synthetic: z.boolean().optional(),
  stages: historyStageMinutes.optional(),
  sessions: z.array(z.strictObject({ ...historyInterval, type: z.string(), minutes: z.number() })).optional(),
  oxygenMethod: z.enum(["sleep-average", "spot"]).optional(),
  provenance: z.literal("reviewed-report").optional(),
});
export const healthHistoryResponse = z.strictObject({
  days: z.array(z.strictObject({ date: historyDate, metric: historyMetric, primary: z.array(historyPoint), alternatives: z.array(historyPoint) })),
  sessions: z.array(z.strictObject({
    ...historyInterval, date: historyDate, source: z.enum(["phone", "google"]), metric: z.enum(["sleep", "exercise"]),
    writer: z.string().optional(), exerciseType: z.number().optional(),
    stages: z.array(z.strictObject({ ...historyInterval, stage: z.number() })).optional(), stageMinutes: historyStageMinutes.optional(),
  })),
  today: historyDate, synthetic: z.boolean(),
  unavailable: z.array(z.enum(["phone", "google", "records", "connected-history", "pregnancy-dates", "overlap"])),
});

const dailyMetric = z.enum(["sleep_minutes", "steps", "active_minutes", "pulse_bpm"]);

export const dailyRangeSchema = z.object({ from: z.iso.date(), to: z.iso.date() }).refine(
  ({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 62 * 86400000,
);
export const dailySaveSchema = z.strictObject({
  date: z.iso.date(),
  metric: dailyMetric,
  value: z.number().finite().nonnegative().max(200000).nullable(),
  revision: z.number().int().min(1).nullable(),
  correction: z.boolean().optional(),
});
export const dailyEntrySchema = z.object({
  local_date: z.iso.date(),
  metric: dailyMetric,
  value: z.number(),
  revision: z.number().int(),
  updated_at: z.string(),
});

export const googleHealthConsentSchema = z.strictObject({
  consent: z.literal(true),
  categories: z.array(z.enum(["sleep", "activity", "measurements"])).min(1).max(3),
});
export const googleHealthDaysSchema = z.enum(["1", "7", "30"]);
export const googleHealthActivitySchema = z.object({
  steps: z.number().int().nonnegative().max(200000).optional(),
  activeMinutes: z.number().int().nonnegative().max(1440).optional(),
});

const date = z.iso.date();
const minutes = z.number().int().nonnegative();
const pulse = z.number().min(1).max(300);
const instant = z.iso.datetime();

export const googleHealthWellbeingSchema = z.strictObject({
  days: z.array(sleepDaySchema).max(30),
  steps: z.array(googleHealthActivitySchema.extend({ date })).max(30),
  heart: z.array(z.object({ date, average: pulse, min: pulse.optional(), max: pulse.optional() })).max(30),
  resting: z.array(z.object({ date, bpm: z.number().min(20).max(250) })).max(30),
  hrv: z.array(z.object({
    date,
    averageMs: z.number().positive().optional(),
    deepSleepRmssdMs: z.number().positive().optional(),
  })).max(30),
  exercise: z.array(z.object({
    date, minutes,
    sessions: z.array(z.object({ type: z.string(), minutes, start: instant, end: instant })).max(20),
  })).max(30),
  energy: z.array(z.object({ date, activeKcal: z.number().nonnegative() })).max(30),
  latestHeart: z.object({ date, bpm: pulse, measuredAt: instant }).nullable(),
  weight: z.array(z.object({ date, kilograms: z.number().positive().max(1000), measuredAt: instant })).max(30),
  distance: z.array(z.object({ date, meters: z.number().nonnegative() })).max(30),
  oxygen: z.array(z.object({ date, percentage: z.number().min(0).max(100) })).max(30),
  partial: z.boolean(),
});
