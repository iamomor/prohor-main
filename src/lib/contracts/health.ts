import { z } from "zod";
import {
  dateSchema, idSchema, nonEmptyText, provenanceSchema, recordDestinationSchema,
  rowShape, timestampSchema,
} from "./common";

/** Decimal strings preserve the recorded precision. Ranges below are generous
 * anti-typo plausibility bounds per kind+unit, not clinical advice or limits:
 * they only reject values no real report or home reading could carry (an extra
 * digit, a unit mix-up), so Bujhi extraction of real reports still passes. */
const decimalSchema = z.string().regex(/^-?\d{1,9}(\.\d{1,6})?$/);
const numericMeasurement = <T extends string, U extends readonly [string, ...string[]]>(
  kind: T, units: U, ranges: Record<U[number], readonly [number, number]>,
) => z.strictObject({ kind: z.literal(kind), value: decimalSchema, unit: z.enum(units) })
  .refine(measurement => {
    const [min, max] = ranges[measurement.unit as U[number]];
    const value = Number(measurement.value);
    return value >= min && value <= max;
  }, { message: "Value is outside the possible range for its unit; check the digits and unit." });

const measurements = {
  weight: numericMeasurement("weight", ["kg", "g"] as const, { kg: [0.2, 500], g: [200, 500000] }),
  temperature: numericMeasurement("temperature", ["Cel", "[degF]"] as const, { Cel: [25, 45], "[degF]": [77, 113] }),
  systolic: numericMeasurement("systolic_blood_pressure", ["mm[Hg]"] as const, { "mm[Hg]": [20, 400] }),
  diastolic: numericMeasurement("diastolic_blood_pressure", ["mm[Hg]"] as const, { "mm[Hg]": [10, 300] }),
  hemoglobin: numericMeasurement("hemoglobin", ["g/dL"] as const, { "g/dL": [1, 25] }),
  glucose: numericMeasurement("glucose", ["mg/dL", "mmol/L"] as const, { "mg/dL": [10, 1000], "mmol/L": [0.5, 60] }),
  fetalHeartRate: numericMeasurement("fetal_heart_rate", ["/min"] as const, { "/min": [30, 260] }),
  note: z.strictObject({ kind: z.literal("note"), value: nonEmptyText(2000), unit: z.null() }),
};

/** Baby-only kinds (migration 20261211195242). Positive numbers with the same
 * generous anti-typo ceilings; no clinical range is implied. */
const positiveDecimal = (max: number) => decimalSchema.refine(value =>
  !value.startsWith("-") && !/^0+(\.0+)?$/.test(value) && Number(value) <= max);
const positiveCount = z.string().regex(/^\d{1,9}$/).refine(value => !/^0+$/.test(value) && Number(value) <= 100);
const babyText = <T extends string>(kind: T) => z.strictObject({ kind: z.literal(kind), value: nonEmptyText(200), unit: z.null() });
const newborn = {
  length: z.strictObject({ kind: z.literal("length"), value: positiveDecimal(150), unit: z.literal("cm") }),
  headCircumference: z.strictObject({ kind: z.literal("head_circumference"), value: positiveDecimal(100), unit: z.literal("cm") }),
  feeding: z.strictObject({ kind: z.literal("feeding"), value: positiveDecimal(2000), unit: z.enum(["min", "mL"]) })
    .refine(measurement => measurement.unit !== "min" || Number(measurement.value) <= 1440),
  sleep: z.strictObject({ kind: z.literal("sleep"), value: positiveDecimal(1440), unit: z.literal("min") }),
  diaperWet: z.strictObject({ kind: z.literal("diaper_wet"), value: positiveCount, unit: z.literal("{count}") }),
  diaperDirty: z.strictObject({ kind: z.literal("diaper_dirty"), value: positiveCount, unit: z.literal("{count}") }),
  vaccineDose: babyText("vaccine_dose"),
  vaccineMissed: babyText("vaccine_missed"),
  vaccineUnknown: babyText("vaccine_unknown"),
  milestone: babyText("milestone"),
};
/** Kinds that only a baby record accepts. */
export const newbornKinds = ["length", "head_circumference", "feeding", "sleep", "diaper_wet", "diaper_dirty", "vaccine_dose", "vaccine_missed", "vaccine_unknown", "milestone"] as const;

/** Explicit unions keep runtime rules and inferred TypeScript types consistent. */
export const maternalMeasurementSchema = z.discriminatedUnion("kind", [
  measurements.weight, measurements.temperature, measurements.systolic, measurements.diastolic,
  measurements.hemoglobin, measurements.glucose, measurements.note,
]);
export const babyMeasurementSchema = z.discriminatedUnion("kind", [
  measurements.weight, measurements.temperature, measurements.fetalHeartRate, measurements.note,
  ...Object.values(newborn),
]);
export const measurementSchema = z.discriminatedUnion("kind", [
  ...maternalMeasurementSchema.options, measurements.fetalHeartRate, ...Object.values(newborn),
]);
export type Measurement = z.infer<typeof measurementSchema>;

export function measurementFitsDestination(
  destination: z.infer<typeof recordDestinationSchema>, measurement: Measurement,
): boolean {
  return (destination.subject === "mother" ? maternalMeasurementSchema : babyMeasurementSchema)
    .safeParse(measurement).success;
}

export const createPregnancyRequestSchema = z.strictObject({
  estimatedDueDate: dateSchema.nullable(),
  lastMenstrualPeriodDate: dateSchema.nullable(),
  label: nonEmptyText(100),
});
export const pregnancyRecordSchema = z.strictObject({
  ...rowShape, ...createPregnancyRequestSchema.shape, provenance: provenanceSchema,
});
export const createBabyRequestSchema = z.strictObject({
  pregnancyId: idSchema.nullable(), label: nonEmptyText(100), birthDate: dateSchema.nullable(),
});
export const babyRecordSchema = z.strictObject({ ...rowShape, ...createBabyRequestSchema.shape });
export const createMaternalConditionRequestSchema = z.strictObject({
  pregnancyId: idSchema.nullable(), label: nonEmptyText(300), documentedAt: timestampSchema,
  sourceNote: nonEmptyText(500).nullable(),
});
export const maternalConditionSchema = z.strictObject({
  ...rowShape, ...createMaternalConditionRequestSchema.omit({ sourceNote: true }).shape,
  provenance: provenanceSchema,
});
export const createSymptomNoteRequestSchema = z.strictObject({
  pregnancyId: idSchema.nullable(), note: nonEmptyText(2000), occurredAt: timestampSchema,
});
function observationSchema<S extends z.ZodRawShape>(extra: S) {
  return z.union([
    z.strictObject({
      ...extra, destination: recordDestinationSchema.options[0],
      measurement: maternalMeasurementSchema, observedAt: timestampSchema,
    }),
    z.strictObject({
      ...extra, destination: recordDestinationSchema.options[1],
      measurement: babyMeasurementSchema, observedAt: timestampSchema,
    }),
  ]);
}

export const createObservationRequestSchema = observationSchema({
  sourceNote: nonEmptyText(500).nullable(),
});
export const healthObservationSchema = observationSchema({ ...rowShape, provenance: provenanceSchema });

export type PregnancyRecord = z.infer<typeof pregnancyRecordSchema>;
export type BabyRecord = z.infer<typeof babyRecordSchema>;
export type MaternalCondition = z.infer<typeof maternalConditionSchema>;
export type CreateObservationRequest = z.infer<typeof createObservationRequestSchema>;
export type HealthObservation = z.infer<typeof healthObservationSchema>;
