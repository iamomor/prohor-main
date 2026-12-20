import { z } from "zod";

const dateTime = z.iso.datetime({ offset: true });
const base = {
    record_key: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
    local_date: z.iso.date(),
    observed_at: dateTime,
    source_revision: dateTime,
    origin_package: z.string().max(200).regex(/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/u),
};
const interval = { started_at: dateTime, ended_at: dateTime };
const stage = z.strictObject({ stage: z.number().int().min(0).max(7), start: dateTime, end: dateTime });
export const bloodPressurePair = z.object({
    value: z.number().min(20).max(400), secondary: z.number().min(10).max(300),
}).refine(record => record.value > record.secondary);
export const connectedObservation = z.discriminatedUnion("kind", [
    z.strictObject({ ...base, kind: z.literal("sleep_session"), ...interval, stages: z.array(stage).max(500) }),
    z.strictObject({ ...base, kind: z.literal("exercise_session"), ...interval, exercise_type: z.number().int().min(0).max(1000) }),
    z.strictObject({ ...base, kind: z.literal("blood_pressure"), ...bloodPressurePair.shape }),
]).refine(row => {
    if (row.kind === "blood_pressure") return bloodPressurePair.safeParse(row).success;
    const start = Date.parse(row.started_at);
    const end = Date.parse(row.ended_at);
    const expected = row.kind === "sleep_session" ? end : start;
    if (end <= start || end - start > 2 * 86400000 || Date.parse(row.observed_at) !== expected) return false;
    if (row.kind !== "sleep_session") return true;
    let previous = start;
    return [...row.stages].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).every(stage => {
        const stageStart = Date.parse(stage.start);
        const stageEnd = Date.parse(stage.end);
        const valid = stageStart >= previous && stageEnd > stageStart && stageEnd <= end;
        previous = stageEnd;
        return valid;
    });
});
