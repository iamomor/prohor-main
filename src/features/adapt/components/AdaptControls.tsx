"use client";

/**
 * Switch / option-card / segmented controls for the Adapt page.
 * Markup and classes ported from prohor-adapt-redesign-v3.html
 * (adapt.css); behaviour is wired by callers to the real preference
 * store, semantics (switch / radio) unchanged.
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
        {help || deviceOnly ? (
          <p lang={language}>
            {help}{" "}
            {deviceOnly ? (
              <span className="dev">{bn ? "শুধু এই ডিভাইসে" : "This device only"}</span>
            ) : null}
          </p>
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
        <span aria-hidden="true">{checked ? (bn ? "চালু" : "On") : bn ? "বন্ধ" : "Off"}</span>
        <span className="track" aria-hidden="true">
          <span className="knob" />
        </span>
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
    <div>
      <span className="seg-label" lang={language}>{label}</span>
      {help ? <p className="seg-help" lang={language}>{help}</p> : null}
      <div className="opts" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            data-checked={value === option.value || undefined}
            className="opt"
            lang={language}
            onClick={() => onChange(option.value)}
          >
            <span className="opt-title">
              {option.label}
              {value === option.value ? <span aria-hidden="true"> ✓</span> : null}
            </span>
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
      {leading ? <span className="opt-icon" aria-hidden="true">{leading}</span> : null}
      <span className="opt-title" lang={language}>
        {title}
        {checked ? <span aria-hidden="true"> ✓</span> : null}
      </span>
      {sub ? <small lang={language}>{sub}</small> : null}
    </label>
  );
}
