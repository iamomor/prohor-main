import { z } from "zod";

type IdentityResult =
    | { status: "verified"; healthUserId: string }
    | { status: "authorization-required" | "profile-required" | "unavailable" };

/** Reads the Google Health user behind an access token (users/me/identity). */
export async function readGoogleHealthIdentity(accessToken: string, request = fetch): Promise<IdentityResult> {
    const response = await request("https://health.googleapis.com/v4/users/me/identity", {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401) return { status: "authorization-required" };
    if (response.status === 400) {
        const result = z.object({ error: z.object({
            status: z.literal("FAILED_PRECONDITION"),
            details: z.array(z.object({ reason: z.string(), domain: z.string() })),
        }) }).safeParse(await response.json());
        if (result.success && result.data.error.details.some(detail =>
            detail.domain === "health.googleapis.com" && detail.reason === "ACCOUNT_NOT_LINKED"))
            return { status: "profile-required" };
    }
    if (!response.ok) return { status: "unavailable" };
    const identity = z.object({
        healthUserId: z.string().regex(/^[A-Za-z0-9-]{1,63}$/u),
    }).safeParse(await response.json());
    return identity.success ? { status: "verified", healthUserId: identity.data.healthUserId } : { status: "unavailable" };
}

export async function verifyGoogleHealthIdentity(accessToken: string, request = fetch) {
    return (await readGoogleHealthIdentity(accessToken, request)).status;
}

const dataTypeSchema = z.enum([
    "sleep", "steps", "active-minutes", "exercise", "heart-rate",
    "daily-resting-heart-rate", "daily-heart-rate-variability",
    "active-energy-burned", "total-calories", "weight",
]);

const pageSchema = z.object({
    dataPoints: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
    nextPageToken: z.string().max(8192).optional(),
});

const stepRollupSchema = z.object({
    rollupDataPoints: z.array(z.object({
        civilStartTime: z.object({ date: z.object({
            year: z.number().int().min(1000).max(9999),
            month: z.number().int().min(1).max(12),
            day: z.number().int().min(1).max(31),
        }) }),
        steps: z.object({ countSum: z.string().regex(/^\d{1,10}$/u) }).optional(),
        distance: z.object({ millimetersSum: z.string().regex(/^\d{1,10}$/u) }).optional(),
        activeMinutes: z.object({
            activeMinutesRollupByActivityLevel: z.array(z.object({
                activityLevel: z.enum(["ACTIVITY_LEVEL_UNSPECIFIED", "LIGHT", "MODERATE", "VIGOROUS"]),
                activeMinutesSum: z.string().regex(/^\d{1,4}$/u),
            })).max(4),
        }).optional(),
    })).max(7).default([]),
    nextPageToken: z.string().max(8192).optional(),
});

function civilMidnight(date: string) {
    const [year, month, day] = z.iso.date().parse(date).split("-").map(Number);
    return { date: { year, month, day }, time: { hours: 0, minutes: 0, seconds: 0 } };
}

const heartRollups = z.object({
    rollupDataPoints: z.array(z.object({
        civilStartTime: z.object({ date: z.object({ year: z.number().int().min(1000).max(9999),
            month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) }) }),
        heartRate: z.object({
            beatsPerMinuteAvg: z.number().min(1).max(300),
            beatsPerMinuteMin: z.number().min(1).max(300).optional(),
            beatsPerMinuteMax: z.number().min(1).max(300).optional(),
        }).optional(),
    })).max(7).default([]),
    nextPageToken: z.string().max(8192).optional(),
});

