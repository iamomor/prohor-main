"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useL } from "../use-l";

/** Same header layout as Shusthota and Bondhon: eyebrow, serif title, lede, meta row between rules, optional left-ruled notice. */
export function ModuleHeader({ title, lede, meta, notice, headingRef, eyebrow }: {
  title: string;
  lede: string;
  meta?: ReactNode;
  notice?: ReactNode;
  eyebrow?: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  const L = useL();
  return <header className="jr-header">
    <p className="jr-eyebrow font-semibold text-pro-primary">{eyebrow ?? L("My pregnancy", "আমার গর্ভকাল")} <span className="font-medium text-pro-muted">· {L("Jibonrekha", "জীবনরেখা")}</span></p>
    <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold leading-tight focus-visible:outline-3 focus-visible:outline-pro-focus sm:text-4xl">{title}</h1>
    <p className="max-w-[65ch] text-pro-muted">{lede}</p>
    {meta && <div className="jr-meta flex flex-wrap items-center gap-x-6 gap-y-1.5 text-[0.92rem]">{meta}</div>}
    {notice && <div className="jr-notice mt-4 border-l-4 py-1.5 pl-4">{notice}</div>}
  </header>;
}

export type LifeStage = "pre" | "pregnancy" | "after_birth";

const segmentEnds = [8, 38, 70, 100];
const labels = ["আগে", "১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক · জন্ম"];
const labelsEn = ["Before", "1st trimester", "2nd trimester", "3rd trimester · birth"];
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
export function LifelineBar({ stage, weeks = 0, days = 0, joinedWeek, dueDatePassed = false }: { stage: LifeStage; weeks?: number; days?: number; joinedWeek?: number; dueDatePassed?: boolean }) {
  const L = useL();
  const num = (n: number) => new Intl.NumberFormat(L.bn ? "bn-BD" : "en-GB").format(n);
  const stageLabels = L.bn ? labels : labelsEn;
  const pos = dueDatePassed ? 100 : lifelinePosition(stage, weeks, days);
  const label = dueDatePassed ? L("Date has passed", "তারিখ পেরিয়েছে") : stage === "pre" ? L("Now: preparing", "এখন: প্রস্তুতি") : stage === "after_birth" ? L("Baby is born", "শিশু জন্মেছে") : L(`Today · week ${num(weeks)}`, `আজ · সপ্তাহ ${bn(weeks)}`);
  const current = stage === "pre" ? 0 : stage === "after_birth" || dueDatePassed ? 3 : weeks < 14 ? 1 : weeks < 28 ? 2 : 3;
  const cols = "grid-cols-[8%_30%_32%_30%]";
  const joinPosition = stage !== "pre" && joinedWeek !== undefined ? Math.min(pos, lifelinePosition("pregnancy", joinedWeek, 0)) : null;
  const joinLabel = joinPosition === null || joinedWeek === undefined ? "" : L(`Record started: week ${num(joinedWeek)}`, `নথি শুরু: সপ্তাহ ${bn(joinedWeek)}`);
  if (stage === "pregnancy" && !dueDatePassed) {
    return <div className="jr-trimester" role="img" aria-label={L(`Jibonrekha: ${label}, ${stageLabels[current]}${joinLabel ? ` · ${joinLabel}` : ""}`, `জীবনরেখা: ${label}, ${labels[current]}${joinLabel ? ` · ${joinLabel}` : ""}`)}>
      <div className="jr-trimester-track" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (weeks * 7 + days) / 2.8)}%` }} />
        <i /><i /><i />
      </div>
      <div className="jr-trimester-labels" aria-hidden="true">
        {(L.bn ? ["১ম ত্রৈমাসিক", "২য় ত্রৈমাসিক", "৩য় ত্রৈমাসিক"] : ["1st trimester", "2nd trimester", "3rd trimester"]).map((text, index) => index + 1 === current ? <b key={text}>{text} · {L("now", "এখন")}</b> : <span key={text}>{text}</span>)}
      </div>
    </div>;
  }
  return <div className="jr-lifeline relative" role="img" aria-label={L(`Jibonrekha: ${label}${joinLabel ? ` · ${joinLabel}` : ""}`, `জীবনরেখা: ${label}${joinLabel ? ` · ${joinLabel}` : ""}`)}>
    <span className="jr-lifeline-label absolute bottom-full mb-2 -translate-x-1/2 rounded-pill bg-pro-text px-2.5 py-0.5 text-center text-xs text-pro-bg transition-[left] duration-500 motion-reduce:transition-none" style={{ left: `clamp(min(4rem, 50%), ${pos}%, max(50%, calc(100% - 4rem)))` }}>{label}</span>
    <div className={`jr-lifeline-track relative grid h-1.5 rounded-pill ${cols}`}>
      {segmentEnds.map((end) => <i key={end} className={`block h-full border-r-2 border-pro-bg ${pos > end ? "jr-past" : ""}`} />)}
      {joinPosition !== null && <span aria-hidden="true" className="jr-lifeline-before" style={{ width: `${Math.max(0, joinPosition - 8)}%` }} />}
      <span className="jr-lifeline-dot absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-pro-elevated transition-[left] duration-500 motion-reduce:transition-none" style={{ left: `clamp(.75rem, ${pos}%, calc(100% - .75rem))` }} />
    </div>
    {joinPosition !== null && <p aria-hidden="true" className="jr-lifeline-join" style={{ insetInlineStart: `clamp(min(4rem, 50%), ${joinPosition}%, max(50%, calc(100% - 4rem)))` }}>{joinLabel}</p>}
    <div className="mt-2 grid grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,2fr))] gap-1 text-xs text-pro-muted [overflow-wrap:anywhere] sm:grid-cols-[8%_30%_32%_30%] sm:gap-0" aria-hidden="true">
      {stageLabels.map((text, index) => <span key={text} className={index === current ? "font-semibold text-pro-text" : ""}>{text}</span>)}
    </div>
  </div>;
}

/** Main column plus a section-specific side rail; the rail drops below on narrow screens. */
export function AreaGrid({ children, rail, health = false }: { children: ReactNode; rail: ReactNode; health?: boolean }) {
  const L = useL();
  return <div className={health ? "jr-grid jr-health-area" : "jr-grid"}>
    <div className="jr-main-column">{children}</div>
    {rail && (health ? <aside className="jr-health-related">{rail}</aside> : <aside aria-label={L("Side information", "পাশের তথ্য")} className="jr-rail">{rail}</aside>)}
  </div>;
}

export function RailBlock({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid"><h2 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-pro-muted">{title}</h2>{children}</section>;
}
export function RailRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return <div className="jr-rail-row flex justify-between gap-3"><span>{label}</span><b className="font-semibold">{value}</b></div>;
}
export function RailSoft({ title, children }: { title: string; children: ReactNode }) {
  return <div className="rounded-card bg-pro-surface p-4"><b>{title}</b><p className="mt-1 text-sm text-pro-muted">{children}</p></div>;
}
export function RailSteps({ items }: { items: { title: string; hint: string; state?: "done" | "next" }[] }) {
  const L = useL();
  return <ol className="grid">{items.map((item, index) => <li key={item.title} className="grid grid-cols-[1.75rem_1fr] gap-2.5 border-b border-pro-border py-2.5">
    <span aria-hidden="true" className={`grid size-6 place-items-center rounded-full border-2 text-xs font-bold ${item.state === "done" ? "border-pro-success bg-pro-success text-pro-on-primary" : item.state === "next" ? "jr-clay-button" : "jr-ink-clay border-current"}`}>{item.state === "done" ? "✓" : new Intl.NumberFormat(L.bn ? "bn-BD" : "en-GB").format(index + 1)}</span>
    <div><b>{item.title}</b><small className="block text-pro-muted">{item.hint}{item.state === "done" && <span className="sr-only"> · {L("done", "হয়েছে")}</span>}</small></div>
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
