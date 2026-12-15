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
    <nav aria-label={t("Jibonrekha sections", "জীবনরেখার অংশ")} className="jr-areas">
      <ul>
        {areas.map(key => {
          const active = key === area;
          return <li key={key} className="shrink-0">
            <a href={`?area=${key}`} aria-current={active ? "page" : undefined}
              onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onChange(key); }}
              className={`flex min-h-11 items-center border-b-[3px] border-transparent py-2.5 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-pro-focus ${active ? "text-pro-text" : "text-pro-muted hover:text-pro-text"}`}>
              {t(...copy[key])}</a>
          </li>;
        })}
      </ul>
    </nav>
  );
}
