"use client";

import { useId, useState, type Ref } from "react";
import { CalendarDays } from "lucide-react";
import { bn } from "react-day-picker/locale";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ui } from "./jibonrekha-ui";

const toIso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromIso = (value: string) => { const [y, m, d] = value.split("-").map(Number); return new Date(y, m - 1, d); };
const show = (value: string) => new Intl.DateTimeFormat("bn-BD", { dateStyle: "long" }).format(fromIso(value));
const MONTH_MS = 31 * 86400000;

/** shadcn calendar in a popover. Posts its value as YYYY-MM-DD under `name`, so existing forms read it unchanged. */
export function DateField({ name, label, hint, hideLabel = false, defaultValue = "", value: controlledValue, triggerRef, min, max, endMonth, required = false, onChange, quickDays = [], rangeNote }: {
  name: string;
  label: string;
  hint?: string;
  hideLabel?: boolean;
  defaultValue?: string;
  value?: string;
  triggerRef?: Ref<HTMLButtonElement>;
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
  return <div className={ui.field}>
    <span id={`${id}-label`} className={hideLabel ? "sr-only" : undefined}>{label}{hint && <span className={`${ui.hint} block`}>{hint}</span>}</span>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger ref={triggerRef} onClick={event => setPortalContainer(event.currentTarget.closest("dialog"))} aria-labelledby={`${id}-label ${id}-value`} className={`${ui.input} flex items-center justify-between gap-2 text-left font-normal`}>
        <span id={`${id}-value`} className={value ? "" : "text-pro-muted"}>{value ? show(value) : "তারিখ বাছুন"}</span>
        <CalendarDays className="size-5 shrink-0 text-pro-primary" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent container={portalContainer} className="jr-datepicker w-auto p-0" align="start">
        {quickDays.length > 0 && <div className="jr-datepicker-quick" role="group" aria-label="দ্রুত বাছুন">
          {quickDays.map(day => <button key={day.value} type="button" aria-pressed={value === day.value} onClick={() => pick(day.value)}>{day.label}</button>)}
        </div>}
        <Calendar mode="single" selected={value ? fromIso(value) : undefined} defaultMonth={value ? fromIso(value) : max ? fromIso(max) : undefined}
          startMonth={min ? fromIso(min) : undefined} endMonth={lastMonth ? fromIso(lastMonth) : undefined}
          disabled={disabled} captionLayout={longSpan ? "dropdown" : "label"} locale={bn}
          className="jr-datepicker-grid"
          onSelect={(date) => { if (date) pick(toIso(date)); }} />
        {rangeNote && <p className="jr-datepicker-note">{rangeNote}</p>}
      </PopoverContent>
    </Popover>
    <input type="hidden" name={name} value={value} />
    {required && !value && <input tabIndex={-1} aria-hidden="true" required value="" onChange={() => undefined} className="sr-only" />}
  </div>;
}
