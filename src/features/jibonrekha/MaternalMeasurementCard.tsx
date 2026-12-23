import { Activity, ChevronRight, Footprints, HeartPulse, Moon, Route, Scale, Waves, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { HealthMetric } from "./health-history";

export const measurementStyle: Partial<Record<HealthMetric, { icon: LucideIcon; tone: string; wide?: boolean }>> = {
    steps: { icon: Footprints, tone: "activity" },
    sleep: { icon: Moon, tone: "sleep", wide: true },
    heart_average: { icon: HeartPulse, tone: "heart" },
    resting_heart: { icon: HeartPulse, tone: "heart" },
    blood_pressure: { icon: Activity, tone: "pressure", wide: true },
    oxygen_saturation: { icon: Waves, tone: "oxygen" },
    exercise: { icon: Activity, tone: "activity" },
    distance: { icon: Route, tone: "distance" },
    hemoglobin: { icon: Activity, tone: "pressure" },
    glucose_mg: { icon: Waves, tone: "oxygen" },
    glucose_mmol: { icon: Waves, tone: "oxygen" },
    weight: { icon: Scale, tone: "maternal" },
};

export function MaternalMeasurementCard({ metric, title, value, unit, context, source, date, active, onSelect, children }: {
    metric: HealthMetric; title: string; value: string; unit?: string; context?: string; source?: string;
    date?: { value: string; label: string }; active: boolean; onSelect: () => void; children: ReactNode;
}) {
    const { icon: Icon, tone, wide } = measurementStyle[metric] ?? { icon: Activity, tone: "maternal" };
    return <button type="button" className="jr-history-measure" data-tone={tone} data-wide={wide || undefined}
        aria-pressed={active} onClick={onSelect}>
        <span className="jr-history-measure-title"><Icon size={18} aria-hidden="true" />{title}<ChevronRight className="jr-history-caret" size={16} aria-hidden="true" /></span>
        <span className="jr-history-reading" data-empty={!context || undefined}>
            <span>{value.replace(" / ", "\u00a0/\u00a0").replace(/ (h|ঘণ্টা) /gu, "\u00a0$1 ")}</span>{unit && <small>{unit}</small>}
        </span>
        {context && <span className="jr-history-context">{context}</span>}
        {children}
        {(source || date) && <span className="jr-history-meta">{source && <span>{source}</span>}{date && <time dateTime={date.value}>{date.label}</time>}</span>}
    </button>;
}
