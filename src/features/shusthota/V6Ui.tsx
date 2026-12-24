"use client";

import type { ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/i18n/use-language";

/** Honest status labels used next to every AI helper (Available / Limited / Prototype / Future).
 *  "Available" (ঐচ্ছিক) means built and hers to turn on — never "চালু আছে"
 *  (it is on), which contradicted the OFF switch beside it. Whether a
 *  feature is on is shown by its switch alone. */
export type StatusKind = "working" | "limited" | "prototype" | "future";
const statusClass: Record<StatusKind, string> = { working: "w", limited: "l", prototype: "p", future: "f" };
const statusText: Record<StatusKind, { en: string; bn: string }> = {
  working: { en: "Available", bn: "ঐচ্ছিক" },
  limited: { en: "Limited", bn: "সীমিত" },
  prototype: { en: "Prototype", bn: "প্রোটোটাইপ" },
  future: { en: "Future", bn: "ভবিষ্যৎ" },
};

export function StatusLabel({ kind, children }: { kind: StatusKind; children?: ReactNode }) {
  const { t } = useLanguage();
  return <span className={`st ${statusClass[kind]}`}>{children ?? t(statusText[kind])}</span>;
}

export function AiBadge({ children }: { children: ReactNode }) {
  return <span className="ai">{children}</span>;
}

/** shadcn Switch: role=switch with checked state, keyboard and screen-reader ready. role/aria-checked are spelled out so the state is exposed even where the primitive's own attributes are not picked up. */
export function Toggle({ on, onChange, label, disabled, describedBy }: { on: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean; describedBy?: string }) {
  return <Switch checked={on} role="switch" aria-checked={on} aria-label={label} aria-describedby={describedBy} disabled={disabled} className="min-h-11 min-w-11" onCheckedChange={next => onChange(next)} />;
}

export function GroupHeading({ title, hint }: { title: string; hint: string }) {
  return <p className="grp">{title} <span>{hint}</span></p>;
}

export const bdDigits = (value: number | string, language: string) =>
  language === "bn" ? String(value).replace(/\d/gu, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]) : String(value);
