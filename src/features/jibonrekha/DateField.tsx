"use client";

import { useId, useState, type Ref } from "react";
import { CalendarDays } from "lucide-react";
import { bn, enUS } from "react-day-picker/locale";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ui } from "./jibonrekha-ui";
import { useL } from "./use-l";

const toIso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromIso = (value: string) => { const [y, m, d] = value.split("-").map(Number); return new Date(y, m - 1, d); };
const show = (value: string, bnLocale: boolean) => new Intl.DateTimeFormat(bnLocale ? "bn-BD" : "en-GB", { dateStyle: "long" }).format(fromIso(value));
const MONTH_MS = 31 * 86400000;

/** Health uses the prototype's native date control; other consumers keep their calendar. Both post YYYY-MM-DD. */
export function DateField({ name, label, hint, hideLabel = false, defaultValue = "", value: controlledValue, triggerRef, inputRef, native = false, min, max, endMonth, required = false, onChange, quickDays = [], rangeNote, invalid, describedBy }: {
  name: string;
  label: string;
  hint?: string;
  invalid?: boolean;
  describedBy?: string;
  hideLabel?: boolean;
  defaultValue?: string;
  value?: string;
  triggerRef?: Ref<HTMLButtonElement>;
  inputRef?: Ref<HTMLInputElement>;
  native?: boolean;
  min?: string;
  max?: string;
  endMonth?: string;
  required?: boolean;
  onChange?: (value: string) => void;
  /** One-tap shortcuts shown above the grid, e.g. yesterday. */
  quickDays?: { label: string; value: string }[];
  /** Plain sentence saying which days can be chosen. */
  rangeNote?: string;
}) {
  const t = useL();
  const id = useId();
  const [localValue, setValue] = useState(defaultValue);
  const value = controlledValue ?? localValue;
  const [open, setOpen] = useState(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const disabled = [...(min ? [{ before: fromIso(min) }] : []), ...(max ? [{ after: fromIso(max) }] : [])];
  const lastMonth = endMonth ?? max;
  // Month/year dropdowns only help for long spans such as birth dates; short windows page with arrows.
  const longSpan = !min || !lastMonth || fromIso(lastMonth).getTime() - fromIso(min).getTime() > 3 * MONTH_MS;
  const pick = (next: string) => { setValue(next); onChange?.(next); setOpen(false); };
  if (native) return <div className={`${ui.field} jr-health-date-field`}>
    <label htmlFor={id} className={hideLabel ? "sr-only" : undefined}>{label}</label>
    {hint && <p id={`${id}-hint`} className={ui.hint}>{hint}</p>}
    <input ref={inputRef} id={id} name={name} type="date" value={value} min={min} max={max} required={required}
      aria-invalid={invalid || undefined}
      aria-describedby={[describedBy, hint && `${id}-hint`, rangeNote && `${id}-range`].filter(Boolean).join(" ") || undefined}
      className={ui.input} onChange={event => pick(event.target.value)} />
    {quickDays.length > 0 && <details className="jr-health-date-shortcuts"><summary>{t("Pick a quick date", "দ্রুত তারিখ বাছুন")}</summary><div role="group" aria-label={t("Quick pick", "দ্রুত বাছুন")}>{quickDays.map(day => <button key={day.value} type="button" disabled={Boolean((min && day.value < min) || (max && day.value > max))} aria-pressed={value === day.value} onClick={() => pick(day.value)}>{day.label}</button>)}</div></details>}
    {rangeNote && <p id={`${id}-range`} className={ui.hint}>{rangeNote}</p>}
  </div>;
  return <div className={ui.field}>
    <span id={`${id}-label`} className={hideLabel ? "sr-only" : undefined}>{label}{hint && <span className={`${ui.hint} block`}>{hint}</span>}</span>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger ref={triggerRef} aria-invalid={invalid || undefined} aria-describedby={describedBy} onClick={event => setPortalContainer(event.currentTarget.closest("dialog"))} aria-labelledby={`${id}-label ${id}-value`} className={`${ui.input} flex items-center justify-between gap-2 text-left font-normal`}>
        <span id={`${id}-value`} className={value ? "" : "text-pro-muted"}>{value ? show(value, t.bn) : t("Choose a date", "তারিখ বাছুন")}</span>
        <CalendarDays className="size-5 shrink-0 text-pro-primary" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent container={portalContainer} className="jr-datepicker w-auto p-0" align="start">
        {quickDays.length > 0 && <div className="jr-datepicker-quick" role="group" aria-label={t("Quick pick", "দ্রুত বাছুন")}>
          {quickDays.map(day => <button key={day.value} type="button" disabled={Boolean((min && day.value < min) || (max && day.value > max))} aria-pressed={value === day.value} onClick={() => pick(day.value)}>{day.label}</button>)}
        </div>}
        <Calendar mode="single" selected={value ? fromIso(value) : undefined} defaultMonth={value ? fromIso(value) : max ? fromIso(max) : undefined}
          startMonth={min ? fromIso(min) : undefined} endMonth={lastMonth ? fromIso(lastMonth) : undefined}
          disabled={disabled} captionLayout={longSpan ? "dropdown" : "label"} locale={t.bn ? bn : enUS}
          className="jr-datepicker-grid"
          onSelect={(date) => { if (date) pick(toIso(date)); }} />
        {rangeNote && <p className="jr-datepicker-note">{rangeNote}</p>}
      </PopoverContent>
    </Popover>
    <input type="hidden" name={name} value={value} />
    {required && !value && <input tabIndex={-1} aria-hidden="true" required value="" onChange={() => undefined} className="sr-only" />}
  </div>;
}
