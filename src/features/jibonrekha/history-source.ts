import type { HealthDay, HealthSource } from "./health-history";

export type HistoryFilter = "all" | HealthSource;

// Filter after resolution so provenance survives and totals never combine competing daily sources.
export function filterHistory(days: HealthDay[], filter: HistoryFilter): HealthDay[] {
    if (filter === "all") return days;
    return days.flatMap(day => {
        const primary = [...day.primary, ...day.alternatives].filter(point => point.source === filter);
        return primary.length ? [{ ...day, primary, alternatives: [] }] : [];
    });
}
