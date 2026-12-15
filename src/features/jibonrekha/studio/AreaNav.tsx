"use client";

import { useL } from "../use-l";

export const areas = ["today", "journey", "wellbeing", "history", "care"] as const;
export type Area = (typeof areas)[number];

const copy: Record<Area, [string, string]> = {
  today: ["Today", "আজ"], journey: ["My journey", "আমার যাত্রা"], wellbeing: ["Wellbeing", "সুস্থতা ও মাপ"],
  history: ["History", "ইতিহাস"], care: ["Care plan", "যত্নের পরিকল্পনা"],
};

/** Jibonrekha's own section switcher. Links keep working without script and can be bookmarked (?area=). */
export function AreaNav({ area, onChange }: { area: Area; onChange: (next: Area) => void }) {
  const t = useL();
  return (
    <nav aria-label={t("Jibonrekha sections", "জীবনরেখার অংশ")} className="sticky top-0 z-10 -mx-4 bg-pro-bg/95 px-4 backdrop-blur-sm sm:mx-0 sm:px-0">
      <ul className="flex gap-x-6 overflow-x-auto border-b border-pro-border [scrollbar-width:none]">
        {areas.map(key => {
          const active = key === area;
          return <li key={key} className="shrink-0">
            <a href={`?area=${key}`} aria-current={active ? "page" : undefined}
              onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onChange(key); }}
              className={`-mb-px flex min-h-11 items-center gap-1.5 border-b-[3px] py-2.5 font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus motion-reduce:transition-none ${active ? "border-pro-accent text-pro-text" : "border-transparent text-pro-muted hover:text-pro-text"}`}>
              {t(...copy[key])}</a>
          </li>;
        })}
      </ul>
    </nav>
  );
}
