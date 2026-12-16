"use client";

import { useL } from "../use-l";
import { Plus } from "lucide-react";
import { Activity, Baby, House, ShoppingBag } from "./PrototypeIcons";

export const areas = ["today", "journey", "wellbeing", "history", "care"] as const;
export type Area = (typeof areas)[number];

export function AreaNav({ area, afterBirth, onChange, onAdd, busy }: {
  area: Area;
  afterBirth: boolean;
  onChange: (next: Area) => void;
  onAdd?: (trigger: HTMLButtonElement) => void;
  busy?: boolean;
}) {
  const t = useL();
  const items = [
    ["today", House, t("Today", "আজ")],
    ["journey", Baby, afterBirth ? t("Baby", "শিশু") : t("Baby growth", "শিশুর বৃদ্ধি")],
    ["wellbeing", Activity, t("Health", "স্বাস্থ্য")],
    ["care", ShoppingBag, t("Preparation", "প্রস্তুতি")],
  ] as const;
  return (
    <nav aria-label={t("Jibonrekha sections", "জীবনরেখার অংশ")} className="jr-areas">
      <ul>
        {items.map(([key, Icon, label]) => {
          const active = key === area || (key === "wellbeing" && area === "history");
          return <li key={key}>
            <a href={`?area=${key}`} aria-current={active ? "page" : undefined}
              onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onChange(key); }}>
              <Icon size={20} aria-hidden="true" /><span>{label}</span>
            </a>
          </li>;
        })}
        {onAdd && <li className="jr-add-slot"><button type="button" onClick={event => onAdd(event.currentTarget)} disabled={busy} className="jr-add-trigger" aria-haspopup="dialog"><Plus size={20} aria-hidden="true" />{t("Write", "লিখুন")}</button></li>}
      </ul>
    </nav>
  );
}
