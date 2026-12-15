"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";

/** Same header layout as Shusthota and Bondhon: eyebrow, serif title, lede, meta row between rules, optional left-ruled notice. */
export function ModuleHeader({ title, lede, meta, notice, headingRef }: {
  title: string;
  lede: string;
  meta?: ReactNode;
  notice?: ReactNode;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  return <header className="grid gap-1">
    <p className="text-sm font-semibold text-pro-primary">আমার গর্ভকাল <span className="font-medium text-pro-muted">· জীবনরেখা</span></p>
    <h1 ref={headingRef} tabIndex={-1} className="font-[family-name:var(--pro-font-heading)] text-3xl font-semibold leading-tight focus-visible:outline-3 focus-visible:outline-pro-focus sm:text-4xl">{title}</h1>
    <p className="max-w-[65ch] text-pro-muted">{lede}</p>
    {meta && <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-y border-pro-border py-3 text-[0.92rem]">{meta}</div>}
    {notice && <div className="mt-4 border-l-4 border-pro-accent py-1.5 pl-4">{notice}</div>}
  </header>;
}

export type LifeStage = "pre" | "pregnancy" | "after_birth";

const segmentEnds = [8, 38, 70, 100];
const labels = ["আগে", "১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক · জন্ম"];
const bn = (n: number) => new Intl.NumberFormat("bn-BD").format(n);

/** Position on the bar: before 0–8%, T1 8–38, T2 38–70, T3 70–100. Exported for tests. */
export function lifelinePosition(stage: LifeStage, weeks: number, days: number) {
  if (stage === "pre") return 4;
  if (stage === "after_birth") return 100;
  const w = Math.min(41, weeks + days / 7);
  if (w <= 13) return 8 + (w / 13) * 30;
  if (w <= 27) return 38 + ((w - 13) / 14) * 32;
  return 70 + Math.min(1, (w - 27) / 13) * 30;
}

/** Slim life line. Placed only from the recorded dates and today's device date; it is never moved by hand. */
export function LifelineBar({ stage, weeks = 0, days = 0 }: { stage: LifeStage; weeks?: number; days?: number }) {
  const pos = lifelinePosition(stage, weeks, days);
  const label = stage === "pre" ? "এখন: প্রস্তুতি" : stage === "after_birth" ? "শিশু জন্মেছে" : `আজ · সপ্তাহ ${bn(weeks)}`;
  const current = stage === "pre" ? 0 : stage === "after_birth" ? 3 : weeks < 14 ? 1 : weeks < 28 ? 2 : 3;
  const cols = "grid-cols-[8%_30%_32%_30%]";
  return <div className="relative mt-10 mb-1" role="img" aria-label={`জীবনরেখা: ${label}`}>
    <span className="absolute -top-8 -translate-x-1/2 whitespace-nowrap rounded-pill bg-pro-text px-2.5 py-0.5 text-xs text-pro-bg transition-[left] duration-500 motion-reduce:transition-none" style={{ left: `${pos}%` }}>{label}</span>
    <div className={`relative grid h-1.5 rounded-pill bg-pro-surface ${cols}`}>
      {segmentEnds.map((end) => <i key={end} className={`block h-full border-r-2 border-pro-bg ${pos > end ? "bg-pro-accent/45" : ""}`} />)}
      <span className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-pro-elevated bg-pro-accent shadow-[0_0_0_2px_var(--pro-accent)] transition-[left] duration-500 motion-reduce:transition-none" style={{ left: `${pos}%` }} />
    </div>
    <div className={`mt-2 grid text-xs text-pro-muted ${cols}`} aria-hidden="true">
      {labels.map((text, index) => <span key={text} className={index === current ? "font-semibold text-pro-text" : ""}>{text}</span>)}
    </div>
  </div>;
}

/** Main column plus a section-specific side rail; the rail drops below on narrow screens. */
export function AreaGrid({ children, rail }: { children: ReactNode; rail: ReactNode }) {
  return <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
    <div className="min-w-0">{children}</div>
    <aside aria-label="পাশের তথ্য" className="grid gap-6 text-[0.92rem] lg:sticky lg:top-16">{rail}</aside>
  </div>;
}

export function RailBlock({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid"><h2 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-pro-muted">{title}</h2>{children}</section>;
}
export function RailRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return <div className="flex justify-between gap-3 border-b border-pro-border py-2.5"><span>{label}</span><b className="font-semibold">{value}</b></div>;
}
export function RailSoft({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rounded-card bg-pro-surface p-4"><b>{title}</b><p className="mt-1 text-sm text-pro-muted">{children}</p></div>;
}
export function RailSteps({ items }: { items: { title: string; hint: string; state?: "done" | "next" }[] }) {
  return <ol className="grid">{items.map((item, index) => <li key={item.title} className="grid grid-cols-[1.75rem_1fr] gap-2.5 border-b border-pro-border py-2.5">
    <span aria-hidden="true" className={`grid size-6 place-items-center rounded-full border-2 text-xs font-bold ${item.state === "done" ? "border-pro-success bg-pro-success text-pro-on-primary" : item.state === "next" ? "border-pro-accent bg-pro-accent text-pro-on-accent" : "border-pro-accent text-pro-accent"}`}>{item.state === "done" ? "✓" : bn(index + 1)}</span>
    <div><b>{item.title}</b><small className="block text-pro-muted">{item.hint}{item.state === "done" && <span className="sr-only"> · হয়েছে</span>}</small></div>
  </li>)}</ol>;
}

const dhakaDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

/** Today's date (Asia/Dhaka) from the device clock. Re-checked every minute so the page moves on by itself after midnight. */
export function useDeviceDay() {
  const [day, setDay] = useState(dhakaDay);
  useEffect(() => {
    const check = () => setDay((previous) => { const next = dhakaDay(); return next === previous ? previous : next; });
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, []);
  return day;
}
