import { shiftHealthDate, type HealthPoint, type HealthRange } from "./health-history.ts";

/** Only the designated fictional mother receives these deterministic demonstrations. */
export function syntheticHealthHistory(pregnancyStart: string, today: string, range: HealthRange): HealthPoint[] {
    const points: HealthPoint[] = [];
    for (let index = 0; index <= 286; index++) {
        const date = shiftHealthDate(pregnancyStart, index);
        if (date > today || date > range.to) break;
        if (date < range.from || index % 9 === 4 || date === today) continue;
        const point = (metric: HealthPoint["metric"], value: number, source: HealthPoint["source"], extra: Partial<HealthPoint> = {}) =>
            points.push({ date, metric, value, source, synthetic: true, ...extra });
        const steps = index % 19 === 0 ? 0 : 2600 + (index * 193 % 4400);
        point("steps", steps + 110, "phone");
        point("sleep", 380 + index % 70, "phone");
        point("oxygen_saturation", 97 + index % 3, "phone");
        if (index % 4 !== 1) {
            point("steps", steps, "google");
            point("sleep", 410 + index % 60, "google", {
                start: `${shiftHealthDate(date, -1)}T17:15:00Z`, end: `${date}T00:15:00Z`,
            });
            point("heart_average", 70 + index % 13, "google");
            point("distance", steps * 0.65, "google");
            point("exercise", index % 36, "google");
            point("energy", 95 + index % 50, "google");
        }
        if (index % 5 === 0) {
            point("blood_pressure", 109 + index % 13, "manual", { second: 71 + index % 9, measuredAt: `${date}T02:15:00Z` });
            point("blood_pressure", 112 + index % 12, "manual", { second: 73 + index % 5, measuredAt: `${date}T10:30:00Z` });
            point("weight", 58 + index * 0.034, "manual", { measuredAt: `${date}T02:15:00Z` });
        }
    }
    return points;
}