export async function dailyHeartRate(accessToken: string, from: string, until: string, request = fetch) {
    const span = Date.parse(until) - Date.parse(from);
    if (!(span > 0 && span <= 7 * 86400000)) throw new Error("Invalid heart rate range");
    const range = { start: civilMidnight(from), end: civilMidnight(until) };
    const days = new Set<string>();
    const points = [];
    let pageToken: string | undefined;
    for (let page = 0; page < 7; page++) {
        const response = await request("https://health.googleapis.com/v4/users/me/dataTypes/heart-rate/dataPoints:dailyRollUp", {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ range, windowSizeDays: 1, pageSize: 7, pageToken }),
            cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw Object.assign(new Error(`Google Health heart rate rollup failed (${response.status})`), { status: response.status });
        const result = heartRollups.parse(await response.json());
        for (const row of result.rollupDataPoints) {
            const { year, month, day } = row.civilStartTime.date;
            const date = z.iso.date().parse([year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-"));
            if (date < from || date >= until || days.has(date)) throw new Error("Invalid heart rate rollup date");
            days.add(date);
            if (!row.heartRate) continue;
            const { beatsPerMinuteAvg: average, beatsPerMinuteMin: min, beatsPerMinuteMax: max } = row.heartRate;
            if ((min !== undefined && min > average) || (max !== undefined && max < average))
                throw new Error("Invalid heart rate rollup range");
            points.push({ date, average, min, max });
        }
        pageToken = result.nextPageToken;
        if (!pageToken) return points;
    }
    throw new Error("Incomplete Google Health heart rate rollup");
}

async function dailyRollup(type: "steps" | "active-minutes" | "distance", accessToken: string, from: string, until: string, request: typeof fetch) {
    const span = Date.parse(until) - Date.parse(from);
    if (!(span > 0 && span <= 7 * 86400000)) throw new Error("Invalid step rollup range");
    const values = new Map<string, number>();
    const seen = new Set<string>();
    let pageToken: string | undefined;
    for (let page = 0; page < 7; page++) {
        const response = await request(`https://health.googleapis.com/v4/users/me/dataTypes/${type}/dataPoints:dailyRollUp`, {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ range: { start: civilMidnight(from), end: civilMidnight(until) }, windowSizeDays: 1, pageSize: 7, pageToken }),
            cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) throw Object.assign(new Error(`Google Health step rollup failed (${response.status})`), { status: response.status });
        const result = stepRollupSchema.parse(await response.json());
        for (const row of result.rollupDataPoints) {
            const { year, month, day } = row.civilStartTime.date;
            const date = z.iso.date().parse([year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-"));
            if (date < from || date >= until || seen.has(date)) throw new Error("Invalid step rollup date");
            seen.add(date);
            if (type === "steps" && row.steps) {
                const steps = Number(row.steps.countSum);
                if (steps > 200000) throw new Error("Implausible Google Health step count");
                values.set(date, steps);
            }
            if (type === "distance" && row.distance) values.set(date, Number(row.distance.millimetersSum) / 1000);
            if (type === "active-minutes" && row.activeMinutes) {
                const levels = row.activeMinutes.activeMinutesRollupByActivityLevel;
                if (new Set(levels.map(level => level.activityLevel)).size !== levels.length)
                    throw new Error("Duplicate activity level");
                // Google documents ACTIVITY_LEVEL_UNSPECIFIED; count only the three named levels.
                const known = levels.filter(level => level.activityLevel !== "ACTIVITY_LEVEL_UNSPECIFIED");
                if (known.length) {
                    const minutes = known.reduce((total, level) => total + Number(level.activeMinutesSum), 0);
                    if (minutes > 1440) throw new Error("Implausible Google Health active minutes");
                    values.set(date, minutes);
                }
            }
        }
        pageToken = result.nextPageToken;
        if (!pageToken) return [...values];
    }
    throw new Error("Incomplete Google Health step rollup");
}

export async function dailySteps(accessToken: string, from: string, until: string, request = fetch) {
    return (await dailyRollup("steps", accessToken, from, until, request)).map(([date, steps]) => ({ date, steps }));
}

export async function dailyDistance(accessToken: string, from: string, until: string, request = fetch) {
    return (await dailyRollup("distance", accessToken, from, until, request)).map(([date, meters]) => ({ date, meters }));
}

export async function dailyActiveMinutes(accessToken: string, from: string, until: string, request = fetch) {
    return (await dailyRollup("active-minutes", accessToken, from, until, request)).map(([date, minutes]) => ({ date, minutes }));
}

export async function listGoogleHealthPage(
    accessToken: string,
    input: { dataType: z.infer<typeof dataTypeSchema>; filter: string; pageToken?: string },
    request = fetch,
) {
    const dataType = dataTypeSchema.parse(input.dataType);
    const filter = z.string().trim().min(1).max(1024).parse(input.filter);
    const endpoint = new URL(`https://health.googleapis.com/v4/users/me/dataTypes/${dataType}/dataPoints`);
    endpoint.searchParams.set("filter", filter);
    endpoint.searchParams.set("pageSize", "100");
    if (input.pageToken) endpoint.searchParams.set("pageToken", z.string().max(8192).parse(input.pageToken));

    const response = await request(endpoint, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Object.assign(new Error(`Google Health data request failed (${response.status})`), { status: response.status });
    return pageSchema.parse(await response.json());
}

const weightPointSchema = z.object({
    weight: z.object({
        sampleTime: z.object({
            physicalTime: z.iso.datetime({ offset: true }),
            utcOffset: z.string().regex(/^-?\d{1,5}(\.\d{1,9})?s$/u),
        }),
        weightGrams: z.number().positive().max(1000000),
    }),
});

/** The latest weight reading of each local day in [from, until), in kilograms. */
export async function dailyWeight(accessToken: string, from: string, until: string, request = fetch) {
    const filter = `weight.sample_time.civil_time >= "${z.iso.date().parse(from)}" AND weight.sample_time.civil_time < "${z.iso.date().parse(until)}"`;
    const latest = new Map<string, { date: string; kilograms: number; measuredAt: string }>();
    let seen = 0;
    let malformed = 0;
    let pageToken: string | undefined;
    for (let page = 0; page < 5; page++) {
        const result = await listGoogleHealthPage(accessToken, { dataType: "weight", filter, pageToken }, request);
        for (const point of result.dataPoints) {
            seen++;
            const parsed = weightPointSchema.safeParse(point);
            if (!parsed.success) { malformed++; continue; }
            const { sampleTime, weightGrams } = parsed.data.weight;
            const offset = Number(sampleTime.utcOffset.slice(0, -1));
            if (Math.abs(offset) > 50400) continue;
            const instant = Date.parse(sampleTime.physicalTime);
            const date = new Date(instant + offset * 1000).toISOString().slice(0, 10);
            if (date < from || date >= until) continue;
            const measuredAt = new Date(instant).toISOString();
            const previous = latest.get(date);
            if (!previous || previous.measuredAt < measuredAt)
                latest.set(date, { date, kilograms: Math.round(weightGrams / 100) / 10, measuredAt });
        }
        pageToken = result.nextPageToken;
        if (!pageToken) {
            if (seen > 0 && latest.size === 0 && malformed >= seen)
                throw new Error(`No usable Google Health weight records (${malformed} malformed)`);
            return [...latest.values()];
        }
    }
    throw new Error("Incomplete Google Health weight result");
}
