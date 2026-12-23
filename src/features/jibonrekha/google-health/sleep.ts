import { z } from "zod";

const instant = z.iso.datetime({ offset: true });
const session = z.object({
    sleep: z.object({
        interval: z.object({ startTime: instant, endTime: instant, endUtcOffset: z.string().regex(/^-?\d{1,5}s$/u) }),
        summary: z.object({ minutesAsleep: z.string().regex(/^\d{1,4}$/u) }),
        stages: z.array(z.object({ startTime: instant, endTime: instant, type: z.enum(["AWAKE", "LIGHT", "DEEP", "REM", "ASLEEP", "RESTLESS"]) })).max(1440).optional().catch(undefined),
    }),
});

export const sleepDaySchema = z.object({
    date: z.iso.date(),
    minutes: z.number().int().nonnegative().max(1440),
    start: instant,
    end: instant,
    stages: z.partialRecord(z.enum(["AWAKE", "LIGHT", "DEEP", "REM", "ASLEEP", "RESTLESS"]), z.number().nonnegative()).optional(),
    sessions: z.array(z.object({
        start: instant, end: instant, minutes: z.number().int().nonnegative(),
        stages: z.record(z.string(), z.number().nonnegative()).optional(),
    })).max(100).optional(),
});
export type SleepDay = z.infer<typeof sleepDaySchema>;

export function sleepDays(points: unknown[], preserveSessions = false): SleepDay[] {
    const sessions = points.flatMap(point => {
        const parsed = session.safeParse(point);
        if (!parsed.success) return [];
        const { interval, summary } = parsed.data.sleep;
        const start = Date.parse(interval.startTime);
        const end = Date.parse(interval.endTime);
        const offset = Number(interval.endUtcOffset.slice(0, -1));
        const minutes = Number(summary.minutesAsleep);
        if (Math.abs(offset) > 50400 || end <= start || minutes > Math.ceil((end - start) / 60000)) return [];
        const segments = parsed.data.sleep.stages?.map(stage => ({
            start: Date.parse(stage.startTime), end: Date.parse(stage.endTime), type: stage.type,
        })).sort((a, b) => a.start - b.start);
        const stages: NonNullable<SleepDay["stages"]> = {};
        let previousEnd = start;
        if (segments?.every(segment => {
            if (segment.start < previousEnd || segment.end <= segment.start || segment.end > end) return false;
            previousEnd = segment.end;
            return true;
        })) {
            for (const segment of segments) stages[segment.type] = (stages[segment.type] ?? 0) + (segment.end - segment.start) / 60000;
        }
        return [{ start, end, minutes, date: new Date(end + offset * 1000).toISOString().slice(0, 10),
            stages: Object.keys(stages).length ? stages : undefined }];
    });
    // Prefer the longest overlapping session so two devices cannot both count the same interval.
    sessions.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start || b.minutes - a.minutes || a.date.localeCompare(b.date));
    const accepted: typeof sessions = [];
    const days = new Map<string, SleepDay>();
    for (const item of sessions) {
        if (accepted.some(other => item.start < other.end && other.start < item.end)) continue;
        accepted.push(item);
        const start = new Date(item.start).toISOString();
        const end = new Date(item.end).toISOString();
        const previous = days.get(item.date);
        if (!previous) days.set(item.date, { date: item.date, minutes: item.minutes, start, end, ...(item.stages && { stages: item.stages }) });
        else {
            const stages = previous.stages && item.stages ? { ...previous.stages } : undefined;
            if (stages && item.stages) for (const type of Object.keys(item.stages) as (keyof typeof stages)[])
                stages[type] = (stages[type] ?? 0) + (item.stages[type] ?? 0);
            days.set(item.date, {
            date: item.date, minutes: previous.minutes + item.minutes,
            start: previous.start < start ? previous.start : start,
            end: previous.end > end ? previous.end : end,
                ...(stages && { stages }),
            });
        }
    }
    return [...days.values()].map(day => {
        if (!preserveSessions) return day;
        const source = sessions.filter(session => session.date === day.date).sort((a, b) => a.start - b.start);
        return { ...day, sessions: source.slice(0, 100).map(session => ({
            start: new Date(session.start).toISOString(), end: new Date(session.end).toISOString(), minutes: session.minutes, stages: session.stages,
        })) };
    }).filter(day => sleepDaySchema.safeParse(day).success);
}
