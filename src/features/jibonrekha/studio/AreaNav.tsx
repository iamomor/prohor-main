"use client";

import { Activity, Baby, Home, Plus, ShoppingBag } from "lucide-react";
import { useL } from "../use-l";

export const areas = ["today", "journey", "wellbeing", "history", "care"] as const;
export type Area = (typeof areas)[number];

/** Prototype tabs: আজ / শিশুর বৃদ্ধি (শিশু after birth) / স্বাস্থ্য / প্রস্তুতি + clay লিখুন.
 * Internal areas keep legacy ?area= deep links: wellbeing+history share the স্বাস্থ্য tab. */
export function AreaNav({ area, onChange, onAdd, afterBirth = false }: {
  area: Area; onChange: (next: Area) => void; onAdd?: () => void; afterBirth?: boolean;
}) {
  const t = useL();
  const tabs: { key: Area; label: string; Icon: typeof Home; active: boolean }[] = [
    { key: "today", label: t("Today", "আজ"), Icon: Home, active: area === "today" },
    { key: "journey", label: afterBirth ? t("Baby", "শিশু") : t("Baby's growth", "শিশুর বৃদ্ধি"), Icon: Baby, active: area === "journey" },
    { key: "wellbeing", label: t("Health", "স্বাস্থ্য"), Icon: Activity, active: area === "wellbeing" || area === "history" },
    { key: "care", label: t("Preparation", "প্রস্তুতি"), Icon: ShoppingBag, active: area === "care" },
  ];
  return (
    <nav aria-label={t("Jibonrekha sections", "জীবনরেখার অংশ")} className="tabs">
      {tabs.map(({ key, label, Icon, active }) => (
        <button key={key} type="button" aria-current={active ? "page" : undefined} onClick={() => onChange(key)}>
          <Icon className="i" aria-hidden="true" />{label}
        </button>
      ))}
      {onAdd && <button type="button" className="addbtn" onClick={onAdd}>
        <Plus className="i" aria-hidden="true" />{t("Write", "লিখুন")}
      </button>}
    </nav>
  );
}
