import "server-only";
import { z } from "zod";
import { googleHealthActivitySchema, googleHealthWellbeingSchema } from "@/lib/contracts/jibonrekha-current";
import { decryptToken, scopes } from "./oauth";
import type { googleHealthConfig } from "./server";

const shape = googleHealthWellbeingSchema.shape;

const emptyWellbeing = () => ({
    days: [], steps: [], heart: [], weight: [], resting: [], hrv: [], exercise: [],
    energy: [], distance: [], oxygen: [], latestHeartByDay: [], partial: false,
});

/**
 * Reads imported Google days, gated by the connection's granted scopes: with
 * no connection (grantedScopes null) nothing is returned, and each category
 * is read only while its scope is still granted, so rows left behind by a
 * disconnect or a consent shrink never surface. A single corrupt row is
 * skipped (partial: true) instead of poisoning the whole read.
 */
export async function readGoogleWellbeing(config: NonNullable<ReturnType<typeof googleHealthConfig>>,
    ownerId: string, from: string, through: string, grantedScopes: readonly string[] | null = null) {
    if (!grantedScopes?.length) return emptyWellbeing();
    const sleepAllowed = grantedScopes.includes(scopes.sleep);
    const activityAllowed = grantedScopes.includes(scopes.activity);
    const measurementsAllowed = grantedScopes.includes(scopes.measurements);
    if (!sleepAllowed && !activityAllowed && !measurementsAllowed) return emptyWellbeing();
    const { data, error } = await config.db.from("jibonrekha_google_health_sleep_days")
        .select("local_date,ciphertext,steps_ciphertext,heart_ciphertext,weight_ciphertext,resting_ciphertext,hrv_ciphertext,exercise_ciphertext,energy_ciphertext,latest_heart_ciphertext,distance_ciphertext,oxygen_ciphertext")
        .eq("owner_id", ownerId).gte("local_date", from).lte("local_date", through)
        .order("local_date", { ascending: false }).limit(366);
    if (error || !data) return null;
    let partial = false;
    type Column = Exclude<keyof (typeof data)[number], "local_date">;
    function read<T>(allowed: boolean, column: Column, label: string, schema: z.ZodType<T>): T[] {
        if (!allowed) return [];
        return data!.flatMap(row => {
            if (row[column] === null) return [];
            try {
                return [schema.parse(JSON.parse(decryptToken(row[column], config.key, `${ownerId}:${label}:${row.local_date}`)))];
            } catch {
                partial = true;
                return [];
            }
        });
    }
    const steps = !activityAllowed ? [] : data.flatMap(row => {
        if (row.steps_ciphertext === null) return [];
        try {
            const payload: unknown = JSON.parse(decryptToken(row.steps_ciphertext, config.key, `${ownerId}:steps:${row.local_date}`));
            return [{ date: row.local_date as string, ...googleHealthActivitySchema.parse(typeof payload === "number" ? { steps: payload } : payload) }];
        } catch {
            partial = true;
            return [];
        }
    });
    return {
        days: read(sleepAllowed, "ciphertext", "sleep", shape.days.element), steps,
        heart: read(measurementsAllowed, "heart_ciphertext", "heart", shape.heart.element),
        weight: read(measurementsAllowed, "weight_ciphertext", "weight", shape.weight.element),
        resting: read(measurementsAllowed, "resting_ciphertext", "resting", shape.resting.element),
        hrv: read(measurementsAllowed, "hrv_ciphertext", "hrv", shape.hrv.element),
        exercise: read(activityAllowed, "exercise_ciphertext", "exercise", shape.exercise.element),
        energy: read(activityAllowed, "energy_ciphertext", "energy", shape.energy.element),
        distance: read(activityAllowed, "distance_ciphertext", "distance", shape.distance.element),
        oxygen: read(measurementsAllowed, "oxygen_ciphertext", "oxygen", shape.oxygen.element),
        latestHeartByDay: read(measurementsAllowed, "latest_heart_ciphertext", "latest-heart", shape.latestHeart.unwrap()),
        partial,
    };
}
