import { z } from "zod";
import { stageOn } from "./life-stage";

const id = z.string().min(1);
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });
export const accountRecordsSchema = z.object({
  pregnancies: z.array(z.object({ id, label: z.string(), estimated_due_date: date.nullable(), last_menstrual_period_date: date.nullable(), source_note: z.string().nullable().optional(), created_at: timestamp.optional(), status: z.string().nullable().optional(), outcome: z.string().nullable().optional(), ended_on: date.nullable().optional() })),
  babies: z.array(z.object({ id, pregnancy_id: id.nullable(), label: z.string(), birth_date: date.nullable() })),
  observations: z.array(z.object({ id, subject: z.enum(["mother", "baby"]), pregnancy_id: id.nullable().optional(), baby_id: id.optional(), kind: z.string(), value: z.string(), unit: z.string().nullable(), observed_at: timestamp, source: z.string(), verification: z.string(), source_note: z.string().nullable().optional() })),
  conditions: z.array(z.object({ id, pregnancy_id: id.nullable(), label: z.string(), documented_at: timestamp, source_note: z.string().nullable() })),
  symptomNotes: z.array(z.object({ id, pregnancy_id: id.nullable(), note: z.string(), occurred_at: timestamp })),
  visits: z.array(z.object({ id, subject: z.enum(["mother", "baby"]), pregnancy_id: id.nullable(), baby_id: id.nullable(), occurred_at: timestamp, place_note: z.string().nullable(), note: z.string().nullable() })),
  corrections: z.array(z.object({ id, subject: z.enum(["mother", "baby"]), old_observation_id: id, new_observation_id: id, reason: z.string(), corrected_at: timestamp })),
});
export type AccountRecordsData = z.infer<typeof accountRecordsSchema>;
export type AccountPregnancy = AccountRecordsData["pregnancies"][number];
export type GuideSelection = { week: number; day: number };
/** Her own pick first; otherwise the pregnancy that covers today (the same one the stage line uses), then any with dates. */
export function selectAccountPregnancy<T extends AccountPregnancy>(pregnancies: readonly T[], selectedId: string, currentId?: string | null): T | undefined {
  return pregnancies.find((item) => item.id === selectedId)
    ?? (currentId ? pregnancies.find((item) => item.id === currentId) : undefined)
    ?? pregnancies.find((item) => item.estimated_due_date || item.last_menstrual_period_date)
    ?? pregnancies[0];
}
export function belongsToPregnancy(item: { subject: "mother" | "baby"; pregnancy_id?: string | null; baby_id?: string | null }, pregnancyId: string | undefined, babies: AccountRecordsData["babies"]) {
  if (!pregnancyId) return true;
  return item.subject === "mother" ? item.pregnancy_id === pregnancyId : babies.some((baby) => baby.id === item.baby_id && baby.pregnancy_id === pregnancyId);
}

/** THE current pregnancy, one rule everywhere (dashboard, Jibonrekha,
 * profile, Bondhon stage): the record covering today, else any with dates.
 * Picking "first with dates" in one place and "covering today" in another
 * showed two different weeks/due dates for the same mother. */
export function currentAccountPregnancy<T extends AccountPregnancy>(
  pregnancies: readonly T[],
  babies: readonly { pregnancy_id: string | null; birth_date: string | null }[],
  today: string,
): T | undefined {
  const coveringId = stageOn(today, { pregnancies: [...pregnancies], babies: babies.map(baby => ({ id: baby.pregnancy_id ?? "", pregnancy_id: baby.pregnancy_id, birth_date: baby.birth_date })) }).pregnancyId;
  return selectAccountPregnancy(pregnancies, "", coveringId);
}
