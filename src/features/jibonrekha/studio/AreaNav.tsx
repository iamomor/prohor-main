"use client";

import { CalendarHeart, HeartPulse, History, Route, Sun } from "lucide-react";
import { useL } from "../use-l";

export const areas = ["today", "journey", "wellbeing", "history", "care"] as const;
export type Area = (typeof areas)[number];

const copy: Record<Area, [string, string]> = {
  today: ["Today", "আজ"], journey: ["My journey", "আমার যাত্রা"], wellbeing: ["Wellbeing", "সুস্থতা ও মাপ"],
  history: ["History", "ইতিহাস"], care: ["Care plan", "যত্নের পরিকল্পনা"],
};
const icons = { today: Sun, journey: Route, wellbeing: HeartPulse, history: History, care: CalendarHeart };

/** Jibonrekha's own section switcher. Links keep working without script and can be bookmarked (?area=). */
export function AreaNav({ area, onChange }: { area: Area; onChange: (next: Area) => void }) {
  const t = useL();
  return (
    <nav aria-label={t("Jibonrekha sections", "জীবনরেখার অংশ")} className="sticky top-0 z-10 -mx-4 bg-pro-bg/95 px-4 py-2 backdrop-blur-sm sm:mx-0 sm:px-0">
      <ul className="flex gap-1 overflow-x-auto rounded-pill border border-pro-border bg-pro-elevated p-1 [scrollbar-width:none]">
        {areas.map(key => {
          const Icon = icons[key];
          const active = key === area;
          return <li key={key} className="shrink-0 grow">
            <a href={`?area=${key}`} aria-current={active ? "page" : undefined}
              onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onChange(key); }}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-pill px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus motion-reduce:transition-none ${active ? "bg-pro-primary text-pro-on-primary" : "text-pro-text hover:bg-pro-surface"}`}>
              <Icon className="size-4 shrink-0" aria-hidden="true" />{t(...copy[key])}</a>
          </li>;
        })}
      </ul>
    </nav>
  );
}
