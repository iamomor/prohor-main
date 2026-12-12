"use client";

import type { ReactNode } from "react";
import { useLanguage } from "@/i18n/use-language";

/** Honest status labels used next to every AI helper (Working / Limited / Prototype / Future). */
export type StatusKind = "working" | "limited" | "prototype" | "future";
const statusClass: Record<StatusKind, string> = { working: "w", limited: "l", prototype: "p", future: "f" };
const statusText: Record<StatusKind, { en: string; bn: string }> = {
  working: { en: "Working", bn: "চালু আছে" },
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

/** A switch. `aria-pressed` carries the state, so it works with the keyboard and screen readers. */
export function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" className="toggle" aria-pressed={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />;
}

export function GroupHeading({ title, hint }: { title: string; hint: string }) {
  return <p className="grp">{title} <span>{hint}</span></p>;
}

export const bdDigits = (value: number | string, language: string) =>
  language === "bn" ? String(value).replace(/\d/gu, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]) : String(value);
