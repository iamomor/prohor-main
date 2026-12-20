import { z } from "zod";
import { connectedObservation } from "./jibonrekha-observations";

export const phoneSecret = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);
export const phoneLinkRequest = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("prepare") }),
    z.strictObject({ action: z.literal("revoke"), deleteImports: z.boolean() }),
    z.strictObject({ action: z.literal("redeem"), code: phoneSecret, token: phoneSecret }),
]);
export const phoneOrigin = z.string().max(200).regex(/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/u);
export const phoneStep = z.strictObject({
    local_date: z.iso.date(),
    steps: z.number().int().min(0).max(200_000),
    origin_package: phoneOrigin.nullable(),
    read_at: z.iso.datetime({ offset: true }),
});
export const phoneMetricLimits = {
    heart_average: [1, 300], resting_heart: [1, 300], sleep: [0, 1440],
    oxygen_saturation: [0, 100], distance: [0, 1_000_000], exercise: [0, 1440],
} as const;
export type PhoneMetric = keyof typeof phoneMetricLimits;
export const phoneMetric = z.strictObject({
    local_date: z.iso.date(),
    metric: z.enum(["heart_average", "resting_heart", "sleep", "oxygen_saturation", "distance", "exercise"]),
    value: z.number(),
    origin_package: phoneOrigin.nullable(),
    measured_at: z.iso.datetime({ offset: true }).nullable(),
    read_at: z.iso.datetime({ offset: true }),
}).refine(row => {
    const [min, max] = phoneMetricLimits[row.metric];
    return row.value >= min && row.value <= max &&
        (row.measured_at === null || Date.parse(row.measured_at) <= Date.parse(row.read_at)) &&
        (row.measured_at !== null) === (row.metric === "resting_heart" || row.metric === "oxygen_saturation");
});
export const phoneBatch = z.strictObject({
    entries: z.array(phoneStep).max(7).refine(entries => new Set(entries.map(row => row.local_date)).size === entries.length),
    metrics: z.array(phoneMetric).max(42).refine(rows =>
        new Set(rows.map(row => row.local_date + "/" + row.metric)).size === rows.length).optional(),
    observations: z.array(connectedObservation).max(12).refine(rows =>
        new Set(rows.map(row => row.kind + "/" + row.record_key)).size === rows.length).optional(),
});

export const savedPhoneStep = phoneStep.extend({ received_at: z.iso.datetime({ offset: true }) });
export type SavedPhoneStep = z.infer<typeof savedPhoneStep>;
export const savedPhoneMetric = phoneMetric.safeExtend({ received_at: z.iso.datetime({ offset: true }) });
export type SavedPhoneMetric = z.infer<typeof savedPhoneMetric>;
