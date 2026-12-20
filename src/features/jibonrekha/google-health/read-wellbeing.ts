import "server-only";
import { z } from "zod";
import { googleHealthActivitySchema, googleHealthWellbeingSchema } from "@/lib/contracts/jibonrekha-current";
import { decryptToken } from "./oauth";
import type { googleHealthConfig } from "./server";

const shape = googleHealthWellbeingSchema.shape;

export async function readGoogleWellbeing(config: NonNullable<ReturnType<typeof googleHealthConfig>>,
    ownerId: string, from: string, through: string) {
    const { data, error } = await config.db.from("jibonrekha_google_health_sleep_days")
        .select("local_date,ciphertext,steps_ciphertext,heart_ciphertext,weight_ciphertext,resting_ciphertext,hrv_ciphertext,exercise_ciphertext,energy_ciphertext,latest_heart_ciphertext,distance_ciphertext,oxygen_ciphertext")
        .eq("owner_id", ownerId).gte("local_date", from).lte("local_date", through)
        .order("local_date", { ascending: false }).limit(366);
    if (error) return null;
    try {
        type Column = Exclude<keyof (typeof data)[number], "local_date">;
        function read<T>(column: Column, label: string, schema: z.ZodType<T>) {
            return data!.flatMap(row => row[column] === null ? [] : [
                schema.parse(JSON.parse(decryptToken(row[column], config.key, `${ownerId}:${label}:${row.local_date}`))),
            ]);
        }
        const steps = data.flatMap(row => {
            if (row.steps_ciphertext === null) return [];
            const payload: unknown = JSON.parse(decryptToken(row.steps_ciphertext, config.key, `${ownerId}:steps:${row.local_date}`));
            return [{ date: row.local_date as string, ...googleHealthActivitySchema.parse(typeof payload === "number" ? { steps: payload } : payload) }];
        });
        const latestHeartByDay = read("latest_heart_ciphertext", "latest-heart", shape.latestHeart.unwrap());
        return {
            days: read("ciphertext", "sleep", shape.days.element), steps,
            heart: read("heart_ciphertext", "heart", shape.heart.element),
            weight: read("weight_ciphertext", "weight", shape.weight.element),
            resting: read("resting_ciphertext", "resting", shape.resting.element),
            hrv: read("hrv_ciphertext", "hrv", shape.hrv.element),
            exercise: read("exercise_ciphertext", "exercise", shape.exercise.element),
            energy: read("energy_ciphertext", "energy", shape.energy.element),
            distance: read("distance_ciphertext", "distance", z.object({ date: z.iso.date(), meters: z.number().nonnegative() })),
            oxygen: read("oxygen_ciphertext", "oxygen", z.object({ date: z.iso.date(), percentage: z.number().min(0).max(100) })),
            latestHeartByDay,
        };
    } catch {
        return null;
    }
}
