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

/** shadcn calendar in a popover. Posts its value as YYYY-MM-DD under `name`, so existing forms read it unchanged. */
export function DateField({ name, label, hint, hideLabel = false, defaultValue = "", value: controlledValue, triggerRef, min, max, endMonth, required = false, onChange }: {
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
}) {
  const id = useId();
  const [localValue, setValue] = useState(defaultValue);
  const value = controlledValue ?? localValue;
  const [open, setOpen] = useState(false);
  const disabled = [...(min ? [{ before: fromIso(min) }] : []), ...(max ? [{ after: fromIso(max) }] : [])];
  const lastMonth = endMonth ?? max;
  return <div className={ui.field}>
    <span id={`${id}-label`} className={hideLabel ? "sr-only" : undefined}>{label}{hint && <span className={`${ui.hint} block`}>{hint}</span>}</span>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger ref={triggerRef} aria-labelledby={`${id}-label ${id}-value`} className={`${ui.input} flex items-center justify-between gap-2 text-left font-normal`}>
        <span id={`${id}-value`} className={value ? "" : "text-pro-muted"}>{value ? show(value) : "তারিখ বাছুন"}</span>
        <CalendarDays className="size-5 shrink-0 text-pro-primary" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" selected={value ? fromIso(value) : undefined} defaultMonth={value ? fromIso(value) : max ? fromIso(max) : undefined}
          startMonth={min ? fromIso(min) : undefined} endMonth={lastMonth ? fromIso(lastMonth) : undefined}
          disabled={disabled} captionLayout="dropdown" locale={bn}
          onSelect={(date) => { if (!date) return; const next = toIso(date); setValue(next); onChange?.(next); setOpen(false); }} />
      </PopoverContent>
    </Popover>
    <input type="hidden" name={name} value={value} />
    {required && !value && <input tabIndex={-1} aria-hidden="true" required value="" onChange={() => undefined} className="sr-only" />}
  </div>;
}
