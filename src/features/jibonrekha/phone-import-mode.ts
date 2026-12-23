import type { z } from "zod";
import type { phoneBatch } from "@/lib/contracts/jibonrekha-phone";

const fixtureValues = { heart_average: 72, resting_heart: 61, sleep: 425, oxygen_saturation: 98, distance: 1100, exercise: 22 };

export function syntheticPhoneOrigin(origin: string | null) {
    return origin === "test.prohor_sync" || origin === "test.wifi_acceptance";
}

export function phoneImportRejection(
    batch: z.infer<typeof phoneBatch>, mode: string | null, today: string,
    { syntheticReview, realEnabled }: { syntheticReview: boolean; realEnabled: boolean },
) {
    if (mode === "health-connect") {
        if (syntheticReview || !realEnabled) return "real-sync-disabled";
        if ([...batch.entries, ...(batch.metrics ?? []), ...(batch.observations ?? [])]
            .some(row => syntheticPhoneOrigin(row.origin_package))) return "synthetic-review-only";
        return null;
    }
    if (!syntheticReview || mode !== null || batch.observations?.length) return "synthetic-review-only";
    const fixture = (row: { origin_package: string | null; local_date: string }) =>
        row.origin_package === "test.prohor_sync" && row.local_date === today;
    return batch.entries.every(row => fixture(row) && row.steps === 1400) &&
        (batch.metrics ?? []).every(row => fixture(row) && row.value === fixtureValues[row.metric])
        ? null : "synthetic-review-only";
}
