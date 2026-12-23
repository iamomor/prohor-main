"use client";

/**
 * Switch / segmented / option-row controls for the Adapt redesign.
 * Markup and classes ported exactly from the approved prototype
 * (adapt.css); behaviour is wired by callers to the real preference store.
 */
import type { ReactNode } from "react";
import { useLanguage } from "@/i18n/use-language";

export function AdaptSwitch({
  checked,
  onToggle,
  label,
  help,
  deviceOnly = false,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  label: string;
  help?: string;
  deviceOnly?: boolean;
}) {
  const { language } = useLanguage();
  const bn = language === "bn";
  return (
    <div className="ctlrow">
      <div>
        <h3 lang={language}>{label}</h3>
        {help ? <p lang={language}>{help}</p> : null}
        {deviceOnly ? (
          <span className="devonly" lang={language}>
            {bn ? "শুধু এই ডিভাইসে থাকে" : "Stays on this device only"}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className="switch"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onToggle(!checked)}
      >
        <span className="st">{checked ? (bn ? "চালু" : "On") : bn ? "বন্ধ" : "Off"}</span>
        <span className="knob" />
      </button>
    </div>
  );
}

export function AdaptSeg<T extends string>({
  value,
  options,
  onChange,
  label,
  help,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
  label: string;
  help?: string;
}) {
  const { language } = useLanguage();
  return (
    <div className="ctlrow">
      <div>
        <h3 lang={language}>{label}</h3>
        {help ? <p lang={language}>{help}</p> : null}
      </div>
      <div className="seg" role="radiogroup" aria-label={label}>
        <span
          className="seg-thumb"
          aria-hidden="true"
          style={{
            width: `calc(${100 / options.length}% - 0.5rem)`,
            transform: `translateX(calc(${Math.max(0, options.findIndex((o) => o.value === value)) * 100}% + ${Math.max(0, options.findIndex((o) => o.value === value)) * 0.5}rem))`,
          }}
        />
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            lang={language}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AdaptOpt({
  checked,
  onSelect,
  title,
  sub,
  leading,
  name,
  value,
}: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  sub?: string;
  leading?: ReactNode;
  /** Real radio name/value kept for form semantics and existing tests. */
  name: string;
  value: string;
}) {
  const { language } = useLanguage();
  return (
    <label className="opt" data-checked={checked || undefined}>
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
      />
      {leading}
      <span className="opt-copy" lang={language}>
        <span className="opt-title">{title}</span>
        {sub ? <small>{sub}</small> : null}
      </span>
      <span className="tick" aria-hidden="true">
        ✓
      </span>
    </label>
  );
}
